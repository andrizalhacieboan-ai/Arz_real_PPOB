'use strict';
const crypto = require('crypto');
const db = require('./db.cjs');

// ============================================================
// Store KilatPay REAL — akses data Postgres (Supabase).
// Semua nominal uang INTEGER rupiah. Timestamp dikirim ke klien
// sebagai epoch-ms. Kolom BIGINT dari pg datang sebagai string
// → selalu Number() di mapper.
// ============================================================

const ts = (v) => {
  if (v == null) return null;
  if (v instanceof Date) return v.getTime();
  const n = Date.parse(v);
  return Number.isNaN(n) ? null : n;
};
const num = (v) => (v == null ? null : Number(v));

function id(prefix) {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}
function refNo(prefix) {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `${prefix}-${ymd}-${crypto.randomInt(1000, 10000)}`;
}
function likeQ(q) {
  return '%' + String(q || '').replace(/([%_\\])/g, '\\$1').trim() + '%';
}

// ---------- Mappers ----------
function mapUser(r) {
  if (!r) return null;
  return {
    id: r.id, name: r.name, email: r.email, phone: r.phone || '', address: r.address || '',
    birthdate: r.birthdate || '', gender: r.gender || '',
    balance: Number(r.balance), points: Number(r.points),
    verified: !!r.verified, twofa: !!r.twofa, isAdmin: !!r.is_admin,
    createdAt: ts(r.created_at),
  };
}
function mapDevice(r) {
  if (!r) return null;
  return {
    id: r.id, name: r.name, browser: r.browser, os: r.os, kind: r.kind, ip: r.ip || '-',
    firstSeen: ts(r.first_seen), lastSeen: ts(r.last_seen),
  };
}
function mapActivity(r) {
  if (!r) return null;
  let meta = {};
  try { meta = typeof r.meta === 'string' ? JSON.parse(r.meta || '{}') : r.meta || {}; } catch { meta = {}; }
  return { id: r.id, type: r.type, message: r.message, meta, createdAt: ts(r.created_at) };
}
function mapDeposit(r) {
  if (!r) return null;
  return {
    id: r.id, userId: r.user_id, ref: r.ref, amount: Number(r.amount), uniqueCode: Number(r.unique_code), total: Number(r.total),
    method: r.method, methodName: r.method_name, methodKind: r.method_kind || '', vaNumber: r.va_number,
    status: r.status, note: r.note || '', createdAt: ts(r.created_at), completedAt: ts(r.completed_at),
  };
}
function mapOrder(r) {
  if (!r) return null;
  return {
    id: r.id, userId: r.user_id, ref: r.ref, providerOrderNumber: r.provider_order_number || '',
    productId: num(r.product_id), productCode: r.product_code, productName: r.product_name,
    category: r.category || '', brand: r.brand || '', target: r.target, zone: r.zone || '',
    amount: Number(r.amount), fee: Number(r.fee), total: Number(r.total),
    status: r.status, sn: r.sn || '', note: r.note || '', refunded: !!r.refunded,
    createdAt: ts(r.created_at), updatedAt: ts(r.updated_at),
  };
}
function mapProduct(r) {
  if (!r) return null;
  return {
    id: Number(r.id), code: r.code, name: r.name, brand: r.brand || '', category: r.category || '',
    sellingPrice: Number(r.selling_price), resellerPrice: Number(r.reseller_price), discount: Number(r.discount),
    stock: num(r.stock), unlimitedStock: !!r.unlimited_stock, requiresZone: !!r.requires_zone,
    targetLabel: r.target_label || 'Nomor HP',
    price: num(r.override_price) ?? Number(r.selling_price),
    hasOverride: num(r.override_price) != null,
    active: !!r.active, syncedAt: ts(r.synced_at),
  };
}
function mapAnnouncement(r) {
  if (!r) return null;
  return { id: r.id, tag: r.tag, title: r.title, body: r.body, date: r.date, active: !!r.active, createdAt: ts(r.created_at) };
}

// ---------- Pengguna ----------
async function createUser(u) {
  const row = await db.one(
    `INSERT INTO users (id, name, email, phone, address, birthdate, gender, password_hash, password_salt, balance, points)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,0,0) RETURNING *`,
    [u.id, u.name, u.email, u.phone || '', u.address || '', u.birthdate || '', u.gender || '', u.passwordHash, u.passwordSalt]
  );
  return mapUser(row);
}
async function findUserByEmail(email) {
  // Baris mentah (berisi hash) untuk verifikasi login — jangan dikirim ke klien.
  const e = String(email || '').trim().toLowerCase();
  return db.one('SELECT * FROM users WHERE lower(email) = $1', [e]);
}
async function getUser(uid) {
  return mapUser(await db.one('SELECT * FROM users WHERE id = $1', [uid]));
}
async function updateUser(id, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return getUser(id);
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  const row = await db.one(`UPDATE users SET ${sets} WHERE id = $1 RETURNING *`, [id, ...keys.map((k) => fields[k])]);
  return mapUser(row);
}
// Debit atomik: hanya jika saldo cukup. Return saldo baru atau null.
// Cast ::bigint penting: postgres menerima, pg-mem butuh agar operand tidak tertukar.
async function debitBalance(uid, amount) {
  const row = await db.one(
    'UPDATE users SET balance = balance - $2::bigint WHERE id = $1 AND balance >= $2::bigint RETURNING balance',
    [uid, amount]
  );
  return row ? Number(row.balance) : null;
}
async function creditBalance(uid, amount) {
  const row = await db.one('UPDATE users SET balance = balance + $2::bigint WHERE id = $1 RETURNING balance', [uid, amount]);
  return row ? Number(row.balance) : null;
}
async function addPoints(uid, delta) {
  await db.exec('UPDATE users SET points = GREATEST(0, points + $2::int) WHERE id = $1', [uid, delta]);
}
async function recordLoginFailure(uid, maxAttempts, lockMs) {
  // Hitung di sisi aplikasi agar portable (tanpa cast interval).
  const raw = await db.one('SELECT failed_logins, locked_until FROM users WHERE id = $1', [uid]);
  if (!raw) return { failures: 0, lockedUntil: null };
  const prev = Number(raw.failed_logins) || 0;
  const lockedAt = ts(raw.locked_until);
  const stillLocked = lockedAt && lockedAt > Date.now();
  // Kunci kedaluwarsa → penghitung mulai dari nol lagi.
  const failures = stillLocked || !lockedAt ? prev : 0;
  const nextFailures = failures + 1;
  const lockedUntil = nextFailures >= maxAttempts ? Date.now() + lockMs : (stillLocked ? lockedAt : null);
  await db.exec('UPDATE users SET failed_logins = $2, locked_until = $3 WHERE id = $1', [uid, nextFailures, lockedUntil ? new Date(lockedUntil).toISOString() : null]);
  return { failures: nextFailures, lockedUntil };
}
async function resetLoginFailures(uid) {
  await db.exec('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1', [uid]);
}
async function deleteUser(id) {
  const row = await db.one('DELETE FROM users WHERE id = $1 AND is_admin = FALSE RETURNING id', [id]);
  return !!row;
}
async function listUsers({ q = '', page = 1, perPage = 20 } = {}) {
  const pp = Math.min(100, Math.max(1, Number(perPage) || 20));
  const off = (Math.max(1, Number(page) || 1) - 1) * pp;
  const params = [];
  let where = '';
  if (q) { params.push(likeQ(q)); where = `WHERE name ILIKE $1 OR email ILIKE $1 OR phone ILIKE $1 OR id ILIKE $1`; }
  const total = Number((await db.one(`SELECT COUNT(*)::int AS n FROM users ${where}`, params)).n);
  const rows = await db.query(
    `SELECT * FROM users ${where} ORDER BY created_at DESC LIMIT ${pp} OFFSET ${off}`,
    params
  );
  return { items: rows.map(mapUser), total, page: Math.max(1, Number(page) || 1), perPage: pp };
}

// ---------- Perangkat ----------
async function upsertDevice(userId, ua, ip) {
  const { parseUA, uaHash } = require('./auth.cjs');
  const h = uaHash(ua);
  const p = parseUA(ua);
  const existing = await db.one('SELECT id FROM devices WHERE user_id = $1 AND ua_hash = $2', [userId, h]);
  if (existing) {
    // Hanya $1 dan $2 yang dirujuk: parameter ekstra yang tidak dipakai membuat
    // Postgres asli menolak parse ("could not determine data type of parameter").
    const row = await db.one(
      'UPDATE devices SET last_seen = now(), ip = COALESCE($2::text, ip) WHERE id = $1 RETURNING *',
      [existing.id, ip || null]
    );
    return mapDevice(row);
  }
  const row = await db.one(
    `INSERT INTO devices (id, user_id, ua_hash, name, browser, os, kind, ip)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [id('dev'), userId, h, `${p.browser} · ${p.os}`, p.browser, p.os, p.kind, ip || '-']
  );
  return mapDevice(row);
}
async function listDevices(userId) {
  return (await db.query('SELECT * FROM devices WHERE user_id = $1 ORDER BY last_seen DESC', [userId])).map(mapDevice);
}

// ---------- Aktivitas ----------
async function pushActivity(userId, type, message, meta) {
  const row = await db.one(
    'INSERT INTO activities (id, user_id, type, message, meta) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [id('act'), userId, type, message, JSON.stringify(meta || {})]
  );
  return mapActivity(row);
}
async function listActivities(userId, limit = 30) {
  const lim = Math.min(100, Math.max(1, Number(limit) || 30));
  return (await db.query('SELECT * FROM activities WHERE user_id = $1 ORDER BY created_at DESC LIMIT ' + lim, [userId])).map(mapActivity);
}
async function listAllActivities({ q = '', page = 1, perPage = 30 } = {}) {
  const pp = Math.min(100, Math.max(1, Number(perPage) || 30));
  const off = (Math.max(1, Number(page) || 1) - 1) * pp;
  const params = [];
  let where = '';
  if (q) { params.push(likeQ(q)); where = 'WHERE message ILIKE $1 OR type ILIKE $1'; }
  const total = Number((await db.one(`SELECT COUNT(*)::int AS n FROM activities ${where}`, params)).n);
  const rows = await db.query(`SELECT * FROM activities ${where} ORDER BY created_at DESC LIMIT ${pp} OFFSET ${off}`, params);
  return { items: rows.map(mapActivity), total, perPage: pp };
}

// ---------- Deposit ----------
async function createDeposit(d) {
  const row = await db.one(
    `INSERT INTO deposits (id, user_id, ref, amount, unique_code, total, method, method_name, method_kind, va_number)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [d.id, d.userId, d.ref, d.amount, d.uniqueCode, d.total, d.method, d.methodName, d.methodKind || '', d.vaNumber]
  );
  return mapDeposit(row);
}
async function getDeposit(depId) {
  return mapDeposit(await db.one('SELECT * FROM deposits WHERE id = $1', [depId]));
}
async function getUserDeposits(userId, limit = 50) {
  const lim = Math.min(100, Math.max(1, Number(limit) || 50));
  return (await db.query('SELECT * FROM deposits WHERE user_id = $1 ORDER BY created_at DESC LIMIT ' + lim, [userId])).map(mapDeposit);
}
async function listDeposits({ status = '', q = '', page = 1, perPage = 20 } = {}) {
  const pp = Math.min(100, Math.max(1, Number(perPage) || 20));
  const off = (Math.max(1, Number(page) || 1) - 1) * pp;
  const params = [];
  const where = [];
  if (status) { params.push(status); where.push(`status = $${params.length}`); }
  if (q) { params.push(likeQ(q)); where.push(`(ref ILIKE $${params.length} OR va_number ILIKE $${params.length})`); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = Number((await db.one(`SELECT COUNT(*)::int AS n FROM deposits ${w}`, params)).n);
  const rows = await db.query(`SELECT * FROM deposits ${w} ORDER BY created_at DESC LIMIT ${pp} OFFSET ${off}`, params);
  return { items: rows.map(mapDeposit), total, perPage: pp };
}
async function updateDeposit(depId, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return getDeposit(depId);
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  const row = await db.one(`UPDATE deposits SET ${sets} WHERE id = $1 RETURNING *`, [depId, ...keys.map((k) => fields[k])]);
  return mapDeposit(row);
}

// ---------- Pesanan ----------
async function createOrder(o) {
  const row = await db.one(
    `INSERT INTO orders (id, user_id, ref, product_id, product_code, product_name, category, brand, target, zone, amount, fee, total, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
    [o.id, o.userId, o.ref, o.productId ?? null, o.productCode, o.productName, o.category || '', o.brand || '',
     o.target, o.zone || '', o.amount, o.fee || 0, o.total, o.status || 'processing']
  );
  return mapOrder(row);
}
async function getOrder(refOrId) {
  // Cocokkan ref lokal, id, ATAU nomor provider (untuk webhook).
  return mapOrder(await db.one('SELECT * FROM orders WHERE ref = $1 OR id = $1 OR provider_order_number = $1', [refOrId]));
}
async function getUserOrders(userId, { limit = 100 } = {}) {
  const lim = Math.min(200, Math.max(1, Number(limit) || 100));
  return (await db.query('SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT ' + lim, [userId])).map(mapOrder);
}
async function listOrders({ status = '', q = '', page = 1, perPage = 20 } = {}) {
  const pp = Math.min(100, Math.max(1, Number(perPage) || 20));
  const off = (Math.max(1, Number(page) || 1) - 1) * pp;
  const params = [];
  const where = [];
  if (status) { params.push(status); where.push(`status = $${params.length}`); }
  if (q) {
    params.push(likeQ(q));
    const n = params.length;
    where.push(`(ref ILIKE $${n} OR provider_order_number ILIKE $${n} OR product_name ILIKE $${n} OR target ILIKE $${n})`);
  }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = Number((await db.one(`SELECT COUNT(*)::int AS n FROM orders ${w}`, params)).n);
  const rows = await db.query(`SELECT * FROM orders ${w} ORDER BY created_at DESC LIMIT ${pp} OFFSET ${off}`, params);
  return { items: rows.map(mapOrder), total, perPage: pp };
}
async function updateOrder(refOrId, fields) {
  // Return: baris SETELAH update. Pemanggil yang butuh status lama harus
  // mengambil getOrder() terlebih dahulu.
  const keys = Object.keys(fields);
  const row = keys.length
    ? await db.one(
        `UPDATE orders SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now()
         WHERE ref = $1 OR id = $1 OR provider_order_number = $1 RETURNING *`,
        [refOrId, ...keys.map((k) => fields[k])]
      )
    : await db.one('SELECT * FROM orders WHERE ref = $1 OR id = $1 OR provider_order_number = $1', [refOrId]);
  return mapOrder(row);
}
async function ordersByStatus() {
  const rows = await db.query('SELECT status, COUNT(*)::int AS n FROM orders GROUP BY status');
  const out = {};
  rows.forEach((r) => { out[r.status] = Number(r.n); });
  return out;
}

// ---------- Produk ----------
async function upsertProduct(p) {
  await db.exec(
    `INSERT INTO products (id, code, name, brand, category, payment_type, selling_price, reseller_price, discount,
                           stock, unlimited_stock, requires_zone, target_label, active, synced_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,TRUE,now())
     ON CONFLICT (id) DO UPDATE SET
       code = EXCLUDED.code, name = EXCLUDED.name, brand = EXCLUDED.brand, category = EXCLUDED.category,
       payment_type = EXCLUDED.payment_type, selling_price = EXCLUDED.selling_price,
       reseller_price = EXCLUDED.reseller_price, discount = EXCLUDED.discount, stock = EXCLUDED.stock,
       unlimited_stock = EXCLUDED.unlimited_stock, requires_zone = EXCLUDED.requires_zone,
       target_label = EXCLUDED.target_label, synced_at = now()`,
    [p.id, p.code, p.name, p.brand || '', p.category || '', p.payment_type || 'prabayar', p.selling_price || 0,
     p.reseller_price || 0, p.discount || 0, p.stock ?? null, !!p.unlimited_stock, !!p.requires_zone, p.target_label || 'Nomor HP']
  );
}
async function deactivateProductsMissing(ids) {
  // Nonaktifkan produk lokal yang tidak lagi ada di provider.
  const rows = await db.query('SELECT id FROM products WHERE active = TRUE');
  const have = new Set(rows.map((r) => Number(r.id)));
  const gone = [...have].filter((x) => !ids.has(x));
  for (const gid of gone) await db.exec('UPDATE products SET active = FALSE WHERE id = $1', [gid]);
  return gone.length;
}
async function listProducts({ activeOnly = true, q = '', category = '', page = 1, perPage = 30 } = {}) {
  const pp = Math.min(100, Math.max(1, Number(perPage) || 30));
  const off = (Math.max(1, Number(page) || 1) - 1) * pp;
  const params = [];
  const where = [];
  if (activeOnly) where.push('active = TRUE');
  if (category) { params.push(category); where.push(`category = $${params.length}`); }
  if (q) {
    params.push(likeQ(q));
    const n = params.length;
    where.push(`(name ILIKE $${n} OR code ILIKE $${n} OR brand ILIKE $${n} OR category ILIKE $${n})`);
  }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = Number((await db.one(`SELECT COUNT(*)::int AS n FROM products ${w}`, params)).n);
  const rows = await db.query(
    `SELECT * FROM products ${w} ORDER BY category, name LIMIT ${pp} OFFSET ${off}`,
    params
  );
  return { items: rows.map(mapProduct), total, perPage: pp };
}
async function getProductByCode(code) {
  return mapProduct(await db.one('SELECT * FROM products WHERE code = $1', [code]));
}
async function getProduct(pid) {
  return mapProduct(await db.one('SELECT * FROM products WHERE id = $1', [Number(pid)]));
}
async function updateProduct(pid, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return getProduct(pid);
  const row = await db.one(
    `UPDATE products SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING *`,
    [Number(pid), ...keys.map((k) => fields[k])]
  );
  return mapProduct(row);
}
async function deleteProduct(pid) {
  await db.exec('DELETE FROM products WHERE id = $1', [Number(pid)]);
}
async function productCategories() {
  const rows = await db.query(
    "SELECT category, COUNT(*)::int AS n FROM products WHERE active = TRUE AND category <> '' GROUP BY category ORDER BY category"
  );
  return rows.map((r) => ({ code: r.category, name: r.category, count: Number(r.n) }));
}
async function productStats() {
  return db.one('SELECT COUNT(*)::int AS total, SUM(CASE WHEN active THEN 1 ELSE 0 END)::int AS active FROM products');
}

// ---------- Pengumuman ----------
async function listAnnouncements(activeOnly = true, limit = 20) {
  const lim = Math.min(50, Math.max(1, Number(limit) || 20));
  const w = activeOnly ? 'WHERE active = TRUE' : '';
  return (await db.query(`SELECT * FROM announcements ${w} ORDER BY created_at DESC LIMIT ${lim}`)).map(mapAnnouncement);
}
async function createAnnouncement(a) {
  const row = await db.one(
    'INSERT INTO announcements (id, tag, title, body, date, active) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
    [id('ann'), a.tag || 'INFO', a.title, a.body || '', a.date || new Date().toISOString().slice(0, 10), a.active !== false]
  );
  return mapAnnouncement(row);
}
async function updateAnnouncement(aid, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return null;
  const row = await db.one(
    `UPDATE announcements SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING *`,
    [aid, ...keys.map((k) => fields[k])]
  );
  return mapAnnouncement(row);
}
async function deleteAnnouncement(aid) {
  await db.exec('DELETE FROM announcements WHERE id = $1', [aid]);
}

// ---------- Pengaturan ----------
async function getSettings() {
  const rows = await db.query('SELECT key, value FROM settings');
  const out = {};
  rows.forEach((r) => { out[r.key] = r.value; });
  return out;
}
async function getSetting(key, def = '') {
  const row = await db.one('SELECT value FROM settings WHERE key = $1', [key]);
  return row ? row.value : def;
}
async function setSettings(obj) {
  for (const [k, v] of Object.entries(obj)) {
    await db.exec(
      `INSERT INTO settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [k, String(v)]
    );
  }
}

// ---------- Webhook ----------
async function recordWebhookEvent(e) {
  // Cek dulu lalu insert (portabel); ON CONFLICT tetap sebagai pengaman race.
  const existing = await db.one('SELECT delivery FROM webhook_events WHERE delivery = $1', [e.delivery]);
  if (existing) return false;
  const row = await db.one(
    `INSERT INTO webhook_events (delivery, event, valid, order_ref, payload)
     VALUES ($1,$2,$3,$4,$5) ON CONFLICT (delivery) DO NOTHING RETURNING delivery`,
    [e.delivery, e.event || '', !!e.valid, e.orderRef || '', e.payload || '']
  );
  return !!row; // false = duplikat (sudah pernah diterima)
}
async function listWebhookEvents(limit = 30) {
  const lim = Math.min(100, Math.max(1, Number(limit) || 30));
  const rows = await db.query('SELECT * FROM webhook_events ORDER BY received_at DESC LIMIT ' + lim);
  return rows.map((r) => ({
    delivery: r.delivery, event: r.event, valid: !!r.valid, orderRef: r.order_ref,
    payload: (() => { try { return JSON.parse(r.payload || '{}'); } catch { return {}; } })(),
    receivedAt: ts(r.received_at),
  }));
}

// ---------- Statistik admin ----------
async function adminStats() {
  const [users, orders, dep, prod, balanceSum] = await Promise.all([
    db.one('SELECT COUNT(*)::int AS n FROM users'),
    ordersByStatus(),
    db.one(`SELECT
              SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END)::int AS pending,
              SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END)::int AS success,
              COALESCE(SUM(CASE WHEN status = 'success' THEN amount ELSE 0 END), 0) AS total
            FROM deposits`),
    productStats(),
    db.one('SELECT COALESCE(SUM(balance), 0) AS s FROM users'),
  ]);
  return {
    users: Number(users.n),
    userBalance: Number(balanceSum.s),
    orders: orders,
    deposits: { pending: Number(dep.pending), success: Number(dep.success), totalSuccess: Number(dep.total) },
    products: { total: Number(prod.total), active: Number(prod.active) },
  };
}

module.exports = {
  id, refNo,
  mapUser, mapOrder, mapDeposit,
  createUser, findUserByEmail, getUser, updateUser, deleteUser, listUsers,
  debitBalance, creditBalance, addPoints,
  recordLoginFailure, resetLoginFailures,
  upsertDevice, listDevices,
  pushActivity, listActivities, listAllActivities,
  createDeposit, getDeposit, getUserDeposits, listDeposits, updateDeposit,
  createOrder, getOrder, getUserOrders, listOrders, updateOrder, ordersByStatus,
  upsertProduct, deactivateProductsMissing, listProducts, getProductByCode, getProduct, updateProduct, deleteProduct, productCategories, productStats,
  listAnnouncements, createAnnouncement, updateAnnouncement, deleteAnnouncement,
  getSettings, getSetting, setSettings,
  recordWebhookEvent, listWebhookEvents,
  adminStats,
};
