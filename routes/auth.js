// routes/auth.js
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const { getDb, save }  = require('../database/db');
const { esc, generateAccountNumber, firstRow } = require('../utils/helpers');
const SECRET = process.env.JWT_SECRET || 'vertix_jwt_secret_2024';

/* POST /api/auth/signup */
router.post('/signup', async (req, res) => {
  try {
    const { first_name, last_name, email, username, phone, password, confirm_password } = req.body;

    if (!first_name || !last_name || !email || !username || !password)
      return res.status(400).json({ error: 'All fields are required' });
    if (password !== confirm_password)
      return res.status(400).json({ error: 'Passwords do not match' });
    if (password.length < 6)
      return res.status(400).json({ error: 'Password must be at least 6 characters' });

    const db = getDb();

    const existing = firstRow(db.exec(
      `SELECT id FROM users WHERE email='${esc(email)}' OR username='${esc(username)}' LIMIT 1`
    ));
    if (existing)
      return res.status(400).json({ error: 'Email or username already taken' });

    const hash    = await bcrypt.hash(password, 10);
    const accNum  = generateAccountNumber();

    db.run(
      `INSERT INTO users(first_name,last_name,email,username,phone,password_hash,account_number)
       VALUES('${esc(first_name)}','${esc(last_name)}','${esc(email)}',
              '${esc(username.toLowerCase())}','${esc(phone||'')}','${hash}','${accNum}')`
    );
    save();

    const user = firstRow(db.exec(
      `SELECT id,first_name,last_name,email,username,phone,account_number,balance_usd,status,created_at
       FROM users WHERE account_number='${accNum}' LIMIT 1`
    ));

    const token = jwt.sign({ id: user.id, username: user.username, isAdmin: false }, SECRET, { expiresIn: '7d' });
    res.json({ token, user });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* POST /api/auth/login */
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password required' });

    const db  = getDb();
    const row = firstRow(db.exec(`SELECT * FROM users WHERE username='${esc(username)}' LIMIT 1`));

    if (!row)              return res.status(401).json({ error: 'Invalid username or password' });
    if (row.status === 'frozen') return res.status(403).json({ error: 'Account frozen. Contact support.' });

    const ok = await bcrypt.compare(password, row.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid username or password' });

    const { password_hash, ...user } = row;
    const token = jwt.sign({ id: user.id, username: user.username, isAdmin: false }, SECRET, { expiresIn: '7d' });
    res.json({ token, user });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
