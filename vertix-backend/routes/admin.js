const express = require('express');
const router = express.Router();
const adminAuthMiddleware = require('../middleware/adminAuth');
const { getDb, saveDb } = require('../database/db');
const { rowToObject, rowsToObjects } = require('../utils/helpers');

// GET /api/admin/dashboard — Admin overview stats
router.get('/dashboard', adminAuthMiddleware, async (req, res) => {
  try {
    const db = await getDb();

    const totalUsersResult = db.exec(`SELECT COUNT(*) as count FROM users`);
    const totalUsers = totalUsersResult[0]?.values[0][0] || 0;

    const totalTxResult = db.exec(`SELECT COUNT(*) as count, SUM(amount) as volume FROM transactions`);
    const txRow = totalTxResult[0]?.values[0];

    const pendingWdResult = db.exec(`SELECT COUNT(*) as count, SUM(amount) as total FROM withdrawals WHERE status = 'pending'`);
    const pendingWdRow = pendingWdResult[0]?.values[0];

    const totalDepositsResult = db.exec(`SELECT SUM(converted_usd) as total FROM deposits WHERE status = 'completed'`);
    const totalDeposits = totalDepositsResult[0]?.values[0][0] || 0;

    const chargeResult = db.exec(`SELECT SUM(amount_collected) as total FROM charge_account`);
    const totalFees = chargeResult[0]?.values[0][0] || 0;

    const frozenResult = db.exec(`SELECT COUNT(*) as count FROM users WHERE is_frozen = 1`);
    const frozenAccounts = frozenResult[0]?.values[0][0] || 0;

    // Recent 10 transactions
    const recentTxResult = db.exec(`
      SELECT t.*,
        u_sender.first_name || ' ' || u_sender.last_name AS sender_name,
        u_receiver.first_name || ' ' || u_receiver.last_name AS receiver_name
      FROM transactions t
      LEFT JOIN users u_sender ON t.sender_id = u_sender.id
      LEFT JOIN users u_receiver ON t.receiver_id = u_receiver.id
      ORDER BY t.created_at DESC LIMIT 10
    `);
    const recentTransactions = rowsToObjects(recentTxResult);

    res.json({
      stats: {
        total_users: totalUsers,
        frozen_accounts: frozenAccounts,
        total_transactions: txRow?.[0] || 0,
        total_transaction_volume: txRow?.[1] || 0,
        pending_withdrawals: pendingWdRow?.[0] || 0,
        pending_withdrawal_total: pendingWdRow?.[1] || 0,
        total_deposits: totalDeposits,
        total_fees_collected: totalFees,
      },
      recentTransactions,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/users — List all users
router.get('/users', adminAuthMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const { page = 1, limit = 20, search, is_frozen } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let conditions = ['1=1'];
    if (search) conditions.push(`(username LIKE '%${search}%' OR email LIKE '%${search}%' OR account_number LIKE '%${search}%' OR first_name LIKE '%${search}%' OR last_name LIKE '%${search}%')`);
    if (is_frozen !== undefined) conditions.push(`is_frozen = ${is_frozen}`);

    const whereClause = conditions.join(' AND ');
    const result = db.exec(`SELECT id, first_name, last_name, email, username, account_number, balance_usd, is_frozen, phone, created_at FROM users WHERE ${whereClause} ORDER BY created_at DESC LIMIT ${parseInt(limit)} OFFSET ${offset}`);
    const users = rowsToObjects(result);

    const countResult = db.exec(`SELECT COUNT(*) as count FROM users WHERE ${whereClause}`);
    const total = countResult[0]?.values[0][0] || 0;

    res.json({ users, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/users/:id — Get single user details
router.get('/users/:id', adminAuthMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const result = db.exec(`SELECT id, first_name, last_name, email, username, account_number, balance_usd, is_frozen, phone, created_at FROM users WHERE id = ${req.params.id} LIMIT 1`);
    const user = rowToObject(result);

    if (!user) return res.status(404).json({ error: 'User not found' });

    // Transaction history
    const txResult = db.exec(`SELECT * FROM transactions WHERE sender_id = ${req.params.id} OR receiver_id = ${req.params.id} ORDER BY created_at DESC LIMIT 20`);
    const transactions = rowsToObjects(txResult);

    // Withdrawal history
    const wdResult = db.exec(`SELECT * FROM withdrawals WHERE user_id = ${req.params.id} ORDER BY created_at DESC`);
    const withdrawals = rowsToObjects(wdResult);

    res.json({ user, transactions, withdrawals });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/admin/users/:id/freeze — Freeze or unfreeze account
router.put('/users/:id/freeze', adminAuthMiddleware, async (req, res) => {
  try {
    const { freeze, reason } = req.body;
    const db = await getDb();

    const userResult = db.exec(`SELECT * FROM users WHERE id = ${req.params.id} LIMIT 1`);
    const user = rowToObject(userResult);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const freezeVal = freeze ? 1 : 0;
    db.run(`UPDATE users SET is_frozen = ? WHERE id = ?`, [freezeVal, req.params.id]);

    // Notify user
    const action = freeze ? 'frozen' : 'unfrozen';
    const msg = freeze
      ? `Your account has been frozen. Reason: ${reason || 'Policy violation'}. Contact support.`
      : `Your account has been unfrozen. You can now access all features.`;

    db.run(
      `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)`,
      [req.params.id, `Account ${action.charAt(0).toUpperCase() + action.slice(1)}`, msg, freeze ? 'warning' : 'info']
    );

    saveDb();
    res.json({ message: `Account ${action} successfully` });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/admin/users/:id/balance — Manually adjust user balance (admin override)
router.put('/users/:id/balance', adminAuthMiddleware, async (req, res) => {
  try {
    const { balance, reason } = req.body;
    if (balance === undefined || isNaN(balance)) {
      return res.status(400).json({ error: 'Valid balance is required' });
    }

    const db = await getDb();
    db.run(`UPDATE users SET balance_usd = ? WHERE id = ?`, [parseFloat(balance), req.params.id]);

    db.run(
      `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)`,
      [req.params.id, 'Account Balance Adjusted', `Your account balance has been updated by admin. Reason: ${reason || 'Administrative adjustment'}.`, 'info']
    );

    saveDb();
    res.json({ message: 'Balance updated successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/withdrawals — List all withdrawals
router.get('/withdrawals', adminAuthMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const { page = 1, limit = 20, status } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let whereClause = '1=1';
    if (status) whereClause += ` AND w.status = '${status}'`;

    const result = db.exec(`
      SELECT w.*,
        u.first_name || ' ' || u.last_name AS user_name,
        u.account_number AS user_account,
        u.email AS user_email
      FROM withdrawals w
      JOIN users u ON w.user_id = u.id
      WHERE ${whereClause}
      ORDER BY w.created_at DESC
      LIMIT ${parseInt(limit)} OFFSET ${offset}
    `);
    const withdrawals = rowsToObjects(result);

    const countResult = db.exec(`SELECT COUNT(*) as count FROM withdrawals w WHERE ${whereClause}`);
    const total = countResult[0]?.values[0][0] || 0;

    res.json({ withdrawals, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/admin/withdrawals/:id/approve — Approve a withdrawal
router.put('/withdrawals/:id/approve', adminAuthMiddleware, async (req, res) => {
  try {
    const db = await getDb();

    const wdResult = db.exec(`SELECT * FROM withdrawals WHERE id = ${req.params.id} LIMIT 1`);
    const withdrawal = rowToObject(wdResult);

    if (!withdrawal) return res.status(404).json({ error: 'Withdrawal not found' });
    if (withdrawal.status !== 'pending') {
      return res.status(400).json({ error: `Withdrawal is already ${withdrawal.status}` });
    }

    db.run(
      `UPDATE withdrawals SET status = 'approved', approved_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [req.admin.id, req.params.id]
    );

    // Log fee to charge account
    db.run(
      `INSERT INTO charge_account (amount_collected, source_type, source_id) VALUES (?, ?, ?)`,
      [withdrawal.fee, 'withdrawal', withdrawal.id]
    );

    // Create transaction record
    db.run(
      `INSERT INTO transactions (sender_id, receiver_id, amount, fee, net_amount, description, type, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [withdrawal.user_id, null, withdrawal.amount, withdrawal.fee, withdrawal.net_amount, `Withdrawal to ${withdrawal.bank_name} - ${withdrawal.bank_account_number}`, 'withdrawal', 'completed']
    );

    // Notify user
    db.run(
      `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)`,
      [withdrawal.user_id, 'Withdrawal Approved ✅', `Your withdrawal of $${withdrawal.amount} has been approved. $${withdrawal.net_amount} will be sent to ${withdrawal.bank_name} (${withdrawal.bank_account_number}).`, 'success']
    );

    saveDb();
    res.json({ message: 'Withdrawal approved successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/admin/withdrawals/:id/reject — Reject a withdrawal (refund user)
router.put('/withdrawals/:id/reject', adminAuthMiddleware, async (req, res) => {
  try {
    const { reason } = req.body;
    const db = await getDb();

    const wdResult = db.exec(`SELECT * FROM withdrawals WHERE id = ${req.params.id} LIMIT 1`);
    const withdrawal = rowToObject(wdResult);

    if (!withdrawal) return res.status(404).json({ error: 'Withdrawal not found' });
    if (withdrawal.status !== 'pending') {
      return res.status(400).json({ error: `Withdrawal is already ${withdrawal.status}` });
    }

    db.run(
      `UPDATE withdrawals SET status = 'rejected', rejection_reason = ?, approved_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [reason || 'Rejected by admin', req.admin.id, req.params.id]
    );

    // Refund user (return the full amount since no fee should be taken on rejection)
    db.run(`UPDATE users SET balance_usd = balance_usd + ? WHERE id = ?`, [withdrawal.amount, withdrawal.user_id]);

    // Notify user
    db.run(
      `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)`,
      [withdrawal.user_id, 'Withdrawal Rejected ❌', `Your withdrawal of $${withdrawal.amount} was rejected. Reason: ${reason || 'Not specified'}. Your balance has been refunded.`, 'error']
    );

    saveDb();
    res.json({ message: 'Withdrawal rejected and user refunded' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/charge-account — View charge account (all fees collected)
router.get('/charge-account', adminAuthMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const { page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    const result = db.exec(`
      SELECT * FROM charge_account 
      ORDER BY created_at DESC 
      LIMIT ${parseInt(limit)} OFFSET ${offset}
    `);
    const entries = rowsToObjects(result);

    const totalResult = db.exec(`SELECT SUM(amount_collected) as total, COUNT(*) as count FROM charge_account`);
    const totalRow = totalResult[0]?.values[0];

    const byTypeResult = db.exec(`SELECT source_type, SUM(amount_collected) as total FROM charge_account GROUP BY source_type`);
    const byType = rowsToObjects(byTypeResult);

    res.json({
      entries,
      total_collected: totalRow?.[0] || 0,
      total_entries: totalRow?.[1] || 0,
      breakdown_by_type: byType,
      page: parseInt(page),
      limit: parseInt(limit),
    });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/admin/transactions — All transactions overview
router.get('/transactions', adminAuthMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const { page = 1, limit = 20, type } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let whereClause = '1=1';
    if (type) whereClause += ` AND t.type = '${type}'`;

    const result = db.exec(`
      SELECT t.*,
        u_sender.first_name || ' ' || u_sender.last_name AS sender_name,
        u_sender.account_number AS sender_account,
        u_receiver.first_name || ' ' || u_receiver.last_name AS receiver_name,
        u_receiver.account_number AS receiver_account
      FROM transactions t
      LEFT JOIN users u_sender ON t.sender_id = u_sender.id
      LEFT JOIN users u_receiver ON t.receiver_id = u_receiver.id
      WHERE ${whereClause}
      ORDER BY t.created_at DESC
      LIMIT ${parseInt(limit)} OFFSET ${offset}
    `);
    const transactions = rowsToObjects(result);

    const countResult = db.exec(`SELECT COUNT(*) as count FROM transactions t WHERE ${whereClause}`);
    const total = countResult[0]?.values[0][0] || 0;

    res.json({ transactions, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/admin/crypto/:symbol — Update crypto price data
router.put('/crypto/:symbol', adminAuthMiddleware, async (req, res) => {
  try {
    const { price, change_24h, market_cap, market_trend } = req.body;
    const db = await getDb();

    db.run(
      `UPDATE crypto_data SET price = ?, change_24h = ?, market_cap = ?, market_trend = ?, updated_at = CURRENT_TIMESTAMP WHERE symbol = ?`,
      [price, change_24h, market_cap, market_trend, req.params.symbol.toUpperCase()]
    );
    saveDb();

    res.json({ message: 'Crypto data updated' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
