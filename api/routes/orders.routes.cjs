'use strict';
const express = require('express');
const store = require('../lib/store.cjs');
const provider = require('../lib/provider.cjs');
const { requireAuth } = require('../lib/middleware.cjs');

const router = express.Router();

// Validasi target ringan berdasarkan kategori produk.
function validateTarget(product, target) {
  const t = String(target || '').trim();
  if (!t || t.length > 64) return 'Nomor tujuan wajib diisi.';
  const cat = String(product.category || '').toLowerCase();
  if (/pulsa|data|emoney|e-money|wallet/.test(cat) && !/^[0-9]{8,14}$/.test(t.replace(/\s|-/g, ''))) {
    return 'Nomor HP tidak valid. Gunakan format 08xxxxxxxxxx.';
  }
  if (/pln|listrik|token/.test(cat) && !/^[0-9]{10,14}$/.test(t.replace(/\s|-/g, ''))) {
    return 'ID pelanggan / nomor meter harus 10–14 digit angka.';
  }
  return null;
}

// ============================================================
// Buat pesanan NYATA via Atlantic-pedia:
// 1. Debit saldo lokal secara atomik
// 2. Panggil provider (X-Transaction-PIN, reff_id = ref lokal, limit_price)
// 3. Gagal di provider → saldo otomatis dikembalikan
// ============================================================
router.post('/orders', requireAuth, async (req, res) => {
  const { code, target, zone } = req.body || {};
  const product = await store.getProductByCode(String(code || '').trim());
  if (!product || !product.active) {
    return res.status(400).json({ error: { code: 'BAD_PRODUCT', message: 'Produk tidak ditemukan atau sedang tidak aktif.' } });
  }
  const badTarget = validateTarget(product, target);
  if (badTarget) {
    return res.status(400).json({ error: { code: 'BAD_INPUT', message: badTarget } });
  }
  // Validasi kebutuhan zona SEBELUM debit saldo.
  if (product.requiresZone && !String(zone || '').trim()) {
    return res.status(400).json({ error: { code: 'ZONE_REQUIRED', message: 'Produk ini butuh Zona/Server (mis. ID server game). Isi dulu zona tujuan.' } });
  }
  const price = product.price; // override_price ?? selling_price

  const newBalance = await store.debitBalance(req.user.id, price);
  if (newBalance == null) {
    return res.status(402).json({
      error: {
        code: 'INSUFFICIENT_BALANCE',
        message: `Saldo tidak cukup. Total Rp ${price.toLocaleString('id-ID')}, saldo kamu Rp ${req.user.balance.toLocaleString('id-ID')}.`,
        needed: price,
        balance: req.user.balance,
      },
    });
  }

  const ref = store.refNo('TRX');
  let order = await store.createOrder({
    id: store.id('ord'),
    userId: req.user.id,
    ref,
    productId: product.id,
    productCode: product.code,
    productName: product.name,
    category: product.category,
    brand: product.brand,
    target: String(target).trim(),
    zone: String(zone || '').trim(),
    amount: price,
    fee: 0,
    total: price,
    status: 'processing',
  });

  let providerData = null;
  try {
    providerData = await provider.createOrder({
      code: product.code,
      target: String(target).trim(),
      zone: String(zone || '').trim() || undefined,
      reffId: ref,
      limitPrice: price,
    });
    const status = provider.mapStatus(providerData.status);
    const provTotal = Number(providerData.total || providerData.amount || price);
    const fields = {
      provider_order_number: providerData.order_number || providerData.reff_id || '',
      amount: price,
      fee: Number(providerData.fee || 0),
      status,
      sn: providerData.sn || '',
    };
    if (status === 'success') {
      await store.addPoints(req.user.id, Math.floor(price / 10000));
      await store.pushActivity(req.user.id, 'order', `Transaksi ${product.name} berhasil`, { ref, total: price });
    } else if (status === 'failed' || status === 'expired') {
      await refundOrder(order, price, status === 'expired' ? 'Pesanan kedaluwarsa' : 'Pesanan gagal diproses provider');
      fields.refunded = true;
    } else if (provTotal > price) {
      // Harga provider lebih tinggi dari harga jual — gagalkan & kembalikan saldo.
      await refundOrder(order, price, 'Harga provider berubah lebih tinggi dari harga jual');
      fields.status = 'failed';
      fields.refunded = true;
    }
    order = await store.updateOrder(ref, fields);
  } catch (e) {
    await refundOrder(order, price, e.message);
    order = await store.updateOrder(ref, { status: 'failed', refunded: true, note: String(e.message || '').slice(0, 300) });
    await store.pushActivity(req.user.id, 'order', `Transaksi ${product.name} gagal: ${e.message}`, { ref });
    return res.status(e.code === 'NO_API_KEY' || e.code === 'NO_PIN' || e.code === 'ZONE_REQUIRED' ? 400 : 502).json({
      error: { code: e.code || 'PROVIDER_ERROR', message: e.message },
      order,
    });
  }

  const fresh = await store.getUser(req.user.id);
  res.status(201).json({ order, balance: fresh.balance });
});

// Kembalikan saldo pengguna (dipanggil saat pesanan gagal).
async function refundOrder(order, amount, note) {
  if (!order || order.refunded) return;
  await store.creditBalance(order.userId, amount);
  await store.pushActivity(order.userId, 'refund', `Pengembalian saldo Rp ${Number(amount).toLocaleString('id-ID')}: ${note || 'pesanan gagal'}`, { ref: order.ref });
}

// Riwayat transaksi milik pengguna.
router.get('/orders', requireAuth, async (req, res) => {
  const orders = await store.getUserOrders(req.user.id, { limit: 100 });
  res.json({ orders });
});

// Detail pesanan (pemilik atau admin).
router.get('/orders/:ref', requireAuth, async (req, res) => {
  const order = await store.getOrder(req.params.ref);
  if (!order || (order.userId !== req.user.id && !req.user.isAdmin)) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan.' } });
  }
  res.json({ order });
});

// Tarik status terbaru dari provider (fallback bila webhook belum masuk).
router.post('/orders/:ref/sync', requireAuth, async (req, res) => {
  let order = await store.getOrder(req.params.ref);
  if (!order || (order.userId !== req.user.id && !req.user.isAdmin)) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan.' } });
  }
  if (['success', 'failed', 'expired'].includes(order.status)) {
    return res.json({ order, message: 'Pesanan sudah memiliki status final.' });
  }
  if (!order.providerOrderNumber) {
    return res.status(400).json({ error: { code: 'NO_PROVIDER_REF', message: 'Pesanan belum memiliki nomor dari provider.' } });
  }
  try {
    const data = await provider.orderStatus(order.providerOrderNumber);
    const status = provider.mapStatus(data.status);
    const fields = { status, sn: data.sn || '' };
    if ((status === 'failed' || status === 'expired') && !order.refunded) {
      await refundOrder(order, order.total, status === 'expired' ? 'Pesanan kedaluwarsa' : 'Pesanan gagal');
      fields.refunded = true;
    }
    if (status === 'success' && order.status !== 'success') {
      await store.addPoints(order.userId, Math.floor(order.total / 10000));
      await store.pushActivity(order.userId, 'order', `Transaksi ${order.productName} berhasil`, { ref: order.ref, total: order.total });
    }
    order = await store.updateOrder(order.ref, fields);
  } catch (e) {
    return res.status(502).json({ error: { code: e.code || 'PROVIDER_ERROR', message: e.message } });
  }
  res.json({ order });
});

module.exports = { router, refundOrder };
