'use strict';
/* Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización. */
/*
 * Persistent storage for Conector ARCA: issuer settings, certificates and access tickets,
 * kept separately for each ARCA environment (homologacion = testing, produccion = live).
 * Everything lives in the data/ folder next to the app. Private keys never leave this module
 * except to sign the WSAA login request.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const forge = require('node-forge');

const ROOT = path.resolve(__dirname, '..');
const DATA = process.env.CONECTOR_ARCA_DATA ? path.resolve(process.env.CONECTOR_ARCA_DATA) : path.join(ROOT, 'data');
const ENVS = ['homologacion', 'produccion'];
const ENV_LABEL = { homologacion: 'Homologación (pruebas)', produccion: 'Producción' };

const URLS = {
  homologacion: {
    wsaa: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',
    wsfe: 'https://wswhomo.afip.gov.ar/wsfev1/service.asmx',
    wscdc: 'https://wswhomo.afip.gov.ar/WSCDC/service.asmx',
    padron: 'https://awshomo.afip.gov.ar/sr-padron/webservices/personaServiceA5'
  },
  produccion: {
    wsaa: 'https://wsaa.afip.gov.ar/ws/services/LoginCms',
    wsfe: 'https://servicios1.afip.gov.ar/wsfev1/service.asmx',
    wscdc: 'https://servicios1.afip.gov.ar/WSCDC/service.asmx',
    padron: 'https://aws.afip.gov.ar/sr-padron/webservices/personaServiceA5'
  }
};

/* Issuer VAT conditions: Responsable Inscripto issues A and B vouchers; Monotributo and Exento issue C. */
const ISSUER_CONDITIONS = { '1': 'IVA Responsable Inscripto', '6': 'Responsable Monotributo', '4': 'IVA Sujeto Exento' };

const SETTINGS_FILE = path.join(DATA, 'settings.json');
const DEFAULTS = {
  version: 1,
  env: 'homologacion',
  emisor: { cuit: '', razonSocial: '', condicion: '6', domicilio: '', iibb: '', inicioActividades: '' },
  ptoVta: { homologacion: 1, produccion: null }
};

/* ---------- File helpers ---------- */
function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}
function writeSecure(file, content) {
  ensureDir(path.dirname(file));
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, content, { mode: 0o600 });
  fs.renameSync(tmp, file);
}
function readJson(file, def) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return def; }
}
function stamp() { return new Date().toISOString().replace(/[:.]/g, '-'); }
function fail(message, code) { const e = new Error(message); e.code = code || 'INVALID'; e.status = 400; return e; }

/* ---------- Settings ---------- */
let settings = null;
const listeners = [];
function normalize(s) {
  const out = Object.assign({}, DEFAULTS, s || {});
  out.emisor = Object.assign({}, DEFAULTS.emisor, (s && s.emisor) || {});
  out.ptoVta = Object.assign({}, DEFAULTS.ptoVta, (s && s.ptoVta) || {});
  if (ENVS.indexOf(out.env) < 0) out.env = 'homologacion';
  return out;
}
function get() { if (!settings) settings = normalize(readJson(SETTINGS_FILE, {})); return settings; }
function persist() { writeSecure(SETTINGS_FILE, JSON.stringify(settings, null, 2)); listeners.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } }); }
function onChange(fn) { listeners.push(fn); }
function env() { return get().env; }
function urls(e) { return URLS[e || env()]; }
function ptoVta(e) { return get().ptoVta[e || env()]; }

function saveEmisor(b) {
  const cuit = String(b.cuit || '').replace(/\D/g, '');
  if (!/^\d{11}$/.test(cuit) || !cuitCheck(cuit)) throw fail('El CUIT del emisor no es válido (11 dígitos con dígito verificador correcto).');
  const razon = String(b.razonSocial || '').trim();
  if (razon.length < 2 || razon.length > 120) throw fail('Completá la razón social o nombre del emisor.');
  const cond = String(b.condicion || '');
  if (!ISSUER_CONDITIONS[cond]) throw fail('Elegí la condición frente al IVA del emisor: Responsable Inscripto, Responsable Monotributo o IVA Sujeto Exento.');
  const pv = {};
  ENVS.forEach((e) => {
    const raw = b.ptoVta ? b.ptoVta[e] : undefined;
    if (raw === undefined || raw === null || raw === '') { pv[e] = null; return; }
    const n = Number(raw);
    if (!(n >= 1 && n <= 99998) || Math.floor(n) !== n) throw fail('El punto de venta de ' + ENV_LABEL[e] + ' debe ser un número entre 1 y 99998.');
    pv[e] = n;
  });
  if (!pv.homologacion && !pv.produccion) throw fail('Indicá al menos un punto de venta.');
  const ini = String(b.inicioActividades || '').trim();
  if (ini && !/^\d{4}-\d{2}-\d{2}$/.test(ini)) throw fail('La fecha de inicio de actividades debe tener el formato AAAA-MM-DD.');
  const s = get();
  const cuitChanged = s.emisor.cuit && s.emisor.cuit !== cuit;
  s.emisor = {
    cuit: cuit, razonSocial: razon, condicion: cond,
    domicilio: String(b.domicilio || '').trim().slice(0, 160),
    iibb: String(b.iibb || '').trim().slice(0, 40),
    inicioActividades: ini
  };
  s.ptoVta = pv;
  if (s.env === 'produccion' && !pv.produccion) s.env = 'homologacion';
  persist();
  return { cuitChanged: !!cuitChanged };
}
function setEnv(e) {
  if (ENVS.indexOf(e) < 0) throw fail('Ambiente desconocido.');
  if (e === 'produccion') {
    if (!get().ptoVta.produccion) throw fail('Antes de pasar a producción, cargá el punto de venta de producción en los datos del emisor.');
    if (certInfo('produccion').state !== 'ready') throw fail('Antes de pasar a producción, cargá un certificado de producción vigente.');
  }
  get().env = e;
  persist();
}

/* ---------- CUIT check digit ---------- */
function cuitCheck(c) {
  if (!/^\d{11}$/.test(c)) return false;
  const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += w[i] * Number(c[i]);
  let dv = 11 - (sum % 11);
  if (dv === 11) dv = 0;
  const last = Number(c[10]);
  return dv === 10 ? (last === 9 || last === 4) : last === dv;
}

/* ---------- Certificates ---------- */
function certFiles(e) {
  const d = path.join(DATA, 'certs', e);
  return { dir: d, key: path.join(d, 'private.key'), csr: path.join(d, 'request.csr'), crt: path.join(d, 'certificate.crt'), meta: path.join(d, 'meta.json') };
}
function attr(dn, name) {
  const a = dn.attributes.filter((x) => x.name === name || x.shortName === name || (name === 'serialNumber' && x.type === '2.5.4.5'))[0];
  return a ? String(a.value) : '';
}
function describe(dn) {
  return dn.attributes.map((a) => (a.shortName || a.name || a.type) + '=' + a.value).join(', ');
}
function certInfo(e) {
  const f = certFiles(e);
  const meta = readJson(f.meta, {});
  const hasKey = fs.existsSync(f.key), hasCsr = fs.existsSync(f.csr), hasCrt = fs.existsSync(f.crt);
  let cert = null;
  if (hasCrt) {
    try {
      const c = forge.pki.certificateFromPem(fs.readFileSync(f.crt, 'utf8'));
      cert = {
        subject: describe(c.subject), issuer: describe(c.issuer),
        cuit: (attr(c.subject, 'serialNumber').match(/\d{11}/) || [''])[0],
        alias: attr(c.subject, 'commonName'),
        notBefore: c.validity.notBefore.toISOString(), notAfter: c.validity.notAfter.toISOString()
      };
    } catch (err) { cert = { error: 'El certificado guardado no se puede leer.' }; }
  }
  let state = 'none';
  if (hasKey && hasCrt && cert && !cert.error) state = new Date(cert.notAfter) < new Date() ? 'expired' : 'ready';
  else if (hasKey && hasCsr) state = 'csr';
  return {
    env: e, state: state, alias: meta.alias || (cert && cert.alias) || '',
    csrCreated: meta.csrCreated || null, crtLoaded: meta.crtLoaded || null, cert: cert,
    daysLeft: cert && cert.notAfter ? Math.floor((new Date(cert.notAfter) - Date.now()) / 86400000) : null
  };
}
function backupCerts(e) {
  const f = certFiles(e);
  const files = ['private.key', 'request.csr', 'certificate.crt', 'meta.json'].filter((n) => fs.existsSync(path.join(f.dir, n)));
  if (!files.length) return null;
  const dest = ensureDir(path.join(f.dir, 'backup-' + stamp()));
  files.forEach((n) => fs.renameSync(path.join(f.dir, n), path.join(dest, n)));
  return dest;
}
function asciiText(s, max) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 .,\-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function generateCsr(e, alias, cuitCert) {
  if (ENVS.indexOf(e) < 0) throw fail('Ambiente desconocido.');
  const em = get().emisor;
  if (!em.cuit) throw fail('Primero completá y guardá los datos del emisor.');
  const certCuit = String(cuitCert || em.cuit).replace(/\D/g, '');
  if (!cuitCheck(certCuit)) throw fail('El CUIT de quien tramita el certificado no es válido.');
  alias = String(alias || '').trim();
  if (!/^[A-Za-z0-9]{3,30}$/.test(alias)) throw fail('El alias debe tener entre 3 y 30 letras o números, sin espacios ni símbolos.');
  const pair = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' }
  });
  const key = forge.pki.privateKeyFromPem(pair.privateKey);
  const csr = forge.pki.createCertificationRequest();
  csr.publicKey = forge.pki.setRsaPublicKey(key.n, key.e);
  csr.setSubject([
    { name: 'countryName', value: 'AR' },
    { name: 'organizationName', value: asciiText(em.razonSocial, 60) || 'Emisor' },
    { name: 'commonName', value: alias },
    { type: '2.5.4.5', value: 'CUIT ' + certCuit }
  ]);
  csr.sign(key, forge.md.sha256.create());
  const csrPem = forge.pki.certificationRequestToPem(csr);
  const backup = backupCerts(e);
  const f = certFiles(e);
  writeSecure(f.key, pair.privateKey);
  writeSecure(f.csr, csrPem);
  writeSecure(f.meta, JSON.stringify({ alias: alias, cuit: certCuit, csrCreated: new Date().toISOString() }, null, 2));
  clearTickets(e);
  return { csr: csrPem, backup: !!backup };
}
function readCsr(e) {
  const f = certFiles(e);
  return fs.existsSync(f.csr) ? fs.readFileSync(f.csr, 'utf8') : '';
}
function loadCertificate(e, text) {
  if (ENVS.indexOf(e) < 0) throw fail('Ambiente desconocido.');
  const f = certFiles(e);
  if (!fs.existsSync(f.key)) throw fail('No hay una clave privada para este ambiente. Generá primero el pedido de certificado (CSR) desde esta app.');
  const m = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/.exec(String(text || ''));
  if (!m) throw fail('El archivo no contiene un certificado en formato PEM (debe empezar con -----BEGIN CERTIFICATE-----).');
  let cert;
  try { cert = forge.pki.certificateFromPem(m[0]); } catch (err) { throw fail('El certificado no se pudo leer. Descargalo de nuevo desde ARCA.'); }
  const key = forge.pki.privateKeyFromPem(fs.readFileSync(f.key, 'utf8'));
  if (cert.publicKey.n.compareTo(key.n) !== 0) {
    throw fail('Este certificado no corresponde al último pedido (CSR) generado en esta app para ' + ENV_LABEL[e] + '. Subí el certificado que ARCA emitió para ese pedido, o generá un pedido nuevo.');
  }
  if (cert.validity.notAfter < new Date()) throw fail('El certificado está vencido. Generá un pedido nuevo y tramitá otro certificado.');
  const warnings = [];
  const issuer = describe(cert.issuer);
  if (e === 'homologacion' && !/homo|test/i.test(issuer)) warnings.push('El emisor del certificado no parece ser la autoridad de homologación. Revisá que sea el certificado de pruebas (WSASS).');
  if (e === 'produccion' && /homo|test/i.test(issuer)) warnings.push('Este certificado parece ser de homologación (pruebas), no de producción.');
  const certCuit = (attr(cert.subject, 'serialNumber').match(/\d{11}/) || [''])[0];
  if (certCuit && get().emisor.cuit && certCuit !== get().emisor.cuit) warnings.push('El certificado es del CUIT ' + certCuit + ' y el emisor configurado es ' + get().emisor.cuit + '. Solo funciona si el emisor autorizó (delegó) los servicios a ese CUIT en ARCA.');
  writeSecure(f.crt, forge.pki.certificateToPem(cert));
  const meta = readJson(f.meta, {});
  meta.crtLoaded = new Date().toISOString();
  writeSecure(f.meta, JSON.stringify(meta, null, 2));
  clearTickets(e);
  return { info: certInfo(e), warnings: warnings };
}
function certPems(e) {
  const f = certFiles(e || env());
  const info = certInfo(e || env());
  if (info.state !== 'ready') {
    const err = new Error(info.state === 'expired'
      ? 'El certificado de ' + ENV_LABEL[e || env()] + ' está vencido. Tramitá uno nuevo en Configuración.'
      : 'Todavía no hay un certificado cargado para ' + ENV_LABEL[e || env()] + '. Completalo en Configuración.');
    err.code = 'NO_CERT';
    throw err;
  }
  return { crt: fs.readFileSync(f.crt, 'utf8'), key: fs.readFileSync(f.key, 'utf8') };
}

/* ---------- Access tickets (WSAA) ---------- */
function ticketFile(service, e) { return path.join(DATA, 'ta', e || env(), service.replace(/[^\w]/g, '_') + '.json'); }
function readTicket(service, e) { return readJson(ticketFile(service, e), null); }
function writeTicket(service, rec, e) { writeSecure(ticketFile(service, e), JSON.stringify(rec)); }
function clearTickets(e) {
  const dir = path.join(DATA, 'ta', e);
  if (!fs.existsSync(dir)) return;
  fs.readdirSync(dir).forEach((n) => { if (/\.json$/.test(n)) fs.renameSync(path.join(dir, n), path.join(dir, n + '.old')); });
}

/* ---------- One-time migration from the first version (config.json + .ta-cache) ---------- */
function migrateLegacy() {
  if (fs.existsSync(SETTINGS_FILE)) return false;
  const legacyFile = path.join(ROOT, 'config.json');
  const legacy = readJson(legacyFile, null);
  if (!legacy || !legacy.cuit) return false;
  const s = normalize({});
  s.emisor.cuit = String(legacy.cuit).replace(/\D/g, '');
  s.emisor.condicion = /exento/i.test(legacy.condicion || '') ? '4' : '6';
  s.ptoVta.homologacion = Number(legacy.ptoVta) || 1;
  try {
    const dir = path.resolve(ROOT, legacy.certDir || '.');
    const crt = fs.readFileSync(path.join(dir, legacy.certFile), 'utf8');
    const key = fs.readFileSync(path.join(dir, legacy.keyFile), 'utf8');
    const f = certFiles('homologacion');
    writeSecure(f.key, key);
    writeSecure(f.crt, crt);
    const c = forge.pki.certificateFromPem(crt);
    s.emisor.razonSocial = attr(c.subject, 'organizationName') || '';
    writeSecure(f.meta, JSON.stringify({ alias: attr(c.subject, 'commonName'), cuit: s.emisor.cuit, crtLoaded: new Date().toISOString(), migrated: true }, null, 2));
  } catch (err) { /* certificates not found: the user loads them from the app */ }
  const oldTa = path.join(ROOT, '.ta-cache');
  if (fs.existsSync(oldTa)) {
    fs.readdirSync(oldTa).filter((n) => /\.json$/.test(n)).forEach((n) => {
      const rec = readJson(path.join(oldTa, n), null);
      if (rec && rec.token) writeSecure(path.join(DATA, 'ta', 'homologacion', n), JSON.stringify(rec));
    });
  }
  settings = s;
  persist();
  return true;
}

function init() {
  ensureDir(DATA);
  migrateLegacy();
  get();
}

function publicSettings() {
  const s = get();
  return {
    env: s.env, envLabel: ENV_LABEL[s.env], emisor: s.emisor, condicionTxt: ISSUER_CONDITIONS[s.emisor.condicion] || '',
    ptoVta: s.ptoVta, conditions: ISSUER_CONDITIONS,
    certs: { homologacion: certInfo('homologacion'), produccion: certInfo('produccion') },
    configured: !!(s.emisor.cuit && s.emisor.razonSocial && s.ptoVta[s.env] && certInfo(s.env).state === 'ready')
  };
}

module.exports = {
  DATA, ENVS, ENV_LABEL, ISSUER_CONDITIONS, init, get, env, urls, ptoVta, onChange, saveEmisor, setEnv, cuitCheck,
  certInfo, generateCsr, readCsr, loadCertificate, certPems, readTicket, writeTicket, clearTickets, publicSettings,
  ensureDir, writeSecure, readJson
};
