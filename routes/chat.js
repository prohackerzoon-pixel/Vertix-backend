// routes/chat.js  — user-side chat with admin
const router = require('express').Router();
const auth   = require('../middleware/auth');
const { getDb, save } = require('../database/db');
const { esc, rowsToArr } = require('../utils/helpers');

/* GET /api/chat/messages  — fetch all messages for this user */
router.get('/messages', auth, (req, res) => {
  try {
    const db   = getDb();
    const rows = rowsToArr(db.exec(
      `SELECT id,sender_type,message,message_type,file_data,is_read,created_at
       FROM chat_messages WHERE user_id=${req.user.id} ORDER BY created_at ASC LIMIT 200`
    ));
    /* mark admin messages as read */
    db.run(
      `UPDATE chat_messages SET is_read=1
       WHERE user_id=${req.user.id} AND sender_type='admin' AND is_read=0`
    );
    save();
    res.json({ messages: rows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* POST /api/chat/messages  — user sends a message */
router.post('/messages', auth, (req, res) => {
  try {
    const { message, message_type = 'text', file_data } = req.body;
    if (!message && !file_data)
      return res.status(400).json({ error: 'Message or file required' });

    const db   = getDb();
    const fd   = file_data ? `'${esc(file_data)}'` : 'NULL';
    db.run(
      `INSERT INTO chat_messages(user_id,sender_type,message,message_type,file_data,is_read)
       VALUES(${req.user.id},'user','${esc(message||'')}','${esc(message_type)}',${fd},0)`
    );
    save();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* GET /api/chat/unread  — how many unread admin messages */
router.get('/unread', auth, (req, res) => {
  try {
    const db    = getDb();
    const count = db.exec(
      `SELECT COUNT(*) FROM chat_messages
       WHERE user_id=${req.user.id} AND sender_type='admin' AND is_read=0`
    )[0].values[0][0];
    res.json({ unread: count });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* POST /api/chat/verify-code  — verify a withdrawal step code */
router.post('/verify-code', auth, (req, res) => {
  try {
    const { code_type, code_value } = req.body;
    if (!code_type || !code_value)
      return res.status(400).json({ error: 'code_type and code_value required' });

    const db  = getDb();
    const row = db.exec(
      `SELECT id FROM withdrawal_codes
       WHERE user_id=${req.user.id}
         AND code_type='${esc(code_type)}'
         AND code_value='${esc(code_value.toUpperCase().trim())}'
         AND is_used=0
       ORDER BY created_at DESC LIMIT 1`
    );

    if (!row.length || !row[0].values.length)
      return res.status(400).json({ error: 'Invalid code. Please check and try again, or request a new code from Admin Chat.' });

    const codeId = row[0].values[0][0];
    db.run(`UPDATE withdrawal_codes SET is_used=1 WHERE id=${codeId}`);
    save();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* POST /api/chat/context-message  — auto-send context message once per session */
router.post('/context-message', auth, (req, res) => {
  try {
    const { context } = req.body; // 'withdrawal' | 'deposit'
    const db = getDb();

    let message = '';
    if (context === 'withdrawal') {
      message = `Hello, I would like to make a withdrawal from my account. Please assist me.`;
    } else if (context === 'deposit') {
      message = `Hello, I would like to make a deposit into my account. Please assist me.`;
    } else {
      return res.status(400).json({ error: 'Invalid context' });
    }

    /* only send if the last message in this chat is NOT already this context message */
    const last = db.exec(
      `SELECT message FROM chat_messages WHERE user_id=${req.user.id}
       ORDER BY created_at DESC LIMIT 1`
    );
    const lastMsg = (last.length && last[0].values.length) ? last[0].values[0][0] : '';
    if (lastMsg === message) {
      return res.json({ success: true, skipped: true });
    }

    db.run(
      `INSERT INTO chat_messages(user_id,sender_type,message,message_type,is_read)
       VALUES(${req.user.id},'user','${esc(message)}','text',0)`
    );
    save();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
