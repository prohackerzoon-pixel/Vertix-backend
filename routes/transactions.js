// routes/transactions.js
const router = require('express').Router();
const auth   = require('../middleware/auth');
const { getDb }        = require('../database/db');
const { esc, rowsToArr, firstRow } = require('../utils/helpers');

/* GET /api/transactions */
router.get('/', auth, (req, res) => {
  try {
    const { search, type, start_date, end_date, limit = 50, offset = 0 } = req.query;
    const db = getDb();

    let where = `(sender_id=${req.user.id} OR receiver_id=${req.user.id})`;
    if (type)       where += ` AND type='${esc(type)}'`;
    if (search)     where += ` AND description LIKE '%${esc(search)}%'`;
    if (start_date) where += ` AND date(created_at) >= '${esc(start_date)}'`;
    if (end_date)   where += ` AND date(created_at) <= '${esc(end_date)}'`;

    const rows  = rowsToArr(db.exec(
      `SELECT * FROM transactions WHERE ${where} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`
    ));
    const total = db.exec(`SELECT COUNT(*) FROM transactions WHERE ${where}`)[0].values[0][0];

    res.json({ transactions: rows, total });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* GET /api/transactions/:id */
router.get('/:id', auth, (req, res) => {
  try {
    const db  = getDb();
    const row = firstRow(db.exec(
      `SELECT * FROM transactions WHERE id=${req.params.id}
       AND (sender_id=${req.user.id} OR receiver_id=${req.user.id}) LIMIT 1`
    ));
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.json({ transaction: row });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
