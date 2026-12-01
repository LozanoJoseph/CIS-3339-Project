// Read-only smoke checks against the running course API and production preview.
// No database mutations or credential/token output. Run from the repository root.
const assert = require('node:assert/strict');
const path = require('node:path');
const dotenv = require('../backend/node_modules/dotenv');
const config = dotenv.config({path:path.join(__dirname,'../backend/.env')}).parsed || {};
const api = process.env.SMOKE_API || `http://localhost:${config.PORT || 3000}`;
const frontend = process.env.SMOKE_FRONTEND || 'http://localhost:5173';
async function request(route, options={}) {
  return fetch(api+route,{...options,signal:AbortSignal.timeout(10000)});
}
async function expectError(route,status,options={}) {
  const r=await request(route,options); assert.equal(r.status,status,route);
  const body=await r.json(); assert.deepEqual(Object.keys(body),['error']); assert.equal(typeof body.error,'string');
}
async function login(username,password){
  const r=await request('/users/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
  assert.equal(r.status,200,'demo login');const body=await r.json();assert.equal(typeof body.token,'string');return {Authorization:`Bearer ${body.token}`};
}
async function run(){
  const health=await request('/health');assert.equal(health.status,200);assert.equal((await health.json()).database,'connected');console.log('PASS public health and MongoDB connectivity');
  const preflight=await request('/clients',{method:'OPTIONS',headers:{Origin:frontend,'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization'}});
  assert.ok(preflight.ok);assert.equal(preflight.headers.get('access-control-allow-origin'),frontend);
  const other=await request('/health',{headers:{Origin:'https://unapproved.example'}});assert.notEqual(other.headers.get('access-control-allow-origin'),'https://unapproved.example');console.log('PASS configured CORS origin; unrelated origin not allowed');
  await expectError('/clients',401);await expectError('/clients',401,{headers:{Authorization:'Bearer invalid'}});
  await expectError('/users/login',400,{method:'POST',headers:{'Content-Type':'application/json'},body:'{bad json'});
  const viewer=await login(config.SEED_VIEWER_USERNAME,config.SEED_VIEWER_PASSWORD);
  const editor=await login(config.SEED_EDITOR_USERNAME,config.SEED_EDITOR_PASSWORD);
  await expectError('/services',403,{method:'POST',headers:{...viewer,'Content-Type':'application/json'},body:'{}'});console.log('PASS demo accounts, missing/invalid JWT, malformed JSON and viewer denial');
  await expectError('/clients/id/not-an-object-id',400,{headers:editor});
  await expectError('/clients/search?searchBy=invalid',400,{headers:editor});
  // Generate a valid but virtually certain nonexistent ObjectId.
  const missing=require('node:crypto').randomBytes(12).toString('hex');
  await expectError('/clients/id/'+missing,404,{headers:editor});await expectError('/not-a-real-route',404);console.log('PASS consistent 400 and 404 errors');
  let clientId;
  for(const route of ['/clients','/events','/services','/events/attendance','/clients/byzip','/services/search?searchBy=name&name=']){
    const r=await request(route,{headers:{...editor,Origin:frontend}});assert.equal(r.status,200,route);assert.equal(r.headers.get('access-control-allow-origin'),frontend);const data=await r.json();assert.ok(Array.isArray(data),route);
    if(route==='/clients'){assert.ok(data.length,'seed client missing');clientId=data[0]._id;}
    if(route==='/events'||route==='/services')assert.ok(data.length,'seed data missing: '+route);
  }
  console.log('PASS client/event/service/dashboard reads and service search');
  for(const route of ['/','/clientdetails/'+clientId]){
    const r=await fetch(frontend+route,{signal:AbortSignal.timeout(10000)});assert.equal(r.status,200,route);const html=await r.text();assert.match(html,/\/assets\/[^"']+\.js/,'Expected built assets, not Vite dev server');assert.doesNotMatch(html,/@vite\/client/);
  }
  console.log('PASS production HTML and nested-route fallback');
}
run().catch(e=>{console.error('FAIL:',e.message);process.exitCode=1;});
