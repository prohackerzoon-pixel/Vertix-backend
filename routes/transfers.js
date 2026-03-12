// routes/transfers.js
const router = require('express').Router();
const auth   = require('../middleware/auth');
const { getDb, save }  = require('../database/db');
const { esc, applyFee, firstRow, rowsToArr, pushNotif } = require('../utils/helpers');

/* POST /api/transfers */
router.post('/', auth, (req, res) => {
  try {
    const { recipient_account_number, amount, description = '' } = req.body;
    if (!recipient_account_number || !amount)
      return res.status(400).json({ error: 'Recipient and amount required' });

    const amt = parseFloat(amount);
    if (amt < 5) return res.status(400).json({ error: 'Minimum transfer is $5' });

    const db     = getDb();
    const sender = firstRow(db.exec(`SELECT * FROM users WHERE id=${req.user.id} LIMIT 1`));

    if (sender.balance_usd < amt)
      return res.status(400).json({ error: 'Insufficient balance' });

    const recipient = firstRow(db.exec(
      `SELECT * FROM users WHERE account_number='${esc(recipient_account_number)}'
       AND id != ${req.user.id} LIMIT 1`
    ));
    if (!recipient) return res.status(404).json({ error: 'Recipient account not found' });

    const { fee, net } = applyFee(amt);

    db.run(`UPDATE users SET balance_usd = balance_usd - ${amt}   WHERE id=${req.user.id}`);
    db.run(`UPDATE users SET balance_usd = balance_usd + ${net}   WHERE id=${recipient.id}`);
    db.run(
      `INSERT INTO transfers(sender_id,receiver_id,amount,fee,amount_received,description)
       VALUES(${req.user.id},${recipient.id},${amt},${fee},${net},'${esc(description)}')`
    );
    db.run(
      `INSERT INTO transactions(type,sender_id,receiver_id,amount,fee,net_amount,description)
       VALUES('transfer',${req.user.id},${recipient.id},${amt},${fee},${net},'${esc(description || 'Transfer')}')`
    );
    db.run(
      `INSERT INTO charge_account(source_type,source_id,user_id,amount,description)
       VALUES('transfer',${req.user.id},${req.user.id},${fee},'Transfer fee 30%')`
    );
    pushNotif(db, req.user.id,
      'Transfer Sent',
      `You sent $${amt}. ${recipient.first_name} received $${net}.`,
      'info'
    );
    pushNotif(db, recipient.id,
      'Money Received',
      `You received $${net} from ${sender.first_name} ${sender.last_name}.`,
      'success'
    );
    save();

    res.json({
      success: true,
      transfer: {
        amount: amt, fee, amount_received: net,
        recipient: `${recipient.first_name} ${recipient.last_name}`,
      },
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* GET /api/transfers */
router.get('/', auth, (req, res) => {
  try {
    const db   = getDb();
    const rows = rowsToArr(db.exec(
      `SELECT t.*,
              u1.first_name||' '||u1.last_name AS sender_name,
              u2.first_name||' '||u2.last_name AS receiver_name
       FROM transfers t
       LEFT JOIN users u1 ON t.sender_id   = u1.id
       LEFT JOIN users u2 ON t.receiver_id = u2.id
       WHERE t.sender_id=${req.user.id} OR t.receiver_id=${req.user.id}
       ORDER BY t.created_at DESC LIMIT 50`
    ));
    res.json({ transfers: rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
