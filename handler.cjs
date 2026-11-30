'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, timingSafeEqual, createHmac } = require('node:crypto');

const port = Number(process.env.MERIDIAN_PORT || 4178);
const accessCode = process.env.MERIDIAN_ACCESS_CODE;
if (!accessCode || accessCode.length < 16) {
  console.error('Set MERIDIAN_ACCESS_CODE to a unique access code of at least 16 characters.');
}
let local;
function store() {
  if (process.env.MONGODB_URI) return require('./mongo-store.cjs')();
  if (process.env.VERCEL) throw Object.assign(new Error('Database is unavailable.'), { status: 503 });
  return local ??= require('./sqlite-store.cjs')();
}
const dashboardPath = path.join(__dirname, 'index.html');
const maxAge = 8 * 60 * 60;
const loginPage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in · Meridian HMS</title><style>
*{box-sizing:border-box}body{margin:0;display:grid;place-items:center;min-height:100vh;background:radial-gradient(at top right,#3b766c,#122d35 60%);color:#173538;font:16px system-ui;padding:20px}main{width:min(100%,430px);padding:32px;background:#f7fcfa;border-radius:20px}h1{font-size:38px;letter-spacing:-.06em;margin:16px 0 7px}p{line-height:1.5;color:#436365}label{display:block;font-weight:700}input,button{border-radius:8px;width:100%;padding:12px;margin:6px 0 10px;font:inherit}input{border:1px solid #77a499}button{background:#146b5e;border:0;color:#fff;font-weight:700;cursor:pointer}a{color:#146b5e}strong{background:#c8f0df;padding:6px 11px;border-radius:7px}</style><main><strong>✚ Meridian</strong><h1>Hospital workspace</h1><p>Enter the access code provided by your system administrator.</p>{{error}}<form action="/login" method="post"><label for="code">Access code</label><input id="code" name="code" type="password" required autocomplete="current-password"><button>Open workspace</button></form></main></html>`;

function send(res, status, type, data, headers = {}) {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    ...headers
  });
  res.end(data);
}
function json(res, status, data) {
  send(res, status, 'application/json; charset=utf-8', JSON.stringify(data));
}
async function body(req) {
  if (req.body !== undefined) {
    const parsed = req.body;
    const serialized = typeof parsed === 'string' ? parsed : Buffer.isBuffer(parsed) ? parsed.toString() : req.headers['content-type']?.startsWith('application/x-www-form-urlencoded') ? new URLSearchParams(parsed).toString() : JSON.stringify(parsed);
    if (Buffer.byteLength(serialized) > 8192) throw Object.assign(new Error('Request exceeds 8 KB'), { status: 413 });
    return serialized;
  }
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (Buffer.byteLength(data) > 8192) {
      const error = new Error('Request exceeds 8 KB');
      error.status = 413;
      throw error;
    }
  }
  return data;
}
function secureCompare(a, b) {
  const left = Buffer.from(a || '');
  const right = Buffer.from(b || '');
  return left.length === right.length && timingSafeEqual(left, right);
}
function sign(payload) {
  return createHmac('sha256', accessCode).update('meridian-session-v1:' + payload).digest('hex');
}
function isSignedIn(req) {
  const cookie = /(?:^|;\s*)meridian_session=(\d{1,14}\.[a-f0-9]{64}\.[a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  if (!cookie) return false;
  const [expiry, nonce, signature] = cookie.split('.');
  return Number(expiry) > Date.now() && secureCompare(signature, sign(expiry + '.' + nonce));
}
function validRecord(record, module) {
  return record && typeof record.title === 'string' && record.title.trim().length >= 1 &&
    record.title.trim().length <= 100 && typeof record.detail === 'string' && record.detail.length <= 800 &&
    typeof record.workflow === 'string' && record.workflow.length <= 140 &&
    ['Open', 'In progress', 'Completed'].includes(record.status) &&
    (module !== 0 || !/[\u0000-\u001F]/.test(record.title));
}
module.exports = async function handler(req, res) {
  try {
    if (!accessCode || accessCode.length < 16) return json(res, 503, { error: 'Meridian access has not been configured.' });
    const cloud = Boolean(process.env.VERCEL);
    const host = req.headers.host;
    if (!cloud && host !== '127.0.0.1:' + port && host !== 'localhost:' + port) return json(res, 400, { error: 'Invalid host' });
    const origin = (cloud ? 'https://' : 'http://') + host;
    if (req.method === 'POST' && req.headers.origin && req.headers.origin !== origin) {
      return json(res, 403, { error: 'Request must originate in Meridian' });
    }
    const url = new URL(req.url, origin);
    const routes = { home: '/', login: '/login', records: '/api/records', audit: '/api/audit' };
    const route = url.pathname === '/api/meridian' ? routes[url.searchParams.get('__route')] : url.pathname;
    if (route === '/login' && req.method === 'POST') {
      const form = new URLSearchParams(await body(req));
      if (!secureCompare(form.get('code'), accessCode)) return send(res, 401, 'text/html; charset=utf-8', loginPage.replace('{{error}}', '<p role="alert">That access code did not match.</p>'));
      const value = (Date.now() + maxAge * 1000) + '.' + randomBytes(32).toString('hex');
      const token = value + '.' + sign(value);
      return send(res, 303, 'text/plain', '', { Location: '/', 'Set-Cookie': 'meridian_session=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + (cloud ? '; Secure' : '') });
    }
    if (route === '/' && req.method === 'GET') {
      return send(res, 200, 'text/html; charset=utf-8', isSignedIn(req) ? fs.readFileSync(dashboardPath) : loginPage.replace('{{error}}', ''));
    }
    if (!isSignedIn(req)) return json(res, 401, { error: 'Sign in to Meridian again.' });
    if (route === '/api/records' && req.method === 'GET') {
      const rows = await (await store()).all();
      const result = {};
      for (const { facility, module, ...record } of rows) (result[facility + '-' + module] ??= []).push(record);
      return json(res, 200, result);
    }
    if (route === '/api/audit' && req.method === 'GET') {
      return json(res, 200, await (await store()).events());
    }
    if (route === '/api/records' && req.method === 'POST') {
      let input;
      try { input = JSON.parse(await body(req)); } catch (error) { return json(res, error.status || 400, { error: 'Invalid request body.' }); }
      if (!input || typeof input !== 'object') return json(res, 400, { error: 'Invalid record.' });
      const { facility, module, record } = input;
      if (!Number.isInteger(facility) || facility < 0 || facility > 2 || !Number.isInteger(module) || module < 0 || module > 28 || !validRecord(record, module)) {
        return json(res, 400, { error: 'Invalid facility, module, or record.' });
      }
      const id = record.id || 'MRD-' + randomBytes(6).toString('hex').toUpperCase();
      const args = [record.title.trim(), record.workflow, record.detail, record.status];
      const version = record.id ? record.version : null;
      if (record.id && (!Number.isInteger(version) || version < 1)) return json(res, 400, { error: 'Invalid record version.' });
      const [title, workflow, detail, status] = args;
      const result = await (await store()).save({ facility, module, id, version, fields: { title, workflow, detail, status } });
      if (result.conflict) return json(res, 409, { error: 'This record changed or is missing. Reload and try again.' });
      if (result.duplicate) return json(res, 409, { error: 'A patient with this name already exists in this facility.' });
      return json(res, record.id ? 200 : 201, result.record);
    }
    return json(res, 404, { error: 'Not found' });
  } catch (error) {
    if (!error.status) console.error('Meridian request failed:', error.name);
    return json(res, error.status || 500, { error: error.status ? error.message : 'Meridian could not complete this request.' });
  }
};
