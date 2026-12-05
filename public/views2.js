/* Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización. */
/* Views: factura, comprobantes emitidos, verificar, remito. */
(function () {
  'use strict';
  var App = window.App, h = App.h;

  /* ---------- Voucher and QR ---------- */
  function qrSvg(text) {
    try { var q = window.qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 3, margin: 0, scalable: true }); }
    catch (e) { return ''; }
  }
  App.qrSvg = qrSvg;
  function qrUrl(v) {
    var p = { ver: 1, fecha: v.fecha, cuit: Number(v.emisor.cuit), ptoVta: v.ptoVta, tipoCmp: v.tipo, nroCmp: v.numero, importe: v.total, moneda: 'PES', ctz: 1,
      tipoDocRec: v.receptor.docTipo, nroDocRec: Number(v.receptor.docNro || 0), tipoCodAut: 'E', codAut: Number(v.cae) };
    return 'https://www.afip.gob.ar/fe/qr/?p=' + btoa(JSON.stringify(p));
  }
  function emisorInfo() {
    var st = App.state.status || {};
    return { cuit: st.cuit || '', nombre: st.razonSocial || 'Emisor sin configurar', cond: st.condicion || '', ptoVta: st.ptoVta || 1,
      domicilio: st.domicilio || '', iibb: st.iibb || '', inicio: st.inicioActividades || '', env: st.env || 'homologacion' };
  }
  App.emisorInfo = emisorInfo;
  var CONCEPTOS = { 1: 'Productos', 2: 'Servicios', 3: 'Productos y servicios' };
  App.CONCEPTOS = CONCEPTOS;
  /* v: {tipo, ptoVta, numero, fecha, receptor:{docTipo,docNro,nombre,condTxt}, concepto, servDesde, servHasta, vtoPago,
        items:[{desc,qty,price,iva}], neto, ivaTotal, alicuotas, total, cae, caeVto, estado} */
  App.voucher = function (v) {
    var em = emisorInfo();
    v.emisor = em;
    var letter = App.LETTER[v.tipo] || 'C';
    var stamp = v.estado === 'borrador' ? 'BORRADOR' : v.estado === 'rechazado' ? 'RECHAZADO' : '';
    var rec = v.receptor || {};
    var docTxt = rec.docTipo === 99 || !rec.docNro || rec.docNro === '0' ? 'Consumidor final' : (App.DOCS[rec.docTipo] || 'Doc') + ' ' + (rec.docTipo === 80 || rec.docTipo === 86 ? App.fmtCuit(rec.docNro) : rec.docNro);
    var qr = v.cae && v.estado === 'aprobado' ? h('div', { class: 'qr', html: qrSvg(qrUrl(v)) }) : h('div', { class: 'qr ph' }, 'El QR aparece al autorizar');
    var concepto = Number(v.concepto || 2);
    var items = v.items || [];
    var amounts = v.neto !== undefined && v.alicuotas ? { neto: v.neto, ivaTotal: v.ivaTotal || 0, total: v.total, alicuotas: v.alicuotas } : App.calcAmounts(items, letter !== 'C');
    var table, totals;
    if (letter === 'A') {
      table = h('table', null, h('thead', null, h('tr', null, h('th', null, 'Descripción'), h('th', { class: 'num' }, 'Cant.'), h('th', { class: 'num' }, 'Precio s/IVA'), h('th', { class: 'num' }, 'IVA'), h('th', { class: 'num' }, 'Subtotal s/IVA'))),
        h('tbody', null, items.map(function (i) { return h('tr', null, h('td', null, i.desc || '—'), h('td', { class: 'num' }, String(i.qty)), h('td', { class: 'num' }, App.money(i.price)), h('td', { class: 'num' }, App.alicLabel(i.iva || 5)), h('td', { class: 'num' }, App.money(i.qty * i.price))); })));
      totals = [['Importe neto gravado', App.money(amounts.neto)]].concat(amounts.alicuotas.map(function (a) { return ['IVA ' + App.alicLabel(a.id), App.money(a.importe)]; }));
    } else if (letter === 'B') {
      table = h('table', null, h('thead', null, h('tr', null, h('th', null, 'Descripción'), h('th', { class: 'num' }, 'Cant.'), h('th', { class: 'num' }, 'Precio'), h('th', { class: 'num' }, 'Subtotal'))),
        h('tbody', null, items.map(function (i) { var k = 1 + App.alicRate(i.iva || 5); return h('tr', null, h('td', null, i.desc || '—'), h('td', { class: 'num' }, String(i.qty)), h('td', { class: 'num' }, App.money(App.r2(i.price * k))), h('td', { class: 'num' }, App.money(App.r2(i.qty * i.price * k)))); })));
      totals = [];
    } else {
      table = h('table', null, h('thead', null, h('tr', null, h('th', null, 'Descripción'), h('th', { class: 'num' }, 'Cant.'), h('th', { class: 'num' }, 'Precio'), h('th', { class: 'num' }, 'Subtotal'))),
        h('tbody', null, items.map(function (i) { return h('tr', null, h('td', null, i.desc || '—'), h('td', { class: 'num' }, String(i.qty)), h('td', { class: 'num' }, App.money(i.price)), h('td', { class: 'num' }, App.money(i.qty * i.price))); })));
      totals = [];
    }
    return h('div', { class: 'voucher', id: 'voucher' },
      stamp ? h('div', { class: 'stamp' + (v.estado === 'rechazado' ? ' rej' : '') }, stamp) : null,
      h('div', { class: 'vh' },
        h('div', { class: 'l' }, h('b', null, em.nombre), h('span', null, 'CUIT ' + App.fmtCuit(em.cuit)), h('br'), h('span', null, em.cond),
          em.domicilio ? [h('br'), h('span', null, em.domicilio)] : null,
          em.iibb ? [h('br'), h('span', null, 'Ingresos Brutos: ' + em.iibb)] : null,
          em.inicio ? [h('br'), h('span', null, 'Inicio de actividades: ' + App.dateAr(em.inicio))] : null),
        h('div', { class: 'm' }, h('div', { class: 'big' }, letter), h('small', null, 'Código ' + App.pad(v.tipo, 2))),
        h('div', { class: 'r' }, h('b', null, (App.TIPOS[v.tipo] || 'Comprobante').toUpperCase()), h('span', null, 'Nº ' + (v.numero ? App.voucherNo(v.ptoVta, v.numero) : App.pad(v.ptoVta, 5) + '-########')), h('br'), h('span', null, 'Fecha ' + App.dateAr(v.fecha)))),
      h('div', { class: 'vp' },
        h('span', null, h('small', null, 'Cliente'), rec.nombre || 'Consumidor final'),
        h('span', null, h('small', null, 'Documento'), docTxt),
        h('span', null, h('small', null, 'Condición frente al IVA'), rec.condTxt || '—'),
        h('span', null, h('small', null, 'Concepto'), CONCEPTOS[concepto] || 'Servicios'),
        concepto !== 1 && v.servDesde ? h('span', null, h('small', null, 'Período facturado'), App.dateAr(v.servDesde) + ' al ' + App.dateAr(v.servHasta)) : null,
        concepto !== 1 && v.vtoPago ? h('span', null, h('small', null, 'Vencimiento del pago'), App.dateAr(v.vtoPago)) : null),
      table,
      h('div', { class: 'vt' },
        totals.map(function (t) { return h('div', { class: 'vtl' }, h('span', null, t[0]), h('span', null, t[1])); }),
        h('span', null, 'Importe total'), h('br'), h('b', null, App.money(amounts.total)),
        letter === 'B' && amounts.ivaTotal ? h('div', { class: 'vtl', style: 'margin-top:6px' }, h('span', null, 'IVA contenido'), h('span', null, App.money(amounts.ivaTotal))) : null),
      h('div', { class: 'vf' }, qr,
        h('div', null, h('div', null, 'CAE Nº ', h('span', { class: 'cae' }, v.cae || 'pendiente')), h('div', null, 'Vencimiento del CAE ' + (v.caeVto ? App.dateAr(v.caeVto) : '—')),
          em.env !== 'produccion' ? h('small', { style: 'color:#6a6478' }, 'Comprobante emitido en el ambiente de pruebas de ARCA, sin validez fiscal.') : h('small', { style: 'color:#6a6478' }, 'Comprobante autorizado por ARCA.'))));
  };
  /* Rows of an issued voucher as items, from the VAT breakdown ARCA returns. */
  App.itemsFromVoucher = function (r, desc) {
    if (r.alicuotas && r.alicuotas.length) return r.alicuotas.map(function (a) { return { desc: desc, qty: 1, price: a.base, iva: a.id }; });
    return [{ desc: desc, qty: 1, price: r.importe, iva: 5 }];
  };
  function print() { window.print(); }
  App.print = print;
  function today() { var d = new Date(); return d.getFullYear() + '-' + App.pad(d.getMonth() + 1, 2) + '-' + App.pad(d.getDate(), 2); }
  App.today = today;

  /* ---------- FACTURA ---------- */
  var CONDS_FALLBACK = [['1', 'IVA Responsable Inscripto'], ['4', 'IVA Sujeto Exento'], ['5', 'Consumidor Final'], ['6', 'Responsable Monotributo'], ['7', 'Sujeto No Categorizado'], ['8', 'Proveedor del Exterior'], ['9', 'Cliente del Exterior'], ['10', 'IVA Liberado – Ley N° 19.640'], ['13', 'Monotributista Social'], ['15', 'IVA No Alcanzado'], ['16', 'Monotributo Trabajador Independiente Promovido']];
  var REJECT_HELP = {
    '10246': 'ARCA exige informar la condición frente al IVA del cliente en todo comprobante (RG 5616). Elegila en el formulario y volvé a emitir.',
    '10016': 'El número de comprobante no es el siguiente al último autorizado. Volvé a intentar: la app vuelve a consultar el último número.',
    '10015': 'El documento del cliente no es válido para el importe de este comprobante. Para importes altos ARCA exige identificar al cliente.'
  };
  App.REJECT_HELP = REJECT_HELP;
  App.register('factura', {
    title: 'Emitir un comprobante', nav: 'Facturar', icon: 'invoice', group: 'facturacion',
    sub: function () { return App.isRI() ? 'Factura o nota de crédito A o B, con IVA discriminado, QR y PDF' : 'Factura o nota de crédito C autorizada por ARCA, con vista previa, QR y PDF'; },
    render: async function (page, prm) {
      var homo = !App.isProd(), ri = App.isRI();
      var st = { kind: 'F', docTipo: 99, docNro: '', nombre: '', iva: '5', concepto: 2, servDesde: today(), servHasta: today(), vtoPago: today(),
        items: [{ desc: '', qty: 1, price: 0, iva: 5 }], asoc: null, view: null };
      var conds = CONDS_FALLBACK, aIds = ['1', '6', '13', '16'];
      App.get({ svc: 'WSFE', op: 'FEParamGetCondicionIvaReceptor' }, '/api/params?name=condicion-iva-receptor').then(function (r) {
        if (r.ok && r.rows.length) {
          conds = r.rows.map(function (x) { return [x.id, x.desc]; });
          if (ri) aIds = r.rows.filter(function (x) { return String(x.clase || '').indexOf('A') >= 0; }).map(function (x) { return String(x.id); });
          fillConds(); update();
        }
      });
      function letter() { return ri ? (aIds.indexOf(String(st.iva)) >= 0 ? 'A' : 'B') : 'C'; }
      function tipo() { return st.asoc && st.kind !== 'F' ? App.TYPE_OF[App.LETTER[st.asoc.tipo]][st.kind] : App.TYPE_OF[letter()][st.kind]; }

      var docSel = h('select', { id: 'fDocT' }, [[99, 'Consumidor final (sin documento)'], [80, 'CUIT'], [96, 'DNI'], [86, 'CUIL']].map(function (d) { return h('option', { value: d[0] }, d[1]); }));
      var docIn = h('input', { id: 'fDoc', inputmode: 'numeric', autocomplete: 'off', placeholder: 'Número' });
      var buscarBtn = h('button', { class: 'btn', type: 'button' }, App.ic('search'), 'Buscar');
      var nomIn = h('input', { id: 'fNom', placeholder: 'Nombre o razón social', autocomplete: 'off', maxlength: '80' });
      var ivaSel = h('select', { id: 'fIva' });
      var conceptoSel = h('select', { id: 'fConc' }, [1, 2, 3].map(function (c) { return h('option', { value: c }, CONCEPTOS[c]); }));
      var dDesde = h('input', { id: 'fDesde', type: 'date', value: st.servDesde }), dHasta = h('input', { id: 'fHasta', type: 'date', value: st.servHasta }), dVto = h('input', { id: 'fVto', type: 'date', value: st.vtoPago });
      var datesBox = h('div', { class: 'form three', style: 'grid-column:1/-1' },
        h('div', { class: 'field' }, h('label', { for: 'fDesde' }, 'Servicio desde'), dDesde),
        h('div', { class: 'field' }, h('label', { for: 'fHasta' }, 'Servicio hasta'), dHasta),
        h('div', { class: 'field' }, h('label', { for: 'fVto' }, 'Vencimiento del pago'), dVto));
      var asocSel = h('select', { id: 'fAsoc' });
      var asocField = h('div', { class: 'field wide', hidden: true }, h('label', { for: 'fAsoc', class: 'req' }, 'Factura que se anula'), asocSel, h('span', { class: 'hint' }, 'La nota de crédito tiene que referirse a una factura ya autorizada, de la misma letra.'));
      var itemsBody = h('tbody');
      var totalsBox = h('div', { class: 'tablewrap', style: 'margin-left:auto;min-width:260px' });
      var result = h('div', { class: 'stack no-print' });
      var previewHost = h('div');
      var emit = h('button', { class: 'btn primary', type: 'submit' }, 'Emitir factura');
      var tipoSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Tipo de comprobante' });
      var letterBadge = h('span', { class: 'badge info', style: 'font-size:.85rem;padding:5px 12px' });

      function fillConds() {
        var cur = st.iva; App.clear(ivaSel);
        if (homo && !ri) ivaSel.appendChild(h('option', { value: '' }, '(Sin informar: ARCA lo rechaza)'));
        conds.forEach(function (c) { ivaSel.appendChild(h('option', { value: c[0] }, c[1] + (ri ? (aIds.indexOf(String(c[0])) >= 0 ? ' · recibe A' : ' · recibe B') : ''))); });
        ivaSel.value = cur;
      }
      function amounts() { return App.calcAmounts(st.items, ri); }
      function condTxt() { var f = conds.filter(function (c) { return c[0] === st.iva; })[0]; return f ? f[1] : '(sin informar)'; }
      function docNum() { return st.docTipo === 99 ? '0' : String(st.docNro || '').replace(/\D/g, ''); }
      function draft() {
        var a = amounts();
        return { tipo: tipo(), ptoVta: emisorInfo().ptoVta, numero: null, fecha: today(),
          receptor: { docTipo: st.docTipo, docNro: docNum(), nombre: st.nombre || (st.docTipo === 99 ? 'Consumidor final' : ''), condTxt: condTxt() },
          concepto: st.concepto, servDesde: st.servDesde, servHasta: st.servHasta, vtoPago: st.vtoPago,
          items: st.items.filter(function (i) { return i.desc || i.price; }), neto: a.neto, ivaTotal: a.ivaTotal, alicuotas: a.alicuotas, total: a.total, estado: 'borrador' };
      }
      function preview(v) { App.clear(previewHost); previewHost.appendChild(App.voucher(v || draft())); }
      function drawTotals() {
        var a = amounts(); App.clear(totalsBox);
        var rows = ri ? [['Neto gravado', a.neto]].concat(a.alicuotas.map(function (x) { return ['IVA ' + App.alicLabel(x.id), x.importe]; })) : [];
        rows.push(['Total', a.total]);
        totalsBox.appendChild(h('table', { class: 'kv' }, h('tbody', null, rows.map(function (r, i) { return h('tr', null, h('td', { class: 'k', style: 'white-space:nowrap' }, r[0]), h('td', { class: 'num', style: i === rows.length - 1 ? 'font-weight:700;font-size:1.1rem' : null }, App.money(r[1]))); }))));
      }
      function update() {
        var t = tipo();
        letterBadge.textContent = 'Se emite: ' + App.TIPOS[t];
        emit.textContent = 'Emitir ' + App.TIPOS[t].toLowerCase().replace(/ ([abc])$/, function (m, l) { return ' ' + l.toUpperCase(); });
        drawTotals(); if (!st.view) preview();
      }
      function syncDoc() {
        var cf = st.docTipo === 99;
        docIn.disabled = cf; buscarBtn.disabled = st.docTipo !== 80;
        if (cf) { docIn.value = ''; st.docNro = ''; if (!st.iva || st.iva === '1' || st.iva === '6') { st.iva = '5'; ivaSel.value = '5'; } }
        docIn.placeholder = cf ? 'No hace falta' : st.docTipo === 96 ? '7 u 8 dígitos' : '11 dígitos';
      }
      function syncConcepto() { datesBox.hidden = st.concepto === 1; }
      function drawItems() {
        App.clear(itemsBody);
        st.items.forEach(function (it, idx) {
          var sub = h('td', { class: 'num', style: 'vertical-align:middle' });
          function upSub() { sub.textContent = App.money(it.qty * it.price); }
          var d = h('input', { value: it.desc, placeholder: 'Descripción', 'aria-label': 'Descripción del renglón ' + (idx + 1), maxlength: '120', oninput: function () { it.desc = d.value; update(); } });
          var q = h('input', { type: 'number', min: '0.01', step: '0.01', value: it.qty, 'aria-label': 'Cantidad', style: 'text-align:right', oninput: function () { it.qty = Number(q.value); upSub(); update(); } });
          var p = h('input', { type: 'number', min: '0', step: '0.01', value: it.price || '', placeholder: '0,00', 'aria-label': ri ? 'Precio unitario sin IVA' : 'Precio unitario', style: 'text-align:right', oninput: function () { it.price = Number(p.value); upSub(); update(); } });
          var iv = ri ? h('select', { 'aria-label': 'Alícuota de IVA', style: 'min-height:36px;padding:4px 6px;min-width:92px' }, App.ALICUOTAS.map(function (a) { return h('option', { value: a[0], selected: Number(it.iva) === a[0] }, a[1]); })) : null;
          if (iv) iv.addEventListener('change', function () { it.iva = Number(iv.value); update(); });
          upSub();
          itemsBody.appendChild(h('tr', null, h('td', { style: 'min-width:180px' }, d), h('td', { style: 'width:84px' }, q), h('td', { style: 'width:130px' }, p), ri ? h('td', { style: 'min-width:104px' }, iv) : null, sub,
            h('td', { style: 'width:44px' }, h('button', { class: 'xbtn', type: 'button', 'aria-label': 'Quitar renglón', onclick: function () { if (st.items.length > 1) { st.items.splice(idx, 1); drawItems(); update(); } } }, '×'))));
        });
      }
      function setKind(k) {
        st.kind = k; if (st.view && App.KIND[st.view.tipo] === 'F') st.lastFactura = st.view; st.view = null; App.clear(result);
        Array.prototype.forEach.call(tipoSeg.children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-k') === k)); });
        asocField.hidden = k !== 'NC';
        if (k === 'NC') loadAsoc(); else st.asoc = null;
        update();
      }
      function loadAsoc() {
        function fill(rows) {
          App.clear(asocSel);
          var ok = rows.filter(function (r) { return App.KIND[r.cbteTipo] === 'F' && r.resultado === 'A'; });
          if (!ok.length) asocSel.appendChild(h('option', { value: '' }, 'No hay facturas para anular'));
          ok.forEach(function (r) { var o = h('option', { value: r.cbteTipo + '-' + r.numero }, App.TIPOS[r.cbteTipo] + ' ' + App.voucherNo(r.ptoVta, r.numero) + ' · ' + App.dateAr(r.fecha) + ' · ' + App.money(r.importe)); o._r = r; asocSel.appendChild(o); });
          if (st.asoc && !ok.some(function (r) { return r.numero === st.asoc.nro && r.cbteTipo === st.asoc.tipo; }) && st.lastFactura) {
            var lf = st.lastFactura;
            var o2 = h('option', { value: st.asoc.tipo + '-' + st.asoc.nro }, App.TIPOS[st.asoc.tipo] + ' ' + App.voucherNo(st.asoc.ptoVta, st.asoc.nro) + ' · ' + App.money(lf.total));
            o2._r = { cbteTipo: lf.tipo, numero: lf.numero, ptoVta: lf.ptoVta, importe: lf.total, docTipo: lf.receptor.docTipo, docNro: lf.receptor.docNro, condIva: lf.condIva, concepto: lf.concepto, alicuotas: lf.alicuotas };
            asocSel.appendChild(o2);
            if (asocSel.options[0] && !asocSel.options[0].value) asocSel.remove(0);
          }
          if (st.asoc) asocSel.value = st.asoc.tipo + '-' + st.asoc.nro;
          if (asocSel.selectedIndex < 0 && asocSel.options.length) asocSel.selectedIndex = 0;
          applyAsoc();
        }
        if (App.state.emitidos) fill(App.state.emitidos.rows);
        else App.get({ svc: 'WSFE', op: 'FECompConsultar (varios)' }, '/api/emitidos?limit=15').then(function (r) { if (r.ok) { App.state.emitidos = r; fill(r.rows); } });
      }
      function applyAsoc() {
        var o = asocSel.options[asocSel.selectedIndex];
        if (!o || !o._r) { st.asoc = null; update(); return; }
        var r = o._r;
        st.asoc = { tipo: r.cbteTipo, ptoVta: r.ptoVta || emisorInfo().ptoVta, nro: r.numero };
        st.items = App.itemsFromVoucher(r, 'Anulación de ' + App.TIPOS[r.cbteTipo] + ' ' + App.voucherNo(st.asoc.ptoVta, r.numero));
        var dt = Number(r.docTipo) || 99;
        st.docTipo = dt; docSel.value = String(dt); st.docNro = dt === 99 ? '' : r.docNro; docIn.value = st.docNro; syncDoc();
        if (r.condIva) { st.iva = String(r.condIva); ivaSel.value = st.iva; }
        st.concepto = Number(r.concepto) || 2; conceptoSel.value = String(st.concepto); syncConcepto();
        st.nombre = App.knownName(r.cbteTipo, r.numero) || st.nombre; nomIn.value = st.nombre;
        drawItems(); update();
      }
      asocSel.addEventListener('change', applyAsoc);

      async function buscar() {
        var c = docIn.value.replace(/\D/g, '');
        if (c.length !== 11) { App.toast('Escribí un CUIT de 11 dígitos'); return null; }
        buscarBtn.disabled = true;
        var r = await App.get({ svc: 'PADRON', op: 'getPersona_v2' }, '/api/padron?cuit=' + c);
        buscarBtn.disabled = false;
        if (!r.ok) { App.toast(r.error); return null; }
        st.nombre = r.data.nombre; nomIn.value = st.nombre;
        st.iva = r.data.iva || (r.data.tipoPersona === 'JURIDICA' ? '1' : st.iva); ivaSel.value = st.iva;
        App.toast('Datos completados: ' + r.data.nombre); update(); return r.data;
      }
      async function scenario(kind) {
        setKind('F'); st.view = null; App.clear(result);
        if (kind === 'cf') {
          st.docTipo = 99; st.nombre = ''; nomIn.value = ''; st.iva = '5'; ivaSel.value = '5';
          st.items = [{ desc: 'Servicio de consultoría', qty: 1, price: 100000, iva: 5 }];
        } else {
          st.docTipo = 80; st.docNro = '33693450239'; docIn.value = st.docNro;
          st.items = [{ desc: 'Implementación de automatización', qty: 1, price: 250000, iva: 5 }, { desc: 'Capacitación del equipo', qty: 2, price: 45000, iva: 5 }];
        }
        docSel.value = String(st.docTipo); syncDoc();
        if (kind !== 'cf') {
          await buscar();
          if (kind === 'rej') { st.iva = ''; ivaSel.value = ''; } else if (!st.iva) { st.iva = '1'; ivaSel.value = '1'; }
        }
        drawItems(); update();
      }

      docSel.addEventListener('change', function () { st.docTipo = Number(docSel.value); syncDoc(); update(); });
      docIn.addEventListener('input', function () { st.docNro = docIn.value; update(); });
      buscarBtn.addEventListener('click', buscar);
      nomIn.addEventListener('input', function () { st.nombre = nomIn.value; update(); });
      ivaSel.addEventListener('change', function () { st.iva = ivaSel.value; update(); });
      conceptoSel.addEventListener('change', function () { st.concepto = Number(conceptoSel.value); syncConcepto(); update(); });
      [[dDesde, 'servDesde'], [dHasta, 'servHasta'], [dVto, 'vtoPago']].forEach(function (x) { x[0].addEventListener('change', function () { st[x[1]] = x[0].value; update(); }); });
      [['F', 'Factura'], ['NC', 'Nota de crédito']].forEach(function (t) { tipoSeg.appendChild(h('button', { type: 'button', 'data-k': t[0], 'aria-pressed': 'false', onclick: function () { setKind(t[0]); } }, t[1])); });

      var headCells = [h('th', null, 'Descripción'), h('th', { class: 'num' }, 'Cant.'), h('th', { class: 'num' }, ri ? 'Precio s/IVA' : 'Precio'), ri ? h('th', null, 'IVA') : null, h('th', { class: 'num' }, ri ? 'Subtotal s/IVA' : 'Subtotal'), h('th', null, '')];
      var form = h('form', { class: 'form', novalidate: true },
        h('div', { class: 'field wide' }, h('span', { class: 'lbl' }, 'Tipo de comprobante'), h('div', { class: 'btnrow' }, tipoSeg, letterBadge),
          ri ? h('span', { class: 'hint' }, 'La letra se define sola según la condición frente al IVA del cliente: A para responsables inscriptos y monotributistas, B para el resto.') : null),
        asocField,
        h('div', { class: 'section-title' }, 'Cliente'),
        h('div', { class: 'field' }, h('label', { for: 'fDocT' }, 'Tipo de documento'), docSel),
        h('div', { class: 'field' }, h('label', { for: 'fDoc' }, 'Número de documento'), h('div', { class: 'row' }, docIn, buscarBtn)),
        h('div', { class: 'field' }, h('label', { for: 'fNom' }, 'Nombre o razón social'), nomIn),
        h('div', { class: 'field' }, h('label', { for: 'fIva', class: 'req' }, 'Condición frente al IVA'), ivaSel),
        h('div', { class: 'section-title' }, 'Operación'),
        h('div', { class: 'field wide' }, h('label', { for: 'fConc' }, 'Concepto'), conceptoSel),
        datesBox,
        h('div', { class: 'field wide items' }, h('span', { class: 'lbl' }, 'Detalle'),
          h('div', { class: 'tablewrap' }, h('table', null, h('thead', null, h('tr', null, headCells)), itemsBody)),
          h('div', { class: 'btnrow', style: 'align-items:flex-start' }, h('button', { class: 'btn sm', type: 'button', onclick: function () { st.items.push({ desc: '', qty: 1, price: 0, iva: 5 }); drawItems(); update(); } }, App.ic('plus'), 'Agregar renglón'), totalsBox)),
        h('div', { class: 'field wide' }, h('div', { class: 'btnrow' }, emit)));
      form.addEventListener('submit', function (e) { e.preventDefault(); submit(); });

      async function submit() {
        var a = amounts();
        if (!(a.total > 0)) { App.toast('El importe total tiene que ser mayor a cero'); return; }
        if (st.kind === 'NC' && !st.asoc) { App.toast('Elegí la factura que se anula'); return; }
        var dn = docNum(), t = tipo();
        if (st.docTipo === 80 || st.docTipo === 86) { if (dn.length !== 11) { App.toast('El CUIT o CUIL debe tener 11 dígitos'); return; } }
        if (st.docTipo === 96 && (dn.length < 7 || dn.length > 8)) { App.toast('El DNI debe tener 7 u 8 dígitos'); return; }
        if ((ri || !homo) && !st.iva) { App.toast('Elegí la condición frente al IVA del cliente'); return; }
        if (App.LETTER[t] === 'A' && st.docTipo !== 80) { App.toast('El comprobante A requiere el CUIT del cliente'); return; }
        if (st.concepto !== 1 && (!st.servDesde || !st.servHasta || st.servHasta < st.servDesde)) { App.toast('Revisá las fechas del servicio'); return; }
        var ok = await App.confirmProd([['Comprobante', App.TIPOS[t]], ['Cliente', (st.nombre || 'Consumidor final') + (dn !== '0' ? ' · ' + (App.DOCS[st.docTipo] || '') + ' ' + dn : '')], ['Importe total', App.money(a.total)]]);
        if (!ok) return;
        emit.disabled = true; var prev = emit.textContent; emit.textContent = 'Enviando a ARCA…';
        App.clear(result); result.appendChild(h('div', { class: 'empty' }, h('span', { class: 'spin' }), ' ARCA está validando el comprobante…'));
        var compact = function (d) { return String(d || '').replace(/-/g, ''); };
        var body = { kind: st.kind, tipo: t, docTipo: st.docTipo, docNro: dn, condIva: st.iva, items: st.items.filter(function (i) { return i.desc || i.price; }), asoc: st.kind === 'NC' ? st.asoc : null, concepto: st.concepto,
          servDesde: compact(st.servDesde), servHasta: compact(st.servHasta), vtoPago: compact(st.vtoPago), confirmProduccion: App.isProd() };
        var r = await App.post({ svc: 'WSFE', op: 'FECAESolicitar' }, '/api/factura', body);
        emit.disabled = false; emit.textContent = prev; App.clear(result);
        if (!r.ok) { result.appendChild(App.errorBanner(r, 'No se pudo emitir')); return; }
        var rec = { docTipo: r.docTipo, docNro: r.docNro, nombre: st.nombre || (r.docTipo === 99 ? 'Consumidor final' : ''), condTxt: condTxt() };
        var v = { tipo: r.cbteTipo, ptoVta: r.ptoVta, numero: r.numero, fecha: r.fecha, receptor: rec, condIva: st.iva, concepto: st.concepto, servDesde: st.servDesde, servHasta: st.servHasta, vtoPago: st.vtoPago,
          items: r.items || st.items.slice(), neto: r.neto, ivaTotal: r.ivaTotal, alicuotas: r.alicuotas || [], total: r.importe, cae: r.cae, caeVto: r.caeVto, estado: r.resultado === 'A' ? 'aprobado' : 'rechazado' };
        st.view = v; preview(v);
        var msgs = r.errores.concat(r.observaciones);
        if (r.resultado === 'A') {
          App.rememberName(r.cbteTipo, r.numero, rec.nombre);
          App.log(App.TIPOS[r.cbteTipo] + ' ' + App.voucherNo(r.ptoVta, r.numero) + ' autorizada, CAE ' + r.cae);
          App.state.emitidos = null;
          result.appendChild(App.banner('good', 'ARCA autorizó la ' + App.TIPOS[r.cbteTipo], 'Número ' + App.voucherNo(r.ptoVta, r.numero) + ' · CAE ' + r.cae + ' · vence ' + App.dateAr(r.caeVto)));
          if (msgs.length) result.appendChild(App.banner('warn', 'Observaciones de ARCA', null, h('ul', null, msgs.map(function (m) { return h('li', null, m.code + ' ' + m.msg); }))));
          result.appendChild(h('div', { class: 'btnrow' },
            h('button', { class: 'btn primary', type: 'button', onclick: print }, App.ic('print'), 'Imprimir o guardar PDF'),
            h('button', { class: 'btn', type: 'button', onclick: function () { App.go('verificar', { pick: { tipo: r.cbteTipo, ptoVta: r.ptoVta, numero: r.numero, fecha: r.fecha, importe: r.importe, cae: r.cae, docTipo: r.docTipo, docNro: r.docNro } }); } }, App.ic('shield'), 'Verificar en ARCA'),
            App.KIND[r.cbteTipo] === 'F' ? h('button', { class: 'btn', type: 'button', onclick: function () { st.asoc = { tipo: r.cbteTipo, ptoVta: r.ptoVta, nro: r.numero }; setKind('NC'); } }, 'Anular con nota de crédito') : null,
            h('button', { class: 'btn ghost', type: 'button', onclick: function () { st.view = null; App.clear(result); update(); } }, 'Nuevo comprobante')));
        } else {
          App.log('ARCA rechazó la ' + (App.TIPOS[r.cbteTipo] || 'factura').toLowerCase() + ' (' + (msgs[0] ? msgs[0].code : 'sin código') + ')');
          result.appendChild(App.banner('bad', 'ARCA rechazó el comprobante', null,
            h('ul', null, msgs.map(function (m) { return h('li', null, h('b', { class: 'mono' }, m.code + ' '), m.msg, REJECT_HELP[m.code] ? h('div', { style: 'margin-top:4px' }, h('b', null, 'Qué significa: '), REJECT_HELP[m.code]) : null); }))));
          result.appendChild(h('div', { class: 'btnrow' }, h('button', { class: 'btn', type: 'button', onclick: function () { st.view = null; App.clear(result); update(); } }, 'Corregir y reintentar')));
        }
        result.appendChild(App.techBlock(r.request, r.response));
        App.refreshStatus();
      }

      var left = h('section', { class: 'card s6' },
        h('header', null, h('div', null, h('h2', null, 'Datos del comprobante'), h('p', { class: 'lead' }, ri ? 'Emisor Responsable Inscripto: comprobantes A o B con IVA discriminado.' : 'Emisor monotributista o exento: comprobantes C.'))));
      if (homo) left.appendChild(h('div', { class: 'stack', style: 'gap:8px' }, h('span', { class: 'lbl' }, 'Ejemplos para el ambiente de pruebas'),
        h('div', { class: 'chips' },
          h('button', { class: 'pick', type: 'button', onclick: function () { scenario('cf'); } }, 'Consumidor final'),
          h('button', { class: 'pick', type: 'button', onclick: function () { scenario('emp'); } }, 'Empresa con CUIT'),
          ri ? null : h('button', { class: 'pick', type: 'button', onclick: function () { scenario('rej'); } }, 'Provocar un rechazo'))));
      else left.appendChild(App.banner('prod', 'Producción', 'Lo que emitas acá tiene validez fiscal. Antes de enviar a ARCA vas a tener que confirmar.'));
      left.appendChild(form);
      page.appendChild(left);
      page.appendChild(h('section', { class: 'card s6 print-me' },
        h('header', { class: 'no-print' }, h('div', null, h('h2', null, 'Vista previa'), h('p', { class: 'lead' }, 'Se actualiza mientras cargás los datos.'))),
        previewHost, result));

      conceptoSel.value = String(st.concepto); fillConds(); drawItems(); syncDoc(); syncConcepto(); setKind('F');
      if (prm && prm.cuit) {
        st.docTipo = 80; docSel.value = '80'; st.docNro = prm.cuit; docIn.value = prm.cuit; syncDoc();
        st.nombre = prm.nombre || ''; nomIn.value = st.nombre; st.iva = prm.iva || (prm.tipoPersona === 'JURIDICA' ? '1' : '5'); ivaSel.value = st.iva; update();
      }
      if (prm && prm.nc) { st.asoc = { tipo: prm.nc.tipo || App.TYPE_OF[ri ? 'B' : 'C'].F, ptoVta: prm.nc.ptoVta, nro: prm.nc.numero }; setKind('NC'); }
    }
  });

  /* ---------- COMPROBANTES EMITIDOS ---------- */
  App.register('emitidos', {
    title: 'Comprobantes emitidos', nav: 'Emitidos', icon: 'list', group: 'facturacion',
    sub: function () { var s = App.state.status || {}; return 'Lo que ARCA tiene registrado para el CUIT ' + App.fmtCuit(s.cuit) + ', punto de venta ' + (s.ptoVta || '—'); },
    render: function (page) {
      var filter = 'all', q = '', rows = [], sel = null;
      var tbody = h('tbody'), detail = h('div', { class: 'stack' }), count = h('span', { class: 'muted' });
      var seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Filtro' });
      var search = h('input', { type: 'search', placeholder: 'Buscar por número o CAE…', 'aria-label': 'Buscar' });
      var refresh = h('button', { class: 'btn sm', type: 'button', onclick: function () { load(true); } }, App.ic('refresh'), 'Actualizar');
      function nameOf(r) { return App.knownName(r.cbteTipo, r.numero) || (r.docTipo === 80 || r.docTipo === 86 ? (App.DOCS[r.docTipo]) + ' ' + App.fmtCuit(r.docNro) : r.docTipo === 96 ? 'DNI ' + r.docNro : r.docTipo === 99 ? 'Consumidor final' : '—'); }
      function draw() {
        App.clear(tbody);
        var f = rows.filter(function (r) {
          if (filter === 'f' && App.KIND[r.cbteTipo] !== 'F') return false; if (filter === 'nc' && App.KIND[r.cbteTipo] !== 'NC') return false;
          var s = (App.voucherNo(r.ptoVta, r.numero) + ' ' + r.cae + ' ' + nameOf(r)).toLowerCase(); return !q || s.indexOf(q) >= 0;
        });
        count.textContent = f.length + ' comprobantes';
        f.forEach(function (r) {
          tbody.appendChild(h('tr', { class: 'click' + (sel === r ? ' sel' : ''), tabindex: 0, onclick: function () { sel = r; draw(); showDetail(r); }, onkeydown: function (e) { if (e.key === 'Enter') { sel = r; draw(); showDetail(r); } } },
            h('td', null, App.dateAr(r.fecha)), h('td', null, App.TIPOS[r.cbteTipo]), h('td', { class: 'mono' }, App.voucherNo(r.ptoVta, r.numero)), h('td', null, nameOf(r)),
            h('td', { class: 'num' }, App.money(r.importe)), h('td', { class: 'mono' }, r.cae || '—'), h('td', null, h('span', { class: 'badge ' + (r.resultado === 'A' ? 'good' : 'bad') }, r.resultado === 'A' ? 'Autorizado' : 'Rechazado'))));
        });
        if (!f.length) tbody.appendChild(h('tr', null, h('td', { colspan: 7, class: 'muted' }, 'No hay comprobantes para mostrar.')));
      }
      function showDetail(r) {
        App.clear(detail);
        var v = { tipo: r.cbteTipo, ptoVta: r.ptoVta, numero: r.numero, fecha: r.fecha, receptor: { docTipo: r.docTipo, docNro: r.docNro, nombre: nameOf(r), condTxt: App.IVA_NAMES[r.condIva] || (r.condIva ? 'Código ' + r.condIva : '—') },
          concepto: r.concepto, items: App.itemsFromVoucher(r, App.KIND[r.cbteTipo] === 'NC' && r.asoc ? 'Anulación de ' + App.TIPOS[r.asoc.tipo] + ' ' + App.voucherNo(r.asoc.ptoVta, r.asoc.nro) : (App.CONCEPTOS[r.concepto] || 'Servicios')), neto: r.neto, ivaTotal: r.ivaTotal, alicuotas: r.alicuotas || [], total: r.importe, cae: r.cae, caeVto: r.caeVto, estado: r.resultado === 'A' ? 'aprobado' : 'rechazado' };
        detail.appendChild(App.voucher(v));
        detail.appendChild(h('div', { class: 'btnrow no-print' },
          h('button', { class: 'btn primary', type: 'button', onclick: print }, App.ic('print'), 'Imprimir o guardar PDF'),
          h('button', { class: 'btn', type: 'button', onclick: function () { App.go('verificar', { pick: { tipo: r.cbteTipo, ptoVta: r.ptoVta, numero: r.numero, fecha: r.fecha, importe: r.importe, cae: r.cae, docTipo: r.docTipo, docNro: r.docNro } }); } }, 'Verificar en ARCA'),
          App.KIND[r.cbteTipo] === 'F' ? h('button', { class: 'btn', type: 'button', onclick: function () { App.go('factura', { nc: { tipo: r.cbteTipo, ptoVta: r.ptoVta, numero: r.numero } }); } }, 'Anular con nota de crédito') : null));
        detail.appendChild(App.techBlock(r.request, r.response));
      }
      function load(force) {
        App.clear(tbody); tbody.appendChild(h('tr', null, h('td', { colspan: 7 }, h('span', { class: 'spin' }), ' Consultando a ARCA, puede tardar unos segundos…')));
        if (App.state.emitidos && !force) return done(App.state.emitidos);
        App.get({ svc: 'WSFE', op: 'FECompConsultar (varios)' }, '/api/emitidos?limit=25').then(done);
      }
      function done(r) {
        if (!r.ok) { App.clear(tbody); tbody.appendChild(h('tr', null, h('td', { colspan: 7, class: 'wrap' }, App.errorBanner(r)))); return; }
        App.state.emitidos = r; rows = r.rows; App.mark('emitidos'); draw(); if (rows.length && !sel) { sel = rows[0]; draw(); showDetail(sel); }
      }
      [['all', 'Todos'], ['f', 'Facturas'], ['nc', 'Notas de crédito']].forEach(function (f) { seg.appendChild(h('button', { type: 'button', 'aria-pressed': String(f[0] === 'all'), onclick: function () { filter = f[0]; Array.prototype.forEach.call(seg.children, function (b, i) { b.setAttribute('aria-pressed', String(['all', 'f', 'nc'][i] === filter)); }); draw(); } }, f[1])); });
      search.addEventListener('input', function () { q = search.value.toLowerCase(); draw(); });
      page.appendChild(h('section', { class: 'card s7' },
        h('header', null, h('div', null, h('h2', null, 'Facturas y notas de crédito'), h('p', { class: 'lead' }, 'Consultadas una por una a ARCA. Tocá un renglón para ver el comprobante.')), refresh),
        h('div', { class: 'btnrow' }, seg, h('div', { style: 'flex:1;min-width:200px' }, search)), count,
        h('div', { class: 'tablewrap', style: 'max-height:60vh' }, h('table', null, h('thead', null, h('tr', null, ['Fecha', 'Tipo', 'Número', 'Cliente', 'Importe', 'CAE', 'Estado'].map(function (t, i) { return h('th', { class: i === 4 ? 'num' : '' }, t); }))), tbody))));
      page.appendChild(h('section', { class: 'card s5 print-me' }, h('header', { class: 'no-print' }, h('h2', null, 'Comprobante')), detail));
      detail.appendChild(h('div', { class: 'empty' }, 'Elegí un comprobante de la lista.'));
      load(false);
    }
  });

  /* ---------- VERIFICAR ---------- */
  App.register('verificar', {
    title: 'Verificar un comprobante', nav: 'Verificar', icon: 'shield', group: 'facturacion',
    sub: 'Constatar con ARCA que un comprobante existe y que sus datos coinciden',
    render: function (page, prm) {
      var em = emisorInfo();
      var f = { cuit: em.cuit, pto: em.ptoVta, tipo: String(App.issuerTypes()[0]), nro: '', fecha: '', imp: '', cae: '', dt: '80', dn: '' };
      function inp(id, label, key, extra) { var i = h('input', Object.assign({ id: id, value: f[key], autocomplete: 'off' }, extra || {})); i.addEventListener('input', function () { f[key] = i.value; }); i._key = key; return h('div', { class: 'field' }, h('label', { for: id }, label), i); }
      var out = h('div', { class: 'stack' });
      var pickSel = h('select', { id: 'vPick' });
      var fields = [inp('vCuit', 'CUIT del emisor', 'cuit'), inp('vPto', 'Punto de venta', 'pto', { inputmode: 'numeric' }),
        h('div', { class: 'field' }, h('label', { for: 'vTipo' }, 'Tipo de comprobante'), (function () { var s = h('select', { id: 'vTipo' }, App.issuerTypes().map(function (t) { return h('option', { value: t }, App.TIPOS[t]); })); s.addEventListener('change', function () { f.tipo = s.value; }); s._key = 'tipo'; return s; })()),
        inp('vNro', 'Número', 'nro', { inputmode: 'numeric' }), inp('vFecha', 'Fecha (AAAA-MM-DD)', 'fecha', { placeholder: '2026-12-02' }), inp('vImp', 'Importe total', 'imp', { inputmode: 'decimal' }),
        h('div', { class: 'field wide' }, h('label', { for: 'vCae' }, 'CAE'), (function () { var i = h('input', { id: 'vCae', value: f.cae, autocomplete: 'off', class: 'mono' }); i.addEventListener('input', function () { f.cae = i.value; }); i._key = 'cae'; return i; })())];
      function setAll(p) {
        f.tipo = String(p.tipo); f.pto = String(p.ptoVta); f.nro = String(p.numero); f.fecha = p.fecha; f.imp = String(p.importe); f.cae = p.cae; f.dt = String(p.docTipo); f.dn = String(p.docNro);
        var m = { vCuit: f.cuit, vPto: f.pto, vTipo: f.tipo, vNro: f.nro, vFecha: f.fecha, vImp: f.imp, vCae: f.cae };
        Object.keys(m).forEach(function (id) { var e = document.getElementById(id); if (e) e.value = m[id]; });
      }
      async function run(alter) {
        if (!f.nro || !f.cae) { App.toast('Elegí un comprobante o completá número y CAE'); return; }
        var imp = Number(String(f.imp).replace(',', '.')); if (alter) imp = imp + 1;
        App.clear(out); out.appendChild(h('div', { class: 'empty' }, h('span', { class: 'spin' }), ' Consultando a ARCA…'));
        var r = await App.post({ svc: 'WSCDC', op: 'ComprobanteConstatar' }, '/api/verificar', { cuitEmisor: f.cuit, ptoVta: f.pto, tipo: f.tipo, numero: f.nro, fecha: f.fecha, importe: imp, cae: f.cae, docTipo: f.dt, docNro: f.dn });
        App.clear(out);
        if (!r.ok) { out.appendChild(App.errorBanner(r, r.code === 'TA_NOT_CACHED' ? 'ARCA todavía no entrega el ticket de este servicio' : 'No se pudo verificar')); return; }
                var okR = r.resultado === 'A', msgs = r.errores.concat(r.observaciones);
        App.log('Verificación del comprobante ' + App.voucherNo(f.pto, f.nro) + ': ' + (okR ? 'aprobado' : 'rechazado'));
        out.appendChild(h('div', { class: 'banner ' + (okR ? 'good' : 'bad') }, h('div', null, h('b', null, okR ? 'El comprobante es auténtico' : 'ARCA no pudo constatar el comprobante'),
          h('span', null, okR ? 'Los datos informados coinciden con los que ARCA registró' + (alter ? '' : '.') : (alter ? 'Se modificó el importe a propósito, y ARCA detecta la diferencia.' : 'Revisá los datos.')),
          msgs.length ? h('ul', null, msgs.map(function (m) { return h('li', null, (m.code ? m.code + ': ' : '') + m.msg); })) : null)));
        out.appendChild(App.techBlock(r.request, r.response)); App.refreshStatus();
      }
      page.appendChild(h('section', { class: 'card s5' },
        h('header', null, h('div', null, h('h2', null, 'Datos del comprobante'), h('p', { class: 'lead' }, 'Así un cliente o proveedor comprueba que una factura recibida es genuina.'))),
        h('div', { class: 'field' }, h('label', { for: 'vPick' }, 'Elegir uno ya emitido'), pickSel),
        h('div', { class: 'form' }, fields),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn primary', type: 'button', onclick: function () { run(false); } }, 'Verificar'), App.isProd() ? null : h('button', { class: 'btn', type: 'button', onclick: function () { run(true); } }, 'Probar con el importe alterado'))));
      page.appendChild(h('section', { class: 'card s7' }, h('h2', null, 'Resultado'), out));
      out.appendChild(h('div', { class: 'empty' }, 'Elegí un comprobante y tocá Verificar. Después probá alterar el importe para ver cómo ARCA lo detecta.'));
      function fillPick(rows) {
        App.clear(pickSel); pickSel.appendChild(h('option', { value: '' }, 'Seleccionar…'));
        rows.filter(function (r) { return r.resultado === 'A'; }).forEach(function (r, i) { pickSel.appendChild(h('option', { value: String(i) }, App.TIPOS[r.cbteTipo] + ' ' + App.voucherNo(r.ptoVta, r.numero) + ' · ' + App.money(r.importe))); });
        pickSel._rows = rows.filter(function (r) { return r.resultado === 'A'; });
        if (prm && prm.pick) { setAll(prm.pick); var i = pickSel._rows.findIndex(function (r) { return r.cbteTipo === prm.pick.tipo && r.numero === prm.pick.numero; }); if (i >= 0) pickSel.value = String(i); }
      }
      pickSel.addEventListener('change', function () { var r = pickSel._rows && pickSel._rows[Number(pickSel.value)]; if (r) setAll({ tipo: r.cbteTipo, ptoVta: r.ptoVta, numero: r.numero, fecha: r.fecha, importe: r.importe, cae: r.cae, docTipo: r.docTipo, docNro: r.docNro }); });
      if (prm && prm.pick) setAll(prm.pick);
      if (App.state.emitidos) fillPick(App.state.emitidos.rows);
      else App.get({ svc: 'WSFE', op: 'FECompConsultar (varios)' }, '/api/emitidos?limit=15').then(function (r) { if (r.ok) { App.state.emitidos = r; fillPick(r.rows); } });
    }
  });

  /* ---------- REMITO Y COT (simulado) ---------- */
  var LUGARES = ['Mendoza, Capital', 'Godoy Cruz, Mendoza', 'Luján de Cuyo, Mendoza', 'Maipú, Mendoza', 'San Rafael, Mendoza', 'Buenos Aires, CABA', 'Córdoba, Córdoba', 'Rosario, Santa Fe'];
  App.register('remito', {
    title: 'Remito y COT', nav: 'Remito y COT', icon: 'truck', tag: 'Simulado', group: 'logistica',
    sub: 'Código de operación de traslado para mover mercadería por ruta',
    render: function (page) {
      var out = h('div', { class: 'stack' });
      var sel = function (id, def) { return h('select', { id: id }, LUGARES.map(function (l) { return h('option', { value: l, selected: l === def }, l); })); };
      var o = sel('rO', LUGARES[0]), d = sel('rD', LUGARES[5]);
      var cuit = h('input', { id: 'rC', value: '30-50001091-2', inputmode: 'numeric' });
      var merc = h('input', { id: 'rM', value: 'Vino embotellado, 120 cajas' });
      var pat = h('input', { id: 'rP', value: 'AB 123 CD' });
      var fecha = h('input', { id: 'rF', type: 'date', value: new Date().toISOString().slice(0, 10) });
      function gen() {
        var num = 'T' + String(Math.floor(Date.now() / 1000)).slice(-8), cot = 'COT-' + App.pad(Math.floor(Math.random() * 99999999), 8);
        App.log('Remito con COT simulado generado (' + cot + ')');
        App.clear(out);
        out.appendChild(h('div', { class: 'banner warn' }, h('div', null, h('b', null, 'Documento simulado'), h('span', null, 'El COT real lo emite ARBA o ATM Mendoza, no ARCA. Esta pantalla muestra cómo se vería el flujo.'))));
        out.appendChild(h('div', { class: 'voucher' }, h('div', { class: 'stamp' }, 'SIMULADO'),
          h('div', { class: 'vh', style: 'grid-template-columns:1fr 1fr' }, h('div', { class: 'l' }, h('b', null, 'REMITO ELECTRÓNICO'), h('span', null, 'Nº ' + num)), h('div', { class: 'r' }, h('b', null, cot), h('span', null, 'Código de operación de traslado'))),
          h('div', { class: 'vp' }, h('span', null, h('small', null, 'Origen'), o.value), h('span', null, h('small', null, 'Destino'), d.value), h('span', null, h('small', null, 'Destinatario'), 'CUIT ' + cuit.value), h('span', null, h('small', null, 'Fecha de traslado'), App.dateAr(fecha.value)), h('span', null, h('small', null, 'Mercadería'), merc.value), h('span', null, h('small', null, 'Vehículo'), pat.value)),
          h('div', { class: 'vf' }, h('div', { class: 'qr', html: qrSvg('SIMULADO ' + cot + ' ' + num) }), h('div', null, h('div', null, 'COT ', h('span', { class: 'cae' }, cot)), h('small', { style: 'color:#6a6478' }, 'Sin validez: demostración del circuito.')))));
        out.appendChild(h('div', { class: 'btnrow no-print' }, h('button', { class: 'btn primary', type: 'button', onclick: print }, App.ic('print'), 'Imprimir')));
      }
      function field(id, label, el, wide) { return h('div', { class: 'field' + (wide ? ' wide' : '') }, h('label', { for: id }, label), el); }
      page.appendChild(h('section', { class: 'card s5' }, h('header', null, h('div', null, h('h2', null, 'Datos del traslado'), h('p', { class: 'lead' }, 'Para mover mercadería por ruta dentro de Mendoza, o entre Mendoza y otras provincias adheridas, hace falta un COT.'))),
        h('div', { class: 'form' }, field('rO', 'Origen', o), field('rD', 'Destino', d), field('rC', 'CUIT del destinatario', cuit), field('rF', 'Fecha del viaje', fecha), field('rM', 'Mercadería', merc, true), field('rP', 'Patente del vehículo', pat, true)),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn primary', type: 'button', onclick: gen }, 'Generar remito con COT'))));
      page.appendChild(h('section', { class: 'card s7 print-me' }, h('header', { class: 'no-print' }, h('h2', null, 'Remito')), out));
      out.appendChild(h('div', { class: 'empty' }, 'Completá los datos y generá el remito.'));
    }
  });
})();
