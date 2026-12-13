'use strict';

// Middleware proteksi endpoint API.
function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Sesi berakhir. Silakan masuk kembali.' },
    });
  }
  next();
}

// Khusus admin.
function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Sesi berakhir. Silakan masuk kembali.' },
    });
  }
  if (!req.user.isAdmin) {
    return res.status(403).json({
      error: { code: 'FORBIDDEN', message: 'Fitur ini hanya untuk admin.' },
    });
  }
  next();
}

module.exports = { requireAuth, requireAdmin };
