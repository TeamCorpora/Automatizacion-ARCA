/* Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización. */
/* Login and first-user setup screens. */
(function () {
  'use strict';
  var App = window.App, h = App.h;

  function feature(icon, title, text) {
    return h('li', null, h('span', { class: 'ic', html: App.icon(icon) }), h('div', null, h('b', null, title), h('span', null, text)));
  }
  function aside(setup) {
    return h('section', { class: 'auth-aside' },
      h('div', { class: 'brand' }, h('img', { class: 'logo', src: 'icon.svg', alt: '' }), h('div', null, h('b', null, 'Conector ARCA'), h('small', null, 'Facturación electrónica y servicios de ARCA'))),
      h('h2', null, setup ? 'Bienvenida. Configuremos tu acceso.' : 'Tus comprobantes, autorizados por ARCA desde tu computadora.'),
      h('p', { class: 'lead' }, setup
        ? 'Es la primera vez que se abre la app en este equipo. Creá el usuario administrador: con él vas a cargar los datos del emisor, el certificado de ARCA y, si hace falta, otros usuarios.'
        : 'Emití comprobantes electrónicos, cargá lotes desde un archivo, consultá CUIT y verificá comprobantes.'),
      h('ul', { class: 'auth-feats' },
        feature('lock', 'Acceso con usuario y contraseña', 'Contraseñas de 12 caracteres o más, con letras y números. El usuario se bloquea unos minutos tras 5 intentos fallidos.'),
        feature('key', 'El certificado queda en este equipo', 'La clave privada se genera acá y nunca se envía a ningún lado.'),
        feature('activity', 'Registro de actividad', 'Ingresos, cambios de configuración y comprobantes emitidos quedan registrados.')),
      h('p', { class: 'legal' }, 'Conector ARCA es una herramienta independiente y no oficial. No está desarrollada ni respaldada por ARCA. Se conecta a los servicios web públicos de ARCA con el certificado digital de cada contribuyente.'));
  }
  function pwdField(id, label, autocomplete, extra) {
    var input = h('input', Object.assign({ id: id, type: 'password', autocomplete: autocomplete, required: true, maxlength: '128' }, extra || {}));
    var btn = h('button', { type: 'button', 'aria-controls': id, 'aria-label': 'Mostrar u ocultar la contraseña' }, 'Mostrar');
    btn.addEventListener('click', function () { var show = input.type === 'password'; input.type = show ? 'text' : 'password'; btn.textContent = show ? 'Ocultar' : 'Mostrar'; });
    return { input: input, el: h('div', { class: 'field' }, h('label', { for: id, class: 'req' }, label), h('div', { class: 'pwd' }, input, btn)) };
  }
  function errBox() { return h('div', { role: 'alert', 'aria-live': 'polite' }); }
  function showErr(box, msg) { App.clear(box); if (msg) box.appendChild(App.banner('bad', null, msg)); }

  /* Password rules shown live while typing. */
  App.passwordRules = function (pwInput, userInput, pw2Input) {
    var items = [
      ['len', 'Al menos 12 caracteres', function (p) { return p.length >= 12; }],
      ['let', 'Incluye letras', function (p) { return /[A-Za-z]/.test(p); }],
      ['num', 'Incluye números', function (p) { return /\d/.test(p); }],
      ['usr', 'No contiene el usuario', function (p, u) { return !u || p.toLowerCase().indexOf(u.toLowerCase()) < 0; }]
    ];
    if (pw2Input) items.push(['eq', 'Las dos contraseñas coinciden', function (p, u, p2) { return !!p && p === p2; }]);
    var list = h('ul', { class: 'rules', 'aria-label': 'Requisitos de la contraseña' });
    var lis = items.map(function (it) { var li = h('li', null, it[1]); list.appendChild(li); return li; });
    function check() {
      var p = pwInput.value, u = userInput ? userInput.value.trim() : '', p2 = pw2Input ? pw2Input.value : '';
      var all = true;
      items.forEach(function (it, i) { var ok = it[2](p, u, p2); lis[i].className = ok ? 'ok' : ''; if (!ok) all = false; });
      return all;
    }
    [pwInput, userInput, pw2Input].forEach(function (i) { if (i && i.addEventListener) i.addEventListener('input', check); });
    check();
    return { el: list, ok: check };
  };

  function loginForm(root, notice) {
    var user = h('input', { id: 'lUser', autocomplete: 'username', required: true, maxlength: '32', autocapitalize: 'none', spellcheck: 'false' });
    var pw = pwdField('lPass', 'Contraseña', 'current-password');
    var err = errBox();
    var btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Ingresar');
    var form = h('form', { novalidate: true },
      h('div', null, h('h1', null, 'Ingresá'), h('p', { class: 'lead' }, 'Usá el usuario y la contraseña que te dio el administrador de la app.')),
      notice ? App.banner('info', null, notice) : null,
      h('div', { class: 'field' }, h('label', { for: 'lUser', class: 'req' }, 'Usuario'), user),
      pw.el, err, btn,
      h('div', { class: 'auth-tools' }, h('button', { class: 'linkbtn', type: 'button', onclick: forgot }, '¿Olvidaste tu contraseña?'), h('a', { href: '#', class: 'linkbtn', onclick: function (e) { e.preventDefault(); help(); } }, 'Ayuda para empezar')));
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!user.value.trim() || !pw.input.value) { showErr(err, 'Completá el usuario y la contraseña.'); return; }
      btn.disabled = true; btn.textContent = 'Verificando…';
      var r = await App.post(null, '/api/auth/login', { username: user.value.trim(), password: pw.input.value });
      btn.disabled = false; btn.textContent = 'Ingresar';
      if (!r.ok) { showErr(err, r.error); pw.input.value = ''; pw.input.focus(); return; }
      App.enterApp(r.user, r.csrf);
    });
    root.appendChild(h('section', { class: 'auth-main' }, form));
    user.focus();
  }

  function setupForm(root) {
    var name = h('input', { id: 'sName', autocomplete: 'name', maxlength: '80', placeholder: 'Ej.: Ana Pérez' });
    var user = h('input', { id: 'sUser', autocomplete: 'username', required: true, maxlength: '32', autocapitalize: 'none', spellcheck: 'false', placeholder: 'Ej.: ana.perez' });
    var pw = pwdField('sPass', 'Contraseña', 'new-password');
    var pw2 = pwdField('sPass2', 'Repetí la contraseña', 'new-password');
    var rules = App.passwordRules(pw.input, user, pw2.input);
    var err = errBox();
    var btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Crear usuario e ingresar');
    var form = h('form', { novalidate: true },
      h('div', null, h('h1', null, 'Creá el primer usuario'), h('p', { class: 'lead' }, 'Va a ser el administrador. Guardá la contraseña en un lugar seguro: no se puede recuperar, solo reemplazar.')),
      h('div', { class: 'form' },
        h('div', { class: 'field' }, h('label', { for: 'sName' }, 'Nombre y apellido'), name),
        h('div', { class: 'field' }, h('label', { for: 'sUser', class: 'req' }, 'Usuario'), user, h('span', { class: 'hint' }, 'Entre 3 y 32 caracteres: letras sin tilde, números, punto o guion.')),
        pw.el, pw2.el),
      rules.el, err, btn);
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!rules.ok()) { showErr(err, 'La contraseña todavía no cumple todos los requisitos.'); return; }
      btn.disabled = true; btn.textContent = 'Creando…';
      var r = await App.post(null, '/api/auth/setup', { name: name.value.trim(), username: user.value.trim(), password: pw.input.value, password2: pw2.input.value });
      btn.disabled = false; btn.textContent = 'Crear usuario e ingresar';
      if (!r.ok) { showErr(err, r.error); return; }
      App.toast('Usuario creado. Ahora configurá el emisor y el certificado.');
      location.hash = '#/configuracion';
      App.enterApp(r.user, r.csrf);
    });
    root.appendChild(h('section', { class: 'auth-main' }, form));
    name.focus();
  }

  function forgot() {
    App.modal({
      title: 'Recuperar el acceso',
      body: [h('p', null, 'Las contraseñas se guardan cifradas y no se pueden recuperar. Hay dos caminos:'),
        h('ol', { style: 'margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px' },
          h('li', null, 'Pedile a un administrador que te asigne una contraseña nueva desde Usuarios.'),
          h('li', null, 'Si no queda ningún administrador con acceso, seguí la sección "Recuperar el acceso" del manual (archivo AI_SETUP_GUIDE.md en la carpeta de la app). Los datos del emisor y los certificados se conservan.'))],
      actions: [{ label: 'Entendido', primary: true }]
    });
  }
  function help() {
    App.modal({
      title: 'Ayuda para empezar',
      body: [h('p', null, 'Si es la primera vez: el administrador crea su usuario al abrir la app y después, desde Configuración, carga los datos del emisor y el certificado de ARCA.'),
        h('p', null, 'El manual completo está dentro de la app (menú Ayuda) y también en el archivo AI_SETUP_GUIDE.md de la carpeta de instalación, pensado para que una IA te guíe paso a paso.')],
      actions: [{ label: 'Cerrar', primary: true }]
    });
  }

  App.showAuth = function (setup, notice) {
    var root = App.$('#auth');
    App.clear(root);
    App.$('#boot').hidden = true;
    root.hidden = false;
    var wrap = h('div', { class: 'auth' });
    wrap.appendChild(aside(setup));
    root.appendChild(wrap);
    if (setup) setupForm(wrap); else loginForm(wrap, notice);
  };
})();
