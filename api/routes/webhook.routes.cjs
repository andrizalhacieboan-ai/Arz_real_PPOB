'use strict';
const express = require('express');
const crypto = require('crypto');
const store = require('../lib/store.cjs');
const provider = require('../lib/provider.cjs');
const { refundOrder } = require('./orders.routes.cjs');

const router = express.Router();

// ============================================================
// Webhook Atlantic-pedia.
// Verifikasi tanda tangan HMAC-SHA256 atas BODY MENTAH dengan
// webhook secret (Header: X-ATL-Signature: sha256=<hmac_hex>).
// Event: order.success | order.failed | order.expired.
// Deduplikasi berdasarkan X-ATL-Delivery.
// ============================================================
router.post('/webhooks/atlantic', express.raw({ type: '*/*', limit: '256kb' }), async (req, res) => {
  const delivery = String(req.headers['x-atl-delivery'] || '');
  const event = String(req.headers['x-atl-event'] || '');
  const signature = String(req.headers['x-atl-signature'] || '');
  const raw = req.body && Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');

  const { webhookSecret } = await provider.creds();
  if (!webhookSecret) {
    return res.status(500).json({ error: { code: 'NO_SECRET', message: 'Webhook secret belum diatur di admin.' } });
  }
  if (!delivery || !signature.startsWith('sha256=')) {
    return res.status(401).json({ error: { code: 'BAD_SIGNATURE', message: 'Header webhook tidak lengkap.' } });
  }
  const expected = 'sha256=' + crypto.createHmac('sha256', webhookSecret).update(raw).digest('hex');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!valid) {
    await store.recordWebhookEvent({ delivery, event, valid: false, orderRef: '', payload: raw.toString('utf8').slice(0, 2000) });
    return res.status(401).json({ error: { code: 'BAD_SIGNATURE', message: 'Tanda tangan webhook tidak valid.' } });
  }

  let body = {};
  try { body = JSON.parse(raw.toString('utf8') || '{}'); } catch { body = {}; }
  const data = body.data || body || {};
  const orderNumber = data.order_number || data.id || body.order_number || '';
  const sn = data.sn || body.sn || '';

  // Deduplikasi delivery id (percobaan ulang provider memakai id yang sama).
  const fresh = await store.recordWebhookEvent({ delivery, event, valid: true, orderRef: String(orderNumber), payload: raw.toString('utf8').slice(0, 4000) });
  if (!fresh) return res.json({ ok: true, duplicate: true });

  const statusByEvent = {
    'order.success': 'success',
    'order.failed': 'failed',
    'order.expired': 'expired',
  };
  const status = statusByEvent[event];
  if (orderNumber && status) {
    const prev = await store.getOrder(String(orderNumber));
    const order = await store.updateOrder(String(orderNumber), { status, sn: String(sn) });
    if (order && (status === 'failed' || status === 'expired') && !prev.refunded) {
      await refundOrder(prev, prev.total, status === 'expired' ? 'Pesanan kedaluwarsa (webhook)' : 'Pesanan gagal (webhook)');
      await store.updateOrder(prev.ref, { refunded: true });
    }
    if (order && status === 'success' && prev.status !== 'success') {
      await store.addPoints(prev.userId, Math.floor(prev.total / 10000));
      await store.pushActivity(prev.userId, 'order', `Transaksi ${prev.productName} berhasil`, { ref: prev.ref, total: prev.total });
    }
  }

  // Provider wajib mendapat HTTP 2xx setelah notifikasi diterima.
  res.json({ ok: true });
});

module.exports = { router };
