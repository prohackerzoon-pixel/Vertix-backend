const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth');
const { getDb, saveDb } = require('../database/db');
const { applyFee, rowToObject, rowsToObjects } = require('../utils/helpers');

// POST /api/transfers — Send money to another Vertix user
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { recipient_account_number, amount, description } = req.body;

    if (!recipient_account_number || !amount) {
      return res.status(400).json({ error: 'Recipient account number and amount are required' });
    }

    if (isNaN(amount) || parseFloat(amount) <= 0) {
      return res.status(400).json({ error: 'Amount must be a positive number' });
    }

    const parsedAmount = parseFloat(amount);
    const { fee, netAmount } = applyFee(parsedAmount);

    const db = await getDb();
    const senderId = req.user.id;

    // Find recipient
    const recipientResult = db.exec(`SELECT * FROM users WHERE account_number = '${recipient_account_number}' AND is_frozen = 0 LIMIT 1`);
    const recipient = rowToObject(recipientResult);

    if (!recipient) {
      return res.status(404).json({ error: 'Recipient account not found or is inactive' });
    }

    if (recipient.id === senderId) {
      return res.status(400).json({ error: 'You cannot transfer to your own account' });
    }

    // Check sender balance
    const senderResult = db.exec(`SELECT balance_usd FROM users WHERE id = ${senderId} LIMIT 1`);
    const sender = rowToObject(senderResult);

    if (sender.balance_usd < parsedAmount) {
      return res.status(400).json({ error: `Insufficient balance. You need $${parsedAmount} but have $${sender.balance_usd.toFixed(2)}` });
    }

    // Deduct full amount from sender
    db.run(`UPDATE users SET balance_usd = balance_usd - ? WHERE id = ?`, [parsedAmount, senderId]);

    // Add net amount (70%) to recipient
    db.run(`UPDATE users SET balance_usd = balance_usd + ? WHERE id = ?`, [netAmount, recipient.id]);

    // Create transaction record
    db.run(
      `INSERT INTO transactions (sender_id, receiver_id, amount, fee, net_amount, description, type, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [senderId, recipient.id, parsedAmount, fee, netAmount, description || 'Transfer', 'transfer', 'completed']
    );

    const txResult = db.exec(`SELECT last_insert_rowid() as id`);
    const txId = txResult[0].values[0][0];

    // Log fee to charge account
    db.run(
      `INSERT INTO charge_account (amount_collected, source_type, source_id) VALUES (?, ?, ?)`,
      [fee, 'transfer', txId]
    );

    // Notifications
    db.run(
      `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)`,
      [senderId, 'Transfer Sent', `You sent $${parsedAmount} to ${recipient.first_name} ${recipient.last_name} (${recipient_account_number}). Fee: $${fee}. They received: $${netAmount}.`, 'info']
    );

    db.run(
      `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)`,
      [recipient.id, 'Money Received', `You received $${netAmount} from ${req.user.first_name} ${req.user.last_name} (${req.user.account_number}). Description: ${description || 'Transfer'}.`, 'success']
    );

    saveDb();

    // Get updated sender balance
    const updatedSenderResult = db.exec(`SELECT balance_usd FROM users WHERE id = ${senderId} LIMIT 1`);
    const newBalance = rowToObject(updatedSenderResult)?.balance_usd;

    res.status(201).json({
      message: 'Transfer successful',
      transfer: {
        transaction_id: txId,
        recipient: `${recipient.first_name} ${recipient.last_name}`,
        recipient_account: recipient_account_number,
        amount_sent: parsedAmount,
        fee,
        amount_received: netAmount,
        description: description || 'Transfer',
      },
      new_balance: newBalance,
    });
  } catch (err) {
    console.error('Transfer error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/transfers — Get user's transfer history
router.get('/', authMiddleware, async (req, res) => {
  try {
    const db = await getDb();
    const userId = req.user.id;
    const { page = 1, limit = 10 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    const result = db.exec(`
      SELECT t.*,
        u_sender.first_name || ' ' || u_sender.last_name AS sender_name,
        u_sender.account_number AS sender_account,
        u_receiver.first_name || ' ' || u_receiver.last_name AS receiver_name,
        u_receiver.account_number AS receiver_account
      FROM transactions t
      LEFT JOIN users u_sender ON t.sender_id = u_sender.id
      LEFT JOIN users u_receiver ON t.receiver_id = u_receiver.id
      WHERE t.type = 'transfer' AND (t.sender_id = ${userId} OR t.receiver_id = ${userId})
      ORDER BY t.created_at DESC
      LIMIT ${parseInt(limit)} OFFSET ${offset}
    `);

    const transfers = rowsToObjects(result);

    res.json({ transfers, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
