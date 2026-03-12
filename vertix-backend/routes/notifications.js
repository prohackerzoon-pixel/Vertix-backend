const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth');
const { getDb, saveDb } = require('../database/db');
const { rowsToObjects } = require('../utils/helpers');

// GET /api/notifications — Get all notifications
router.get('/', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const { page = 1, limit = 20, unread_only } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let query = `SELECT * FROM notifications WHERE user_id = ${req.user.id}`;
    if (unread_only === 'true') query += ` AND is_read = 0`;
    query += ` ORDER BY created_at DESC LIMIT ${parseInt(limit)} OFFSET ${offset}`;

    const result = db.exec(query);
    const notifications = rowsToObjects(result);

    const countResult = db.exec(`SELECT COUNT(*) as count FROM notifications WHERE user_id = ${req.user.id} AND is_read = 0`);
    const unreadCount = countResult[0]?.values[0][0] || 0;

    res.json({ notifications, unreadCount, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/notifications/:id/read — Mark a notification as read
router.put('/:id/read', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    db.run(`UPDATE notifications SET is_read = 1 WHERE id = ${req.params.id} AND user_id = ${req.user.id}`);
    saveDb();
    res.json({ message: 'Notification marked as read' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/notifications/read-all — Mark all as read
router.put('/read-all', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    db.run(`UPDATE notifications SET is_read = 1 WHERE user_id = ${req.user.id}`);
    saveDb();
    res.json({ message: 'All notifications marked as read' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
