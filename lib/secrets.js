'use strict';
/* Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización. */
/*
 * Encrypted storage for the ARCA login used by Mis Comprobantes (CUIT, optional represented CUIT, clave fiscal).
 * Saved in data/arca-credentials.json with AES-256-GCM; the key lives in data/.secret.key (created on first use).
 * The clave fiscal is decrypted only inside the server to log in to ARCA and is never sent to the browser.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const store = require('./store');

const KEY_FILE = () => path.join(store.DATA, '.secret.key');
const CRED_FILE = () => path.join(store.DATA, 'arca-credentials.json');

function key() {
  const f = KEY_FILE();
  if (!fs.existsSync(f)) store.writeSecure(f, crypto.randomBytes(32).toString('base64'));
  const k = Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'base64');
  if (k.length !== 32) throw new Error('La clave interna de cifrado está dañada.');
  return k;
}
function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}
function decrypt(box) {
  const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(box.iv, 'base64'));
  d.setAuthTag(Buffer.from(box.tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(box.data, 'base64')), d.final()]).toString('utf8');
}
function fail(message) { const e = new Error(message); e.code = 'INVALID'; e.status = 400; return e; }

/* Public view: never includes the clave fiscal. */
function info() {
  const c = store.readJson(CRED_FILE(), null);
  if (!c || !c.cuit || !c.clave) return { configured: false, cuit: '', representado: '', updated: null };
  return { configured: true, cuit: c.cuit, representado: c.representado || '', updated: c.updated || null };
}

/* Saves CUIT and represented CUIT; replaces the clave fiscal only when a new one is given. */
function save(b) {
  const cuit = String(b.cuit || '').replace(/\D/g, '');
  const representado = String(b.representado || '').replace(/\D/g, '');
  if (cuit.length !== 11) throw fail('El CUIT con el que se ingresa a ARCA debe tener 11 dígitos.');
  if (representado && representado.length !== 11) throw fail('El CUIT a consultar debe tener 11 dígitos.');
  const prev = store.readJson(CRED_FILE(), null);
  const clave = String(b.clave || '');
  if (!clave && !(prev && prev.clave)) throw fail('Escribí la clave fiscal.');
  const rec = { cuit, representado, clave: clave ? encrypt(clave) : prev.clave, updated: new Date().toISOString() };
  store.writeSecure(CRED_FILE(), JSON.stringify(rec));
  return info();
}

function clear() {
  if (fs.existsSync(CRED_FILE())) store.writeSecure(CRED_FILE(), JSON.stringify({}));
  return info();
}

/* Server-side only: returns the decrypted login for the ARCA robot. */
function load() {
  const c = store.readJson(CRED_FILE(), null);
  if (!c || !c.cuit || !c.clave) return null;
  return { cuit: c.cuit, representado: c.representado || c.cuit, clave: decrypt(c.clave) };
}

module.exports = { info, save, clear, load };
