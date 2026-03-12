const jwt = require('jsonwebtoken');
const { getDb } = require('../database/db');

async function adminAuthMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Admin authorization token required' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (decoded.role !== 'admin' && decoded.role !== 'superadmin') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    const db = await getDb();
    const result = db.exec(`SELECT * FROM admins WHERE id = ${decoded.id} LIMIT 1`);

    if (!result[0] || result[0].values.length === 0) {
      return res.status(401).json({ error: 'Admin not found' });
    }

    const cols = result[0].columns;
    const row = result[0].values[0];
    const admin = {};
    cols.forEach((col, i) => (admin[col] = row[i]));

    req.admin = admin;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = adminAuthMiddleware;
