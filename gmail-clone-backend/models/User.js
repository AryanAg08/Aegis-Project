// models/User.js
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  googleId: { type: String, required: true, unique: true },
  email: String,
  name: String,
  accessToken: String,
  refreshToken: String,
  tokenExpiry: Date,
  picture: String,
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
