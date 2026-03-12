// routes/deposits.js
const router = require('express').Router();
const auth   = require('../middleware/auth');
const { getDb, save }  = require('../database/db');
const { esc, applyFee, toUSD, CURRENCY_RATES, pushNotif, rowsToArr } = require('../utils/helpers');

/* POST /api/deposits */
router.post('/', auth, (req, res) => {
  try {
    const { amount_original, currency, payment_method = 'paypal', reference = '' } = req.body;
    if (!amount_original || !currency)
      return res.status(400).json({ error: 'Amount and currency required' });
    if (parseFloat(amount_original) <= 0)
      return res.status(400).json({ error: 'Amount must be greater than 0' });

    const db         = getDb();
    const amount_usd = toUSD(parseFloat(amount_original), currency);
    const { fee, net } = applyFee(amount_usd);

    db.run(
      `INSERT INTO deposits(user_id,amount_original,currency,amount_usd,fee,net_amount,payment_method,reference)
       VALUES(${req.user.id},${amount_original},'${esc(currency)}',${amount_usd},${fee},${net},
              '${esc(payment_method)}','${esc(reference)}')`
    );
    db.run(`UPDATE users SET balance_usd = balance_usd + ${net} WHERE id=${req.user.id}`);
    db.run(
      `INSERT INTO transactions(type,receiver_id,amount,fee,net_amount,description)
       VALUES('deposit',${req.user.id},${amount_usd},${fee},${net},
              'Deposit via ${esc(payment_method)}')`
    );
    db.run(
      `INSERT INTO charge_account(source_type,source_id,user_id,amount,description)
       VALUES('deposit',${req.user.id},${req.user.id},${fee},'Deposit fee 30%')`
    );
    pushNotif(db, req.user.id,
      'Deposit Successful',
      `$${net} credited (after 30% fee) from a ${currency} deposit.`,
      'success'
    );
    save();

    res.json({ success: true, amount_usd, fee, net_amount: net });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* GET /api/deposits */
router.get('/', auth, (req, res) => {
  try {
    const db   = getDb();
    const rows = rowsToArr(db.exec(
      `SELECT * FROM deposits WHERE user_id=${req.user.id} ORDER BY created_at DESC LIMIT 50`
    ));
    res.json({ deposits: rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* GET /api/deposits/currencies */
router.get('/currencies', (_req, res) => {
  res.json({ currencies: Object.keys(CURRENCY_RATES), rates: CURRENCY_RATES });
});

module.exports = router;
