'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, timingSafeEqual } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const port = Number(process.env.MERIDIAN_PORT || 4178);
const accessCode = process.env.MERIDIAN_DEMO_CODE || randomBytes(6).toString('base64url');
const db = new DatabaseSync(process.env.MERIDIAN_DB || path.join(__dirname, 'meridian-demo.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS records (
    facility INTEGER NOT NULL, module INTEGER NOT NULL, id TEXT NOT NULL,
    title TEXT NOT NULL, workflow TEXT NOT NULL, detail TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('Open','In progress','Completed')),
    version INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY(facility,module,id)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS unique_patient_name
    ON records(facility,lower(title)) WHERE module=0;
  CREATE TABLE IF NOT EXISTS audit (
    seq INTEGER PRIMARY KEY, timestamp TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    action TEXT NOT NULL, facility INTEGER NOT NULL, module INTEGER NOT NULL, record_id TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY);
`);
const dashboardPath = path.join(__dirname, 'index.html');
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8'));
if (!db.prepare("SELECT 1 FROM meta WHERE key='fixtures'").get()) {
  const insert = db.prepare('INSERT INTO records(facility,module,id,title,workflow,detail,status) VALUES(?,?,?,?,?,?,?)');
  db.exec('BEGIN');
  try {
    for (const row of seed) insert.run(...row);
    db.prepare("INSERT INTO meta(key) VALUES('fixtures')").run();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
const sessions = new Map();
const maxAge = 8 * 60 * 60;
const loginPage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in · Meridian HMS</title><style>
*{box-sizing:border-box}body{margin:0;display:grid;place-items:center;min-height:100vh;background:radial-gradient(at top right,#3b766c,#122d35 60%);color:#173538;font:16px system-ui;padding:20px}main{width:min(100%,430px);padding:32px;background:#f7fcfa;border-radius:20px}h1{font-size:38px;letter-spacing:-.06em;margin:16px 0 7px}p{line-height:1.5;color:#436365}label{display:block;font-weight:700}input,button{border-radius:8px;width:100%;padding:12px;margin:6px 0 10px;font:inherit}input{border:1px solid #77a499}button{background:#146b5e;border:0;color:#fff;font-weight:700;cursor:pointer}a{color:#146b5e}strong{background:#c8f0df;padding:6px 11px;border-radius:7px}</style><main><strong>✚ Meridian</strong><h1>Hospital workspace</h1><p>Sign in with the demo access code shown in the Meridian server window.</p>{{error}}<form action="/login" method="post"><label for="code">Demo access code</label><input id="code" name="code" type="password" required autocomplete="current-password"><button>Open workspace</button></form><p>Client demonstration · fictional records</p></main></html>`;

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
function isSignedIn(req) {
  const cookie = /(?:^|;\s*)meridian_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  if (!cookie) return false;
  const until = sessions.get(cookie);
  if (until > Date.now()) return true;
  sessions.delete(cookie);
  return false;
}
function codeMatches(input) {
  const a = Buffer.from(input || '');
  const b = Buffer.from(accessCode);
  return a.length === b.length && timingSafeEqual(a, b);
}
function validRecord(record, module) {
  return record && typeof record.title === 'string' && record.title.trim().length >= 1 &&
    record.title.trim().length <= 100 && typeof record.detail === 'string' && record.detail.length <= 800 &&
    typeof record.workflow === 'string' && record.workflow.length <= 140 &&
    ['Open', 'In progress', 'Completed'].includes(record.status) &&
    (module !== 0 || !/[\u0000-\u001F]/.test(record.title));
}
const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host;
    if (host !== '127.0.0.1:' + port && host !== 'localhost:' + port) return json(res, 400, { error: 'Invalid host' });
    if (req.method === 'POST' && req.headers.origin && req.headers.origin !== 'http://' + host) {
      return json(res, 403, { error: 'Request must originate in Meridian' });
    }
    const url = new URL(req.url, 'http://' + host);
    if (url.pathname === '/login' && req.method === 'POST') {
      const form = new URLSearchParams(await body(req));
      if (!codeMatches(form.get('code'))) return send(res, 401, 'text/html; charset=utf-8', loginPage.replace('{{error}}', '<p role="alert">That access code did not match.</p>'));
      for (const [token, expires] of sessions) if (expires <= Date.now()) sessions.delete(token);
      const token = randomBytes(32).toString('hex');
      sessions.set(token, Date.now() + maxAge * 1000);
      return send(res, 303, 'text/plain', '', { Location: '/', 'Set-Cookie': 'meridian_session=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge });
    }
    if (url.pathname === '/' && req.method === 'GET') {
      return send(res, 200, 'text/html; charset=utf-8', isSignedIn(req) ? fs.readFileSync(dashboardPath) : loginPage.replace('{{error}}', ''));
    }
    if (!isSignedIn(req)) return json(res, 401, { error: 'Sign in to Meridian again.' });
    if (url.pathname === '/api/records' && req.method === 'GET') {
      const rows = db.prepare('SELECT * FROM records ORDER BY rowid DESC').all();
      const result = {};
      for (const { facility, module, ...record } of rows) (result[facility + '-' + module] ??= []).push(record);
      return json(res, 200, result);
    }
    if (url.pathname === '/api/audit' && req.method === 'GET') {
      return json(res, 200, db.prepare('SELECT timestamp,action,facility,module,record_id FROM audit ORDER BY seq DESC LIMIT 100').all());
    }
    if (url.pathname === '/api/records' && req.method === 'POST') {
      let input;
      try { input = JSON.parse(await body(req)); } catch (error) { return json(res, error.status || 400, { error: 'Invalid request body.' }); }
      if (!input || typeof input !== 'object') return json(res, 400, { error: 'Invalid record.' });
      const { facility, module, record } = input;
      if (!Number.isInteger(facility) || facility < 0 || facility > 2 || !Number.isInteger(module) || module < 0 || module > 28 || !validRecord(record, module)) {
        return json(res, 400, { error: 'Invalid facility, module, or record.' });
      }
      const id = record.id || 'MRD-' + randomBytes(6).toString('hex').toUpperCase();
      const args = [record.title.trim(), record.workflow, record.detail, record.status];
      db.exec('BEGIN IMMEDIATE');
      try {
        if (record.id) {
          const update = db.prepare('UPDATE records SET title=?,workflow=?,detail=?,status=?,version=version+1 WHERE facility=? AND module=? AND id=? AND version=?');
          if (!update.run(...args, facility, module, id, record.version ?? -1).changes) {
            db.exec('ROLLBACK');
            return json(res, 409, { error: 'This record changed or is missing. Reload and try again.' });
          }
        } else {
          db.prepare('INSERT INTO records(title,workflow,detail,status,facility,module,id) VALUES(?,?,?,?,?,?,?)').run(...args, facility, module, id);
        }
        db.prepare('INSERT INTO audit(action,facility,module,record_id) VALUES(?,?,?,?)').run(record.id ? 'Updated' : 'Created', facility, module, id);
        const saved = db.prepare('SELECT id,title,workflow,detail,status,version FROM records WHERE facility=? AND module=? AND id=?').get(facility,module,id);
        db.exec('COMMIT');
        return json(res, record.id ? 200 : 201, saved);
      } catch (error) {
        db.exec('ROLLBACK');
        if (error.errcode === 2067) return json(res, 409, { error: 'A patient with this name already exists in this demo facility.' });
        throw error;
      }
    }
    return json(res, 404, { error: 'Not found' });
  } catch (error) {
    if (!error.status) console.error(error.message);
    return json(res, error.status || 500, { error: error.status ? error.message : 'Meridian could not complete this request.' });
  }
});
server.listen(port, '127.0.0.1', () => {
  console.log('Meridian Demo: http://127.0.0.1:' + port + '/');
  console.log('Demo access code: ' + accessCode);
});
