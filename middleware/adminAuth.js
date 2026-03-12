// middleware/adminAuth.js  — protects admin routes
const jwt    = require('jsonwebtoken');
const SECRET = process.env.JWT_SECRET || 'vertix_jwt_secret_2024';

module.exports = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer '))
    return res.status(401).json({ error: 'Admin unauthorised' });
  try {
    const decoded = jwt.verify(header.slice(7), SECRET);
    if (!decoded.isAdmin)
      return res.status(403).json({ error: 'Admin access required' });
    req.admin = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Admin token invalid or expired' });
  }
};
