const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth');
const { getDb, saveDb } = require('../database/db');
const { applyFee, convertToUSD, rowToObject, rowsToObjects, CURRENCY_RATES } = require('../utils/helpers');

// GET /api/deposits/currencies — Get supported currencies
router.get('/currencies', (req, res) => {
  const currencies = Object.keys(CURRENCY_RATES).map(code => ({
    code,
    rate_to_usd: CURRENCY_RATES[code],
  }));
  res.json({ currencies });
});

// POST /api/deposits — Make a deposit
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { amount, currency, payment_method } = req.body;

    if (!amount || !currency) {
      return res.status(400).json({ error: 'Amount and currency are required' });
    }

    if (isNaN(amount) || parseFloat(amount) <= 0) {
      return res.status(400).json({ error: 'Amount must be a positive number' });
    }

    const currencyUpper = currency.toUpperCase();
    if (!CURRENCY_RATES[currencyUpper]) {
      return res.status(400).json({ error: `Currency ${currency} is not supported` });
    }

    const parsedAmount = parseFloat(amount);
    const convertedUSD = convertToUSD(parsedAmount, currencyUpper);
    const { fee, netAmount } = applyFee(convertedUSD);

    const db = await getDb();
    const userId = req.user.id;

    // Insert deposit record
    db.run(
      `INSERT INTO deposits (user_id, amount_original, currency, converted_usd, fee, net_amount, payment_method, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, parsedAmount, currencyUpper, convertedUSD, fee, netAmount, payment_method || 'card', 'completed']
    );

    // Get deposit ID
    const depositResult = db.exec(`SELECT last_insert_rowid() as id`);
    const depositId = depositResult[0].values[0][0];

    // Update user balance
    db.run(`UPDATE users SET balance_usd = balance_usd + ? WHERE id = ?`, [netAmount, userId]);

    // Log fee to charge account
    db.run(
      `INSERT INTO charge_account (amount_collected, source_type, source_id) VALUES (?, ?, ?)`,
      [fee, 'deposit', depositId]
    );

    // Create transaction record
    db.run(
      `INSERT INTO transactions (sender_id, receiver_id, amount, fee, net_amount, description, type, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [null, userId, convertedUSD, fee, netAmount, `Deposit via ${payment_method || 'card'} (${parsedAmount} ${currencyUpper})`, 'deposit', 'completed']
    );

    // Notification
    db.run(
      `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)`,
      [userId, 'Deposit Successful', `Your deposit of ${parsedAmount} ${currencyUpper} ($${convertedUSD} USD) was received. After 30% fee ($${fee}), $${netAmount} was added to your balance.`, 'success']
    );

    saveDb();

    // Get updated balance
    const userResult = db.exec(`SELECT balance_usd FROM users WHERE id = ${userId} LIMIT 1`);
    const updatedBalance = rowToObject(userResult)?.balance_usd;

    res.status(201).json({
      message: 'Deposit successful',
      deposit: {
        id: depositId,
        amount_original: parsedAmount,
        currency: currencyUpper,
        converted_usd: convertedUSD,
        fee,
        net_amount: netAmount,
        status: 'completed',
      },
      new_balance: updatedBalance,
    });
  } catch (err) {
    console.error('Deposit error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/deposits — Get user's deposit history
router.get('/', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const { page = 1, limit = 10 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    const result = db.exec(`
      SELECT * FROM deposits 
      WHERE user_id = ${req.user.id}
      ORDER BY created_at DESC
      LIMIT ${parseInt(limit)} OFFSET ${offset}
    `);
    const deposits = rowsToObjects(result);

    const countResult = db.exec(`SELECT COUNT(*) as count FROM deposits WHERE user_id = ${req.user.id}`);
    const total = countResult[0]?.values[0][0] || 0;

    res.json({ deposits, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
