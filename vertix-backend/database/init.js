const { getDb, saveDb } = require('./db');
const bcrypt = require('bcryptjs');

async function initializeDatabase() {
  const db = await getDb();

  // Users table
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      phone TEXT,
      account_number TEXT UNIQUE NOT NULL,
      balance_usd REAL DEFAULT 0,
      is_frozen INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Admins table
  db.run(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT DEFAULT 'admin',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Transactions table
  db.run(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER,
      receiver_id INTEGER,
      amount REAL NOT NULL,
      fee REAL NOT NULL,
      net_amount REAL NOT NULL,
      description TEXT,
      type TEXT NOT NULL,
      status TEXT DEFAULT 'completed',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sender_id) REFERENCES users(id),
      FOREIGN KEY (receiver_id) REFERENCES users(id)
    )
  `);

  // Deposits table
  db.run(`
    CREATE TABLE IF NOT EXISTS deposits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      amount_original REAL NOT NULL,
      currency TEXT NOT NULL,
      converted_usd REAL NOT NULL,
      fee REAL NOT NULL,
      net_amount REAL NOT NULL,
      payment_method TEXT,
      status TEXT DEFAULT 'completed',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  // Withdrawals table
  db.run(`
    CREATE TABLE IF NOT EXISTS withdrawals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      fee REAL NOT NULL,
      net_amount REAL NOT NULL,
      bank_name TEXT NOT NULL,
      bank_account_number TEXT NOT NULL,
      account_name TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      approved_by INTEGER,
      rejection_reason TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (approved_by) REFERENCES admins(id)
    )
  `);

  // Charge account table (collects all 30% fees)
  db.run(`
    CREATE TABLE IF NOT EXISTS charge_account (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      amount_collected REAL NOT NULL,
      source_type TEXT NOT NULL,
      source_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Crypto data table
  db.run(`
    CREATE TABLE IF NOT EXISTS crypto_data (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coin_name TEXT NOT NULL,
      symbol TEXT NOT NULL,
      price REAL,
      change_24h REAL,
      market_cap REAL,
      market_trend TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Notifications table
  db.run(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT DEFAULT 'info',
      is_read INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  saveDb();

  // Seed admins
  await seedAdmins(db);
  // Seed crypto data
  await seedCryptoData(db);
}

async function seedAdmins(db) {
  const result = db.exec('SELECT COUNT(*) as count FROM admins');
  const count = result[0]?.values[0][0] || 0;

  if (count === 0) {
    const password1 = await bcrypt.hash('Admin@Vertix1', 10);
    const password2 = await bcrypt.hash('Admin@Vertix2', 10);

    db.run(
      `INSERT INTO admins (name, email, username, password, role) VALUES (?, ?, ?, ?, ?)`,
      ['Super Admin', 'admin1@vertix.com', 'admin1', password1, 'superadmin']
    );
    db.run(
      `INSERT INTO admins (name, email, username, password, role) VALUES (?, ?, ?, ?, ?)`,
      ['Admin Two', 'admin2@vertix.com', 'admin2', password2, 'admin']
    );

    saveDb();
    console.log('✅ Admin accounts seeded');
    console.log('   Admin 1 → username: admin1 | password: Admin@Vertix1');
    console.log('   Admin 2 → username: admin2 | password: Admin@Vertix2');
  }
}

async function seedCryptoData(db) {
  const result = db.exec('SELECT COUNT(*) as count FROM crypto_data');
  const count = result[0]?.values[0][0] || 0;

  if (count === 0) {
    const coins = [
      ['Bitcoin', 'BTC', 68000, 2.5, 1340000000000, 'bullish'],
      ['Ethereum', 'ETH', 3500, -1.2, 420000000000, 'neutral'],
      ['Solana', 'SOL', 180, 4.1, 78000000000, 'bullish'],
      ['BNB', 'BNB', 580, 0.8, 85000000000, 'neutral'],
      ['Cardano', 'ADA', 0.65, -0.5, 23000000000, 'bearish'],
    ];

    for (const coin of coins) {
      db.run(
        `INSERT INTO crypto_data (coin_name, symbol, price, change_24h, market_cap, market_trend) VALUES (?, ?, ?, ?, ?, ?)`,
        coin
      );
    }
    saveDb();
    console.log('✅ Crypto data seeded');
  }
}

module.exports = { initializeDatabase };
