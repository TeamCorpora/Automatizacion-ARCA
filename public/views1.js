/* Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización. */
/* Views: inicio, consultar CUIT, parametros, registro tecnico. */
(function () {
  'use strict';
  var App = window.App, h = App.h;

  var IVA_NAMES = { '1': 'IVA Responsable Inscripto', '4': 'IVA Sujeto Exento', '5': 'Consumidor Final', '6': 'Responsable Monotributo' };
  App.IVA_NAMES = IVA_NAMES;
  function homo() { return !App.state.status || App.state.status.env !== 'produccion'; }
  function table(headers, rows, opts) {
    opts = opts || {};
    return h('div', { class: 'tablewrap', style: opts.max ? 'max-height:' + opts.max : null },
      h('table', { class: opts.cls || null }, headers ? h('thead', null, h('tr', null, headers.map(function (t) { return h('th', { class: t.num ? 'num' : null }, t.label || t); }))) : null, h('tbody', null, rows)));
  }
  App.table = table;
  App.kvTable = function (pairs) {
    return table(null, pairs.filter(Boolean).map(function (p) { return h('tr', null, h('td', { class: 'k' }, p[0]), h('td', { class: 'wrap' }, p[1])); }), { cls: 'kv' });
  };

  /* ---------------- INICIO ---------------- */
  App.register('inicio', {
    title: 'Inicio', nav: 'Inicio', icon: 'home', group: 'general',
    sub: function () { var s = App.state.status; return s && s.cuit ? (s.razonSocial || 'Emisor') + ' · CUIT ' + App.fmtCuit(s.cuit) + ' · ' + s.envLabel : 'Resumen del emisor y del estado de ARCA'; },
    render: async function (page) {
      var st = App.state.status || {};
      var admin = App.user && App.user.role === 'admin';

      if (!st.configured) {
        var set = await App.get(null, '/api/settings');
        var cert = set.ok ? set.certs[set.env] : null;
        var hasEmisor = !!(set.ok && set.emisor.cuit && set.ptoVta[set.env]);
        var steps = [
          ['Datos del emisor', 'CUIT, razón social, condición frente al IVA y punto de venta.', hasEmisor],
          ['Pedido de certificado (CSR)', 'La app genera la clave privada y el pedido para presentar en ARCA.', !!cert && cert.state !== 'none'],
          ['Certificado de ARCA', 'Se tramita en ARCA con el pedido y se carga en la app.', !!cert && cert.state === 'ready'],
          ['Autorizaciones y prueba de conexión', 'Se autoriza el certificado a usar los servicios y se prueba desde la app.', false]
        ];
        var firstOpen = steps.findIndex(function (s) { return !s[2]; });
        page.appendChild(h('section', { class: 'card s8' },
          h('header', null, h('div', null, h('h2', null, 'Configuración inicial'), h('p', { class: 'lead' }, 'Antes de facturar hay que completar estos pasos para ' + (set.ok ? set.envLabel : 'el ambiente elegido') + '.'))),
          h('ol', { class: 'steps' }, steps.map(function (s, i) {
            return h('li', { class: s[2] ? 'done' : i === firstOpen ? 'now' : '' }, h('span', { class: 'n' }, s[2] ? '✓' : String(i + 1)), h('div', null, h('b', null, s[0]), h('small', null, s[1])), s[2] ? h('span', { class: 'badge good' }, 'Listo') : h('span', { class: 'badge neutral' }, 'Pendiente'));
          })),
          admin ? h('div', { class: 'btnrow' }, h('a', { class: 'btn primary', href: '#/configuracion' }, App.ic('gear'), 'Ir a Configuración'), h('a', { class: 'btn', href: '#/manual' }, App.ic('book'), 'Ver el manual'))
            : App.banner('info', 'Lo completa un administrador', 'Pedile al administrador de la app que termine la configuración.')));
        page.appendChild(h('section', { class: 'card s4' }, h('h2', null, 'Qué vas a necesitar'),
          h('ul', { style: 'margin:0;padding-left:20px;display:flex;flex-direction:column;gap:8px' },
            h('li', null, 'Clave fiscal de ARCA de la persona que administra los certificados.'),
            h('li', null, 'Para pruebas: acceso al servicio WSASS de ARCA.'),
            h('li', null, 'Para facturar en serio: un punto de venta habilitado para web services y el servicio "Administración de Certificados Digitales".'),
            h('li', null, 'Unos 20 minutos la primera vez.'))));
      }

      var kp = { n: h('b', null, '…'), tot: h('b', null, '…'), last: h('b', null, '…'), ms: h('b', null, '…') };
      if (st.configured) {
        page.appendChild(h('div', { class: 'kpis s12' },
          h('div', { class: 'kpi' }, h('small', null, 'Facturas autorizadas'), kp.n, h('span', null, 'Entre los últimos comprobantes consultados')),
          h('div', { class: 'kpi' }, h('small', null, 'Total facturado'), kp.tot, h('span', null, 'Facturas menos notas de crédito')),
          h('div', { class: 'kpi' }, h('small', null, 'Última factura'), kp.last, h('span', null, 'Punto de venta ' + (st.ptoVta || '—'))),
          h('div', { class: 'kpi' }, h('small', null, 'Respuesta de ARCA'), kp.ms, h('span', null, 'Último chequeo de estado'))));
      }

      function tile(ic, t, d, go) { return h('a', { class: 'tile', href: '#/' + go }, h('span', { class: 'ic', html: App.icon(ic) }), h('div', null, h('b', null, t), h('span', null, d))); }
      page.appendChild(h('section', { class: 'card s8' }, h('h2', null, 'Accesos rápidos'),
        h('div', { class: 'tiles' },
          tile('invoice', 'Emitir un comprobante', 'Factura o nota de crédito, con QR y PDF', 'factura'),
          tile('upload', 'Facturación masiva', 'Muchos comprobantes desde un CSV', 'lote'),
          tile('list', 'Comprobantes emitidos', 'Listado traído de ARCA', 'emitidos'),
          tile('shield', 'Verificar un comprobante', 'Constatar con ARCA', 'verificar'),
          tile('search', 'Consultar un CUIT', 'Datos del padrón de ARCA', 'cuit'),
          tile('book', 'Manual de uso', 'Instalación, certificados y uso diario', 'manual'))));

      var svcBody = h('tbody');
      page.appendChild(h('section', { class: 'card s4' },
        h('header', null, h('h2', null, 'Estado de los servicios'), h('button', { class: 'btn sm', type: 'button', onclick: function () { App.refreshStatus(); } }, App.ic('refresh'), 'Actualizar')),
        h('div', { class: 'tablewrap' }, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Servicio'), h('th', null, 'Estado'))), svcBody))));
      function fillSvc() {
        App.clear(svcBody);
        var s = App.state.status, d = App.state.dummy;
        function row(name, state, cls, extra) { svcBody.appendChild(h('tr', null, h('td', { class: 'wrap' }, name, extra ? h('div', { class: 'hint' }, extra) : null), h('td', null, h('span', { class: 'badge ' + cls }, state)))); }
        if (d && d.ok) {
          kp.ms.textContent = d.ms + ' ms';
          row('Aplicación de ARCA', d.app === 'OK' ? 'Operativa' : d.app, d.app === 'OK' ? 'good' : 'bad');
          row('Base de datos de ARCA', d.db === 'OK' ? 'Operativa' : d.db, d.db === 'OK' ? 'good' : 'bad');
          row('Autenticación de ARCA', d.auth === 'OK' ? 'Operativa' : d.auth, d.auth === 'OK' ? 'good' : 'bad');
        } else { kp.ms.textContent = 's/d'; row('Servidor de ARCA', 'Sin respuesta', 'bad', d && d.error); }
        if (s && s.cert) row('Certificado (' + s.envLabel + ')', s.cert.state === 'ready' ? 'Vigente' : s.cert.state === 'expired' ? 'Vencido' : 'Sin cargar', s.cert.state === 'ready' ? (s.cert.daysLeft < 30 ? 'warn' : 'good') : 'bad', s.cert.state === 'ready' ? 'Vence en ' + s.cert.daysLeft + ' días' : '');
        if (s && s.configured) {
          [['Ticket de facturación', s.tickets.wsfe], ['Ticket de padrón', s.tickets.padron], ['Ticket de verificación', s.tickets.wscdc]].forEach(function (x) {
            var t = x[1];
            if (t.state === 'valid') row(x[0], 'Vigente', 'good', 'Hasta ' + App.dateTime(t.expires));
            else if (t.state === 'expired') row(x[0], 'Vencido', 'neutral', 'Se renueva solo al usarlo');
            else row(x[0], 'Sin pedir', 'neutral', 'Se pide la primera vez que se usa');
          });
        }
      }
      fillSvc();
      var on = function () { if (document.body.contains(svcBody)) fillSvc(); else document.removeEventListener('ca:status', on); };
      document.addEventListener('ca:status', on);

      var act = App.activity;
      page.appendChild(h('section', { class: 'card s12' }, h('h2', null, 'Actividad de esta sesión'),
        act.length ? table([{ label: 'Hora' }, { label: 'Acción' }], act.map(function (a) { return h('tr', null, h('td', { class: 'mono', style: 'width:1%' }, a.t), h('td', { class: 'wrap' }, a.text)); }), { max: '320px' })
          : h('div', { class: 'empty' }, 'Todavía no hay actividad en esta sesión.')));

      if (st.configured) {
        App.get({ svc: 'WSFE', op: 'FECompConsultar (varios)' }, '/api/emitidos?limit=10').then(function (r) {
          if (!document.body.contains(kp.n)) return;
          if (!r.ok) { kp.n.textContent = 's/d'; kp.tot.textContent = 's/d'; kp.last.textContent = 's/d'; return; }
          App.state.emitidos = r;
          var okRows = r.rows.filter(function (x) { return x.resultado === 'A'; });
          var facts = okRows.filter(function (x) { return App.KIND[x.cbteTipo] === 'F'; });
          var ncs = okRows.filter(function (x) { return App.KIND[x.cbteTipo] === 'NC'; });
          kp.n.textContent = String(facts.length);
          kp.tot.textContent = App.money(facts.reduce(function (a, x) { return a + x.importe; }, 0) - ncs.reduce(function (a, x) { return a + x.importe; }, 0));
          var lastF = App.issuerTypes().filter(function (t) { return App.KIND[t] === 'F' && r.ultimos[t]; }).map(function (t) { return App.LETTER[t] + ' ' + App.voucherNo(st.ptoVta, r.ultimos[t]); });
          kp.last.textContent = lastF.length ? lastF.join(' · ') : 'Ninguna';
          if (lastF.length > 1) kp.last.style.fontSize = '1.15rem';
        });
      }
    }
  });

  /* ---------------- CONSULTAR CUIT ---------------- */
  var TEST_CUITS = [
    ['33693450239', 'Empresa de prueba de ARCA', 'Datos completos', 'good'],
    ['30500010912', 'Persona jurídica de prueba', 'Datos completos con condición IVA', 'good'],
    ['27255820422', 'Persona humana de prueba', 'Existe, sin razón social', 'warn'],
    ['20409378472', 'CUIT inexistente en pruebas', 'Devuelve error', 'bad']
  ];
  App.register('cuit', {
    title: 'Consultar un CUIT', nav: 'Consultar CUIT', icon: 'search', group: 'consultas',
    sub: 'Razón social, estado y condición frente al IVA, desde el padrón de ARCA',
    render: function (page) {
      var input = h('input', { id: 'pCuit', inputmode: 'numeric', autocomplete: 'off', placeholder: '30-12345678-9' });
      var out = h('div', { class: 'stack' });
      var btn = h('button', { class: 'btn primary', type: 'button' }, 'Consultar');
      function go() {
        var c = input.value.replace(/\D/g, '');
        if (c.length !== 11) { show(App.banner('warn', 'Falta completar el CUIT', 'Tiene que tener 11 dígitos.')); return; }
        btn.disabled = true; btn.textContent = 'Consultando…';
        show(h('div', { class: 'empty' }, h('span', { class: 'spin' }), ' Consultando el padrón de ARCA…'));
        App.get({ svc: 'PADRON', op: 'getPersona_v2' }, '/api/padron?cuit=' + c).then(function (r) {
          btn.disabled = false; btn.textContent = 'Consultar';
          if (!r.ok) { App.log('Consulta de CUIT sin resultado: ' + App.fmtCuit(c)); show(App.errorBanner(r, 'No se pudieron obtener los datos'), App.techBlock(r.detail, '')); return; }
          App.log('Consulta de CUIT: ' + App.fmtCuit(c) + ' (' + r.data.nombre + ')');
          var d = r.data;
          show(
            h('div', { class: 'person' }, h('div', { class: 'avatar' }, App.initials(d.nombre)), h('div', null, h('h2', null, d.nombre), h('span', { class: 'mono muted' }, 'CUIT ' + App.fmtCuit(d.cuit)))),
            App.kvTable([
              ['Tipo de persona', d.tipoPersona === 'JURIDICA' ? 'Persona jurídica' : d.tipoPersona === 'FISICA' ? 'Persona humana' : 'No informado'],
              ['Estado del CUIT', d.estado ? h('span', { class: 'badge ' + (d.estado === 'ACTIVO' ? 'good' : 'warn') }, d.estado) : 'No informado'],
              ['Condición frente al IVA', IVA_NAMES[d.iva] || 'No informada por el padrón'],
              ['Actividad principal', d.actividad],
              ['Domicilio fiscal', d.domicilio]]),
            d.avisos.length ? App.banner('warn', 'Avisos del padrón', null, h('ul', null, d.avisos.map(function (a) { return h('li', null, a); }))) : null,
            h('div', { class: 'btnrow' },
              h('button', { class: 'btn primary', type: 'button', onclick: function () { App.go('factura', { cuit: d.cuit, nombre: d.nombre, iva: d.iva, tipoPersona: d.tipoPersona }); } }, App.ic('invoice'), 'Facturarle a este cliente'),
              h('button', { class: 'btn', type: 'button', onclick: function () { if (navigator.clipboard) navigator.clipboard.writeText(d.nombre + ' - CUIT ' + App.fmtCuit(d.cuit)); App.toast('Datos copiados'); } }, App.ic('copy'), 'Copiar datos')),
            App.techBlock(r.request, r.response));
        });
      }
      function show() { App.clear(out); for (var i = 0; i < arguments.length; i++) if (arguments[i]) out.appendChild(arguments[i]); }
      btn.addEventListener('click', go);
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });

      var left = h('section', { class: 'card s5' },
        h('header', null, h('div', null, h('h2', null, 'CUIT del cliente'), h('p', { class: 'lead' }, 'Trae los datos del padrón para no tipearlos a mano.'))),
        h('div', { class: 'field' }, h('label', { for: 'pCuit' }, 'CUIT'), h('div', { class: 'row' }, input, btn)));
      if (homo()) {
        left.appendChild(App.banner('info', 'Padrón de pruebas', 'En homologación el padrón de ARCA solo tiene contribuyentes ficticios: un CUIT real no aparece. Usá estos casos.'));
        left.appendChild(table([{ label: 'CUIT' }, { label: 'Caso' }, { label: '' }], TEST_CUITS.map(function (c) {
          return h('tr', { class: 'click', tabindex: 0, onclick: function () { input.value = App.fmtCuit(c[0]); go(); }, onkeydown: function (e) { if (e.key === 'Enter') { input.value = App.fmtCuit(c[0]); go(); } } },
            h('td', { class: 'mono' }, App.fmtCuit(c[0])), h('td', { class: 'wrap' }, h('b', null, c[1]), h('div', { class: 'hint' }, c[2])), h('td', null, h('span', { class: 'badge ' + c[3] }, c[3] === 'good' ? 'Completo' : c[3] === 'warn' ? 'Parcial' : 'Error')));
        })));
      }
      page.appendChild(left);
      page.appendChild(h('section', { class: 'card s7' }, h('h2', null, 'Resultado'), out));
      show(h('div', { class: 'empty' }, 'Escribí un CUIT y tocá Consultar.'));
      input.focus();
    }
  });

  /* ---------------- PARAMETROS ---------------- */
  var PARAM_TABS = [
    ['tipos-comprobante', 'Comprobantes'], ['condicion-iva-receptor', 'Condición IVA del cliente'], ['alicuotas-iva', 'Alícuotas de IVA'],
    ['tipos-documento', 'Documentos'], ['monedas', 'Monedas'], ['conceptos', 'Conceptos'], ['tributos', 'Tributos']
  ];
  App.register('parametros', {
    title: 'Parámetros de ARCA', nav: 'Parámetros', icon: 'sliders', group: 'consultas',
    sub: 'Tablas oficiales que ARCA publica para armar un comprobante, consultadas en vivo',
    render: function (page) {
      var cur = 'tipos-comprobante', q = '';
      var tbody = h('tbody'), count = h('span', { class: 'muted' }), techHost = h('div');
      var search = h('input', { type: 'search', placeholder: 'Buscar por código o descripción…', 'aria-label': 'Buscar' });
      var seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Tabla' });
      var rows = [];
      function draw() {
        App.clear(tbody);
        var f = rows.filter(function (r) { return !q || (r.id + ' ' + r.desc).toLowerCase().indexOf(q) >= 0; });
        count.textContent = f.length + ' de ' + rows.length + ' registros';
        f.forEach(function (r) { tbody.appendChild(h('tr', null, h('td', { class: 'mono num', style: 'width:1%' }, r.id), h('td', { class: 'wrap' }, r.desc), h('td', null, r.desde ? App.dateAr(r.desde) : '—'), h('td', null, r.hasta && r.hasta !== 'NULL' ? App.dateAr(r.hasta) : 'Vigente'))); });
        if (!f.length) tbody.appendChild(h('tr', null, h('td', { colspan: 4, class: 'muted' }, 'Sin resultados')));
      }
      function load(name) {
        cur = name; q = ''; search.value = '';
        Array.prototype.forEach.call(seg.children, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-n') === name ? 'true' : 'false'); });
        App.clear(tbody); tbody.appendChild(h('tr', null, h('td', { colspan: 4 }, h('span', { class: 'spin' }), ' Consultando a ARCA…')));
        App.get({ svc: 'WSFE', op: PARAM_TABS.filter(function (t) { return t[0] === name; })[0][1] }, '/api/params?name=' + name).then(function (r) {
          if (cur !== name) return;
          App.clear(techHost);
          if (!r.ok) { rows = []; App.clear(tbody); tbody.appendChild(h('tr', null, h('td', { colspan: 4, class: 'wrap' }, r.error))); return; }
          rows = r.rows; draw(); techHost.appendChild(App.techBlock(r.request, r.response) || '');
        });
      }
      PARAM_TABS.forEach(function (t) { seg.appendChild(h('button', { type: 'button', 'data-n': t[0], 'aria-pressed': 'false', onclick: function () { load(t[0]); } }, t[1])); });
      search.addEventListener('input', function () { q = search.value.toLowerCase(); draw(); });
      page.appendChild(h('section', { class: 'card s8' },
        h('header', null, h('div', null, h('h2', null, 'Tablas de referencia'), h('p', { class: 'lead' }, 'Los códigos que todo sistema de facturación usa para hablar con ARCA.'))),
        seg, h('div', { class: 'row' }, search), count,
        h('div', { class: 'tablewrap', style: 'max-height:56vh' }, h('table', null, h('thead', null, h('tr', null, h('th', { class: 'num' }, 'Código'), h('th', null, 'Descripción'), h('th', null, 'Desde'), h('th', null, 'Hasta'))), tbody)), techHost));

      var cotBody = h('tbody');
      page.appendChild(h('section', { class: 'card s4' }, h('div', null, h('h2', null, 'Cotización oficial'), h('p', { class: 'lead' }, 'Valor que ARCA usa para convertir cada moneda a pesos.')),
        h('div', { class: 'tablewrap' }, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Moneda'), h('th', { class: 'num' }, 'Cotización'), h('th', null, 'Fecha'))), cotBody))));
      [['DOL', 'Dólar estadounidense'], ['060', 'Euro'], ['012', 'Real']].forEach(function (m) {
        var val = h('td', { class: 'num' }, '…'), fch = h('td', null, '…');
        cotBody.appendChild(h('tr', null, h('td', null, m[1], h('div', { class: 'hint mono' }, m[0])), val, fch));
        App.get({ svc: 'WSFE', op: 'FEParamGetCotizacion ' + m[0] }, '/api/cotizacion?mon=' + m[0]).then(function (r) {
          val.textContent = r.ok ? App.money(r.cotizacion) : 's/d';
          fch.textContent = r.ok ? App.dateAr(r.fecha) : '—';
          if (!r.ok) fch.title = r.error;
        });
      });
      load(cur);
    }
  });

  /* ---------------- REGISTRO TECNICO ---------------- */
  App.register('escena', {
    title: 'Registro técnico', nav: 'Registro técnico', icon: 'code', group: 'ayuda',
    sub: 'Cada pedido que la app envió a ARCA en esta sesión y la respuesta recibida, con las credenciales ocultas',
    render: function (page) {
      var list = h('div', { class: 'calls' });
      page.appendChild(h('section', { class: 'card s12' },
        h('header', null, h('div', null, h('h2', null, 'Llamadas de esta sesión'), h('p', { class: 'lead' }, 'Sirve para diagnosticar problemas o mostrar cómo funciona la comunicación con ARCA.')),
          h('button', { class: 'btn sm', type: 'button', onclick: function () { App.calls = []; draw(); } }, 'Limpiar')), list));
      function draw() {
        App.clear(list);
        if (!App.calls.length) { list.appendChild(h('div', { class: 'empty' }, 'Todavía no hay llamadas en esta sesión.')); return; }
        App.calls.forEach(function (c) {
          list.appendChild(h('details', { class: 'call' },
            h('summary', null, h('span', { class: 'mono muted' }, App.time(c.at)), h('span', { class: 'badge info' }, c.svc), h('b', null, c.op), h('span', { class: 'badge ' + (c.ok ? 'good' : 'bad'), style: 'margin-left:auto' }, c.ok ? 'Correcta' : 'Con error'), h('span', { class: 'muted' }, c.ms + ' ms')),
            h('div', { class: 'cols' }, h('div', null, h('h4', null, 'Pedido'), h('pre', null, c.req || '(sin detalle)')), h('div', null, h('h4', null, 'Respuesta'), h('pre', null, c.res || '(sin detalle)')))));
        });
      }
      draw();
    }
  });
})();
