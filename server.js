// server.js  — Vertix Digital Bank Backend
const express = require('express');
const cors    = require('cors');
const { initDb } = require('./database/db');

const app  = express();
const PORT = process.env.PORT || 5000;

/* ── middleware ──────────────────────────────────────────── */
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

/* ── routes ──────────────────────────────────────────────── */
app.use('/api/auth',          require('./routes/auth'));
app.use('/api/users',         require('./routes/users'));
app.use('/api/deposits',      require('./routes/deposits'));
app.use('/api/transfers',     require('./routes/transfers'));
app.use('/api/withdrawals',   require('./routes/withdrawals'));
app.use('/api/transactions',  require('./routes/transactions'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/crypto',        require('./routes/crypto'));
app.use('/api/chat',          require('./routes/chat'));
app.use('/api/admin/auth',    require('./routes/adminAuth'));
app.use('/api/admin',         require('./routes/admin'));

/* ── health check ────────────────────────────────────────── */
app.get('/api/health', (_req, res) =>
  res.json({ status: 'ok', time: new Date().toISOString() })
);

/* ── 404 fallback ────────────────────────────────────────── */
app.use((_req, res) => res.status(404).json({ error: 'Route not found' }));

/* ── start ───────────────────────────────────────────────── */
initDb().then(() => {
  app.listen(PORT, () => {
    console.log('');
    console.log('╔══════════════════════════════════════════╗');
    console.log('║      🏦  VERTIX DIGITAL BANK API          ║');
    console.log(`║      Running on http://localhost:${PORT}     ║`);
    console.log('╠══════════════════════════════════════════╣');
    console.log('║  Admin login:  username → admin1          ║');
    console.log('║               password → Admin@Vertix1   ║');
    console.log('╚══════════════════════════════════════════╝');
    console.log('');
  });
}).catch(err => {
  console.error('❌  Database init failed:', err);
  process.exit(1);
});
