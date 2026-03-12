// routes/users.js
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const auth   = require('../middleware/auth');
const { getDb, save } = require('../database/db');
const { esc, firstRow, rowsToArr } = require('../utils/helpers');

/* GET /api/users/me */
router.get('/me', auth, (req, res) => {
  try {
    const db  = getDb();
    const row = firstRow(db.exec(
      `SELECT id,first_name,last_name,email,username,phone,account_number,balance_usd,status,created_at
       FROM users WHERE id=${req.user.id} LIMIT 1`
    ));
    if (!row) return res.status(404).json({ error: 'User not found' });
    res.json({ user: row });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* GET /api/users/dashboard */
router.get('/dashboard', auth, (req, res) => {
  try {
    const db  = getDb();
    const row = firstRow(db.exec(
      `SELECT id,first_name,last_name,email,username,phone,account_number,balance_usd,status
       FROM users WHERE id=${req.user.id} LIMIT 1`
    ));
    if (!row) return res.status(404).json({ error: 'User not found' });

    const recentTx = rowsToArr(db.exec(
      `SELECT * FROM transactions
       WHERE sender_id=${req.user.id} OR receiver_id=${req.user.id}
       ORDER BY created_at DESC LIMIT 5`
    ));

    const pendingWd = db.exec(
      `SELECT COUNT(*) FROM withdrawals WHERE user_id=${req.user.id} AND status='pending'`
    )[0].values[0][0];

    const unreadNotif = db.exec(
      `SELECT COUNT(*) FROM notifications WHERE user_id=${req.user.id} AND is_read=0`
    )[0].values[0][0];

    const unreadChat = db.exec(
      `SELECT COUNT(*) FROM chat_messages WHERE user_id=${req.user.id} AND sender_type='admin' AND is_read=0`
    )[0].values[0][0];

    res.json({ user: row, recentTx, pendingWd, unreadNotif, unreadChat });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* PUT /api/users/me  — update profile */
router.put('/me', auth, (req, res) => {
  try {
    const { first_name, last_name, phone } = req.body;
    const db = getDb();
    db.run(
      `UPDATE users SET first_name='${esc(first_name)}',last_name='${esc(last_name)}',
       phone='${esc(phone||'')}' WHERE id=${req.user.id}`
    );
    save();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* PUT /api/users/change-password */
router.put('/change-password', auth, async (req, res) => {
  try {
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password)
      return res.status(400).json({ error: 'Both fields required' });

    const db   = getDb();
    const row  = firstRow(db.exec(`SELECT password_hash FROM users WHERE id=${req.user.id}`));
    const ok   = await bcrypt.compare(current_password, row.password_hash);
    if (!ok) return res.status(400).json({ error: 'Current password is incorrect' });

    const hash = await bcrypt.hash(new_password, 10);
    db.run(`UPDATE users SET password_hash='${hash}' WHERE id=${req.user.id}`);
    save();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* GET /api/users/lookup/:accountNumber — find recipient */
router.get('/lookup/:accountNumber', auth, (req, res) => {
  try {
    const db  = getDb();
    const row = firstRow(db.exec(
      `SELECT id,first_name,last_name,account_number
       FROM users WHERE account_number='${esc(req.params.accountNumber)}'
       AND id != ${req.user.id} LIMIT 1`
    ));
    if (!row) return res.status(404).json({ error: 'Account not found' });
    res.json({ user: row });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
