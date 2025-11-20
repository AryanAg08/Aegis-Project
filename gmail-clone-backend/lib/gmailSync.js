// lib/gmailSync.js
const Email = require('../models/Email');
const User = require('../models/User');

/**
 * Normalize headers array to object
 */
function headersToObj(headers = []) {
  return headers.reduce((acc, h) => { acc[h.name] = h.value; return acc; }, {});
}

function decodeBase64Url(str) {
  if(!str) return '';
  // Gmail returns base64url (replace - _)
  const fixed = str.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(fixed, 'base64').toString('utf8');
}

/**
 * Extract text/html and text/plain from payload recursively
 */
function extractBodies(payload) {
  let html = '', text = '';

  function walk(p) {
    if(!p) return;
    if(p.mimeType === 'text/html' && p.body && p.body.data) {
      html += decodeBase64Url(p.body.data);
    } else if(p.mimeType === 'text/plain' && p.body && p.body.data) {
      text += decodeBase64Url(p.body.data);
    }
    if(p.parts && p.parts.length) p.parts.forEach(walk);
  }

  walk(payload);
  return { html: html || null, text: text || null };
}

/**
 * Upsert a single Gmail message payload into DB for a user
 * message: object returned from gmail.users.messages.get({format:'full'})
 */
async function upsertMessage(userId, message) {
  const payload = message.payload || {};
  const headers = headersToObj(payload.headers || []);
  const { html, text } = extractBodies(payload);
  const attachments = [];

  // collect attachments metadata (not fetching binary content here)
  function collectAttachments(p) {
    if(!p) return;
    if(p.filename && p.body && p.body.attachmentId) {
      attachments.push({
        attachmentId: p.body.attachmentId,
        filename: p.filename,
        mimeType: p.mimeType,
        size: p.body.size || 0
      });
    }
    if(p.parts && p.parts.length) p.parts.forEach(collectAttachments);
  }
  collectAttachments(payload);

  const date = headers['Date'] ? new Date(headers['Date']) : new Date();

  const doc = {
    googleMessageId: message.id,
    threadId: message.threadId,
    user: userId,
    snippet: message.snippet,
    subject: headers['Subject'] || '',
    from: headers['From'] || '',
    to: headers['To'] || '',
    date,
    labels: message.labelIds || [],
    bodyHtml: html,
    bodyText: text,
    attachments,
    rawSize: message.sizeEstimate || null,
    fetchedAt: new Date()
  };

  // upsert by googleMessageId and user to prevent cross-user collisions
  await Email.findOneAndUpdate(
    { googleMessageId: message.id, user: userId },
    { $set: doc },
    { upsert: true, new: true }
  );
}

/**
 * Sync messages for a given user using a gmail client.
 *
 * @param {Object} user - Mongoose user document
 * @param {Object} gmail - google.gmail({version:'v1', auth: oAuth2Client})
 * @param {number} max - max messages to sync
 */
async function syncGmailMessages(user, gmail, max = 100) {
  if(!user || !gmail) throw new Error('user and gmail client required');

  // list messages
  const listRes = await gmail.users.messages.list({ userId: 'me', maxResults: Math.min(500, max), q: '' });
  const messages = listRes.data.messages || [];

  // limit to requested max
  const batch = messages.slice(0, max);

  // fetch messages in small batches to avoid timeouts
  const BATCH_SIZE = 10;
  for(let i=0; i<batch.length; i+=BATCH_SIZE){
    const slice = batch.slice(i, i+BATCH_SIZE);
    const promises = slice.map(m => gmail.users.messages.get({ userId: 'me', id: m.id, format: 'full' }));
    const responses = await Promise.all(promises);
    // upsert each
    for(const r of responses){
      try {
        await upsertMessage(user._id, r.data);
      } catch (e) {
        console.error('Failed to upsert message', e);
      }
    }
  }

  return { synced: batch.length };
}

module.exports = { syncGmailMessages, upsertMessage };
