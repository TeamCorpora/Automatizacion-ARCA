/* Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización. */
/* Views: configuracion (emisor, ambiente, certificados), usuarios, mi cuenta. */
(function () {
  'use strict';
  var App = window.App, h = App.h;
  var ENV_LABEL = { homologacion: 'Homologación (pruebas)', produccion: 'Producción' };

  function field(id, label, el, opts) {
    opts = opts || {};
    return h('div', { class: 'field' + (opts.wide ? ' wide' : '') }, h('label', { for: id, class: opts.req ? 'req' : null }, label), el, opts.hint ? h('span', { class: 'hint' }, opts.hint) : null);
  }
  function download(name, text, type) {
    var b = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    var a = h('a', { href: URL.createObjectURL(b), download: name, style: 'display:none' });
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }
  App.download = download;
  function certBadge(info) {
    if (info.state === 'ready') return h('span', { class: 'badge ' + (info.daysLeft < 30 ? 'warn' : 'good') }, 'Vigente · vence en ' + info.daysLeft + ' días');
    if (info.state === 'expired') return h('span', { class: 'badge bad' }, 'Vencido');
    if (info.state === 'csr') return h('span', { class: 'badge info' }, 'Pedido generado, falta el certificado');
    return h('span', { class: 'badge neutral' }, 'Sin certificado');
  }

  /* ---------------- CONFIGURACION ---------------- */
  App.register('configuracion', {
    title: 'Configuración', nav: 'Configuración', icon: 'gear', group: 'admin', admin: true,
    sub: 'Datos del emisor, ambiente de ARCA y certificados digitales',
    render: async function (page) {
      var S = await App.get(null, '/api/settings');
      if (!S.ok) { page.appendChild(h('section', { class: 'card s12' }, App.errorBanner(S))); return; }
      function reload() { App.refreshStatus().then(function () { App.rerender(); }); }

      /* ----- Copyright notice ----- */
      page.appendChild(h('section', { class: 'card s12' }, App.banner('warn', 'Aviso de derechos', 'Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización.')));

      /* ----- Ambiente ----- */
      var envCard = h('section', { class: 'card s4' },
        h('header', null, h('div', null, h('h2', null, 'Ambiente activo'), h('p', { class: 'lead' }, 'Define contra qué servicios de ARCA trabaja toda la app.'))));
      var envTable = App.table([{ label: 'Ambiente' }, { label: 'Punto de venta' }, { label: 'Certificado' }], ['homologacion', 'produccion'].map(function (e) {
        return h('tr', { class: S.env === e ? 'sel' : null }, h('td', { class: 'wrap' }, h('b', null, ENV_LABEL[e]), S.env === e ? h('div', { class: 'hint' }, 'Activo') : null), h('td', { class: 'mono' }, S.ptoVta[e] || '—'), h('td', null, h('span', { class: 'badge ' + ({ ready: 'good', expired: 'bad', csr: 'info' }[S.certs[e].state] || 'neutral') }, { ready: 'Vigente', expired: 'Vencido', csr: 'Pedido generado' }[S.certs[e].state] || 'Sin cargar')));
      }));
      envCard.appendChild(envTable);
      var other = S.env === 'produccion' ? 'homologacion' : 'produccion';
      envCard.appendChild(other === 'produccion'
        ? App.banner('info', 'Producción', 'En producción los comprobantes tienen validez fiscal. Para activarlo hace falta el punto de venta de producción, un certificado de producción vigente y tu contraseña.')
        : App.banner('prod', 'Estás en producción', 'Volver a homologación no borra nada: solo cambia el ambiente con el que trabaja la app.'));
      envCard.appendChild(h('div', { class: 'btnrow' }, h('button', { class: 'btn' + (other === 'produccion' ? ' danger' : ' primary'), type: 'button', onclick: function () { switchEnv(other); } }, 'Cambiar a ' + ENV_LABEL[other])));
      async function switchEnv(target) {
        if (target === 'homologacion') {
          var r0 = await App.post(null, '/api/settings/env', { env: 'homologacion' });
          if (!r0.ok) { App.toast(r0.error); return; }
          App.toast('Ambiente cambiado a homologación'); App.state.emitidos = null; reload(); return;
        }
        var pw = h('input', { type: 'password', id: 'envPw', autocomplete: 'current-password' });
        var err = h('div');
        await App.modal({
          title: 'Pasar a producción', prod: true,
          body: [h('p', null, 'Desde ahora, todo comprobante que se emita en esta app (por cualquier usuario) va a tener validez fiscal.'),
            App.kvTable([['CUIT', App.fmtCuit(S.emisor.cuit)], ['Razón social', S.emisor.razonSocial], ['Punto de venta', String(S.ptoVta.produccion || '—')], ['Certificado', S.certs.produccion.state === 'ready' ? 'Vigente hasta ' + App.dateAr(S.certs.produccion.cert.notAfter) : 'No cargado']]),
            field('envPw', 'Confirmá con tu contraseña', pw, { req: true }), err],
          actions: [{ label: 'Cancelar', value: null }, { label: 'Pasar a producción', danger: true, onClick: async function () {
            var r = await App.post(null, '/api/settings/env', { env: 'produccion', password: pw.value });
            if (!r.ok) { App.clear(err); err.appendChild(App.banner('bad', null, r.error)); return false; }
            App.toast('Ambiente cambiado a producción'); App.state.emitidos = null; reload(); return true;
          } }]
        });
      }

      /* ----- Emisor ----- */
      var e = S.emisor;
      var f = {
        cuit: h('input', { id: 'eCuit', inputmode: 'numeric', value: e.cuit ? App.fmtCuit(e.cuit) : '', placeholder: '20-12345678-9', autocomplete: 'off' }),
        razon: h('input', { id: 'eRazon', value: e.razonSocial, maxlength: '120', autocomplete: 'organization' }),
        cond: h('select', { id: 'eCond' }, Object.keys(S.conditions).map(function (k) { return h('option', { value: k, selected: e.condicion === k }, S.conditions[k]); })),
        dom: h('input', { id: 'eDom', value: e.domicilio, maxlength: '160', autocomplete: 'street-address' }),
        iibb: h('input', { id: 'eIibb', value: e.iibb, maxlength: '40' }),
        ini: h('input', { id: 'eIni', type: 'date', value: e.inicioActividades }),
        pvH: h('input', { id: 'ePvH', type: 'number', min: '1', max: '99998', value: S.ptoVta.homologacion || '' }),
        pvP: h('input', { id: 'ePvP', type: 'number', min: '1', max: '99998', value: S.ptoVta.produccion || '' })
      };
      var eErr = h('div');
      var saveBtn = h('button', { class: 'btn primary', type: 'submit' }, 'Guardar datos del emisor');
      var eForm = h('form', { class: 'form', novalidate: true },
        field('eCuit', 'CUIT del emisor', f.cuit, { req: true }),
        field('eRazon', 'Razón social o nombre', f.razon, { req: true }),
        field('eCond', 'Condición frente al IVA', f.cond, { req: true, hint: 'Responsable Inscripto emite comprobantes A y B; Monotributo y Exento emiten C.' }),
        field('eIni', 'Inicio de actividades', f.ini),
        field('eDom', 'Domicilio comercial', f.dom, { wide: true }),
        field('eIibb', 'Ingresos Brutos', f.iibb, { hint: 'Número o condición, tal como figura en tus comprobantes.' }),
        h('div'),
        field('ePvH', 'Punto de venta · homologación', f.pvH, { hint: 'En pruebas cualquier número sirve, por ejemplo 1.' }),
        field('ePvP', 'Punto de venta · producción', f.pvP, { hint: 'Uno habilitado en ARCA para web services (ver manual).' }),
        h('div', { class: 'field wide' }, eErr, h('div', { class: 'btnrow' }, saveBtn)));
      eForm.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        saveBtn.disabled = true;
        var r = await App.post(null, '/api/settings/emisor', { cuit: f.cuit.value, razonSocial: f.razon.value, condicion: f.cond.value, domicilio: f.dom.value, iibb: f.iibb.value, inicioActividades: f.ini.value, ptoVta: { homologacion: f.pvH.value, produccion: f.pvP.value } });
        saveBtn.disabled = false; App.clear(eErr);
        if (!r.ok) { eErr.appendChild(App.banner('bad', null, r.error)); return; }
        App.toast('Datos del emisor guardados');
        if (r.cuitChanged) App.toast('Cambiaste el CUIT: los certificados cargados tienen que corresponder al nuevo emisor.');
        App.state.emitidos = null; reload();
      });
      page.appendChild(h('section', { class: 'card s8' },
        h('header', null, h('div', null, h('h2', null, 'Datos del emisor'), h('p', { class: 'lead' }, 'Aparecen en los comprobantes y se usan en cada pedido a ARCA.'))), eForm));
      page.appendChild(envCard);

      /* ----- Certificados ----- */
      page.appendChild(h('h2', { class: 'section-title' }, 'Certificados digitales de ARCA'));
      ['homologacion', 'produccion'].forEach(function (env) { page.appendChild(certCard(env, S.certs[env])); });

      function certCard(env, info) {
        var isProd = env === 'produccion';
        var card = h('section', { class: 'card s6' },
          h('header', null, h('div', null, h('h2', null, ENV_LABEL[env]), h('p', { class: 'lead' }, isProd ? 'Para emitir comprobantes con validez fiscal.' : 'Para probar sin validez fiscal.')), certBadge(info)));
        if (info.cert && !info.cert.error) {
          card.appendChild(App.kvTable([['Alias', info.alias || info.cert.alias], ['CUIT del certificado', App.fmtCuit(info.cert.cuit)], ['Emitido por', info.cert.issuer], ['Válido desde', App.dateTime(info.cert.notBefore)], ['Válido hasta', App.dateTime(info.cert.notAfter)]]));
        } else if (info.state === 'csr') {
          card.appendChild(App.kvTable([['Alias', info.alias], ['Pedido generado', App.dateTime(info.csrCreated)]]));
        }
        var steps = h('ol', { class: 'steps' });
        card.appendChild(steps);

        /* Step 1: generate key and CSR */
        var alias = h('input', { id: 'al' + env, value: info.alias || ('conectorarca' + (isProd ? 'prod' : 'homo')), maxlength: '30', autocomplete: 'off' });
        var cuitCert = h('input', { id: 'cc' + env, inputmode: 'numeric', value: App.fmtCuit(S.emisor.cuit), autocomplete: 'off' });
        var genBtn = h('button', { class: 'btn' + (info.state === 'none' ? ' primary' : ''), type: 'button' }, App.ic('key'), info.state === 'none' ? 'Generar pedido (CSR)' : 'Generar un pedido nuevo');
        genBtn.addEventListener('click', async function () {
          if (info.state !== 'none') {
            var go = await App.modal({ title: 'Generar un pedido nuevo', body: [h('p', null, 'Se crea una clave privada nueva. El certificado actual de ' + ENV_LABEL[env] + ' deja de funcionar en esta app hasta que cargues el certificado que ARCA emita para el pedido nuevo.'), h('p', null, 'Los archivos anteriores quedan respaldados en la carpeta de datos.')],
              actions: [{ label: 'Cancelar', value: false }, { label: 'Generar de todos modos', danger: true, value: true }] });
            if (!go) return;
          }
          genBtn.disabled = true; genBtn.textContent = 'Generando…';
          var r = await App.post(null, '/api/certs/csr', { env: env, alias: alias.value.trim(), cuitCert: cuitCert.value });
          genBtn.disabled = false;
          if (!r.ok) { App.toast(r.error); genBtn.textContent = 'Generar pedido (CSR)'; return; }
          App.toast('Pedido generado. Descargalo y presentalo en ARCA.');
          reload();
        });
        var hasCert = info.state === 'ready';
        steps.appendChild(step(1, info.state !== 'none', 'Generar la clave y el pedido', 'La clave privada se crea y se guarda en este equipo. El pedido (CSR) es lo único que se presenta en ARCA.',
          fold(info.state !== 'none', 'Generar un pedido nuevo', h('div', { class: 'form' }, field('al' + env, 'Alias del certificado', alias, { hint: 'Entre 3 y 30 letras o números. Es el nombre con el que lo vas a ver en ARCA.' }),
            field('cc' + env, 'CUIT de quien tramita', cuitCert, { hint: isProd ? 'Normalmente el CUIT del emisor.' : 'El CUIT de la persona que entra al WSASS con su clave fiscal.' }),
            h('div', { class: 'btnrow', style: 'grid-column:1/-1' }, genBtn)))));

        /* Step 2: present the CSR in ARCA */
        var csrBox = h('div', { class: 'stack', style: 'gap:8px' });
        if (info.state !== 'none') {
          App.get(null, '/api/certs/csr?env=' + env).then(function (r) {
            if (!r.ok || !r.csr) return;
            csrBox.appendChild(h('pre', { class: 'pemview' }, r.csr));
            csrBox.appendChild(h('div', { class: 'btnrow' },
              h('button', { class: 'btn sm', type: 'button', onclick: function () { download((info.alias || 'pedido') + '-' + env + '.csr', r.csr); } }, App.ic('download'), 'Descargar .csr'),
              h('button', { class: 'btn sm', type: 'button', onclick: function () { if (navigator.clipboard) navigator.clipboard.writeText(r.csr); App.toast('Pedido copiado'); } }, App.ic('copy'), 'Copiar')));
          });
        }
        steps.appendChild(step(2, info.state === 'ready' || info.state === 'expired', 'Presentar el pedido en ARCA',
          isProd ? 'En ARCA, servicio "Administración de Certificados Digitales": agregá un alias y subí el pedido. Después descargá el certificado.' : 'En ARCA, servicio WSASS, opción "Nuevo Certificado": pegá el pedido y obtené el certificado.',
          h('div', { class: 'stack', style: 'gap:8px' }, csrBox, h('a', { href: '#/manual', onclick: function () { App.save('manualTarget', isProd ? 'cert-prod' : 'cert-homo'); } }, 'Ver el paso a paso en el manual'))));

        /* Step 3: load the certificate */
        var pem = h('textarea', { id: 'pem' + env, placeholder: '-----BEGIN CERTIFICATE-----\n…\n-----END CERTIFICATE-----', spellcheck: 'false' });
        var file = h('input', { type: 'file', accept: '.crt,.pem,.cer,.txt', id: 'file' + env, style: 'min-height:0;padding:6px' });
        file.addEventListener('change', function () { var fl = file.files[0]; if (!fl) return; if (fl.size > 30000) { App.toast('El archivo es demasiado grande para ser un certificado'); return; } fl.text().then(function (t) { pem.value = t; }); });
        var loadErr = h('div');
        var loadBtn = h('button', { class: 'btn primary', type: 'button', disabled: info.state === 'none' }, App.ic('upload'), 'Cargar certificado');
        loadBtn.addEventListener('click', async function () {
          if (!pem.value.trim()) { App.toast('Elegí el archivo del certificado o pegá su contenido'); return; }
          loadBtn.disabled = true;
          var r = await App.post(null, '/api/certs/crt', { env: env, pem: pem.value });
          loadBtn.disabled = false; App.clear(loadErr);
          if (!r.ok) { loadErr.appendChild(App.banner('bad', null, r.error)); return; }
          App.toast('Certificado cargado');
          if (r.warnings && r.warnings.length) {
            await App.modal({ title: 'Certificado cargado con avisos', body: [h('ul', { style: 'margin:0;padding-left:20px' }, r.warnings.map(function (w) { return h('li', null, w); }))], actions: [{ label: 'Entendido', primary: true }] });
          }
          reload();
        });
        steps.appendChild(step(3, info.state === 'ready', 'Cargar el certificado que emitió ARCA', 'Elegí el archivo .crt o .pem descargado de ARCA, o pegá su contenido.',
          fold(hasCert, 'Cargar otro certificado', h('div', { class: 'stack', style: 'gap:8px' }, file, pem, loadErr, h('div', { class: 'btnrow' }, loadBtn)))));

        /* Step 4: authorizations and connection test */
        var testOut = h('div');
        var testBtn = h('button', { class: 'btn', type: 'button', disabled: info.state !== 'ready' }, App.ic('refresh'), 'Probar conexión');
        testBtn.addEventListener('click', async function () {
          testBtn.disabled = true; App.clear(testOut); testOut.appendChild(h('div', { class: 'empty' }, h('span', { class: 'spin' }), ' Pidiendo tickets de acceso a ARCA…'));
          var r = await App.post({ svc: 'WSAA', op: 'Prueba de conexión' }, '/api/certs/test', { env: env });
          testBtn.disabled = false; App.clear(testOut);
          if (!r.ok) { testOut.appendChild(App.errorBanner(r)); return; }
          testOut.appendChild(App.table([{ label: 'Servicio' }, { label: 'Resultado' }], r.results.map(function (x) {
            return h('tr', null, h('td', { class: 'wrap' }, h('b', null, x.label)), h('td', { class: 'wrap' }, h('span', { class: 'badge ' + (x.state === 'ok' ? 'good' : x.state === 'warn' ? 'warn' : 'bad') }, x.state === 'ok' ? 'Correcto' : x.state === 'warn' ? 'Ticket emitido antes' : 'Con error'), h('div', { class: 'hint', style: 'margin-top:4px' }, x.message)));
          })));
          App.refreshStatus();
        });
        steps.appendChild(step(4, false, 'Autorizar los servicios y probar',
          isProd ? 'En "Administrador de Relaciones de Clave Fiscal", asociá el certificado (computador fiscal) a Facturación Electrónica y, si los vas a usar, a constancia de inscripción y constatación de comprobantes.'
            : 'En WSASS, "Crear autorización a servicio": autorizá el alias para wsfe, ws_sr_constancia_inscripcion y wscdc.',
          h('div', { class: 'stack', style: 'gap:8px' }, h('div', { class: 'btnrow' }, testBtn), testOut)));
        return card;
      }
      function fold(closed, label, body) { return closed ? h('details', null, h('summary', { style: 'cursor:pointer;font-weight:600;color:var(--accent-text)' }, label), h('div', { style: 'margin-top:10px' }, body)) : body; }
      function step(n, done, title, text, body) {
        return h('li', { class: done ? 'done' : '', style: 'grid-template-columns:32px minmax(0,1fr);align-items:start' },
          h('span', { class: 'n' }, done ? '✓' : String(n)),
          h('div', { class: 'stack', style: 'gap:8px' }, h('div', null, h('b', null, title), h('small', null, text)), body || null));
      }

      /* ----- ARCA login for Mis Comprobantes ----- */
      var A = await App.get(null, '/api/settings/arca');
      var aCuit = h('input', { id: 'arCuit', inputmode: 'numeric', autocomplete: 'off', value: (A.ok && A.cuit) || S.emisor.cuit || '', placeholder: '20123456789' });
      var aRepr = h('input', { id: 'arRepr', inputmode: 'numeric', autocomplete: 'off', value: (A.ok && A.representado) || '', placeholder: 'Igual al anterior' });
      var aClave = h('input', { id: 'arClave', type: 'password', autocomplete: 'new-password', placeholder: A.configured ? 'Guardada. Escribí una nueva solo para cambiarla' : '' });
      async function saveArca() {
        var body = { cuit: aCuit.value, representado: aRepr.value, clave: aClave.value };
        aClave.value = '';
        var r = await App.post(null, '/api/settings/arca', body);
        body.clave = '';
        App.toast(r.ok ? 'Acceso a ARCA guardado' : r.error);
        if (r.ok) App.rerender();
      }
      async function clearArca() {
        var r = await App.post(null, '/api/settings/arca', { clear: true });
        App.toast(r.ok ? 'Acceso a ARCA borrado' : r.error);
        if (r.ok) App.rerender();
      }
      page.appendChild(h('section', { class: 'card s12' },
        h('header', null, h('div', null, h('h2', null, 'Acceso a ARCA para Comprobantes'), h('p', { class: 'lead' }, 'CUIT y clave fiscal con los que la app trae los comprobantes recibidos y emitidos. Se cargan una sola vez.')),
          A.configured ? h('span', { class: 'badge good' }, 'Guardado') : h('span', { class: 'badge neutral' }, 'Sin cargar')),
        h('div', { class: 'form' },
          field('arCuit', 'CUIT con el que se ingresa a ARCA', aCuit, { req: true }),
          field('arRepr', 'CUIT a consultar (opcional)', aRepr, { hint: 'Si se administra otra empresa o se representa a otra persona.' }),
          field('arClave', 'Clave fiscal', aClave, { wide: true, req: !A.configured, hint: 'Queda guardada cifrada en esta computadora y nunca se muestra en pantalla.' })),
        h('div', { class: 'btnrow' },
          h('button', { class: 'btn primary', type: 'button', onclick: saveArca }, 'Guardar acceso'),
          A.configured ? h('button', { class: 'btn', type: 'button', onclick: clearArca }, 'Borrar acceso') : null)));

      page.appendChild(h('section', { class: 'card s12' },
        h('header', null, h('div', null, h('h2', null, 'Dónde se guardan los datos'), h('p', { class: 'lead' }, 'Todo queda en la carpeta "data" dentro de la carpeta de la app, en este equipo.'))),
        App.table([{ label: 'Archivo o carpeta' }, { label: 'Contenido' }, { label: 'Recomendación' }], [
          ['data/certs/', 'Clave privada y certificado de cada ambiente', 'No compartir nunca. Hacé una copia de respaldo en un lugar protegido.'],
          ['data/settings.json', 'Datos del emisor y ambiente activo', 'Se puede respaldar junto con la carpeta certs.'],
          ['data/users.json', 'Usuarios y contraseñas cifradas', 'No copiar a otros equipos.'],
          ['data/arca-credentials.json', 'CUIT y clave fiscal de ARCA, cifrados', 'No compartir nunca. Se usa solo para traer comprobantes.'],
          ['data/.secret.key', 'Clave interna de cifrado', 'No compartir nunca.'],
          ['data/audit.log', 'Registro de actividad', 'Consultalo desde Usuarios.'],
          ['data/ta/', 'Tickets de acceso de ARCA (12 horas)', 'Se regeneran solos. No hace falta respaldarlos.']
        ].map(function (r) { return h('tr', null, h('td', { class: 'mono' }, r[0]), h('td', { class: 'wrap' }, r[1]), h('td', { class: 'wrap' }, r[2])); }))));
    }
  });

  /* ---------------- USUARIOS ---------------- */
  var EVENTS = {
    setup: 'Configuración inicial', login: 'Ingreso', logout: 'Salida', login_failed: 'Ingreso fallido', login_blocked: 'Ingreso bloqueado',
    password_changed: 'Cambio de contraseña', password_change_failed: 'Cambio de contraseña fallido', password_reset: 'Contraseña restablecida',
    user_created: 'Usuario creado', user_deleted: 'Usuario eliminado', issuer_saved: 'Datos del emisor guardados', env_changed: 'Cambio de ambiente',
    env_change_failed: 'Cambio de ambiente rechazado', csr_generated: 'Pedido de certificado generado', certificate_loaded: 'Certificado cargado',
    connection_test: 'Prueba de conexión', voucher_issued: 'Comprobante emitido', arca_credentials: 'Acceso a ARCA actualizado',
    vouchers_ws: 'Emitidos traídos por web service', vouchers_portal: 'Comprobantes traídos de ARCA', vouchers_portal_failed: 'Descarga de ARCA fallida'
  };
  var BAD_EVENTS = ['login_failed', 'login_blocked', 'password_change_failed', 'env_change_failed'];
  App.register('usuarios', {
    title: 'Usuarios y actividad', nav: 'Usuarios', icon: 'users', group: 'admin', admin: true,
    sub: 'Quién puede usar la app y qué se hizo',
    render: async function (page) {
      var r = await App.get(null, '/api/users');
      if (!r.ok) { page.appendChild(h('section', { class: 'card s12' }, App.errorBanner(r))); return; }
      var tbody = h('tbody');
      function drawUsers(list) {
        App.clear(tbody);
        list.forEach(function (u) {
          var me = u.username === App.user.username;
          tbody.appendChild(h('tr', null,
            h('td', null, h('b', null, u.name), h('div', { class: 'hint mono' }, u.username)),
            h('td', null, h('span', { class: 'badge ' + (u.role === 'admin' ? 'info' : 'neutral') }, u.role === 'admin' ? 'Administrador' : 'Operador')),
            h('td', null, App.dateTime(u.lastLogin)), h('td', null, App.dateTime(u.passwordChangedAt)),
            h('td', null, h('div', { class: 'btnrow' },
              me ? h('a', { class: 'btn sm', href: '#/cuenta' }, 'Mi cuenta') : h('button', { class: 'btn sm', type: 'button', onclick: function () { resetPw(u); } }, 'Nueva contraseña'),
              me ? null : h('button', { class: 'btn sm danger', type: 'button', onclick: function () { del(u); } }, 'Eliminar')))));
        });
      }
      async function resetPw(u) {
        var pw = h('input', { type: 'password', id: 'rPw', autocomplete: 'new-password' });
        var rules = App.passwordRules(pw, { value: u.username });
        var err = h('div');
        await App.modal({ title: 'Nueva contraseña para ' + u.name,
          body: [h('p', null, 'Comunicásela a la persona por un medio seguro y pedile que la cambie desde Mi cuenta. Sus sesiones abiertas se cierran.'), field('rPw', 'Contraseña nueva', pw, { req: true }), rules.el, err],
          actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, onClick: async function () {
            var x = await App.post(null, '/api/users/reset', { username: u.username, password: pw.value });
            if (!x.ok) { App.clear(err); err.appendChild(App.banner('bad', null, x.error)); return false; }
            App.toast('Contraseña actualizada'); drawUsers(x.users); loadAudit(); return true;
          } }] });
      }
      async function del(u) {
        var ok = await App.modal({ title: 'Eliminar a ' + u.name, body: [h('p', null, 'La persona no va a poder ingresar más. Lo que emitió queda registrado en ARCA y en el registro de actividad.')],
          actions: [{ label: 'Cancelar', value: false }, { label: 'Eliminar usuario', danger: true, value: true }] });
        if (!ok) return;
        var x = await App.post(null, '/api/users/delete', { username: u.username });
        if (!x.ok) { App.toast(x.error); return; }
        App.toast('Usuario eliminado'); drawUsers(x.users); loadAudit();
      }
      page.appendChild(h('section', { class: 'card s8' },
        h('header', null, h('div', null, h('h2', null, 'Usuarios'), h('p', { class: 'lead' }, 'Los administradores configuran la app; los operadores solo emiten y consultan.'))),
        h('div', { class: 'tablewrap' }, h('table', null, h('thead', null, h('tr', null, ['Usuario', 'Rol', 'Último ingreso', 'Contraseña cambiada', 'Acciones'].map(function (t) { return h('th', null, t); }))), tbody))));
      drawUsers(r.users);

      var nu = { name: h('input', { id: 'nName', maxlength: '80' }), user: h('input', { id: 'nUser', maxlength: '32', autocapitalize: 'none', spellcheck: 'false' }),
        role: h('select', { id: 'nRole' }, h('option', { value: 'operador' }, 'Operador'), h('option', { value: 'admin' }, 'Administrador')), pw: h('input', { id: 'nPw', type: 'password', autocomplete: 'new-password' }) };
      var rules = App.passwordRules(nu.pw, nu.user);
      var nErr = h('div');
      var nForm = h('form', { class: 'stack', novalidate: true },
        field('nName', 'Nombre y apellido', nu.name), field('nUser', 'Usuario', nu.user, { req: true }), field('nRole', 'Rol', nu.role), field('nPw', 'Contraseña inicial', nu.pw, { req: true }), rules.el, nErr,
        h('div', { class: 'btnrow' }, h('button', { class: 'btn primary', type: 'submit' }, App.ic('plus'), 'Crear usuario')));
      nForm.addEventListener('submit', async function (ev) {
        ev.preventDefault(); App.clear(nErr);
        var x = await App.post(null, '/api/users', { name: nu.name.value, username: nu.user.value, role: nu.role.value, password: nu.pw.value });
        if (!x.ok) { nErr.appendChild(App.banner('bad', null, x.error)); return; }
        App.toast('Usuario creado'); nForm.reset(); rules.ok(); drawUsers(x.users); loadAudit();
      });
      page.appendChild(h('section', { class: 'card s4' }, h('h2', null, 'Agregar un usuario'), nForm));

      var aBody = h('tbody');
      page.appendChild(h('section', { class: 'card s12' },
        h('header', null, h('div', null, h('h2', null, 'Registro de actividad'), h('p', { class: 'lead' }, 'Últimos 200 eventos de seguridad, configuración y emisión.')), h('button', { class: 'btn sm', type: 'button', onclick: loadAudit }, App.ic('refresh'), 'Actualizar')),
        h('div', { class: 'tablewrap', style: 'max-height:60vh' }, h('table', null, h('thead', null, h('tr', null, ['Fecha y hora', 'Usuario', 'Evento', 'Detalle'].map(function (t) { return h('th', null, t); }))), aBody))));
      async function loadAudit() {
        var a = await App.get(null, '/api/audit?limit=200');
        App.clear(aBody);
        if (!a.ok || !a.rows.length) { aBody.appendChild(h('tr', null, h('td', { colspan: 4, class: 'muted' }, a.ok ? 'Sin eventos.' : a.error))); return; }
        a.rows.forEach(function (x) {
          aBody.appendChild(h('tr', null, h('td', { class: 'mono' }, App.dateTime(x.at)), h('td', null, x.user || '—'),
            h('td', null, h('span', { class: 'badge ' + (BAD_EVENTS.indexOf(x.event) >= 0 ? 'bad' : x.event === 'voucher_issued' ? 'good' : 'neutral') }, EVENTS[x.event] || x.event)), h('td', { class: 'wrap' }, x.detail || '')));
        });
      }
      loadAudit();
    }
  });

  /* ---------------- MI CUENTA ---------------- */
  App.register('cuenta', {
    title: 'Mi cuenta', nav: 'Mi cuenta', icon: 'user', group: 'admin',
    sub: 'Tus datos de acceso y cambio de contraseña',
    render: function (page) {
      var u = App.user;
      page.appendChild(h('section', { class: 'card s5' }, h('h2', null, 'Tus datos'),
        App.kvTable([['Nombre', u.name], ['Usuario', h('span', { class: 'mono' }, u.username)], ['Rol', u.role === 'admin' ? 'Administrador' : 'Operador'], ['Último ingreso', App.dateTime(u.lastLogin)], ['Contraseña cambiada', App.dateTime(u.passwordChangedAt)]]),
        App.banner('info', 'Sesión', 'La sesión se cierra sola después de 30 minutos sin actividad y, como máximo, a las 12 horas.')));
      var cur = h('input', { id: 'cCur', type: 'password', autocomplete: 'current-password' });
      var nw = h('input', { id: 'cNew', type: 'password', autocomplete: 'new-password' });
      var nw2 = h('input', { id: 'cNew2', type: 'password', autocomplete: 'new-password' });
      var rules = App.passwordRules(nw, { value: u.username }, nw2);
      var err = h('div');
      var form = h('form', { class: 'form', novalidate: true },
        field('cCur', 'Contraseña actual', cur, { req: true, wide: true }), field('cNew', 'Contraseña nueva', nw, { req: true }), field('cNew2', 'Repetí la contraseña nueva', nw2, { req: true }),
        h('div', { class: 'field wide' }, rules.el), h('div', { class: 'field wide' }, err, h('div', { class: 'btnrow' }, h('button', { class: 'btn primary', type: 'submit' }, App.ic('lock'), 'Cambiar contraseña'))));
      form.addEventListener('submit', async function (ev) {
        ev.preventDefault(); App.clear(err);
        if (!rules.ok()) { err.appendChild(App.banner('bad', null, 'La contraseña nueva todavía no cumple los requisitos.')); return; }
        var r = await App.post(null, '/api/auth/password', { current: cur.value, next: nw.value, next2: nw2.value });
        if (!r.ok) { err.appendChild(App.banner('bad', null, r.error)); return; }
        form.reset(); rules.ok(); App.toast('Contraseña cambiada. Se cerraron tus otras sesiones.');
      });
      page.appendChild(h('section', { class: 'card s7' }, h('header', null, h('div', null, h('h2', null, 'Cambiar contraseña'), h('p', { class: 'lead' }, 'Al menos 12 caracteres, con letras y números, sin incluir tu usuario.'))), form));
    }
  });
})();
