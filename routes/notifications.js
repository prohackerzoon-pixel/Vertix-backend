// routes/notifications.js
const router = require('express').Router();
const auth   = require('../middleware/auth');
const { getDb, save } = require('../database/db');
const { rowsToArr }   = require('../utils/helpers');

/* GET /api/notifications */
router.get('/', auth, (req, res) => {
  try {
    const db   = getDb();
    const rows = rowsToArr(db.exec(
      `SELECT * FROM notifications WHERE user_id=${req.user.id} ORDER BY created_at DESC LIMIT 50`
    ));
    const unread = db.exec(
      `SELECT COUNT(*) FROM notifications WHERE user_id=${req.user.id} AND is_read=0`
    )[0].values[0][0];
    res.json({ notifications: rows, unread });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* PUT /api/notifications/:id/read */
router.put('/:id/read', auth, (req, res) => {
  try {
    const db = getDb();
    db.run(`UPDATE notifications SET is_read=1 WHERE id=${req.params.id} AND user_id=${req.user.id}`);
    save();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* PUT /api/notifications/read-all */
router.put('/read-all', auth, (req, res) => {
  try {
    const db = getDb();
    db.run(`UPDATE notifications SET is_read=1 WHERE user_id=${req.user.id}`);
    save();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
