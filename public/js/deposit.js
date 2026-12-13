'use strict';
//  REAL — isi saldo: permintaan deposit manual, diverifikasi admin.
(function () {
  const el = (id) => document.getElementById(id);
  const state = { cfg: null, amount: 0, method: null, deposits: [] };

  async function loadConfig() {
    try {
      state.cfg = await KP.api('/deposit-config');
      renderPresets();
      renderMethods();
      updateSummary();
    } catch (e) { KP.toast(e.message, 'error'); }
    try {
      const r = await KP.api('/me');
      el('saldo-pill').textContent = KP.rupiah(r.user.balance);
    } catch (e) { /* abaikan */ }
  }

  async function loadDeposits() {
    try {
      const r = await KP.api('/deposits');
      state.deposits = r.deposits || [];
      renderDeposits();
    } catch (e) { /* abaikan */ }
  }

  function renderPresets() {
    el('presets').innerHTML = (state.cfg.presets || []).map((n) => `
      <button class="amount-chip num" data-amt="${n}">${KP.rupiah(n)}</button>`).join('');
    el('presets').querySelectorAll('[data-amt]').forEach((b) => {
      b.addEventListener('click', () => {
        const inp = el('custom-amount');
        inp.value = new Intl.NumberFormat('id-ID').format(Number(b.dataset.amt));
        inp.dataset.raw = b.dataset.amt;
        pickAmount(Number(b.dataset.amt));
        el('presets').querySelectorAll('.amount-chip').forEach((c) => c.classList.toggle('active', c === b));
      });
    });
  }

  function renderMethods() {
    const ms = state.cfg.methods || [];
    if (!ms.length) {
      el('methods').innerHTML = '<p class="hint">Metode deposit belum diatur oleh admin.</p>';
      return;
    }
    el('methods').innerHTML = ms.map((m) => {
      const ready = !!m.account;
      return `
        <button class="method${state.method === m.code ? ' active' : ''}" data-m="${KP.esc(m.code)}" ${ready ? '' : 'disabled'}>
          <span class="method-ic"><span class="ic">${icon(m.kind === 'va' ? 'bank' : 'qr')}</span></span>
          <span class="method-info">
            <b>${KP.esc(m.name)}</b>
            <span>${ready ? KP.esc(m.hint || (m.holder ? 'a.n. ' + m.holder : '')) : 'Belum diaktifkan admin'}</span>
          </span>
          <span class="ic" style="width:16px;height:16px;color:var(--ink-3)">${icon(ready ? 'chevronRight' : 'info')}</span>
        </button>`;
    }).join('');
    el('methods').querySelectorAll('[data-m]:not([disabled])').forEach((b) => {
      b.addEventListener('click', () => {
        state.method = b.dataset.m;
        el('methods').querySelectorAll('.method').forEach((x) => x.classList.toggle('active', x === b));
        updateSummary();
      });
    });
  }

  function pickAmount(v) {
    state.amount = v;
    updateSummary();
  }

  function selectedMethod() {
    return (state.cfg.methods || []).find((m) => m.code === state.method);
  }

  function updateSummary() {
    el('sum-amount').textContent = state.amount ? KP.rupiah(state.amount) : '—';
    el('sum-total').textContent = state.amount ? KP.rupiah(state.amount) + ' + kode unik' : '—';
    const m = selectedMethod();
    el('btn-create').disabled = !(state.amount >= state.cfg.min && state.amount <= state.cfg.max && m && m.account);
  }

  async function create() {
    const btn = el('btn-create');
    btn.disabled = true;
    btn.textContent = 'Membuat…';
    try {
      const r = await KP.api('/deposits', { method: 'POST', body: { amount: state.amount, method: state.method } });
      KP.sheet.close();
      showInstructions(r.deposit);
      loadDeposits();
    } catch (e) {
      KP.toast(e.message, 'error');
    }
    btn.disabled = false;
    btn.textContent = 'Buat Permintaan Deposit';
  }

  function showInstructions(d) {
    KP.sheet.open(`
      <div class="sheet-head">
        <div class="grabber"></div>
        <h3>Instruksi pembayaran</h3>
        <button class="iconbtn" data-sheet-close>${icon('close')}</button>
      </div>
      <div class="va-box">
        <span>${KP.esc(d.methodName)}</span>
        <b class="num" id="va-num">${KP.esc(d.vaNumber)}</b>
        <button class="link" data-copy="${KP.esc(d.vaNumber)}">salin nomor</button>
      </div>
      <div class="summary-rows">
        <div class="sr-row"><span>Nominal deposit</span><b class="num">${KP.rupiah(d.amount)}</b></div>
        <div class="sr-row"><span>Kode unik</span><b class="num">${d.uniqueCode}</b></div>
        <div class="sr-row total"><span>Total transfer</span><b class="num">${KP.rupiah(d.total)}</b></div>
        <div class="sr-row"><span>No. referensi</span><b>${KP.esc(d.ref)}</b></div>
      </div>
      <div class="paysteps">
        <li>Transfer <b>tepat sampai 3 digit terakhir</b> (total termasuk kode unik) ke nomor di atas.</li>
        <li>Masukkan nomor referensi <b>${KP.esc(d.ref)}</b> pada berita transfer bila memungkinkan.</li>
        <li>Saldo masuk otomatis setelah <b>admin memverifikasi</b> pembayaranmu.</li>
      </div>
    `, { wide: true });
  }

  function renderDeposits() {
    const box = el('dep-list');
    if (!state.deposits.length) {
      box.innerHTML = '<p class="empty">Belum ada permintaan deposit.</p>';
      return;
    }
    box.innerHTML = state.deposits.map((d) => `
      <button class="od-row" data-dep="${KP.esc(d.id)}">
        <span class="od-ic"><span class="ic">${icon(d.status === 'success' ? 'success' : d.status === 'pending' ? 'clock' : 'warning')}</span></span>
        <span class="od-info">
          <b>${KP.rupiah(d.amount)} · ${KP.esc(d.methodName)}</b>
          <span>${KP.esc(d.ref)} · total ${KP.rupiah(d.total)}</span>
          <small>${KP.dayLabel(d.createdAt)} ${KP.fmtTime(d.createdAt)}</small>
        </span>
        <span class="order-right">
          <b class="num">${KP.rupiah(d.amount)}</b>
          <span class="badge badge-${d.status === 'success' ? 'ok' : d.status === 'pending' ? 'warn' : 'bad'}">${KP.statusLabel(d.status)}</span>
        </span>
      </button>`).join('');
    box.querySelectorAll('[data-dep]').forEach((b) => {
      b.addEventListener('click', () => {
        const d = state.deposits.find((x) => x.id === b.dataset.dep);
        if (d) showInstructions(d);
      });
    });
  }

  KP.moneyInput(el('custom-amount'));
  el('custom-amount').addEventListener('input', (e) => {
    pickAmount(Number(e.target.dataset.raw || 0));
    el('presets').querySelectorAll('.amount-chip').forEach((c) => c.classList.remove('active'));
  });
  el('btn-create').addEventListener('click', create);

  window.addEventListener('kp:ready', (ev) => {
    if (ev.detail.page !== 'deposit') return;
    loadConfig();
    loadDeposits();
  });
})();
