/* Starts the app: decides between first-user setup, login and the main shell. */
(function () {
  'use strict';
  var App = window.App;
  App.initShell();
  App.get(null, '/api/auth/state').then(function (r) {
    if (!r.ok) { App.$('#boot').textContent = r.error || 'No se pudo iniciar la app.'; return; }
    if (r.setup) App.showAuth(true);
    else if (r.user) App.enterApp(r.user, r.csrf);
    else App.showAuth(false, '');
  });
})();
