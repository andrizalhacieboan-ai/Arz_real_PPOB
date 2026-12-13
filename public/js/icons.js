'use strict';
//  — kumpulan ikon SVG inline (stroke 1.8, 24x24, currentColor).
(function () {
  const S = (inner, extra) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra || ''}>${inner}</svg>`;

  window.KP_ICONS = {
    home: S('<path d="M4 10.7 12 4l8 6.7V19a2 2 0 0 1-2 2h-3.6v-5.6h-4.8V21H6a2 2 0 0 1-2-2z"/>'),
    history: S('<path d="M3.6 8.5A9 9 0 1 1 3 12"/><path d="M3 3.8v4.7h4.7"/><path d="M12 7.5V12l3.1 1.9"/>'),
    wallet: S('<path d="M16.5 6V4.8A1.8 1.8 0 0 0 14.7 3H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2z"/><path d="M3 6h15"/><circle cx="16.2" cy="13.5" r="1.15" fill="currentColor" stroke="none"/>'),
    plus: S('<path d="M12 5v14M5 12h14"/>'),
    user: S('<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.9-3.4 3.6-5.3 7-5.3s6.1 1.9 7 5.3"/>'),
    bell: S('<path d="M6 10a6 6 0 1 1 12 0c0 3.9 1.2 5.3 1.8 6H4.2c.6-.7 1.8-2.1 1.8-6z"/><path d="M10 19.3a2.3 2.3 0 0 0 4 0"/>'),
    search: S('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'),
    signal: S('<path d="M5 18.5v-2.6"/><path d="M9.7 18.5v-6"/><path d="M14.3 18.5v-9.4"/><path d="M19 18.5V6"/>'),
    globe: S('<circle cx="12" cy="12" r="8.2"/><ellipse cx="12" cy="12" rx="3.4" ry="8.2"/><path d="M3.8 12h16.4"/>'),
    plug: S('<path d="M9 3.2V8M15 3.2V8"/><path d="M7 8h10v2.6a5 5 0 0 1-10 0z"/><path d="M12 15.8v5"/>'),
    gamepad: S('<rect x="2.8" y="8" width="18.4" height="9.2" rx="4.6"/><path d="M7.3 11v3.4M5.6 12.7h3.4"/><circle cx="15.6" cy="11.6" r="1" fill="currentColor" stroke="none"/><circle cx="17.9" cy="13.8" r="1" fill="currentColor" stroke="none"/>'),
    phone: S('<rect x="7" y="2.8" width="10" height="18.4" rx="2.6"/><path d="M10.8 18.6h2.4"/>'),
    tv: S('<rect x="3" y="4.8" width="18" height="12.4" rx="2"/><path d="M12 17.2v3.4M8.5 20.6h7"/>'),
    ticket: S('<path d="M4 7.5h16v3.1a1.9 1.9 0 0 0 0 3.8v3.1H4v-3.1a1.9 1.9 0 0 0 0-3.8z"/><path d="M9.5 7.5v10" stroke-dasharray="2.2 2.2"/>'),
    shield: S('<path d="M12 3.2 19 6v5.3c0 4.4-2.9 7.5-7 9.5-4.1-2-7-5.1-7-9.5V6z"/><path d="m9.3 11.7 2 2 3.6-3.8"/>'),
    drop: S('<path d="M12 3.4c3.6 4.2 5.8 7 5.8 10a5.8 5.8 0 0 1-11.6 0c0-3 2.2-5.8 5.8-10z"/>'),
    wifi: S('<path d="M4.5 9.9a11 11 0 0 1 15 0"/><path d="M7.3 13.1a7 7 0 0 1 9.4 0"/><path d="M10.2 16.3a3 3 0 0 1 3.6 0"/><circle cx="12" cy="19.2" r="1" fill="currentColor" stroke="none"/>'),
    bank: S('<path d="M3.5 9.5 12 4l8.5 5.5"/><path d="M5.4 10.5v7M9.8 10.5v7M14.2 10.5v7M18.6 10.5v7"/><path d="M4 19.5h16"/>'),
    calendar: S('<rect x="4" y="5.4" width="16" height="15.2" rx="2.4"/><path d="M8 3.4v4M16 3.4v4M4 10.6h16"/>'),
    flame: S('<path d="M12 3.5c3 3.6 5.2 6.5 5.2 9.7a5.4 5.4 0 0 1-10.8.1c0-2 .9-4 2.6-5.8.4 1.3 1.3 2 2.5 2.2-.4-2.1-.1-4.1.5-6.2z"/>'),
    building: S('<rect x="5.5" y="3.6" width="13" height="16.8" rx="1.4"/><path d="M9 7.4h2M13 7.4h2M9 11h2M13 11h2M9 14.6h2M13 14.6h2"/><path d="M10.8 20.4v-3h2.4v3"/>'),
    card: S('<rect x="3" y="5.4" width="18" height="13.2" rx="2.4"/><path d="M3 10h18M7 14.8h4"/>'),
    qr: S('<rect x="4" y="4" width="6.4" height="6.4" rx="1"/><rect x="13.6" y="4" width="6.4" height="6.4" rx="1"/><rect x="4" y="13.6" width="6.4" height="6.4" rx="1"/><path d="M13.8 14v6.2M20 14v6.2M16.9 17.1v3.1"/>'),
    clock: S('<circle cx="12" cy="12" r="8.2"/><path d="M12 7.4V12l3 1.8"/>'),
    arrowLeft: S('<path d="M19 12H5"/><path d="m11 5.5-6.5 6.5 6.5 6.5"/>'),
    chevronRight: S('<path d="m9.5 6 6 6-6 6"/>'),
    chevronDown: S('<path d="m6 9.5 6 6 6-6"/>'),
    close: S('<path d="m6 6 12 12M18 6 6 18"/>'),
    copy: S('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5.5 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v.5"/>'),
    check: S('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
    success: S('<circle cx="12" cy="12" r="8.2"/><path d="m8.5 12.3 2.4 2.4 4.8-5"/>'),
    eye: S('<path d="M2.8 12S6.5 5.8 12 5.8 21.2 12 21.2 12 17.5 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.8"/>'),
    eyeOff: S('<path d="M2.8 12S6.5 5.8 12 5.8c1.6 0 3 .4 4.3 1M21.2 12s-3.7 6.2-9.2 6.2c-1.6 0-3-.4-4.3-1"/><path d="m4 4 16 16"/>'),
    logout: S('<path d="M9.5 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3.5"/><path d="m14 8 4 4-4 4M18 12H9.5"/>'),
    trash: S('<path d="M4.5 7h15"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7"/><path d="m6.5 7.5.9 12a1.6 1.6 0 0 0 1.6 1.5h6a1.6 1.6 0 0 0 1.6-1.5l.9-12"/><path d="M10 11v6M14 11v6"/>'),
    edit: S('<path d="M4 20h4.5L20 8.5a2.1 2.1 0 0 0-3-3L5.5 17z"/><path d="m13.5 7 3.5 3.5"/>'),
    headset: S('<path d="M4.5 13.5a7.5 7.5 0 0 1 15 0"/><rect x="3.5" y="13" width="4.2" height="6.2" rx="1.8"/><rect x="16.3" y="13" width="4.2" height="6.2" rx="1.8"/><path d="M19.5 19.2v.6a2.4 2.4 0 0 1-2.4 2.4h-3.6"/>'),
    megaphone: S('<path d="M3.5 10.6v3a1.5 1.5 0 0 0 1.5 1.5h2l7 4V5.1l-7 4H5a1.5 1.5 0 0 0-1.5 1.5z"/><path d="M17 9.3c1.6.7 2.6 1.7 2.6 2.7s-1 2-2.6 2.7"/>'),
    info: S('<circle cx="12" cy="12" r="8.2"/><path d="M12 11.2v4.6"/><circle cx="12" cy="8" r="1" fill="currentColor" stroke="none"/>'),
    warning: S('<path d="M12 4 21 19.5H3z"/><path d="M12 10.2v4"/><circle cx="12" cy="16.8" r=".9" fill="currentColor" stroke="none"/>'),
    laptop: S('<rect x="4.5" y="5" width="15" height="10.6" rx="1.6"/><path d="M2.8 19h18.4"/>'),
    refresh: S('<path d="M20.4 12a8.4 8.4 0 1 1-2.9-6.4"/><path d="M20.6 3.6V8.4h-4.8"/>'),
    lock: S('<rect x="5.5" y="10.4" width="13" height="9.6" rx="2.4"/><path d="M8.5 10.4V8a3.5 3.5 0 0 1 7 0v2.4"/>'),
    mail: S('<rect x="3.5" y="5.4" width="17" height="13.2" rx="2.4"/><path d="m4.5 7.6 7.5 5.4 7.5-5.4"/>'),
    doc: S('<path d="M6 3.6h7.6l4.4 4.4v12.4H6z"/><path d="M13.6 3.6V8H18"/><path d="M9 12.4h6M9 15.8h6"/>'),
    star: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 3.6 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4L4.2 9.3l5.4-.8z"/></svg>`,
    bolt: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.2 2.4 5.4 13.6h5L9.8 21.6l8.8-11.8h-5.3z"/></svg>`,
    google: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.2c0-.7-.06-1.4-.18-2H12v3.9h5.4a4.7 4.7 0 0 1-2 3v2.6h3.3c1.9-1.8 2.9-4.4 2.9-7.5z"/><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.7-2.4l-3.3-2.6c-.9.6-2.1 1-3.4 1a5.9 5.9 0 0 1-5.6-4.1H3v2.6A10 10 0 0 0 12 22z"/><path fill="#FBBC05" d="M6.4 13.9a6 6 0 0 1 0-3.8V7.5H3a10 10 0 0 0 0 9z"/><path fill="#EA4335" d="M12 6a5.4 5.4 0 0 1 3.8 1.5l2.9-2.9A10 10 0 0 0 3 7.5l3.4 2.6A5.9 5.9 0 0 1 12 6z"/></svg>`,
  };

  window.icon = function (name, cls) {
    const svg = window.KP_ICONS[name] || window.KP_ICONS.info;
    return `<span class="ic${cls ? ' ' + cls : ''}">${svg}</span>`;
  };

  // Ganti semua elemen ber-atribut data-ic dengan SVG-nya (halaman statis).
  window.KP = window.KP || {};
  window.KP.hydrateIcons = function (root) {
    (root || document).querySelectorAll('[data-ic]').forEach((el) => {
      if (el.dataset.icDone) return;
      el.dataset.icDone = '1';
      el.innerHTML = window.KP_ICONS[el.dataset.ic] || window.KP_ICONS.info;
    });
  };
  document.addEventListener('DOMContentLoaded', () => window.KP.hydrateIcons());
})();
