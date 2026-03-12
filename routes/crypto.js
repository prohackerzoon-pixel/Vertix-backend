// routes/crypto.js
const router    = require('express').Router();
const adminAuth = require('../middleware/adminAuth');
const { getDb, save } = require('../database/db');
const { esc, rowsToArr, firstRow } = require('../utils/helpers');

/* GET /api/crypto  — public */
router.get('/', (_req, res) => {
  try {
    const db   = getDb();
    const rows = rowsToArr(db.exec(`SELECT * FROM crypto_prices ORDER BY id ASC`));
    res.json({ coins: rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* GET /api/crypto/:symbol  — public */
router.get('/:symbol', (req, res) => {
  try {
    const db  = getDb();
    const row = firstRow(db.exec(
      `SELECT * FROM crypto_prices WHERE symbol='${esc(req.params.symbol.toUpperCase())}' LIMIT 1`
    ));
    if (!row) return res.status(404).json({ error: 'Coin not found' });
    res.json({ coin: row });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* PUT /api/crypto/:symbol  — admin only */
router.put('/:symbol', adminAuth, (req, res) => {
  try {
    const { price, change_24h, market_trend } = req.body;
    const db = getDb();
    db.run(
      `UPDATE crypto_prices
       SET price=${price}, change_24h=${change_24h},
           market_trend='${esc(market_trend)}', updated_at=datetime('now')
       WHERE symbol='${esc(req.params.symbol.toUpperCase())}'`
    );
    save();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
