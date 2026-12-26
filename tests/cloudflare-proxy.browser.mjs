import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes,createHash} from 'node:crypto';
export async function checkLocalProxy(browser,{origin='http://127.0.0.1:8787'}={}){
 if(new URL(origin).hostname!=='127.0.0.1')throw Error('Local fictional test only');
 const pdf=await readFile(new URL('./fixtures/sample-blood-report.pdf',import.meta.url)),password=randomBytes(24).toString('base64url'),emailA=`proxy-a-${Date.now()}@example.invalid`,emailB=`proxy-b-${Date.now()}@example.invalid`;
 const contexts=[],privateResponses=[];
 async function setup(address=origin){const context=await browser.newContext({viewport:{width:390,height:844}});contexts.push(context);
  await context.route('**/*',route=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
  await context.addInitScript(()=>localStorage.setItem('healthstats-home-explainer-v1','complete'));const page=await context.newPage();
  page.on('response',r=>{const u=new URL(r.url());if(u.origin===origin&&/^\/reports\/(open|upload)$/.test(u.pathname))privateResponses.push(r);});
  const response=await page.goto(address+'/#profile',{waitUntil:'networkidle'});assert.equal(response.status(),200);assert.equal(new URL(page.url()).origin,address);return page;
 }
 async function login(page,email,signup){if(!signup)await page.locator('.profile-actions').getByRole('button',{name:'Sign in',exact:true}).click();
  if(signup){await page.getByLabel('Name',{exact:true}).fill('Fictional proxy test');await page.getByLabel('Confirm password',{exact:true}).fill(password);}
  await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.locator('.profile-form').getByRole('button',{name:signup?'Create account':'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Sign out',exact:true}).waitFor({timeout:20000});await page.waitForFunction(async()=>{const {signedInOwner}=await import('/src/auth-client.js');return !!signedInOwner();});
 }
 async function fetchOriginal(page,{reportId,sessionKey},authenticated=true){return page.evaluate(async({reportId,sessionKey,authenticated})=>{
  const {authHeaders}=await import('/src/auth-client.js');const r=await fetch('/reports/open',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',...(authenticated?authHeaders():{})},body:JSON.stringify({reportId,sessionKey})});
  const buffer=await r.arrayBuffer();return {status:r.status,cache:r.headers.get('Cache-Control'),hash:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))).map(x=>x.toString(16).padStart(2,'0')).join('')};
 },{reportId,sessionKey,authenticated});}
 try{
  const a=await setup();await login(a,emailA,true);await a.getByRole('button',{name:'Reports',exact:true}).click();await a.locator('#show-upload').click();await a.locator('#report-files').setInputFiles({name:'Fictional proxy report.pdf',mimeType:'application/pdf',buffer:pdf});await a.locator('#upload-submit').click();await a.getByText('1 report uploaded.',{exact:false}).waitFor();
  const reportId=await a.locator('.report-open').getAttribute('data-report-id'),sessionKey=await a.evaluate(()=>localStorage.getItem('health-history-upload-session')),ref={reportId,sessionKey};
  const original=await fetchOriginal(a,ref);assert.equal(original.status,200);assert.equal(original.hash,createHash('sha256').update(pdf).digest('hex'));assert.match(original.cache,/no-store/);
  await a.reload({waitUntil:'networkidle'});await a.getByRole('button',{name:'Reports',exact:true}).click();await a.locator('.report-open').click();await a.locator('.original-viewer canvas').waitFor({state:'visible'});await a.getByRole('button',{name:'Back to HealthStats',exact:true}).first().click();
  console.log('PASS local Worker: sign-up, upload, refresh and original PDF opening; server bytes match the fictional original.');
  await a.getByRole('button',{name:'Profile',exact:true}).click();await a.getByRole('button',{name:'Sign out',exact:true}).click();await a.getByRole('button',{name:'Create account',exact:true}).waitFor();assert.equal((await fetchOriginal(a,ref,false)).status,404);
  const c=await setup();await login(c,emailA,false);await c.getByRole('button',{name:'Reports',exact:true}).click();await c.locator('.report-open').click();await c.locator('.original-viewer canvas').waitFor({state:'visible'});
  await c.screenshot({path:'/tmp/healthstats-proxy-local-phone.png'});
  console.log('PASS local Worker: sign-out denies original access; fresh-browser email sign-in opens the saved report.');
  const b=await setup();await login(b,emailB,true);const denied=await fetchOriginal(b,ref);assert.equal(denied.status,404);assert.match(denied.cache,/no-store/);
  for(const r of privateResponses){assert.match((await r.allHeaders())['cache-control'],/no-store/);assert.equal((await r.allHeaders())['cloudflare-cdn-cache-control'],'no-store');}
  assert(privateResponses.some(r=>new URL(r.url()).pathname==='/reports/upload'&&r.status()===201));assert(privateResponses.some(r=>new URL(r.url()).pathname==='/reports/open'&&r.status()===200));
  console.log('PASS local Worker: another account denied; upload, original and denial responses all prohibit caching.');
  const old=await setup('http://127.0.0.1:5191');assert.equal(await old.getByRole('link',{name:'Uploaded without signing up? Get your reports here',exact:true}).count(),0);
  console.log('PASS old-site local equivalent: remains open at its original address, with no redirect or migration note.');
 }finally{for(const context of contexts)await context.close();}
}
