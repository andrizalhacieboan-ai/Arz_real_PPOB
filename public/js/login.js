'use strict';
// REAL — masuk & daftar (tanpa akun demo).
(function () {
  const el = (id) => document.getElementById(id);

  // ---------- Tab ----------
  document.querySelectorAll('.authtab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.authtab').forEach((t) => t.classList.toggle('active', t === tab));
      el('form-login').hidden = tab.dataset.tab !== 'login';
      el('form-register').hidden = tab.dataset.tab !== 'register';
    });
  });

  // ---------- Mata ----------
  document.querySelectorAll('[data-eye]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inp = document.querySelector(btn.dataset.eye);
      if (!inp) return;
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });
  });

  // ---------- Aturan sandi (daftar) ----------
  function pwChecks(v) {
    return {
      length: v.length >= 8,
      letter: /[A-Za-z]/.test(v),
      digit: /\d/.test(v),
      symbol: /[!-/:-@[-`{-~]/.test(v),
    };
  }
  el('r-password').addEventListener('input', (e) => {
    const c = pwChecks(e.target.value);
    document.querySelectorAll('#pw-rules [data-rule]').forEach((li) => {
      li.classList.toggle('ok', c[li.dataset.rule]);
    });
  });

  function setFieldError(form, name, msg) {
    const field = form.querySelector(`[data-f="${name}"]`);
    if (!field) { KP.toast(msg, 'error'); return; }
    const p = field.querySelector('.field-err');
    if (p) p.textContent = msg || '';
    field.classList.toggle('has-err', !!msg);
  }
  function clearErrors(form) {
    form.querySelectorAll('.field-err').forEach((p) => { p.textContent = ''; });
    form.querySelectorAll('.field').forEach((f) => f.classList.remove('has-err'));
  }

  // ---------- Masuk ----------
  el('form-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(el('form-login'));
    const btn = el('btn-login');
    btn.disabled = true;
    btn.textContent = 'Memproses…';
    try {
      await KP.api('/auth/login', { method: 'POST', body: { email: el('l-email').value, password: el('l-password').value } });
      window.location.href = '/dashboard';
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Masuk';
      KP.toast(err.message, 'error');
    }
  });

  // ---------- Daftar ----------
  el('form-register').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(el('form-register'));
    const btn = el('btn-register');
    btn.disabled = true;
    btn.textContent = 'Membuat akun…';
    try {
      await KP.api('/auth/register', {
        method: 'POST',
        body: {
          name: el('r-name').value,
          email: el('r-email').value,
          password: el('r-password').value,
          confirm: el('r-confirm').value,
          agree: el('r-agree').checked,
        },
      });
      window.location.href = '/dashboard';
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Buat Akun';
      const fields = err.data && err.data.error && err.data.error.fields;
      if (fields) {
        Object.keys(fields).forEach((k) => setFieldError(el('form-register'), k, fields[k]));
        KP.toast('Periksa kembali isian kamu.', 'error');
      } else {
        KP.toast(err.message, 'error');
      }
    }
  });
})();
