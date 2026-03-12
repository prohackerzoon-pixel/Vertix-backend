const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth');
const { getDb, saveDb } = require('../database/db');
const { applyFee, rowToObject, rowsToObjects } = require('../utils/helpers');

// POST /api/withdrawals — Request a withdrawal
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { amount, bank_name, bank_account_number, account_name } = req.body;

    if (!amount || !bank_name || !bank_account_number || !account_name) {
      return res.status(400).json({ error: 'Amount, bank name, account number, and account name are required' });
    }

    if (isNaN(amount) || parseFloat(amount) <= 0) {
      return res.status(400).json({ error: 'Amount must be a positive number' });
    }

    const parsedAmount = parseFloat(amount);
    const { fee, netAmount } = applyFee(parsedAmount);

    const db = await getDb();
    const userId = req.user.id;

    // Check balance
    const userResult = db.exec(`SELECT balance_usd FROM users WHERE id = ${userId} LIMIT 1`);
    const user = rowToObject(userResult);

    if (user.balance_usd < parsedAmount) {
      return res.status(400).json({ error: `Insufficient balance. You need $${parsedAmount} but have $${user.balance_usd.toFixed(2)}` });
    }

    // Deduct from user balance (held pending approval)
    db.run(`UPDATE users SET balance_usd = balance_usd - ? WHERE id = ?`, [parsedAmount, userId]);

    // Insert withdrawal request
    db.run(
      `INSERT INTO withdrawals (user_id, amount, fee, net_amount, bank_name, bank_account_number, account_name, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, parsedAmount, fee, netAmount, bank_name, bank_account_number, account_name, 'pending']
    );

    const wdResult = db.exec(`SELECT last_insert_rowid() as id`);
    const withdrawalId = wdResult[0].values[0][0];

    // Notification
    db.run(
      `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)`,
      [userId, 'Withdrawal Request Submitted', `Your withdrawal request of $${parsedAmount} has been submitted and is pending admin approval. After 30% fee ($${fee}), you will receive $${netAmount}.`, 'info']
    );

    saveDb();

    // Get updated balance
    const updatedUserResult = db.exec(`SELECT balance_usd FROM users WHERE id = ${userId} LIMIT 1`);
    const newBalance = rowToObject(updatedUserResult)?.balance_usd;

    res.status(201).json({
      message: 'Withdrawal request submitted successfully. Awaiting admin approval.',
      withdrawal: {
        id: withdrawalId,
        amount: parsedAmount,
        fee,
        net_amount: netAmount,
        bank_name,
        bank_account_number,
        account_name,
        status: 'pending',
      },
      new_balance: newBalance,
    });
  } catch (err) {
    console.error('Withdrawal error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/withdrawals — Get user's withdrawal history
router.get('/', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const { page = 1, limit = 10, status } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let query = `SELECT * FROM withdrawals WHERE user_id = ${req.user.id}`;
    if (status) query += ` AND status = '${status}'`;
    query += ` ORDER BY created_at DESC LIMIT ${parseInt(limit)} OFFSET ${offset}`;

    const result = db.exec(query);
    const withdrawals = rowsToObjects(result);

    res.json({ withdrawals, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/withdrawals/:id — Get specific withdrawal
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const result = db.exec(`SELECT * FROM withdrawals WHERE id = ${req.params.id} AND user_id = ${req.user.id} LIMIT 1`);
    const withdrawal = rowToObject(result);

    if (!withdrawal) return res.status(404).json({ error: 'Withdrawal not found' });

    res.json({ withdrawal });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
