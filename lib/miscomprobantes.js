'use strict';
/* Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización. */
/*
 * Robot for the ARCA "Mis Comprobantes" service.
 * Logs in to the ARCA portal with CUIT and clave fiscal in a browser driven by playwright-core
 * (it uses the Microsoft Edge or Google Chrome already installed), opens Mis Comprobantes and
 * downloads the received and/or issued vouchers for a date range as CSV.
 *
 * The clave fiscal is only typed into the ARCA login page. It is never stored, logged or returned.
 * It always runs in the background. If ARCA shows a visible captcha, it retries once and otherwise
 * reports that ARCA did not allow the download; it never tries to solve a captcha.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { isZip, unzip } = require('./zip');

const LOGIN_URL = 'https://auth.afip.gob.ar/contribuyente_/login.xhtml';
const PORTAL_SERVICES_URL = 'https://portalcf.cloud.afip.gob.ar/portal/app/mis-servicios';
const MCMP_BASE = 'https://fes.afip.gob.ar/mcmp/jsp/';
const CAPTCHA_SELECTOR = 'iframe[src*="captcha" i], img[id*="captcha" i], img[src*="captcha" i], input[id*="captcha" i], [class*="g-recaptcha"]';

function robotError(message, code) { const e = new Error(message); e.code = code; return e; }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function pad(n) { return String(n).padStart(2, '0'); }
function arDate(iso) { const [y, m, d] = iso.split('-'); return d + '/' + m + '/' + y; }

/* Splits a date range into calendar-month chunks (ARCA limits the range of each search). */
function monthChunks(desde, hasta) {
  const out = [];
  let cur = new Date(desde + 'T00:00:00Z');
  const end = new Date(hasta + 'T00:00:00Z');
  while (cur <= end) {
    const monthEnd = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() + 1, 0));
    const chunkEnd = monthEnd < end ? monthEnd : end;
    out.push([cur.toISOString().slice(0, 10), chunkEnd.toISOString().slice(0, 10)]);
    cur = new Date(Date.UTC(chunkEnd.getUTCFullYear(), chunkEnd.getUTCMonth(), chunkEnd.getUTCDate() + 1));
  }
  return out;
}

/* ---------- CSV parsing (Mis Comprobantes export) ---------- */
function decodeText(buf) {
  let txt = buf.toString('utf8');
  if (txt.indexOf('�') >= 0) txt = buf.toString('latin1');
  return txt.replace(/^﻿/, '');
}
function splitCsv(text) {
  const firstLine = text.split(/\r?\n/)[0] || '';
  const sep = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}
function norm(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function num(v) {
  let s = String(v === undefined || v === null ? '' : v).trim().replace(/[$\s]/g, '');
  if (!s) return 0;
  if (s.indexOf(',') >= 0 && s.indexOf('.') >= 0) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.indexOf(',') >= 0) s = s.replace(',', '.');
  const n = Number(s);
  return isFinite(n) ? n : 0;
}
function isoDate(v) {
  const s = String(v || '').trim();
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m) return m[3] + '-' + pad(m[2]) + '-' + pad(m[1]);
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return m[0];
  return s;
}

/* ARCA voucher type codes (Mis Comprobantes may export only the code). */
const TIPO_NAMES = {
  1: 'Factura A', 2: 'Nota de Débito A', 3: 'Nota de Crédito A', 4: 'Recibo A', 5: 'Nota de Venta al Contado A',
  6: 'Factura B', 7: 'Nota de Débito B', 8: 'Nota de Crédito B', 9: 'Recibo B', 10: 'Nota de Venta al Contado B',
  11: 'Factura C', 12: 'Nota de Débito C', 13: 'Nota de Crédito C', 15: 'Recibo C',
  19: 'Factura E', 20: 'Nota de Débito E', 21: 'Nota de Crédito E',
  51: 'Factura M', 52: 'Nota de Débito M', 53: 'Nota de Crédito M', 54: 'Recibo M',
  81: 'Tique Factura A', 82: 'Tique Factura B', 83: 'Tique', 111: 'Tique Factura C', 112: 'Tique Nota de Crédito A', 113: 'Tique Nota de Crédito B', 114: 'Tique Nota de Crédito C',
  201: 'Factura de Crédito Electrónica MiPyME A', 202: 'Nota de Débito Electrónica MiPyME A', 203: 'Nota de Crédito Electrónica MiPyME A',
  206: 'Factura de Crédito Electrónica MiPyME B', 207: 'Nota de Débito Electrónica MiPyME B', 208: 'Nota de Crédito Electrónica MiPyME B',
  211: 'Factura de Crédito Electrónica MiPyME C', 212: 'Nota de Débito Electrónica MiPyME C', 213: 'Nota de Crédito Electrónica MiPyME C'
};
const CREDIT_TYPES = new Set([3, 8, 13, 21, 53, 112, 113, 114, 203, 208, 213]);

/* Maps a Mis Comprobantes table (header + rows) to normalized voucher objects, keeping the original ARCA columns. */
function mapTable(header, rows, kind) {
  const h = header.map(norm);
  const find = (...tests) => { for (const t of tests) { const i = h.findIndex((x) => (t instanceof RegExp ? t.test(x) : x === t)); if (i >= 0) return i; } return -1; };
  const all = (test, not) => h.map((x, i) => (test.test(x) && !(not && not.test(x)) ? i : -1)).filter((i) => i >= 0);
  const idx = {
    fecha: find(/^fecha( de emision)?$/, /^fecha/),
    tipo: find(/^tipo( de comprobante)?$/, /^tipo comprobante/),
    pto: find(/punto de venta/),
    desde: find(/numero desde/, /^numero$/, /^nro/),
    hasta: find(/numero hasta/),
    cae: find(/cod autorizacion/, /^cae$/, /autorizacion/),
    docTipo: find(/tipo doc (emisor|receptor)/, /^tipo doc/),
    docNro: find(/nro doc (emisor|receptor)/, /^nro doc/, /doc (emisor|receptor)$/),
    nombre: find(/denominacion (emisor|receptor)/, /^denominacion/),
    tc: find(/tipo cambio/),
    moneda: find(/^moneda$/),
    netoTotal: find(/^(imp )?(total )?neto gravado total$/, /^total neto gravado$/, /^imp neto gravado$/),
    noGravado: find(/neto no gravado/),
    exento: find(/op exentas/, /exento/),
    otros: find(/otros tributos/),
    ivaTotal: find(/^(imp )?total iva$/, /^iva$/, /^imp iva$/),
    total: find(/^imp total$/, /imp total/, /^total$/, /importe total/)
  };
  const netoCols = idx.netoTotal >= 0 ? [idx.netoTotal] : all(/neto gravado/, /no gravado/);
  const ivaCols = idx.ivaTotal >= 0 ? [idx.ivaTotal] : all(/\biva\b/, /neto|tipo|condicion|receptor|emisor/);
  if (idx.fecha < 0 || idx.total < 0) throw robotError('El archivo descargado de ARCA no tiene el formato esperado.', 'BAD_FORMAT');
  const get = (r, k) => (idx[k] >= 0 ? r[idx[k]] : '');
  const sum = (r, cols) => Math.round(cols.reduce((a, i) => a + num(r[i]), 0) * 100) / 100;
  return rows.map((r) => {
    const tipoTxt = String(get(r, 'tipo')).trim();
    const tm = /^(\d+)\s*-?\s*(.*)$/.exec(tipoTxt);
    const cod = tm ? Number(tm[1]) : null;
    return {
      origen: 'portal',
      kind,
      fecha: isoDate(get(r, 'fecha')),
      tipoCod: cod,
      tipo: tm ? (tm[2] || TIPO_NAMES[cod] || 'Tipo ' + cod) : tipoTxt,
      nc: CREDIT_TYPES.has(cod) || /cr[eé]dito/i.test(tipoTxt),
      ptoVta: Number(String(get(r, 'pto')).replace(/\D/g, '')) || 0,
      numero: Number(String(get(r, 'desde')).replace(/\D/g, '')) || 0,
      numeroHasta: Number(String(get(r, 'hasta')).replace(/\D/g, '')) || 0,
      cae: String(get(r, 'cae')).trim(),
      docTipo: String(get(r, 'docTipo')).trim(),
      docNro: String(get(r, 'docNro')).replace(/\D/g, ''),
      contraparte: String(get(r, 'nombre')).trim(),
      moneda: String(get(r, 'moneda')).trim() || '$',
      tipoCambio: num(get(r, 'tc')) || 1,
      netoGravado: sum(r, netoCols),
      noGravado: num(get(r, 'noGravado')),
      exento: num(get(r, 'exento')),
      otrosTributos: num(get(r, 'otros')),
      iva: sum(r, ivaCols),
      total: num(get(r, 'total')),
      raw: { header: header.map((x) => String(x).trim()), values: r.map((x) => String(x === undefined || x === null ? '' : x)) }
    };
  }).filter((x) => x.fecha && (x.numero || x.total));
}

function parseExport(buf, kind) {
  let text;
  if (isZip(buf)) {
    const entry = unzip(buf).find((f) => /\.(csv|txt)$/i.test(f.name));
    if (!entry) throw robotError('El ZIP descargado de ARCA no trae un archivo CSV.', 'BAD_FORMAT');
    text = decodeText(entry.data);
  } else text = decodeText(buf);
  const table = splitCsv(text);
  if (!table.length) return [];
  let hi = table.findIndex((r) => r.some((c) => /fecha/i.test(c)) && r.some((c) => /total/i.test(c)));
  if (hi < 0) hi = 0;
  return mapTable(table[hi], table.slice(hi + 1), kind);
}

/* ---------- Browser ---------- */
async function launchBrowser(visible) {
  let chromium;
  try { chromium = require('playwright-core').chromium; }
  catch (e) { throw robotError('Falta un componente de la app (playwright-core). Cerrá la app y abrila de nuevo para que se instale.', 'NO_COMPONENT'); }
  const base = { headless: !visible, args: ['--disable-blink-features=AutomationControlled', '--no-first-run', '--no-default-browser-check'] };
  const attempts = [];
  if (process.env.CONECTOR_ARCA_BROWSER) attempts.push(Object.assign({}, base, { executablePath: process.env.CONECTOR_ARCA_BROWSER }));
  attempts.push(Object.assign({}, base, { channel: 'msedge' }), Object.assign({}, base, { channel: 'chrome' }), base);
  let last;
  for (const opt of attempts) {
    try { return await chromium.launch(opt); } catch (e) { last = e; }
  }
  throw robotError('No se encontró Microsoft Edge ni Google Chrome en esta computadora. Instalá uno de los dos y volvé a intentar.' + (last ? ' (' + String(last.message).split('\n')[0] + ')' : ''), 'NO_BROWSER');
}

/* Only a captcha the user would actually see counts; ARCA pages can carry hidden captcha markup. */
async function hasCaptcha(page) {
  try {
    const loc = page.locator(CAPTCHA_SELECTOR);
    const n = await loc.count();
    for (let i = 0; i < n; i++) { if (await loc.nth(i).isVisible()) return true; }
  } catch (e) { /* ignore */ }
  return false;
}

async function loginError(page) {
  const sel = '[id$=":msg"], .alert-danger, .text-danger, .ui-messages-error, #F1\\:msg';
  try {
    const loc = page.locator(sel).filter({ hasText: /\S/ });
    if (await loc.count()) return (await loc.first().innerText()).trim();
  } catch (e) { /* ignore */ }
  return '';
}

/* Fills CUIT and clave fiscal. Resolves to 'ok' or 'captcha'. */
async function humanType(locator, text) {
  await locator.click();
  await locator.fill('');
  await locator.pressSequentially(text, { delay: 60 + Math.floor(Math.random() * 60) });
}

async function doLogin(page, cuit, clave, visible, progress) {
  progress('Conectando con ARCA…');
  await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const user = page.locator('#F1\\:username, input[name="F1:username"]').first();
  await user.waitFor({ state: 'visible', timeout: 30000 });
  await sleep(400 + Math.floor(Math.random() * 600));
  await humanType(user, cuit);
  await page.locator('#F1\\:btnSiguiente, input[name="F1:btnSiguiente"], button:has-text("Siguiente")').first().click();
  const pass = page.locator('#F1\\:password, input[name="F1:password"]').first();
  try { await pass.waitFor({ state: 'visible', timeout: 20000 }); }
  catch (e) {
    if (await hasCaptcha(page)) return 'captcha';
    const msg = await loginError(page);
    throw robotError(msg ? 'ARCA rechazó el CUIT: ' + msg : 'ARCA no mostró el campo de la clave fiscal. Revisá el CUIT.', 'LOGIN_FAILED');
  }
  await sleep(500 + Math.floor(Math.random() * 700));
  await humanType(pass, clave);
  if (await hasCaptcha(page)) return 'captcha';
  await Promise.all([
    page.waitForURL((u) => !/auth\.afip\.gob\.ar/i.test(String(u)), { timeout: 45000 }).catch(() => null),
    page.locator('#F1\\:btnIngresar, input[name="F1:btnIngresar"], button:has-text("Ingresar")').first().click()
  ]);
  if (/auth\.afip\.gob\.ar/i.test(page.url())) {
    if (await hasCaptcha(page)) return 'captcha';
    const msg = await loginError(page);
    throw robotError(msg ? 'ARCA no aceptó el ingreso: ' + msg : 'ARCA no aceptó el ingreso. Revisá el CUIT y la clave fiscal.', 'LOGIN_FAILED');
  }
  return 'ok';
}

/* Opens Mis Comprobantes from the portal and returns its page (usually a new tab). */
async function openMisComprobantes(context, page, progress) {
  progress('Accediendo a Mis Comprobantes…');
  const finder = async (p) => {
    const loc = p.locator('a, button, h3, h4, .card, [role="link"]').filter({ hasText: /^\s*mis comprobantes\s*$/i });
    return (await loc.count()) ? loc.first() : null;
  };
  let target = null;
  const search = page.locator('#buscadorInput, input[placeholder*="Busc" i]').first();
  try {
    await search.waitFor({ state: 'visible', timeout: 20000 });
    await search.fill('Mis Comprobantes');
    await sleep(1500);
    target = await finder(page);
  } catch (e) { /* portal layout changed; try the services page */ }
  if (!target) {
    await page.goto(PORTAL_SERVICES_URL, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
    await sleep(2500);
    target = await finder(page);
  }
  if (!target) {
    throw robotError('No se encontró el servicio "Mis Comprobantes" en tu clave fiscal. Adherilo en ARCA desde "Administrador de Relaciones de Clave Fiscal" > "Adherir servicio" > ARCA > "Mis Comprobantes" y volvé a intentar.', 'NO_SERVICE');
  }
  const popupP = context.waitForEvent('page', { timeout: 30000 }).catch(() => null);
  await target.click();
  const popup = await popupP;
  const mc = popup || page;
  await mc.waitForLoadState('domcontentloaded', { timeout: 60000 });
  await mc.waitForURL(/fes\.afip\.gob\.ar\/mcmp/i, { timeout: 60000 }).catch(() => null);
  if (!/fes\.afip\.gob\.ar\/mcmp/i.test(mc.url())) throw robotError('No se pudo acceder a Mis Comprobantes. Probá de nuevo en unos minutos.', 'NO_SERVICE');
  return mc;
}

/* When the user represents several taxpayers, picks the requested CUIT. */
async function hasMenu(mc) {
  try {
    if ((await mc.locator('#btnRecibidos, #btnEmitidos').count()) > 0) return true;
    return (await mc.locator('text=/comprobantes recibidos/i').count()) > 0 && (await mc.locator('text=/comprobantes emitidos/i').count()) > 0;
  } catch (e) { return false; }
}
/* CUIT shown after "Representando a" in the Mis Comprobantes header, as digits. */
async function representedCuit(mc) {
  return mc.evaluate(() => {
    const t = document.body ? document.body.innerText : '';
    const m = /representando a[^\[]*\[([\d-]+)\]/i.exec(t);
    return m ? m[1].replace(/\D/g, '') : '';
  }).catch(() => '');
}
async function pickTaxpayer(mc, representado, progress) {
  const digits = representado.replace(/\D/g, '');
  await mc.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => null);
  for (let round = 0; round < 3; round++) {
    const current = await representedCuit(mc);
    if (current && current !== digits) {
      /* Representing another taxpayer: open the taxpayer list (people icon next to the header). */
      const sw = mc.locator('a:has(.fa-users), a:has(i[class*="users"]), a[title*="ontribuyente" i], a[href*="setearContribuyente"]').first();
      if (await sw.count()) { await sw.click().catch(() => null); await mc.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => null); await sleep(1000); }
    } else if (await hasMenu(mc)) return;
    /* Finds the clickable element whose text, value or onclick contains the CUIT digits. */
    const clicked = await mc.evaluate((d) => {
      const onlyDigits = (s) => String(s || '').replace(/\D/g, '');
      const sel = 'a, button, input[type=button], input[type=submit], [onclick], .panel, .card, tr, li, label';
      const els = Array.from(document.querySelectorAll(sel)).filter((el) => {
        const txt = onlyDigits(el.textContent) + ' ' + onlyDigits(el.value) + ' ' + onlyDigits(el.getAttribute('onclick')) + ' ' + onlyDigits(el.getAttribute('href'));
        return txt.indexOf(d) >= 0 && el.offsetParent !== null;
      });
      if (!els.length) return 'none';
      els.sort((a, b) => a.textContent.length - b.textContent.length);
      let target = els[0];
      const inner = target.querySelector('a, button, input[type=button], input[type=submit], [onclick]');
      if (inner) target = inner;
      target.click();
      return 'clicked';
    }, digits).catch(() => 'none');
    if (clicked === 'clicked') {
      progress('Seleccionando el CUIT ' + digits + '…');
      await mc.waitForLoadState('domcontentloaded').catch(() => null);
      await mc.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => null);
      await sleep(1500);
      continue;
    }
    await mc.goto(MCMP_BASE + 'index.do', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
    await mc.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => null);
  }
  if ((await representedCuit(mc)) === digits || (!(await representedCuit(mc)) && await hasMenu(mc))) return;
  throw robotError('No se pudo seleccionar el CUIT ' + digits + ' en Mis Comprobantes. Quedó un registro en data/logs para revisarlo.', 'NO_TAXPAYER');
}

async function setDateRange(mc, desde, hasta) {
  const value = arDate(desde) + ' - ' + arDate(hasta);
  await mc.locator('#fechaEmision').waitFor({ state: 'visible', timeout: 30000 });
  await mc.evaluate((args) => {
    const el = document.querySelector('#fechaEmision');
    const $ = window.jQuery;
    if ($ && $(el).data('daterangepicker')) {
      const drp = $(el).data('daterangepicker');
      drp.setStartDate(args.d);
      drp.setEndDate(args.h);
    }
    el.value = args.v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, { v: value, d: arDate(desde), h: arDate(hasta) });
}

/* Reads the results table through the DataTables API when the CSV download is not available. */
async function readTable(mc) {
  return mc.evaluate(() => {
    const strip = (s) => { const d = document.createElement('div'); d.innerHTML = String(s); return d.textContent.trim(); };
    const table = document.querySelector('#tablaDataTables, table.dataTable');
    if (!table) return null;
    const header = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent.trim());
    const $ = window.jQuery;
    let rows;
    if ($ && $.fn && $.fn.dataTable && $.fn.dataTable.isDataTable(table)) {
      rows = $(table).DataTable().rows().data().toArray().map((r) => (Array.isArray(r) ? r : Object.values(r)).map(strip));
    } else {
      rows = Array.from(table.querySelectorAll('tbody tr')).map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => td.textContent.trim()));
    }
    return { header, rows: rows.filter((r) => r.length > 1) };
  });
}

/* Runs one search (kind + date chunk) and returns normalized vouchers. */
async function searchChunk(mc, kind, desde, hasta, tmpDir) {
  await mc.goto(MCMP_BASE + 'index.do', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => null);
  let btn = mc.locator(kind === 'recibidos' ? '#btnRecibidos' : '#btnEmitidos');
  if (!(await btn.count())) btn = mc.locator('a, button, div, h3, h4, span').filter({ hasText: kind === 'recibidos' ? /^\s*recibidos\s*$/i : /^\s*emitidos\s*$/i });
  if (await btn.count()) {
    await Promise.all([mc.waitForLoadState('domcontentloaded').catch(() => null), btn.first().click()]);
    await mc.locator('#fechaEmision').waitFor({ state: 'visible', timeout: 20000 }).catch(() => null);
  }
  if (!(await mc.locator('#fechaEmision').count())) {
    await mc.goto(MCMP_BASE + (kind === 'recibidos' ? 'comprobantesRecibidos.do' : 'comprobantesEmitidos.do'), { waitUntil: 'domcontentloaded', timeout: 60000 });
  }
  await setDateRange(mc, desde, hasta);
  await mc.locator('#buscarComprobantes, button:has-text("Buscar")').first().click();
  /* Polls the page until ARCA shows results, an empty result or an error (max 120 s). */
  let outcome = 'timeout', errText = '';
  for (let i = 0; i < 80; i++) {
    await sleep(1500);
    const st = await mc.evaluate(() => {
      const vis = (el) => !!(el && (el.offsetWidth || el.offsetHeight));
      const txt = document.body ? document.body.innerText : '';
      const empty = document.querySelector('td.dataTables_empty');
      if (empty && vis(empty)) return { s: 'empty' };
      const rows = Array.from(document.querySelectorAll('#tablaDataTables tbody tr, table.dataTable tbody tr')).filter(vis);
      if (rows.length) return { s: 'table' };
      if (/no se encontraron|no existen comprobantes|sin resultados|ning[uú]n dato disponible|no hay comprobantes/i.test(txt)) return { s: 'empty' };
      const err = Array.from(document.querySelectorAll('.alert-danger, .text-danger, .alert-warning, .modal.in .modal-body, .modal.show .modal-body')).filter(vis).map((e) => e.innerText.trim()).filter(Boolean)[0];
      if (err) return { s: 'error', t: err };
      return { s: 'wait' };
    }).catch(() => ({ s: 'wait' }));
    if (st.s !== 'wait') { outcome = st.s; errText = st.t || ''; break; }
  }
  if (outcome === 'empty') return [];
  if (outcome !== 'table') {
    throw robotError('ARCA no devolvió resultados para ' + arDate(desde) + ' a ' + arDate(hasta) + (errText ? ': ' + errText : '.'), 'SEARCH_FAILED');
  }
  const csvBtn = mc.locator('.buttons-csv, button:has-text("CSV"), a:has-text("CSV")').first();
  if (await csvBtn.count()) {
    try {
      const [download] = await Promise.all([mc.waitForEvent('download', { timeout: 45000 }), csvBtn.click()]);
      const file = path.join(tmpDir, kind + '-' + desde + '.bin');
      await download.saveAs(file);
      const buf = fs.readFileSync(file);
      fs.unlinkSync(file);
      return parseExport(buf, kind);
    } catch (e) {
      if (e.code === 'BAD_FORMAT') throw e;
    }
  }
  const t = await readTable(mc);
  if (!t || !t.rows.length) return [];
  return mapTable(t.header, t.rows, kind);
}

async function saveScreenshot(page, logDir) {
  if (!page || !logDir) return '';
  try {
    fs.mkdirSync(logDir, { recursive: true });
    const old = fs.readdirSync(logDir).filter((f) => /^miscomprobantes-.*\.(png|html)$/.test(f)).sort();
    old.slice(0, Math.max(0, old.length - 8)).forEach((f) => fs.unlinkSync(path.join(logDir, f)));
    const stamp = Date.now();
    const file = path.join(logDir, 'miscomprobantes-' + stamp + '.png');
    await page.screenshot({ path: file, fullPage: true });
    const html = (await page.content().catch(() => '')).replace(/<input[^>]*type=["']?password[^>]*>/gi, '');
    fs.writeFileSync(path.join(logDir, 'miscomprobantes-' + stamp + '.html'), 'URL: ' + page.url() + '\n' + html);
    return file;
  } catch (e) { return ''; }
}

/*
 * opts: { cuit, clave, representado, desde, hasta, kinds: ['recibidos','emitidos'], visible, logDir, onProgress }
 * Returns { recibidos: [...], emitidos: [...] }
 */
async function fetchVouchers(opts) {
  const progress = (msg, extra) => { try { opts.onProgress && opts.onProgress(msg, extra || {}); } catch (e) { /* ignore */ } };
  const cuit = String(opts.cuit || '').replace(/\D/g, '');
  const representado = String(opts.representado || cuit).replace(/\D/g, '');
  let clave = String(opts.clave || '');
  if (cuit.length !== 11) throw robotError('El CUIT para ingresar a ARCA debe tener 11 dígitos.', 'INVALID');
  if (!clave) throw robotError('Falta la clave fiscal.', 'INVALID');
  const kinds = (opts.kinds && opts.kinds.length ? opts.kinds : ['recibidos', 'emitidos']).filter((k) => k === 'recibidos' || k === 'emitidos');
  /* Mis Comprobantes only has data up to yesterday (Argentina time). */
  const yesterday = new Date(Date.now() - 3 * 3600 * 1000 - 86400000).toISOString().slice(0, 10);
  const hastaEff = opts.hasta > yesterday ? yesterday : opts.hasta;
  if (opts.desde > hastaEff) throw robotError('Mis Comprobantes tiene información hasta el día de ayer. Elegí un período que termine ayer o antes.', 'INVALID');
  const chunks = monthChunks(opts.desde, hastaEff);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'conector-arca-'));
  const visible = process.env.CONECTOR_ARCA_DEBUG_BROWSER === '1';
  let browser = null, page = null;
  const result = { recibidos: [], emitidos: [] };
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      browser = await launchBrowser(visible);
      const major = (String((() => { try { return browser.version(); } catch (e) { return ''; } })()).match(/(\d+)\./) || [])[1] || '131';
      const context = await browser.newContext({
        acceptDownloads: true, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires', viewport: { width: 1366, height: 768 },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + major + '.0.0.0 Safari/537.36 Edg/' + major + '.0.0.0',
        extraHTTPHeaders: { 'Accept-Language': 'es-AR,es;q=0.9' }
      });
      await context.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
        Object.defineProperty(navigator, 'languages', { get: () => ['es-AR', 'es'] });
        window.chrome = window.chrome || { runtime: {} };
      });
      page = await context.newPage();
      context.setDefaultTimeout(45000);
      context.setDefaultNavigationTimeout(60000);
      const state = await doLogin(page, cuit, clave, visible, progress);
      if (state === 'captcha') {
        await browser.close().catch(() => null); browser = null;
        if (attempt === 0) { progress('Reintentando la conexión con ARCA…'); await sleep(8000); continue; }
        throw robotError('ARCA no habilitó la descarga en este momento. Probá de nuevo en unos minutos.', 'ARCA_BLOCKED');
      }
      clave = '';
      opts.clave = '';
      progress('Conexión con ARCA establecida.');
      const mc = await openMisComprobantes(context, page, progress);
      page = mc;
      await pickTaxpayer(mc, representado, progress);
      let step = 0;
      const total = kinds.length * chunks.length;
      for (const kind of kinds) {
        for (const [d, hst] of chunks) {
          step++;
          progress('Descargando comprobantes ' + kind + ' del ' + arDate(d) + ' al ' + arDate(hst) + ' (' + step + ' de ' + total + ')…', { step, total });
          const rows = await searchChunk(mc, kind, d, hst, tmpDir);
          result[kind] = result[kind].concat(rows);
        }
      }
      break;
    }
    return result;
  } catch (e) {
    e.screenshot = await saveScreenshot(page, opts.logDir);
    throw e;
  } finally {
    clave = '';
    opts.clave = '';
    if (browser) await browser.close().catch(() => null);
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  }
}

module.exports = { fetchVouchers, parseExport, mapTable, splitCsv, monthChunks, TIPO_NAMES, CREDIT_TYPES };
