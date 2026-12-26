document.addEventListener('DOMContentLoaded', () => {
  const $ = s => document.querySelector(s);
  const form = $('#loginForm');
  const user = $('#username');
  const pass = $('#password');
  const btn = $('#loginBtn');
  const alertBox = $('#loginAlert');
  const alertText = $('#loginAlertText');

  const logo = new Image();
  logo.onload = () => document.querySelectorAll('.brand-mark').forEach(m => { m.style.backgroundImage = 'url(/img/logo.png)'; m.classList.add('has-logo'); });
  logo.src = '/img/logo.png';

  // Enfoca el usuario solo con ratón: en táctiles el teclado taparía la pantalla al entrar
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) user?.focus();

  const toggle = $('#togglePassword');
  toggle?.addEventListener('click', () => {
    const show = pass.type === 'password';
    pass.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', String(show));
    toggle.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña');
    pass.focus();
  });

  const showError = msg => {
    alertText.textContent = msg;
    alertBox.hidden = false;
    form.classList.remove('is-error', 'shake');
    void form.offsetWidth; // reinicia la animación
    form.classList.add('shake');
  };
  [user, pass].forEach(input => input.addEventListener('input', () => input.parentElement.classList.remove('invalid')));

  form?.addEventListener('submit', e => {
    const missing = [user, pass].filter(i => !i.value.trim());
    if (missing.length) {
      e.preventDefault();
      missing.forEach(i => i.parentElement.classList.add('invalid'));
      showError(missing.length === 2 ? 'Ingresa tu usuario y contraseña.' : (missing[0] === user ? 'Ingresa tu usuario.' : 'Ingresa tu contraseña.'));
      missing[0].focus();
      return;
    }
    btn.disabled = true;
    btn.innerHTML = '<span class="lg-spin"></span><span>Verificando…</span>';
  });

  window.addEventListener('pageshow', e => {
    if (e.persisted && btn) { btn.disabled = false; btn.innerHTML = '<span>Iniciar sesión</span>'; }
  });

  // Aviso de sesión cerrada
  const toast = $('#logoutToast');
  if (toast) {
    const hide = () => { toast.classList.add('hide'); setTimeout(() => toast.remove(), 320); };
    $('#toastClose')?.addEventListener('click', hide);
    setTimeout(hide, 4500);
    // Limpia ?salio=1 de la URL para que el aviso no reaparezca al recargar
    if (window.history.replaceState) window.history.replaceState({}, '', '/login');
  }
});