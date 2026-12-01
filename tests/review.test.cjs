// Dependency-free unit/static checks. External Vue, Axios, Express and MongoDB
// dependencies are substituted here; run live-smoke.cjs for real HTTP checks.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const { HttpError, errorHandler } = require('../backend/middleware/errorHandler');
function response() {
  return { statusCode: 200, status(n) { this.statusCode = n; return this; }, json(body) { this.body = body; return this; }, send(body) { this.body = body; return this; } };
}
function checkError(err, status, message) {
  const res = response();
  errorHandler(err, {}, res, () => assert.fail('unexpected next'));
  assert.equal(res.statusCode, status);
  assert.deepEqual(res.body, { error: message });
}
test('B2: explicit errors preserve status and safe message', () => {
  for (const [status, message] of [[400,'Bad input'],[401,'Invalid token'],[403,'Forbidden'],[404,'Client not found']]) checkError(new HttpError(status,message),status,message);
});
test('B2: database validation and malformed JSON are safe 400s', () => {
  for (const name of ['ValidationError','CastError','StrictModeError']) checkError(Object.assign(new Error('private detail'),{name}),400,'Invalid request data');
  checkError(Object.assign(new Error('private detail'),{type:'entity.parse.failed'}),400,'Invalid JSON request body');
  checkError(Object.assign(new Error('private detail'),{code:11000}),400,'A record with these values already exists');
});
test('B2: unexpected errors never expose internal details', (t) => {
  t.mock.method(console,'error',()=>{});
  checkError(Object.assign(new Error('private connection detail'),{statusCode:400}),500,'Internal server error');
  checkError(new Error('private database details'),500,'Internal server error');
});
test('B2: already-sent responses delegate to Express', () => {
  const err = new Error('failure'); let called;
  errorHandler(err, {}, {headersSent:true}, e=>{called=e;}); assert.equal(called,err);
});
function loadRoutes(file, models) {
  const routes = {};
  const router = Object.fromEntries(['get','post','put','delete'].map(method=>[method,(url,...handlers)=>{routes[method+' '+url]=handlers.at(-1);} ]));
  const module = {exports:{}};
  const deps = {'express':{Router:()=>router}, '../middleware/errorHandler':{HttpError}, '../auth/authMiddleWare':{requireAuth(){},requireRole:()=>()=>{}}, '../auth/orgMiddleWare':require('../backend/auth/orgMiddleWare'), '../models/models':models, 'mongoose':{}};
  vm.runInNewContext(read(file),{module,require:(id)=>{if(!(id in deps))throw new Error(id);return deps[id];}});
  return routes;
}
test('B2/F1: client read not found and database failure reach central handler', async () => {
  const routes = loadRoutes('backend/routes/clients.js',{clients:{findOne:(filter,cb)=>cb(null,null),find:async()=>{throw new Error('private detail');}}});
  const req={user:{orgId:'org'},params:{id:'id'}};
  let err; const next=e=>{err=e;};
  routes['get /id/:id'](req,response(),next); checkError(err,404,'Client not found');
  await routes['get /'](req,response(),next);
  assert.equal(err.message,'private detail');
});
test('F1: service search uses service org field', async () => {
  let filter;
  const routes=loadRoutes('backend/routes/services.js',{services:{find:async f=>{filter=f;return [];}}});
  await routes['get /search']({user:{orgId:'tenant'},query:{searchBy:'name',name:'test'}},response(),e=>{throw e;});
  assert.equal(filter.org,'tenant'); assert.equal(filter.orgs,undefined);
});
test('F2: composable success, failure, retry and loading state', async () => {
  const code=read('frontend/src/composables/useApi.js').replace("import { ref } from 'vue'",'').replace('export function','function');
  const {useApi}=vm.runInNewContext(code+'\n;({useApi})',{ref:value=>({value})});
  let fail=false; const state=useApi(async()=>{if(fail)throw new Error('Unable to reach the server');return ['row'];});
  assert.equal(state.data.value,null); assert.equal(state.loading.value,false);
  const first=state.execute(); assert.equal(state.loading.value,true); await first; assert.equal(state.data.value[0],'row');
  fail=true; await state.execute(); assert.equal(state.error.value,'Unable to reach the server'); assert.equal(state.data.value,null); assert.equal(state.loading.value,false);
  fail=false; await state.execute(); assert.equal(state.error.value,null); assert.equal(state.data.value[0],'row');
});
test('F2: one interceptor normalizes failures and clears a 401 session', async () => {
  let reject, count=0, cleared=0, handler=0;
  const client={defaults:{headers:{common:{}}},interceptors:{response:{use:(_ok,fail)=>{count++;reject=fail;}}}};
  const code=read('frontend/src/api/api.js').replace("import axios from 'axios'",'').replace('import.meta.env.VITE_ROOT_API',"'http://localhost:3000'").replace(/export (async )?function/g,'$1function');
  const api=vm.runInNewContext(code+'\n;({setAuthHeader,setUnauthorizedHandler})',{axios:{create:()=>client},localStorage:{removeItem:key=>{assert.equal(key,'authToken');cleared++;}}});
  api.setAuthHeader('test-token'); api.setUnauthorizedHandler(()=>handler++);
  assert.equal(count,1);
  await assert.rejects(reject({}),{message:'Unable to reach the server'});
  await assert.rejects(reject({response:{status:400,data:{error:'Invalid request data'}}}),{message:'Invalid request data'});
  await assert.rejects(reject({response:{status:401,data:{error:'Token is not valid'}}}),{message:'Token is not valid'});
  assert.equal(cleared,1);assert.equal(handler,1);assert.equal(client.defaults.headers.common.Authorization,undefined);
});
test('F1/F2/D2: Vue migration, shared request state and configured production preview', () => {
  function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);}
  const files=walk(path.join(root,'frontend/src')).filter(p=>p.endsWith('.vue'));
  assert.equal(files.length,15);
  for(const file of files){const source=fs.readFileSync(file,'utf8');assert.match(source,/<script setup>/);assert.doesNotMatch(source,/export default\s*\{/);}
  for(const name of ['findclient','findevents','findservice','home']) assert.match(read(`frontend/src/views/${name}.vue`),/useApi\(/);
  assert.match(read('frontend/vite.config.mjs'),/preview:\s*\{ port: 5173, strictPort: true \}/);
  assert.match(read('netlify.toml'),/to = "\/index.html"/);
});
