'use strict';
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

// ============================================================
// Lapisan koneksi database.
// - Produksi : Supabase Postgres lewat DATABASE_URL (transaction pooler).
// - Lokal/tes: tanpa DATABASE_URL → emulator pg-mem dengan schema yang
//   sama persis (db/schema.sql), sehingga SQL yang diuji = SQL produksi.
// ============================================================

let _pool = null;
let _mode = '';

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

function pool() {
  if (_pool) return _pool;
  const url = process.env.DATABASE_URL;
  if (url) {
    _mode = 'supabase';
    const needSsl = /supabase|pooler\.supabase/.test(url) || String(process.env.PGSSL || '') === '1';
    _pool = new Pool({
      connectionString: url,
      max: Number(process.env.PG_POOL_MAX || 5),
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 20000,
      ssl: needSsl ? { rejectUnauthorized: false } : undefined,
    });
  } else {
    _mode = 'memory';
    console.warn('[Arzpoob] DATABASE_URL tidak diatur — memakai database memori (pg-mem). Data hilang saat proses berhenti. Untuk produksi isi DATABASE_URL Supabase.');
    _pool = memPool();
  }
  return _pool;
}

function mode() {
  pool();
  return _mode;
}

async function query(text, params) {
  const r = await pool().query(text, params);
  return r.rows;
}
async function one(text, params) {
  const r = await pool().query(text, params);
  return r.rows[0] || null;
}
async function exec(text, params) {
  await pool().query(text, params);
}

module.exports = { pool, query, one, exec, mode };
