'use strict';
// REAL — riwayat transaksi: status live, sn, sinkron manual ke provider.
(function () {
  const el = (id) => document.getElementById(id);
  const state = { orders: [], filter: 'all', q: '' };

  const STATUS_CLASS = { processing: 'warn', success: 'ok', failed: 'bad', expired: 'muted' };

  async function load() {
    el('count').textContent = 'Memuat…';
    try {
      const r = await KP.api('/orders');
      state.orders = r.orders || [];
    } catch (e) {
      KP.toast(e.message, 'error');
      state.orders = [];
    }
    render();
  }

  function filtered() {
    const q = state.q.toLowerCase();
    return state.orders.filter((o) => {
      if (state.filter === 'processing' && o.status !== 'processing') return false;
      if (state.filter === 'success' && o.status !== 'success') return false;
      if (state.filter === 'failed' && o.status !== 'failed' && o.status !== 'expired') return false;
      if (q && !(o.productName + ' ' + o.target + ' ' + o.ref + ' ' + (o.sn || '')).toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function row(o) {
    return `
      <button class="od-row" data-ref="${KP.esc(o.ref)}">
        <span class="od-ic"><span class="ic">${icon('bolt')}</span></span>
        <span class="od-info">
          <b>${KP.esc(o.productName)}</b>
          <span>${KP.esc(o.target)}${o.zone ? ' · ' + KP.esc(o.zone) : ''}</span>
          <small>${KP.dayLabel(o.createdAt)} · ${KP.fmtTime(o.createdAt)} · ${KP.esc(o.ref)}</small>
        </span>
        <span class="order-right">
          <b class="num">${KP.rupiah(o.total)}</b>
          <span class="badge badge-${STATUS_CLASS[o.status] || 'muted'}">${KP.statusLabel(o.status)}</span>
          ${o.refunded ? '<span class="badge badge-muted">Saldo kembali</span>' : ''}
        </span>
      </button>`;
  }

  function render() {
    const items = filtered();
    el('list').innerHTML = items.map(row).join('');
    el('count').textContent = items.length
      ? `${items.length} transaksi ditampilkan`
      : (state.orders.length ? 'Tidak ada yang cocok dengan filter.' : 'Belum ada transaksi. Mulai dari halaman Beranda.');
    el('list').querySelectorAll('[data-ref]').forEach((btn) => {
      btn.addEventListener('click', () => detail(btn.dataset.ref));
    });
  }

  async function detail(ref) {
    let o;
    try {
      o = (await KP.api('/orders/' + encodeURIComponent(ref))).order;
    } catch (e) { KP.toast(e.message, 'error'); return; }
    const sheet = KP.sheet.open(`
      <div class="sheet-head">
        <div class="grabber"></div>
        <h3>Detail transaksi</h3>
        <button class="iconbtn" data-sheet-close>${icon('close')}</button>
      </div>
      <div class="receipt-box">
        <div class="receipt-hero">
          <span class="ic">${icon('bolt')}</span>
          <b>${KP.esc(o.productName)}</b>
          <span class="num">${KP.rupiah(o.total)}</span>
          <span class="badge badge-${STATUS_CLASS[o.status] || 'muted'}">${KP.statusLabel(o.status)}</span>
        </div>
        <div class="summary-rows">
          <div class="sr-row"><span>No. referensi</span><b>${KP.esc(o.ref)}</b></div>
          ${o.providerOrderNumber ? `<div class="sr-row"><span>No. provider</span><b>${KP.esc(o.providerOrderNumber)}</b></div>` : ''}
          <div class="sr-row"><span>Tujuan</span><b>${KP.esc(o.target)}${o.zone ? ' / ' + KP.esc(o.zone) : ''}</b></div>
          <div class="sr-row"><span>Harga</span><b class="num">${KP.rupiah(o.amount)}</b></div>
          ${o.fee ? `<div class="sr-row"><span>Biaya</span><b class="num">${KP.rupiah(o.fee)}</b></div>` : ''}
          ${o.sn ? `<div class="sr-row"><span>Serial/Voucher</span><b>${KP.esc(o.sn)}</b> <button class="link" data-copy="${KP.esc(o.sn)}">salin</button></div>` : ''}
          <div class="sr-row"><span>Waktu</span><b>${KP.fmtDateShort(o.createdAt)} ${KP.fmtTime(o.createdAt)}</b></div>
          ${o.note ? `<div class="sr-row"><span>Catatan</span><b>${KP.esc(o.note)}</b></div>` : ''}
          ${o.refunded ? '<div class="sr-row"><span>Refund</span><b>Saldo sudah dikembalikan</b></div>' : ''}
        </div>
      </div>
      ${o.status === 'processing' ? '<button class="btn btn-ghost btn-lg" id="btn-sync">Tarik status terbaru</button>' : ''}
      <p class="hint center">Nomor referensi juga tercatat di log aktivitas akun kamu.</p>
    `, { wide: true });
    KP.hydrateIcons(sheet);
    const copyBtn = sheet.querySelector('[data-copy]');
    if (copyBtn) copyBtn.addEventListener('click', () => KP.copy(copyBtn.dataset.copy));
    const syncBtn = sheet.querySelector('#btn-sync');
    if (syncBtn) syncBtn.addEventListener('click', async () => {
      syncBtn.disabled = true;
      syncBtn.textContent = 'Mengambil status…';
      try {
        const r = await KP.api(`/orders/${encodeURIComponent(ref)}/sync`, { method: 'POST' });
        KP.toast('Status terbaru: ' + KP.statusLabel(r.order.status), r.order.status === 'success' ? 'success' : 'info');
        KP.sheet.close();
        load();
      } catch (e) {
        KP.toast(e.message, 'error');
        syncBtn.disabled = false;
        syncBtn.textContent = 'Tarik status terbaru';
      }
    });
  }

  // Filter segmented + chips status + pencarian
  document.querySelectorAll('#seg [data-seg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#seg [data-seg]').forEach((b) => b.classList.toggle('active', b === btn));
      state.filter = btn.dataset.seg;
      render();
    });
  });
  el('q').addEventListener('input', (e) => { state.q = e.target.value.trim(); render(); });
  el('btn-refresh').addEventListener('click', load);

  window.addEventListener('kp:ready', (ev) => {
    if (ev.detail.page === 'history') load();
  });
})();
