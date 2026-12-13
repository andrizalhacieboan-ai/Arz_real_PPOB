'use strict';
const express = require('express');
const store = require('../lib/store.cjs');
const { requireAuth } = require('../lib/middleware.cjs');

const router = express.Router();

// Ringkasan untuk kartu saldo & beranda.
router.get('/summary', requireAuth, async (req, res) => {
  const [orders, deposits, announcements] = await Promise.all([
    store.getUserOrders(req.user.id, { limit: 100 }),
    store.getUserDeposits(req.user.id, 100),
    store.listAnnouncements(true, 3),
  ]);
  res.json({
    balance: req.user.balance,
    points: req.user.points,
    counts: {
      success: orders.filter((o) => o.status === 'success').length,
      processing: orders.filter((o) => o.status === 'processing').length,
      total: orders.length,
      depositSuccess: deposits.filter((x) => x.status === 'success').length,
    },
    recent: orders.slice(0, 3),
    announcements,
  });
});

// Pengumuman aktif (publik).
router.get('/announcements', async (req, res) => {
  res.json({ announcements: await store.listAnnouncements(true, 10) });
});

module.exports = { router };
