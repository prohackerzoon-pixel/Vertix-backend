const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth');
const { getDb, saveDb } = require('../database/db');
const { rowsToObjects, rowToObject } = require('../utils/helpers');

// GET /api/crypto — Get all tracked coins
router.get('/', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const result = db.exec(`SELECT * FROM crypto_data ORDER BY market_cap DESC`);
    const coins = rowsToObjects(result);

    res.json({ coins });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/crypto/:symbol — Get single coin
router.get('/:symbol', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const result = db.exec(`SELECT * FROM crypto_data WHERE symbol = '${req.params.symbol.toUpperCase()}' LIMIT 1`);
    const coin = rowToObject(result);

    if (!coin) return res.status(404).json({ error: 'Coin not found' });

    res.json({ coin });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/crypto/update — Admin-style update of crypto prices (for dev/testing or webhook integration)
router.put('/update', authMiddleware, async (req, res) => {
  try {
    const { symbol, price, change_24h, market_cap, market_trend } = req.body;

    if (!symbol || !price) {
      return res.status(400).json({ error: 'Symbol and price are required' });
    }

    const db = await getDb();
    db.run(
      `UPDATE crypto_data SET price = ?, change_24h = ?, market_cap = ?, market_trend = ?, updated_at = CURRENT_TIMESTAMP WHERE symbol = ?`,
      [price, change_24h || 0, market_cap || 0, market_trend || 'neutral', symbol.toUpperCase()]
    );
    saveDb();

    res.json({ message: 'Crypto data updated' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
