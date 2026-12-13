'use strict';

// Entry point KilatPay.
// - Lokal / VPS: `npm start` → HTTP server di PORT.
// - Vercel: modul ini diekspor sebagai serverless handler (@vercel/node).

const { app, start } = require('./server.cjs');

module.exports = app;

if (!process.env.VERCEL) {
  start();
}
