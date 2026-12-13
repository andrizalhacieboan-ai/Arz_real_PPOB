'use strict';
const crypto = require('crypto');

const SYMBOLS = "!@#$%^&*()_+-=[]{};:'\",.<>/?\\|~`";

function base64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64url(str) {
  str = String(str).replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return Buffer.from(str, 'base64');
}

// Hash kata sandi: scrypt + salt acak per pengguna.
function hashPassword(password, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}
function verifyPassword(password, salt, hash) {
  try {
    const candidate = crypto.scryptSync(String(password), salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(hash));
  } catch {
    return false;
  }
}

// Sesi: token stateless body.sig (HMAC-SHA256) disimpan di cookie httpOnly.
function signSession(payload, secret) {
  const body = base64url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}
function verifySession(token, secret) {
  if (!token || typeof token !== 'string') return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expect = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(fromBase64url(body).toString('utf8'));
    if (!data || !data.uid || !data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

// Aturan kata sandi: minimal 8 karakter, ada huruf, ada angka, ada simbol unik.
function passwordChecks(pw) {
  const s = String(pw || '');
  const symbols = [...s].filter((c) => SYMBOLS.includes(c));
  return {
    length: s.length >= 8,
    letter: /[A-Za-z]/.test(s),
    digit: /\d/.test(s),
    symbol: symbols.length >= 1,
    symbolsUsed: [...new Set(symbols)].length,
  };
}
function validPassword(pw) {
  const c = passwordChecks(pw);
  return c.length && c.letter && c.digit && c.symbol;
}
function validEmail(e) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim());
}

// Parser user-agent sederhana (tanpa dependensi) untuk daftar perangkat.
function parseUA(ua) {
  ua = String(ua || '');
  let browser = 'Browser';
  if (/Edg\//.test(ua)) browser = 'Edge';
  else if (/OPR\//.test(ua)) browser = 'Opera';
  else if (/Chrome\//.test(ua)) browser = 'Chrome';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Safari\//.test(ua)) browser = 'Safari';
  let os = 'OS tidak dikenal';
  if (/Android/.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS';
  else if (/Windows/.test(ua)) os = 'Windows';
  else if (/Mac OS X/.test(ua)) os = 'macOS';
  else if (/Linux/.test(ua)) os = 'Linux';
  const kind = /Mobile|Android|iPhone/.test(ua) ? 'mobile' : 'desktop';
  return { browser, os, kind };
}
function uaHash(ua) {
  return crypto.createHash('sha1').update(String(ua || '')).digest('hex').slice(0, 12);
}

module.exports = {
  hashPassword,
  verifyPassword,
  signSession,
  verifySession,
  passwordChecks,
  validPassword,
  validEmail,
  parseUA,
  uaHash,
  base64url,
};
