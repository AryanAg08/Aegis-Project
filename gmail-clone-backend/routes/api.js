// routes/api.js
const express = require('express');
const { google } = require('googleapis');
const authenticate = require('../middleware/authenticate');

const router = express.Router();

function createOAuthClient(){
  return new google.auth.OAuth2(
    process.env.CLIENT_ID,
    process.env.CLIENT_SECRET
  );
}

const User = require('../models/User');

async function getGmailClientForUser(user) {
  const oAuth2Client = new google.auth.OAuth2(
    process.env.CLIENT_ID,
    process.env.CLIENT_SECRET
  );

  // attach a token-change handler to persist tokens
  oAuth2Client.on && oAuth2Client.on('tokens', async (tokens) => {
    try {
      const u = await User.findById(user._id);
      if(!u) return;
      if(tokens.refresh_token) u.refreshToken = tokens.refresh_token;
      if(tokens.access_token) u.accessToken = tokens.access_token;
      if(tokens.expiry_date) u.tokenExpiry = new Date(tokens.expiry_date);
      await u.save();
    } catch (e) {
      console.error('Failed saving tokens in tokens event', e);
    }
  });

  oAuth2Client.setCredentials({
    access_token: user.accessToken,
    refresh_token: user.refreshToken,
    expiry_date: user.tokenExpiry ? new Date(user.tokenExpiry).getTime() : null
  });

  // Force a refresh if token expired or missing
  try {
    // simple call to ensure token is valid; this will trigger refresh and tokens event
    await oAuth2Client.getAccessToken();
  } catch (err) {
    // try explicit refresh
    try {
      const r = await oAuth2Client.refreshAccessToken();
      const newTokens = r.credentials || r;
      oAuth2Client.setCredentials(newTokens);
      // persist right away
      const u = await User.findById(user._id);
      if(newTokens.refresh_token) u.refreshToken = newTokens.refresh_token;
      if(newTokens.access_token) u.accessToken = newTokens.access_token;
      if(newTokens.expiry_date) u.tokenExpiry = new Date(newTokens.expiry_date);
      await u.save();
    } catch (e) {
      console.error('Failed refresh in getGmailClientForUser', e);
      throw e;
    }
  }

  const gmail = google.gmail({ version: 'v1', auth: oAuth2Client });
  return { gmail, oAuth2Client };
}

// at top of routes/api.js
const Email = require('../models/Email');
const { syncGmailMessages, upsertMessage } = require('../lib/gmailSync');

// GET /api/emails?max=100
// GET /api/emails
router.get('/emails', authenticate, async (req, res) => {
  try {
    const max = Math.min(500, Number(req.query.max) || 25);
    const skip = Number(req.query.skip || 0);
    
    // 1. Build the Filter Query
    const query = { user: req.user._id };

    // Filter by Folder (Inbox vs Sent)
    const folder = req.query.folder;
    if (folder === 'sent') {
      // Assuming you determine 'sent' by checking the 'from' address
      // You might need to adjust this based on how you store your user's email
      query.from = { $regex: req.user.email, $options: 'i' }; 
    } else if (folder === 'inbox') {
      // Inbox usually means NOT sent by me, and NOT in Trash
      query.from = { $not: { $regex: req.user.email, $options: 'i' } };
      query.labels = { $nin: ['TRASH', 'SPAM'] }; 
    }

    // Filter by Category (Social, Updates, etc.)
    // The frontend sends specific IDs like 'CATEGORY_SOCIAL' or 'UNREAD'
    if (req.query.category && req.query.category !== 'all') {
      // If the query already has a labels filter (from inbox logic above), use $all or $and
      // But simpler approach for Mongoose: just add to the array check
      // We use $in so that if the email has ['CATEGORY_SOCIAL', 'INBOX'], it matches
      if (query.labels) {
         query.labels.$in = [req.query.category]; // Add to existing exclusion
      } else {
         query.labels = req.query.category;
      }
    }

    // 2. Execute Query
    const docs = await Email.find(query)
      .sort({ date: -1 })
      .skip(skip)
      .limit(max)
      .lean();

    // (Optional) Sync logic if empty... 
    // Note: If you filter by "Social" and have none in DB, this might trigger a sync 
    // which is fine, but be aware.
    if(!docs.length && skip === 0 && folder === 'inbox' && !req.query.category) {
       // Only auto-sync if looking at main inbox and it's empty
       try {
        const { gmail } = await getGmailClientForUser(req.user);
        await syncGmailMessages(req.user, gmail, max);
        const newDocs = await Email.find(query).sort({ date: -1 }).limit(max).lean();
        return res.json({ messages: newDocs });
       } catch(e) { console.error(e); }
    }

    return res.json({ messages: docs });
  } catch (err) {
    console.error(err);
    res.status(500).send('Failed to fetch emails');
  }
});

// Add this to your existing router file

// POST /api/emails/:id/read
router.post('/emails/:id/read', authenticate, async (req, res) => {
  try {
    const { id } = req.params; // This is the Gmail ID (e.g., "19a9743406dd693c")

    // 1. UPDATE LOCAL DATABASE
    // CHANGED: We query by 'googleMessageId' instead of '_id'
    const email = await Email.findOneAndUpdate(
      { 
        googleMessageId: id, 
        user: req.user._id 
      },
      { $pull: { labels: 'UNREAD' } },
      { new: true }
    );

    if (!email) {
      return res.status(404).json({ error: 'Email not found' });
    }

    // 2. UPDATE GMAIL SERVER
    // We already have the Gmail ID in req.params.id, so we use it directly.
    try {
      const { gmail } = await getGmailClientForUser(req.user);
      
      await gmail.users.messages.modify({
        userId: 'me',
        id: id, // Use the ID from params directly
        requestBody: {
          removeLabelIds: ['UNREAD'] 
        }
      });
    } catch (gmailErr) {
      console.error('Failed to sync read status to Gmail:', gmailErr.message);
    }

    return res.json({ success: true });

  } catch (err) {
    console.error(err);
    // Don't crash if the ID format is weird, just return 400 or 500
    res.status(500).send('Failed to mark email as read');
  }
});

// GET /api/emails/categories
router.get('/emails/categories', authenticate, async (req, res) => {
  try {
    const { gmail } = await getGmailClientForUser(req.user);

    // 1. Fetch all labels from Gmail
    const response = await gmail.users.labels.list({
      userId: 'me',
    });

    const labels = response.data.labels || [];

    // 2. Filter for the "Smart" categories (Social, Promotions, etc.)
    // These usually have IDs starting with "CATEGORY_"
    const categories = labels
      .filter(label => label.id.startsWith('CATEGORY_') && label.id !== 'CATEGORY_PERSONAL')
      .map(label => label.name); // Returns ['Social', 'Promotions', 'Updates', 'Forums']

    // Optional: You can add 'Primary' manually if you want it in the list
    // categories.unshift('Primary'); 

    res.json({ categories });

  } catch (err) {
    console.error('Failed to fetch categories:', err);
    // Fallback to default categories if API fails
    res.json({ categories: ['Social', 'Promotions', 'Updates', 'Forums'] });
  }
});

// GET /api/emails/:id -> from DB; if not present, fetch from Gmail, upsert and return
router.get('/emails/:id', authenticate, async (req, res) => {
  try {
    const id = req.params.id;
    let msg = await Email.findOne({ googleMessageId: id, user: req.user._id }).lean();
    if(msg) return res.json(msg);

    // not found in DB — fetch from Gmail and upsert
    const { gmail } = await getGmailClientForUser(req.user);
    const r = await gmail.users.messages.get({ userId: 'me', id, format: 'full' });
    await upsertMessage(req.user._id, r.data);
    msg = await Email.findOne({ googleMessageId: id, user: req.user._id }).lean();
    return res.json(msg);
  } catch (err) {
    console.error(err);
    res.status(500).send('Failed to fetch message');
  }
});

// routes/api.js
router.post('/sync', authenticate, async (req, res) => {
  try {
    const max = Math.min(500, Number(req.body.max) || 100);
    const { gmail } = await getGmailClientForUser(req.user);
    const result = await syncGmailMessages(req.user, gmail, max);
    res.json({ ok: true, synced: result.synced });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.get('/user/me', authenticate, async (req, res) => {
  const user = await User.findById(req.user.id);
  res.json({ user });
});


module.exports = router;
