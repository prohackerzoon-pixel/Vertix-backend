const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth');
const { getDb } = require('../database/db');
const { rowsToObjects, rowToObject } = require('../utils/helpers');

// GET /api/transactions — Full transaction history
router.get('/', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const userId = req.user.id;
    const { page = 1, limit = 20, type, start_date, end_date, search } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let conditions = [`(t.sender_id = ${userId} OR t.receiver_id = ${userId})`];

    if (type) conditions.push(`t.type = '${type}'`);
    if (start_date) conditions.push(`DATE(t.created_at) >= '${start_date}'`);
    if (end_date) conditions.push(`DATE(t.created_at) <= '${end_date}'`);
    if (search) conditions.push(`(t.description LIKE '%${search}%')`);

    const whereClause = conditions.join(' AND ');

    const result = db.exec(`
      SELECT 
        t.*,
        u_sender.first_name || ' ' || u_sender.last_name AS sender_name,
        u_sender.account_number AS sender_account,
        u_receiver.first_name || ' ' || u_receiver.last_name AS receiver_name,
        u_receiver.account_number AS receiver_account,
        CASE WHEN t.receiver_id = ${userId} THEN 'credit' ELSE 'debit' END AS direction
      FROM transactions t
      LEFT JOIN users u_sender ON t.sender_id = u_sender.id
      LEFT JOIN users u_receiver ON t.receiver_id = u_receiver.id
      WHERE ${whereClause}
      ORDER BY t.created_at DESC
      LIMIT ${parseInt(limit)} OFFSET ${offset}
    `);

    const transactions = rowsToObjects(result);

    const countResult = db.exec(`
      SELECT COUNT(*) as count FROM transactions t WHERE ${whereClause}
    `);
    const total = countResult[0]?.values[0][0] || 0;

    // Summary stats
    const summaryResult = db.exec(`
      SELECT 
        SUM(CASE WHEN receiver_id = ${userId} THEN net_amount ELSE 0 END) as total_credited,
        SUM(CASE WHEN sender_id = ${userId} THEN amount ELSE 0 END) as total_debited,
        SUM(CASE WHEN sender_id = ${userId} OR receiver_id = ${userId} THEN fee ELSE 0 END) as total_fees
      FROM transactions
      WHERE sender_id = ${userId} OR receiver_id = ${userId}
    `);
    const summary = rowToObject(summaryResult);

    res.json({
      transactions,
      total,
      page: parseInt(page),
      limit: parseInt(limit),
      totalPages: Math.ceil(total / parseInt(limit)),
      summary: {
        total_credited: summary?.total_credited || 0,
        total_debited: summary?.total_debited || 0,
        total_fees: summary?.total_fees || 0,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/transactions/:id — Get a single transaction receipt
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const userId = req.user.id;

    const result = db.exec(`
      SELECT 
        t.*,
        u_sender.first_name || ' ' || u_sender.last_name AS sender_name,
        u_sender.account_number AS sender_account,
        u_receiver.first_name || ' ' || u_receiver.last_name AS receiver_name,
        u_receiver.account_number AS receiver_account
      FROM transactions t
      LEFT JOIN users u_sender ON t.sender_id = u_sender.id
      LEFT JOIN users u_receiver ON t.receiver_id = u_receiver.id
      WHERE t.id = ${req.params.id} AND (t.sender_id = ${userId} OR t.receiver_id = ${userId})
      LIMIT 1
    `);

    const transaction = rowToObject(result);
    if (!transaction) return res.status(404).json({ error: 'Transaction not found' });

    res.json({ transaction });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
