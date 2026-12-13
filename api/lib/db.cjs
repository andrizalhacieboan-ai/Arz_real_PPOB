'use strict';
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

// ============================================================
// Lapisan koneksi database (siap serverless/Vercel).
// - Produksi : Supabase Postgres lewat DATABASE_URL — WAJIB memakai URL
//   "Transaction pooler" (host *.pooler.supabase.com, port 6543) yang
//   kompatibel IPv4. URL direct (db.*.supabase.co:5432) sering ETIMEDOUT
//   dari runtime serverless.
// - Lokal/tes: tanpa DATABASE_URL → emulator pg-mem dengan schema yang
//   sama persis (db/schema.sql), sehingga SQL yang diuji = SQL produksi.
// Pengaman:
//   1. connectionTimeoutMillis + query_timeout di level driver
//   2. Batas waktu keras per query (tidak ada lagi penggantungan 300 detik)
//   3. Satu kali percobaan ulang dengan pool baru bila koneksi mati
// ============================================================

const CONNECT_TIMEOUT_MS = 10000;  // maks menunggu koneksi TCP baru
const QUERY_TIMEOUT_MS = 20000;    // batas keras per query (jauh di bawah limit Vercel)
const FATAL_CONNECT = /ETIMEDOUT|ECONNREFUSED|ECONNRESET|EHOSTUNREACH|ENETUNREACH|EAI_AGAIN|EPERM|terminated|timeout exceeded/i;

let _pool = null;
let _mode = '';
let _warnedDirect = false;

function memPool() {
  const { newDb } = require('pg-mem');
  const mem = newDb();
  const schemaPath = path.join(__dirname, '..', '..', 'db', 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf8').replace(/--[^\n]*/g, '');
  for (const st of schema.split(';').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean)) {
    mem.public.none(st);
  }
  return new (mem.adapters.createPg().Pool)({});
}

function isDirectSupabase(url) {
  try {
    const u = new URL(url);
    return /(^|\.)db\.[a-z0-9]+\.supabase\.(co|com)$/i.test(u.hostname) || u.port === '5432';
  } catch {
    return false;
  }
}

function pool() {
  if (_pool) return _pool;
  const url = process.env.DATABASE_URL;
  if (url) {
    _mode = 'supabase';
    const needSsl = /supabase/i.test(url) || String(process.env.PGSSL || '') === '1';
    if (!_warnedDirect && isDirectSupabase(url)) {
      _warnedDirect = true;
      console.warn('[KilatPay] PERINGATAN: DATABASE_URL terlihat seperti koneksi DIRECT (db.*.supabase.co / port 5432). '
        + 'Dari Vercel ini sering gagal ETIMEDOUT. Pakai URL "Transaction pooler" Supabase: host *.pooler.supabase.com port 6543.');
    }
    _pool = new Pool({
      connectionString: url,
      max: Number(process.env.PG_POOL_MAX || 3),
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
      keepAlive: true,
      keepAliveInitialDelayMillis: 5000,
      query_timeout: QUERY_TIMEOUT_MS,
      ssl: needSsl ? { rejectUnauthorized: false } : undefined,
    });
    _pool.on('error', (e) => console.error('[KilatPay] Koneksi DB idle bermasalah:', e.message));
  } else {
    _mode = 'memory';
    console.warn('[KilatPay] DATABASE_URL tidak diatur — memakai database memori (pg-mem). Data hilang saat proses berhenti. Untuk produksi isi DATABASE_URL Supabase.');
    _pool = memPool();
  }
  return _pool;
}

async function resetPool() {
  const p = _pool;
  _pool = null;
  if (p && typeof p.end === 'function') {
    try { await p.end(); } catch { /* abaikan */ }
  }
}

function hintFor(e) {
  const url = process.env.DATABASE_URL || '';
  if (/ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|timeout/i.test(e.message || '')) {
    if (isDirectSupabase(url)) {
      return 'Koneksi ke Supabase gagal (timeout). DATABASE_URL kamu memakai koneksi DIRECT — ganti ke URL "Transaction pooler" (host *.pooler.supabase.com, port 6543) di Environment Variables, lalu redeploy.';
    }
    return 'Koneksi ke Supabase gagal (timeout). Pastikan: (1) project Supabase tidak sedang pause/jeda, (2) URL memakai Transaction pooler port 6543, (3) kata sandi di URL sudah di-encode (karakter khusus).';
  }
  if (/ECONNREFUSED/.test(e.message || '')) return 'Supabase menolak koneksi — cek host/port DATABASE_URL.';
  if (/password authentication|28P01/i.test(e.message || '')) return 'Kata sandi database salah — cek DATABASE_URL.';
  if (/ENOTFOUND|EAI_AGAIN/i.test(e.message || '')) return 'Host database tidak ditemukan — cek DATABASE_URL (mengandung spasi/salah ketik?).';
  return '';
}

function friendly(e) {
  const hint = hintFor(e);
  if (!hint) return e;
  const w = new Error(hint);
  w.code = e.code || 'DB_ERROR';
  w.cause = e;
  return w;
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      reject(Object.assign(new Error(`Query database melebihi ${ms} ms. ` + hintFor({ message: 'ETIMEDOUT' })), { code: 'DB_TIMEOUT' }));
    }, ms);
    promise.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); }
    );
  });
}

async function run(text, params, attempt = 0) {
  if (_mode === 'memory') {
    const r = await pool().query(text, params);
    return r;
  }
  try {
    return await withTimeout(pool().query(text, params), QUERY_TIMEOUT_MS);
  } catch (e) {
    const fatal = FATAL_CONNECT.test(String(e.message || ''));
    if (fatal && attempt < 1) {
      // Koneksi lama mati (serverless dibekukan dsb.) → buang pool, buat baru, coba sekali lagi.
      console.error('[KilatPay] Koneksi DB bermasalah (' + String(e.message).slice(0, 120) + ') — membuat pool baru dan mencoba ulang…');
      await resetPool();
      return run(text, params, attempt + 1);
    }
    if (fatal) await resetPool();
    throw friendly(e);
  }
}

async function query(text, params) {
  const r = await run(text, params);
  return r.rows;
}
async function one(text, params) {
  const r = await run(text, params);
  return r.rows[0] || null;
}
async function exec(text, params) {
  await run(text, params);
}

function mode() {
  pool();
  return _mode;
}

module.exports = { pool, query, one, exec, mode };
