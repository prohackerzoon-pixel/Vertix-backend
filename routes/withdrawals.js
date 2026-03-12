// routes/withdrawals.js
const router = require('express').Router();
const auth   = require('../middleware/auth');
const { getDb, save }  = require('../database/db');
const { esc, applyFee, firstRow, rowsToArr, pushNotif } = require('../utils/helpers');

/* POST /api/withdrawals */
router.post('/', auth, (req, res) => {
  try {
    const { amount, bank_name, bank_account_number, account_name } = req.body;
    if (!amount || !bank_name || !bank_account_number || !account_name)
      return res.status(400).json({ error: 'All fields are required' });

    const amt = parseFloat(amount);
    if (amt < 10) return res.status(400).json({ error: 'Minimum withdrawal is $10' });

    const db      = getDb();
    const balance = db.exec(`SELECT balance_usd FROM users WHERE id=${req.user.id}`)[0].values[0][0];
    if (balance < amt) return res.status(400).json({ error: 'Insufficient balance' });

    const { fee, net } = applyFee(amt);

    /* deduct immediately — refunded if admin rejects */
    db.run(`UPDATE users SET balance_usd = balance_usd - ${amt} WHERE id=${req.user.id}`);
    db.run(
      `INSERT INTO withdrawals(user_id,amount,fee,net_amount,bank_name,bank_account_number,account_name)
       VALUES(${req.user.id},${amt},${fee},${net},
              '${esc(bank_name)}','${esc(bank_account_number)}','${esc(account_name)}')`
    );
    db.run(
      `INSERT INTO transactions(type,sender_id,amount,fee,net_amount,description,status)
       VALUES('withdrawal',${req.user.id},${amt},${fee},${net},
              'Withdrawal to ${esc(bank_name)}','pending')`
    );
    db.run(
      `INSERT INTO charge_account(source_type,source_id,user_id,amount,description)
       VALUES('withdrawal',${req.user.id},${req.user.id},${fee},'Withdrawal fee 30%')`
    );
    pushNotif(db, req.user.id,
      'Withdrawal Submitted',
      `Your withdrawal of $${amt} is pending admin approval.`,
      'info'
    );
    save();

    res.json({ success: true, withdrawal: { amount: amt, fee, net_amount: net, status: 'pending' } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* GET /api/withdrawals */
router.get('/', auth, (req, res) => {
  try {
    const db   = getDb();
    const rows = rowsToArr(db.exec(
      `SELECT * FROM withdrawals WHERE user_id=${req.user.id} ORDER BY created_at DESC LIMIT 50`
    ));
    res.json({ withdrawals: rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* GET /api/withdrawals/:id */
router.get('/:id', auth, (req, res) => {
  try {
    const db  = getDb();
    const row = firstRow(db.exec(
      `SELECT * FROM withdrawals WHERE id=${req.params.id} AND user_id=${req.user.id} LIMIT 1`
    ));
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.json({ withdrawal: row });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
