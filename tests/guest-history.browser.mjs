// Recreates historical guest storage in the local equivalent of the old site.
// The old-site recovery branch explicitly supports localhost. No production traffic.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
const OLD='https://zealous-kiwi-423.convex.site';
export async function checkHistoricalGuestRecovery(browser,{frontend='http://127.0.0.1:5177'}={}){
 if(!['localhost','127.0.0.1'].includes(new URL(frontend).hostname))throw Error('Local fictional test only');
 for(const scenario of ['earliest','metadata','cached','scheduled','rotated','image']){
  const sessionKey=randomBytes(32).toString('hex'),password=randomBytes(24).toString('base64url');
  const context=await browser.newContext({ignoreHTTPSErrors:true});
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin===OLD){const response=await route.fetch({url:frontend+u.pathname+u.search});return route.fulfill({response});}
   if(u.hostname==='127.0.0.1'||u.hostname==='localhost')return route.continue();
   return route.abort();
  });
  await context.routeWebSocket(/.*/,socket=>{const u=new URL(socket.url());if(['localhost','127.0.0.1'].includes(u.hostname))socket.connectToServer();else socket.close();});
  await context.addInitScript(key=>{localStorage.setItem('health-history-upload-session',key);localStorage.setItem('healthstats-home-explainer-v1','complete');},sessionKey);
  const page=await context.newPage();try{
   await page.goto(frontend+'/#profile',{waitUntil:'networkidle'});
   // A separate production-build test verifies the local demo cannot ship.
   const original=await page.evaluate(async({scenario,sessionKey})=>{
    const {authClient}=await import('/src/auth-client.js'),{api}=await import('/convex/_generated/api.js');
    const rows=await Promise.race([authClient().action(api.guestRecoveryLocal.seed,{scenario,sessionKey}),new Promise((_,reject)=>setTimeout(()=>reject(Error('Local fictional fixture request timed out')),15000))]);
    if(['cached','scheduled'].includes(scenario)){
     const {browserReportStore}=await import('/src/report-cache.js'),{browserRetryStore}=await import('/src/evaluation-retry-store.js'),store=browserReportStore(),scope=JSON.stringify(['http://127.0.0.1:3211',sessionKey]);
     for(const row of rows){const identity=JSON.stringify([row.id,null,row.name,row.size,row.contentType,null]);
      for(const kind of ['original','reading'])await store.put({key:JSON.stringify([scope,row.id,kind]),scope,reportId:row.id,identity,version:kind==='original'?null:'historical-reader-version',value:kind==='original'?new Blob([row.text],{type:row.contentType}):{fixture:true}});
     }
     await browserRetryStore(()=>{}).put({id:'historical-fictional-draft',sessionKey,kind:'summary',reportIds:rows.map(r=>r.id),engine:'Fictional history check',result:{outputJson:'{"fixture":true}'}});
    }
    if(scenario==='scheduled'){
     localStorage.setItem('health-history-analysis-reports',JSON.stringify(rows.map(r=>r.id)));
     localStorage.setItem(`healthstats-pending-vision:http://127.0.0.1:3210:${sessionKey}`,JSON.stringify({readingId:'fictional-reference',reportIds:rows.map(r=>r.id),status:'failed'}));
    }
    return rows.map(r=>({id:r.id,text:r.text,size:r.size,name:r.name}));
   },{scenario,sessionKey});
   await page.reload({waitUntil:'networkidle'});await page.getByRole('heading',{name:'Sign up to keep your reports',exact:true}).waitFor();
   await page.getByLabel('Name',{exact:true}).fill('Fictional history check');await page.getByLabel('Email',{exact:true}).fill(`history-${scenario}-${Date.now()}@example.invalid`);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByLabel('Confirm password',{exact:true}).fill(password);await page.getByRole('button',{name:'Create account',exact:true}).click();
   await page.locator('.guest-recovery-list label').first().waitFor({timeout:20000});
   for(const box of await page.locator('.guest-recovery-list input').all())await box.check();await page.locator('.guest-recovery-consent input').check();await page.getByRole('button',{name:'Attach selected reports and check online',exact:true}).click();
   await page.getByRole('status').filter({hasText:'2 reports are attached to this account and confirmed saved online and opened successfully'}).waitFor({timeout:20000});
   if(scenario==='scheduled')await page.evaluate(async()=>{const {authClient}=await import('/src/auth-client.js'),{api}=await import('/convex/_generated/api.js');const key=localStorage.getItem('health-history-upload-session'),check=await authClient().query(api.guestRecoveryLocal.checkRelated,{sessionKey:key});if(check.readings!==1||check.jobs!==2||check.evaluations!==1)throw Error('Derived ownership was not restored');});
   await page.reload({waitUntil:'networkidle'});await page.getByRole('button',{name:'Reports',exact:true}).click();
   assert(!await page.locator('#uploads-view').innerText().then(t=>t.includes('Sign in to access your saved reports')));
   for(const file of original){
    const saved=await page.evaluate(async({id,sessionKey})=>{const {authHeaders}=await import('/src/auth-client.js');const r=await fetch('http://127.0.0.1:3211/reports/open',{method:'POST',cache:'no-store',headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify({reportId:id,sessionKey})});if(!r.ok)throw Error('Fictional saved file could not open');return {size:(await r.clone().arrayBuffer()).byteLength,text:await r.text()};},{id:file.id,sessionKey});
    assert.equal(saved.size,file.size);if(scenario!=='image')assert.equal(saved.text,file.text);
    const card=page.locator('.premium-report-card').filter({hasText:file.name});await card.getByRole('button',{name:/Open report/}).click();
    await page.locator(scenario==='image'?'.original-viewer .viewer-page img':'.original-viewer canvas').waitFor({state:'visible'});
    if(scenario==='image')await page.waitForFunction(()=>{const img=document.querySelector('.original-viewer .viewer-page img');return img.complete&&img.naturalWidth>0;});
    await page.getByRole('button',{name:'Back to HealthStats',exact:true}).first().click();
   }
   if(['cached','scheduled'].includes(scenario)){const counts=await page.evaluate(async()=>{const {browserReportStore}=await import('/src/report-cache.js'),{browserRetryStore}=await import('/src/evaluation-retry-store.js');return {files:(await browserReportStore().list()).filter(r=>r.value instanceof Blob).length,drafts:(await browserRetryStore(()=>{}).list()).length};});assert(counts.files>=2);assert.equal(counts.drafts,1);}
   console.log(`PASS historical ${scenario}: old-site recovery flow (local equivalent), sign-up, consent, attachment, refresh and both original files open.`);
  }finally{await context.close();}
 }
}
