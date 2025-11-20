const express = require('express');
const jwt = require('jsonwebtoken');
const { google } = require('googleapis');
const User = require('../models/User');
const { syncGmailMessages } = require('../lib/gmailSync');
const Email = require('../models/Email');

const router = express.Router();

const oauth2Client = new google.auth.OAuth2(
  process.env.CLIENT_ID,
  process.env.CLIENT_SECRET,
  "http://localhost:5000/auth/google/callback"
);

// --- UPDATE THIS SECTION ---
const SCOPES = [
  'openid',
  'email',
  'profile',
  // 'gmail.modify' allows reading messages AND adding/removing labels (like 'UNREAD')
  'https://www.googleapis.com/auth/gmail.modify' 
];

// Entry point - redirect to Google
router.get('/google', (req, res) => {
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent', // CRITICAL: Forces Google to ask the user for the NEW permissions
    scope: SCOPES,
  });
  res.redirect(authUrl);
});

router.get('/google/callback', async (req, res) => {
  const code = req.query.code;
  if(!code) return res.status(400).send('No code provided');

  try {
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    const oauth2 = google.oauth2({ auth: oauth2Client, version: 'v2' });
    const userinfo = await oauth2.userinfo.get();

    const googleId = userinfo.data.id;
    let user = await User.findOne({ googleId });
    
    // Update or Create User
    if(!user) {
        user = new User({ 
            googleId, 
            email: userinfo.data.email, 
            name: userinfo.data.name, 
            picture: userinfo.data.picture 
        });
    }

    // Always update tokens
    user.accessToken = tokens.access_token;
    if(tokens.refresh_token) user.refreshToken = tokens.refresh_token;
    user.tokenExpiry = tokens.expiry_date ? new Date(tokens.expiry_date) : null;
    await user.save();

    // Create authorized gmail client
    const { gmail } = await (async () => {
      const o = new google.auth.OAuth2(process.env.CLIENT_ID, process.env.CLIENT_SECRET);
      o.setCredentials({
        access_token: user.accessToken,
        refresh_token: user.refreshToken,
        expiry_date: user.tokenExpiry ? user.tokenExpiry.getTime() : null
      });
      return { gmail: google.gmail({ version: 'v1', auth: o }) };
    })();

    // Initial Sync
    try {
      console.log('Starting initial sync...');
      await syncGmailMessages(user, gmail, 100);
      console.log('Initial sync complete');
    } catch (syncErr) {
      console.error('Initial sync failed', syncErr);
    }

    const appToken = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '1h' });
    // Make sure to use httpOnly for security
    res.cookie('token', appToken, { httpOnly: true, secure: false }); 
    res.redirect(process.env.FRONTEND_URL + '/inbox');
    
  } catch (err) {
    console.error('Auth Error:', err);
    res.status(500).send('Authentication error');
  }
});

module.exports = router;