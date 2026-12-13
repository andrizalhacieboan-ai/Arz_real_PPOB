'use strict';
const express = require('express');
const crypto = require('crypto');
const store = require('../lib/store.cjs');
const { requireAuth } = require('../lib/middleware.cjs');

const router = express.Router();

// Konfigurasi deposit dibaca dari pengaturan admin (bukan hardcode).
function depositConfig(settings) {
  let methods = [];
  try { methods = JSON.parse(settings.deposit_methods || '[]'); } catch { methods = []; }
  let presets = [];
  try { presets = JSON.parse(settings.deposit_presets || '[]'); } catch { presets = []; }
  return {
    min: Number(settings.deposit_min || 10000),
    max: Number(settings.deposit_max || 10000000),
    presets: Array.isArray(presets) ? presets : [],
    methods: Array.isArray(methods) ? methods : [],
  };
}

router.get('/deposit-config', requireAuth, async (req, res) => {
  const cfg = depositConfig(await store.getSettings());
  res.json(cfg);
});

router.get('/deposits', requireAuth, async (req, res) => {
  const deposits = await store.getUserDeposits(req.user.id, 50);
  res.json({ deposits });
});

// Buat permintaan deposit — status pending, diverifikasi manual oleh admin.
router.post('/deposits', requireAuth, async (req, res) => {
  const { amount, method } = req.body || {};
  const cfg = depositConfig(await store.getSettings());
  const amt = Number(amount);
  if (!Number.isInteger(amt) || amt < cfg.min || amt > cfg.max) {
    return res.status(400).json({
      error: {
        code: 'BAD_AMOUNT',
        message: `Nominal deposit harus antara Rp ${cfg.min.toLocaleString('id-ID')} dan Rp ${cfg.max.toLocaleString('id-ID')}.`,
      },
    });
  }
  const m = cfg.methods.find((x) => x.code === method);
  if (!m) {
    return res.status(400).json({ error: { code: 'BAD_METHOD', message: 'Metode pembayaran tidak ditemukan atau belum diaktifkan admin.' } });
  }
  if (!m.account) {
    return res.status(400).json({ error: { code: 'METHOD_NOT_READY', message: `Metode ${m.name} belum tersedia. Admin belum mengatur nomor rekeningnya.` } });
  }

  const uniqueCode = crypto.randomInt(100, 999);
  const dep = await store.createDeposit({
    id: store.id('dep'),
    userId: req.user.id,
    ref: store.refNo('DEP'),
    amount: amt,
    uniqueCode,
    total: amt + uniqueCode,
    method: m.code,
    methodName: m.name,
    methodKind: m.kind || '',
    vaNumber: m.kind === 'va'
      ? String(m.account).replace(/\D/g, '') // nomor rekening/VA yang diatur admin
      : m.account,
  });
  await store.pushActivity(req.user.id, 'deposit', `Permintaan deposit Rp ${amt.toLocaleString('id-ID')} dibuat via ${m.name}`, { ref: dep.ref });
  res.status(201).json({ deposit: dep, config: cfg });
});

module.exports = { router, depositConfig };
