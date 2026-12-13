'use strict';
const express = require('express');
const store = require('../lib/store.cjs');
const A = require('../lib/auth.cjs');
const { requireAuth } = require('../lib/middleware.cjs');

const router = express.Router();

// Data akun + perangkat + aktivitas terbaru.
router.get('/profile', requireAuth, async (req, res) => {
  const [devices, activities] = await Promise.all([
    store.listDevices(req.user.id),
    store.listActivities(req.user.id, 25),
  ]);
  res.json({ user: req.user, devices, activities });
});

// Perbarui profil.
router.patch('/profile', requireAuth, async (req, res) => {
  const { name, phone, address, birthdate, gender } = req.body || {};
  const fields = {};
  if (name !== undefined) {
    if (!String(name).trim() || String(name).trim().length < 3) {
      return res.status(400).json({ error: { code: 'VALIDATION', message: 'Nama lengkap minimal 3 karakter.' } });
    }
    fields.name = String(name).trim();
  }
  if (phone !== undefined) {
    const p = String(phone || '').replace(/\s/g, '');
    if (p && !/^[0-9+]{8,15}$/.test(p)) {
      return res.status(400).json({ error: { code: 'VALIDATION', message: 'Nomor HP tidak valid (8–15 digit).' } });
    }
    fields.phone = p;
  }
  if (address !== undefined) fields.address = String(address || '').slice(0, 200);
  if (birthdate !== undefined) {
    if (birthdate && !/^\d{4}-\d{2}-\d{2}$/.test(String(birthdate))) {
      return res.status(400).json({ error: { code: 'VALIDATION', message: 'Tanggal lahir harus format YYYY-MM-DD.' } });
    }
    fields.birthdate = String(birthdate || '');
  }
  if (gender !== undefined) {
    if (!['', 'L', 'P'].includes(String(gender))) {
      return res.status(400).json({ error: { code: 'VALIDATION', message: 'Pilih gender: L (laki-laki), P (perempuan), atau kosong.' } });
    }
    fields.gender = String(gender);
  }
  const user = await store.updateUser(req.user.id, fields);
  res.json({ user });
});

// Ganti kata sandi sendiri: wajib sandi lama + aturan kekuatan.
router.post('/profile/password', requireAuth, async (req, res) => {
  const { current, next, confirm } = req.body || {};
  const raw = await store.findUserByEmail(req.user.email);
  if (!raw || !A.verifyPassword(String(current || ''), raw.password_salt, raw.password_hash)) {
    return res.status(400).json({ error: { code: 'BAD_CURRENT', message: 'Kata sandi saat ini salah.' } });
  }
  if (!A.validPassword(next)) {
    return res.status(400).json({ error: { code: 'WEAK_PASSWORD', message: 'Kata sandi baru minimal 8 karakter dan memuat huruf, angka, serta minimal satu simbol.' } });
  }
  if (next !== confirm) {
    return res.status(400).json({ error: { code: 'MISMATCH', message: 'Ulangi kata sandi tidak sama.' } });
  }
  const pw = A.hashPassword(String(next));
  await store.updateUser(req.user.id, { password_hash: pw.hash, password_salt: pw.salt });
  await store.pushActivity(req.user.id, 'account', 'Kata sandi berhasil diperbarui');
  res.json({ ok: true });
});

module.exports = { router };
