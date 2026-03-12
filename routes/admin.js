// routes/admin.js  — all admin panel endpoints
const router    = require('express').Router();
const adminAuth = require('../middleware/adminAuth');
const { getDb, save }  = require('../database/db');
const { esc, rowsToArr, firstRow, pushNotif } = require('../utils/helpers');

/* ── helper: random code ─────────────────────────────────── */
function genCode(len = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < len; i++)
    code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

/* ═══════════════════════════════════════════════════════════
   DASHBOARD
═══════════════════════════════════════════════════════════ */
router.get('/dashboard', adminAuth, (req, res) => {
  try {
    const db = getDb();
    const v  = q => db.exec(q)[0].values[0][0] ?? 0;

    res.json({
      totalUsers:    v(`SELECT COUNT(*) FROM users WHERE username != 'admin1'`),
      activeUsers:   v(`SELECT COUNT(*) FROM users WHERE status='active' AND username != 'admin1'`),
      frozenUsers:   v(`SELECT COUNT(*) FROM users WHERE status='frozen'`),
      totalDeposits: v(`SELECT COALESCE(SUM(amount_usd),0) FROM deposits`),
      totalTransfers:v(`SELECT COALESCE(SUM(amount),0) FROM transfers`),
      totalWd:       v(`SELECT COALESCE(SUM(amount),0) FROM withdrawals`),
      pendingWd:     v(`SELECT COUNT(*) FROM withdrawals WHERE status='pending'`),
      totalFees:     v(`SELECT COALESCE(SUM(amount),0) FROM charge_account`),
      unreadChats:   v(`SELECT COUNT(*) FROM chat_messages WHERE sender_type='user' AND is_read=0`),
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ═══════════════════════════════════════════════════════════
   USERS
═══════════════════════════════════════════════════════════ */

/* GET /api/admin/users */
router.get('/users', adminAuth, (req, res) => {
  try {
    const db = getDb();
    const { search } = req.query;
    let where = `username != 'admin1'`;
    if (search)
      where += ` AND (first_name LIKE '%${esc(search)}%' OR last_name LIKE '%${esc(search)}%'
                  OR email LIKE '%${esc(search)}%' OR account_number LIKE '%${esc(search)}%')`;
    const rows = rowsToArr(db.exec(
      `SELECT id,first_name,last_name,email,username,phone,account_number,balance_usd,status,created_at
       FROM users WHERE ${where} ORDER BY created_at DESC`
    ));
    res.json({ users: rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* GET /api/admin/users/:id */
router.get('/users/:id', adminAuth, (req, res) => {
  try {
    const db  = getDb();
    const row = firstRow(db.exec(
      `SELECT id,first_name,last_name,email,username,phone,account_number,balance_usd,status,created_at
       FROM users WHERE id=${req.params.id} LIMIT 1`
    ));
    if (!row) return res.status(404).json({ error: 'User not found' });
    res.json({ user: row });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* PUT /api/admin/users/:id/balance  — add | subtract | set */
router.put('/users/:id/balance', adminAuth, (req, res) => {
  try {
    const { type, amount } = req.body;   // type: 'add' | 'subtract' | 'set'
    const db  = getDb();
    const amt = parseFloat(amount);

    if (type === 'set')
      db.run(`UPDATE users SET balance_usd=${amt} WHERE id=${req.params.id}`);
    else if (type === 'subtract')
      db.run(`UPDATE users SET balance_usd=MAX(0,balance_usd-${amt}) WHERE id=${req.params.id}`);
    else
      db.run(`UPDATE users SET balance_usd=balance_usd+${amt} WHERE id=${req.params.id}`);

    pushNotif(db, req.params.id,
      'Account Balance Updated',
      'Your balance has been updated by the admin team.',
      'info'
    );
    save();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* PUT /api/admin/users/:id/status  — freeze | unfreeze */
router.put('/users/:id/status', adminAuth, (req, res) => {
  try {
    const { status } = req.body;   // 'active' | 'frozen'
    const db = getDb();
    db.run(`UPDATE users SET status='${esc(status)}' WHERE id=${req.params.id}`);
    pushNotif(db, req.params.id,
      status === 'frozen' ? 'Account Frozen' : 'Account Reactivated',
      status === 'frozen'
        ? 'Your account has been frozen. Contact support for assistance.'
        : 'Your account has been reactivated. You can now log in.',
      status === 'frozen' ? 'error' : 'success'
    );
    save();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ═══════════════════════════════════════════════════════════
   WITHDRAWALS
═══════════════════════════════════════════════════════════ */

/* GET /api/admin/withdrawals */
router.get('/withdrawals', adminAuth, (req, res) => {
  try {
    const db = getDb();
    const { status } = req.query;
    const where = status ? `w.status='${esc(status)}'` : '1=1';
    const rows  = rowsToArr(db.exec(
      `SELECT w.*, u.first_name, u.last_name, u.account_number
       FROM withdrawals w
       JOIN users u ON w.user_id = u.id
       WHERE ${where} ORDER BY w.created_at DESC`
    ));
    res.json({ withdrawals: rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* PUT /api/admin/withdrawals/:id  — approve | reject */
router.put('/withdrawals/:id', adminAuth, (req, res) => {
  try {
    const { status, admin_note = '' } = req.body;   // 'approved' | 'rejected'
    const db  = getDb();
    const row = firstRow(db.exec(
      `SELECT user_id, amount FROM withdrawals WHERE id=${req.params.id} LIMIT 1`
    ));
    if (!row) return res.status(404).json({ error: 'Withdrawal not found' });

    db.run(
      `UPDATE withdrawals SET status='${esc(status)}', admin_note='${esc(admin_note)}',
       updated_at=datetime('now') WHERE id=${req.params.id}`
    );

    if (status === 'rejected') {
      /* refund */
      db.run(`UPDATE users SET balance_usd=balance_usd+${row.amount} WHERE id=${row.user_id}`);
      pushNotif(db, row.user_id,
        'Withdrawal Rejected',
        `Your withdrawal of $${row.amount} was rejected. Funds returned to your balance. Note: ${admin_note}`,
        'error'
      );
    } else {
      pushNotif(db, row.user_id,
        'Withdrawal Approved',
        `Your withdrawal of $${row.amount} has been approved and is being processed.`,
        'success'
      );
    }

    save();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ═══════════════════════════════════════════════════════════
   TRANSACTIONS
═══════════════════════════════════════════════════════════ */

/* GET /api/admin/transactions */
router.get('/transactions', adminAuth, (req, res) => {
  try {
    const db = getDb();
    const { type, limit = 100 } = req.query;
    const where = type ? `type='${esc(type)}'` : '1=1';
    const rows  = rowsToArr(db.exec(
      `SELECT t.*,
              u1.first_name||' '||u1.last_name AS sender_name,
              u2.first_name||' '||u2.last_name AS receiver_name
       FROM transactions t
       LEFT JOIN users u1 ON t.sender_id   = u1.id
       LEFT JOIN users u2 ON t.receiver_id = u2.id
       WHERE ${where} ORDER BY t.created_at DESC LIMIT ${limit}`
    ));
    res.json({ transactions: rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ═══════════════════════════════════════════════════════════
   CHARGE ACCOUNT (fee ledger)
═══════════════════════════════════════════════════════════ */

/* GET /api/admin/charges */
router.get('/charges', adminAuth, (req, res) => {
  try {
    const db    = getDb();
    const rows  = rowsToArr(db.exec(
      `SELECT ca.*, u.first_name||' '||u.last_name AS user_name
       FROM charge_account ca
       LEFT JOIN users u ON ca.user_id = u.id
       ORDER BY ca.created_at DESC LIMIT 200`
    ));
    const total = db.exec(`SELECT COALESCE(SUM(amount),0) FROM charge_account`)[0].values[0][0];
    res.json({ charges: rows, total });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ═══════════════════════════════════════════════════════════
   CRYPTO MANAGEMENT
═══════════════════════════════════════════════════════════ */

/* GET /api/admin/crypto */
router.get('/crypto', adminAuth, (req, res) => {
  try {
    const db   = getDb();
    const rows = rowsToArr(db.exec(`SELECT * FROM crypto_prices ORDER BY id ASC`));
    res.json({ coins: rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* PUT /api/admin/crypto/:symbol */
router.put('/crypto/:symbol', adminAuth, (req, res) => {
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

/* ═══════════════════════════════════════════════════════════
   ADMIN CHAT
═══════════════════════════════════════════════════════════ */

/* GET /api/admin/chat/conversations  — list all users who have chatted */
router.get('/chat/conversations', adminAuth, (req, res) => {
  try {
    const db   = getDb();
    const rows = rowsToArr(db.exec(
      `SELECT
         u.id, u.first_name, u.last_name, u.username, u.account_number,
         (SELECT COUNT(*) FROM chat_messages cm
          WHERE cm.user_id=u.id AND cm.sender_type='user' AND cm.is_read=0) AS unread,
         (SELECT message FROM chat_messages cm2
          WHERE cm2.user_id=u.id ORDER BY cm2.created_at DESC LIMIT 1)       AS last_msg,
         (SELECT created_at FROM chat_messages cm3
          WHERE cm3.user_id=u.id ORDER BY cm3.created_at DESC LIMIT 1)       AS last_time
       FROM users u
       WHERE EXISTS (SELECT 1 FROM chat_messages cm WHERE cm.user_id=u.id)
         AND u.username != 'admin1'
       ORDER BY last_time DESC`
    ));
    res.json({ conversations: rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* GET /api/admin/chat/messages/:userId */
router.get('/chat/messages/:userId', adminAuth, (req, res) => {
  try {
    const db   = getDb();
    const rows = rowsToArr(db.exec(
      `SELECT id,sender_type,message,message_type,file_data,is_read,created_at
       FROM chat_messages WHERE user_id=${req.params.userId}
       ORDER BY created_at ASC LIMIT 200`
    ));
    /* mark user messages as read */
    db.run(
      `UPDATE chat_messages SET is_read=1
       WHERE user_id=${req.params.userId} AND sender_type='user' AND is_read=0`
    );
    save();
    res.json({ messages: rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* POST /api/admin/chat/messages/:userId  — admin sends message to user */
router.post('/chat/messages/:userId', adminAuth, (req, res) => {
  try {
    const { message, message_type = 'text' } = req.body;
    if (!message) return res.status(400).json({ error: 'Message required' });

    const db = getDb();
    db.run(
      `INSERT INTO chat_messages(user_id,sender_type,message,message_type,is_read)
       VALUES(${req.params.userId},'admin','${esc(message)}','${esc(message_type)}',0)`
    );
    save();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* POST /api/admin/chat/generate-code/:userId/:type
   type: withdrawal_token | winner_code | state_pin */
router.post('/chat/generate-code/:userId/:type', adminAuth, (req, res) => {
  try {
    const { userId, type } = req.params;
    const validTypes = ['withdrawal_token', 'winner_code', 'state_pin'];
    if (!validTypes.includes(type))
      return res.status(400).json({ error: 'Invalid code type' });

    const db   = getDb();
    const code = genCode(type === 'state_pin' ? 6 : 8);

    /* store new code — previous unused codes remain valid (codes never expire, only single-use) */
    db.run(
      `INSERT INTO withdrawal_codes(user_id,code_type,code_value,is_used)
       VALUES(${userId},'${esc(type)}','${code}',0)`
    );

    /* send it as a chat message to the user */
    const labels = {
      withdrawal_token: '🔐 Withdrawal Token',
      winner_code:      '🏆 Winner Code',
      state_pin:        '📍 State Pin',
    };
    const chatMsg =
      `${labels[type]}: ${code}\n\nCopy this code and enter it in the withdrawal verification step. This code is single-use only.`;

    db.run(
      `INSERT INTO chat_messages(user_id,sender_type,message,message_type,is_read)
       VALUES(${userId},'admin','${esc(chatMsg)}','code',0)`
    );

    /* notify user */
    pushNotif(db, userId,
      `${labels[type]} Ready`,
      `Your ${labels[type]} has been sent to Admin Chat. Open chat to view it.`,
      'info'
    );

    save();
    res.json({ success: true, code });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* GET /api/admin/chat/unread-total */
router.get('/chat/unread-total', adminAuth, (req, res) => {
  try {
    const db    = getDb();
    const count = db.exec(
      `SELECT COUNT(*) FROM chat_messages WHERE sender_type='user' AND is_read=0`
    )[0].values[0][0];
    res.json({ unread: count });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
