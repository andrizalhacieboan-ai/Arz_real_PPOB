'use strict';
//  REAL — halaman akun: profil, keamanan, perangkat, aktivitas.
(function () {
  const el = (id) => document.getElementById(id);
  let user = null;

  async function load() {
    try {
      const r = await KP.api('/profile');
      user = r.user;
      renderProfile(r);
      renderDevices(r.devices || []);
      renderActivities(r.activities || []);
    } catch (e) {
      KP.toast(e.message, 'error');
    }
  }

  function renderProfile(r) {
    const u = r.user;
    el('p-avatar').textContent = KP.initials(u.name);
    el('p-name').textContent = u.name;
    el('p-email').textContent = u.email;
    const v = el('p-verified');
    v.hidden = !u.verified;
    el('p-saldo').textContent = KP.rupiah(u.balance);
    el('p-poin').textContent = u.points;
    el('p-trx').textContent = (r.activities || []).filter((a) => a.type === 'order').length;
    el('pf-name').value = u.name;
    el('pf-phone').value = u.phone || '';
    el('pf-address').value = u.address || '';
    el('pf-birth').value = u.birthdate || '';
    let g = u.gender || '';
    const seg = el('pf-gender');
    seg.querySelectorAll('[data-g]').forEach((b) => {
      b.classList.toggle('active', b.dataset.g === g);
      b.onclick = () => {
        g = b.dataset.g === g ? '' : b.dataset.g;
        seg.querySelectorAll('[data-g]').forEach((x) => x.classList.toggle('active', x.dataset.g === g));
      };
    });
    const adminLink = document.getElementById('go-admin');
    if (adminLink) adminLink.hidden = !u.isAdmin;
  }

  function renderDevices(devices) {
    const box = el('dev-list');
    box.innerHTML = devices.map((d) => `
      <div class="dev-row">
        <span class="ic">${icon(d.kind === 'mobile' ? 'phone' : 'laptop')}</span>
        <span class="dev-info">
          <b>${KP.esc(d.name)}</b>
          <span>IP ${KP.esc(d.ip)} · terakhir ${KP.timeAgo(d.lastSeen)}</span>
        </span>
      </div>`).join('') || '<p class="empty">Belum ada perangkat tercatat.</p>';
  }

  function renderActivities(items) {
    const box = el('act-list');
    const ICONS = { order: 'bolt', deposit: 'wallet', login: 'shield', logout: 'logout', account: 'user', balance: 'wallet', refund: 'refresh' };
    box.innerHTML = items.map((a) => `
      <div class="act-row">
        <span class="act-ic"><span class="ic">${icon(ICONS[a.type] || 'info')}</span></span>
        <span class="act-info">
          <b>${KP.esc(a.message)}</b>
          <small>${KP.timeAgo(a.createdAt)}</small>
        </span>
      </div>`).join('') || '<p class="empty">Belum ada aktivitas.</p>';
  }

  // ---------- Form profil ----------
  el('form-profile').addEventListener('submit', async (e) => {
    e.preventDefault();
    const active = el('pf-gender').querySelector('[data-g].active');
    try {
      const r = await KP.api('/profile', {
        method: 'PATCH',
        body: {
          name: el('pf-name').value,
          phone: el('pf-phone').value,
          address: el('pf-address').value,
          birthdate: el('pf-birth').value,
          gender: active ? active.dataset.g : '',
        },
      });
      user = r.user;
      renderProfile({ user, activities: [], devices: [] });
      KP.toast('Profil berhasil diperbarui.', 'success');
    } catch (err) {
      KP.toast(err.message, 'error');
    }
  });

  // ---------- Ganti sandi ----------
  el('row-password').addEventListener('click', () => {
    const f = el('form-password');
    f.hidden = !f.hidden;
  });
  document.querySelector('[data-close-pw]').addEventListener('click', () => { el('form-password').hidden = true; });
  el('btn-change-pw').addEventListener('click', async () => {
    const btn = el('btn-change-pw');
    btn.disabled = true;
    try {
      await KP.api('/profile/password', {
        method: 'POST',
        body: { current: el('pw-current').value, next: el('pw-next').value, confirm: el('pw-confirm').value },
      });
      KP.toast('Kata sandi berhasil diganti.', 'success');
      el('pw-current').value = el('pw-next').value = el('pw-confirm').value = '';
      el('form-password').hidden = true;
    } catch (err) {
      KP.toast(err.message, 'error');
    }
    btn.disabled = false;
  });

  // ---------- Keluar ----------
  el('row-logout').addEventListener('click', async () => {
    const ok = await KP.confirm({
      title: 'Keluar dari akun?',
      message: 'Kamu perlu masuk lagi untuk bertransaksi.',
      confirmText: 'Keluar',
      danger: true,
    });
    if (!ok) return;
    try { await KP.api('/auth/logout', { method: 'POST' }); } catch {}
    window.location.href = '/login';
  });

  const adminBtn = document.getElementById('go-admin');
  if (adminBtn) adminBtn.addEventListener('click', () => { window.location.href = '/admin'; });

  window.addEventListener('kp:ready', (ev) => {
    if (ev.detail.page === 'profile') load();
  });
})();
