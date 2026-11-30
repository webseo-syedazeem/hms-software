'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

test('dashboard exposes one menu with every module', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const menu = html.match(/<nav id="mainMenu"[\s\S]*?<\/nav>/)?.[0];
  assert.ok(menu);
  assert.equal((menu.match(/data-page="\d+"/g) || []).length, 31);
  assert.doesNotMatch(html, />\s*(All )?Workspaces\s*</i);
  assert.match(html, /prefers-reduced-motion/);
});

test('access, record changes, and audit events work over HTTP', async t => {
  const port = Number(process.env.MERIDIAN_TEST_PORT || 4189);
  const server = spawn(process.execPath, ['server.cjs'], {
    cwd: root,
    env: { ...process.env, MERIDIAN_PORT: String(port), MERIDIAN_DB: ':memory:', MERIDIAN_ACCESS_CODE: 'test-only-code-12345' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(() => server.kill());
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Server did not start')), 5000);
    server.once('error', error => { clearTimeout(timer); reject(error); });
    server.once('exit', code => { clearTimeout(timer); reject(Error('Server exited: ' + code)); });
    server.stdout.on('data', chunk => {
      if (chunk.toString().includes('Meridian HMS:')) { clearTimeout(timer); resolve(); }
    });
  });
  const base = 'http://127.0.0.1:' + port;
  assert.equal((await fetch(base + '/api/records')).status, 401);
  const login = await fetch(base + '/login', {
    method: 'POST', redirect: 'manual', body: new URLSearchParams({ code: 'test-only-code-12345' })
  });
  assert.equal(login.status, 303);
  const Cookie = login.headers.get('set-cookie').split(';')[0];
  assert.deepEqual(await (await fetch(base + '/api/records', { headers: { Cookie } })).json(), {});
  const post = record => fetch(base + '/api/records', {
    method: 'POST', headers: { Cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ facility: 0, module: 0, record })
  });
  const fixture = { title: 'Test Fixture Patient', detail: 'Fictional test record', workflow: 'Online & Front Desk Patient Registration', status: 'Open' };
  const created = await post(fixture);
  assert.equal(created.status, 201);
  const saved = await created.json();
  assert.equal((await post(fixture)).status, 409);
  assert.equal((await post({ ...saved, status: 'Completed' })).status, 200);
  assert.equal((await post({ ...saved, status: 'Open' })).status, 409);
  const audit = await (await fetch(base + '/api/audit', { headers: { Cookie } })).json();
  assert.deepEqual(audit.map(({ action }) => action), ['Updated', 'Created']);
});

test('Vercel handler issues secure sessions and refuses a missing Atlas configuration', async () => {
  const childCode = `
    const assert=require('node:assert/strict');
    const handler=require('./api/meridian.js');
    const req=(url,method,body,cookie)=>({url,method,body,headers:{host:'meridian.example',cookie,'content-type':'application/x-www-form-urlencoded'}});
    async function call(request){
      const result={};
      await handler(request,{writeHead(status,headers){Object.assign(result,{status,headers});},end(body){result.body=body;}});
      return result;
    }
    (async()=>{
      const login=await call(req('/api/meridian?__route=login','POST',{code:'test-only-code-12345'}));
      assert.equal(login.status,303);
      assert.match(login.headers['Set-Cookie'],/HttpOnly; SameSite=Strict; Max-Age=28800; Secure/);
      const cookie=login.headers['Set-Cookie'].split(';')[0];
      const home=await call(req('/api/meridian?__route=home','GET',undefined,cookie));
      assert.equal(home.status,200);
      const data=await call(req('/api/meridian?__route=records','GET',undefined,cookie));
      assert.equal(data.status,503);
    })().catch(error=>{console.error(error);process.exitCode=1;});
  `;
  await new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['-e',childCode],{cwd:root,env:{...process.env,VERCEL:'1',MONGODB_URI:'',MERIDIAN_ACCESS_CODE:'test-only-code-12345'},stdio:['ignore','pipe','pipe']});
    let errors='';
    child.stderr.on('data',data=>{errors+=data;});
    child.once('error',reject);
    child.once('close',code=>code===0?resolve():reject(Error(errors||'Adapter test failed')));
  });
});
