import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';import {JSDOM} from 'jsdom';
import {installAllowed,installMetadata,registerInstallWorker} from '../src/install-app.js';
const template=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
function worker(){
 const handlers={},stored=new Map(),writes=[],network=[],privateData=new Map([['report','fictional private data']]);
 const assets=['/assets/app-1234567890abcdef.js','/assets/app-1234567890abcdef.css','/fonts/lato-latin-400-normal.woff2','/typography.css'];
 const context={URL,Request,Response,Promise,Set,self:{location:{origin:'https://healthstats.in'},addEventListener:(n,f)=>handlers[n]=f,skipWaiting:async()=>{},clients:{claim:async()=>{}},registration:{unregister:async()=>{}}},caches:{open:async()=>({match:async k=>stored.get(k),put:async(k,v)=>{writes.push(k);stored.set(k,v);}}),keys:async()=>['healthstats-code-old','unrelated-cache'],delete:async k=>{writes.push('delete:'+k);return true;}},fetch:async r=>{network.push(r);return new Response('fictional public code',{headers:{'content-type':r.url.endsWith('.css')?'text/css':r.url.endsWith('.woff2')?'font/woff2':'text/javascript'}});}};
 vm.runInNewContext(template.replace('/* BUILD_ASSETS */ []',JSON.stringify(assets)).replace('BUILD_VERSION','fictional-v2'),context);
 async function fetch(url,{method='GET',headers={},navigate=false}={}){let response;const request=new Request(url,{method,headers});if(navigate)Object.defineProperty(request,'mode',{value:'navigate'});handlers.fetch({request,respondWith:r=>response=r});return await response;}
 return {context,handlers,writes,stored,network,privateData,fetch};
}
test('service worker never intercepts or stores reports, summaries, sign-in or Convex data',async()=>{
 const h=worker();for(const path of ['/','/#profile','/reports/open','/reports/upload','/evaluations/output','/evaluations/scan','/summary','/api/auth/signin','/assets/private-result.json','/images/fictional-scan.png','/assets/app-1234567890abcdef.js?code=fictional'])assert.equal(await h.fetch('https://healthstats.in'+path),undefined);
 for(const url of ['https://fictional.convex.cloud/api/query','https://fictional.convex.site/reports/open','https://cdn.jsdelivr.net/fictional.js'])assert.equal(await h.fetch(url),undefined);
 await h.fetch('https://healthstats.in/reports/upload',{method:'POST'});for(const headers of [{Authorization:'Bearer fictional'},{Cookie:'fictional=1'}])await h.fetch('https://healthstats.in/assets/app-1234567890abcdef.js',{headers});await h.fetch('https://healthstats.in/assets/app-1234567890abcdef.js',{navigate:true});assert.equal(h.writes.length,0);assert.equal(h.network.length,0);
});
test('worker caches only its exact public code/style/font list and strips request credentials and extra headers',async()=>{
 const h=worker();for(const path of ['/assets/app-1234567890abcdef.js','/assets/app-1234567890abcdef.css','/fonts/lato-latin-400-normal.woff2','/typography.css'])assert(await h.fetch('https://healthstats.in'+path,{headers:{'X-Fictional-Private':'must-not-forward'}}));
 assert.equal(h.writes.length,4);assert(h.network.every(r=>r.credentials==='omit'&&!r.headers.has('X-Fictional-Private')));
});
test('JSON, private, no-store, error and redirected responses at public paths are never cached',async()=>{
 const h=worker();for(const [status,type,control,redirected] of [[200,'application/json','',false],[200,'text/javascript','private',false],[200,'text/javascript','no-store',false],[404,'text/javascript','',false],[200,'text/javascript','',true]]){
  h.context.fetch=async()=>{const r=new Response('fictional',{status,headers:{'Content-Type':type,'Cache-Control':control}});if(redirected)Object.defineProperty(r,'redirected',{value:true});return r;};await h.fetch('https://healthstats.in/assets/app-1234567890abcdef.js');
 }assert.equal(h.writes.length,0);
});
test('updates wait for approval and remove only old app-code caches when activated',async()=>{
 const h=worker();let skipped=0,claimed=0;h.context.self.skipWaiting=async()=>{skipped++;};h.context.self.clients.claim=async()=>{claimed++;};let pending;h.handlers.install({waitUntil:p=>pending=p});await pending;assert.equal(skipped,0);
 h.handlers.message({data:{type:'HEALTHSTATS_ACTIVATE_UPDATE'}});assert.equal(skipped,1);h.handlers.activate({waitUntil:p=>pending=p});await pending;assert.equal(claimed,1);assert.deepEqual(h.writes,['delete:healthstats-code-old']);assert.equal(h.privateData.size,1);
});
test('standalone manifest keeps the app root and correctly sized logo icons, including Apple touch icon',async()=>{
 const m=JSON.parse(await readFile('public/manifest.webmanifest','utf8'));assert.equal(m.name,'HealthStats');assert.equal(m.id,'/');assert.equal(m.start_url,'/');assert.equal(m.scope,'/');assert.equal(m.display,'standalone');assert.equal(m.launch_handler.client_mode,'navigate-existing');
 for(const icon of m.icons){const [size]=icon.sizes.split('x').map(Number),png=await readFile('public'+icon.src);assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);}
 const apple=await readFile('public/app-icons/apple-touch-565a57e077838a95.png');assert.equal(apple.readUInt32BE(16),180);
});
function page(origin){const dom=new JSDOM('<html><head></head><body></body></html>',{url:origin});Object.defineProperty(dom.window.document,'readyState',{value:'complete'});Object.defineProperty(dom.window.document,'visibilityState',{value:'visible'});const service=new dom.window.EventTarget();service.controller=null;let updates=0,reloads=0,interval;
 const registration=new dom.window.EventTarget();registration.active=null;registration.installing=null;registration.waiting=null;registration.update=async()=>{updates++;};service.register=async(...args)=>{service.args=args;return registration;};
 const target={location:{origin,reload:()=>{reloads++;}},isSecureContext:true,document:dom.window.document,navigator:{serviceWorker:service},setInterval:f=>{interval=f;}};
 return {dom,target,service,registration,counts:()=>({updates,reloads}),tick:()=>interval()};}
test('install metadata and registration appear only on healthstats.in; old guests keep a normal website',async()=>{
 for(const origin of ['https://zealous-kiwi-423.convex.site','https://www.healthstats.in','http://healthstats.in','http://localhost:5194']){const h=page(origin);assert.equal(installAllowed(h.target),false);assert.equal(await registerInstallWorker(h.target),null);assert.equal(h.target.document.querySelector('link[rel=manifest]'),null);assert.equal(h.service.args,undefined);h.dom.window.close();}
 const h=page('https://healthstats.in');assert.equal(installMetadata(h.target),true);await registerInstallWorker(h.target);assert(h.target.document.querySelector('link[rel=manifest]'));assert(h.target.document.querySelector('meta[name=apple-mobile-web-app-capable]'));assert.deepEqual(h.service.args,['/sw.js',{scope:'/',updateViaCache:'none'}]);h.target.document.dispatchEvent(new h.dom.window.Event('visibilitychange'));await h.tick();assert.equal(h.counts().updates,3);h.dom.window.close();
 const html=await readFile('index.html','utf8');assert(!/rel="manifest"|apple-mobile-web-app-capable/.test(html),'Shared HTML must not advertise installation to old-site guests');
});
test('available updates display a choice and never reload a busy app until the person accepts',async()=>{
 const h=page('https://healthstats.in');h.service.controller={};let message;h.registration.waiting={postMessage:m=>message=m};await registerInstallWorker(h.target);const button=h.target.document.querySelector('#healthstats-update-notice button');assert(button);h.service.dispatchEvent(new h.dom.window.Event('controllerchange'));assert.equal(h.counts().reloads,0);button.click();assert.equal(message.type,'HEALTHSTATS_ACTIVATE_UPDATE');h.service.dispatchEvent(new h.dom.window.Event('controllerchange'));assert.equal(h.counts().reloads,1);h.dom.window.close();
});
test('unavailable caches never block app-code networking or worker activation',async()=>{
 const h=worker();h.context.caches.open=async()=>{throw Error('fictional unavailable');};assert.equal((await h.fetch('https://healthstats.in/assets/app-1234567890abcdef.js')).status,200);h.context.caches.keys=async()=>{throw Error('fictional unavailable');};let claimed=false;h.context.self.clients.claim=async()=>{claimed=true;};let pending;h.handlers.activate({waitUntil:p=>pending=p});await pending;assert(claimed);
});
test('rollback worker unregisters and clears only public-code caches, leaving private browser state untouched',async()=>{
 const h=worker(),source=await readFile('scripts/retire-install-worker.js','utf8');let retired=0;h.context.self.registration.unregister=async()=>{retired++;};vm.runInNewContext(source,h.context);let pending;h.handlers.install({waitUntil:p=>pending=p});await pending;h.handlers.activate({waitUntil:p=>pending=p});await pending;assert.equal(retired,1);assert.deepEqual(h.writes,['delete:healthstats-code-old']);assert.equal(h.privateData.size,1);assert(!/localStorage|indexedDB|fetch\(/.test(source));
});
test('Google return target stays inside the installed app scope without changing the existing auth flow',async()=>{
 const {googleReturnUrl,allowedAuthReturn}=await import('../src/auth-return.js');const result=googleReturnUrl(new URL('https://healthstats.in'));assert.equal(result,'https://healthstats.in/#profile');assert.equal(allowedAuthReturn(result),result);const m=JSON.parse(await readFile('public/manifest.webmanifest','utf8'));assert(new URL(result).pathname.startsWith(m.scope));
});
