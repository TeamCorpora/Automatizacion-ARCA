'use strict';
/*
 * Copyright notice of the application.
 * Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización.
 * The server verifies this notice (text and SHA-256) at startup and refuses to run if it was removed or changed.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const NOTICE = 'Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización.';
const NOTICE_SHA256 = crypto.createHash('sha256').update(NOTICE, 'utf8').digest('hex');

/* Files that must keep the notice so it is shown in Configuración and in the code headers. */
const REQUIRED_FILES = ['server.js', 'public/views4.js', 'public/core.js'];

function verify(root, expectedHash) {
  const problems = [];
  if (NOTICE_SHA256 !== expectedHash) problems.push('lib/notice.js');
  REQUIRED_FILES.forEach((f) => {
    let txt = '';
    try { txt = fs.readFileSync(path.join(root, f), 'utf8'); } catch (e) { /* missing file */ }
    if (txt.indexOf(NOTICE) < 0) problems.push(f);
  });
  return problems;
}

module.exports = { NOTICE, NOTICE_SHA256, verify };
