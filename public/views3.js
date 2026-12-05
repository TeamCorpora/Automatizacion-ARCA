/* Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización. */
/* View: facturación masiva por CSV. Parses in the browser, validates and issues through the local server, one voucher at a time. */
(function () {
  'use strict';
  var App = window.App, h = App.h;
  var MAX_ROWS = 200;

  /* ---------- Column guide ---------- */
  var COLS = [
    ['tipo_comprobante', 'No', 'factura (por defecto), nota de credito o nota de debito. La letra A, B o C se define sola según el emisor y el cliente', 'factura'],
    ['tipo_documento', 'Sí', '80 CUIT, 86 CUIL, 96 DNI, 99 consumidor final', '80'],
    ['nro_documento', 'Sí, salvo con 99', 'CUIT o CUIL de 11 dígitos, o DNI de 7 u 8 dígitos', '33693450239'],
    ['nombre', 'No', 'Nombre o razón social. Solo se muestra en pantalla', 'Empresa de prueba SA'],
    ['condicion_iva', 'Sí', 'Código de ARCA (1, 4, 5, 6) o su nombre. Con tipo_documento 99 se completa con 5', '1'],
    ['concepto', 'Sí', '1 productos, 2 servicios, 3 productos y servicios', '2'],
    ['descripcion', 'No', 'Texto que aparece en el comprobante', 'Servicio de consultoría'],
    ['importe', 'Sí', 'Importe total en pesos, IVA incluido, hasta 2 decimales (1500,50 o 1500.50)', '2500'],
    ['alicuota_iva', 'Solo Resp. Inscripto', '21, 10,5, 27, 5, 2,5 o 0. Vacío: 21. Con emisores C se ignora', '21'],
    ['servicio_desde', 'Conceptos 2 y 3', 'AAAA-MM-DD o DD/MM/AAAA. Vacío: fecha de hoy', '2026-12-01'],
    ['servicio_hasta', 'Conceptos 2 y 3', 'AAAA-MM-DD o DD/MM/AAAA. Vacío: fecha de hoy', '2026-12-31'],
    ['vencimiento_pago', 'Conceptos 2 y 3', 'No puede ser anterior a hoy. Vacío: fecha de hoy', '2026-12-31'],
    ['cbte_asociado_tipo', 'Notas', 'Código de ARCA de la factura que se corrige (1 A, 6 B, 11 C). Vacío: la factura de la misma letra', '6'],
    ['cbte_asociado_pto_vta', 'Notas', 'Punto de venta de esa factura. Vacío: el del emisor', '2'],
    ['cbte_asociado_nro', 'Notas', 'Número de la factura que se corrige o anula', '4']
  ];
  var HEADERS = COLS.map(function (c) { return c[0]; });

  /* ---------- CSV helpers ---------- */
  function headerKey(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); }
  function pick(data, names) {
    var keys = Object.keys(data || {});
    for (var i = 0; i < keys.length; i++) { if (names.indexOf(headerKey(keys[i])) >= 0 && String(data[keys[i]]).trim()) return String(data[keys[i]]).trim(); }
    return '';
  }
  function parseCsv(text) {
    text = text.replace(/^﻿/, '');
    var first = '';
    var lines = text.split(/\r\n|\n|\r/);
    for (var li = 0; li < lines.length; li++) { if (lines[li].trim()) { first = lines[li]; break; } }
    var counts = { ';': 0, ',': 0, '\t': 0 }, q = false, i, ch;
    for (i = 0; i < first.length; i++) { ch = first.charAt(i); if (ch === '"') q = !q; else if (!q && counts[ch] !== undefined) counts[ch]++; }
    var delim = ';';
    if (counts[','] > counts[delim]) delim = ',';
    if (counts['\t'] > counts[delim]) delim = '\t';
    var rows = [], row = [], cur = '', inq = false, lineNo = 1, rowLine = 1;
    function endRow() {
      row.push(cur); cur = '';
      var any = row.some(function (c) { return String(c).trim() !== ''; });
      if (any) rows.push({ line: rowLine, cells: row });
      row = [];
    }
    for (i = 0; i < text.length; i++) {
      ch = text.charAt(i);
      if (inq) {
        if (ch === '"') { if (text.charAt(i + 1) === '"') { cur += '"'; i++; } else inq = false; }
        else { if (ch === '\n') lineNo++; cur += ch; }
      } else if (ch === '"' && cur === '') { inq = true; }
      else if (ch === delim) { row.push(cur); cur = ''; }
      else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && text.charAt(i + 1) === '\n') i++;
        endRow(); lineNo++; rowLine = lineNo;
      } else cur += ch;
    }
    if (cur !== '' || row.length) endRow();
    if (!rows.length) return { delim: delim, headers: [], rows: [] };
    var headers = rows[0].cells.map(function (c) { return String(c).trim(); });
    var body = rows.slice(1).map(function (r) {
      var data = {};
      headers.forEach(function (hd, j) { if (hd) data[hd] = r.cells[j] === undefined ? '' : String(r.cells[j]).trim(); });
      return { line: r.line, data: data, cells: r.cells };
    });
    return { delim: delim, headers: headers, rows: body };
  }
  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/^[=+@]/.test(s) || (/^-/.test(s) && isNaN(Number(s.replace(',', '.'))))) s = "'" + s;
    return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(rows) { return '﻿' + rows.map(function (r) { return r.map(csvCell).join(';'); }).join('\r\n') + '\r\n'; }
  function download(name, text) {
    var b = new Blob([text], { type: 'text/csv;charset=utf-8' });
    var a = h('a', { href: URL.createObjectURL(b), download: name, style: 'display:none' });
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }
  function num(n) { return String(n).replace('.', ','); }
  function decode(buf) {
    var bytes = new Uint8Array(buf);
    if (bytes[0] === 0x50 && bytes[1] === 0x4B) return null; /* zip container: an .xlsx */
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (e) { return new TextDecoder('windows-1252').decode(bytes); }
  }
  function ymd(d) { return d.getFullYear() + '-' + App.pad(d.getMonth() + 1, 2) + '-' + App.pad(d.getDate(), 2); }

  /* ---------- Templates ---------- */
  function templateRows(withErrors) {
    var now = new Date(), a = ymd(new Date(now.getFullYear(), now.getMonth(), 1)), z = ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    var rows = [HEADERS];
    function r(o) { rows.push(HEADERS.map(function (k) { return o[k] === undefined ? '' : o[k]; })); }
    var ri = App.isRI();
    function iva(v) { return ri ? v : ''; }
    r({ tipo_comprobante: 'factura', tipo_documento: '99', nombre: 'Consumidor final', condicion_iva: '5', concepto: '2', descripcion: 'Suscripción mensual', importe: '1500,50', alicuota_iva: iva('21') });
    r({ tipo_comprobante: 'factura', tipo_documento: '80', nro_documento: '33693450239', nombre: 'Empresa de prueba SA', condicion_iva: '1', concepto: '2', descripcion: 'Servicio de consultoría', importe: '2500', alicuota_iva: iva('21'), servicio_desde: a, servicio_hasta: z, vencimiento_pago: z });
    r({ tipo_comprobante: 'factura', tipo_documento: '80', nro_documento: '30500010912', nombre: 'Otra empresa de prueba SA', condicion_iva: '1', concepto: '2', descripcion: 'Desarrollo de software', importe: '12000', alicuota_iva: iva('21') });
    r({ tipo_comprobante: 'factura', tipo_documento: '96', nro_documento: '30123456', nombre: 'Cliente con DNI', condicion_iva: '5', concepto: '2', descripcion: 'Clase particular', importe: '800', alicuota_iva: iva('21') });
    r({ tipo_comprobante: 'factura', tipo_documento: '80', nro_documento: '33693450239', nombre: 'Empresa de prueba SA', condicion_iva: '1', concepto: '1', descripcion: 'Venta de libros', importe: '45000', alicuota_iva: iva('10,5') });
    if (withErrors) {
      r({ tipo_documento: '80', nro_documento: '20123456789', nombre: 'CUIT con dígito verificador incorrecto', condicion_iva: '1', concepto: '2', descripcion: 'Servicio', importe: '1000' });
      r({ tipo_documento: '80', nro_documento: '33693450239', nombre: 'Falta la condición de IVA', concepto: '2', descripcion: 'Servicio', importe: '1000' });
      r({ tipo_documento: '99', condicion_iva: '5', concepto: '2', descripcion: 'Importe en cero', importe: '0' });
      r({ tipo_documento: '99', condicion_iva: '5', concepto: '7', descripcion: 'Concepto inexistente', importe: '500' });
      r({ tipo_documento: '99', condicion_iva: '5', concepto: '2', descripcion: 'Fechas al revés', importe: '500', servicio_desde: z, servicio_hasta: a });
      r({ tipo_comprobante: 'nota de credito', tipo_documento: '99', condicion_iva: '5', concepto: '2', descripcion: 'Nota de crédito sin factura asociada', importe: '500' });
      if (ri) {
        r({ tipo_documento: '96', nro_documento: '30123456', nombre: 'Factura A a un cliente sin CUIT', condicion_iva: '1', concepto: '2', descripcion: 'Servicio', importe: '1000', alicuota_iva: '21' });
        r({ tipo_documento: '99', condicion_iva: '5', concepto: '2', descripcion: 'Alícuota inexistente', importe: '1000', alicuota_iva: '19' });
      } else {
        r({ tipo_comprobante: '6', tipo_documento: '99', condicion_iva: '5', concepto: '2', descripcion: 'Factura B desde un emisor monotributista', importe: '1000' });
      }
      r({ tipo_comprobante: 'factura', tipo_documento: '99', nombre: 'Consumidor final', condicion_iva: '5', concepto: '2', descripcion: 'Suscripción mensual', importe: '1500,50', alicuota_iva: iva('21') });
    }
    return rows;
  }

  /* ---------- View ---------- */
  App.register('lote', {
    title: 'Facturación masiva', nav: 'Facturación masiva', icon: 'upload', group: 'facturacion',
    sub: 'Cargá un archivo CSV y ARCA autoriza las facturas del lote, una por una',
    render: function (page) {
      var S = App.state.lote = App.state.lote || { phase: 'empty', filter: 'all', confirm: false };
      var body = h('section', { class: 'card s12' });
      var detail = h('section', { class: 'card s12 print-me', style: 'display:none' });
      var fileInput = h('input', { type: 'file', id: 'loteFile', accept: '.csv,.txt,text/csv', style: 'position:absolute;opacity:0;width:1px;height:1px' });
      var notice = h('div', { class: 'stack' });
      var tableWrapEl = null;

      function say(kind, title, text) {
        App.clear(notice);
        if (title) notice.appendChild(h('div', { class: 'banner ' + kind }, h('div', null, h('b', null, title), text ? h('span', null, text) : null)));
      }

      /* ----- load and validate ----- */
      async function handleFile(file) {
        if (!file) return;
        if (S.phase === 'running') return;
        say('', '');
        if (/\.xlsx?$/i.test(file.name)) { say('warn', 'Ese archivo es de Excel', 'En Excel elegí Archivo, Guardar como, "CSV UTF-8 (delimitado por comas)" y cargá el archivo guardado.'); return; }
        if (file.size > 2000000) { say('bad', 'El archivo es demasiado grande', 'El máximo es 2 MB.'); return; }
        var text = decode(await file.arrayBuffer());
        if (text === null) { say('warn', 'Ese archivo es de Excel', 'Guardalo como CSV desde Excel y volvé a cargarlo.'); return; }
        var parsed = parseCsv(text);
        if (!parsed.rows.length) { say('bad', 'No encontré filas para procesar', 'El archivo debe tener una fila de títulos y al menos una fila de datos.'); return; }
        if (parsed.rows.length > MAX_ROWS) { say('bad', 'El archivo tiene ' + parsed.rows.length + ' filas', 'El máximo por lote es ' + MAX_ROWS + '. Dividilo en varios archivos.'); return; }
        S.phase = 'loading'; S.fileName = file.name; draw();
        var v = await App.post({ svc: 'WSFE', op: 'Validación de lote (local)' }, '/api/lote/validar', { rows: parsed.rows.map(function (r) { return { line: r.line, data: r.data }; }) });
        if (!v.ok) { S.phase = 'empty'; draw(); App.clear(notice); notice.appendChild(App.errorBanner(v, 'No se pudo validar el archivo')); return; }
        S.headers = parsed.headers; S.delim = parsed.delim; S.valid = v;
        S.conds = {}; (v.conds || []).forEach(function (c) { S.conds[c.id] = c.desc; });
        S.items = parsed.rows.map(function (r, i) { return { line: r.line, data: r.data, cells: r.cells, v: v.rows[i], status: '', res: null }; });
        S.phase = 'preview'; S.filter = 'all'; S.confirm = false; S.sel = null; S.abort = '';
        App.mark('lote'); draw(); renderDetail();
      }
      fileInput.addEventListener('change', function () { var f = fileInput.files[0]; fileInput.value = ''; handleFile(f); });

      /* ----- emission ----- */
      async function run() {
        var queue = S.items.filter(function (it) { return it.v.ok; });
        if (!queue.length) return;
        var okProd = await App.confirmProd([['Archivo', S.fileName], ['Comprobantes a emitir', String(queue.length)], ['Importe total', App.money(S.valid.summary.importeTotal)]]);
        if (!okProd) return;
        S.phase = 'running'; S.t0 = Date.now(); S.done = 0; S.total = queue.length; S.abort = ''; S.sel = null;
        S.items.forEach(function (it) { it.status = it.v.ok ? 'queued' : 'skipped'; it.res = null; });
        var guard = function (e) { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', guard);
        S.redraw(); S.redrawDetail();
        var fails = 0;
        for (var i = 0; i < queue.length; i++) {
          var it = queue[i];
          if (S.stop) { S.abort = 'Detuviste el lote. Las filas restantes quedaron sin emitir.'; break; }
          it.status = 'running'; S.current = it; S.redraw();
          var r = await App.post({ svc: 'WSFE', op: 'FECAESolicitar (fila ' + it.line + ')' }, '/api/lote/fila', { data: it.data, confirmProduccion: App.isProd() });
          it.res = r;
          if (r.ok && r.resultado === 'A') {
            it.status = 'ok'; fails = 0;
            if (it.v.norm.nombre) App.rememberName(r.cbteTipo, r.numero, it.v.norm.nombre);
          } else if (r.ok) { it.status = 'rej'; fails = 0; }
          else {
            it.status = 'err'; fails++;
            if (r.code === 'NETWORK' || /^TA_/.test(r.code || '') || /servidor local/.test(r.error || '') || fails >= 5) {
              S.abort = r.code === 'NETWORK' ? 'Se perdió la conexión con ARCA en la fila ' + it.line + ' y no se pudo confirmar el resultado. Revisá la pantalla Emitidos antes de volver a cargar el archivo.' : 'El lote se detuvo: ' + r.error;
              S.done++; break;
            }
          }
          S.done++; S.redraw();
        }
        S.items.forEach(function (x) { if (x.status === 'queued') x.status = 'stopped'; });
        window.removeEventListener('beforeunload', guard);
        S.stop = false; S.phase = 'done'; S.current = null;
        App.state.emitidos = null;
        var ok = S.items.filter(function (x) { return x.status === 'ok'; }).length;
        App.log('Lote de facturas: ' + ok + ' autorizadas de ' + S.total);
        S.t1 = Date.now();
        S.redraw(); S.redrawDetail();
      }

      /* ----- pieces ----- */
      function kpi(label, value, extra) { return h('div', { class: 'kpi' }, h('small', null, label), h('b', null, value), extra ? h('span', null, extra) : null); }
      function badge(cls, t) { return h('span', { class: 'badge ' + cls }, t); }
      function statusCell(it) {
        switch (it.status) {
          case 'queued': return badge('info', 'En cola');
          case 'running': return h('span', null, h('span', { class: 'spin' }), ' Emitiendo');
          case 'ok': return badge('good', 'Autorizada');
          case 'rej': return badge('bad', 'Rechazada');
          case 'err': return badge('bad', 'Con error');
          case 'stopped': return badge('warn', 'Sin emitir');
          case 'skipped': return badge('warn', 'Omitida');
        }
        if (!it.v.ok) return badge('bad', 'Con errores');
        return it.v.warnings.length ? badge('warn', 'Lista con avisos') : badge('good', 'Lista');
      }
      function messages(it) {
        var out = [], res = it.res;
        if (it.status === 'ok') {
          if (res.recuperado) out.push(h('div', { class: 'msg warn' }, 'Se perdió la respuesta de ARCA y el comprobante se recuperó consultándolo.'));
          (res.observaciones || []).forEach(function (o) { out.push(h('div', { class: 'msg warn' }, o.code + ' ' + o.msg)); });
        } else if (it.status === 'rej') {
          (res.errores || []).concat(res.observaciones || []).forEach(function (o) { out.push(h('div', { class: 'msg bad' }, o.code + ' ' + o.msg)); });
          if (!out.length) out.push(h('div', { class: 'msg bad' }, 'ARCA rechazó el comprobante.'));
        } else if (it.status === 'err') {
          out.push(h('div', { class: 'msg bad' }, res && res.error ? res.error : 'No se pudo emitir.'));
        } else {
          it.v.errors.forEach(function (e) { out.push(h('div', { class: 'msg bad' }, e)); });
          if (it.v.ok) it.v.warnings.forEach(function (e) { out.push(h('div', { class: 'msg warn' }, e)); });
        }
        return out;
      }
      function docText(it) {
        var n = it.v.norm;
        if (n) return n.docTipo === 99 ? 'Consumidor final' : (App.DOCS[n.docTipo] || 'Doc') + ' ' + (n.docTipo === 96 ? n.docNro : App.fmtCuit(n.docNro));
        var t = pick(it.data, ['tipo_documento', 'tipo_doc', 'doc_tipo', 'documento_tipo']), d = pick(it.data, ['nro_documento', 'numero_documento', 'nro_doc', 'documento', 'doc_nro', 'cuit', 'dni']);
        return (t + ' ' + d).trim() || '';
      }
      function tipoText(it) {
        var t = it.res && it.res.cbteTipo ? it.res.cbteTipo : (it.v.norm ? it.v.norm.tipo : 0);
        var base = App.TIPOS[t] || '';
        return it.res && it.res.numero ? base + ' ' + App.voucherNo(it.res.ptoVta, it.res.numero) : base;
      }
      function amountText(it) {
        if (it.v.norm) return App.money(it.v.norm.importe);
        return pick(it.data, ['importe', 'importe_total', 'total', 'monto']);
      }
      function nameOf(it) { return (it.v.norm && it.v.norm.nombre) || pick(it.data, ['nombre', 'cliente', 'razon_social', 'denominacion']); }
      function voucherOf(it) {
        var n = it.v.norm, r = it.res;
        return { tipo: r.cbteTipo, ptoVta: r.ptoVta, numero: r.numero, fecha: r.fecha,
          receptor: { docTipo: n.docTipo, docNro: n.docNro, nombre: n.nombre || (n.docTipo === 99 ? 'Consumidor final' : ''), condTxt: S.conds && S.conds[n.condIva] ? S.conds[n.condIva] : '' },
          items: (r.items && r.items.length ? r.items : [{ qty: 1, price: n.importe }]).map(function (x) { return { desc: n.descripcion || (n.concepto === 1 ? 'Productos' : n.concepto === 3 ? 'Productos y servicios' : 'Servicios'), qty: x.qty, price: x.price, iva: x.iva }; }),
          neto: r.neto, ivaTotal: r.ivaTotal, alicuotas: r.alicuotas || [],
          concepto: n.concepto, servDesde: iso(n.servDesde), servHasta: iso(n.servHasta), vtoPago: iso(n.vtoPago),
          total: r.importe, cae: r.cae, caeVto: r.caeVto, estado: 'aprobado' };
      }
      function iso(c) { c = String(c || ''); return c.length === 8 ? c.slice(0, 4) + '-' + c.slice(4, 6) + '-' + c.slice(6) : ''; }
      function resultsCsv() {
        var rows = [['fila', 'estado', 'tipo_comprobante', 'punto_venta', 'numero', 'fecha', 'tipo_documento', 'nro_documento', 'nombre', 'importe_neto', 'iva', 'importe', 'cae', 'cae_vencimiento', 'mensajes']];
        var label = { ok: 'Autorizada', rej: 'Rechazada', err: 'Con error', skipped: 'Omitida', stopped: 'Sin emitir' };
        S.items.forEach(function (it) {
          var r = it.res || {}, n = it.v.norm || {};
          var msgs = it.status === 'ok' ? (r.observaciones || []).map(function (o) { return o.code + ' ' + o.msg; })
            : it.status === 'rej' ? (r.errores || []).concat(r.observaciones || []).map(function (o) { return o.code + ' ' + o.msg; })
            : it.status === 'err' ? [r.error || ''] : it.v.errors;
          rows.push([it.line, label[it.status] || '', r.cbteTipo || n.tipo || '', r.ptoVta || '', r.numero || '', r.fecha || '', n.docTipo || '', n.docNro || '', n.nombre || '', r.neto !== undefined ? num(r.neto) : '', r.ivaTotal !== undefined ? num(r.ivaTotal) : '', r.importe !== undefined ? num(r.importe) : (n.importe !== undefined ? num(n.importe) : ''), r.cae || '', r.caeVto || '', msgs.join(' | ')]);
        });
        return toCsv(rows);
      }
      function errorsCsv() {
        var rows = [S.headers.concat(['errores'])];
        S.items.filter(function (it) { return !it.v.ok; }).forEach(function (it) {
          var cells = S.headers.map(function (_, j) { return it.cells[j] === undefined ? '' : it.cells[j]; });
          rows.push(cells.concat([it.v.errors.join(' | ')]));
        });
        return toCsv(rows);
      }
      function printAll() {
        var oks = S.items.filter(function (it) { return it.status === 'ok'; });
        if (!oks.length) return;
        var box = h('section', { class: 'card s12 print-me' });
        oks.forEach(function (it, i) { box.appendChild(h('div', { style: i < oks.length - 1 ? 'break-after:page;page-break-after:always' : '' }, App.voucher(voucherOf(it)))); });
        detail.classList.add('no-print');
        page.appendChild(box);
        setTimeout(function () { window.print(); box.remove(); detail.classList.remove('no-print'); }, 60);
      }

      function renderDetail() {
        App.clear(detail);
        var it = S.sel;
        if (!it || it.status !== 'ok') { detail.style.display = 'none'; return; }
        detail.style.display = '';
        detail.appendChild(h('header', { class: 'no-print' }, h('div', null, h('h2', null, 'Comprobante de la fila ' + it.line), h('p', { class: 'lead' }, App.TIPOS[it.res.cbteTipo] + ' ' + App.voucherNo(it.res.ptoVta, it.res.numero)))));
        detail.appendChild(App.voucher(voucherOf(it)));
        detail.appendChild(h('div', { class: 'btnrow no-print' },
          h('button', { class: 'btn primary', type: 'button', onclick: function () { window.print(); } }, App.ic('print'), 'Imprimir o guardar PDF'),
          h('button', { class: 'btn', type: 'button', onclick: function () { var r = it.res; App.go('verificar', { pick: { tipo: r.cbteTipo, ptoVta: r.ptoVta, numero: r.numero, fecha: r.fecha, importe: r.importe, cae: r.cae, docTipo: r.docTipo, docNro: r.docNro } }); } }, 'Verificar en ARCA')));
        detail.appendChild(App.techBlock(it.res.request, it.res.response));
      }

      /* ----- main body ----- */
      function draw() {
        if (!page.isConnected) return;
        var keep = tableWrapEl ? tableWrapEl.scrollTop : 0;
        App.clear(body); tableWrapEl = null;
        if (S.phase === 'empty') { body.appendChild(h('div', { class: 'empty' }, 'Todavía no cargaste ningún archivo. Descargá la plantilla, completala y cargala arriba.')); return; }
        if (S.phase === 'loading') { body.appendChild(h('div', { class: 'empty' }, h('span', { class: 'spin' }), ' Validando ' + S.fileName + '…')); return; }

        var items = S.items, sum = S.valid.summary, running = S.phase === 'running', done = S.phase === 'done';
        var cnt = function (st) { return items.filter(function (x) { return x.status === st; }).length; };
        var okSum = items.filter(function (x) { return x.status === 'ok'; }).reduce(function (a, x) { return a + x.res.importe; }, 0);

        body.appendChild(h('header', null,
          h('div', null, h('h2', null, done ? 'Resultado del lote' : running ? 'Emitiendo el lote' : 'Vista previa del lote'), h('p', { class: 'lead' }, S.fileName + ' · ' + items.length + ' filas · separador ' + (S.delim === ';' ? 'punto y coma' : S.delim === ',' ? 'coma' : 'tabulación'))),
          running ? null : h('label', { class: 'btn', for: 'loteFile' }, App.ic('upload'), 'Elegir otro archivo')));

        if (S.valid.missingColumns && S.valid.missingColumns.length) body.appendChild(h('div', { class: 'banner bad' }, h('div', null, h('b', null, 'Faltan columnas obligatorias'), h('span', null, S.valid.missingColumns.join(', ') + '. Descargá la plantilla para ver los títulos correctos.'))));
        if (S.valid.unknownColumns && S.valid.unknownColumns.length) body.appendChild(h('div', { class: 'banner info' }, h('div', null, h('b', null, 'Columnas que se ignoran'), h('span', null, S.valid.unknownColumns.join(', ')))));

        if (done || running) {
          body.appendChild(h('div', { class: 'kpis' },
            kpi('Autorizadas', String(cnt('ok')), App.money(okSum)),
            kpi('Rechazadas o con error', String(cnt('rej') + cnt('err'))),
            kpi('Omitidas o sin emitir', String(cnt('skipped') + cnt('stopped') + cnt('queued'))),
            kpi(running ? 'Avance' : 'Duración', running ? S.done + ' de ' + S.total : Math.round(((S.t1 || Date.now()) - S.t0) / 1000) + ' s')));
        } else {
          body.appendChild(h('div', { class: 'kpis' },
            kpi('Filas leídas', String(sum.total)), kpi('Listas para emitir', String(sum.validas), sum.conAvisos ? sum.conAvisos + ' con avisos' : ''),
            kpi('Con errores', String(sum.conErrores), sum.conErrores ? 'No se emiten' : ''), kpi('Importe a facturar', App.money(sum.importeTotal))));
        }

        if (running) {
          var pct = S.total ? Math.round((S.done / S.total) * 100) : 0;
          var el = (Date.now() - S.t0) / 1000, eta = S.done ? Math.round((el / S.done) * (S.total - S.done)) : 0;
          body.appendChild(h('div', { class: 'stack' },
            h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) }, h('i', { style: 'width:' + pct + '%' })),
            h('div', { class: 'btnrow' }, h('span', { class: 'muted' }, S.done + ' de ' + S.total + (S.current ? ' · fila ' + S.current.line : '') + (S.done ? ' · quedan unos ' + eta + ' s' : '')),
              h('button', { class: 'btn sm danger', type: 'button', disabled: S.stop, onclick: function () { S.stop = true; S.redraw(); } }, S.stop ? 'Deteniendo al terminar esta fila…' : 'Detener'))));
        }
        if (S.abort) body.appendChild(h('div', { class: 'banner ' + (done && !/Detuviste/.test(S.abort) ? 'bad' : 'warn') }, h('div', null, h('b', null, 'El lote no se completó'), h('span', null, S.abort))));

        if (S.phase === 'preview') {
          var chk = h('input', { type: 'checkbox', id: 'loteOk', checked: S.confirm || null });
          var go = h('button', { class: 'btn primary', type: 'button', disabled: !S.confirm || !sum.validas, onclick: run }, App.ic('invoice'), 'Emitir ' + sum.validas + ' comprobantes');
          chk.addEventListener('change', function () { S.confirm = chk.checked; go.disabled = !S.confirm || !sum.validas; });
          body.appendChild(h('div', { class: 'banner ' + (sum.validas ? 'info' : 'bad') }, h('div', null,
            h('b', null, sum.validas ? 'Se van a emitir ' + sum.validas + ' comprobantes por ' + App.money(sum.importeTotal) : 'No hay filas listas para emitir'),
            h('span', null, sum.validas ? (sum.conErrores ? 'Las ' + sum.conErrores + ' filas con errores se omiten. Podés descargarlas, corregirlas y cargarlas en otro lote. ' : '') + (App.isProd() ? 'Estás en PRODUCCIÓN: los comprobantes tienen validez fiscal y no se pueden borrar.' : 'Es el ambiente de pruebas de ARCA: los comprobantes no tienen validez fiscal y no se pueden borrar.') : 'Corregí los errores del archivo y volvé a cargarlo.'))));
          if (sum.validas) body.appendChild(h('div', { class: 'btnrow' }, h('label', { style: 'display:flex;align-items:center;gap:8px;cursor:pointer' }, chk, h('span', null, 'Revisé la vista previa y quiero emitir el lote')), go));
        }

        var f = S.filter;
        var seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Filtro' });
        [['all', 'Todas'], ['bad', 'Con errores'], ['ok', done ? 'Autorizadas' : 'Listas']].forEach(function (o) {
          seg.appendChild(h('button', { type: 'button', 'aria-pressed': String(o[0] === f), onclick: function () { S.filter = o[0]; draw(); } }, o[1]));
        });
        var actions = h('div', { class: 'btnrow' }, seg);
        if (!running && items.some(function (x) { return !x.v.ok; })) actions.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { download('filas-con-errores.csv', errorsCsv()); } }, App.ic('download'), 'Descargar filas con errores'));
        if (done) {
          actions.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { download('resultado-lote.csv', resultsCsv()); } }, App.ic('download'), 'Descargar resultado (CSV)'));
          if (cnt('ok')) actions.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: printAll }, App.ic('print'), 'Imprimir todos los comprobantes'));
          actions.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { App.go('emitidos'); } }, 'Ver en Emitidos'));
        }
        body.appendChild(actions);

        var visible = items.filter(function (it) {
          if (f === 'all') return true;
          if (f === 'bad') return it.status ? (it.status === 'rej' || it.status === 'err' || it.status === 'skipped') : !it.v.ok;
          return it.status ? it.status === 'ok' : it.v.ok;
        });
        var tbody = h('tbody');
        visible.forEach(function (it) {
          var clickable = it.status === 'ok';
          tbody.appendChild(h('tr', { class: (clickable ? 'click' : '') + (S.sel === it ? ' sel' : ''), tabindex: clickable ? 0 : null, onclick: clickable ? function () { S.sel = it; renderDetail(); draw(); detail.scrollIntoView({ behavior: 'smooth', block: 'start' }); } : null },
            h('td', { class: 'num' }, String(it.line)), h('td', null, statusCell(it)), h('td', null, tipoText(it)), h('td', null, nameOf(it)), h('td', null, docText(it)),
            h('td', { class: 'num' }, amountText(it)), h('td', { class: 'mono' }, it.res && it.res.cae ? it.res.cae : ''), h('td', { style: 'white-space:normal;min-width:260px;max-width:380px' }, messages(it))));
        });
        if (!visible.length) tbody.appendChild(h('tr', null, h('td', { colspan: 8, class: 'muted' }, 'No hay filas para mostrar con este filtro.')));
        tableWrapEl = h('div', { class: 'tablewrap', style: 'max-height:62vh' }, h('table', null,
          h('thead', null, h('tr', null, ['Fila', 'Estado', 'Comprobante', 'Cliente', 'Documento', 'Importe', 'CAE', 'Detalle'].map(function (t, i) { return h('th', { class: i === 0 || i === 5 ? 'num' : '' }, t); }))), tbody));
        body.appendChild(tableWrapEl);
        if (done) body.appendChild(h('p', { class: 'hint' }, 'Tocá una fila autorizada para ver el comprobante con su QR.'));
        tableWrapEl.scrollTop = keep;
      }

      /* ----- static top cards ----- */
      var drop = h('label', { class: 'drop', for: 'loteFile' },
        fileInput,
        h('span', { html: App.icon('upload'), style: 'display:inline-flex;width:34px;height:34px' }),
        h('b', null, 'Arrastrá el archivo CSV acá o tocá para elegirlo'),
        h('span', { class: 'muted' }, 'Hasta ' + MAX_ROWS + ' filas por lote. Acepta separador punto y coma, coma o tabulación.'));
      ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
      ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
      drop.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files[0]; handleFile(f); });

      page.appendChild(h('section', { class: 'card s5' },
        h('header', null, h('div', null, h('h2', null, '1. Preparar el archivo'), h('p', { class: 'lead' }, 'Una fila por comprobante. La plantilla trae los títulos de las columnas y ejemplos.'))),
        h('div', { class: 'btnrow' },
          h('button', { class: 'btn primary', type: 'button', onclick: function () { download('plantilla-facturacion-masiva.csv', toCsv(templateRows(false))); } }, App.ic('download'), 'Descargar plantilla'),
          h('button', { class: 'btn', type: 'button', onclick: function () { download('plantilla-con-errores.csv', toCsv(templateRows(true))); } }, App.ic('download'), 'Plantilla con errores para probar')),
        h('p', { class: 'hint' }, 'Los CUIT de los ejemplos existen en el padrón del ambiente de pruebas. Con Excel en español, el CSV se abre con doble clic. Para guardarlo de nuevo usá "CSV UTF-8".'),
        h('h2', { style: 'font-size:1.25rem' }, '2. Cargar y revisar'),
        drop, notice));

      var guideRows = COLS.map(function (c) {
        return h('tr', null, h('td', { class: 'mono' }, c[0]), h('td', null, c[1]), h('td', { style: 'white-space:normal;min-width:240px' }, c[2]), h('td', { class: 'mono' }, c[3]));
      });
      page.appendChild(h('section', { class: 'card s7' },
        h('header', null, h('div', null, h('h2', null, 'Columnas del archivo'), h('p', { class: 'lead' }, 'Los títulos pueden ir en mayúsculas, con tildes o con espacios. Las columnas que no se reconocen se ignoran.'))),
        h('div', { class: 'tablewrap', style: 'max-height:430px' }, h('table', null, h('thead', null, h('tr', null, ['Columna', 'Obligatoria', 'Valores', 'Ejemplo'].map(function (t) { return h('th', null, t); }))), h('tbody', null, guideRows)))));
      page.appendChild(body);
      page.appendChild(detail);
      S.redraw = draw; S.redrawDetail = renderDetail;
      if (S.phase === 'loading') S.phase = 'empty';
      draw(); renderDetail();
    }
  });

})();
