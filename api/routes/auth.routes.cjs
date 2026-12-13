'use strict';
const express = require('express');
const store = require('../lib/store.cjs');
const A = require('../lib/auth.cjs');
const { requireAuth } = require('../lib/middleware.cjs');

const router = express.Router();
const COOKIE = 'kp_session';
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;

function cookieOptions(req, maxAgeMs) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeMs,
    secure: process.env.NODE_ENV === 'production' && req.secure,
  };
}

function issue(req, res, user) {
  // TTL dalam jam; nilai env tidak valid selalu jatuh ke default 168.
  const ttlH = Number(process.env.SESSION_TTL_HOURS) > 0 ? Number(process.env.SESSION_TTL_HOURS) : 168;
  const token = A.signSession({ uid: user.id, iat: Date.now(), exp: Date.now() + ttlH * 36e5 }, process.env.SESSION_SECRET || 'kilatpay-dev-secret');
  res.cookie(COOKIE, token, cookieOptions(req, ttlH * 36e5));
}

function publicUser(u) {
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone || '', address: u.address || '',
    birthdate: u.birthdate || '', gender: u.gender || '', balance: u.balance, points: u.points,
    verified: !!u.verified, twofa: !!u.twofa, createdAt: u.createdAt, isAdmin: !!u.isAdmin,
  };
}

// --- Daftar ---
router.post('/auth/register', async (req, res) => {
  const { name, email, password, confirm, agree } = req.body || {};
  const fields = {};
  if (!name || String(name).trim().length < 3) fields.name = 'Nama lengkap minimal 3 karakter.';
  if (!A.validEmail(email)) fields.email = 'Format email tidak valid.';
  if (!A.validPassword(password)) fields.password = 'Kata sandi minimal 8 karakter dan wajib memuat huruf, angka, serta minimal satu simbol.';
  if (password !== confirm) fields.confirm = 'Ulangi kata sandi tidak sama dengan kata sandi baru.';
  if (agree !== true) fields.agree = 'Kamu harus menyetujui Syarat & Ketentuan serta Kebijakan Privasi.';
  if (!fields.email && A.validEmail(email)) {
    const exists = await store.findUserByEmail(email);
    if (exists) fields.email = 'Email sudah terdaftar. Coba masuk atau gunakan email lain.';
  }
  if (Object.keys(fields).length) {
    return res.status(400).json({ error: { code: 'VALIDATION', message: 'Periksa kembali format kamu.', fields } });
  }

  const pw = A.hashPassword(password);
  const user = await store.createUser({
    id: store.id('usr'),
    name: String(name).trim(),
    email: String(email).trim().toLowerCase(),
    passwordHash: pw.hash,
    passwordSalt: pw.salt,
  });
  await store.upsertDevice(user.id, req.headers['user-agent'], req.ip);
  await store.pushActivity(user.id, 'account', 'Akun ArzPpob berhasil dibuat. Selamat datang!');
  issue(req, res, user);
  res.status(201).json({ user: publicUser(user) });
});

// --- Masuk ---
router.post('/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const fields = {};
  if (!A.validEmail(email)) fields.email = 'Format email tidak valid.';
  if (!password) fields.password = 'Kata sandi wajib diisi.';
  if (Object.keys(fields).length) {
    return res.status(400).json({ error: { code: 'VALIDATION', message: 'Periksa kembali format kamu.', fields } });
  }
  const user = await store.findUserByEmail(email);
  const mapped = user ? store.mapUser(user) : null;
  if (user && user.locked_until) {
    const lockedUntil = user.locked_until instanceof Date ? user.locked_until.getTime() : Date.parse(user.locked_until);
    if (lockedUntil > Date.now()) {
      const menit = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 60000));
      return res.status(423).json({
        error: { code: 'LOCKED', message: `Terlalu banyak percobaan gagal. Akun terkunci sementara, coba lagi dalam ${menit} menit.` },
      });
    }
  }
  if (!user || !A.verifyPassword(password, user.password_salt, user.password_hash)) {
    if (user) await store.recordLoginFailure(user.id, MAX_FAILURES, LOCK_MS);
    return res.status(401).json({ error: { code: 'BAD_CREDENTIALS', message: 'Email atau kata sandi salah.' } });
  }
  await store.resetLoginFailures(user.id);
  const dev = await store.upsertDevice(user.id, req.headers['user-agent'], req.ip);
  await store.pushActivity(user.id, 'login', `Masuk dari ${dev.browser} di ${dev.os}`);
  issue(req, res, mapped);
  res.json({ user: publicUser(mapped) });
});

// --- Keluar ---
router.post('/auth/logout', async (req, res) => {
  if (req.user) await store.pushActivity(req.user.id, 'logout', 'Keluar dari akun');
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

// --- Profil sesi aktif ---
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

module.exports = { router, publicUser, issue };
