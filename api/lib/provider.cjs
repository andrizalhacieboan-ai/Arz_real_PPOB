'use strict';
// ============================================================
// Klien REST Atlantic-pedia (Reseller API v1).
// Kredensial dibaca dari tabel settings (atur lewat Admin Panel),
// dengan fallback environment variable:
//   ATLANTIC_API_KEY, ATLANTIC_PIN, ATLANTIC_WEBHOOK_SECRET,
//   ATLANTIC_BASE_URL (untuk mock/tes).
// ============================================================
const store = require('./store.cjs');

const DEFAULT_BASE = 'https://atlantic-pedia.co.id';

function perr(code, message, extra) {
  const e = new Error(message);
  e.code = code;
  Object.assign(e, extra || {});
  return e;
}

async function creds() {
  const s = await store.getSettings();
  return {
    apiKey: process.env.ATLANTIC_API_KEY || s.atlantic_api_key || '',
    pin: process.env.ATLANTIC_PIN || s.atlantic_pin || '',
    webhookSecret: process.env.ATLANTIC_WEBHOOK_SECRET || s.atlantic_webhook_secret || '',
    baseUrl: String(process.env.ATLANTIC_BASE_URL || s.atlantic_base_url || DEFAULT_BASE).replace(/\/+$/, ''),
  };
}

async function call(method, path, { headers = {}, body, query } = {}) {
  const { apiKey, baseUrl } = await creds();
  if (!apiKey) throw perr('NO_API_KEY', 'API key Atlantic-pedia belum diatur. Isi di Admin → Pengaturan.');
  let url = baseUrl + path;
  if (query) {
    const qs = new URLSearchParams(
      Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ).toString();
    if (qs) url += (path.includes('?') ? '&' : '?') + qs;
  }
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: {
        'X-API-Key': apiKey,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(Number(process.env.ATL_TIMEOUT_MS || 25000)),
    });
  } catch (e) {
    throw perr('PROVIDER_UNREACHABLE', 'Tidak dapat terhubung ke provider: ' + (e.cause && e.cause.message ? e.cause.message : e.message));
  }
  let data = {};
  const rawText = await res.text().catch(() => '');
  try { data = rawText ? JSON.parse(rawText) : {}; } catch { /* respons bukan JSON */ }
  if (!res.ok) {
    // Proteksi Cloudflare provider (challenge "Just a moment…") menyasar koneksi
    // dari server/datacenter seperti Vercel — bukan masalah API key.
    const cfChallenge = res.headers.get('cf-mitigated') === 'challenge'
      || /just a moment|challenge-platform|cdn-cgi\/challenge|attention required/i.test(rawText);
    if (cfChallenge) {
      throw perr('PROVIDER_BLOCKED_CLOUDFLARE',
        `Provider menolak koneksi dari server (HTTP ${res.status} — proteksi Cloudflare "Just a moment"). Ini BUKAN masalah API key. `
        + 'Solusi: (1) buka dokumentasi/area member Atlantic-pedia lewat browser (yang lolos) dan cek apakah ada Base URL khusus API H2H — bila ada, isi di Admin → Pengaturan → "Base URL provider" lalu simpan & tes lagi; '
        + '(2) hubungi CS Atlantic-pedia: minta path API /api/v1/reseller dikecualikan dari challenge Cloudflare untuk integrasi server (H2H), sebutkan bahwa responsnya 403 "Just a moment".',
        { status: res.status });
    }
    const msg = (data && (data.message || (data.error && (data.error.message || data.error)))) || `HTTP ${res.status}`;
    throw perr('PROVIDER_ERROR', String(msg), { status: res.status, providerData: data });
  }
  return data;
}

// --- Profil & saldo reseller ---
async function profile() {
  const r = await call('GET', '/api/v1/reseller/profile');
  return r.data;
}
async function balance() {
  const r = await call('GET', '/api/v1/reseller/balance');
  return r.data;
}

// --- Katalog produk (paginasi otomatis) ---
async function products({ q = '', perPage = 100, maxPages = 10 } = {}) {
  const pp = Math.min(100, Math.max(1, Number(perPage) || 100));
  const max = Math.max(1, Number(process.env.ATL_SYNC_MAX_PAGES || maxPages));
  const first = await call('GET', '/api/v1/reseller/products', { query: { q, per_page: pp, page: 1 } });
  const items = [...(first.data || [])];
  const lastPage = Math.min(max, Number((first.meta && first.meta.last_page) || 1));
  for (let p = 2; p <= lastPage; p++) {
    const r = await call('GET', '/api/v1/reseller/products', { query: { q, per_page: pp, page: p } });
    items.push(...(r.data || []));
  }
  return items;
}
async function product(pid) {
  const r = await call('GET', `/api/v1/reseller/products/${encodeURIComponent(pid)}`);
  return r.data;
}

// --- Buat pesanan (bayar dari saldo reseller, wajib PIN) ---
async function createOrder({ code, target, zone, reffId, limitPrice } = {}) {
  const { pin } = await creds();
  if (!pin) throw perr('NO_PIN', 'PIN transaksi Atlantic-pedia belum diatur. Isi di Admin → Pengaturan.');
  const body = { code, target, reff_id: reffId };
  if (zone) body.zone = zone;
  if (limitPrice) body.limit_price = limitPrice;
  const r = await call('POST', '/api/v1/reseller/orders', {
    headers: { 'X-Transaction-PIN': pin },
    body,
  });
  return r.data;
}

// --- Status pesanan ---
async function orderStatus(orderNumber) {
  const r = await call('GET', `/api/v1/reseller/orders/${encodeURIComponent(orderNumber)}`);
  return r.data;
}

// Normalisasi status provider → status internal.
function mapStatus(s) {
  const v = String(s || '').toLowerCase();
  if (v === 'success' || v === 'sukses') return 'success';
  if (v === 'failed' || v === 'error' || v === 'gagal') return 'failed';
  if (v === 'expired' || v === 'kedaluwarsa') return 'expired';
  return 'processing'; // processing / pending / lainnya
}

module.exports = { creds, call, profile, balance, products, product, createOrder, orderStatus, mapStatus };
