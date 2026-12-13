'use strict';
const express = require('express');
const crypto = require('crypto');
const store = require('../lib/store.cjs');
const A = require('../lib/auth.cjs');
const provider = require('../lib/provider.cjs');
const { requireAdmin } = require('../lib/middleware.cjs');
const { refundOrder } = require('./orders.routes.cjs');

const router = express.Router();
router.use(requireAdmin);

// ============================================================
// Panel admin: kelola pengguna, pesanan, deposit, produk,
// pengumuman, pengaturan provider, dan audit webhook.
// ============================================================

// ---------- Ringkasan ----------
router.get('/admin/stats', async (req, res) => {
  const stats = await store.adminStats();
  let providerInfo = null;
  try {
    const [bal, prof] = await Promise.all([provider.balance(), provider.profile()]);
    providerInfo = { ok: true, balance: Number(bal.balance), name: prof.name, tier: prof.tier, discountPercent: Number(prof.discount_percent || 0) };
  } catch (e) {
    providerInfo = { ok: false, error: e.message, code: e.code || '' };
  }
  res.json({ stats, provider: providerInfo });
});

// ---------- Pengguna ----------
router.get('/admin/users', async (req, res) => {
  res.json(await store.listUsers({ q: req.query.q, page: req.query.page, perPage: req.query.perPage }));
});

router.get('/admin/users/:id', async (req, res) => {
  const user = await store.getUser(req.params.id);
  if (!user) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pengguna tidak ditemukan.' } });
  const [orders, deposits, activities, devices] = await Promise.all([
    store.getUserOrders(user.id, { limit: 50 }),
    store.getUserDeposits(user.id, 50),
    store.listActivities(user.id, 30),
    store.listDevices(user.id),
  ]);
  res.json({ user, orders, deposits, activities, devices });
});

router.patch('/admin/users/:id', async (req, res) => {
  const { name, phone, address, birthdate, gender, verified, isAdmin, points } = req.body || {};
  const fields = {};
  if (name !== undefined) { if (!String(name).trim()) return res.status(400).json({ error: { code: 'VALIDATION', message: 'Nama tidak boleh kosong.' } }); fields.name = String(name).trim(); }
  if (phone !== undefined) fields.phone = String(phone || '').trim();
  if (address !== undefined) fields.address = String(address || '').trim();
  if (birthdate !== undefined) fields.birthdate = String(birthdate || '').trim();
  if (gender !== undefined) fields.gender = String(gender || '').trim();
  if (verified !== undefined) fields.verified = !!verified;
  if (points !== undefined) fields.points = Math.max(0, Number(points) || 0);
  // Admin tidak boleh menurunkan/ mencabut admin dirinya sendiri (hindari terkunci).
  if (isAdmin !== undefined) {
    if (req.params.id === req.user.id && isAdmin === false) {
      return res.status(400).json({ error: { code: 'FORBIDDEN', message: 'Tidak bisa mencabut role admin dari akun sendiri.' } });
    }
    fields.is_admin = !!isAdmin;
  }
  const user = await store.updateUser(req.params.id, fields);
  if (!user) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pengguna tidak ditemukan.' } });
  await store.pushActivity(user.id, 'account', 'Data akun diperbarui oleh admin', { by: req.user.email });
  res.json({ user });
});

// Sesuaikan saldo (positif = tambah, negatif = potong). Wajib ada catatan.
router.post('/admin/users/:id/balance', async (req, res) => {
  const { amount, note } = req.body || {};
  const amt = Number(amount);
  if (!Number.isInteger(amt) || amt === 0) {
    return res.status(400).json({ error: { code: 'VALIDATION', message: 'Nominal harus bilangan bulat dan bukan nol (positif = tambah, negatif = potong).' } });
  }
  if (!note || !String(note).trim()) {
    return res.status(400).json({ error: { code: 'VALIDATION', message: 'Catatan penyesuaian saldo wajib diisi.' } });
  }
  const user = await store.getUser(req.params.id);
  if (!user) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pengguna tidak ditemukan.' } });
  let newBalance;
  if (amt > 0) newBalance = await store.creditBalance(user.id, amt);
  else {
    newBalance = await store.debitBalance(user.id, -amt);
    if (newBalance == null) {
      return res.status(400).json({ error: { code: 'INSUFFICIENT_BALANCE', message: `Saldo pengguna (Rp ${user.balance.toLocaleString('id-ID')}) tidak cukup untuk dipotong Rp ${(-amt).toLocaleString('id-ID')}.` } });
    }
  }
  await store.pushActivity(user.id, 'balance', `${amt > 0 ? 'Saldo ditambah' : 'Saldo dipotong'} Rp ${Math.abs(amt).toLocaleString('id-ID')} oleh admin: ${String(note).trim()}`, { by: req.user.email, amount: amt });
  res.json({ balance: newBalance });
});

// Reset kata sandi pengguna (min 6 karakter, bebas aturan simbol — admin yang menetapkan).
router.post('/admin/users/:id/password', async (req, res) => {
  const { password } = req.body || {};
  if (!password || String(password).length < 6) {
    return res.status(400).json({ error: { code: 'VALIDATION', message: 'Kata sandi baru minimal 6 karakter.' } });
  }
  const user = await store.getUser(req.params.id);
  if (!user) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pengguna tidak ditemukan.' } });
  const pw = A.hashPassword(String(password));
  await store.updateUser(user.id, { password_hash: pw.hash, password_salt: pw.salt, failed_logins: 0, locked_until: null });
  await store.pushActivity(user.id, 'account', 'Kata sandi direset oleh admin', { by: req.user.email });
  res.json({ ok: true });
});

router.delete('/admin/users/:id', async (req, res) => {
  if (req.params.id === req.user.id) {
    return res.status(400).json({ error: { code: 'FORBIDDEN', message: 'Tidak bisa menghapus akun sendiri.' } });
  }
  const ok = await store.deleteUser(req.params.id);
  if (!ok) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pengguna tidak ditemukan atau merupakan admin.' } });
  res.json({ ok: true });
});

// ---------- Pesanan ----------
router.get('/admin/orders', async (req, res) => {
  res.json(await store.listOrders({ status: req.query.status, q: req.query.q, page: req.query.page, perPage: req.query.perPage }));
});

router.post('/admin/orders/:ref/sync', async (req, res) => {
  let order = await store.getOrder(req.params.ref);
  if (!order) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan.' } });
  if (['success', 'failed', 'expired'].includes(order.status)) {
    return res.json({ order, message: 'Pesanan sudah memiliki status final.' });
  }
  if (!order.providerOrderNumber) {
    return res.status(400).json({ error: { code: 'NO_PROVIDER_REF', message: 'Pesanan belum memiliki nomor provider.' } });
  }
  try {
    const data = await provider.orderStatus(order.providerOrderNumber);
    const status = provider.mapStatus(data.status);
    const fields = { status, sn: data.sn || '' };
    if ((status === 'failed' || status === 'expired') && !order.refunded) {
      await refundOrder(order, order.total, 'Diselesaikan admin: ' + status);
      fields.refunded = true;
    }
    if (status === 'success' && order.status !== 'success') {
      await store.addPoints(order.userId, Math.floor(order.total / 10000));
    }
    order = await store.updateOrder(order.ref, fields);
    await store.pushActivity(order.userId, 'order', `Status pesanan diperbarui admin menjadi ${status}`, { ref: order.ref });
  } catch (e) {
    return res.status(502).json({ error: { code: e.code || 'PROVIDER_ERROR', message: e.message } });
  }
  res.json({ order });
});

// Ubah status manual (keputusan admin, mis. kompensasi).
router.patch('/admin/orders/:ref', async (req, res) => {
  const { status, note, sn } = req.body || {};
  const order = await store.getOrder(req.params.ref);
  if (!order) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan.' } });
  const allowed = ['success', 'failed', 'expired', 'processing'];
  if (status && !allowed.includes(status)) {
    return res.status(400).json({ error: { code: 'VALIDATION', message: 'Status tidak valid.' } });
  }
  const fields = {};
  if (status) fields.status = status;
  if (sn !== undefined) fields.sn = String(sn);
  if (note !== undefined) fields.note = String(note).slice(0, 300);
  if ((status === 'failed' || status === 'expired') && !order.refunded) {
    await refundOrder(order, order.total, 'Dibatalkan admin');
    fields.refunded = true;
  }
  const updated = await store.updateOrder(order.ref, fields);
  await store.pushActivity(order.userId, 'order', `Pesanan diperbarui admin (status: ${updated.status})`, { ref: order.ref, by: req.user.email });
  res.json({ order: updated });
});

router.delete('/admin/orders/:ref', async (req, res) => {
  const order = await store.getOrder(req.params.ref);
  if (!order) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan.' } });
  await store.updateOrder(order.ref, { status: 'failed', note: 'Dihapus admin' });
  res.json({ ok: true });
});

// ---------- Deposit ----------
router.get('/admin/deposits', async (req, res) => {
  res.json(await store.listDeposits({ status: req.query.status, q: req.query.q, page: req.query.page, perPage: req.query.perPage }));
});

// Setujui → saldo pengguna bertambah. Tolak → beri catatan.
router.patch('/admin/deposits/:id', async (req, res) => {
  const { action, note } = req.body || {};
  const dep = await store.getDeposit(req.params.id);
  if (!dep) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Deposit tidak ditemukan.' } });
  if (dep.status !== 'pending') {
    return res.status(400).json({ error: { code: 'BAD_STATE', message: 'Deposit ini sudah diproses sebelumnya.' } });
  }
  if (action !== 'approve' && action !== 'reject') {
    return res.status(400).json({ error: { code: 'VALIDATION', message: 'Aksi harus approve atau reject.' } });
  }
  if (action === 'approve') {
    const updated = await store.updateDeposit(dep.id, { status: 'success', note: note ? String(note).slice(0, 200) : '', completed_at: new Date().toISOString() });
    const balance = await store.creditBalance(dep.userId, dep.amount);
    await store.addPoints(dep.userId, Math.floor(dep.amount / 10000));
    await store.pushActivity(dep.userId, 'deposit', `Deposit Rp ${dep.amount.toLocaleString('id-ID')} via ${dep.methodName} berhasil (disetujui admin)`, { ref: dep.ref });
    res.json({ deposit: updated, balance });
  } else {
    const updated = await store.updateDeposit(dep.id, { status: 'failed', note: note ? String(note).slice(0, 200) : 'Ditolak admin', completed_at: new Date().toISOString() });
    await store.pushActivity(dep.userId, 'deposit', `Deposit Rp ${dep.amount.toLocaleString('id-ID')} ditolak admin`, { ref: dep.ref, note: updated.note });
    res.json({ deposit: updated });
  }
});

// ---------- Produk ----------
router.get('/admin/products', async (req, res) => {
  res.json(await store.listProducts({ activeOnly: req.query.all !== '1', q: req.query.q, category: req.query.category, page: req.query.page, perPage: req.query.perPage }));
});

// Sinkron katalog dari provider Atlantic-pedia.
router.post('/admin/products/sync', async (req, res) => {
  try {
    const items = await provider.products({});
    const seen = new Set();
    for (const it of items) {
      if (!it || !it.id || !it.code) continue;
      seen.add(Number(it.id));
      await store.upsertProduct({
        id: Number(it.id), code: String(it.code), name: String(it.name || it.code),
        brand: String(it.brand || ''), category: String(it.category || ''),
        payment_type: String(it.payment_type || 'prabayar'),
        selling_price: Number(it.selling_price || 0), reseller_price: Number(it.reseller_price || 0),
        discount: Number(it.discount || 0), stock: it.stock == null ? null : Number(it.stock),
        unlimited_stock: !!it.unlimited_stock, requires_zone: !!it.requires_zone,
        target_label: String(it.target_label || 'Nomor HP'),
      });
    }
    const deactivated = await store.deactivateProductsMissing(seen);
    const stats = await store.productStats();
    res.json({ ok: true, synced: seen.size, deactivated, products: stats });
  } catch (e) {
    res.status(502).json({ error: { code: e.code || 'PROVIDER_ERROR', message: e.message } });
  }
});

router.patch('/admin/products/:id', async (req, res) => {
  const { active, overridePrice, name } = req.body || {};
  const fields = {};
  if (active !== undefined) fields.active = !!active;
  if (name !== undefined && String(name).trim()) fields.name = String(name).trim();
  if (overridePrice !== undefined) {
    if (overridePrice === '' || overridePrice === null) fields.override_price = null;
    else {
      const p = Number(overridePrice);
      if (!Number.isInteger(p) || p < 0) {
        return res.status(400).json({ error: { code: 'VALIDATION', message: 'Harga jual harus bilangan bulat >= 0 (kosongkan untuk mengikuti harga provider).' } });
      }
      fields.override_price = p;
    }
  }
  const product = await store.updateProduct(req.params.id, fields);
  if (!product) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Produk tidak ditemukan.' } });
  res.json({ product });
});

router.delete('/admin/products/:id', async (req, res) => {
  await store.deleteProduct(req.params.id);
  res.json({ ok: true });
});

// ---------- Pengumuman ----------
router.get('/admin/announcements', async (req, res) => {
  res.json({ announcements: await store.listAnnouncements(false, 50) });
});
router.post('/admin/announcements', async (req, res) => {
  const { tag, title, body, date } = req.body || {};
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: { code: 'VALIDATION', message: 'Judul pengumuman wajib diisi.' } });
  }
  const ann = await store.createAnnouncement({ tag: String(tag || 'INFO'), title: String(title).trim(), body: String(body || ''), date: String(date || '') });
  res.status(201).json({ announcement: ann });
});
router.patch('/admin/announcements/:id', async (req, res) => {
  const { tag, title, body, date, active } = req.body || {};
  const fields = {};
  if (tag !== undefined) fields.tag = String(tag);
  if (title !== undefined && String(title).trim()) fields.title = String(title).trim();
  if (body !== undefined) fields.body = String(body);
  if (date !== undefined) fields.date = String(date);
  if (active !== undefined) fields.active = !!active;
  const ann = await store.updateAnnouncement(req.params.id, fields);
  if (!ann) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pengumuman tidak ditemukan.' } });
  res.json({ announcement: ann });
});
router.delete('/admin/announcements/:id', async (req, res) => {
  await store.deleteAnnouncement(req.params.id);
  res.json({ ok: true });
});

// ---------- Pengaturan ----------
const SETTING_KEYS = [
  'atlantic_api_key', 'atlantic_pin', 'atlantic_webhook_secret',
  'deposit_min', 'deposit_max', 'deposit_presets', 'deposit_methods',
];

function mask(v) {
  if (!v) return '';
  return v.length <= 6 ? '••••' : '••••' + v.slice(-4);
}

router.get('/admin/settings', async (req, res) => {
  const s = await store.getSettings();
  res.json({
    atlantic_api_key_masked: mask(s.atlantic_api_key || ''),
    has_api_key: !!s.atlantic_api_key,
    has_pin: !!s.atlantic_pin,
    has_webhook_secret: !!s.atlantic_webhook_secret,
    deposit_min: Number(s.deposit_min || 10000),
    deposit_max: Number(s.deposit_max || 10000000),
    deposit_presets: (() => { try { return JSON.parse(s.deposit_presets || '[]'); } catch { return []; } })(),
    deposit_methods: (() => { try { return JSON.parse(s.deposit_methods || '[]'); } catch { return []; } })(),
    webhook_url_hint: '/api/webhooks/atlantic',
  });
});

router.put('/admin/settings', async (req, res) => {
  const b = req.body || {};
  const updates = {};
  // Kredensial: string kosong = pertahankan nilai lama (masking di UI).
  for (const k of ['atlantic_api_key', 'atlantic_pin', 'atlantic_webhook_secret']) {
    if (b[k] !== undefined && String(b[k]).trim() !== '') updates[k] = String(b[k]).trim();
  }
  if (b.deposit_min !== undefined) {
    const v = Number(b.deposit_min);
    if (!Number.isInteger(v) || v <= 0) return res.status(400).json({ error: { code: 'VALIDATION', message: 'Deposit minimum tidak valid.' } });
    updates.deposit_min = String(v);
  }
  if (b.deposit_max !== undefined) {
    const v = Number(b.deposit_max);
    if (!Number.isInteger(v) || v <= 0) return res.status(400).json({ error: { code: 'VALIDATION', message: 'Deposit maksimum tidak valid.' } });
    updates.deposit_max = String(v);
  }
  if (b.deposit_presets !== undefined) {
    let arr = b.deposit_presets;
    if (typeof arr === 'string') { try { arr = JSON.parse(arr); } catch { return res.status(400).json({ error: { code: 'VALIDATION', message: 'Format preset tidak valid (harus JSON array).' } }); } }
    if (!Array.isArray(arr)) return res.status(400).json({ error: { code: 'VALIDATION', message: 'Preset harus berupa array angka.' } });
    updates.deposit_presets = JSON.stringify(arr.map(Number).filter(Number.isInteger));
  }
  if (b.deposit_methods !== undefined) {
    let arr = b.deposit_methods;
    if (typeof arr === 'string') { try { arr = JSON.parse(arr); } catch { return res.status(400).json({ error: { code: 'VALIDATION', message: 'Format metode tidak valid (harus JSON array).' } }); } }
    if (!Array.isArray(arr)) return res.status(400).json({ error: { code: 'VALIDATION', message: 'Metode deposit harus berupa array.' } });
    const clean = arr.map((m) => ({
      code: String(m.code || '').trim().toLowerCase(),
      name: String(m.name || '').trim(),
      kind: String(m.kind || 'va'),
      account: String(m.account || '').trim(),
      holder: String(m.holder || '').trim(),
      hint: String(m.hint || '').trim(),
    })).filter((m) => m.code && m.name);
    updates.deposit_methods = JSON.stringify(clean);
  }
  await store.setSettings(updates);
  // Webhook secret berubah → catat aktivitas audit.
  if (updates.atlantic_webhook_secret) await store.pushActivity(req.user.id, 'account', 'Webhook secret provider diperbarui', { by: req.user.email });
  res.json({ ok: true, updated: Object.keys(updates) });
});

// Tes koneksi provider dengan kredensial tersimpan.
router.post('/admin/settings/test-provider', async (req, res) => {
  try {
    const prof = await provider.profile();
    const bal = await provider.balance();
    res.json({ ok: true, name: prof.name, isReseller: !!prof.is_reseller, tier: prof.tier, balance: Number(bal.balance), apiKeyHint: prof.api_key_hint || '' });
  } catch (e) {
    res.status(502).json({ ok: false, error: { code: e.code || 'PROVIDER_ERROR', message: e.message, status: e.status || null } });
  }
});

// ---------- Audit webhook & aktivitas ----------
router.get('/admin/webhooks', async (req, res) => {
  res.json({ events: await store.listWebhookEvents(req.query.limit || 30) });
});
router.get('/admin/activities', async (req, res) => {
  res.json(await store.listAllActivities({ q: req.query.q, page: req.query.page, perPage: req.query.perPage }));
});

module.exports = { router };
