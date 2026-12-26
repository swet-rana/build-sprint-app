import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import worker,{proxyRequest} from '../cloudflare/src/worker.js';
import {allowedAuthReturn,googleReturnUrl,OLD_APP_ORIGIN,NEW_APP_ORIGIN} from '../src/auth-return.js';
import {fileSite} from '../src/http-site.js';
import {isAllowedOrigin} from '../convex/originRules.js';
const publicUrl='https://healthstats.in';
test('Worker forwards uploads, authorization and original bytes without following redirects or caching',async()=>{
 const form=new FormData();form.set('file',new Blob(['fictional original bytes'],{type:'application/pdf'}),'Fictional.pdf');
 let calls=0;const request=new Request(publicUrl+'/reports/upload',{method:'POST',headers:{Authorization:'Bearer fictional-test-only','X-Forwarded-Host':'evil.example'},body:form});
 const response=await proxyRequest(request,{},async(req,options)=>{calls++;assert.equal(req.url,OLD_APP_ORIGIN+'/reports/upload');assert.equal(req.headers.get('Authorization'),'Bearer fictional-test-only');assert.equal(req.headers.get('X-Forwarded-Host'),null);assert.equal((await req.formData()).get('file').name,'Fictional.pdf');assert.equal(options.cache,'no-store');assert.equal(options.redirect,'manual');assert.equal(options.cf,undefined);return new Response('fictional saved result',{headers:{'Cache-Control':'public, max-age=999999','Set-Cookie':'fictional=1'}});});
 assert.equal(calls,1);assert.equal(await response.text(),'fictional saved result');assert.match(response.headers.get('Cache-Control'),/no-store/);assert.equal(response.headers.get('Cloudflare-CDN-Cache-Control'),'no-store');
});
test('personal GETs, sign-in, errors, HTML and authenticated asset-shaped URLs never become cacheable',async()=>{
 for(const path of ['/reports/open','/evaluations/output?runId=fictional','/?code=fictional','/','/assets/private-0123456789abcdef.js']){
  const r=await proxyRequest(new Request(publicUrl+path,{headers:{Authorization:'Bearer fictional'}}),{},async()=>new Response('fictional',{headers:{'Cache-Control':'public, max-age=999','Content-Type':'application/javascript'}}));assert.match(r.headers.get('Cache-Control'),/no-store/);assert.equal(r.headers.get('CDN-Cache-Control'),'no-store');
 }
 const source=await readFile('cloudflare/src/worker.js','utf8');assert(!/caches\.|cacheTtl|console\.|\.json\(|\.text\(|\.arrayBuffer\(/.test(source),'Proxy must not store, log or parse response bodies');
 const config=JSON.parse(await readFile('cloudflare/wrangler.jsonc','utf8'));assert.equal(config.observability.enabled,false);assert.equal(config.cache.enabled,false);assert(!config.routes,'No live domain binding in prepared config');assert.equal(config.workers_dev,false);
});
test('only anonymous content-hashed public code may use the browser cache; edge always bypasses',async()=>{
 const r=await proxyRequest(new Request(publicUrl+'/assets/app-0123456789abcdef.js'),{},async()=>new Response('public app code',{headers:{'Content-Type':'application/javascript'}}));assert.match(r.headers.get('Cache-Control'),/immutable/);assert.equal(r.headers.get('Cloudflare-CDN-Cache-Control'),'no-store');
 const r2=await proxyRequest(new Request(publicUrl+'/reports/private-0123456789abcdef.js'),{},async()=>new Response('fictional private'));assert.match(r2.headers.get('Cache-Control'),/no-store/);
});
test('proxy is not an open forwarder and never redirects the old site',async()=>{
 for(const host of ['https://evil.example','https://healthstats.in.evil.example',OLD_APP_ORIGIN])assert.equal((await proxyRequest(new Request(host+'/'))).status,404);
 let target;await proxyRequest(new Request(publicUrl+'//evil.example/path'),{},async req=>{target=req.url;return new Response('ok');});assert.equal(new URL(target).origin,OLD_APP_ORIGIN);
 assert.equal((await proxyRequest(new Request(publicUrl+'/'),{UPSTREAM_ORIGIN:'https://evil.example'})).status,404);
 const r=await proxyRequest(new Request(publicUrl+'/api/auth/signin/google?redirectTo=fictional'));assert.equal(r.status,302);assert.equal(new URL(r.headers.get('Location')).origin,OLD_APP_ORIGIN);assert.match(r.headers.get('Cache-Control'),/no-store/);
});
test('Worker runtime context is not mistaken for the upstream fetch function',async()=>{
 const old=globalThis.fetch;globalThis.fetch=async()=>new Response('public page');try{const r=await worker.fetch(new Request(publicUrl+'/'),{},{});assert.equal(await r.text(),'public page');}finally{globalThis.fetch=old;}
});
test('Google returns to its starting origin and rejects other hosts without echoing input',()=>{
 for(const origin of [OLD_APP_ORIGIN,NEW_APP_ORIGIN])assert.equal(allowedAuthReturn(googleReturnUrl(new URL(origin))),origin+'/#profile');
 assert.equal(allowedAuthReturn('/#profile'),OLD_APP_ORIGIN+'/#profile');
 for(const value of ['https://healthstats.in.evil.example/','//evil.example/','https://healthstats.in@evil.example/','javascript:alert(1)','https://evil.example/','https://healthstats.in\\@evil.example/','https://healthstats.in\n.evil.example/','http://healthstats.in/'])assert.throws(()=>allowedAuthReturn(value),error=>error.message==='Sign-in return address is not allowed.');
 assert.equal(allowedAuthReturn('http://127.0.0.1:8787/#profile',{siteUrl:'http://127.0.0.1:8787',backendOrigin:'http://127.0.0.1:3221'}),'http://127.0.0.1:8787/#profile');
 assert.throws(()=>allowedAuthReturn('http://127.0.0.1:8787/#profile',{siteUrl:'http://127.0.0.1:8787',backendOrigin:OLD_APP_ORIGIN}));
});
test('new address uses same-origin file proxy while old endpoint and recovery notice stay distinct',async()=>{
 assert.equal(fileSite(OLD_APP_ORIGIN,new URL(NEW_APP_ORIGIN)),NEW_APP_ORIGIN);assert.equal(fileSite(OLD_APP_ORIGIN,new URL(OLD_APP_ORIGIN)),OLD_APP_ORIGIN);
 assert.equal(isAllowedOrigin(NEW_APP_ORIGIN,OLD_APP_ORIGIN),true);assert.equal(isAllowedOrigin('https://healthstats.in.evil.example',OLD_APP_ORIGIN),false);
 const {recoveryLocation}=await import('../src/guest-recovery-data.js');assert.equal(recoveryLocation(new URL(NEW_APP_ORIGIN)),'new');assert.equal(recoveryLocation(new URL(OLD_APP_ORIGIN)),'old');
});

test('plain HTTP upgrades only to HTTPS on the same app hostname',async()=>{
 const r=await proxyRequest(new Request('http://healthstats.in/reports?view=1'));assert.equal(r.status,308);assert.equal(r.headers.get('Location'),'https://healthstats.in/reports?view=1');assert.match(r.headers.get('Cache-Control'),/no-store/);
});
