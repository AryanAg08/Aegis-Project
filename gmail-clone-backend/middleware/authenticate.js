// middleware/authenticate.js
const jwt = require('jsonwebtoken');
const User = require('../models/User');

async function authenticate(req, res, next){
  try {
    const token = req.cookies?.token || req.headers['authorization']?.split(' ')[1];
    if(!token) return res.status(401).send('No token');

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.userId);
    if(!user) return res.status(401).send('User not found');

    req.user = user;
    next();
  } catch (err) {
    console.error(err);
    res.status(401).send('Unauthorized');
  }
}

module.exports = authenticate;
