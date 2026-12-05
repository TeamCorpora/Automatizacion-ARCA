'use strict';
/*
 * Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización.
 *
 * Conector ARCA: local server that talks to the ARCA web services (WSAA, WSFEv1, WSCDC, padron A5).
 * It listens only on 127.0.0.1, requires a logged-in user for every operation and keeps
 * issuer settings, certificates and tickets in the local data/ folder (see lib/store.js).
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const forge = require('node-forge');
const store = require('./lib/store');
const auth = require('./lib/auth');
const misComprobantes = require('./lib/miscomprobantes');
const secrets = require('./lib/secrets');
const { buildXlsx } = require('./lib/xlsx');

store.init();
/* Copyright check: the app does not start if the notice was removed or changed. */
const notice = require('./lib/notice');
const NOTICE_HASH = '6a5c0741a85db0a5c35a7a0c2dc56a3cc8dd4eed4237b28f7d631cec6d3deb7c';
const noticeProblems = notice.verify(__dirname, NOTICE_HASH);
if (noticeProblems.length) {
  console.error('La aplicación no puede iniciarse: se modificó o eliminó el aviso de derechos (' + noticeProblems.join(', ') + '). ' + notice.NOTICE);
  process.exit(1);
}
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.CONECTOR_ARCA_PORT) || 3010;
const PKG = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
/* Active issuer data and endpoints always follow the selected environment. */
const CONFIG = {
  get cuit() { return store.get().emisor.cuit; },
  get ptoVta() { return store.ptoVta(); },
  get env() { return store.env(); }
};
const URLS = new Proxy({}, { get: (t, k) => store.urls()[k] });
function requireIssuer() {
  if (!CONFIG.cuit) { const e = new Error('Todavía no se configuraron los datos del emisor. Completalos en Configuración.'); e.code = 'NO_EMISOR'; throw e; }
  if (!CONFIG.ptoVta) { const e = new Error('Falta el punto de venta de ' + store.ENV_LABEL[CONFIG.env] + '. Completalo en Configuración.'); e.code = 'NO_EMISOR'; throw e; }
}
const NS_FE = 'http://ar.gov.afip.dif.FEV1/';
const NS_CDC = 'http://servicios1.afip.gob.ar/wscdc/';
const NS_PADRON = 'http://a5.soap.ws.server.puc.sr/';

/* ---------- Helpers ---------- */
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function unesc(s) {
  return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
function tag(xml, name) {
  const m = new RegExp('<(?:\\w+:)?' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?' + name + '>').exec(xml);
  return m ? m[1] : null;
}
function tagAll(xml, name) {
  const re = new RegExp('<(?:\\w+:)?' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?' + name + '>', 'g');
  const out = [];
  let m;
  while ((m = re.exec(xml))) out.push(m[1]);
  return out;
}
function nowArt() { return new Date(Date.now() - 3 * 3600 * 1000); }
function pad(n) { return String(n).padStart(2, '0'); }
function isoArt(d) {
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + 'T' +
    pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds()) + '-03:00';
}
function todayCompact() {
  const d = nowArt();
  return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate());
}
function redact(xml) {
  return xml.replace(/<(\w+:)?Token>[\s\S]*?<\/(\w+:)?Token>/g, '<Token>***</Token>')
    .replace(/<(\w+:)?Sign>[\s\S]*?<\/(\w+:)?Sign>/g, '<Sign>***</Sign>')
    .replace(/<token>[\s\S]*?<\/token>/g, '<token>***</token>')
    .replace(/<sign>[\s\S]*?<\/sign>/g, '<sign>***</sign>');
}
function pretty(xml) {
  return xml.replace(/>\s*</g, '>\n<');
}

function postXml(url, soapAction, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({
      method: 'POST',
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + u.search,
      ciphers: 'DEFAULT@SECLEVEL=1',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'SOAPAction': soapAction
      },
      timeout: 40000
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => req.destroy(new Error('Tiempo de espera agotado al conectar con ARCA')));
    req.on('error', (e) => reject(new Error('No se pudo conectar con ARCA: ' + e.message)));
    req.write(body);
    req.end();
  });
}

/* ---------- WSAA ---------- */
function signTra(traXml, env) {
  const pems = store.certPems(env);
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(traXml, 'utf8');
  const cert = forge.pki.certificateFromPem(pems.crt);
  const key = forge.pki.privateKeyFromPem(pems.key);
  p7.addCertificate(cert);
  p7.addSigner({
    key: key,
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() }
    ]
  });
  p7.sign();
  const der = forge.asn1.toDer(p7.toAsn1()).getBytes();
  return Buffer.from(der, 'binary').toString('base64');
}

function tokenExpiry(token) {
  try {
    const dec = Buffer.from(token, 'base64').toString('utf8');
    const m = /exp_time="?(\d+)"?/.exec(dec);
    if (m) return Number(m[1]) * 1000;
  } catch (e) { /* ignore */ }
  return 0;
}

function readCache(service, env) {
  const t = store.readTicket(service, env);
  if (t && t.token && t.sign) {
    if (!t.exp) t.exp = tokenExpiry(t.token);
    return t;
  }
  return null;
}

async function getTicket(service, env) {
  env = env || store.env();
  const cached = readCache(service, env);
  if (cached && cached.exp - Date.now() > 5 * 60 * 1000) return cached;

  const now = nowArt();
  const tra = '<?xml version="1.0" encoding="UTF-8"?><loginTicketRequest version="1.0"><header>' +
    '<uniqueId>' + Math.floor(Date.now() / 1000) + '</uniqueId>' +
    '<generationTime>' + isoArt(new Date(now.getTime() - 10 * 60 * 1000)) + '</generationTime>' +
    '<expirationTime>' + isoArt(new Date(now.getTime() + 10 * 60 * 1000)) + '</expirationTime>' +
    '</header><service>' + service + '</service></loginTicketRequest>';
  const cms = signTra(tra, env);
  const soapEnv = '<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" ' +
    'xmlns:wsaa="http://wsaa.view.sua.dvadac.desein.afip.gov"><soapenv:Header/><soapenv:Body><wsaa:loginCms><wsaa:in0>' +
    cms + '</wsaa:in0></wsaa:loginCms></soapenv:Body></soapenv:Envelope>';
  const res = await postXml(store.urls(env).wsaa, '""', soapEnv);
  const ret = tag(res.text, 'loginCmsReturn');
  if (!ret) {
    const fault = tag(res.text, 'faultstring') || res.text.slice(0, 300);
    const code = tag(res.text, 'faultcode') || '';
    const e = new Error(fault);
    e.code = /alreadyAuthenticated/.test(code) ? 'TA_NOT_CACHED' : 'WSAA_FAULT';
    if (e.code === 'TA_NOT_CACHED') {
      e.message = 'ARCA ya emitió un ticket de acceso para este servicio y no está guardado en este equipo. ' +
        'ARCA lo vuelve a emitir recién cuando vence (hasta 12 horas después de la emisión).';
    } else if (/cms\.cert\.untrusted|no autorizado|notAuthorized|cms\.bad/i.test(fault + ' ' + code)) {
      e.message = 'ARCA rechazó el certificado: ' + fault + '. Revisá que sea del ambiente correcto y que esté autorizado para el servicio ' + service + '.';
    } else if (/generationTime|expirationTime/i.test(fault)) {
      e.message = 'ARCA rechazó la hora del pedido. Revisá que la fecha y la hora de la computadora estén bien configuradas. (' + fault + ')';
    }
    throw e;
  }
  const ta = unesc(ret);
  const token = tag(ta, 'token');
  const sign = tag(ta, 'sign');
  const expStr = tag(ta, 'expirationTime');
  const exp = expStr ? Date.parse(expStr) : tokenExpiry(token);
  const rec = { token: token, sign: sign, exp: exp };
  store.writeTicket(service, rec, env);
  return rec;
}

/* ---------- WSFEv1 ---------- */
async function feCall(method, inner) {
  requireIssuer();
  const t = await getTicket('wsfe');
  const body = '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ar="' + NS_FE + '">' +
    '<soap:Body><ar:' + method + '><ar:Auth><ar:Token>' + t.token + '</ar:Token><ar:Sign>' + t.sign + '</ar:Sign><ar:Cuit>' + CONFIG.cuit + '</ar:Cuit></ar:Auth>' +
    inner + '</ar:' + method + '></soap:Body></soap:Envelope>';
  const res = await postXml(URLS.wsfe, NS_FE + method, body);
  return { request: body, response: res.text };
}
function readErrors(xml) {
  return tagAll(tag(xml, 'Errors') || '', 'Err').map((e) => ({ code: tag(e, 'Code'), msg: tag(e, 'Msg') }));
}
function readObs(xml) {
  return tagAll(tag(xml, 'Observaciones') || '', 'Obs').map((e) => ({ code: tag(e, 'Code'), msg: tag(e, 'Msg') }));
}

async function lastAuthorized(tipo) {
  const r = await feCall('FECompUltimoAutorizado', '<ar:PtoVta>' + CONFIG.ptoVta + '</ar:PtoVta><ar:CbteTipo>' + tipo + '</ar:CbteTipo>');
  const errs = readErrors(r.response);
  if (errs.length) throw new Error(errs.map((e) => e.msg).join(' | '));
  return Number(tag(r.response, 'CbteNro') || 0);
}

/* ---------- Voucher types, letters and VAT ---------- */
const TYPE_LETTER = { 1: 'A', 2: 'A', 3: 'A', 6: 'B', 7: 'B', 8: 'B', 11: 'C', 12: 'C', 13: 'C' };
const TYPE_KIND = { 1: 'F', 2: 'ND', 3: 'NC', 6: 'F', 7: 'ND', 8: 'NC', 11: 'F', 12: 'ND', 13: 'NC' };
const TYPE_OF = { A: { F: 1, ND: 2, NC: 3 }, B: { F: 6, ND: 7, NC: 8 }, C: { F: 11, ND: 12, NC: 13 } };
const TYPE_NAME = { 1: 'Factura A', 2: 'Nota de Débito A', 3: 'Nota de Crédito A', 6: 'Factura B', 7: 'Nota de Débito B', 8: 'Nota de Crédito B', 11: 'Factura C', 12: 'Nota de Débito C', 13: 'Nota de Crédito C' };
/* ARCA VAT rate ids: 3 = 0 %, 4 = 10.5 %, 5 = 21 %, 6 = 27 %, 8 = 5 %, 9 = 2.5 % */
const IVA_RATES = { 3: 0, 4: 0.105, 5: 0.21, 6: 0.27, 8: 0.05, 9: 0.025 };
const A_CONDITIONS_FALLBACK = ['1', '6', '13', '16'];
function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }
function isRI() { return store.get().emisor.condicion === '1'; }
function issuerTypes() { return isRI() ? [1, 2, 3, 6, 7, 8] : [11, 12, 13]; }
function badRequest(msg) { const e = new Error(msg); e.code = 'INVALID'; return e; }
/* Receiver VAT conditions that receive an A voucher, as published by ARCA (ClaseCmp=A). */
async function aConditions() {
  try { const r = await feParam('condicion-iva-receptor-A'); if (r.ok && r.rows.length) return r.rows.map((x) => String(x.id)); } catch (e) { /* use fallback */ }
  return A_CONDITIONS_FALLBACK;
}
function letterFor(condIva, aIds) {
  if (!isRI()) return 'C';
  return aIds.indexOf(String(condIva)) >= 0 ? 'A' : 'B';
}
/* Totals for a voucher. Prices are net of VAT for a Responsable Inscripto issuer, final for C vouchers. */
function computeAmounts(items, ri) {
  const clean = (items || []).map((it) => ({ desc: String(it.desc || '').slice(0, 120), qty: Number(it.qty), price: Number(it.price), iva: Number(it.iva || 5) }))
    .filter((it) => it.desc || it.price);
  if (!clean.length) throw badRequest('Cargá al menos un renglón en el detalle.');
  clean.forEach((it) => {
    if (!(it.qty > 0)) throw badRequest('La cantidad de cada renglón tiene que ser mayor a cero.');
    if (!(it.price >= 0)) throw badRequest('El precio de cada renglón no puede ser negativo.');
    if (ri && !(it.iva in IVA_RATES)) throw badRequest('La alícuota de IVA de un renglón no es válida.');
  });
  if (!ri) {
    const total = round2(clean.reduce((a, it) => a + it.qty * it.price, 0));
    return { items: clean, neto: total, iva: 0, total: total, alicuotas: [] };
  }
  const groups = {};
  clean.forEach((it) => { groups[it.iva] = (groups[it.iva] || 0) + it.qty * it.price; });
  const alicuotas = Object.keys(groups).map((id) => { const base = round2(groups[id]); return { id: Number(id), base: base, importe: round2(base * IVA_RATES[id]) }; });
  const neto = round2(alicuotas.reduce((a, x) => a + x.base, 0));
  const iva = round2(alicuotas.reduce((a, x) => a + x.importe, 0));
  return { items: clean, neto: neto, iva: iva, total: round2(neto + iva), alicuotas: alicuotas };
}
/* From a final amount (VAT included) to net + VAT, matching the requested total when possible. */
function splitTotal(total, ivaId) {
  const rate = IVA_RATES[ivaId];
  let neto = round2(total / (1 + rate));
  for (const d of [0, 0.01, -0.01, 0.02, -0.02]) {
    const n = round2(neto + d);
    if (round2(n + round2(n * rate)) === round2(total)) { neto = n; break; }
  }
  return neto;
}

async function issueInvoice(b) {
  const ri = isRI();
  const docIn = String(b.docNro !== undefined && b.docNro !== null && b.docNro !== '' ? b.docNro : (b.cuit || '')).replace(/\D/g, '');
  const docTipo = [80, 86, 96, 99].indexOf(Number(b.docTipo)) >= 0 ? Number(b.docTipo) : (docIn && docIn !== '0' ? 80 : 99);
  const cuitRec = docTipo === 99 ? '' : docIn;
  const concepto = [1, 2, 3].indexOf(Number(b.concepto)) >= 0 ? Number(b.concepto) : 2;

  /* Voucher letter: C for Monotributo/Exento issuers; A or B for Responsable Inscripto depending on the receiver. */
  const explicit = TYPE_LETTER[Number(b.tipo)] ? Number(b.tipo) : 0;
  const kind = explicit ? TYPE_KIND[explicit] : (['F', 'NC', 'ND'].indexOf(b.kind) >= 0 ? b.kind : 'F');
  if (ri && !b.condIva) throw badRequest('Elegí la condición frente al IVA del cliente: define si el comprobante es A o B.');
  const letter = ri ? letterFor(b.condIva, await aConditions()) : 'C';
  const tipo = TYPE_OF[letter][kind];
  if (explicit && explicit !== tipo) {
    throw badRequest(TYPE_NAME[explicit] + ' no corresponde: ' + (ri ? 'con esa condición frente al IVA del cliente corresponde ' + TYPE_NAME[tipo] + '.' : 'el emisor es monotributista o exento y emite comprobantes C.'));
  }
  if (letter === 'A' && docTipo !== 80) throw badRequest('El comprobante A requiere el CUIT del cliente.');

  let amounts;
  if (Array.isArray(b.items) && b.items.length) amounts = computeAmounts(b.items, ri);
  else {
    const total = Number(b.importe);
    if (!(total > 0)) throw badRequest('El importe debe ser mayor a cero.');
    if (ri) {
      const ivaId = Number(b.alicuota || 5);
      if (!(ivaId in IVA_RATES)) throw badRequest('La alícuota de IVA no es válida.');
      amounts = computeAmounts([{ desc: b.descripcion || 'Según detalle', qty: 1, price: splitTotal(total, ivaId), iva: ivaId }], true);
    } else amounts = computeAmounts([{ desc: b.descripcion || 'Según detalle', qty: 1, price: round2(total) }], false);
  }
  if (!(amounts.total > 0)) throw badRequest('El importe total tiene que ser mayor a cero.');

  let asoc = null;
  if (b.asoc && b.asoc.nro) {
    const at = Number(b.asoc.tipo) || TYPE_OF[letter].F;
    if (TYPE_LETTER[at] !== letter) throw badRequest('El comprobante asociado tiene que ser de la misma letra (' + letter + ').');
    asoc = { tipo: at, ptoVta: Number(b.asoc.ptoVta) || CONFIG.ptoVta, nro: Number(b.asoc.nro) };
  }

  const last = await lastAuthorized(tipo);
  const num = last + 1;
  const fecha = todayCompact();
  const f2 = (n) => round2(n).toFixed(2);
  const dServ = /^\d{8}$/.test(String(b.servDesde || '')) ? String(b.servDesde) : fecha;
  const hServ = /^\d{8}$/.test(String(b.servHasta || '')) ? String(b.servHasta) : fecha;
  const vPago = /^\d{8}$/.test(String(b.vtoPago || '')) ? String(b.vtoPago) : fecha;
  let det = '<ar:Concepto>' + concepto + '</ar:Concepto>' +
    '<ar:DocTipo>' + docTipo + '</ar:DocTipo><ar:DocNro>' + (cuitRec || 0) + '</ar:DocNro>' +
    '<ar:CbteDesde>' + num + '</ar:CbteDesde><ar:CbteHasta>' + num + '</ar:CbteHasta><ar:CbteFch>' + fecha + '</ar:CbteFch>' +
    '<ar:ImpTotal>' + f2(amounts.total) + '</ar:ImpTotal><ar:ImpTotConc>0.00</ar:ImpTotConc><ar:ImpNeto>' + f2(amounts.neto) + '</ar:ImpNeto>' +
    '<ar:ImpOpEx>0.00</ar:ImpOpEx><ar:ImpTrib>0.00</ar:ImpTrib><ar:ImpIVA>' + f2(amounts.iva) + '</ar:ImpIVA>' +
    (concepto === 1 ? '' : '<ar:FchServDesde>' + dServ + '</ar:FchServDesde><ar:FchServHasta>' + hServ + '</ar:FchServHasta><ar:FchVtoPago>' + vPago + '</ar:FchVtoPago>') +
    '<ar:MonId>PES</ar:MonId><ar:MonCotiz>1</ar:MonCotiz>';
  if (b.condIva) det += '<ar:CondicionIVAReceptorId>' + Number(b.condIva) + '</ar:CondicionIVAReceptorId>';
  if (asoc) {
    det += '<ar:CbtesAsoc><ar:CbteAsoc><ar:Tipo>' + asoc.tipo + '</ar:Tipo><ar:PtoVta>' + asoc.ptoVta +
      '</ar:PtoVta><ar:Nro>' + asoc.nro + '</ar:Nro><ar:Cuit>' + CONFIG.cuit + '</ar:Cuit></ar:CbteAsoc></ar:CbtesAsoc>';
  }
  if (ri) {
    det += '<ar:Iva>' + amounts.alicuotas.map((a) => '<ar:AlicIva><ar:Id>' + a.id + '</ar:Id><ar:BaseImp>' + f2(a.base) + '</ar:BaseImp><ar:Importe>' + f2(a.importe) + '</ar:Importe></ar:AlicIva>').join('') + '</ar:Iva>';
  }
  const inner = '<ar:FeCAEReq><ar:FeCabReq><ar:CantReg>1</ar:CantReg><ar:PtoVta>' + CONFIG.ptoVta + '</ar:PtoVta><ar:CbteTipo>' + tipo +
    '</ar:CbteTipo></ar:FeCabReq><ar:FeDetReq><ar:FECAEDetRequest>' + det + '</ar:FECAEDetRequest></ar:FeDetReq></ar:FeCAEReq>';
  const fechaIso = fecha.slice(0, 4) + '-' + fecha.slice(4, 6) + '-' + fecha.slice(6, 8);
  const base = {
    ok: true, cbteTipo: tipo, letra: letter, ptoVta: CONFIG.ptoVta, numero: num, fecha: fechaIso, importe: amounts.total,
    neto: amounts.neto, ivaTotal: amounts.iva, alicuotas: amounts.alicuotas, items: amounts.items,
    docTipo: docTipo, docNro: cuitRec || '0', condIva: String(b.condIva || ''), concepto: concepto, asoc: asoc
  };
  let r;
  try {
    r = await feCall('FECAESolicitar', inner);
  } catch (e) {
    // The connection failed while waiting for the answer: ARCA may have authorized the voucher anyway.
    let after = -1;
    try { after = await lastAuthorized(tipo); } catch (_) { /* ignore */ }
    if (after === num) {
      const c = await feConsultar(tipo, num).catch(() => null);
      if (c && c.ok) {
        return Object.assign(base, { resultado: c.resultado || 'A', cae: c.cae, caeVto: c.caeVto, observaciones: [], errores: [], recuperado: true,
          request: pretty(redact(inner)), response: '(la respuesta se perdió; el comprobante se recuperó consultando a ARCA)' });
      }
    }
    const err = new Error(e.message + (after === -1 ? ' No se pudo confirmar si ARCA autorizó el comprobante: revisá la pantalla Emitidos antes de reintentar.' : ' ARCA no autorizó este comprobante.'));
    err.code = 'NETWORK';
    throw err;
  }
  const detResp = tag(r.response, 'FECAEDetResponse') || '';
  return Object.assign(base, {
    resultado: tag(detResp, 'Resultado') || tag(r.response, 'Resultado') || 'R',
    cae: tag(detResp, 'CAE') || '',
    caeVto: tag(detResp, 'CAEFchVto') || '',
    observaciones: readObs(detResp),
    errores: readErrors(r.response),
    request: pretty(redact(r.request)),
    response: pretty(r.response)
  });
}

/* ---------- Batch invoicing (CSV) ---------- */
const BATCH_MAX = 200;
const COND_FALLBACK = [['1', 'IVA Responsable Inscripto'], ['4', 'IVA Sujeto Exento'], ['5', 'Consumidor Final'], ['6', 'Responsable Monotributo'], ['7', 'Sujeto No Categorizado'], ['8', 'Proveedor del Exterior'], ['9', 'Cliente del Exterior'], ['10', 'IVA Liberado - Ley 19.640'], ['13', 'Monotributista Social'], ['15', 'IVA No Alcanzado'], ['16', 'Monotributo Trabajador Independiente Promovido']];
const COLUMN_ALIASES = {
  tipo_comprobante: ['tipo_comprobante', 'tipo_cbte', 'comprobante', 'tipo'],
  tipo_documento: ['tipo_documento', 'tipo_doc', 'doc_tipo', 'documento_tipo'],
  nro_documento: ['nro_documento', 'numero_documento', 'nro_doc', 'documento', 'doc_nro', 'cuit', 'dni'],
  nombre: ['nombre', 'cliente', 'razon_social', 'denominacion'],
  condicion_iva: ['condicion_iva', 'cond_iva', 'condicion_iva_receptor', 'iva'],
  concepto: ['concepto'],
  descripcion: ['descripcion', 'detalle'],
  importe: ['importe', 'importe_total', 'total', 'monto'],
  alicuota_iva: ['alicuota_iva', 'alicuota', 'tasa_iva', 'alicuota_de_iva'],
  servicio_desde: ['servicio_desde', 'fecha_servicio_desde', 'desde'],
  servicio_hasta: ['servicio_hasta', 'fecha_servicio_hasta', 'hasta'],
  vencimiento_pago: ['vencimiento_pago', 'vto_pago', 'fecha_vto_pago'],
  cbte_asociado_tipo: ['cbte_asociado_tipo', 'asociado_tipo'],
  cbte_asociado_pto_vta: ['cbte_asociado_pto_vta', 'asociado_pto_vta', 'asociado_punto_venta'],
  cbte_asociado_nro: ['cbte_asociado_nro', 'asociado_nro', 'asociado_numero']
};
function headerKey(h) {
  return String(h || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}
function canonicalColumns(data) {
  const out = {}; const unknown = [];
  Object.keys(data || {}).forEach((k) => {
    const hk = headerKey(k); let found = null;
    Object.keys(COLUMN_ALIASES).forEach((c) => { if (COLUMN_ALIASES[c].indexOf(hk) >= 0) found = c; });
    if (found) { if (out[found] === undefined || out[found] === '') out[found] = String(data[k] === null || data[k] === undefined ? '' : data[k]).trim(); }
    else if (hk) unknown.push(k);
  });
  return { cells: out, unknown: unknown };
}
function textKey(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
function parseAmount(sv) {
  let t = String(sv || '').trim().replace(/\s/g, '').replace(/^\$/, '');
  if (!t) return NaN;
  const hasC = t.indexOf(',') >= 0, hasD = t.indexOf('.') >= 0;
  if (hasC && hasD) { t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''); }
  else if (hasC) { t = /^\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.'); }
  else if (hasD) { if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ''); }
  if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
  return Number(t);
}
function parseDateCompact(sv) {
  const t = String(sv || '').trim();
  let y, m, d, mm;
  if ((mm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t))) { y = +mm[1]; m = +mm[2]; d = +mm[3]; }
  else if ((mm = /^(\d{2})[\/-](\d{2})[\/-](\d{4})$/.exec(t))) { d = +mm[1]; m = +mm[2]; y = +mm[3]; }
  else if ((mm = /^(\d{4})(\d{2})(\d{2})$/.exec(t))) { y = +mm[1]; m = +mm[2]; d = +mm[3]; }
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return String(y) + pad(m) + pad(d);
}
function cuitCheck(c) {
  if (!/^\d{11}$/.test(c)) return false;
  const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let sum = 0;
  for (let i = 0; i < 10; i++) sum += w[i] * Number(c[i]);
  let dv = 11 - (sum % 11); if (dv === 11) dv = 0;
  const last = Number(c[10]);
  return dv === 10 ? (last === 9 || last === 4) : last === dv;
}
async function condList() {
  try { const r = await feParam('condicion-iva-receptor'); if (r.ok && r.rows.length) return r.rows.map((x) => [String(x.id), x.desc]); } catch (e) { /* use fallback */ }
  return COND_FALLBACK;
}
function resolveCond(v, conds) {
  const t = textKey(v); if (!t) return null;
  for (const c of conds) { if (c[0] === t) return c[0]; }
  const alias = { 'consumidor final': '5', 'monotributo': '6', 'monotributista': '6', 'responsable monotributo': '6', 'responsable inscripto': '1', 'iva responsable inscripto': '1', 'exento': '4', 'iva exento': '4', 'iva sujeto exento': '4' };
  if (alias[t]) return alias[t];
  for (const c of conds) { if (textKey(c[1]) === t) return c[0]; }
  return null;
}
const ALIC_IDS = { '0': 3, '10.5': 4, '21': 5, '27': 6, '5': 8, '2.5': 9 };
function normalizeRow(raw, conds, ctx) {
  ctx = ctx || { ri: false, aIds: [] };
  const errors = [], warnings = [];
  const c = canonicalColumns(raw).cells;
  const today = todayCompact();
  const n = { tipo: 0, kind: 'F', alicuota: 5, docTipo: 99, docNro: '0', nombre: String(c.nombre || '').slice(0, 80), condIva: '', concepto: 2, descripcion: String(c.descripcion || '').slice(0, 120), importe: 0, servDesde: '', servHasta: '', vtoPago: '', asoc: null };

  // voucher type: a kind (factura, nota de credito, nota de debito) or an explicit ARCA code
  const tcb = textKey(c.tipo_comprobante);
  let explicitType = 0;
  if (!tcb || tcb === 'factura' || tcb === 'f') n.kind = 'F';
  else if (tcb === 'nota de credito' || tcb === 'nc') n.kind = 'NC';
  else if (tcb === 'nota de debito' || tcb === 'nd') n.kind = 'ND';
  else {
    const m = /^(?:(factura|nota de credito|nota de debito)\s+([abc])|(\d+))$/.exec(tcb);
    if (m && m[3] && TYPE_LETTER[Number(m[3])]) explicitType = Number(m[3]);
    else if (m && m[1]) explicitType = TYPE_OF[m[2].toUpperCase()][{ 'factura': 'F', 'nota de credito': 'NC', 'nota de debito': 'ND' }[m[1]]];
    if (explicitType) n.kind = TYPE_KIND[explicitType];
    else errors.push('tipo_comprobante "' + c.tipo_comprobante + '" no es válido. Usá factura, nota de credito o nota de debito (o el código de ARCA: ' + (ctx.ri ? '1, 3, 6 u 8' : '11, 12 o 13') + ').');
  }

  // document
  const td = textKey(c.tipo_documento);
  let dt = null;
  if (td === '80' || td === 'cuit') dt = 80; else if (td === '86' || td === 'cuil') dt = 86; else if (td === '96' || td === 'dni') dt = 96;
  else if (td === '99' || td === 'consumidor final' || td === 'cf') dt = 99;
  if (!td) errors.push('Falta tipo_documento (80 CUIT, 86 CUIL, 96 DNI o 99 consumidor final).');
  else if (dt === null) errors.push('tipo_documento "' + c.tipo_documento + '" no es válido. Usá 80, 86, 96 o 99.');
  const nd = String(c.nro_documento || '').replace(/[\s.\-]/g, '');
  if (dt === 99) {
    n.docTipo = 99; n.docNro = '0';
    if (nd && nd !== '0') warnings.push('Con tipo_documento 99 se ignora nro_documento.');
  } else if (dt !== null) {
    n.docTipo = dt;
    if (!/^\d+$/.test(nd) || /^0+$/.test(nd)) errors.push('Falta nro_documento, o tiene caracteres que no son números.');
    else if (dt === 80 || dt === 86) {
      if (nd.length !== 11) errors.push('El CUIT o CUIL debe tener 11 dígitos (tiene ' + nd.length + ').');
      else if (!cuitCheck(nd)) errors.push('El CUIT o CUIL ' + nd + ' tiene un dígito verificador incorrecto.');
      else n.docNro = nd;
    } else if (dt === 96) {
      if (nd.length < 7 || nd.length > 8) errors.push('El DNI debe tener 7 u 8 dígitos (tiene ' + nd.length + ').');
      else n.docNro = nd;
    }
  }

  // VAT condition of the receiver (mandatory since RG 5616)
  if (!c.condicion_iva) {
    if (dt === 99) { n.condIva = '5'; warnings.push('condicion_iva vacía: se usó 5 (Consumidor Final).'); }
    else errors.push('Falta condicion_iva del cliente (obligatoria en toda factura, RG 5616). Ejemplo: 5 consumidor final, 1 responsable inscripto, 6 monotributo.');
  } else {
    const ci = resolveCond(c.condicion_iva, conds);
    if (!ci) errors.push('condicion_iva "' + c.condicion_iva + '" no figura entre las permitidas. Valores: ' + conds.map((x) => x[0]).join(', ') + '.');
    else n.condIva = ci;
  }

  // voucher letter: C for Monotributo/Exento issuers; A or B for Responsable Inscripto depending on the receiver
  const letter = ctx.ri ? (n.condIva && ctx.aIds.indexOf(n.condIva) >= 0 ? 'A' : 'B') : 'C';
  n.tipo = TYPE_OF[letter][n.kind];
  if (explicitType && explicitType !== n.tipo) {
    if (!ctx.ri && TYPE_LETTER[explicitType] !== 'C') errors.push('El emisor es monotributista o exento: solo emite comprobantes C (11, 12, 13).');
    else if (ctx.ri && TYPE_LETTER[explicitType] === 'C') errors.push('El emisor es Responsable Inscripto: emite comprobantes A o B, no C.');
    else if (n.condIva) errors.push('Con esa condición frente al IVA del cliente corresponde ' + TYPE_NAME[n.tipo] + ', no ' + TYPE_NAME[explicitType] + '.');
  }
  if (letter === 'A' && n.docTipo !== 80 && dt !== null) errors.push('El comprobante A requiere el CUIT del cliente (tipo_documento 80).');

  // VAT rate (only for Responsable Inscripto issuers)
  if (c.alicuota_iva) {
    const k = String(c.alicuota_iva).replace('%', '').replace(',', '.').trim().replace(/\.0+$/, '');
    if (!ctx.ri) warnings.push('El emisor no discrimina IVA: alicuota_iva se ignora.');
    else if (ALIC_IDS[k] === undefined) errors.push('alicuota_iva "' + c.alicuota_iva + '" no es válida. Usá 21, 10,5, 27, 5, 2,5 o 0.');
    else n.alicuota = ALIC_IDS[k];
  } else if (ctx.ri) warnings.push('Sin alicuota_iva: se usó 21 %.');

  // concept
  const co = textKey(c.concepto);
  if (!co) errors.push('Falta concepto (1 productos, 2 servicios, 3 productos y servicios).');
  else if (co === '1' || co === 'productos') n.concepto = 1;
  else if (co === '2' || co === 'servicios') n.concepto = 2;
  else if (co === '3' || co === 'productos y servicios') n.concepto = 3;
  else errors.push('concepto "' + c.concepto + '" no es válido. Usá 1, 2 o 3.');

  // amount
  const imp = parseAmount(c.importe);
  if (!c.importe) errors.push('Falta importe.');
  else if (!(imp > 0)) errors.push('importe "' + c.importe + '" no es un número mayor a cero.');
  else if (Math.abs(imp * 100 - Math.round(imp * 100)) > 1e-6) errors.push('El importe admite como máximo 2 decimales.');
  else if (imp >= 1e11) errors.push('El importe es demasiado grande.');
  else n.importe = Math.round(imp * 100) / 100;

  // service dates (only for services or products and services)
  if (n.concepto === 2 || n.concepto === 3) {
    const ds = [['servicio_desde', 'servDesde'], ['servicio_hasta', 'servHasta'], ['vencimiento_pago', 'vtoPago']];
    const blanks = [];
    ds.forEach((d) => {
      if (!c[d[0]]) { n[d[1]] = today; blanks.push(d[0]); }
      else { const pd = parseDateCompact(c[d[0]]); if (!pd) errors.push(d[0] + ' "' + c[d[0]] + '" no es una fecha válida (usá AAAA-MM-DD o DD/MM/AAAA).'); else n[d[1]] = pd; }
    });
    if (blanks.length) warnings.push('Sin ' + blanks.join(', ') + ': se usó la fecha de hoy.');
    if (n.servDesde && n.servHasta && n.servHasta < n.servDesde) errors.push('servicio_hasta es anterior a servicio_desde.');
    if (n.vtoPago && n.servHasta && n.vtoPago < today) errors.push('vencimiento_pago no puede ser anterior a la fecha de emisión (hoy).');
  } else if (c.servicio_desde || c.servicio_hasta || c.vencimiento_pago) {
    warnings.push('Con concepto 1 (productos) las fechas de servicio se ignoran.');
  }

  // associated voucher (credit/debit notes)
  const aT = c.cbte_asociado_tipo, aP = c.cbte_asociado_pto_vta, aN = c.cbte_asociado_nro;
  if (n.kind !== 'F') {
    const fType = TYPE_OF[letter].F;
    const at = Number(aT || fType), ap = Number(aP || CONFIG.ptoVta), an = Number(aN);
    if (!aN || !(an > 0) || Math.floor(an) !== an) errors.push('Una nota de ' + (n.kind === 'NC' ? 'crédito' : 'débito') + ' necesita cbte_asociado_nro (número de la factura que corrige).');
    else if (TYPE_LETTER[at] !== letter) errors.push('cbte_asociado_tipo tiene que ser un comprobante ' + letter + ' (por ejemplo ' + fType + ', ' + TYPE_NAME[fType] + ').');
    else if (!(ap > 0) || Math.floor(ap) !== ap) errors.push('cbte_asociado_pto_vta no es válido.');
    else {
      n.asoc = { tipo: at, ptoVta: ap, nro: an };
      if (!aT) warnings.push('cbte_asociado_tipo vacío: se usó ' + fType + ' (' + TYPE_NAME[fType] + ').');
      if (!aP) warnings.push('cbte_asociado_pto_vta vacío: se usó el punto de venta ' + CONFIG.ptoVta + '.');
    }
  } else if (aN) {
    warnings.push('Las columnas de comprobante asociado se ignoran en una factura.');
  }
  return { ok: errors.length === 0, errors: errors, warnings: warnings, norm: n };
}
async function validateBatch(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('El archivo no tiene filas para procesar.');
  if (rows.length > BATCH_MAX) throw new Error('El archivo tiene ' + rows.length + ' filas. El máximo por lote es ' + BATCH_MAX + '.');
  const conds = await condList();
  const ctx = { ri: isRI(), aIds: isRI() ? await aConditions() : [] };
  const unknown = {};
  const seen = {};
  const out = rows.map((r, i) => {
    const data = r.data || {};
    canonicalColumns(data).unknown.forEach((u) => { unknown[u] = true; });
    const v = normalizeRow(data, conds, ctx);
    if (v.ok) {
      const key = [v.norm.tipo, v.norm.docTipo, v.norm.docNro, v.norm.importe, v.norm.concepto, v.norm.descripcion].join('|');
      if (seen[key] !== undefined) v.warnings.push('Parece repetida: es idéntica a la fila ' + seen[key] + '. Si se emiten las dos, se factura dos veces.');
      else seen[key] = r.line || i + 2;
    }
    return { line: r.line || i + 2, ok: v.ok, errors: v.errors, warnings: v.warnings, norm: v.ok ? v.norm : null };
  });
  const present = {};
  rows.forEach((r) => { Object.keys(canonicalColumns(r.data || {}).cells).forEach((k) => { present[k] = true; }); });
  const missing = ['tipo_documento', 'nro_documento', 'condicion_iva', 'concepto', 'importe'].filter((k) => !present[k]);
  const valid = out.filter((x) => x.ok);
  const cond = await condList();
  return {
    ok: true,
    rows: out,
    unknownColumns: Object.keys(unknown),
    missingColumns: missing,
    conds: cond.map((x) => ({ id: x[0], desc: x[1] })),
    ri: ctx.ri,
    summary: { total: out.length, validas: valid.length, conErrores: out.length - valid.length, conAvisos: valid.filter((x) => x.warnings.length).length, importeTotal: Math.round(valid.reduce((a, x) => a + x.norm.importe, 0) * 100) / 100 }
  };
}
async function issueBatchRow(data) {
  const conds = await condList();
  const v = normalizeRow(data || {}, conds, { ri: isRI(), aIds: isRI() ? await aConditions() : [] });
  if (!v.ok) return { ok: false, error: 'La fila tiene errores: ' + v.errors.join(' '), code: 'VALIDATION' };
  const res = await issueInvoice(v.norm);
  res.norm = v.norm;
  return res;
}

/* ---------- WSCDC ---------- */
async function constatar(b) {
  requireIssuer();
  const t = await getTicket('wscdc');
  const cuitEmisor = String(b.cuitEmisor || '').replace(/\D/g, '');
  let cmp = '<w:CbteModo>CAE</w:CbteModo><w:CuitEmisor>' + cuitEmisor + '</w:CuitEmisor><w:PtoVta>' + Number(b.ptoVta) + '</w:PtoVta>' +
    '<w:CbteTipo>' + Number(b.tipo) + '</w:CbteTipo><w:CbteNro>' + Number(b.numero) + '</w:CbteNro>';
  if (b.fecha) cmp += '<w:CbteFch>' + String(b.fecha).replace(/\D/g, '') + '</w:CbteFch>';
  cmp += '<w:ImpTotal>' + Number(b.importe).toFixed(2) + '</w:ImpTotal><w:CodAutorizacion>' + String(b.cae || '').replace(/\D/g, '') + '</w:CodAutorizacion>';
  if (b.docTipo !== undefined && b.docTipo !== null && b.docTipo !== '') {
    cmp += '<w:DocTipoReceptor>' + Number(b.docTipo) + '</w:DocTipoReceptor><w:DocNroReceptor>' + String(b.docNro || 0) + '</w:DocNroReceptor>';
  }
  const body = '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:w="' + NS_CDC + '"><soap:Body>' +
    '<w:ComprobanteConstatar><w:Auth><w:Token>' + t.token + '</w:Token><w:Sign>' + t.sign + '</w:Sign><w:Cuit>' + CONFIG.cuit + '</w:Cuit></w:Auth>' +
    '<w:CmpReq>' + cmp + '</w:CmpReq></w:ComprobanteConstatar></soap:Body></soap:Envelope>';
  const res = await postXml(URLS.wscdc, NS_CDC + 'ComprobanteConstatar', body);
  const fault = tag(res.text, 'faultstring');
  if (fault) throw new Error(fault);
  return {
    ok: true,
    resultado: tag(res.text, 'Resultado') || '',
    observaciones: readObs(res.text),
    errores: readErrors(res.text),
    request: pretty(redact(body)),
    response: pretty(res.text)
  };
}

/* ---------- Padron ---------- */
async function padron(cuit) {
  requireIssuer();
  const t = await getTicket('ws_sr_constancia_inscripcion');
  const body = '<?xml version="1.0" encoding="utf-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:a5="' + NS_PADRON + '">' +
    '<soapenv:Header/><soapenv:Body><a5:getPersona_v2><token>' + t.token + '</token><sign>' + t.sign + '</sign><cuitRepresentada>' + CONFIG.cuit +
    '</cuitRepresentada><idPersona>' + cuit + '</idPersona></a5:getPersona_v2></soapenv:Body></soapenv:Envelope>';
  const res = await postXml(URLS.padron, '', body);
  const fault = tag(res.text, 'faultstring');
  if (fault) {
    const e = new Error(/No existe persona/.test(fault)
      ? (CONFIG.env === 'homologacion' ? 'El CUIT no figura en el padrón del ambiente de pruebas de ARCA. Este padrón solo tiene contribuyentes ficticios.' : 'El CUIT no figura en el padrón de ARCA.')
      : fault);
    e.detail = pretty(redact(body)) + '\n\n' + pretty(res.text);
    throw e;
  }
  const dg = tag(res.text, 'datosGenerales') || '';
  const dom = tag(dg, 'domicilioFiscal') || '';
  const imps = tagAll(res.text, 'impuesto').map((i) => Number(tag(i, 'idImpuesto')));
  const mono = tag(res.text, 'datosMonotributo');
  let iva = '';
  if (mono || imps.indexOf(20) >= 0) iva = '6';
  else if (imps.indexOf(32) >= 0) iva = '4';
  else if (imps.indexOf(30) >= 0) iva = '1';
  const nombre = tag(dg, 'razonSocial') || [tag(dg, 'apellido'), tag(dg, 'nombre')].filter(Boolean).join(' ');
  const actividad = tag(res.text, 'descripcionActividad');
  const domTxt = [tag(dom, 'direccion'), tag(dom, 'localidad'), tag(dom, 'descripcionProvincia')].filter(Boolean).join(', ');
  const errConst = tagAll(res.text, 'errorConstancia').map((e) => tag(e, 'error')).filter(Boolean);
  return {
    ok: true,
    data: {
      cuit: cuit,
      nombre: nombre || 'Sin razón social informada',
      tipoPersona: tag(dg, 'tipoPersona') || '',
      estado: tag(dg, 'estadoClave') || '',
      domicilio: domTxt || 'No informado',
      actividad: actividad || 'No informada',
      iva: iva,
      avisos: errConst
    },
    request: pretty(redact(body)),
    response: pretty(res.text)
  };
}

/* ---------- WSFEv1: service status, parameters, issued vouchers ---------- */
async function feDummy() {
  const body = '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ar="' + NS_FE + '">' +
    '<soap:Body><ar:FEDummy/></soap:Body></soap:Envelope>';
  const t0 = Date.now();
  const res = await postXml(URLS.wsfe, NS_FE + 'FEDummy', body);
  return {
    ok: true,
    ms: Date.now() - t0,
    app: tag(res.text, 'AppServer') || '',
    db: tag(res.text, 'DbServer') || '',
    auth: tag(res.text, 'AuthServer') || '',
    request: pretty(body),
    response: pretty(res.text)
  };
}

const PARAMS = {
  'tipos-comprobante': { method: 'FEParamGetTiposCbte', item: 'CbteTipo' },
  'tipos-documento': { method: 'FEParamGetTiposDoc', item: 'DocTipo' },
  'alicuotas-iva': { method: 'FEParamGetTiposIva', item: 'IvaTipo' },
  'monedas': { method: 'FEParamGetTiposMonedas', item: 'Moneda' },
  'conceptos': { method: 'FEParamGetTiposConcepto', item: 'ConceptoTipo' },
  'tributos': { method: 'FEParamGetTiposTributos', item: 'TributoTipo' },
  'condicion-iva-receptor-A': { method: 'FEParamGetCondicionIvaReceptor', item: 'CondicionIvaReceptor', inner: '<ar:ClaseCmp>A</ar:ClaseCmp>' },
  'condicion-iva-receptor-B': { method: 'FEParamGetCondicionIvaReceptor', item: 'CondicionIvaReceptor', inner: '<ar:ClaseCmp>B</ar:ClaseCmp>' },
  'condicion-iva-receptor-C': { method: 'FEParamGetCondicionIvaReceptor', item: 'CondicionIvaReceptor', inner: '<ar:ClaseCmp>C</ar:ClaseCmp>' }
};
const paramCache = {};
async function feParam(name) {
  /* Receiver VAT conditions valid for the vouchers this issuer can emit (C, or A and B for Responsable Inscripto). */
  if (name === 'condicion-iva-receptor') {
    if (!isRI()) return feParam('condicion-iva-receptor-C');
    const a = await feParam('condicion-iva-receptor-A'), bb = await feParam('condicion-iva-receptor-B');
    const map = {};
    a.rows.forEach((x) => { map[x.id] = Object.assign({}, x, { clase: 'A' }); });
    bb.rows.forEach((x) => { if (map[x.id]) map[x.id].clase = 'AB'; else map[x.id] = Object.assign({}, x, { clase: 'B' }); });
    return { ok: true, rows: Object.keys(map).map((k) => map[k]), request: a.request, response: a.response + '\n\n' + bb.response };
  }
  const def = PARAMS[name];
  if (!def) throw new Error('Parámetro desconocido');
  const ck = CONFIG.env + ':' + name;
  if (paramCache[ck]) return paramCache[ck];
  const r = await feCall(def.method, def.inner || '');
  const errs = readErrors(r.response);
  if (errs.length) throw new Error(errs.map((e) => e.msg).join(' | '));
  const rows = tagAll(r.response, def.item).map((x) => ({ id: tag(x, 'Id'), desc: tag(x, 'Desc'), desde: tag(x, 'FchDesde'), hasta: tag(x, 'FchHasta') }));
  const out = { ok: true, rows: rows, request: pretty(redact(r.request)), response: pretty(r.response) };
  paramCache[ck] = out;
  return out;
}
async function feCotizacion(mon) {
  const r = await feCall('FEParamGetCotizacion', '<ar:MonId>' + String(mon).replace(/[^A-Z]/g, '').slice(0, 3) + '</ar:MonId>');
  const errs = readErrors(r.response);
  if (errs.length) throw new Error(errs.map((e) => e.msg).join(' | '));
  return {
    ok: true,
    moneda: tag(r.response, 'MonId'),
    cotizacion: Number(tag(r.response, 'MonCotiz')),
    fecha: tag(r.response, 'FchCotiz'),
    request: pretty(redact(r.request)),
    response: pretty(r.response)
  };
}

const voucherCache = {};
async function feConsultar(tipo, nro) {
  const key = CONFIG.env + ':' + CONFIG.cuit + ':' + tipo + '-' + CONFIG.ptoVta + '-' + nro;
  if (voucherCache[key]) return voucherCache[key];
  const r = await feCall('FECompConsultar', '<ar:FeCompConsReq><ar:CbteTipo>' + tipo + '</ar:CbteTipo><ar:CbteNro>' + nro + '</ar:CbteNro><ar:PtoVta>' + CONFIG.ptoVta + '</ar:PtoVta></ar:FeCompConsReq>');
  const rg = tag(r.response, 'ResultGet');
  if (!rg) {
    const errs = readErrors(r.response);
    return { ok: false, error: errs.map((e) => e.msg).join(' | ') || 'Sin datos', request: pretty(redact(r.request)), response: pretty(r.response) };
  }
  const f = tag(rg, 'CbteFch') || '';
  const asoc = tag(rg, 'CbteAsoc');
  const out = {
    ok: true,
    cbteTipo: tipo,
    ptoVta: CONFIG.ptoVta,
    numero: Number(tag(rg, 'CbteDesde')),
    fecha: f.slice(0, 4) + '-' + f.slice(4, 6) + '-' + f.slice(6, 8),
    importe: Number(tag(rg, 'ImpTotal')),
    docTipo: Number(tag(rg, 'DocTipo')),
    docNro: tag(rg, 'DocNro') || '0',
    concepto: Number(tag(rg, 'Concepto')),
    cae: tag(rg, 'CodAutorizacion') || '',
    caeVto: tag(rg, 'FchVto') || '',
    resultado: tag(rg, 'Resultado') || '',
    procesado: tag(rg, 'FchProceso') || '',
    condIva: tag(rg, 'CondicionIVAReceptorId') || '',
    letra: TYPE_LETTER[tipo] || '',
    neto: Number(tag(rg, 'ImpNeto') || 0),
    ivaTotal: Number(tag(rg, 'ImpIVA') || 0),
    alicuotas: tagAll(tag(rg, 'Iva') || '', 'AlicIva').map((x) => ({ id: Number(tag(x, 'Id')), base: Number(tag(x, 'BaseImp')), importe: Number(tag(x, 'Importe')) })),
    asoc: asoc ? { tipo: Number(tag(asoc, 'Tipo')), ptoVta: Number(tag(asoc, 'PtoVta')), nro: Number(tag(asoc, 'Nro')) } : null,
    request: pretty(redact(r.request)),
    response: pretty(r.response)
  };
  voucherCache[key] = out;
  return out;
}
async function feEmitidos(limit) {
  const tipos = issuerTypes();
  const lasts = await Promise.all(tipos.map((t) => lastAuthorized(t).catch(() => 0)));
  const jobs = [];
  tipos.forEach((t, i) => { for (let n = lasts[i]; n >= 1 && n > lasts[i] - limit; n--) jobs.push([t, n]); });
  const rows = [];
  for (let i = 0; i < jobs.length; i += 4) {
    const part = await Promise.all(jobs.slice(i, i + 4).map((j) => feConsultar(j[0], j[1]).catch(() => null)));
    part.forEach((p) => { if (p && p.ok) rows.push(p); });
  }
  rows.sort((a, b) => (b.fecha + String(b.numero).padStart(8, '0')).localeCompare(a.fecha + String(a.numero).padStart(8, '0')));
  return { ok: true, rows: rows.map((r) => { const c = Object.assign({}, r); return c; }), ultimos: tipos.reduce((o, t, i) => { o[t] = lasts[i]; return o; }, {}) };
}


/* ---------- Vouchers by date range (WSFEv1) and Mis Comprobantes jobs ---------- */
async function lastAuthorizedAt(pto, tipo) {
  const r = await feCall('FECompUltimoAutorizado', '<ar:PtoVta>' + pto + '</ar:PtoVta><ar:CbteTipo>' + tipo + '</ar:CbteTipo>');
  const errs = readErrors(r.response);
  if (errs.length) throw new Error(errs.map((e) => e.msg).join(' | '));
  return Number(tag(r.response, 'CbteNro') || 0);
}
async function consultAt(pto, tipo, nro) {
  const r = await feCall('FECompConsultar', '<ar:FeCompConsReq><ar:CbteTipo>' + tipo + '</ar:CbteTipo><ar:CbteNro>' + nro + '</ar:CbteNro><ar:PtoVta>' + pto + '</ar:PtoVta></ar:FeCompConsReq>');
  const rg = tag(r.response, 'ResultGet');
  if (!rg) return null;
  const f = tag(rg, 'CbteFch') || '';
  return {
    origen: 'webservice', kind: 'emitidos',
    fecha: f.slice(0, 4) + '-' + f.slice(4, 6) + '-' + f.slice(6, 8),
    tipoCod: tipo, tipo: TYPE_NAME[tipo] || String(tipo), ptoVta: pto,
    numero: Number(tag(rg, 'CbteDesde')) || nro, numeroHasta: Number(tag(rg, 'CbteHasta')) || nro,
    cae: tag(rg, 'CodAutorizacion') || '', docTipo: tag(rg, 'DocTipo') || '', docNro: tag(rg, 'DocNro') || '',
    contraparte: '', moneda: tag(rg, 'MonId') || 'PES', tipoCambio: Number(tag(rg, 'MonCotiz') || 1),
    netoGravado: Number(tag(rg, 'ImpNeto') || 0), noGravado: Number(tag(rg, 'ImpTotConc') || 0), exento: Number(tag(rg, 'ImpOpEx') || 0),
    otrosTributos: Number(tag(rg, 'ImpTrib') || 0), iva: Number(tag(rg, 'ImpIVA') || 0), total: Number(tag(rg, 'ImpTotal') || 0),
    resultado: tag(rg, 'Resultado') || '',
    nc: TYPE_KIND[tipo] === 'NC'
  };
}
async function salesPoints() {
  const set = new Set([Number(CONFIG.ptoVta)]);
  try {
    const r = await feCall('FEParamGetPtosVenta', '');
    tagAll(r.response, 'PtoVenta').forEach((x) => {
      if (tag(x, 'Bloqueado') !== 'S' && (!tag(x, 'FchBaja') || tag(x, 'FchBaja') === 'NULL')) set.add(Number(tag(x, 'Nro')));
    });
  } catch (e) { /* keep the configured one */ }
  return Array.from(set).filter((n) => n > 0);
}
/* Issued vouchers between two dates: binary search on the voucher number, then walks forward. */
async function feEmitidosRange(desde, hasta, onProgress) {
  requireIssuer();
  const cap = 3000;
  const ptos = await salesPoints();
  const rows = [];
  const fechaOf = async (pto, tipo, n, cache) => { if (!(n in cache)) { const v = await consultAt(pto, tipo, n).catch(() => null); cache[n] = v; } return cache[n] ? cache[n].fecha : null; };
  for (const pto of ptos) {
    for (const tipo of issuerTypes()) {
      const last = await lastAuthorizedAt(pto, tipo).catch(() => 0);
      if (!last) continue;
      onProgress && onProgress('Web service: punto de venta ' + pto + ', ' + TYPE_NAME[tipo] + '…');
      const cache = {};
      const lastF = await fechaOf(pto, tipo, last, cache);
      if (!lastF || lastF < desde) continue;
      let lo = 1, hi = last;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        const f = await fechaOf(pto, tipo, mid, cache);
        if (!f || f < desde) lo = mid + 1; else hi = mid;
      }
      let n = lo, count = 0;
      while (n <= last && count < cap) {
        const batch = [];
        for (let k = 0; k < 5 && n + k <= last; k++) batch.push(n + k);
        const got = await Promise.all(batch.map((x) => (x in cache ? Promise.resolve(cache[x]) : consultAt(pto, tipo, x).catch(() => null))));
        let stop = false;
        got.forEach((v) => { if (!v) return; if (v.fecha > hasta) { stop = true; return; } if (v.fecha >= desde) { rows.push(v); count++; } });
        if (stop) break;
        n += batch.length;
      }
    }
  }
  return rows;
}

function voucherKey(v) { return v.kind + ':' + (v.tipoCod || v.tipo) + ':' + v.ptoVta + ':' + v.numero + ':' + (v.kind === 'recibidos' ? v.docNro : ''); }
function sortVouchers(list) { return list.sort((a, b) => (b.fecha + String(b.ptoVta).padStart(5, '0') + String(b.numero).padStart(8, '0')).localeCompare(a.fecha + String(a.ptoVta).padStart(5, '0') + String(a.numero).padStart(8, '0'))); }
/* Merges new rows into the session results, de-duplicating by type, sales point and number. */
function mergeVouchers(prev, add) {
  const map = new Map();
  (prev || []).forEach((v) => map.set(voucherKey(v), v));
  (add || []).forEach((v) => {
    const k = voucherKey(v), old = map.get(k);
    if (!old) map.set(k, v);
    else map.set(k, Object.assign({}, old, v, { contraparte: v.contraparte || old.contraparte, origen: old.origen === v.origen ? v.origen : 'ambos' }));
  });
  return sortVouchers(Array.from(map.values()));
}

const voucherResults = {}; /* username -> { desde, hasta, recibidos, emitidos, updated } */
const voucherJobs = {};    /* id -> job */
function resultsFor(username, desde, hasta) {
  const cur = voucherResults[username];
  if (!cur || cur.desde !== desde || cur.hasta !== hasta) voucherResults[username] = { desde, hasta, recibidos: [], emitidos: [], updated: null };
  return voucherResults[username];
}
function validRange(b) {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(b.desde || '') || !re.test(b.hasta || '')) throw httpError('Elegí las fechas desde y hasta.', 400, 'INVALID');
  if (b.desde > b.hasta) throw httpError('La fecha desde no puede ser posterior a la fecha hasta.', 400, 'INVALID');
  const days = (new Date(b.hasta) - new Date(b.desde)) / 86400000;
  if (days > 366 * 2) throw httpError('El período no puede superar los 2 años.', 400, 'INVALID');
}
function newJob(s, kind) {
  Object.keys(voucherJobs).forEach((k) => { if (Date.now() - voucherJobs[k].created > 3600000) delete voucherJobs[k]; });
  const running = Object.values(voucherJobs).find((j) => j.owner === s.username && j.state === 'running');
  if (running) throw httpError('Ya hay una descarga en curso. Esperá a que termine.', 409, 'BUSY');
  const id = require('crypto').randomBytes(12).toString('hex');
  const job = voucherJobs[id] = { id, owner: s.username, kind, state: 'running', steps: [], captcha: false, created: Date.now(), error: null, counts: null };
  job.progress = (msg, extra) => { job.steps.push({ t: new Date().toISOString(), msg }); job.steps = job.steps.slice(-30); if (extra && extra.captcha) job.captcha = true; };
  return job;
}
function jobView(j) {
  return { ok: true, id: j.id, state: j.state, steps: j.steps, captcha: j.captcha, error: j.error, code: j.code || '', counts: j.counts };
}
function voucherPayload(username) {
  const r = voucherResults[username];
  if (!r) return { ok: true, desde: null, hasta: null, recibidos: [], emitidos: [], updated: null };
  return { ok: true, desde: r.desde, hasta: r.hasta, recibidos: r.recibidos, emitidos: r.emitidos, updated: r.updated };
}

/* Export in the same column layout Mis Comprobantes uses. */
function arcaDefaultHeader(kind) {
  const who = kind === 'emitidos' ? 'Receptor' : 'Emisor';
  return ['Fecha de Emisión', 'Tipo de Comprobante', 'Punto de Venta', 'Número Desde', 'Número Hasta', 'Cód. Autorización',
    'Tipo Doc. ' + who, 'Nro. Doc. ' + who, 'Denominación ' + who, 'Tipo Cambio', 'Moneda',
    'Imp. Neto Gravado', 'Imp. Neto No Gravado', 'Imp. Op. Exentas', 'Otros Tributos', 'IVA', 'Imp. Total'];
}
function normKey(x) { return String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
function arNum(n) { return Number(n || 0).toFixed(2).replace('.', ','); }
/* Builds an ARCA-style row for vouchers that did not come from Mis Comprobantes (web service). */
function synthRow(header, v) {
  return header.map((col) => {
    const k = normKey(col);
    if (/^fecha/.test(k)) return v.fecha || '';
    if (/^tipo( de)? comprobante$/.test(k)) return String(v.tipoCod || '');
    if (/punto de venta/.test(k)) return String(v.ptoVta || '');
    if (/numero desde/.test(k)) return String(v.numero || '');
    if (/numero hasta/.test(k)) return String(v.numeroHasta || v.numero || '');
    if (/autorizacion/.test(k)) return v.cae || '';
    if (/^tipo doc/.test(k)) return String(v.docTipo || '');
    if (/^nro doc/.test(k)) return String(v.docNro || '');
    if (/^denominacion/.test(k)) return v.contraparte || '';
    if (/tipo cambio/.test(k)) return arNum(v.tipoCambio || 1);
    if (k === 'moneda') return v.moneda || '';
    if (/^(imp )?neto gravado total$|^imp neto gravado$|^total neto gravado$/.test(k)) return arNum(v.netoGravado);
    if (/neto no gravado/.test(k)) return arNum(v.noGravado);
    if (/exentas/.test(k)) return arNum(v.exento);
    if (/otros tributos/.test(k)) return arNum(v.otrosTributos);
    if (/^(total iva|iva|imp iva)$/.test(k)) return arNum(v.iva);
    if (/^imp total$/.test(k)) return arNum(v.total);
    return '';
  });
}
function arcaTable(list, kind) {
  const counts = {};
  list.forEach((v) => { if (v.raw && v.raw.header) { const key = v.raw.header.join('\u0001'); counts[key] = (counts[key] || 0) + 1; } });
  const best = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  const header = best ? best.split('\u0001') : arcaDefaultHeader(kind);
  const rows = list.map((v) => (v.raw && v.raw.header && v.raw.header.join('\u0001') === best ? v.raw.values.slice(0, header.length) : synthRow(header, v)));
  return { header, rows };
}
function csvOf(t) {
  const cell = (v) => { const x = String(v === null || v === undefined ? '' : v); return /[";\n\r]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
  return '﻿' + [t.header.map(cell).join(';')].concat(t.rows.map((r) => r.map(cell).join(';'))).join('\r\n');
}
function xlsxOf(t, sheetName) {
  const typeOf = (col) => {
    const k = normKey(col);
    if (/^(imp |iva|total|otros tributos|tipo cambio)/.test(k)) return 'money';
    if (/punto de venta|numero desde|numero hasta/.test(k)) return 'int';
    return 'text';
  };
  const columns = t.header.map((c, i) => ({ key: 'c' + i, label: c, type: typeOf(c), width: Math.min(40, Math.max(10, String(c).length + 2)) }));
  const toNum = (x) => { const v = String(x || '').trim(); if (!v) return ''; const n = Number(v.replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : v; };
  const rows = t.rows.map((r) => { const o = {}; columns.forEach((c, i) => { o[c.key] = c.type === 'text' ? r[i] : toNum(r[i]); }); return o; });
  return buildXlsx([{ name: sheetName, columns, rows }]);
}

/* ---------- Status ---------- */
function ticketState(service) {
  const c = readCache(service, store.env());
  if (!c) return { state: 'none' };
  return { state: c.exp - Date.now() > 0 ? 'valid' : 'expired', expires: c.exp ? new Date(c.exp).toISOString() : null };
}

/* ---------- Connection test for a certificate ---------- */
const SERVICES = [
  ['wsfe', 'Facturación electrónica (wsfe)'],
  ['ws_sr_constancia_inscripcion', 'Padrón: constancia de inscripción (ws_sr_constancia_inscripcion)'],
  ['wscdc', 'Constatación de comprobantes (wscdc)']
];
async function testConnection(env) {
  const out = [];
  for (const s of SERVICES) {
    try {
      const t = await getTicket(s[0], env);
      out.push({ service: s[0], label: s[1], state: 'ok', message: 'Autorizado. Ticket vigente hasta ' + new Date(t.exp).toLocaleString('es-AR'), expires: new Date(t.exp).toISOString() });
    } catch (e) {
      out.push({ service: s[0], label: s[1], state: e.code === 'TA_NOT_CACHED' ? 'warn' : 'bad', message: e.message, code: e.code || '' });
      if (e.code === 'NO_CERT') break;
    }
  }
  if (env === store.env() && out[0] && out[0].state === 'ok') {
    try {
      const ft = issuerTypes()[0];
      const n = await lastAuthorized(ft);
      out.push({ service: 'ptoVta', label: 'Punto de venta ' + CONFIG.ptoVta, state: 'ok', message: 'ARCA responde para este punto de venta. Última ' + TYPE_NAME[ft] + ' autorizada: ' + n + '.' });
    } catch (e) {
      out.push({ service: 'ptoVta', label: 'Punto de venta ' + CONFIG.ptoVta, state: 'bad', message: e.message });
    }
  }
  return { ok: true, env: env, results: out };
}

/* ---------- HTTP server ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8' };
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()'
};
const COOKIE = 'ca_sid';

function sendJson(res, status, obj, extra) {
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SECURITY_HEADERS, extra || {}));
  res.end(JSON.stringify(obj));
}
function sendError(res, e) {
  sendJson(res, e.status && e.status >= 400 && e.status < 500 ? e.status : 200, { ok: false, error: e.message, code: e.code || '', detail: e.detail || '' });
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > (limit || 100000)) { const e = new Error('La solicitud es demasiado grande.'); e.status = 413; reject(e); req.destroy(); }
    });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { const x = new Error('Datos inválidos.'); x.status = 400; reject(x); } });
  });
}
function cookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
function sessionCookie(token) {
  return token
    ? COOKIE + '=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + 12 * 3600
    : COOKIE + '=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0';
}
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;
  return o === 'http://localhost:' + PORT || o === 'http://127.0.0.1:' + PORT;
}
function httpError(message, status, code) { const e = new Error(message); e.status = status; e.code = code; return e; }

/* Returns the session or throws. Every state change needs the CSRF token of the session. */
function guard(req, opts) {
  opts = opts || {};
  const s = auth.getSession(cookies(req)[COOKIE], req.headers['x-background'] !== '1');
  if (!s) throw httpError('Tu sesión venció o no ingresaste. Volvé a ingresar.', 401, 'AUTH');
  if (req.method !== 'GET' && (!sameOrigin(req) || req.headers['x-csrf-token'] !== s.csrf)) throw httpError('Solicitud rechazada por seguridad. Recargá la página.', 403, 'CSRF');
  if (opts.admin && s.user.role !== 'admin') throw httpError('Esta acción la puede hacer solo un administrador.', 403, 'FORBIDDEN');
  return s;
}
function statusPayload(s) {
  const st = store.get();
  return {
    ok: true,
    app: { name: 'Conector ARCA', version: PKG.version },
    env: st.env, envLabel: store.ENV_LABEL[st.env],
    cuit: st.emisor.cuit, razonSocial: st.emisor.razonSocial, condicion: store.ISSUER_CONDITIONS[st.emisor.condicion] || '', condicionId: st.emisor.condicion, ri: st.emisor.condicion === '1',
    domicilio: st.emisor.domicilio, iibb: st.emisor.iibb, inicioActividades: st.emisor.inicioActividades,
    ptoVta: store.ptoVta(), configured: store.publicSettings().configured, cert: store.certInfo(st.env),
    tickets: { wsfe: ticketState('wsfe'), wscdc: ticketState('wscdc'), padron: ticketState('ws_sr_constancia_inscripcion') },
    user: s ? s.user : null,
    notice: notice.NOTICE
  };
}
function needsProdConfirm(b) {
  if (store.env() === 'produccion' && b.confirmProduccion !== true) {
    throw httpError('Estás en producción: el comprobante tiene validez fiscal. Confirmá la emisión.', 409, 'CONFIRM_PROD');
  }
}
function voucherAudit(s, r) {
  if (r && r.ok && r.resultado === 'A') {
    auth.audit('voucher_issued', s.username, store.ENV_LABEL[store.env()] + ' · tipo ' + r.cbteTipo + ' · ' + String(r.ptoVta).padStart(5, '0') + '-' + String(r.numero).padStart(8, '0') + ' · $' + r.importe + ' · CAE ' + r.cae);
  }
}

let lastPing = 0;
const routes = {
  /* ---- public ---- */
  'GET /api/ping': async (req) => { lastPing = Date.now(); return { ok: true }; },
  'GET /api/auth/state': async (req) => {
    const s = auth.getSession(cookies(req)[COOKIE], false);
    return { ok: true, setup: !auth.hasUsers(), user: s ? s.user : null, csrf: s ? s.csrf : null, app: { name: 'Conector ARCA', version: PKG.version }, idleMinutes: auth.IDLE_MS / 60000 };
  },
  'POST /api/auth/setup': async (req, res) => {
    if (!sameOrigin(req) || req.headers['x-requested-with'] !== 'conector-arca') throw httpError('Solicitud rechazada por seguridad.', 403, 'CSRF');
    const b = await readBody(req, 4000);
    const u = await auth.setupFirstUser(b);
    const s = await auth.login(u.username, b.password);
    return { body: { ok: true, csrf: s.csrf, user: auth.getSession(s.token, false).user }, headers: { 'Set-Cookie': sessionCookie(s.token) } };
  },
  'POST /api/auth/login': async (req) => {
    if (!sameOrigin(req) || req.headers['x-requested-with'] !== 'conector-arca') throw httpError('Solicitud rechazada por seguridad.', 403, 'CSRF');
    const b = await readBody(req, 4000);
    const s = await auth.login(b.username, b.password);
    return { body: { ok: true, csrf: s.csrf, user: auth.getSession(s.token, false).user }, headers: { 'Set-Cookie': sessionCookie(s.token) } };
  },

  /* ---- session ---- */
  'POST /api/auth/logout': async (req) => {
    const s = guard(req);
    auth.destroySession(s.token); auth.audit('logout', s.username, '');
    return { body: { ok: true }, headers: { 'Set-Cookie': sessionCookie('') } };
  },
  'POST /api/auth/password': async (req) => {
    const s = guard(req); const b = await readBody(req, 4000);
    await auth.changePassword(s.username, b.current, b.next, b.next2, s.token);
    return { ok: true };
  },
  'GET /api/status': async (req) => statusPayload(guard(req)),

  /* ---- settings and certificates ---- */
  'GET /api/settings': async (req) => { guard(req); return Object.assign({ ok: true }, store.publicSettings()); },
  'POST /api/settings/emisor': async (req) => {
    const s = guard(req, { admin: true }); const b = await readBody(req, 8000);
    const r = store.saveEmisor(b);
    auth.audit('issuer_saved', s.username, store.get().emisor.cuit + (r.cuitChanged ? ' (CUIT modificado)' : ''));
    return Object.assign({ ok: true, cuitChanged: r.cuitChanged }, store.publicSettings());
  },
  'POST /api/settings/env': async (req) => {
    const s = guard(req, { admin: true }); const b = await readBody(req, 4000);
    if (b.env === 'produccion' && !(await auth.verifyPassword(s.username, b.password))) {
      auth.audit('env_change_failed', s.username, 'Contraseña incorrecta');
      throw httpError('La contraseña no es correcta.', 401, 'BAD_LOGIN');
    }
    store.setEnv(b.env);
    auth.audit('env_changed', s.username, store.ENV_LABEL[b.env]);
    return Object.assign({ ok: true }, store.publicSettings());
  },
  'POST /api/certs/csr': async (req) => {
    const s = guard(req, { admin: true }); const b = await readBody(req, 4000);
    const r = store.generateCsr(b.env, b.alias, b.cuitCert);
    auth.audit('csr_generated', s.username, store.ENV_LABEL[b.env] + ' · alias ' + b.alias + (r.backup ? ' · el anterior quedó respaldado' : ''));
    return { ok: true, csr: r.csr, info: store.certInfo(b.env) };
  },
  'GET /api/certs/csr': async (req, res, url) => {
    guard(req);
    const env = url.searchParams.get('env');
    if (store.ENVS.indexOf(env) < 0) throw httpError('Ambiente desconocido.', 400, 'INVALID');
    return { ok: true, csr: store.readCsr(env) };
  },
  'POST /api/certs/crt': async (req) => {
    const s = guard(req, { admin: true }); const b = await readBody(req, 30000);
    const r = store.loadCertificate(b.env, b.pem);
    auth.audit('certificate_loaded', s.username, store.ENV_LABEL[b.env] + ' · vence ' + (r.info.cert ? r.info.cert.notAfter.slice(0, 10) : ''));
    return { ok: true, info: r.info, warnings: r.warnings };
  },
  'POST /api/certs/test': async (req) => {
    const s = guard(req, { admin: true }); const b = await readBody(req, 2000);
    const env = store.ENVS.indexOf(b.env) >= 0 ? b.env : store.env();
    const r = await testConnection(env);
    auth.audit('connection_test', s.username, store.ENV_LABEL[env] + ' · ' + r.results.map((x) => x.service + ':' + x.state).join(' '));
    return r;
  },

  /* ---- users ---- */
  'GET /api/users': async (req) => { guard(req, { admin: true }); return { ok: true, users: auth.listUsers() }; },
  'POST /api/users': async (req) => { const s = guard(req, { admin: true }); await auth.createUser(await readBody(req, 4000), s.username); return { ok: true, users: auth.listUsers() }; },
  'POST /api/users/reset': async (req) => { const s = guard(req, { admin: true }); const b = await readBody(req, 4000); await auth.resetPassword(b.username, b.password, s.username); return { ok: true, users: auth.listUsers() }; },
  'POST /api/users/delete': async (req) => { const s = guard(req, { admin: true }); const b = await readBody(req, 2000); auth.deleteUser(b.username, s.username); return { ok: true, users: auth.listUsers() }; },
  'GET /api/audit': async (req, res, url) => { guard(req, { admin: true }); return { ok: true, rows: auth.readAudit(Math.min(Number(url.searchParams.get('limit')) || 100, 500)) }; },

  /* ---- ARCA services ---- */
  'GET /api/fe-dummy': async (req) => { guard(req); return feDummy(); },
  'GET /api/params': async (req, res, url) => { guard(req); return feParam(url.searchParams.get('name') || ''); },
  'GET /api/cotizacion': async (req, res, url) => { guard(req); return feCotizacion(url.searchParams.get('mon') || 'DOL'); },
  'GET /api/emitidos': async (req, res, url) => { guard(req); return feEmitidos(Math.min(Number(url.searchParams.get('limit')) || 10, 25)); },
  'GET /api/comprobante': async (req, res, url) => { guard(req); return feConsultar(Number(url.searchParams.get('tipo')), Number(url.searchParams.get('nro'))); },
  'GET /api/padron': async (req, res, url) => {
    guard(req);
    const c = (url.searchParams.get('cuit') || '').replace(/\D/g, '');
    if (c.length !== 11) throw httpError('El CUIT debe tener 11 dígitos.', 400, 'INVALID');
    return padron(c);
  },
  'POST /api/factura': async (req) => {
    const s = guard(req); const b = await readBody(req);
    needsProdConfirm(b);
    const r = await issueInvoice(b);
    voucherAudit(s, r);
    return r;
  },

  /* ---- vouchers from ARCA (web service and Mis Comprobantes) ---- */
  'GET /api/comprobantes': async (req) => { const s = guard(req); return voucherPayload(s.username); },
  'POST /api/comprobantes/webservice': async (req) => {
    const s = guard(req); const b = await readBody(req, 2000);
    validRange(b);
    requireIssuer();
    const job = newJob(s, 'webservice');
    job.progress('Consultando los comprobantes emitidos por web service (' + store.ENV_LABEL[store.env()] + ')…');
    feEmitidosRange(b.desde, b.hasta, job.progress).then((rows) => {
      const r = resultsFor(s.username, b.desde, b.hasta);
      r.emitidos = mergeVouchers(r.emitidos, rows); r.updated = new Date().toISOString();
      job.counts = { emitidos: rows.length, recibidos: 0 }; job.state = 'done';
      job.progress('Listo: ' + rows.length + ' comprobantes emitidos.');
      auth.audit('vouchers_ws', s.username, b.desde + ' a ' + b.hasta + ' · ' + rows.length + ' emitidos');
    }).catch((e) => { job.state = 'error'; job.error = e.message; job.code = e.code || ''; });
    return { ok: true, id: job.id };
  },
  'POST /api/comprobantes/portal': async (req) => {
    const s = guard(req); const b = await readBody(req, 4000);
    validRange(b);
    const cred = secrets.load();
    if (!cred) throw httpError('Falta cargar el CUIT y la clave fiscal de ARCA en Configuración.', 400, 'NO_ARCA_CRED');
    const cuit = cred.cuit;
    const representado = cred.representado || cuit;
    const kinds = ['recibidos', 'emitidos'].filter((k) => (b.kinds || ['recibidos', 'emitidos']).indexOf(k) >= 0);
    if (!kinds.length) throw httpError('Elegí recibidos, emitidos o ambos.', 400, 'INVALID');
    const job = newJob(s, 'portal');
    const opts = { cuit, representado, clave: cred.clave, desde: b.desde, hasta: b.hasta, kinds, logDir: path.join(store.DATA, 'logs'), onProgress: job.progress };
    cred.clave = '';
    const run = misComprobantes.fetchVouchers(opts);
    run.then((res) => {
      const r = resultsFor(s.username, b.desde, b.hasta);
      r.recibidos = mergeVouchers(r.recibidos, res.recibidos); r.emitidos = mergeVouchers(r.emitidos, res.emitidos); r.updated = new Date().toISOString();
      job.counts = { recibidos: res.recibidos.length, emitidos: res.emitidos.length }; job.state = 'done';
      job.progress('Listo: ' + res.recibidos.length + ' recibidos y ' + res.emitidos.length + ' emitidos.');
      auth.audit('vouchers_portal', s.username, 'Mis Comprobantes · CUIT ' + representado + ' · ' + b.desde + ' a ' + b.hasta + ' · ' + res.recibidos.length + ' recibidos, ' + res.emitidos.length + ' emitidos');
    }).catch((e) => {
      job.state = 'error'; job.error = e.message; job.code = e.code || '';
      auth.audit('vouchers_portal_failed', s.username, 'Mis Comprobantes · CUIT ' + representado + ' · ' + (e.code || 'ERROR'));
    }).finally(() => { opts.clave = ''; });
    return { ok: true, id: job.id };
  },
  'GET /api/comprobantes/job': async (req, res, url) => {
    const s = guard(req);
    const j = voucherJobs[url.searchParams.get('id') || ''];
    if (!j || j.owner !== s.username) throw httpError('La descarga no existe o ya venció.', 404, 'NOT_FOUND');
    return jobView(j);
  },
  'GET /api/comprobantes/export': async (req, res, url) => {
    const s = guard(req);
    const r = voucherResults[s.username];
    if (!r) throw httpError('Todavía no hay comprobantes descargados.', 400, 'INVALID');
    const kind = url.searchParams.get('kind') === 'emitidos' ? 'emitidos' : 'recibidos';
    const format = url.searchParams.get('format') === 'csv' ? 'csv' : 'xlsx';
    const t = arcaTable(r[kind], kind);
    const name = 'Mis Comprobantes ' + (kind === 'emitidos' ? 'Emitidos' : 'Recibidos') + ' ' + r.desde + ' a ' + r.hasta;
    if (format === 'csv') return { raw: Buffer.from(csvOf(t), 'utf8'), type: 'text/csv; charset=utf-8', filename: name + '.csv' };
    return { raw: xlsxOf(t, kind === 'emitidos' ? 'Emitidos' : 'Recibidos'), type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', filename: name + '.xlsx' };
  },
  'GET /api/settings/arca': async (req) => { guard(req); return Object.assign({ ok: true }, secrets.info()); },
  'POST /api/settings/arca': async (req) => {
    const s = guard(req, { admin: true }); const b = await readBody(req, 4000);
    const info = b.clear ? secrets.clear() : secrets.save(b);
    b.clave = '';
    auth.audit('arca_credentials', s.username, info.configured ? 'CUIT ' + info.cuit + (info.representado ? ' · consulta ' + info.representado : '') : 'borradas');
    return Object.assign({ ok: true }, info);
  },
  'POST /api/verificar': async (req) => { guard(req); return constatar(await readBody(req)); },
  'POST /api/lote/validar': async (req) => { guard(req); const b = await readBody(req, 2000000); return validateBatch(b.rows); },
  'POST /api/lote/fila': async (req) => {
    const s = guard(req); const b = await readBody(req, 20000);
    needsProdConfirm(b);
    const r = await issueBatchRow(b.data);
    voucherAudit(s, r);
    return r;
  }
};

const server = http.createServer(async (req, res) => {
  const host = String(req.headers.host || '');
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) { res.writeHead(403, SECURITY_HEADERS); res.end('Forbidden'); return; }
  const url = new URL(req.url, 'http://localhost');
  const handler = routes[req.method + ' ' + url.pathname];
  if (handler) {
    try {
      const out = await handler(req, res, url);
      if (out && out.raw) {
        res.writeHead(200, Object.assign({ 'Content-Type': out.type, 'Content-Disposition': 'attachment; filename="' + out.filename + '"', 'Cache-Control': 'no-store' }, SECURITY_HEADERS));
        return res.end(out.raw);
      }
      if (out && out.body) return sendJson(res, 200, out.body, out.headers);
      return sendJson(res, 200, out);
    } catch (e) {
      return sendError(res, e);
    }
  }
  if (url.pathname.indexOf('/api/') === 0) return sendJson(res, 404, { ok: false, error: 'Operación desconocida. Si actualizaste la app, cerrala y abrila de nuevo.', code: 'NOT_FOUND' });
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, SECURITY_HEADERS); res.end('Method not allowed'); return; }
  const p = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (file.indexOf(PUBLIC_DIR + path.sep) !== 0 || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404, SECURITY_HEADERS); res.end('Not found'); return; }
  res.writeHead(200, Object.assign({ 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }, SECURITY_HEADERS));
  fs.createReadStream(file).pipe(res);
});

module.exports = { getTicket, signTra, server };

if (require.main === module) {
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') console.error('El puerto ' + PORT + ' ya está en uso. Cerrá la otra ventana de Conector ARCA.');
    else console.error(e.message);
    process.exit(1);
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log('Conector ARCA ' + PKG.version + ' escuchando en http://localhost:' + PORT);
    console.log('Ambiente: ' + store.ENV_LABEL[store.env()] + '. Datos en ' + store.DATA);
    console.log('Cerrá esta ventana para detener el servidor.');
  });
  if (process.env.CONECTOR_ARCA_AUTOCLOSE === '1' || process.env.DEMO_FISCAL_AUTOCLOSE === '1') {
    setInterval(() => { if (lastPing && Date.now() - lastPing > 120000) process.exit(0); }, 10000);
  }
}
