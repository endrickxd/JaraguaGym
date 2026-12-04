document.addEventListener('DOMContentLoaded', () => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const money = n => new Intl.NumberFormat('es-DO', { style: 'currency', currency: 'DOP', maximumFractionDigits: 0 }).format(n);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nativeSubmit = form => HTMLFormElement.prototype.submit.call(form);
  const root = document.documentElement;
  const desktop = window.matchMedia('(min-width: 992px)');
  const setCollapsed = value => {
    root.classList.toggle('sb-collapsed', value);
    try { localStorage.setItem('jg-sb', value ? '1' : '0'); } catch (e) { /* sin almacenamiento */ }
  };
  const toggleSidebar = () => {
    if (desktop.matches) setCollapsed(!root.classList.contains('sb-collapsed'));
    else document.body.classList.toggle('sidebar-open');
  };
  setTimeout(() => root.classList.add('sb-anim'), 60); // activa las transiciones después de la primera pintura
  $('#sidebarToggle')?.addEventListener('click', toggleSidebar);
  $('#sbToggle')?.addEventListener('click', toggleSidebar);
  $('#sidebarBackdrop')?.addEventListener('click', () => document.body.classList.remove('sidebar-open'));
  $$('#sidebar .sb-link, #sidebar .sb-me').forEach(a => a.addEventListener('click', () => document.body.classList.remove('sidebar-open')));

  if (window.bootstrap?.Tooltip) $$('[data-bs-toggle="tooltip"]').forEach(el => new bootstrap.Tooltip(el));

  let activeModal = null;
  let lastFocus = null;
  const focusables = el => $$('button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', el);

  const openModal = el => {
    if (!el) return;
    lastFocus = document.activeElement;
    activeModal = el;
    el.hidden = false;
    document.body.classList.add('modal-lock');
    requestAnimationFrame(() => {
      el.classList.add('is-open');
      ($('[data-modal-close]', el) || $('.jg-dialog', el)).focus();
    });
  };
  const closeModal = el => {
    if (!el) return;
    el.classList.remove('is-open');
    document.body.classList.remove('modal-lock');
    activeModal = null;
    setTimeout(() => { if (!el.classList.contains('is-open')) el.hidden = true; }, 220);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  };

  $$('.jg-overlay').forEach(overlay => {
    overlay.addEventListener('click', e => { if (e.target === overlay || e.target.closest('[data-modal-close]')) closeModal(overlay); });
  });
  document.addEventListener('keydown', e => {
    if (!activeModal) return;
    if (e.key === 'Escape') { closeModal(activeModal); return; }
    if (e.key === 'Tab') {
      const items = focusables(activeModal);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  const logoutForm = $('form[data-logout]');
  const logoutModal = $('#logoutModal');
  const logoutConfirm = $('#logoutConfirm');
  if (logoutForm && logoutModal && logoutConfirm) {
    const idleHtml = logoutConfirm.innerHTML;
    logoutForm.addEventListener('submit', e => { e.preventDefault(); openModal(logoutModal); });
    logoutConfirm.addEventListener('click', () => {
      logoutConfirm.disabled = true;
      logoutConfirm.innerHTML = '<span class="jg-spin"></span> Cerrando sesión…';
      nativeSubmit(logoutForm);
    });
    window.addEventListener('pageshow', e => {
      if (!e.persisted) return;
      logoutConfirm.disabled = false;
      logoutConfirm.innerHTML = idleHtml;
      closeModal(logoutModal);
    });
  }

  const confirmModal = $('#confirmModal');
  const confirmAccept = $('#confirmAccept');
  let pendingForm = null;
  if (confirmModal && confirmAccept) {
    $$('form[data-confirm]').forEach(form => form.addEventListener('submit', e => {
      e.preventDefault();
      pendingForm = form;
      $('#confirmMessage').textContent = form.dataset.confirm;
      openModal(confirmModal);
    }));
    confirmAccept.addEventListener('click', () => {
      if (!pendingForm) return;
      const form = pendingForm;
      pendingForm = null;
      confirmAccept.disabled = true;
      confirmAccept.innerHTML = '<span class="jg-spin"></span> Procesando…';
      nativeSubmit(form);
    });
  }

  const busy = form => {
    const btn = $('button[type="submit"], button:not([type])', form);
    if (!btn || btn.dataset.loading) return;
    btn.dataset.loading = '1';
    btn.dataset.html = btn.innerHTML;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>' + (btn.dataset.loadingText || 'Procesando…');
    setTimeout(() => { btn.disabled = true; }, 0);
  };
  $$('form:not([data-confirm]):not([data-logout])').forEach(form => form.addEventListener('submit', () => busy(form)));
  window.addEventListener('pageshow', e => {
    if (!e.persisted) return;
    $$('button[data-loading]').forEach(b => { b.innerHTML = b.dataset.html; b.disabled = false; delete b.dataset.loading; });
  });

  $$('[data-toggle-password]').forEach(btn => btn.addEventListener('click', () => {
    const input = $(btn.dataset.togglePassword);
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.innerHTML = `<i class="bi bi-eye${show ? '-slash' : ''}"></i>`;
  }));

  $$('[data-table-filter]').forEach(input => input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    $$(`${input.dataset.tableFilter} tbody tr`).forEach(tr => { tr.hidden = q && !tr.textContent.toLowerCase().includes(q); });
  }));

  $$('[data-count]').forEach(el => {
    const end = Number(el.dataset.count) || 0;
    const currency = el.hasAttribute('data-currency');
    if (reduceMotion) return;
    const t0 = performance.now();
    const dur = 900;
    const tick = t => {
      const p = Math.min((t - t0) / dur, 1);
      const v = Math.round(end * (1 - Math.pow(1 - p, 3)));
      el.textContent = currency ? money(v) : v;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  // ---------- WhatsApp: el botón se activa cuando el teléfono es válido ----------
  const phoneDigits = raw => {
    let d = String(raw || '').replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (d.length === 10) d = '1' + d;
    return d.length >= 8 && d.length <= 15 ? d : null;
  };
  $$('[data-wa-input]').forEach(input => {
    const link = $(input.dataset.waInput);
    if (!link) return;
    const nameInput = input.dataset.waName ? $(input.dataset.waName) : null;
    const update = () => {
      const digits = phoneDigits(input.value);
      if (!digits) {
        link.removeAttribute('href');
        link.classList.add('disabled');
        link.setAttribute('aria-disabled', 'true');
        return;
      }
      const name = nameInput && nameInput.value.trim() ? ' ' + nameInput.value.trim() : '';
      link.href = 'https://wa.me/' + digits + '?text=' + encodeURIComponent('Hola' + name + ', te saludamos desde Jaragua Gym.');
      link.classList.remove('disabled');
      link.removeAttribute('aria-disabled');
    };
    input.addEventListener('input', update);
    nameInput?.addEventListener('input', update);
    update();
  });

  $('#printReceipt')?.addEventListener('click', () => window.print());

  const customer = $('#customerSelect');
  const preview = $('#amountPreview');
  if (customer && preview) {
    const update = () => {
      const option = customer.selectedOptions[0];
      if (!option || !option.value) {
        preview.innerHTML = '<i class="bi bi-tag"></i> Selecciona un cliente para ver el monto';
        return;
      }
      const monthly = option.dataset.type === 'monthly';
      preview.innerHTML = `<i class="bi bi-tag-fill"></i> Total a cobrar: RD$${monthly ? '800' : '75'} · ${monthly ? 'Mensualidad' : 'Pase diario'}`;
    };
    customer.addEventListener('change', update);
    update();
  }
});