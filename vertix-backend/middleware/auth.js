const jwt = require('jsonwebtoken');
const { getDb } = require('../database/db');

async function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authorization token required' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const db = await getDb();
    const result = db.exec(`SELECT * FROM users WHERE id = ${decoded.id} LIMIT 1`);

    if (!result[0] || result[0].values.length === 0) {
      return res.status(401).json({ error: 'User not found' });
    }

    const cols = result[0].columns;
    const row = result[0].values[0];
    const user = {};
    cols.forEach((col, i) => (user[col] = row[i]));

    if (user.is_frozen) {
      return res.status(403).json({ error: 'Account is frozen. Contact support.' });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = authMiddleware;
