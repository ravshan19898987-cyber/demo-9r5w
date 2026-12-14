(() => {
  const tg = window.Telegram && window.Telegram.WebApp;
  const inTg = !!(tg && tg.initData);
  if (tg) { try { tg.ready(); tg.expand(); } catch (e) {} }

  const $app = document.getElementById('app');
  const $modal = document.getElementById('modal');
  const $fb = document.getElementById('fallbackBtn');

  const load = (store, key, def) => { try { return JSON.parse(store.getItem(key)) || def; } catch (e) { return def; } };
  const cart = load(sessionStorage, 'cart', {});
  const form = load(localStorage, 'form', { phone: '', address: '', comment: '' });

  let CATALOG = null;
  const products = {};
  let activeCat = 'all';
  let view = 'shop';
  let openPid = null;

  // ---------- yordamchilar ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) {
      if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const money = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ' + CATALOG.currency;
  const count = () => Object.values(cart).reduce((a, b) => a + b, 0);
  const total = () => Object.entries(cart).reduce((s, [id, q]) => s + products[id].price * q, 0);
  const save = () => sessionStorage.setItem('cart', JSON.stringify(cart));
  const icon = p => p.emoji || (p.catName.split(' ')[0] || '🛍');

  function picture(p, cls) {
    const ph = () => h('div', { class: 'ph', style: p.bg ? 'background:' + p.bg : null, onclick: () => openProduct(p.id) }, icon(p));
    if (!p.photo) return ph();
    const img = h('img', { class: cls || 'pic', src: 'photos/' + p.photo, alt: p.name, loading: 'lazy',
                           onclick: () => openProduct(p.id) });
    img.addEventListener('error', () => img.replaceWith(ph()));
    return img;
  }

  // Mahsulot oynasidagi galereya: video (bo'lsa) → asosiy rasm → qo'shimcha rasmlar. Surib ko'riladi.
  function media(p) {
    const slides = [];
    if (p.video) {
      const v = h('video', { class: 'm', src: 'photos/' + p.video, poster: p.photo ? 'photos/' + p.photo : null,
                             loop: '', playsinline: '', controls: '', preload: 'metadata' });
      v.muted = true;
      v.autoplay = true;
      slides.push(v);
    }
    if (p.photo) slides.push(h('img', { class: 'm', src: 'photos/' + p.photo, alt: p.name }));
    (p.extra || []).forEach(f => slides.push(h('img', { class: 'm', src: 'photos/' + f, alt: p.name, loading: 'lazy' })));
    if (!slides.length) return h('div', { class: 'ph big', style: p.bg ? 'background:' + p.bg : null }, icon(p));
    const strip = h('div', { class: 'strip' }, ...slides);
    if (slides.length === 1) return strip;
    const badge = h('div', { class: 'count' }, `1 / ${slides.length}`);
    strip.addEventListener('scroll', () => {
      badge.textContent = `${Math.round(strip.scrollLeft / strip.clientWidth) + 1} / ${slides.length}`;
    }, { passive: true });
    return h('div', { class: 'gallery' }, strip, badge);
  }

  function stepper(pid) {
    const q = cart[pid] || 0;
    if (!q) return h('div', { class: 'ctl' }, h('button', { class: 'add', onclick: () => change(pid, 1) }, "Savatga"));
    return h('div', { class: 'ctl' }, h('div', { class: 'step' },
      h('button', { onclick: () => change(pid, -1) }, '−'),
      h('span', null, q),
      h('button', { onclick: () => change(pid, 1) }, '+')));
  }

  function change(pid, d) {
    const q = (cart[pid] || 0) + d;
    if (q <= 0) delete cart[pid]; else cart[pid] = Math.min(q, 99);
    save();
    refresh();
  }

  function refresh() {
    const y = window.scrollY;
    if (view === 'shop') renderGrid(); else renderCart();
    if (openPid) renderModal();
    syncButtons();
    window.scrollTo(0, y);
  }

  // ---------- do'kon ko'rinishi ----------
  function renderShop() {
    view = 'shop';
    const heroP = Object.values(products).find(p => p.video);
    let hero = null;
    if (heroP) {
      const v = h('video', { src: 'photos/' + heroP.video, poster: heroP.photo ? 'photos/' + heroP.photo : null,
                             loop: '', playsinline: '', preload: 'auto' });
      v.muted = true; v.autoplay = true;
      hero = h('div', { class: 'hero' }, v, h('div', { class: 'shade' }),
        h('div', { class: 'txt' }, h('small', null, 'Yangi kolleksiya'), h('b', null, 'Turkiyadan kiyimlar'),
          h('button', { onclick: () => document.getElementById('chips').scrollIntoView({ behavior: 'smooth' }) }, "Ko'rish")));
    }
    if (!hero && CATALOG.banner) {
      hero = h('div', { class: 'hero plain' },
        h('div', { class: 'txt' }, h('small', null, CATALOG.banner.small), h('b', null, CATALOG.banner.title),
          h('button', { onclick: () => document.getElementById('chips').scrollIntoView({ behavior: 'smooth' }) }, "Xarid qilish")));
    }
    $app.replaceChildren(
      h('div', { class: 'head' }, h('span', { class: 'sp' }), h('h1', null, CATALOG.shop_name.replace(/[^\p{L}\p{N}\s']/gu, '').trim()),
        h('button', { class: 'bag', id: 'bagBtn', onclick: () => { if (count()) showCart(); } }, 'Savat (' + count() + ')')),
      hero,
      h('div', { class: 'chips', id: 'chips' }),
      h('div', { class: 'grid', id: 'grid' })
    );
    renderChips();
    renderGrid();
    syncButtons();
  }

  function renderChips() {
    const box = document.getElementById('chips');
    const left = box.scrollLeft;
    const mk = (id, name) => h('button', { class: 'chip' + (activeCat === id ? ' on' : ''),
      onclick: () => { activeCat = id; renderChips(); renderGrid(); } }, name);
    const clean = s => s.replace(/^[^\p{L}\p{N}]+/u, '').trim();
    box.replaceChildren(mk('all', 'Hammasi'), ...CATALOG.categories.map(c => mk(c.id, clean(c.name))));
    box.scrollLeft = left;
  }

  function renderGrid() {
    const list = Object.values(products).filter(p => activeCat === 'all' || p.catId === activeCat);
    const grid = document.getElementById('grid');
    if (!list.length) { grid.replaceChildren(h('p', { class: 'empty' }, "Bu bo'limda mahsulot yo'q")); return; }
    grid.replaceChildren(...list.map(p => h('div', { class: 'card' },
      h('div', { class: 'pw' }, picture(p),
        p.old_price ? h('span', { class: 'disc' }, '-' + Math.round((1 - p.price / p.old_price) * 100) + '%') : null,
        p.video ? h('span', { class: 'play' }, '▶ video') : null),
      h('div', { class: 'info' },
        h('div', { class: 'name' }, p.name),
        h('div', { class: 'price' + (p.old_price ? ' sale' : '') }, p.old_price ? h('s', { class: 'old' }, money(p.old_price)) : null, money(p.price)),
        stepper(p.id)))));
  }

  // ---------- mahsulot oynasi ----------
  function openProduct(pid) { openPid = pid; renderModal(); }
  function closeModal() { openPid = null; $modal.hidden = true; $modal.replaceChildren(); }
  function renderModal() {
    const p = products[openPid];
    if (!p) return closeModal();
    $modal.hidden = false;
    $modal.onclick = e => { if (e.target === $modal) closeModal(); };
    $modal.replaceChildren(h('div', { class: 'sheet' },
      media(p),
      h('div', { class: 'body' },
        h('h3', null, p.name),
        h('div', { class: 'price' }, p.desc || ''),
        h('div', { class: 'name' }, money(p.price)),
        stepper(p.id),
        h('button', { class: 'link', onclick: closeModal }, 'Yopish'))));
  }

  // ---------- savat ----------
  function showCart() { closeModal(); view = 'cart'; renderCart(); syncButtons(); window.scrollTo(0, 0); }
  function showShop() { renderShop(); window.scrollTo(0, 0); }

  function renderCart() {
    if (!count()) { showShop(); return; }
    const rows = Object.keys(cart).map(id => {
      const p = products[id];
      return h('div', { class: 'row' },
        p.photo ? h('img', { class: 'thumb', src: 'photos/' + p.photo, alt: '' }) : h('div', { class: 'thumb' }, icon(p)),
        h('div', { class: 'mid' }, h('div', { class: 'name' }, p.name), h('div', { class: 'price' }, money(p.price * cart[id]))),
        stepper(id));
    });
    const field = (label, el) => [h('label', null, label), el];
    const bind = (el, key) => { el.value = form[key] || ''; el.addEventListener('input', () => { form[key] = el.value; localStorage.setItem('form', JSON.stringify(form)); }); return el; };
    $app.replaceChildren(h('div', { class: 'cart' },
      h('h2', null, 'Savat'),
      rows,
      h('div', { class: 'total' }, h('span', null, 'Jami'), h('span', null, money(total()))),
      h('div', { class: 'form' },
        field('Telefon raqam', bind(h('input', { type: 'tel', placeholder: '+998 90 123 45 67', autocomplete: 'tel' }), 'phone')),
        field('Manzil', bind(h('textarea', { placeholder: "Shahar, ko'cha, uy" }), 'address')),
        field('Izoh (ixtiyoriy)', bind(h('input', { type: 'text', placeholder: "Masalan: o'lchami M" }), 'comment')),
        h('div', { class: 'err', id: 'err' })),
      h('button', { class: 'link', onclick: showShop }, '← Xaridni davom ettirish')));
  }

  function submit() {
    const err = document.getElementById('err');
    const digits = (form.phone || '').replace(/\D/g, '');
    if (digits.length < 9) { err.textContent = "Telefon raqamni to'g'ri yozing"; return; }
    if ((form.address || '').trim().length < 5) { err.textContent = 'Manzilni batafsilroq yozing'; return; }
    const payload = { v: 1, items: { ...cart }, phone: form.phone.trim(), address: form.address.trim(), comment: (form.comment || '').trim() };
    if (inTg) {
      tg.sendData(JSON.stringify(payload));   // bot qabul qiladi, oyna yopiladi
    } else {
      console.log('Buyurtma (Telegramdan tashqarida sinov):', payload);
      alert('Sinov rejimi: buyurtma Telegramda yuboriladi.\n\n' + JSON.stringify(payload, null, 2));
    }
  }

  // ---------- Telegram tugmalari ----------
  function mainLabel() {
    return view === 'shop' ? `Savat · ${count()} ta · ${money(total())}` : `Buyurtma berish · ${money(total())}`;
  }
  function onMain() { if (view === 'shop') showCart(); else submit(); }
  function syncButtons() {
    const show = count() > 0;
    if (inTg) {
      tg.MainButton.setParams({ text: mainLabel(), is_visible: show });
      if (view === 'cart') tg.BackButton.show(); else tg.BackButton.hide();
    }
    $fb.hidden = inTg || !show;
    if (!$fb.hidden) $fb.textContent = mainLabel();
    const bag = document.getElementById('bagBtn');
    if (bag) bag.textContent = 'Savat (' + count() + ')';
  }
  if (inTg) {
    tg.MainButton.onClick(onMain);
    tg.BackButton.onClick(() => { if (openPid) closeModal(); else showShop(); });
  }
  $fb.addEventListener('click', onMain);

  // ---------- ishga tushirish ----------
  fetch('catalog.json', { cache: 'no-cache' })
    .then(r => r.json())
    .then(data => {
      CATALOG = data;
      document.title = data.shop_name;
      data.categories.forEach(c => c.products.forEach(p => { products[p.id] = { ...p, catId: c.id, catName: c.name }; }));
      for (const id of Object.keys(cart)) if (!products[id]) delete cart[id];
      showShop();
    })
    .catch(() => { $app.replaceChildren(h('p', { class: 'empty' }, "Katalogni yuklab bo'lmadi. Keyinroq urinib ko'ring.")); });
})();
