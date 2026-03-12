// routes/adminAuth.js
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const { getDb }   = require('../database/db');
const { firstRow } = require('../utils/helpers');
const SECRET = process.env.JWT_SECRET || 'vertix_jwt_secret_2024';

/* POST /api/admin/auth/login */
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (username !== 'admin1')
      return res.status(401).json({ error: 'Invalid credentials' });

    const db  = getDb();
    const row = firstRow(db.exec(`SELECT * FROM users WHERE username='admin1' LIMIT 1`));
    if (!row) return res.status(401).json({ error: 'Admin not found' });

    const ok = await bcrypt.compare(password, row.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign(
      { id: row.id, username: row.username, isAdmin: true },
      SECRET, { expiresIn: '12h' }
    );
    res.json({ token, admin: { id: row.id, username: row.username } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
