import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
export async function checkGuestRecovery(browser,{url='http://127.0.0.1:5177'}={}){
 if(!['127.0.0.1','localhost'].includes(new URL(url).hostname))throw Error('Fictional local test only');
const password=randomBytes(24).toString('base64url'),emailA='guest-proof-a-'+Date.now()+'@example.invalid',emailB='guest-proof-b-'+Date.now()+'@example.invalid';
async function setup(){const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();await page.addInitScript(()=>localStorage.setItem('healthstats-home-explainer-v1','complete'));await page.goto(url+'/#profile',{waitUntil:'networkidle'});return {context,page};}
async function seed(page){await page.getByRole('button',{name:'Load two fictional guest reports',exact:true}).click();await page.getByText('Two fictional reports and a browser-only draft are ready.',{exact:false}).waitFor({timeout:20000});await page.getByRole('heading',{name:'Sign up to keep your reports',exact:true}).waitFor();}
async function signup(page,email){await page.getByLabel('Name',{exact:true}).fill('Local recovery check');await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByLabel('Confirm password',{exact:true}).fill(password);await page.getByRole('button',{name:'Create account',exact:true}).click();await page.getByRole('button',{name:'Sign out',exact:true}).waitFor({timeout:20000});await page.locator('.guest-recovery-list label').first().waitFor();}
async function signin(page,email){await page.locator('.profile-actions').getByRole('button',{name:'Sign in',exact:true}).click();await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.locator('.profile-form').getByRole('button',{name:'Sign in',exact:true}).click();await page.getByRole('button',{name:'Sign out',exact:true}).waitFor({timeout:20000});await page.locator('.guest-recovery-list label').first().waitFor();}
async function state(page){return page.evaluate(async()=>{const {authClient}=await import('/src/auth-client.js'),{api}=await import('/convex/_generated/api.js'),client=authClient(),owner=await client.query(api.ownership.currentUser,{});const result=await client.query(api.guestRecovery.preview,{sessionKey:localStorage.getItem('health-history-upload-session'),expectedOwnerId:owner,cursor:null});return {owner,reports:result.reports.map(r=>({id:r.id,owned:r.owned,available:r.available}))};});}
async function backups(page){return page.evaluate(async()=>{const {browserReportStore}=await import('/src/report-cache.js'),{browserRetryStore}=await import('/src/evaluation-retry-store.js');return {originals:(await browserReportStore().list()).filter(r=>r.value instanceof Blob).length,drafts:(await browserRetryStore(()=>{}).list()).length};});}
async function approve(page,which){const boxes=page.locator('.guest-recovery-list input');for(const n of which)await boxes.nth(n).check();await page.locator('.guest-recovery-consent input').check();await page.getByRole('button',{name:'Attach selected reports and check online',exact:true}).click();}
async function savedFile(page,reportId,sessionKey){return page.evaluate(async({reportId,sessionKey})=>{
 const {authHeaders}=await import('/src/auth-client.js');const response=await fetch('http://127.0.0.1:3211/reports/open',{method:'POST',cache:'no-store',headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify({reportId,sessionKey})});
 if(!response.ok)return {status:response.status};const data=await response.arrayBuffer();return {status:response.status,size:data.byteLength,hash:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data))).join(',')};
 },{reportId,sessionKey});}
 const a=await setup(),b=await setup();try{
  await seed(a.page);
  const originals=await a.page.evaluate(async()=>{const {browserReportStore}=await import('/src/report-cache.js');const files=(await browserReportStore().list()).filter(row=>row.value instanceof Blob);return Promise.all(files.map(async row=>({id:row.reportId,size:row.value.size,hash:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await row.value.arrayBuffer()))).join(',')})));});
  assert.equal(originals.length,2);await signup(a.page,emailA);
  const first=await state(a.page);assert(first.reports.every(r=>!r.owned));
  await a.page.route('**/reports/open',route=>route.fulfill({status:503,body:'Fictional unavailable file'}));
  await approve(a.page,[0,1]);await a.page.getByRole('alert').filter({hasText:'Saving could not be confirmed'}).waitFor();
  assert(!await a.page.getByRole('status').filter({hasText:'opened successfully'}).count());assert.equal((await backups(a.page)).originals,2);
  console.log('PASS failed online open: no attachment success; both browser originals retained.');
  await a.page.unroute('**/reports/open');
  await a.page.getByRole('button',{name:'Attach selected reports and check online',exact:true}).click();
  await a.page.getByRole('status').filter({hasText:'2 reports are attached to this account and confirmed saved online and opened successfully'}).waitFor({timeout:20000});
  console.log('PASS guest sign-up and explicit attachment: both saved PDFs rendered before confirmation.');
  await a.page.reload({waitUntil:'networkidle'});await a.page.getByRole('button',{name:'Reports',exact:true}).click();
  for(const number of [1,2]){
   await a.page.locator('.premium-report-card').filter({hasText:`Fictional guest report ${number}.pdf`}).getByRole('button',{name:/Open report/}).click();
   await a.page.locator('.original-viewer canvas').waitFor({state:'visible',timeout:20000});assert(await a.page.locator('.viewer-status').isHidden());
   if(number===1)await a.page.getByRole('button',{name:'Back to HealthStats',exact:true}).first().click();
  }
  const key=await a.page.evaluate(()=>localStorage.getItem('health-history-upload-session'));
  for(const file of originals){const saved=await savedFile(a.page,file.id,key);assert.deepEqual(saved,{status:200,size:file.size,hash:file.hash});}
  console.log('PASS refresh and Open report: saved PDF renders; both online files exactly match original bytes (SHA-256).');
  await a.page.screenshot({path:'/tmp/healthstats-guest-fixed-desktop.png'});
  await a.page.setViewportSize({width:390,height:844});await a.page.screenshot({path:'/tmp/healthstats-guest-fixed-phone.png'});
  await seed(b.page);await signup(b.page,emailB);for(const file of originals)assert.equal((await savedFile(b.page,file.id,key)).status,404);
  console.log('PASS second fictional account: both first-account files return 404 Not found.');
 }finally{await a.context.close();await b.context.close();}
}
