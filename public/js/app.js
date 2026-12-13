'use strict';
//  — shell aplikasi: helper API, format, toast, sheet, dock bawah, guard sesi.
(function () {
  const KP = (window.KP = window.KP || {});
  KP.user = null;

  // ---------- API ----------
  KP.api = async function (path, opts = {}) {
    const init = {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
    };
    if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
    let res;
    try {
      res = await fetch('/api' + path, init);
    } catch (e) {
      throw { status: 0, message: 'Tidak dapat terhubung ke server. Periksa koneksi internet kamu.' };
    }
    let data = {};
    try { data = await res.json(); } catch (e) { /* respons bukan JSON */ }
    if (!res.ok) {
      const err = { status: res.status, message: (data.error && data.error.message) || 'Terjadi kesalahan.', data };
      if (res.status === 401 && KP.user && !opts.soft) window.location.href = '/login';
      throw err;
    }
    return data;
  };

  // ---------- Format ----------
  KP.rupiah = (n) => 'Rp' + new Intl.NumberFormat('id-ID').format(Math.round(Number(n) || 0));
  KP.initials = (name) => (name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  KP.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  KP.greeting = () => {
    const h = new Date().getHours();
    if (h < 11) return 'Selamat pagi';
    if (h < 15) return 'Selamat siang';
    if (h < 19) return 'Selamat sore';
    return 'Selamat malam';
  };
  KP.fmtDate = (ts) => new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ts));
  KP.fmtDateShort = (ts) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ts));
  KP.fmtTime = (ts) => new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
  KP.dayLabel = (ts) => {
    const d = new Date(ts), t = new Date(), y = new Date(Date.now() - 864e5);
    const same = (a, b) => a.toDateString() === b.toDateString();
    if (same(d, t)) return 'Hari ini';
    if (same(d, y)) return 'Kemarin';
    return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  };
  KP.timeAgo = (ts) => {
    const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
    if (s < 60) return 'baru saja';
    const m = Math.floor(s / 60);
    if (m < 60) return `${m} menit lalu`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} jam lalu`;
    const d = Math.floor(h / 24);
    if (d < 30) return `${d} hari lalu`;
    return KP.fmtDateShort(ts);
  };
  KP.statusLabel = (s) => ({
    processing: 'Diproses', success: 'Berhasil', failed: 'Gagal', expired: 'Kedaluwarsa',
    pending: 'Menunggu', refunded: 'Dikembalikan',
  }[s] || s);
  KP.moneyInput = (input) => {
    input.addEventListener('input', () => {
      const digits = input.value.replace(/\D/g, '').slice(0, 10);
      input.value = digits ? new Intl.NumberFormat('id-ID').format(Number(digits)) : '';
      input.dataset.raw = digits;
    });
  };

  // ---------- Toast ----------
  KP.toast = function (msg, type = 'info') {
    let root = document.getElementById('toast-root');
    if (!root) { root = document.createElement('div'); root.id = 'toast-root'; document.body.appendChild(root); }
    const el = document.createElement('div');
    const iconName = type === 'success' ? 'success' : type === 'error' ? 'warning' : 'info';
    el.className = `toast toast--${type}`;
    el.innerHTML = `${icon(iconName)}<span>${KP.esc(msg)}</span>`;
    root.appendChild(el);
    const kill = () => { el.classList.add('toast--out'); setTimeout(() => el.remove(), 260); };
    el.addEventListener('click', kill);
    setTimeout(kill, 3400);
  };

  // ---------- Sheet (panel bawah) ----------
  KP.sheet = {
    current: null,
    open(html, opts = {}) {
      this.close(true);
      const mask = document.createElement('div');
      mask.className = 'sheet-mask';
      const sheet = document.createElement('div');
      sheet.className = 'sheet' + (opts.wide ? ' sheet--wide' : '');
      sheet.innerHTML = html;
      mask.appendChild(sheet);
      document.body.classList.add('no-scroll');
      mask.addEventListener('click', (e) => { if (e.target === mask) this.close(); });
      document.body.appendChild(mask);
      requestAnimationFrame(() => mask.classList.add('show'));
      this.current = { mask, sheet, onClose: opts.onClose };
      const closeBtn = sheet.querySelector('[data-sheet-close]');
      if (closeBtn) closeBtn.addEventListener('click', () => this.close());
      return sheet;
    },
    close(instant) {
      const c = this.current;
      if (!c) return;
      this.current = null;
      document.body.classList.remove('no-scroll');
      if (instant) { c.mask.remove(); if (c.onClose) c.onClose(); return; }
      c.mask.classList.remove('show');
      setTimeout(() => { c.mask.remove(); if (c.onClose) c.onClose(); }, 240);
    },
  };

  // ---------- Modal tengah ----------
  KP.modal = function (html, opts = {}) {
    const mask = document.createElement('div');
    mask.className = 'modal-mask';
    const box = document.createElement('div');
    box.className = 'modal' + (opts.danger ? ' modal--danger' : '');
    box.innerHTML = html;
    mask.appendChild(box);
    document.body.classList.add('no-scroll');
    document.body.appendChild(mask);
    requestAnimationFrame(() => mask.classList.add('show'));
    const closeX = box.querySelector('[data-x-close]');
    if (closeX) closeX.addEventListener('click', () => h.close());
    const h = {
      el: box,
      close() {
        mask.classList.remove('show');
        document.body.classList.remove('no-scroll');
        setTimeout(() => mask.remove(), 200);
      },
    };
    return h;
  };
  KP.confirm = function ({ title, message, confirmText = 'Ya, lanjut', cancelText = 'Batal', danger = false }) {
    return new Promise((resolve) => {
      const m = KP.modal(
        `<h3 class="modal-title">${KP.esc(title)}</h3>
         <p class="modal-msg">${message}</p>
         <div class="modal-actions">
           <button class="btn btn-ghost" data-x-cancel>${KP.esc(cancelText)}</button>
           <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-x-ok>${KP.esc(confirmText)}</button>
         </div>`,
        { danger }
      );
      m.el.querySelector('[data-x-cancel]').addEventListener('click', () => { m.close(); resolve(false); });
      m.el.querySelector('[data-x-ok]').addEventListener('click', () => { m.close(); resolve(true); });
    });
  };

  // ---------- Salin ke papan klip ----------
  KP.copy = async function (text) {
    try {
      await navigator.clipboard.writeText(text);
      KP.toast('Berhasil disalin: ' + text, 'success');
    } catch {
      KP.toast('Gagal menyalin. Salin manual: ' + text, 'error');
    }
  };

  // ---------- Dock bawah gaya aplikasi bank ----------
  function dockItems(page) {
    const base = [
      { key: 'dashboard', href: '/dashboard', icon: 'home', label: 'Beranda' },
      { key: 'history', href: '/history', icon: 'history', label: 'Riwayat' },
      { key: 'fab' },
      { key: 'deposit', href: '/deposit', icon: 'plus', label: 'Isi Saldo' },
      { key: 'profile', href: '/profile', icon: 'user', label: 'Akun' },
    ];
    if (KP.user && KP.user.isAdmin) {
      base.splice(2, 0, { key: 'admin', href: '/admin', icon: 'shield', label: 'Admin' });
    }
    return base;
  }
  function renderDock(page) {
    const dock = document.getElementById('dock');
    if (!dock) return;
    dock.innerHTML = dockItems(page).map((it) => {
      if (it.key === 'fab') {
        return `<button class="dock-fab" data-dock-fab aria-label="Bayar cepat">${icon('bolt')}<span>Bayar</span></button>`;
      }
      const active = it.key === page;
      return `<a class="dock-item${active ? ' active' : ''}" href="${it.href}">${icon(it.icon)}<span>${it.label}</span></a>`;
    }).join('');
    const fab = dock.querySelector('[data-dock-fab]');
    if (fab) fab.addEventListener('click', () => { window.location.href = '/dashboard#produk'; });
  }

  // ---------- Boot ----------
  const AUTH_PAGES = ['dashboard', 'history', 'deposit', 'profile', 'admin'];
  document.addEventListener('DOMContentLoaded', async () => {
    try {
      const r = await fetch('/api/me', { credentials: 'same-origin' });
      if (r.ok) KP.user = (await r.json()).user;
    } catch (e) { /* offline: biarkan null */ }
    const page = document.body.dataset.page || '';
    if (AUTH_PAGES.includes(page) && !KP.user) { window.location.href = '/login'; return; }
    if (page === 'admin' && KP.user && !KP.user.isAdmin) { window.location.href = '/dashboard'; return; }
    if (page === 'login' && KP.user) { window.location.href = '/dashboard'; return; }
    renderDock(page);
    document.querySelectorAll('[data-go]').forEach((el) => {
      el.addEventListener('click', () => { window.location.href = el.dataset.go; });
    });
    window.dispatchEvent(new CustomEvent('kp:ready', { detail: { page } }));
  });
})();
