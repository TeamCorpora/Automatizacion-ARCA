/* Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización. */
/* Conector ARCA: received and issued vouchers from ARCA (Mis Comprobantes and web service). */
(function () {
  'use strict';
  var App = window.App, h = App.h;

  function iso(d) { return d.getFullYear() + '-' + App.pad(d.getMonth() + 1, 2) + '-' + App.pad(d.getDate(), 2); }
  function yesterday() { var d = new Date(); d.setDate(d.getDate() - 1); return d; }
  function monthRange(offset) {
    var now = new Date(), a = new Date(now.getFullYear(), now.getMonth() + offset, 1), b = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
    var y = yesterday();
    if (b > y) b = y;
    if (a > b) a = new Date(b.getFullYear(), b.getMonth(), 1);
    return [iso(a), iso(b)];
  }
  function field(id, label, el) { return h('div', { class: 'field' }, h('label', { for: id }, label), el); }
  var ORIGEN = { portal: 'Mis Comprobantes', webservice: 'Web service', ambos: 'Ambos' };
  function isForeign(r) { return r.moneda && !/^(\$|PES|ARS)$/i.test(r.moneda); }

  App.register('arca-comprobantes', {
    title: 'Comprobantes de ARCA', nav: 'Comprobantes ARCA', icon: 'download', group: 'consultas',
    sub: 'Recibidos y emitidos traídos de ARCA, listos para descargar',
    render: async function (page) {
      var saved = App.load('arcaRange', null) || monthRange(0);
      var data = { recibidos: [], emitidos: [] }, tab = 'recibidos', q = '', polling = null;
      var cred = await App.get(null, '/api/settings/arca', true);
      var hasCred = !!(cred.ok && cred.configured);

      /* ---------- Toolbar: period and actions ---------- */
      var desde = h('input', { id: 'acDesde', type: 'date', value: saved[0] });
      var hasta = h('input', { id: 'acHasta', type: 'date', value: saved[1] });
      function setRange(r) { desde.value = r[0]; hasta.value = r[1]; App.save('arcaRange', r); }
      [desde, hasta].forEach(function (i) { i.addEventListener('change', function () { App.save('arcaRange', [desde.value, hasta.value]); }); });
      var recBtn = h('button', { class: 'btn', type: 'button', onclick: function () { runPortal(['recibidos']); }, disabled: !hasCred }, App.ic('download'), 'Traer recibidos');
      var emiBtn = h('button', { class: 'btn', type: 'button', onclick: function () { runPortal(['emitidos']); }, disabled: !hasCred }, App.ic('download'), 'Traer emitidos');
      var portalBtn = h('button', { class: 'btn primary', type: 'button', onclick: function () { runPortal(['recibidos', 'emitidos']); }, disabled: !hasCred }, App.ic('download'), 'Traer recibidos y emitidos');
      var wsBtn = h('button', { class: 'btn', type: 'button', onclick: runWs }, App.ic('refresh'), 'Emitidos por web service');

      /* Compact status line: shows only the current action and a progress bar. */
      var statusText = h('span', null, '');
      var barFill = h('div', { style: 'height:100%;width:0;background:var(--accent, #2563eb);transition:width .4s' });
      var statusWrap = h('div', { class: 'stack', hidden: true, style: 'gap:6px' },
        h('div', { class: 'btnrow', style: 'align-items:center;gap:8px;flex-wrap:nowrap' }, h('span', { class: 'spin' }), statusText),
        h('div', { style: 'height:6px;border-radius:99px;background:rgba(127,127,127,.25);overflow:hidden' }, barFill));
      var statusMsg = h('div');

      page.appendChild(h('section', { class: 'card s12' },
        h('div', { class: 'form' }, field('acDesde', 'Desde', desde), field('acHasta', 'Hasta', hasta)),
        h('div', { class: 'btnrow' },
          h('button', { class: 'btn sm', type: 'button', onclick: function () { setRange(monthRange(0)); } }, 'Este mes'),
          h('button', { class: 'btn sm', type: 'button', onclick: function () { setRange(monthRange(-1)); } }, 'Mes anterior'),
          h('button', { class: 'btn sm', type: 'button', onclick: function () { var a = monthRange(-2)[0]; setRange([a, monthRange(0)[1]]); } }, 'Últimos 3 meses'),
          h('span', { style: 'flex:1' }), wsBtn, recBtn, emiBtn, portalBtn),
        hasCred
          ? h('p', { class: 'muted', style: 'margin:0' }, 'Se conecta con el CUIT ' + App.fmtCuit(cred.cuit) + (cred.representado && cred.representado !== cred.cuit ? ' y consulta el CUIT ' + App.fmtCuit(cred.representado) : '') + '. Mis Comprobantes tiene información hasta el día de ayer.')
          : App.banner('warn', 'Falta cargar el acceso a ARCA', 'Cargá el CUIT y la clave fiscal una sola vez en Configuración para traer recibidos y emitidos.',
            h('div', { class: 'btnrow' }, h('a', { class: 'btn sm', href: '#/configuracion' }, App.ic('gear'), 'Ir a Configuración'))),
        statusWrap, statusMsg));

      /* ---------- Results ---------- */
      var seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Tipo de listado' });
      var search = h('input', { type: 'search', placeholder: 'Buscar por número, CUIT, nombre o CAE…', 'aria-label': 'Buscar' });
      var tbody = h('tbody'), totals = h('div', { class: 'btnrow' }), meta = h('p', { class: 'lead' });
      var exportRow = h('div', { class: 'btnrow' });
      function exportLink(kind, format, label, enabled) {
        return enabled ? h('a', { class: 'btn sm', href: '/api/comprobantes/export?kind=' + kind + '&format=' + format, download: '' }, App.ic('download'), label)
          : h('button', { class: 'btn sm', type: 'button', disabled: true }, App.ic('download'), label);
      }
      function drawExport() {
        App.clear(exportRow);
        exportRow.appendChild(exportLink('recibidos', 'xlsx', 'Excel recibidos', data.recibidos.length > 0));
        exportRow.appendChild(exportLink('emitidos', 'xlsx', 'Excel emitidos', data.emitidos.length > 0));
        exportRow.appendChild(exportLink('recibidos', 'csv', 'CSV recibidos', data.recibidos.length > 0));
        exportRow.appendChild(exportLink('emitidos', 'csv', 'CSV emitidos', data.emitidos.length > 0));
      }
      function setTab(k) { tab = k; Array.prototype.forEach.call(seg.children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-k') === tab)); }); draw(); }
      [['recibidos', 'Recibidos'], ['emitidos', 'Emitidos']].forEach(function (t) {
        seg.appendChild(h('button', { type: 'button', 'aria-pressed': String(t[0] === tab), 'data-k': t[0], onclick: function () { setTab(t[0]); } }, t[1]));
      });
      search.addEventListener('input', function () { q = search.value.toLowerCase(); draw(); });
      function kpi(label, value) { return h('div', { class: 'kpi' }, h('small', null, label), h('b', null, value)); }
      function draw() {
        Array.prototype.forEach.call(seg.children, function (b) { var k = b.getAttribute('data-k'); b.textContent = (k === 'recibidos' ? 'Recibidos' : 'Emitidos') + ' (' + data[k].length + ')'; });
        var rows = (data[tab] || []).filter(function (r) {
          if (!q) return true;
          return (App.voucherNo(r.ptoVta, r.numero) + ' ' + r.docNro + ' ' + r.contraparte + ' ' + r.cae + ' ' + r.tipo).toLowerCase().indexOf(q) >= 0;
        });
        App.clear(tbody); App.clear(totals);
        var sum = function (k) { return rows.reduce(function (a, r) { return a + (r.nc ? -1 : 1) * Number(r[k] || 0) * (isForeign(r) ? Number(r.tipoCambio || 1) : 1); }, 0); };
        totals.appendChild(kpi('Comprobantes', String(rows.length)));
        totals.appendChild(kpi('Neto gravado', App.money(sum('netoGravado'))));
        totals.appendChild(kpi('IVA', App.money(sum('iva'))));
        totals.appendChild(kpi('Total', App.money(sum('total'))));
        rows.slice(0, 1000).forEach(function (r) {
          tbody.appendChild(h('tr', null,
            h('td', null, App.dateAr(r.fecha)), h('td', { class: 'wrap', style: 'min-width:130px' }, r.tipo), h('td', { class: 'mono' }, App.voucherNo(r.ptoVta, r.numero)),
            h('td', { class: 'wrap', style: 'min-width:240px' }, h('div', null, r.contraparte || '—'), r.docNro ? h('small', { class: 'muted mono' }, r.docNro.length === 11 ? App.fmtCuit(r.docNro) : r.docNro) : null),
            h('td', { class: 'num' }, App.money(r.netoGravado)), h('td', { class: 'num' }, App.money(r.iva)),
            h('td', { class: 'num' }, (isForeign(r) ? r.moneda + ' ' : '') + App.money(r.total)),
            h('td', null, h('span', { class: 'badge' }, ORIGEN[r.origen] || r.origen))));
        });
        if (!rows.length) tbody.appendChild(h('tr', null, h('td', { colspan: 8, class: 'muted' }, data.recibidos.length || data.emitidos.length ? 'No hay comprobantes para mostrar con este filtro.' : 'Elegí el período y tocá "Traer recibidos", "Traer emitidos" o "Traer recibidos y emitidos".')));
        if (rows.length > 1000) tbody.appendChild(h('tr', null, h('td', { colspan: 8, class: 'muted' }, 'Se muestran los primeros 1000. Descargá el Excel para ver todos.')));
        drawExport();
      }
      page.appendChild(h('section', { class: 'card s12' },
        h('header', null, h('div', null, h('h2', null, 'Comprobantes'), meta)),
        h('div', { class: 'btnrow' }, seg, h('div', { style: 'flex:1;min-width:200px' }, search)),
        totals, exportRow,
        h('div', { class: 'tablewrap', style: 'max-height:70vh' }, h('table', null,
          h('thead', null, h('tr', null, ['Fecha', 'Tipo', 'Número', 'Contraparte', 'Neto gravado', 'IVA', 'Total', 'Origen'].map(function (t, i) { return h('th', { class: i >= 4 && i <= 6 ? 'num' : '' }, t); }))),
          tbody))));

      async function loadResults() {
        var r = await App.get(null, '/api/comprobantes');
        if (!r.ok) return;
        data = { recibidos: r.recibidos || [], emitidos: r.emitidos || [] };
        meta.textContent = r.updated ? 'Período ' + App.dateAr(r.desde) + ' al ' + App.dateAr(r.hasta) + ' · actualizado ' + App.dateTime(r.updated) : 'Todavía no trajiste comprobantes.';
        draw();
      }

      /* ---------- Jobs ---------- */
      function busy(on) { wsBtn.disabled = on; [recBtn, emiBtn, portalBtn].forEach(function (b) { b.disabled = on || !hasCred; }); statusWrap.hidden = !on; }
      function showJob(j) {
        var last = (j.steps || []).slice(-1)[0];
        statusText.textContent = last ? last.msg : 'Iniciando…';
        var m = last && /\((\d+) de (\d+)\)/.exec(last.msg);
        barFill.style.width = m ? Math.round(Number(m[1]) / Number(m[2]) * 100) + '%' : (j.state === 'running' ? '8%' : '100%');
        App.clear(statusMsg);
        if (j.state === 'error') statusMsg.appendChild(App.banner('bad', 'No se pudo completar la descarga', j.error));
        if (j.state === 'done') statusMsg.appendChild(App.banner('good', 'Listo', j.counts ? j.counts.recibidos + ' recibidos y ' + j.counts.emitidos + ' emitidos.' : ''));
      }
      function poll(id) {
        clearInterval(polling);
        polling = setInterval(async function () {
          if (!document.body.contains(statusWrap)) { clearInterval(polling); return; }
          var j = await App.get(null, '/api/comprobantes/job?id=' + encodeURIComponent(id), true);
          if (!j.ok) { clearInterval(polling); busy(false); showJob({ state: 'error', error: j.error, steps: [] }); return; }
          showJob(j);
          if (j.state !== 'running') { clearInterval(polling); busy(false); loadResults(); }
        }, 1500);
      }
      function range() {
        if (!desde.value || !hasta.value) { App.toast('Elegí las fechas desde y hasta'); return null; }
        if (desde.value > hasta.value) { App.toast('La fecha desde no puede ser posterior a la fecha hasta'); return null; }
        return { desde: desde.value, hasta: hasta.value };
      }
      async function start(path, body, meta2) {
        busy(true); App.clear(statusMsg); statusText.textContent = 'Iniciando…'; barFill.style.width = '4%';
        var j = await App.post(meta2, path, body);
        if (!j.ok) { busy(false); statusMsg.appendChild(App.errorBanner(j)); return; }
        poll(j.id);
      }
      function runWs() { var r = range(); if (r) start('/api/comprobantes/webservice', r, { svc: 'WSFE', op: 'Emitidos por período' }); }
      function runPortal(kinds) { var r = range(); if (r) start('/api/comprobantes/portal', { desde: r.desde, hasta: r.hasta, kinds: kinds }, null); }

      draw();
      loadResults();
    }
  });
})();
