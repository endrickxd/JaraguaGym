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
    try { localStorage.setItem('jg-sb', value ? '1' : '0'); } catch (e) {}
  };
  const toggleSidebar = () => {
    if (desktop.matches) setCollapsed(!root.classList.contains('sb-collapsed'));
    else document.body.classList.toggle('sidebar-open');
  };
  setTimeout(() => root.classList.add('sb-anim'), 60);
  $('#sidebarToggle')?.addEventListener('click', toggleSidebar);
  $('#sbToggle')?.addEventListener('click', toggleSidebar);
  $('#sidebarBackdrop')?.addEventListener('click', () => document.body.classList.remove('sidebar-open'));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') document.body.classList.remove('sidebar-open'); });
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

  const alertModal = document.createElement('div');
  alertModal.className = 'jg-overlay';
  alertModal.id = 'alertModal';
  alertModal.hidden = true;
  alertModal.setAttribute('role', 'alertdialog');
  alertModal.setAttribute('aria-modal', 'true');
  alertModal.setAttribute('aria-labelledby', 'alertTitle');
  alertModal.innerHTML = '<div class="jg-dialog" tabindex="-1">' +
    '<div class="jg-icon warn" id="alertIcon"><i class="bi bi-exclamation-triangle"></i></div>' +
    '<h5 id="alertTitle"></h5><div class="jg-msg"></div>' +
    '<div class="jg-actions"><button type="button" class="jg-btn jg-btn-primary" data-modal-close>Entendido</button></div></div>';
  document.body.appendChild(alertModal);
  const kinds = {
    error: { cls: 'danger', icon: 'bi-x-octagon' },
    warn: { cls: 'warn', icon: 'bi-exclamation-triangle' },
    success: { cls: 'ok', icon: 'bi-check2-circle' }
  };
  const showAlert = (title, messages, returnFocusTo, kind) => {
    const k = kinds[kind] || kinds.warn;
    const icon = $('#alertIcon', alertModal);
    icon.className = 'jg-icon ' + k.cls;
    icon.innerHTML = '<i class="bi ' + k.icon + '"></i>';
    $('#alertTitle', alertModal).textContent = title;
    const box = $('.jg-msg', alertModal);
    box.textContent = '';
    if (messages.length === 1) {
      box.textContent = messages[0];
    } else {
      const ul = document.createElement('ul');
      ul.className = 'jg-list';
      messages.forEach(m => { const li = document.createElement('li'); li.textContent = m; ul.appendChild(li); });
      box.appendChild(ul);
    }
    openModal(alertModal);
    if (returnFocusTo) lastFocus = returnFocusTo;
  };
  window.jgAlert = showAlert;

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

  const letters = t => (t.match(/\p{L}/gu) || []).length;
  const phoneDigits = raw => {
    const text = String(raw || '').trim();
    if (!text || !/^\+?[\d\s().-]+$/.test(text)) return null;
    let d = text.replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (d.length === 10) return /^(809|829|849)\d{7}$/.test(d) ? '1' + d : null;
    return d.length >= 11 && d.length <= 15 && !d.startsWith('0') ? d : null;
  };
  const rules = {
    name: v => v.length >= 2 && v.length <= 70 && letters(v) >= 2 && /^[\p{L}][\p{L}'’.\- ]*$/u.test(v)
      ? null : 'escribe solo letras (sin números ni símbolos).',
    address: v => v.length >= 5 && v.length <= 180 && letters(v) >= 3 && /^[\p{L}\p{N} .,#°º\/()'’-]+$/u.test(v) && !/www\.|https?/i.test(v)
      ? null : 'escribe una dirección válida (barrio, calle o sector), sin enlaces ni símbolos.',
    label: v => v.length >= 2 && v.length <= 80 && letters(v) >= 2 && /^[\p{L}\p{N} .,'’%&()\/+-]+$/u.test(v)
      ? null : 'debe tener letras y no puede ser solo números o símbolos.',
    phone: (v) => phoneDigits(v) ? null : 'ingresa un número de teléfono válido. Ejemplo: 809 555 1234.',
    int: (v, el) => {
      const min = Number(el.dataset.min || 0), max = Number(el.dataset.max || 1e9);
      return /^\d+$/.test(v) && Number(v) >= min && Number(v) <= max ? null : `ingresa un número entero entre ${min} y ${max}.`;
    }
  };
  const checkField = el => {
    const v = el.value.replace(/\s+/g, ' ').trim();
    const label = el.dataset.label || 'Campo';
    if (!v) return el.dataset.rule === 'phone' ? 'Teléfono: ingresa un número de teléfono válido. Ejemplo: 809 555 1234.' : `${label}: este campo es obligatorio.`;
    const problem = rules[el.dataset.rule]?.(v, el);
    return problem ? `${label}: ${problem}` : null;
  };
  const filters = { digits: /\D/g, name: /[^\p{L}'’.\- ]/gu };
  $$('[data-only]').forEach(input => input.addEventListener('input', () => {
    const clean = input.value.replace(filters[input.dataset.only], '');
    if (clean !== input.value) input.value = clean;
  }));
  $$('[data-rule]').forEach(input => input.addEventListener('input', () => input.classList.remove('is-invalid')));
  $$('form[data-validate]').forEach(form => form.addEventListener('submit', e => {
    const errors = [];
    let first = null;
    $$('[data-rule]', form).forEach(input => {
      const message = checkField(input);
      input.classList.toggle('is-invalid', !!message);
      if (message) { errors.push(message); first = first || input; }
    });
    if (!errors.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    showAlert(errors.length === 1 && first.dataset.rule === 'phone' ? 'Teléfono no válido' : 'Revisa los datos', errors, first);
  }));

  const flash = $('[data-flash]');
  if (flash) {
    const type = flash.dataset.flashType === 'success' ? 'success' : 'error';
    const title = type === 'success' ? 'Listo' : 'No se pudo completar';
    setTimeout(() => showAlert(title, [flash.dataset.flash], null, type), 80);
  }

  $$('[data-diff-expected]').forEach(input => {
    const out = $(input.dataset.diffOut);
    const note = $(input.dataset.diffNote);
    const fmt = n => 'RD$' + Math.abs(n).toLocaleString('es-DO');
    const update = () => {
      if (!out) return;
      if (input.value === '' || !/^\d+$/.test(input.value)) {
        out.textContent = 'Ingresa el efectivo contado';
        out.className = 'diff-box';
        if (note) note.required = false;
        return;
      }
      const diff = Number(input.value) - Number(input.dataset.diffExpected);
      if (diff === 0) { out.textContent = 'Cuadra exacto'; out.className = 'diff-box ok'; }
      else if (diff > 0) { out.textContent = 'Sobrante de ' + fmt(diff); out.className = 'diff-box warn'; }
      else { out.textContent = 'Faltante de ' + fmt(diff); out.className = 'diff-box bad'; }
      if (note) note.required = diff !== 0;
    };
    input.addEventListener('input', update);
    update();
  });

  const busy = form => {
    const btn = $('button[type="submit"], button:not([type])', form);
    if (!btn || btn.dataset.loading) return;
    btn.dataset.loading = '1';
    btn.dataset.html = btn.innerHTML;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>' + (btn.dataset.loadingText || 'Procesando…');
    setTimeout(() => { btn.disabled = true; }, 0);
  };
  $$('form:not([data-confirm]):not([data-logout]):not([data-download])').forEach(form => form.addEventListener('submit', () => busy(form)));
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
    const balanceOption = $('#methodSelect option[value="balance"]');
    const update = () => {
      const option = customer.selectedOptions[0];
      if (!option || !option.value) {
        preview.innerHTML = '<i class="bi bi-tag"></i> Selecciona un cliente para ver el monto';
        if (balanceOption) { balanceOption.disabled = true; balanceOption.textContent = 'Saldo del cliente'; }
        return;
      }
      const monthly = option.dataset.type === 'monthly';
      const amount = monthly ? 800 : 75;
      const balance = Number(option.dataset.balance || 0);
      preview.innerHTML = `<i class="bi bi-tag-fill"></i> Total a cobrar: RD$${amount} · ${monthly ? 'Mensualidad' : 'Pase diario'}`;
      if (balanceOption) {
        balanceOption.disabled = balance < amount;
        balanceOption.textContent = 'Saldo del cliente (RD$' + balance.toLocaleString('es-DO') + ')';
        if (balanceOption.disabled && balanceOption.selected) $('#methodSelect').value = 'cash';
      }
    };
    customer.addEventListener('change', update);
    update();
  }
});