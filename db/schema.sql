-- ============================================================
--  REAL — Skema database (Supabase / Postgres)
-- Cara pakai: buka Supabase → SQL Editor → jalankan seluruh berkas ini.
-- Semua nominal uang disimpan sebagai INTEGER rupiah (tanpa koma).
-- ============================================================

-- ---------- Pengguna ----------
CREATE TABLE IF NOT EXISTS users (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  email          TEXT NOT NULL UNIQUE,
  phone          TEXT NOT NULL DEFAULT '',
  address        TEXT NOT NULL DEFAULT '',
  birthdate      TEXT NOT NULL DEFAULT '',
  gender         TEXT NOT NULL DEFAULT '',
  balance        BIGINT NOT NULL DEFAULT 0,
  points         INTEGER NOT NULL DEFAULT 0,
  verified       BOOLEAN NOT NULL DEFAULT FALSE,
  twofa          BOOLEAN NOT NULL DEFAULT FALSE,
  is_admin       BOOLEAN NOT NULL DEFAULT FALSE,
  password_hash  TEXT NOT NULL,
  password_salt  TEXT NOT NULL,
  failed_logins  INTEGER NOT NULL DEFAULT 0,
  locked_until   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Perangkat (riwayat login) ----------
CREATE TABLE IF NOT EXISTS devices (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ua_hash    TEXT NOT NULL,
  name       TEXT NOT NULL,
  browser    TEXT NOT NULL DEFAULT '',
  os         TEXT NOT NULL DEFAULT '',
  kind       TEXT NOT NULL DEFAULT '',
  ip         TEXT NOT NULL DEFAULT '-',
  first_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, ua_hash)
);

-- ---------- Log aktivitas ----------
CREATE TABLE IF NOT EXISTS activities (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  message    TEXT NOT NULL,
  meta       TEXT NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Deposit / isi saldo (verifikasi manual admin) ----------
CREATE TABLE IF NOT EXISTS deposits (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ref          TEXT NOT NULL UNIQUE,
  amount       BIGINT NOT NULL,
  unique_code  INTEGER NOT NULL,
  total        BIGINT NOT NULL,
  method       TEXT NOT NULL,
  method_name  TEXT NOT NULL,
  method_kind  TEXT NOT NULL DEFAULT '',
  va_number    TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'pending', -- pending | success | failed | expired
  note         TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

-- ---------- Pesanan (diproses via Atlantic-pedia) ----------
CREATE TABLE IF NOT EXISTS orders (
  id                    TEXT PRIMARY KEY,
  user_id               TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ref                   TEXT NOT NULL UNIQUE,
  provider_order_number TEXT NOT NULL DEFAULT '',
  product_id            BIGINT,
  product_code          TEXT NOT NULL,
  product_name          TEXT NOT NULL,
  category              TEXT NOT NULL DEFAULT '',
  brand                 TEXT NOT NULL DEFAULT '',
  target                TEXT NOT NULL,
  zone                  TEXT NOT NULL DEFAULT '',
  amount                BIGINT NOT NULL,
  fee                   BIGINT NOT NULL DEFAULT 0,
  total                 BIGINT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'processing', -- processing | success | failed | expired
  sn                    TEXT NOT NULL DEFAULT '',
  note                  TEXT NOT NULL DEFAULT '',
  refunded              BOOLEAN NOT NULL DEFAULT FALSE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Katalog produk (hasil sinkron dari provider) ----------
CREATE TABLE IF NOT EXISTS products (
  id              BIGINT PRIMARY KEY,          -- ID produk dari Atlantic-pedia
  code            TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  brand           TEXT NOT NULL DEFAULT '',
  category        TEXT NOT NULL DEFAULT '',
  payment_type    TEXT NOT NULL DEFAULT 'prabayar',
  selling_price   BIGINT NOT NULL DEFAULT 0,   -- harga jual provider
  reseller_price  BIGINT NOT NULL DEFAULT 0,   -- harga modal (dipotong dari saldo provider)
  discount        BIGINT NOT NULL DEFAULT 0,
  stock           BIGINT,
  unlimited_stock BOOLEAN NOT NULL DEFAULT TRUE,
  requires_zone   BOOLEAN NOT NULL DEFAULT FALSE,
  target_label    TEXT NOT NULL DEFAULT 'Nomor HP',
  override_price  BIGINT,                      -- harga jual sendiri (atur admin, kosong = ikut provider)
  active          BOOLEAN NOT NULL DEFAULT TRUE,
  synced_at       TIMESTAMPTZ
);

-- ---------- Pengumuman ----------
CREATE TABLE IF NOT EXISTS announcements (
  id         TEXT PRIMARY KEY,
  tag        TEXT NOT NULL DEFAULT 'INFO',
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  date       TEXT NOT NULL DEFAULT '',
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Pengaturan aplikasi (key-value) ----------
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Webhook provider (deduplikasi & audit) ----------
CREATE TABLE IF NOT EXISTS webhook_events (
  delivery    TEXT PRIMARY KEY,
  event       TEXT NOT NULL DEFAULT '',
  valid       BOOLEAN NOT NULL DEFAULT FALSE,
  order_ref   TEXT NOT NULL DEFAULT '',
  payload     TEXT NOT NULL DEFAULT '',
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Indeks ----------
CREATE INDEX IF NOT EXISTS idx_orders_user     ON orders(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status   ON orders(status);
CREATE INDEX IF NOT EXISTS idx_deposits_user   ON deposits(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits(status);
CREATE INDEX IF NOT EXISTS idx_activities_user ON activities(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_devices_user    ON devices(user_id);
CREATE INDEX IF NOT EXISTS idx_products_active ON products(active, category);

-- ---------- Admin awal ----------
-- Email : andrizalhacieboan@gmail.com
-- Sandi : andrihsb  (segera ganti lewat menu Akun setelah masuk)
INSERT INTO users (id, name, email, password_hash, password_salt, is_admin, verified)
VALUES (
  'usr_admin001',
  'Admin Arzppob',
  'andrizalhacieboan@gmail.com',
  '840a0879c676d06f4ba8c53aef25098ae3e65828b97129fcd47f3029c06515d06a9c319cc4112394c2cd00f2924000d3dc4fdf8a69b30090c6b9d03f9674029d',
  'kp_admin_salt_2026_real',
  TRUE,
  TRUE
);

-- ---------- Pengaturan awal ----------
INSERT INTO settings (key, value) VALUES
  ('atlantic_api_key', ''),
  ('atlantic_pin', ''),
  ('atlantic_webhook_secret', ''),
  ('deposit_min', '10000'),
  ('deposit_max', '10000000'),
  ('deposit_presets', '[10000,20000,50000,100000,200000,500000,1000000]'),
  ('deposit_methods', '[{"code":"bca","name":"BCA Virtual Account","kind":"va","account":"","holder":"","hint":"Transfer otomatis terverifikasi"},{"code":"bni","name":"BNI Virtual Account","kind":"va","account":"","holder":"","hint":"Transfer otomatis terverifikasi"},{"code":"bri","name":"BRI Virtual Account","kind":"va","account":"","holder":"","hint":"Transfer otomatis terverifikasi"},{"code":"mandiri","name":"Mandiri Virtual Account","kind":"va","account":"","holder":"","hint":"Transfer otomatis terverifikasi"},{"code":"qris","name":"QRIS","kind":"qris","account":"","holder":"","hint":"Semua e-wallet & mobile banking"}]'),
  ('announcements_enabled', 'true')
ON CONFLICT (key) DO NOTHING;
