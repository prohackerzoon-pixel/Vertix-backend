const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const authMiddleware = require('../middleware/auth');
const { getDb, saveDb } = require('../database/db');
const { rowToObject, rowsToObjects } = require('../utils/helpers');

// GET /api/users/me — Get current user profile & balance
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const result = db.exec(`SELECT id, first_name, last_name, email, username, phone, account_number, balance_usd, is_frozen, created_at FROM users WHERE id = ${req.user.id} LIMIT 1`);
    const user = rowToObject(result);

    if (!user) return res.status(404).json({ error: 'User not found' });

    res.json({ user });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/users/dashboard — Dashboard summary
router.get('/dashboard', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const userId = req.user.id;

    // User info
    const userResult = db.exec(`SELECT id, first_name, last_name, username, account_number, balance_usd FROM users WHERE id = ${userId} LIMIT 1`);
    const user = rowToObject(userResult);

    // Recent 5 transactions
    const txResult = db.exec(`
      SELECT t.*, 
        u_sender.first_name || ' ' || u_sender.last_name AS sender_name,
        u_receiver.first_name || ' ' || u_receiver.last_name AS receiver_name
      FROM transactions t
      LEFT JOIN users u_sender ON t.sender_id = u_sender.id
      LEFT JOIN users u_receiver ON t.receiver_id = u_receiver.id
      WHERE t.sender_id = ${userId} OR t.receiver_id = ${userId}
      ORDER BY t.created_at DESC LIMIT 5
    `);
    const recentTransactions = rowsToObjects(txResult);

    // Unread notifications count
    const notifResult = db.exec(`SELECT COUNT(*) as count FROM notifications WHERE user_id = ${userId} AND is_read = 0`);
    const unreadNotifications = notifResult[0]?.values[0][0] || 0;

    // Pending withdrawals count
    const withdrawResult = db.exec(`SELECT COUNT(*) as count FROM withdrawals WHERE user_id = ${userId} AND status = 'pending'`);
    const pendingWithdrawals = withdrawResult[0]?.values[0][0] || 0;

    res.json({
      user,
      recentTransactions,
      unreadNotifications,
      pendingWithdrawals,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/users/me — Update profile
router.put('/me', authMiddleware, async (req, res) => {
  try {
    const { first_name, last_name, phone } = req.body;
    const db = await getDb();

    db.run(
      `UPDATE users SET first_name = ?, last_name = ?, phone = ? WHERE id = ?`,
      [first_name, last_name, phone, req.user.id]
    );
    saveDb();

    res.json({ message: 'Profile updated successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/users/change-password
router.put('/change-password', authMiddleware, async (req, res) => {
  try {
    const { current_password, new_password, confirm_new_password } = req.body;

    if (!current_password || !new_password || !confirm_new_password) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    if (new_password !== confirm_new_password) {
      return res.status(400).json({ error: 'New passwords do not match' });
    }

    if (new_password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const db = await getDb();
    const result = db.exec(`SELECT password FROM users WHERE id = ${req.user.id} LIMIT 1`);
    const user = rowToObject(result);

    const validPassword = await bcrypt.compare(current_password, user.password);
    if (!validPassword) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const hashedPassword = await bcrypt.hash(new_password, 10);
    db.run(`UPDATE users SET password = ? WHERE id = ?`, [hashedPassword, req.user.id]);
    saveDb();

    res.json({ message: 'Password changed successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/users/lookup/:accountNumber — Lookup user by account number (for transfers)
router.get('/lookup/:accountNumber', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const result = db.exec(`SELECT id, first_name, last_name, account_number FROM users WHERE account_number = '${req.params.accountNumber}' AND is_frozen = 0 LIMIT 1`);
    const user = rowToObject(result);

    if (!user) {
      return res.status(404).json({ error: 'Account not found or account is inactive' });
    }

    if (user.id === req.user.id) {
      return res.status(400).json({ error: 'You cannot transfer to your own account' });
    }

    res.json({ user });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
