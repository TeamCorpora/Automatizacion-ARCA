/* Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización. */
/* Conector ARCA core: DOM helpers, API client with session and CSRF, shell, router, status. */
(function () {
  'use strict';
  var App = window.App = { views: {}, order: [], state: { status: null, dummy: null, emitidos: null, params: {}, picked: null }, calls: [], user: null, csrf: null };

  /* ---------- DOM helper ---------- */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v; /* trusted markup only (icons, QR svg, manual) */
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { add(el, x); }); return; }
    el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  App.h = h;
  App.$ = function (s, r) { return (r || document).querySelector(s); };
  App.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  /* ---------- Formatters ---------- */
  App.money = function (n) { return Number(n || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' }); };
  App.fmtCuit = function (c) { c = String(c || '').replace(/\D/g, ''); return c.length === 11 ? c.slice(0, 2) + '-' + c.slice(2, 10) + '-' + c.slice(10) : c; };
  App.dateAr = function (d) { d = String(d || ''); var m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(d); return m ? m[3] + '/' + m[2] + '/' + m[1] : d; };
  App.dateTime = function (iso) { if (!iso) return '—'; var d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }); };
  App.pad = function (n, l) { return String(n).padStart(l, '0'); };
  App.voucherNo = function (pto, n) { return App.pad(pto, 5) + '-' + App.pad(n, 8); };
  App.time = function (d) { d = d || new Date(); return App.pad(d.getHours(), 2) + ':' + App.pad(d.getMinutes(), 2) + ':' + App.pad(d.getSeconds(), 2); };
  App.TIPOS = { 1: 'Factura A', 2: 'Nota de Débito A', 3: 'Nota de Crédito A', 6: 'Factura B', 7: 'Nota de Débito B', 8: 'Nota de Crédito B', 11: 'Factura C', 12: 'Nota de Débito C', 13: 'Nota de Crédito C' };
  App.LETTER = { 1: 'A', 2: 'A', 3: 'A', 6: 'B', 7: 'B', 8: 'B', 11: 'C', 12: 'C', 13: 'C' };
  App.KIND = { 1: 'F', 2: 'ND', 3: 'NC', 6: 'F', 7: 'ND', 8: 'NC', 11: 'F', 12: 'ND', 13: 'NC' };
  App.TYPE_OF = { A: { F: 1, ND: 2, NC: 3 }, B: { F: 6, ND: 7, NC: 8 }, C: { F: 11, ND: 12, NC: 13 } };
  /* ARCA VAT rate ids */
  App.ALICUOTAS = [[5, '21 %', 0.21], [4, '10,5 %', 0.105], [6, '27 %', 0.27], [8, '5 %', 0.05], [9, '2,5 %', 0.025], [3, '0 %', 0]];
  App.alicRate = function (id) { var a = App.ALICUOTAS.filter(function (x) { return x[0] === Number(id); })[0]; return a ? a[2] : 0; };
  App.alicLabel = function (id) { var a = App.ALICUOTAS.filter(function (x) { return x[0] === Number(id); })[0]; return a ? a[1] : ''; };
  App.isRI = function () { return !!(App.state.status && App.state.status.ri); };
  App.issuerTypes = function () { return App.isRI() ? [1, 2, 3, 6, 7, 8] : [11, 12, 13]; };
  function r2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }
  App.r2 = r2;
  /* Same totals the server sends to ARCA: prices are net of VAT for a Responsable Inscripto issuer. */
  App.calcAmounts = function (items, ri) {
    var list = (items || []).filter(function (i) { return i.desc || i.price; });
    if (!ri) { var t = r2(list.reduce(function (a, i) { return a + (Number(i.qty) || 0) * (Number(i.price) || 0); }, 0)); return { neto: t, ivaTotal: 0, total: t, alicuotas: [] }; }
    var g = {};
    list.forEach(function (i) { var id = Number(i.iva || 5); g[id] = (g[id] || 0) + (Number(i.qty) || 0) * (Number(i.price) || 0); });
    var al = Object.keys(g).map(function (id) { var base = r2(g[id]); return { id: Number(id), base: base, importe: r2(base * App.alicRate(id)) }; });
    var neto = r2(al.reduce(function (a, x) { return a + x.base; }, 0)), iva = r2(al.reduce(function (a, x) { return a + x.importe; }, 0));
    return { neto: neto, ivaTotal: iva, total: r2(neto + iva), alicuotas: al };
  };
  App.DOCS = { 80: 'CUIT', 86: 'CUIL', 96: 'DNI', 99: 'Consumidor final' };
  App.initials = function (s) { return String(s || '?').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase() || '?'; };

  /* ---------- Icons ---------- */
  var ICONS = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    invoice: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h7M9 17h5"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    truck: '<path d="M2 6h11v10H2z"/><path d="M13 9h5l4 4v3h-9"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
    sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    code: '<path d="M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14"/>',
    print: '<path d="M7 9V3h10v6"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
    refresh: '<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4v7h-7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
    upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
    download: '<path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14.8c1.9.7 3.1 2.4 3.5 5.2"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
    book: '<path d="M4 4.5A2.5 2.5 0 016.5 2H20v17H6.5A2.5 2.5 0 004 21.5z"/><path d="M4 19.5V4.5M8 7h8M8 11h6"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/>',
    logout: '<path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h11"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>',
    activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>'
  };
  App.icon = function (name) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>'; };
  App.ic = function (name) { return h('span', { html: App.icon(name), style: 'display:inline-flex' }); };

  /* ---------- Toast ---------- */
  var toastT;
  App.toast = function (msg) {
    var old = App.$('.toast'); if (old) old.remove();
    var t = h('div', { class: 'toast', role: 'status' }, msg);
    document.body.appendChild(t);
    clearTimeout(toastT); toastT = setTimeout(function () { t.remove(); }, 3600);
  };

  /* ---------- Modal ---------- */
  App.modal = function (opts) {
    return new Promise(function (resolve) {
      var prevFocus = document.activeElement;
      var wrap = h('div', { class: 'modal-wrap', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'mTitle' });
      function close(v) { wrap.remove(); document.removeEventListener('keydown', onKey); if (prevFocus && prevFocus.focus) prevFocus.focus(); resolve(v); }
      function onKey(e) { if (e.key === 'Escape') close(null); }
      var foot = h('footer');
      (opts.actions || [{ label: 'Cerrar', value: null }]).forEach(function (a) {
        var b = h('button', { class: 'btn' + (a.primary ? ' primary' : '') + (a.danger ? ' danger solid' : ''), type: 'button' }, a.label);
        b.addEventListener('click', async function () {
          if (a.onClick) { b.disabled = true; var r = await a.onClick(); b.disabled = false; if (r === false) return; close(r === undefined ? a.value : r); }
          else close(a.value);
        });
        if (a.disabledUntil) { b.disabled = true; a.disabledUntil(function (ok) { b.disabled = !ok; }); }
        foot.appendChild(b);
      });
      var m = h('div', { class: 'modal' + (opts.prod ? ' prod' : '') }, h('header', null, h('h2', { id: 'mTitle' }, opts.title)), h('div', { class: 'mbody' }, opts.body), foot);
      wrap.appendChild(m);
      wrap.addEventListener('click', function (e) { if (e.target === wrap) close(null); });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(wrap);
      var first = m.querySelector('input, select, textarea, button');
      if (first) first.focus();
    });
  };
  App.banner = function (kind, title, text, extra) { return h('div', { class: 'banner ' + kind }, h('div', null, title ? h('b', null, title) : null, text ? h('span', null, text) : null, extra || null)); };

  /* Confirmation required before every voucher issued in production. Resolves true to continue. */
  App.isProd = function () { return !!(App.state.status && App.state.status.env === 'produccion'); };
  App.confirmProd = function (summary) {
    if (!App.isProd()) return Promise.resolve(true);
    var chk = h('input', { type: 'checkbox', id: 'prodOk', style: 'width:18px;height:18px;min-height:0' });
    return App.modal({
      title: 'Emitir en producción', prod: true,
      body: [h('p', null, 'Estás en el ambiente de producción. El comprobante queda registrado en ARCA con validez fiscal y no se puede borrar: solo se anula con una nota de crédito.'),
        summary ? h('div', { class: 'tablewrap' }, h('table', { class: 'kv' }, h('tbody', null, summary.map(function (r) { return h('tr', null, h('td', { class: 'k' }, r[0]), h('td', null, r[1])); })))) : null,
        h('label', { style: 'display:flex;gap:10px;align-items:center;font-weight:600' }, chk, 'Revisé los datos y quiero emitir con validez fiscal')],
      actions: [{ label: 'Cancelar', value: false }, { label: 'Emitir en producción', danger: true, value: true, disabledUntil: function (set) { chk.addEventListener('change', function () { set(chk.checked); }); } }]
    }).then(function (v) { return v === true; });
  };

  /* ---------- Storage ---------- */
  function load(k, d) { try { var v = sessionStorage.getItem('ca.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { sessionStorage.setItem('ca.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  function pref(k, d) { try { var v = localStorage.getItem('ca.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function setPref(k, v) { try { localStorage.setItem('ca.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  App.load = load; App.save = save; App.pref = pref; App.setPref = setPref;
  App.guide = load('guide', {});
  App.mark = function (k) { if (!App.guide[k]) { App.guide[k] = true; save('guide', App.guide); } };
  App.names = load('names', {});
  App.nameKey = function (tipo, nro) { return (App.state.status ? App.state.status.env : '') + ':' + tipo + '-' + nro; };
  App.rememberName = function (tipo, nro, name) { App.names[App.nameKey(tipo, nro)] = name; save('names', App.names); };
  App.knownName = function (tipo, nro) { return App.names[App.nameKey(tipo, nro)] || ''; };
  App.activity = load('activity', []);
  App.log = function (text) { App.activity.unshift({ t: App.time(), text: text }); App.activity = App.activity.slice(0, 40); save('activity', App.activity); };

  /* ---------- API client ---------- */
  App.call = async function (meta, path, opts) {
    opts = opts || {};
    var headers = Object.assign({ 'X-Requested-With': 'conector-arca' }, opts.headers || {});
    if (App.csrf) headers['X-CSRF-Token'] = App.csrf;
    var t0 = performance.now(), data, status = 0;
    try {
      var r = await fetch(path, Object.assign({}, opts, { headers: headers, credentials: 'same-origin' }));
      status = r.status;
      var txt = await r.text();
      try { data = JSON.parse(txt); }
      catch (pe) { data = { ok: false, error: r.status === 404 ? 'El servidor local es de una versión anterior. Cerrá la app y abrila de nuevo desde el ícono.' : 'El servidor local respondió algo inesperado.' }; }
    } catch (e) {
      data = { ok: false, error: 'No se pudo comunicar con el servidor local. ¿Sigue abierta la app? Si la cerraste, abrila de nuevo desde el ícono.' };
    }
    if (status === 401 && data.code === 'AUTH' && App.user) { App.sessionExpired(); }
    var ms = Math.round(performance.now() - t0);
    if (meta && (data.request || data.response || data.ok === false)) {
      App.calls.unshift({ at: new Date(), svc: meta.svc, op: meta.op, ms: ms, ok: !!data.ok, req: data.request || data.detail || '', res: data.response || data.error || '' });
      App.calls = App.calls.slice(0, 80);
    }
    data._ms = ms; data._status = status;
    return data;
  };
  App.get = function (meta, path, bg) { return App.call(meta, path, bg ? { headers: { 'X-Background': '1' } } : null); };
  App.post = function (meta, path, body) {
    return App.call(meta, path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  };

  App.techBlock = function (req, res) {
    if (!req && !res) return null;
    return h('details', { class: 'tech tech-only' },
      h('summary', null, 'Ver lo que se envió a ARCA y lo que respondió'),
      h('div', { class: 'cols' },
        h('div', null, h('h4', null, 'Pedido (XML)'), h('pre', null, req || '')),
        h('div', null, h('h4', null, 'Respuesta (XML)'), h('pre', null, res || ''))));
  };
  /* Explains configuration errors with a direct link to the settings screen. */
  App.errorBanner = function (r, title) {
    var cfg = r.code === 'NO_CERT' || r.code === 'NO_EMISOR';
    return App.banner(cfg || r.code === 'TA_NOT_CACHED' ? 'warn' : 'bad', title || (cfg ? 'Falta completar la configuración' : 'No se pudo completar la operación'), r.error,
      cfg ? h('div', { class: 'btnrow' }, h('a', { class: 'btn sm', href: '#/configuracion' }, App.ic('gear'), 'Ir a Configuración')) : null);
  };

  /* ---------- Status ---------- */
  App.refreshStatus = async function () {
    if (!App.user) return;
    var results = await Promise.all([App.get(null, '/api/status', true), App.get({ svc: 'WSFE', op: 'FEDummy' }, '/api/fe-dummy', true)]);
    if (results[0].ok) App.state.status = results[0];
    App.state.dummy = results[1];
    renderStatus();
    document.dispatchEvent(new CustomEvent('ca:status'));
  };
  function chip(label, cls, title) { return h('span', { class: 'chip ' + cls, title: title || '' }, h('i'), label); }
  function ticketChip(label, t) {
    if (!t || t.state === 'none') return chip(label, 'wait', 'Todavía no se pidió el ticket de acceso a ARCA');
    if (t.state === 'valid') return chip(label, 'ok', 'Ticket vigente hasta ' + new Date(t.expires).toLocaleString('es-AR'));
    return chip(label, 'bad', 'Ticket vencido: se renueva solo al usarlo');
  }
  function renderStatus() {
    var st = App.state.status, d = App.state.dummy;
    var box = App.$('#chips'); App.clear(box);
    var up = d && d.ok && d.app === 'OK' && d.db === 'OK' && d.auth === 'OK';
    box.appendChild(chip('ARCA ' + (up ? 'en línea' : 'sin respuesta'), up ? 'ok' : 'bad', d && d.ok ? 'App ' + d.app + ' · Base ' + d.db + ' · Autenticación ' + d.auth + ' · ' + d.ms + ' ms' : (d && d.error) || ''));
    if (st) {
      if (!st.configured) box.appendChild(chip('Configuración pendiente', 'wait', 'Completá el emisor y el certificado en Configuración'));
      else {
        box.appendChild(ticketChip('Facturación', st.tickets.wsfe));
        box.appendChild(ticketChip('Padrón', st.tickets.padron));
        box.appendChild(ticketChip('Verificación', st.tickets.wscdc));
      }
      var prod = st.env === 'produccion';
      var pill = App.$('#envPill'); pill.className = 'envpill ' + (prod ? 'prod' : 'homo'); pill.lastChild.textContent = prod ? 'Producción' : 'Homologación';
      pill.title = prod ? 'Los comprobantes tienen validez fiscal' : 'Ambiente de pruebas de ARCA, sin validez fiscal';
      App.$('#prodbar').hidden = !prod;
      var f = App.$('#sideFoot'); App.clear(f);
      f.appendChild(h('b', null, 'Emisor'));
      if (st.cuit) {
        f.appendChild(h('span', null, 'CUIT')); f.appendChild(h('span', { class: 'mono' }, App.fmtCuit(st.cuit)));
        f.appendChild(h('span', null, 'Pto. vta.')); f.appendChild(h('span', { class: 'mono' }, st.ptoVta || 'sin definir'));
        f.appendChild(h('span', { class: 'note' }, (st.razonSocial || '') + (st.condicion ? ' · ' + st.condicion : '')));
      } else f.appendChild(h('span', { class: 'note' }, 'Sin configurar. Completalo en Configuración.'));
    }
  }

  /* ---------- Router ---------- */
  App.GROUPS = [['general', 'General'], ['facturacion', 'Facturación'], ['consultas', 'Consultas'], ['logistica', 'Logística'], ['admin', 'Administración'], ['ayuda', 'Ayuda']];
  App.register = function (id, def) { App.views[id] = def; App.order.push(id); };
  function allowed(v) { return !v.admin || (App.user && App.user.role === 'admin'); }
  function buildNav() {
    var nav = App.$('#nav'); App.clear(nav);
    App.GROUPS.forEach(function (g) {
      var ids = App.order.filter(function (id) { return (App.views[id].group || 'general') === g[0] && allowed(App.views[id]); });
      if (!ids.length) return;
      nav.appendChild(h('div', { class: 'grp' }, g[1]));
      ids.forEach(function (id) {
        var v = App.views[id];
        nav.appendChild(h('a', { href: '#/' + id, 'data-id': id }, h('span', { html: App.icon(v.icon), style: 'display:contents' }), h('span', null, v.nav || v.title), v.tag ? h('em', { class: 'tag', style: 'font-style:normal' }, v.tag) : null));
      });
    });
  }
  App.go = function (id, params) { App.state.params = params || {}; if (location.hash === '#/' + id) route(); else location.hash = '#/' + id; };
  var routeSeq = 0;
  async function route() {
    if (!App.user) return;
    var seq = ++routeSeq;
    var id = (location.hash || '#/inicio').replace('#/', '').split('?')[0] || 'inicio';
    if (!App.views[id] || !allowed(App.views[id])) id = 'inicio';
    var v = App.views[id];
    document.querySelectorAll('#nav a').forEach(function (a) { if (a.getAttribute('data-id') === id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    App.$('#pageTitle').textContent = v.title;
    App.$('#pageSub').textContent = typeof v.sub === 'function' ? v.sub() : (v.sub || '');
    document.title = v.title + ' · Conector ARCA';
    closeDrawer();
    var main = App.$('#main'); App.clear(main);
    var page = h('div', { class: 'page' }); main.appendChild(page);
    window.scrollTo(0, 0);
    var prm = App.state.params; App.state.params = {};
    try { await v.render(page, prm); if (seq !== routeSeq) return; } catch (e) { page.appendChild(h('div', { class: 'card s12' }, App.banner('bad', 'Algo falló al mostrar esta pantalla', e.message))); }
    App.refreshTech();
  }
  App.rerender = route;

  /* ---------- Sidebar: collapsible on desktop, drawer on small screens ---------- */
  var mq = window.matchMedia('(max-width: 1023px)');
  function isDrawer() { return mq.matches; }
  function setMenuIcon() {
    var app = App.$('#app'), btn = App.$('#menuBtn');
    var open = isDrawer() ? app.classList.contains('drawer-open') : !app.classList.contains('side-closed');
    btn.setAttribute('aria-expanded', String(open));
    btn.innerHTML = App.icon('menu');
  }
  function closeDrawer() { var app = App.$('#app'); app.classList.remove('drawer-open'); App.$('#backdrop').hidden = true; setMenuIcon(); }
  function toggleMenu() {
    var app = App.$('#app');
    if (isDrawer()) { var open = !app.classList.contains('drawer-open'); app.classList.toggle('drawer-open', open); App.$('#backdrop').hidden = !open; if (open) { var a = App.$('#nav a'); if (a) a.focus(); } }
    else { var closed = !app.classList.contains('side-closed'); app.classList.toggle('side-closed', closed); setPref('sideClosed', closed); }
    setMenuIcon();
  }
  function applySide() { App.$('#app').classList.toggle('side-closed', !isDrawer() && pref('sideClosed', false)); closeDrawer(); }

  /* ---------- User menu ---------- */
  function buildUserMenu() {
    var u = App.user, menu = App.$('#userMenu');
    App.$('#userAv').textContent = App.initials(u.name);
    App.$('#userName').textContent = u.name;
    App.clear(menu);
    menu.appendChild(h('div', { class: 'who' }, h('b', null, u.name), h('small', null, u.username + ' · ' + (u.role === 'admin' ? 'Administrador' : 'Operador'))));
    menu.appendChild(h('button', { type: 'button', role: 'menuitem', onclick: function () { hideMenu(); App.go('cuenta'); } }, App.ic('user'), 'Mi cuenta y contraseña'));
    if (u.role === 'admin') menu.appendChild(h('button', { type: 'button', role: 'menuitem', onclick: function () { hideMenu(); App.go('configuracion'); } }, App.ic('gear'), 'Configuración'));
    menu.appendChild(h('button', { type: 'button', role: 'menuitem', onclick: function () { hideMenu(); App.go('manual'); } }, App.ic('book'), 'Manual de uso'));
    menu.appendChild(h('button', { type: 'button', role: 'menuitem', onclick: function () { hideMenu(); App.logout(); } }, App.ic('logout'), 'Cerrar sesión'));
  }
  function hideMenu() { App.$('#userMenu').hidden = true; App.$('#userBtn').setAttribute('aria-expanded', 'false'); }

  /* ---------- Theme and technical detail ---------- */
  function applyTheme(t) { if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }
  App.tech = pref('tech', false);
  App.refreshTech = function () { document.querySelectorAll('.tech-only').forEach(function (e) { e.style.display = App.tech ? '' : 'none'; }); };
  new MutationObserver(function () { App.refreshTech(); }).observe(document.documentElement, { childList: true, subtree: true });

  /* ---------- Session lifecycle ---------- */
  var timers = [];
  App.enterApp = function (user, csrf) {
    App.user = user; App.csrf = csrf;
    App.$('#boot').hidden = true; App.clear(App.$('#auth')).hidden = true; App.$('#app').hidden = false;
    buildNav(); buildUserMenu(); applySide();
    timers.forEach(clearInterval); timers = [];
    timers.push(setInterval(function () { fetch('/api/ping').catch(function () {}); }, 5000));
    timers.push(setInterval(App.refreshStatus, 90000));
    fetch('/api/ping').catch(function () {});
    App.refreshStatus().then(route);
  };
  App.sessionExpired = function () {
    App.user = null; App.csrf = null; timers.forEach(clearInterval); timers = [];
    App.$('#app').hidden = true;
    App.showAuth(false, 'Tu sesión venció por inactividad o se cerró. Ingresá de nuevo.');
  };
  App.logout = async function () {
    await App.post(null, '/api/auth/logout', {});
    App.user = null; App.csrf = null; App.state.status = null; App.calls = [];
    timers.forEach(clearInterval); timers = [];
    App.$('#app').hidden = true;
    App.showAuth(false, '');
  };

  App.initShell = function () {
    applyTheme(pref('theme', null));
    App.$('#themeBtn').innerHTML = App.icon('moon');
    App.$('#menuBtn').addEventListener('click', toggleMenu);
    App.$('#backdrop').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeDrawer(); hideMenu(); } });
    mq.addEventListener('change', applySide);
    var tt = App.$('#techToggle'); tt.checked = App.tech;
    tt.addEventListener('change', function () { App.tech = tt.checked; setPref('tech', App.tech); App.refreshTech(); });
    App.$('#themeBtn').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      var nx = cur === 'dark' ? 'light' : 'dark'; applyTheme(nx); setPref('theme', nx);
    });
    App.$('#userBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      var m = App.$('#userMenu'); m.hidden = !m.hidden; App.$('#userBtn').setAttribute('aria-expanded', String(!m.hidden));
    });
    document.addEventListener('click', function (e) { var m = App.$('#userMenu'); if (!m.hidden && !m.contains(e.target)) hideMenu(); });
    window.addEventListener('hashchange', route);
  };
})();
