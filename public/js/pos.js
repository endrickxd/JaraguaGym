document.addEventListener('DOMContentLoaded', () => {
  const grid = document.getElementById('posGrid');
  if (!grid) return;
  const tiles = Array.from(grid.querySelectorAll('.pos-tile'));
  const linesEl = document.getElementById('cartLines');
  const emptyEl = document.getElementById('cartEmpty');
  const totalEl = document.getElementById('cartTotal');
  const countEl = document.getElementById('cartCount');
  const itemsInput = document.getElementById('cartItems');
  const submit = document.getElementById('cartSubmit');
  const search = document.getElementById('posSearch');
  const noMatch = document.getElementById('posNoMatch');
  const chips = Array.from(document.querySelectorAll('.pos-chip'));
  const cart = new Map();
  let category = '';

  const money = n => 'RD$' + Number(n).toLocaleString('es-DO');
  const info = tile => ({ id: Number(tile.dataset.id), name: tile.dataset.name, price: Number(tile.dataset.price), stock: Number(tile.dataset.stock) });
  const byId = new Map(tiles.map(t => [Number(t.dataset.id), t]));

  const warn = message => {
    if (window.jgAlert) window.jgAlert('Stock insuficiente', [message], null, 'warn');
  };

  const setQty = (id, qty) => {
    const tile = byId.get(id);
    if (!tile) return;
    const p = info(tile);
    if (qty > p.stock) {
      warn('Solo quedan ' + p.stock + ' unidades de ' + p.name + '.');
      qty = p.stock;
    }
    if (qty <= 0) cart.delete(id);
    else cart.set(id, qty);
    render();
  };

  const button = (label, cls, handler, title) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    b.title = title;
    b.setAttribute('aria-label', title);
    b.addEventListener('click', handler);
    return b;
  };

  const render = () => {
    linesEl.textContent = '';
    let total = 0;
    let units = 0;
    cart.forEach((qty, id) => {
      const p = info(byId.get(id));
      total += p.price * qty;
      units += qty;
      const li = document.createElement('li');
      li.className = 'pos-line';
      const name = document.createElement('div');
      name.className = 'pos-line-name';
      const strong = document.createElement('b');
      strong.textContent = p.name;
      const small = document.createElement('small');
      small.textContent = money(p.price) + ' c/u';
      name.append(strong, small);
      const ctrl = document.createElement('div');
      ctrl.className = 'pos-line-ctrl';
      const q = document.createElement('span');
      q.textContent = qty;
      ctrl.append(
        button('−', 'pos-step', () => setQty(id, qty - 1), 'Quitar una unidad'),
        q,
        button('+', 'pos-step', () => setQty(id, qty + 1), 'Agregar una unidad')
      );
      const sub = document.createElement('div');
      sub.className = 'pos-line-sub';
      sub.textContent = money(p.price * qty);
      const rm = button('×', 'pos-remove', () => setQty(id, 0), 'Quitar del carrito');
      li.append(name, ctrl, sub, rm);
      linesEl.appendChild(li);
    });
    tiles.forEach(t => {
      const qty = cart.get(Number(t.dataset.id)) || 0;
      const badge = t.querySelector('.pos-tile-qty');
      badge.hidden = qty === 0;
      badge.textContent = qty;
      t.classList.toggle('is-selected', qty > 0);
    });
    totalEl.textContent = money(total);
    countEl.textContent = units ? units + (units === 1 ? ' unidad' : ' unidades') + ' · ' + cart.size + (cart.size === 1 ? ' producto' : ' productos') : 'Sin productos';
    emptyEl.hidden = cart.size > 0;
    submit.disabled = cart.size === 0;
    itemsInput.value = JSON.stringify(Array.from(cart, ([id, qty]) => ({ id, qty })));
  };

  const applyFilter = () => {
    const term = search.value.trim().toLowerCase();
    let visible = 0;
    tiles.forEach(t => {
      const ok = (!category || t.dataset.cat === category) && (!term || (t.dataset.name + ' ' + t.dataset.cat).toLowerCase().includes(term));
      t.hidden = !ok;
      if (ok) visible++;
    });
    noMatch.hidden = visible > 0 || tiles.length === 0;
  };

  tiles.forEach(t => t.addEventListener('click', () => {
    const id = Number(t.dataset.id);
    setQty(id, (cart.get(id) || 0) + 1);
  }));
  chips.forEach(c => c.addEventListener('click', () => {
    chips.forEach(x => x.classList.toggle('is-active', x === c));
    category = c.dataset.cat;
    applyFilter();
  }));
  search.addEventListener('input', applyFilter);
  document.getElementById('cartClear').addEventListener('click', () => { cart.clear(); render(); });
  document.getElementById('posForm').addEventListener('submit', e => {
    if (!cart.size) e.preventDefault();
  });
  render();
});