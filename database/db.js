// database/db.js
const path = require('path');
const fs   = require('fs');

let db;

async function initDb() {
  const initSqlJs = require('sql.js');
  const SQL       = await initSqlJs();
  const dbPath    = path.join(__dirname, 'vertix.db');

  db = fs.existsSync(dbPath)
    ? new SQL.Database(fs.readFileSync(dbPath))
    : new SQL.Database();

  /* ── tables ─────────────────────────────────────────────── */
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    first_name       TEXT NOT NULL,
    last_name        TEXT NOT NULL,
    email            TEXT UNIQUE NOT NULL,
    username         TEXT UNIQUE NOT NULL,
    phone            TEXT    DEFAULT '',
    password_hash    TEXT NOT NULL,
    account_number   TEXT UNIQUE NOT NULL,
    balance_usd      REAL    DEFAULT 0,
    status           TEXT    DEFAULT 'active',
    created_at       DATETIME DEFAULT (datetime('now'))
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS deposits (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id          INTEGER NOT NULL,
    amount_original  REAL NOT NULL,
    currency         TEXT NOT NULL,
    amount_usd       REAL NOT NULL,
    fee              REAL NOT NULL,
    net_amount       REAL NOT NULL,
    payment_method   TEXT    DEFAULT 'paypal',
    reference        TEXT    DEFAULT '',
    status           TEXT    DEFAULT 'completed',
    created_at       DATETIME DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS transfers (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id        INTEGER NOT NULL,
    receiver_id      INTEGER NOT NULL,
    amount           REAL NOT NULL,
    fee              REAL NOT NULL,
    amount_received  REAL NOT NULL,
    description      TEXT    DEFAULT '',
    status           TEXT    DEFAULT 'completed',
    created_at       DATETIME DEFAULT (datetime('now')),
    FOREIGN KEY (sender_id)   REFERENCES users(id),
    FOREIGN KEY (receiver_id) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS withdrawals (
    id                   INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id              INTEGER NOT NULL,
    amount               REAL NOT NULL,
    fee                  REAL NOT NULL,
    net_amount           REAL NOT NULL,
    bank_name            TEXT NOT NULL,
    bank_account_number  TEXT NOT NULL,
    account_name         TEXT NOT NULL,
    status               TEXT    DEFAULT 'pending',
    admin_note           TEXT    DEFAULT '',
    created_at           DATETIME DEFAULT (datetime('now')),
    updated_at           DATETIME DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS transactions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    type         TEXT NOT NULL,
    sender_id    INTEGER,
    receiver_id  INTEGER,
    amount       REAL NOT NULL,
    fee          REAL DEFAULT 0,
    net_amount   REAL NOT NULL,
    description  TEXT    DEFAULT '',
    status       TEXT    DEFAULT 'completed',
    created_at   DATETIME DEFAULT (datetime('now'))
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS notifications (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL,
    title       TEXT NOT NULL,
    message     TEXT NOT NULL,
    type        TEXT    DEFAULT 'info',
    is_read     INTEGER DEFAULT 0,
    created_at  DATETIME DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS crypto_prices (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    symbol        TEXT UNIQUE NOT NULL,
    coin_name     TEXT NOT NULL,
    price         REAL NOT NULL,
    change_24h    REAL DEFAULT 0,
    market_trend  TEXT DEFAULT 'neutral',
    updated_at    DATETIME DEFAULT (datetime('now'))
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS charge_account (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    source_type  TEXT NOT NULL,
    source_id    INTEGER NOT NULL,
    user_id      INTEGER,
    amount       REAL NOT NULL,
    description  TEXT DEFAULT '',
    created_at   DATETIME DEFAULT (datetime('now'))
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS chat_messages (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL,
    sender_type   TEXT NOT NULL CHECK(sender_type IN ('user','admin')),
    message       TEXT    DEFAULT '',
    message_type  TEXT    DEFAULT 'text',
    file_data     TEXT,
    is_read       INTEGER DEFAULT 0,
    created_at    DATETIME DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS withdrawal_codes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL,
    code_type   TEXT NOT NULL,
    code_value  TEXT NOT NULL,
    is_used     INTEGER DEFAULT 0,
    created_at  DATETIME DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);

  /* ── seed crypto ────────────────────────────────────────── */
  const cryptoCount = db.exec(`SELECT COUNT(*) FROM crypto_prices`)[0].values[0][0];
  if (cryptoCount === 0) {
    [
      ['BTC',  'Bitcoin',   68420.00,  2.4,  'bullish'],
      ['ETH',  'Ethereum',   3850.00, -1.2,  'neutral'],
      ['SOL',  'Solana',      185.00,  5.8,  'bullish'],
      ['BNB',  'BNB',         610.00,  0.9,  'neutral'],
      ['ADA',  'Cardano',       0.62, -0.5,  'bearish'],
      ['USDT', 'Tether',        1.00,  0.01, 'neutral'],
      ['XRP',  'XRP',           0.58,  1.8,  'bullish'],
      ['DOGE', 'Dogecoin',      0.18,  3.2,  'bullish'],
      ['MATIC','Polygon',       0.92, -0.7,  'bearish'],
      ['LTC',  'Litecoin',     85.40,  0.4,  'neutral'],
    ].forEach(([s, n, p, c, t]) =>
      db.run(`INSERT INTO crypto_prices(symbol,coin_name,price,change_24h,market_trend)
              VALUES('${s}','${n}',${p},${c},'${t}')`)
    );
  }

  /* ── seed admin ─────────────────────────────────────────── */
  const adminCount = db.exec(`SELECT COUNT(*) FROM users WHERE username='admin1'`)[0].values[0][0];
  if (adminCount === 0) {
    const bcrypt = require('bcryptjs');
    const hash   = bcrypt.hashSync('Admin@Vertix1', 10);
    db.run(`INSERT INTO users(first_name,last_name,email,username,phone,password_hash,account_number,balance_usd,status)
            VALUES('Admin','Vertix','admin@vertix.com','admin1','+00000000000',
                   '${hash}','VTX-ADMIN-001',999999,'active')`);
  }

  save();
  console.log('✅  Database initialised');
}

function getDb() { return db; }

function save() {
  const data = db.export();
  fs.writeFileSync(
    path.join(__dirname, 'vertix.db'),
    Buffer.from(data)
  );
}

module.exports = { initDb, getDb, save };
