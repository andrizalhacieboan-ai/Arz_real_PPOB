'use strict';
// KilatPay REAL — panel admin: kelola pengguna, pesanan, deposit, produk,
// pengumuman, log audit, dan pengaturan provider (semua lewat /api/admin/*).
(function () {
  const el = (id) => document.getElementById(id);
  const state = {
    tab: 'stats',
    u: { q: '', page: 1 }, o: { q: '', status: '', page: 1 },
    d: { q: '', status: 'pending', page: 1 }, p: { q: '', all: false, page: 1 },
  };

  // ---------- util tabel ----------
  function table(heads, rows) {
    if (!rows.length) return '<p class="empty">Tidak ada data.</p>';
    return `<table class="adm-table"><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  }
  function badge(text, cls) { return `<span class="badge badge-${cls}">${KP.esc(text)}</span>`; }
  function statusBadge(s) {
    const cls = { success: 'ok', processing: 'warn', pending: 'warn', failed: 'bad', expired: 'muted' }[s] || 'muted';
    return badge(KP.statusLabel(s), cls);
  }
  function pager(boxId, page, total, perPage, go) {
    const box = el(boxId);
    const last = Math.max(1, Math.ceil(total / perPage));
    if (last <= 1) { box.innerHTML = ''; return; }
    box.innerHTML = `
      <button class="chip" data-pg="${page - 1}" ${page <= 1 ? 'disabled' : ''}>‹ Sebelumnya</button>
      <span class="adm-pageinfo">Halaman ${page} / ${last} · ${total} data</span>
      <button class="chip" data-pg="${page + 1}" ${page >= last ? 'disabled' : ''}>Berikutnya ›</button>`;
    box.querySelectorAll('[data-pg]').forEach((b) => {
      b.addEventListener('click', () => { if (!b.disabled) go(Number(b.dataset.pg)); });
    });
  }
  function fmtTs(ts) { return ts ? `${KP.fmtDateShort(ts)} ${KP.fmtTime(ts)}` : '—'; }

  // ============================================================
  // RINGKASAN
  // ============================================================
  async function loadStats() {
    try {
      const r = await KP.api('/admin/stats');
      const s = r.stats;
      el('stat-cards').innerHTML = [
        ['Pengguna', s.users, 'user', ''],
        ['Total saldo pengguna', KP.rupiah(s.userBalance), 'wallet', ''],
        ['Pesanan sukses', s.orders.success || 0, 'success', ''],
        ['Pesanan diproses', s.orders.processing || 0, 'clock', ''],
        ['Pesanan gagal', (s.orders.failed || 0) + (s.orders.expired || 0), 'warning', ''],
        ['Deposit menunggu', s.deposits.pending, 'clock', 'warn'],
        ['Deposit sukses', s.deposits.success, 'success', ''],
        ['Produk aktif', s.products.active + ' / ' + s.products.total, 'ticket', ''],
      ].map(([label, val, ic, cls]) => `
        <div class="stat-card ${cls}">
          <span class="ic">${icon(ic)}</span>
          <b class="num">${val}</b>
          <span>${label}</span>
        </div>`).join('');
      const p = r.provider;
      el('provider-card').innerHTML = p && p.ok ? `
        <h2><span class="ic" data-ic="shield"></span>Provider Atlantic-pedia — terhubung</h2>
        <div class="summary-rows">
          <div class="sr-row"><span>Akun</span><b>${KP.esc(p.name)} · tier ${KP.esc(p.tier || '-')}</b></div>
          <div class="sr-row"><span>Diskon reseller</span><b>${p.discountPercent}%</b></div>
          <div class="sr-row total"><span>Saldo provider</span><b class="num">${KP.rupiah(p.balance)}</b></div>
        </div>` : `
        <h2><span class="ic" data-ic="warning"></span>Provider belum terhubung</h2>
        <p class="hint">${p ? KP.esc(p.error || '') : ''}</p>
        <p class="hint">Isi API Key &amp; PIN pada tab <b>Pengaturan</b>, lalu jalankan sinkron produk.</p>`;
      KP.hydrateIcons(el('provider-card'));
    } catch (e) { KP.toast(e.message, 'error'); }
  }

  // ============================================================
  // PENGGUNA
  // ============================================================
  async function loadUsers(page) {
    state.u.page = page || 1;
    try {
      const r = await KP.api(`/admin/users?q=${encodeURIComponent(state.u.q)}&page=${state.u.page}&perPage=20`);
      el('u-table').innerHTML = table(['Nama', 'Email', 'HP', 'Saldo', 'Status', 'Aksi'], r.items.map((u) => `
        <tr>
          <td><b>${KP.esc(u.name)}</b><br><small class="muted">${KP.esc(u.id)}</small></td>
          <td>${KP.esc(u.email)}</td>
          <td>${KP.esc(u.phone || '-')}</td>
          <td class="num">${KP.rupiah(u.balance)}</td>
          <td>${u.isAdmin ? badge('Admin', 'warn') : ''} ${u.verified ? badge('Terverifikasi', 'ok') : badge('Belum verifikasi', 'muted')}</td>
          <td><button class="btn btn-outline btn-sm" data-u="${u.id}">Kelola</button></td>
        </tr>`));
      el('u-table').querySelectorAll('[data-u]').forEach((b) => b.addEventListener('click', () => userDetail(b.dataset.u)));
      pager('u-pager', r.page || state.u.page, r.total, r.perPage, (p) => loadUsers(p));
    } catch (e) { KP.toast(e.message, 'error'); }
  }

  async function userDetail(id) {
    let d;
    try { d = await KP.api('/admin/users/' + encodeURIComponent(id)); }
    catch (e) { KP.toast(e.message, 'error'); return; }
    const u = d.user;
    const m = KP.modal(`
      <h3 class="modal-title">Kelola: ${KP.esc(u.name)}</h3>
      <div class="summary-rows">
        <div class="sr-row"><span>Email</span><b>${KP.esc(u.email)}</b></div>
        <div class="sr-row"><span>Saldo</span><b class="num">${KP.rupiah(u.balance)}</b></div>
        <div class="sr-row"><span>Poin</span><b class="num">${u.points}</b></div>
        <div class="sr-row"><span>Terdaftar</span><b>${fmtTs(u.createdAt)}</b></div>
        <div class="sr-row"><span>Transaksi</span><b>${d.orders.length} · Deposit ${d.deposits.length}</b></div>
      </div>
      <div class="adm-actions">
        <button class="btn btn-ghost" data-act="verify">${u.verified ? 'Cabut verifikasi' : 'Verifikasi akun'}</button>
        <button class="btn btn-ghost" data-act="admin">${u.isAdmin ? 'Cabut role admin' : 'Jadikan admin'}</button>
        <button class="btn btn-ghost" data-act="balance">Sesuaikan saldo</button>
        <button class="btn btn-ghost" data-act="reset">Reset kata sandi</button>
        <button class="btn btn-danger" data-act="delete">Hapus pengguna</button>
      </div>
      <div class="modal-actions"><button class="btn btn-outline" data-act="close">Tutup</button></div>
    `);
    m.el.querySelector('[data-act="close"]').addEventListener('click', () => m.close());
    m.el.querySelector('[data-act="verify"]').addEventListener('click', async () => {
      try {
        await KP.api('/admin/users/' + id, { method: 'PATCH', body: { verified: !u.verified } });
        KP.toast('Status verifikasi diperbarui.', 'success'); m.close(); loadUsers(state.u.page);
      } catch (e) { KP.toast(e.message, 'error'); }
    });
    m.el.querySelector('[data-act="admin"]').addEventListener('click', async () => {
      const ok = await KP.confirm({ title: 'Ubah role admin?', message: 'Role admin memberi akses penuh ke panel.', danger: u.isAdmin });
      if (!ok) return;
      try {
        await KP.api('/admin/users/' + id, { method: 'PATCH', body: { isAdmin: !u.isAdmin } });
        KP.toast('Role diperbarui.', 'success'); m.close(); loadUsers(state.u.page);
      } catch (e) { KP.toast(e.message, 'error'); }
    });
    m.el.querySelector('[data-act="balance"]').addEventListener('click', () => {
      m.close();
      const b = KP.modal(`
        <h3 class="modal-title">Sesuaikan saldo — ${KP.esc(u.name)}</h3>
        <div class="field"><label for="bal-amt">Nominal (positif = tambah, negatif = potong)</label>
          <div class="control"><input id="bal-amt" inputmode="numeric" placeholder="Contoh: 50000 atau -20000"></div></div>
        <div class="field"><label for="bal-note">Catatan (wajib)</label>
          <div class="control"><input id="bal-note" placeholder="Contoh: koreksi transfer manual"></div></div>
        <div class="modal-actions">
          <button class="btn btn-outline" data-act="close">Batal</button>
          <button class="btn btn-primary" data-act="save">Simpan</button>
        </div>`);
      b.el.querySelector('[data-act="close"]').addEventListener('click', () => b.close());
      b.el.querySelector('[data-act="save"]').addEventListener('click', async () => {
        const amt = Number(b.el.querySelector('#bal-amt').value.replace(/[^\d-]/g, ''));
        const note = b.el.querySelector('#bal-note').value.trim();
        try {
          const r = await KP.api(`/admin/users/${id}/balance`, { method: 'POST', body: { amount: amt, note } });
          KP.toast('Saldo baru: ' + KP.rupiah(r.balance), 'success'); b.close(); loadUsers(state.u.page);
        } catch (e) { KP.toast(e.message, 'error'); }
      });
    });
    m.el.querySelector('[data-act="reset"]').addEventListener('click', () => {
      m.close();
      const b = KP.modal(`
        <h3 class="modal-title">Reset kata sandi — ${KP.esc(u.name)}</h3>
        <div class="field"><label for="rp-pw">Kata sandi baru (min. 6 karakter)</label>
          <div class="control"><input id="rp-pw" type="text"></div></div>
        <div class="modal-actions">
          <button class="btn btn-outline" data-act="close">Batal</button>
          <button class="btn btn-primary" data-act="save">Reset</button>
        </div>`);
      b.el.querySelector('[data-act="close"]').addEventListener('click', () => b.close());
      b.el.querySelector('[data-act="save"]').addEventListener('click', async () => {
        try {
          await KP.api(`/admin/users/${id}/password`, { method: 'POST', body: { password: b.el.querySelector('#rp-pw').value } });
          KP.toast('Kata sandi direset.', 'success'); b.close();
        } catch (e) { KP.toast(e.message, 'error'); }
      });
    });
    m.el.querySelector('[data-act="delete"]').addEventListener('click', async () => {
      const ok = await KP.confirm({ title: 'Hapus pengguna?', message: `Seluruh data <b>${KP.esc(u.name)}</b> (transaksi, deposit, aktivitas) dihapus permanen.`, confirmText: 'Hapus permanen', danger: true });
      if (!ok) return;
      try {
        await KP.api('/admin/users/' + id, { method: 'DELETE' });
        KP.toast('Pengguna dihapus.', 'success'); m.close(); loadUsers(state.u.page);
      } catch (e) { KP.toast(e.message, 'error'); }
    });
  }

  // ============================================================
  // PESANAN
  // ============================================================
  async function loadOrders(page) {
    state.o.page = page || 1;
    try {
      const r = await KP.api(`/admin/orders?status=${encodeURIComponent(state.o.status)}&q=${encodeURIComponent(state.o.q)}&page=${state.o.page}&perPage=20`);
      el('o-table').innerHTML = table(['Ref', 'Produk & tujuan', 'Total', 'Status', 'Provider', 'Waktu', 'Aksi'], r.items.map((o) => `
        <tr>
          <td><b>${KP.esc(o.ref)}</b><br><small class="muted">${KP.esc(o.userId)}</small></td>
          <td>${KP.esc(o.productName)}<br><small class="muted">${KP.esc(o.target)}${o.zone ? ' · ' + KP.esc(o.zone) : ''}</small></td>
          <td class="num">${KP.rupiah(o.total)}</td>
          <td>${statusBadge(o.status)} ${o.refunded ? badge('Refund', 'muted') : ''}</td>
          <td>${KP.esc(o.providerOrderNumber || '—')}</td>
          <td>${fmtTs(o.createdAt)}</td>
          <td>
            <button class="btn btn-outline btn-sm" data-sync="${KP.esc(o.ref)}">Sync</button>
            <button class="btn btn-outline btn-sm" data-edit="${KP.esc(o.ref)}">Ubah</button>
          </td>
        </tr>`));
      el('o-table').querySelectorAll('[data-sync]').forEach((b) => b.addEventListener('click', async () => {
        try {
          const rr = await KP.api(`/admin/orders/${b.dataset.sync}/sync`, { method: 'POST' });
          KP.toast('Status: ' + KP.statusLabel(rr.order.status), 'info'); loadOrders(state.o.page);
        } catch (e) { KP.toast(e.message, 'error'); }
      }));
      el('o-table').querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => orderEdit(b.dataset.edit)));
      pager('o-pager', r.page || state.o.page, r.total, r.perPage, (p) => loadOrders(p));
    } catch (e) { KP.toast(e.message, 'error'); }
  }

  function orderEdit(ref) {
    const m = KP.modal(`
      <h3 class="modal-title">Ubah pesanan ${KP.esc(ref)}</h3>
      <div class="field"><label for="oe-status">Status manual</label>
        <div class="control"><select id="oe-status" class="adm-select" style="width:100%">
          <option value="">(tidak diubah)</option>
          <option value="processing">Diproses</option>
          <option value="success">Berhasil</option>
          <option value="failed">Gagal (saldo dikembalikan)</option>
          <option value="expired">Kedaluwarsa (saldo dikembalikan)</option>
        </select></div></div>
      <div class="field"><label for="oe-sn">Serial / voucher (opsional)</label>
        <div class="control"><input id="oe-sn"></div></div>
      <div class="field"><label for="oe-note">Catatan</label>
        <div class="control"><input id="oe-note"></div></div>
      <div class="modal-actions">
        <button class="btn btn-outline" data-act="close">Batal</button>
        <button class="btn btn-primary" data-act="save">Simpan</button>
      </div>`);
    m.el.querySelector('[data-act="close"]').addEventListener('click', () => m.close());
    m.el.querySelector('[data-act="save"]').addEventListener('click', async () => {
      const body = {};
      const st = m.el.querySelector('#oe-status').value;
      if (st) body.status = st;
      body.sn = m.el.querySelector('#oe-sn').value;
      body.note = m.el.querySelector('#oe-note').value;
      try {
        await KP.api(`/admin/orders/${ref}`, { method: 'PATCH', body });
        KP.toast('Pesanan diperbarui.', 'success'); m.close(); loadOrders(state.o.page);
      } catch (e) { KP.toast(e.message, 'error'); }
    });
  }

  // ============================================================
  // DEPOSIT
  // ============================================================
  async function loadDeposits(page) {
    state.d.page = page || 1;
    try {
      const r = await KP.api(`/admin/deposits?status=${encodeURIComponent(state.d.status)}&q=${encodeURIComponent(state.d.q)}&page=${state.d.page}&perPage=20`);
      el('d-table').innerHTML = table(['Ref', 'Metode & VA', 'Nominal', 'Total', 'Status', 'Waktu', 'Aksi'], r.items.map((x) => `
        <tr>
          <td><b>${KP.esc(x.ref)}</b><br><small class="muted">${KP.esc(x.userId)}</small></td>
          <td>${KP.esc(x.methodName)}<br><small class="muted num">${KP.esc(x.vaNumber)}</small></td>
          <td class="num">${KP.rupiah(x.amount)}</td>
          <td class="num">${KP.rupiah(x.total)}<br><small class="muted">kode ${x.uniqueCode}</small></td>
          <td>${statusBadge(x.status)}${x.note ? '<br><small class="muted">' + KP.esc(x.note) + '</small>' : ''}</td>
          <td>${fmtTs(x.createdAt)}</td>
          <td>${x.status === 'pending' ? `
            <button class="btn btn-primary btn-sm" data-ok="${x.id}">Setujui</button>
            <button class="btn btn-danger btn-sm" data-no="${x.id}">Tolak</button>` : '—'}
          </td>
        </tr>`));
      const act = (id, action) => {
        const m = KP.modal(`
          <h3 class="modal-title">${action === 'approve' ? 'Setujui deposit?' : 'Tolak deposit?'}</h3>
          ${action === 'approve' ? '<p class="modal-msg">Saldo pengguna akan bertambah otomatis.</p>' : `
          <div class="field"><label for="dn-note">Alasan penolakan</label>
            <div class="control"><input id="dn-note" placeholder="Contoh: bukti transfer tidak ditemukan"></div></div>`}
          <div class="modal-actions">
            <button class="btn btn-outline" data-act="close">Batal</button>
            <button class="btn ${action === 'approve' ? 'btn-primary' : 'btn-danger'}" data-act="go">Ya, ${action === 'approve' ? 'setujui' : 'tolak'}</button>
          </div>`);
        m.el.querySelector('[data-act="close"]').addEventListener('click', () => m.close());
        m.el.querySelector('[data-act="go"]').addEventListener('click', async () => {
          try {
            await KP.api('/admin/deposits/' + id, { method: 'PATCH', body: { action, note: m.el.querySelector('#dn-note') ? m.el.querySelector('#dn-note').value : '' } });
            KP.toast('Deposit diproses.', 'success'); m.close(); loadDeposits(state.d.page);
          } catch (e) { KP.toast(e.message, 'error'); }
        });
      };
      el('d-table').querySelectorAll('[data-ok]').forEach((b) => b.addEventListener('click', () => act(b.dataset.ok, 'approve')));
      el('d-table').querySelectorAll('[data-no]').forEach((b) => b.addEventListener('click', () => act(b.dataset.no, 'reject')));
      pager('d-pager', r.page || state.d.page, r.total, r.perPage, (p) => loadDeposits(p));
    } catch (e) { KP.toast(e.message, 'error'); }
  }

  // ============================================================
  // PRODUK
  // ============================================================
  async function loadProducts(page) {
    state.p.page = page || 1;
    try {
      const r = await KP.api(`/admin/products?all=${state.p.all ? '1' : '0'}&q=${encodeURIComponent(state.p.q)}&page=${state.p.page}&perPage=25`);
      el('p-count').textContent = `${r.total} produk (${state.p.all ? 'termasuk nonaktif' : 'aktif saja'}). Harga jual = override admin bila diisi, selain itu harga provider.`;
      el('p-table').innerHTML = table(['Kode', 'Produk', 'Kategori', 'Harga provider', 'Harga jual', 'Status', 'Aksi'], r.items.map((p) => `
        <tr>
          <td><b>${KP.esc(p.code)}</b></td>
          <td>${KP.esc(p.name)}<br><small class="muted">${KP.esc(p.brand)} · ${p.requiresZone ? 'butuh zona' : 'tanpa zona'} · ${p.unlimitedStock ? 'stok ∞' : 'stok ' + (p.stock ?? '-')}</small></td>
          <td>${KP.esc(p.category)}</td>
          <td class="num">${KP.rupiah(p.sellingPrice)}</td>
          <td class="num"><b>${KP.rupiah(p.price)}</b>${p.hasOverride ? '<br><small class="muted">override</small>' : ''}</td>
          <td>${p.active ? badge('Aktif', 'ok') : badge('Nonaktif', 'muted')}</td>
          <td>
            <button class="btn btn-outline btn-sm" data-price="${p.id}">Harga</button>
            <button class="btn btn-outline btn-sm" data-toggle="${p.id}" data-to="${p.active ? '0' : '1'}">${p.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
            <button class="btn btn-danger btn-sm" data-del="${p.id}">Hapus</button>
          </td>
        </tr>`));
      el('p-table').querySelectorAll('[data-price]').forEach((b) => b.addEventListener('click', () => productPrice(b.dataset.price)));
      el('p-table').querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', async () => {
        try {
          await KP.api('/admin/products/' + b.dataset.toggle, { method: 'PATCH', body: { active: b.dataset.to === '1' } });
          loadProducts(state.p.page);
        } catch (e) { KP.toast(e.message, 'error'); }
      }));
      el('p-table').querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
        const ok = await KP.confirm({ title: 'Hapus produk?', message: 'Produk hilang dari katalog sampai disinkron ulang dari provider.', danger: true });
        if (!ok) return;
        try { await KP.api('/admin/products/' + b.dataset.del, { method: 'DELETE' }); loadProducts(state.p.page); }
        catch (e) { KP.toast(e.message, 'error'); }
      }));
      pager('p-pager', r.page || state.p.page, r.total, r.perPage, (pg) => loadProducts(pg));
    } catch (e) { KP.toast(e.message, 'error'); }
  }

  function productPrice(pid) {
    const m = KP.modal(`
      <h3 class="modal-title">Atur harga jual</h3>
      <div class="field"><label for="op-price">Harga jual (Rp). Kosongkan untuk ikut harga provider.</label>
        <div class="control"><input id="op-price" inputmode="numeric" placeholder="Contoh: 7000"></div></div>
      <div class="modal-actions">
        <button class="btn btn-outline" data-act="close">Batal</button>
        <button class="btn btn-primary" data-act="save">Simpan</button>
      </div>`);
    m.el.querySelector('[data-act="close"]').addEventListener('click', () => m.close());
    m.el.querySelector('[data-act="save"]').addEventListener('click', async () => {
      const raw = m.el.querySelector('#op-price').value.replace(/\D/g, '');
      try {
        await KP.api('/admin/products/' + pid, { method: 'PATCH', body: { overridePrice: raw === '' ? '' : Number(raw) } });
        KP.toast('Harga disimpan.', 'success'); m.close(); loadProducts(state.p.page);
      } catch (e) { KP.toast(e.message, 'error'); }
    });
  }

  async function syncProducts(btn) {
    btn.disabled = true;
    btn.innerHTML = 'Menyinkronkan…';
    try {
      const r = await KP.api('/admin/products/sync', { method: 'POST' });
      KP.toast(`Sinkron selesai: ${r.synced} produk, ${r.deactivated} dinonaktifkan.`, 'success');
      loadProducts(1);
    } catch (e) { KP.toast(e.message, 'error'); }
    btn.disabled = false;
    btn.innerHTML = 'Sinkron provider';
  }

  // ============================================================
  // PENGUMUMAN
  // ============================================================
  async function loadAnnouncements() {
    try {
      const r = await KP.api('/admin/announcements');
      el('a-table').innerHTML = table(['Tag', 'Judul & isi', 'Tanggal', 'Status', 'Aksi'], r.announcements.map((a) => `
        <tr>
          <td>${badge(a.tag, 'warn')}</td>
          <td><b>${KP.esc(a.title)}</b><br><small class="muted">${KP.esc(a.body || '')}</small></td>
          <td>${KP.esc(a.date || '—')}</td>
          <td>${a.active ? badge('Aktif', 'ok') : badge('Nonaktif', 'muted')}</td>
          <td>
            <button class="btn btn-outline btn-sm" data-ea="${a.id}">Ubah</button>
            <button class="btn btn-danger btn-sm" data-da="${a.id}">Hapus</button>
          </td>
        </tr>`));
      el('a-table').querySelectorAll('[data-ea]').forEach((b) => b.addEventListener('click', () => annForm(r.announcements.find((x) => x.id === b.dataset.ea))));
      el('a-table').querySelectorAll('[data-da]').forEach((b) => b.addEventListener('click', async () => {
        const ok = await KP.confirm({ title: 'Hapus pengumuman?', danger: true });
        if (!ok) return;
        try { await KP.api('/admin/announcements/' + b.dataset.da, { method: 'DELETE' }); loadAnnouncements(); }
        catch (e) { KP.toast(e.message, 'error'); }
      }));
    } catch (e) { KP.toast(e.message, 'error'); }
  }

  function annForm(a) {
    a = a || { tag: 'INFO', title: '', body: '', date: new Date().toISOString().slice(0, 10), active: true };
    const m = KP.modal(`
      <h3 class="modal-title">${a.id ? 'Ubah' : 'Buat'} pengumuman</h3>
      <div class="adm-grid2">
        <div class="field"><label for="an-tag">Tag</label>
          <div class="control"><select id="an-tag" class="adm-select" style="width:100%">
            ${['INFO', 'PROMO', 'BARU', 'PENTING'].map((t) => `<option ${a.tag === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select></div></div>
        <div class="field"><label for="an-date">Tanggal</label>
          <div class="control"><input id="an-date" type="date" value="${KP.esc(a.date)}"></div></div>
      </div>
      <div class="field"><label for="an-title">Judul</label>
        <div class="control"><input id="an-title" value="${KP.esc(a.title)}"></div></div>
      <div class="field"><label for="an-body">Isi</label>
        <textarea id="an-body" rows="4" class="adm-area">${KP.esc(a.body || '')}</textarea></div>
      <label class="checkline"><input type="checkbox" id="an-active" ${a.active ? 'checked' : ''}><span class="box"><span class="ic" data-ic="check"></span></span>Tampilkan ke pengguna</label>
      <div class="modal-actions">
        <button class="btn btn-outline" data-act="close">Batal</button>
        <button class="btn btn-primary" data-act="save">Simpan</button>
      </div>`);
    m.el.querySelector('[data-act="close"]').addEventListener('click', () => m.close());
    m.el.querySelector('[data-act="save"]').addEventListener('click', async () => {
      const body = {
        tag: m.el.querySelector('#an-tag').value,
        title: m.el.querySelector('#an-title').value,
        body: m.el.querySelector('#an-body').value,
        date: m.el.querySelector('#an-date').value,
        active: m.el.querySelector('#an-active').checked,
      };
      try {
        if (a.id) await KP.api('/admin/announcements/' + a.id, { method: 'PATCH', body });
        else await KP.api('/admin/announcements', { method: 'POST', body });
        KP.toast('Pengumuman disimpan.', 'success'); m.close(); loadAnnouncements();
      } catch (e) { KP.toast(e.message, 'error'); }
    });
  }

  // ============================================================
  // LOG & AUDIT
  // ============================================================
  async function loadLogs() {
    try {
      const w = await KP.api('/admin/webhooks?limit=25');
      el('w-table').innerHTML = table(['Delivery', 'Event', 'Valid', 'Order', 'Waktu'], w.events.map((e) => `
        <tr>
          <td><small>${KP.esc(e.delivery)}</small></td>
          <td>${badge(e.event || '-', e.event && e.event.includes('success') ? 'ok' : e.event && e.event.includes('failed') ? 'bad' : 'muted')}</td>
          <td>${e.valid ? badge('Tervalidasi', 'ok') : badge('Ditolak', 'bad')}</td>
          <td>${KP.esc(e.orderRef || '—')}</td>
          <td>${fmtTs(e.receivedAt)}</td>
        </tr>`));
      const a = await KP.api('/admin/activities?perPage=25');
      el('g-act').innerHTML = table(['Waktu', 'Tipe', 'Pesan'], a.items.map((x) => `
        <tr><td>${fmtTs(x.createdAt)}</td><td>${badge(x.type, 'warn')}</td><td>${KP.esc(x.message)}</td></tr>`));
    } catch (e) { KP.toast(e.message, 'error'); }
  }

  // ============================================================
  // PENGATURAN
  // ============================================================
  async function loadSettings() {
    try {
      const s = await KP.api('/admin/settings');
      el('s-api-hint').textContent = s.has_api_key ? 'Tersimpan: ' + s.atlantic_api_key_masked : 'Belum diatur.';
      el('s-pin-hint').textContent = s.has_pin ? 'PIN sudah tersimpan (tidak ditampilkan).' : 'Belum diatur.';
      el('s-secret-hint').textContent = s.has_webhook_secret ? 'Secret sudah tersimpan (tidak ditampilkan).' : 'Belum diatur — webhook akan ditolak.';
      el('s-min').value = new Intl.NumberFormat('id-ID').format(s.deposit_min);
      el('s-max').value = new Intl.NumberFormat('id-ID').format(s.deposit_max);
      el('s-presets').value = (s.deposit_presets || []).join(', ');
      el('s-methods').value = JSON.stringify(s.deposit_methods || [], null, 2);
      el('webhook-url').textContent = window.location.origin + '/api/webhooks/atlantic';
    } catch (e) { KP.toast(e.message, 'error'); }
  }

  async function saveSettings() {
    const numOnly = (v) => Number(String(v).replace(/\D/g, '') || 0);
    const presets = el('s-presets').value.split(',').map((x) => Number(x.trim().replace(/\D/g, ''))).filter(Number.isInteger).filter((x) => x > 0);
    let methods;
    try { methods = JSON.parse(el('s-methods').value); }
    catch { KP.toast('JSON metode deposit tidak valid.', 'error'); return; }
    const body = {
      deposit_min: numOnly(el('s-min').value),
      deposit_max: numOnly(el('s-max').value),
      deposit_presets: presets,
      deposit_methods: methods,
    };
    ['atlantic_api_key', 'atlantic_pin', 'atlantic_webhook_secret'].forEach((k) => {
      const v = el({ atlantic_api_key: 's-api-key', atlantic_pin: 's-pin', atlantic_webhook_secret: 's-secret' }[k]).value.trim();
      if (v) body[k] = v;
    });
    try {
      const r = await KP.api('/admin/settings', { method: 'PUT', body });
      KP.toast('Pengaturan disimpan: ' + (r.updated || []).join(', '), 'success');
      loadSettings();
    } catch (e) { KP.toast(e.message, 'error'); }
  }

  async function testProvider() {
    const btn = el('btn-test-provider');
    btn.disabled = true;
    btn.textContent = 'Menguji…';
    try {
      const r = await KP.api('/admin/settings/test-provider', { method: 'POST' });
      KP.modal(`
        <span class="modal-ic ok"><span class="ic">${icon('success')}</span></span>
        <h3 class="modal-title">Provider terhubung</h3>
        <div class="summary-rows">
          <div class="sr-row"><span>Akun</span><b>${KP.esc(r.name)}</b></div>
          <div class="sr-row"><span>Reseller</span><b>${r.isReseller ? 'Ya' : 'Tidak'} · tier ${KP.esc(r.tier || '-')}</b></div>
          <div class="sr-row total"><span>Saldo provider</span><b class="num">${KP.rupiah(r.balance)}</b></div>
        </div>
        <div class="modal-actions"><button class="btn btn-primary" data-act="close">OK</button></div>`)
        .el.querySelector('[data-act="close"]').addEventListener('click', function () { this.closest('.modal-mask').remove(); document.body.classList.remove('no-scroll'); });
      loadStats();
    } catch (e) {
      // Pesan provider bisa panjang (mis. panduan proteksi Cloudflare) → tampilkan di modal agar terbaca penuh.
      KP.modal(`
        <span class="modal-ic err"><span class="ic">${icon('close')}</span></span>
        <h3 class="modal-title">Tes koneksi gagal</h3>
        <p style="margin:0 4px 8px;font-size:13.5px;line-height:1.65;text-align:center">${KP.esc(e.message)}</p>
        <div class="modal-actions"><button class="btn btn-primary" data-act="close">OK</button></div>`)
        .el.querySelector('[data-act="close"]').addEventListener('click', function () { this.closest('.modal-mask').remove(); document.body.classList.remove('no-scroll'); });
    }
    btn.disabled = false;
    btn.textContent = 'Tes koneksi provider';
  }

  // ============================================================
  // Navigasi tab & listeners
  // ============================================================
  const LOADERS = {
    stats: loadStats,
    users: () => loadUsers(1),
    orders: () => loadOrders(1),
    deposits: () => loadDeposits(1),
    products: () => loadProducts(1),
    announcements: loadAnnouncements,
    logs: loadLogs,
    settings: loadSettings,
  };
  function showTab(tab) {
    state.tab = tab;
    document.querySelectorAll('.adm-navitem').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.adm-tab').forEach((s) => { s.hidden = s.id !== 'tab-' + tab; });
    if (LOADERS[tab]) LOADERS[tab]();
  }
  el('adm-nav').querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

  // listeners toolbar
  let uDeb, oDeb, pDeb, dDeb;
  el('u-q').addEventListener('input', (e) => { clearTimeout(uDeb); uDeb = setTimeout(() => { state.u.q = e.target.value.trim(); loadUsers(1); }, 350); });
  el('o-q').addEventListener('input', (e) => { clearTimeout(oDeb); oDeb = setTimeout(() => { state.o.q = e.target.value.trim(); loadOrders(1); }, 350); });
  el('o-status').addEventListener('change', (e) => { state.o.status = e.target.value; loadOrders(1); });
  el('d-q').addEventListener('input', (e) => { clearTimeout(dDeb); dDeb = setTimeout(() => { state.d.q = e.target.value.trim(); loadDeposits(1); }, 350); });
  el('d-status').addEventListener('change', (e) => { state.d.status = e.target.value; loadDeposits(1); });
  el('p-q').addEventListener('input', (e) => { clearTimeout(pDeb); pDeb = setTimeout(() => { state.p.q = e.target.value.trim(); loadProducts(1); }, 350); });
  el('btn-toggle-all').addEventListener('click', () => { state.p.all = !state.p.all; el('btn-toggle-all').textContent = state.p.all ? 'Hanya aktif' : 'Tampilkan nonaktif'; loadProducts(1); });
  el('btn-sync-products').addEventListener('click', (e) => syncProducts(e.currentTarget));
  el('btn-add-ann').addEventListener('click', () => annForm(null));
  el('btn-reload-stats').addEventListener('click', loadStats);
  el('btn-reload-logs').addEventListener('click', loadLogs);
  el('btn-save-settings').addEventListener('click', saveSettings);
  el('btn-test-provider').addEventListener('click', testProvider);
  el('btn-copy-wh').addEventListener('click', () => KP.copy(el('webhook-url').textContent));
  el('adm-logout').addEventListener('click', async () => {
    try { await KP.api('/auth/logout', { method: 'POST' }); } catch {}
    window.location.href = '/login';
  });

  window.addEventListener('kp:ready', (ev) => {
    if (ev.detail.page !== 'admin') return;
    if (!KP.user || !KP.user.isAdmin) return;
    el('adm-user').textContent = KP.user.email;
    showTab('stats');
  });
})();
