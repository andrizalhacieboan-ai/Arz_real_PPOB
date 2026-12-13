'use strict';
const express = require('express');
const store = require('../lib/store.cjs');
const { requireAuth } = require('../lib/middleware.cjs');

const router = express.Router();

// Katalog nyata: produk hasil sinkron dari Atlantic-pedia.
router.get('/catalog', requireAuth, async (req, res) => {
  const [categories, newest] = await Promise.all([
    store.productCategories(),
    store.listProducts({ activeOnly: true, perPage: 8 }),
  ]);
  res.json({ categories, newest: newest.items });
});

router.get('/products', requireAuth, async (req, res) => {
  const { q = '', category = '', page = 1 } = req.query;
  const r = await store.listProducts({
    activeOnly: true,
    q: String(q || '').slice(0, 100),
    category: String(category || ''),
    page: Number(page) || 1,
    perPage: 30,
  });
  res.json(r);
});

module.exports = { router };
