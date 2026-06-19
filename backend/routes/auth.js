const express = require('express');
const router = express.Router();
const { createSession, deleteSession, authenticate } = require('../middleware/auth');
const { getDB } = require('../utils/db');
const bcrypt = require('bcrypt');

// Register new user
router.post('/register', async (req, res) => {
  try {
    const { email, password, name, role } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    const db = getDB();
    const existingUser = await db.collection('users').findOne({ email });

    if (existingUser) {
      return res.status(400).json({ error: 'User already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const userRole = role === 'admin' ? 'admin' : 'employee'; // Simple role check

    await db.collection('users').insertOne({
      email,
      password: hashedPassword,
      name: name || email.split('@')[0],
      role: userRole,
      createdAt: new Date()
    });

    res.json({ success: true, message: 'User registered successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    const db = getDB();
    const user = await db.collection('users').findOne({ email });

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const match = await bcrypt.compare(password, user.password);

    if (!match) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = createSession(user.email, user.role);
    return res.json({
      success: true,
      token,
      user: { email: user.email, role: user.role, name: user.name }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Logout
router.post('/logout', authenticate, (req, res) => {
  deleteSession(req.token);
  res.json({ success: true, message: 'Logged out successfully' });
});

// Check auth status
router.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
