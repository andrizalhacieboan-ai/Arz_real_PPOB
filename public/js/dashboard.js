'use strict';
//  REAL — beranda: katalog produk live dari provider Atlantic-pedia.
(function () {
  const state = { categories: [], q: '', category: '', page: 1, total: 0, perPage: 30, loading: false };

  const el = (id) => document.getElementById(id);

  // ---------- Ringkasan (saldo, poin, pengumuman) ----------
  async function loadSummary() {
    try {
      const s = await KP.api('/summary');
      el('saldo').textContent = KP.rupiah(s.balance);
      el('poin').textContent = s.points;
      if (KP.user) {
        el('hero-name').textContent = KP.user.name.split(' ')[0];
        el('hero-greet').textContent = KP.greeting();
        el('hero-date').textContent = KP.fmtDate(Date.now());
        el('btn-avatar').textContent = KP.initials(KP.user.name);
      }
      renderNews(s.announcements || []);
    } catch (e) {
      KP.toast(e.message, 'error');
    }
  }

  function renderNews(items) {
    const box = el('news');
    if (!items.length) {
      box.innerHTML = '<div class="news-empty"><span class="ic" data-ic="megaphone"></span><div><b>Belum ada pengumuman</b><span>Info promo &amp; gangguan layanan akan tampil di sini.</span></div></div>';
      KP.hydrateIcons(box);
      return;
    }
    box.innerHTML = items.map((a) => `
      <div class="news-item">
        <span class="tag tag-${KP.esc((a.tag || 'INFO').toLowerCase())}">${KP.esc(a.tag || 'INFO')}</span>
        <div>
          <b>${KP.esc(a.title)}</b>
          <span>${KP.esc(a.body || '')}</span>
          <small>${KP.esc(a.date || '')}</small>
        </div>
      </div>`).join('');
  }

  // ---------- Katalog ----------
  async function loadCatalog() {
    try {
      const c = await KP.api('/catalog');
      state.categories = c.categories || [];
      renderChips();
    } catch (e) {
      KP.toast(e.message, 'error');
    }
  }

  function catIcon(code) {
    const k = String(code).toLowerCase();
    if (/pulsa/.test(k)) return 'signal';
    if (/data|internet|kuota/.test(k)) return 'globe';
    if (/pln|listrik|token/.test(k)) return 'plug';
    if (/game/.test(k)) return 'gamepad';
    if (/tv|streaming/.test(k)) return 'tv';
    if (/emoney|e-?money|wallet|dana|ovo|gopay/.test(k)) return 'wallet';
    if (/voucher/.test(k)) return 'ticket';
    if (/telpon|sms|telepon/.test(k)) return 'phone';
    return 'ticket';
  }

  function renderChips() {
    const chips = el('cat-chips');
    const all = [{ code: '', name: 'Semua' }].concat(state.categories);
    chips.innerHTML = all.map((c) => `
      <button class="chip${state.category === c.code ? ' active' : ''}" data-cat="${KP.esc(c.code)}">
        ${c.code ? `<span class="ic" style="width:13px;height:13px">${icon(catIcon(c.code))}</span>` : ''}${KP.esc(c.name)}
      </button>`).join('');
    chips.querySelectorAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.category = btn.dataset.cat;
        state.page = 1;
        renderChips();
        loadProducts();
      });
    });
  }

  function prodRow(p) {
    const outOfStock = !p.unlimitedStock && p.stock === 0;
    return `
      <button class="prod-row" data-code="${KP.esc(p.code)}" ${outOfStock ? 'disabled' : ''}>
        <span class="prod-ic"><span class="ic">${icon(catIcon(p.category))}</span></span>
        <span class="prod-info">
          <b>${KP.esc(p.name)}</b>
          <span>${KP.esc(p.brand || p.category || '')} · ${KP.esc(p.targetLabel)}</span>
        </span>
        <span class="prod-right">
          <b class="num">${KP.rupiah(p.price)}</b>
          ${outOfStock ? '<span class="stock-badge out">Stok habis</span>' : '<span class="stock-badge ok">Tersedia</span>'}
        </span>
      </button>`;
  }

  async function loadProducts(append) {
    if (state.loading) return;
    state.loading = true;
    const box = el('products');
    try {
      const params = new URLSearchParams();
      if (state.q) params.set('q', state.q);
      if (state.category) params.set('category', state.category);
      params.set('page', String(state.page));
      const r = await KP.api('/products?' + params.toString());
      state.total = r.total;
      state.perPage = r.perPage || 30;
      el('empty').hidden = append ? true : r.items.length > 0;
      el('btn-more').hidden = state.page * state.perPage >= state.total;
      el('list-title').textContent = state.total ? `Produk (${state.total})` : 'Produk';
      const html = r.items.map(prodRow).join('');
      if (append) box.insertAdjacentHTML('beforeend', html);
      else box.innerHTML = html || '';
      box.querySelectorAll('[data-code]').forEach((btn) => {
        btn.addEventListener('click', () => openBuySheet(btn.dataset.code));
      });
    } catch (e) {
      if (!append) box.innerHTML = '';
      KP.toast(e.message, 'error');
    }
    state.loading = false;
  }

  // ---------- Sheet beli ----------
  async function openBuySheet(code) {
    let prod;
    try {
      const r = await KP.api('/products?q=' + encodeURIComponent(code));
      prod = (r.items || []).find((p) => p.code === code);
    } catch (e) { /* fallback: tetap coba tanpa detail */ }
    if (!prod) { KP.toast('Produk tidak ditemukan.', 'error'); return; }

    const sheet = KP.sheet.open(`
      <div class="sheet-head">
        <div class="grabber"></div>
        <h3>${KP.esc(prod.name)}</h3>
        <button class="iconbtn" data-sheet-close>${icon('close')}</button>
      </div>
      <p class="sheet-sub">${KP.esc(prod.brand || '')} · ${KP.esc(prod.category || '')} · harga realtime dari provider</p>
      <div class="field">
        <label for="buy-target">${KP.esc(prod.targetLabel || 'Nomor tujuan')}</label>
        <div class="control"><span class="ic" data-ic="phone"></span>
          <input id="buy-target" type="text" inputmode="numeric" placeholder="${KP.esc(prod.targetLabel || '08xxxxxxxxxx')}" autocomplete="off">
        </div>
      </div>
      ${prod.requiresZone ? `
      <div class="field">
        <label for="buy-zone">Zona / Server</label>
        <div class="control"><span class="ic" data-ic="globe"></span>
          <input id="buy-zone" type="text" placeholder="ID zona / server akun game" autocomplete="off">
        </div>
        <p class="hint">Produk game: isi ID akun pada kolom tujuan, dan ID server/zona di kolom ini.</p>
      </div>` : ''}
      <div class="summary-rows">
        <div class="sr-row"><span>Harga</span><b class="num">${KP.rupiah(prod.price)}</b></div>
        <div class="sr-row"><span>Saldo kamu</span><b class="num">${KP.rupiah(KP.user.balance)}</b></div>
        <div class="sr-row total"><span>Dipotong dari saldo</span><b class="num">${KP.rupiah(prod.price)}</b></div>
      </div>
      <button class="btn btn-primary btn-lg" id="btn-buy">Beli Sekarang</button>
      <p class="hint center">Status transaksi dipantau otomatis — cek halaman Riwayat.</p>
    `, { wide: true });
    KP.hydrateIcons(sheet);

    sheet.querySelector('#btn-buy').addEventListener('click', async () => {
      const target = sheet.querySelector('#buy-target').value.trim();
      const zone = sheet.querySelector('#buy-zone') ? sheet.querySelector('#buy-zone').value.trim() : '';
      if (!target) { KP.toast(`${prod.targetLabel || 'Nomor tujuan'} wajib diisi.`, 'error'); return; }
      if (prod.requiresZone && !zone) { KP.toast('Zona/server wajib diisi untuk produk ini.', 'error'); return; }
      const btn = sheet.querySelector('#btn-buy');
      btn.disabled = true;
      btn.textContent = 'Memproses…';
      try {
        const r = await KP.api('/orders', { method: 'POST', body: { code: prod.code, target, zone } });
        KP.user.balance = r.balance;
        el('saldo').textContent = KP.rupiah(r.balance);
        KP.sheet.close();
        if (r.order.status === 'success') {
          KP.toast(`Transaksi ${prod.name} sukses!`, 'success');
        } else if (r.order.status === 'processing') {
          KP.modal(`
            <span class="modal-ic ok"><span class="ic">${icon('clock')}</span></span>
            <h3 class="modal-title">Transaksi diproses</h3>
            <p class="modal-msg">Pesanan <b>${KP.esc(r.order.ref)}</b> sedang diproses provider. Status terbaru bisa lihat lewat halaman Riwayat.</p>
            <div class="modal-actions">
              <button class="btn btn-ghost" data-x-close>Tutup</button>
              <a class="btn btn-primary" href="/history">Lihat Riwayat</a>
            </div>`);
        }
      } catch (e) {
        KP.toast(e.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Beli Sekarang';
      }
    });
  }

  // ---------- Search & listeners ----------
  let debounce;
  el('q').addEventListener('input', (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      state.q = e.target.value.trim();
      state.page = 1;
      loadProducts();
    }, 350);
  });
  el('btn-more').addEventListener('click', () => { state.page += 1; loadProducts(true); });
  el('btn-reload').addEventListener('click', () => { state.page = 1; loadProducts(); });
  el('btn-notif').addEventListener('click', async () => {
    try {
      const r = await KP.api('/announcements');
      KP.sheet.open(`
        <div class="sheet-head">
          <div class="grabber"></div>
          <h3>Pengumuman</h3>
          <button class="iconbtn" data-sheet-close>${icon('close')}</button>
        </div>
        ${r.announcements.length ? r.announcements.map((a) => `
          <div class="news-item"><span class="tag tag-${KP.esc((a.tag || 'INFO').toLowerCase())}">${KP.esc(a.tag || 'INFO')}</span>
          <div><b>${KP.esc(a.title)}</b><span>${KP.esc(a.body || '')}</span><small>${KP.esc(a.date || '')}</small></div></div>`).join('')
        : '<p class="sheet-sub">Belum ada pengumuman.</p>'}
      `, { wide: true });
    } catch (e) { KP.toast(e.message, 'error'); }
  });
  el('btn-avatar').addEventListener('click', () => { window.location.href = '/profile'; });

  window.addEventListener('kp:ready', (ev) => {
    if (ev.detail.page !== 'dashboard') return;
    loadSummary();
    loadCatalog();
    loadProducts();
  });
})();
