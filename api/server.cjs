'use strict';
const path = require('path');
const express = require('express');
const { loadEnv } = require('./lib/env.cjs');
const store = require('./lib/store.cjs');
const { verifySession } = require('./lib/auth.cjs');

// Muat .env dari root proyek (lokal) lalu folder api/ (jika ada).
loadEnv(path.join(__dirname, '..'));
loadEnv(path.join(__dirname));

const app = express();
app.disable('x-powered-by');
// Vercel menghentikan TLS di edge; ikuti X-Forwarded-Proto agar req.secure
// benar dan cookie sesi dapat ditandai Secure saat NODE_ENV=production.
app.set('trust proxy', 1);

// Webhook provider HARUS membaca body mentah (verifikasi HMAC) → dipasang
// sebelum parser JSON global dan memakai express.raw miliknya sendiri.
app.use('/api', require('./routes/webhook.routes.cjs').router);

app.use(express.json({ limit: '1mb' }));

// Cookie parser mini + pemasangan sesi dari cookie bertanda tangan.
app.use(async (req, res, next) => {
  const raw = req.headers.cookie || '';
  req.cookies = {};
  raw.split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) req.cookies[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  const data = verifySession(req.cookies.kp_session, process.env.SESSION_SECRET || 'kilatpay-dev-secret');
  // getUser() async (SQL) — wajib await agar req.user berisi objek pengguna.
  req.user = data ? await store.getUser(data.uid) : null;
  next();
});

if (process.env.NODE_ENV !== 'production') {
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) console.log(`${req.method} ${req.path}`);
    next();
  });
}

// API
app.use('/api', require('./routes/auth.routes.cjs').router);
app.use('/api', require('./routes/catalog.routes.cjs').router);
app.use('/api', require('./routes/orders.routes.cjs').router);
app.use('/api', require('./routes/deposits.routes.cjs').router);
app.use('/api', require('./routes/profile.routes.cjs').router);
app.use('/api', require('./routes/meta.routes.cjs').router);
app.use('/api', require('./routes/admin.routes.cjs').router);
app.use('/api', (req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint tidak ditemukan.' } }));

// Aset statis — di lokal disajikan Express dari root public/;
// di Vercel aset ini disajikan platform lewat rewrites (lihat vercel.json).
const PUB = path.join(__dirname, '..', 'public');
app.use(express.static(PUB, { index: false, maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0 }));
app.get('/favicon.ico', (req, res) => res.sendFile(path.join(PUB, 'favicon.svg')));

// Halaman (clean URL)
const PAGES = {
  login: 'login.html',
  dashboard: 'dashboard.html',
  history: 'history.html',
  deposit: 'deposit.html',
  profile: 'profile.html',
  admin: 'admin.html',
  terms: 'terms.html',
  privacy: 'privacy.html',
  help: 'help.html',
};
const NEED_AUTH = ['dashboard', 'history', 'deposit', 'profile', 'admin'];

app.get('/', (req, res) => res.redirect(req.user ? '/dashboard' : '/login'));
Object.keys(PAGES).forEach((key) => {
  app.get(`/${key}`, (req, res) => {
    if (NEED_AUTH.includes(key) && !req.user) return res.redirect('/login');
    if (key === 'admin' && req.user && !req.user.isAdmin) return res.redirect('/dashboard');
    if (key === 'login' && req.user) return res.redirect('/dashboard');
    res.sendFile(path.join(PUB, 'pages', PAGES[key]));
  });
});

app.use((req, res) => res.status(404).redirect(req.user ? '/dashboard' : '/login'));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: { code: 'SERVER', message: 'Terjadi kesalahan pada server. Coba lagi.' } });
});

function start() {
  const port = Number(process.env.PORT || 3000);
  const mode = require('./lib/db.cjs').mode();
  app.listen(port, () => {
    console.log(`⚡ KilatPay REAL berjalan di http://localhost:${port}`);
    console.log(`   Database : ${mode === 'supabase' ? 'Supabase Postgres (DATABASE_URL)' : 'memori pg-mem (lokal/tes)'}`);
    console.log(`   Admin    : masuk lewat /login dengan akun admin terdaftar di database`);
  });
}

module.exports = { app, start };
