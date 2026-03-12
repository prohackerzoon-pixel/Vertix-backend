const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDb, saveDb } = require('../database/db');
const { generateAccountNumber, rowToObject } = require('../utils/helpers');

// POST /api/auth/signup
router.post('/signup', async (req, res) => {
  try {
    const { first_name, last_name, email, username, password, confirm_password, phone } = req.body;

    // Validation
    if (!first_name || !last_name || !email || !username || !password || !confirm_password) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    if (password !== confirm_password) {
      return res.status(400).json({ error: 'Passwords do not match' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    const db = await getDb();

    // Check duplicates
    const emailCheck = db.exec(`SELECT id FROM users WHERE email = '${email.toLowerCase()}' LIMIT 1`);
    if (emailCheck[0]?.values.length > 0) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    const usernameCheck = db.exec(`SELECT id FROM users WHERE username = '${username.toLowerCase()}' LIMIT 1`);
    if (usernameCheck[0]?.values.length > 0) {
      return res.status(409).json({ error: 'Username already taken' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const accountNumber = generateAccountNumber();

    db.run(
      `INSERT INTO users (first_name, last_name, email, username, password, phone, account_number, balance_usd)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [first_name, last_name, email.toLowerCase(), username.toLowerCase(), hashedPassword, phone || '', accountNumber, 0]
    );

    saveDb();

    // Get the created user
    const result = db.exec(`SELECT * FROM users WHERE username = '${username.toLowerCase()}' LIMIT 1`);
    const user = rowToObject(result);

    // Create welcome notification
    db.run(
      `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)`,
      [user.id, 'Welcome to Vertix!', `Welcome ${first_name}! Your account number is ${accountNumber}. You can now deposit, transfer, and manage your money.`, 'info']
    );
    saveDb();

    const token = jwt.sign({ id: user.id, username: user.username, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '7d' });

    res.status(201).json({
      message: 'Account created successfully',
      token,
      user: {
        id: user.id,
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
        username: user.username,
        account_number: user.account_number,
        balance_usd: user.balance_usd,
      },
    });
  } catch (err) {
    console.error('Signup error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    const db = await getDb();
    const result = db.exec(`SELECT * FROM users WHERE username = '${username.toLowerCase()}' LIMIT 1`);
    const user = rowToObject(result);

    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    if (user.is_frozen) {
      return res.status(403).json({ error: 'Your account has been frozen. Please contact support.' });
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const token = jwt.sign({ id: user.id, username: user.username, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '7d' });

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
        username: user.username,
        account_number: user.account_number,
        balance_usd: user.balance_usd,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
