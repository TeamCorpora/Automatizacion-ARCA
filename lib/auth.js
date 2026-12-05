'use strict';
/* Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización. */
/*
 * Local users and sessions for Conector ARCA.
 * Passwords: scrypt with a random salt per user. Minimum 12 characters, letters and numbers.
 * Sessions: random token in an HttpOnly, SameSite=Strict cookie, plus a CSRF token for every change.
 * Failed logins lock the user for a few minutes. Every security event goes to data/audit.log.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const USERS_FILE = path.join(store.DATA, 'users.json');
const AUDIT_FILE = path.join(store.DATA, 'audit.log');
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };
const IDLE_MS = 30 * 60 * 1000;
const ABSOLUTE_MS = 12 * 60 * 60 * 1000;
const MAX_FAILS = 5;
const LOCK_MS = 5 * 60 * 1000;

function fail(message, code, status) { const e = new Error(message); e.code = code || 'INVALID'; e.status = status || 400; return e; }

/* ---------- Users file ---------- */
function readUsers() { return store.readJson(USERS_FILE, []); }
function writeUsers(list) { store.writeSecure(USERS_FILE, JSON.stringify(list, null, 2)); }
function hasUsers() { return readUsers().length > 0; }
function publicUser(u) {
  return { username: u.username, name: u.name, role: u.role, createdAt: u.createdAt, lastLogin: u.lastLogin || null, passwordChangedAt: u.passwordChangedAt || u.createdAt };
}
function findUser(username) {
  const key = String(username || '').trim().toLowerCase();
  return readUsers().filter((u) => u.username === key)[0] || null;
}

/* ---------- Validation ---------- */
function validateUsername(u) {
  u = String(u || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(u)) throw fail('El usuario debe tener entre 3 y 32 caracteres: letras sin tilde, números, punto, guion o guion bajo.');
  return u;
}
function passwordProblems(pw, username) {
  pw = String(pw || '');
  const out = [];
  if (pw.length < 12) out.push('tener al menos 12 caracteres');
  if (pw.length > 128) out.push('tener como máximo 128 caracteres');
  if (!/[A-Za-z]/.test(pw)) out.push('incluir letras');
  if (!/\d/.test(pw)) out.push('incluir números');
  if (username && pw.toLowerCase().indexOf(String(username).toLowerCase()) >= 0) out.push('no contener el nombre de usuario');
  if (/^(.)\1+$/.test(pw)) out.push('no repetir un mismo carácter');
  return out;
}
function validatePassword(pw, username) {
  const p = passwordProblems(pw, username);
  if (p.length) throw fail('La contraseña debe ' + p.join(', ') + '.');
}

/* ---------- Hashing ---------- */
function hash(pw, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(pw), Buffer.from(salt, 'hex'), 64, SCRYPT, (err, key) => (err ? reject(err) : resolve(key.toString('hex'))));
  });
}
async function makeSecret(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt: salt, hash: await hash(pw, salt), algo: 'scrypt-32768-8-1' };
}
const DUMMY_SALT = crypto.randomBytes(16).toString('hex');

/* ---------- Audit ---------- */
function audit(event, user, detail) {
  const line = JSON.stringify({ at: new Date().toISOString(), event: event, user: user || '', detail: detail || '' });
  try { store.ensureDir(path.dirname(AUDIT_FILE)); fs.appendFileSync(AUDIT_FILE, line + '\n', { mode: 0o600 }); } catch (e) { /* ignore */ }
}
function readAudit(limit) {
  try {
    const lines = fs.readFileSync(AUDIT_FILE, 'utf8').trim().split('\n').filter(Boolean);
    return lines.slice(-limit).reverse().map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
  } catch (e) { return []; }
}

/* ---------- Throttling ---------- */
const fails = new Map();
let globalFails = [];
function lockedFor(key) {
  const f = fails.get(key);
  if (f && f.until > Date.now()) return Math.ceil((f.until - Date.now()) / 60000);
  return 0;
}
function registerFail(key) {
  const f = fails.get(key) || { count: 0, until: 0, locks: 0 };
  f.count++;
  if (f.count >= MAX_FAILS) { f.locks++; f.until = Date.now() + LOCK_MS * f.locks; f.count = 0; }
  fails.set(key, f);
  globalFails.push(Date.now());
  globalFails = globalFails.filter((t) => Date.now() - t < 10 * 60 * 1000);
  return f.until > Date.now();
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/* ---------- Sessions ---------- */
const sessions = new Map();
function createSession(user) {
  const token = crypto.randomBytes(32).toString('base64url');
  const s = { token: token, csrf: crypto.randomBytes(24).toString('base64url'), username: user.username, created: Date.now(), last: Date.now() };
  sessions.set(token, s);
  return s;
}
function getSession(token, touch) {
  if (!token) return null;
  const s = sessions.get(token);
  if (!s) return null;
  const now = Date.now();
  if (now - s.last > IDLE_MS || now - s.created > ABSOLUTE_MS) { sessions.delete(token); return null; }
  const u = findUser(s.username);
  if (!u) { sessions.delete(token); return null; }
  if (touch) s.last = now;
  s.user = publicUser(u);
  return s;
}
function destroySession(token) { sessions.delete(token); }
function destroyUserSessions(username, exceptToken) {
  sessions.forEach((s, t) => { if (s.username === username && t !== exceptToken) sessions.delete(t); });
}

/* ---------- Operations ---------- */
async function setupFirstUser(b) {
  if (hasUsers()) throw fail('Ya existe un usuario. Ingresá con tu usuario y contraseña.', 'ALREADY_SETUP', 409);
  const username = validateUsername(b.username);
  const name = String(b.name || '').trim().slice(0, 80) || username;
  validatePassword(b.password, username);
  if (b.password !== b.password2) throw fail('Las contraseñas no coinciden.');
  const sec = await makeSecret(b.password);
  const u = Object.assign({ username: username, name: name, role: 'admin', createdAt: new Date().toISOString(), passwordChangedAt: new Date().toISOString() }, sec);
  writeUsers([u]);
  audit('setup', username, 'Primer usuario administrador creado');
  return u;
}
async function login(username, password) {
  const key = String(username || '').trim().toLowerCase();
  const mins = lockedFor(key);
  if (mins) { audit('login_blocked', key, 'Usuario bloqueado temporalmente'); throw fail('Demasiados intentos fallidos. Probá de nuevo en ' + mins + (mins === 1 ? ' minuto.' : ' minutos.'), 'LOCKED', 429); }
  if (globalFails.length >= 20) await sleep(2000);
  const u = findUser(key);
  const calc = await hash(password || '', u ? u.salt : DUMMY_SALT);
  const ok = !!u && crypto.timingSafeEqual(Buffer.from(calc, 'hex'), Buffer.from(u.hash, 'hex'));
  if (!ok) {
    const nowLocked = registerFail(key);
    audit('login_failed', key, nowLocked ? 'Usuario bloqueado por intentos fallidos' : '');
    throw fail(nowLocked ? 'Demasiados intentos fallidos. El usuario quedó bloqueado por unos minutos.' : 'Usuario o contraseña incorrectos.', nowLocked ? 'LOCKED' : 'BAD_LOGIN', 401);
  }
  fails.delete(key);
  const list = readUsers();
  list.forEach((x) => { if (x.username === key) x.lastLogin = new Date().toISOString(); });
  writeUsers(list);
  audit('login', key, '');
  return createSession(u);
}
async function verifyPassword(username, password) {
  const u = findUser(username);
  if (!u) return false;
  const calc = await hash(password || '', u.salt);
  return crypto.timingSafeEqual(Buffer.from(calc, 'hex'), Buffer.from(u.hash, 'hex'));
}
async function changePassword(username, current, next, next2, token) {
  if (!(await verifyPassword(username, current))) { audit('password_change_failed', username, 'Contraseña actual incorrecta'); throw fail('La contraseña actual no es correcta.', 'BAD_LOGIN', 401); }
  validatePassword(next, username);
  if (next !== next2) throw fail('Las contraseñas nuevas no coinciden.');
  if (next === current) throw fail('La contraseña nueva tiene que ser distinta de la actual.');
  const sec = await makeSecret(next);
  const list = readUsers();
  list.forEach((x) => { if (x.username === username) Object.assign(x, sec, { passwordChangedAt: new Date().toISOString() }); });
  writeUsers(list);
  destroyUserSessions(username, token);
  audit('password_changed', username, '');
}
async function createUser(b, by) {
  const username = validateUsername(b.username);
  if (findUser(username)) throw fail('Ya existe un usuario con ese nombre.');
  validatePassword(b.password, username);
  const role = b.role === 'admin' ? 'admin' : 'operador';
  const sec = await makeSecret(b.password);
  const list = readUsers();
  list.push(Object.assign({ username: username, name: String(b.name || '').trim().slice(0, 80) || username, role: role, createdAt: new Date().toISOString(), passwordChangedAt: new Date().toISOString() }, sec));
  writeUsers(list);
  audit('user_created', by, username + ' (' + role + ')');
}
async function resetPassword(username, password, by) {
  const u = findUser(username);
  if (!u) throw fail('El usuario no existe.', 'NOT_FOUND', 404);
  validatePassword(password, u.username);
  const sec = await makeSecret(password);
  const list = readUsers();
  list.forEach((x) => { if (x.username === u.username) Object.assign(x, sec, { passwordChangedAt: new Date().toISOString() }); });
  writeUsers(list);
  destroyUserSessions(u.username);
  fails.delete(u.username);
  audit('password_reset', by, u.username);
}
function deleteUser(username, by) {
  const u = findUser(username);
  if (!u) throw fail('El usuario no existe.', 'NOT_FOUND', 404);
  if (u.username === by) throw fail('No podés eliminar tu propio usuario.');
  const list = readUsers();
  if (u.role === 'admin' && list.filter((x) => x.role === 'admin').length <= 1) throw fail('Tiene que quedar al menos un administrador.');
  writeUsers(list.filter((x) => x.username !== u.username));
  destroyUserSessions(u.username);
  audit('user_deleted', by, u.username);
}
function listUsers() { return readUsers().map(publicUser); }

module.exports = {
  hasUsers, setupFirstUser, login, verifyPassword, changePassword, createUser, resetPassword, deleteUser, listUsers,
  getSession, destroySession, passwordProblems, audit, readAudit, IDLE_MS
};
