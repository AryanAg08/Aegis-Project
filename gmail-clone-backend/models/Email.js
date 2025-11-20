// models/Email.js
const mongoose = require('mongoose');

const attachmentSchema = new mongoose.Schema({
  attachmentId: String,
  filename: String,
  mimeType: String,
  size: Number
}, { _id: false });

const emailSchema = new mongoose.Schema({
  googleMessageId: { type: String, required: true, index: true, unique: true }, // Gmail message id
  threadId: String,
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true }, // owner
  snippet: String,
  subject: String,
  from: String,
  to: String,
  date: Date,
  labels: [String],
  bodyHtml: String,
  bodyText: String,
  attachments: [attachmentSchema],
  rawSize: Number,
  fetchedAt: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model('Email', emailSchema);
