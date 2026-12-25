import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
export async function checkGuestRecoveryLimits(browser,{url='http://127.0.0.1:5177'}={}){
 if(!['127.0.0.1','localhost'].includes(new URL(url).hostname))throw Error('Local fictional test only');
 const fixture=await readFile(new URL('./fixtures/sample-blood-report.pdf',import.meta.url));
 for(const scenario of ['browser-only','lost-key']){
  const context=await browser.newContext(),page=await context.newPage(),key=randomBytes(32).toString('hex'),password=randomBytes(24).toString('base64url');
  await context.addInitScript(()=>localStorage.setItem('healthstats-home-explainer-v1','complete'));
  try{
   await page.goto(url+'/#profile',{waitUntil:'networkidle'});
   await page.evaluate(async({key,scenario,data})=>{
    localStorage.setItem('health-history-upload-session',key);
    if(scenario==='lost-key'){
     const {authClient}=await import('/src/auth-client.js'),{api}=await import('/convex/_generated/api.js');await authClient().action(api.guestRecoveryLocal.seed,{sessionKey:key,scenario:'earliest'});localStorage.removeItem('health-history-upload-session');
    }else{
     const {browserReportStore}=await import('/src/report-cache.js'),scope=JSON.stringify(['http://127.0.0.1:3211',key]),id='fictional-cache-only-report',blob=new Blob([Uint8Array.from(data)],{type:'application/pdf'});
     await browserReportStore().put({key:JSON.stringify([scope,id,'original']),scope,reportId:id,identity:JSON.stringify([id,null,'Fictional browser-only.pdf',blob.size,'application/pdf',null]),version:null,value:blob});
    }
   },{key,scenario,data:[...fixture]});
   await page.reload({waitUntil:'networkidle'});
   await page.getByLabel('Name',{exact:true}).fill('Fictional recovery limit check');await page.getByLabel('Email',{exact:true}).fill(`limit-${scenario}-${Date.now()}@example.invalid`);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByLabel('Confirm password',{exact:true}).fill(password);await page.getByRole('button',{name:'Create account',exact:true}).click();await page.getByRole('button',{name:'Sign out',exact:true}).waitFor({timeout:20000});
   if(scenario==='browser-only')await page.getByText('No unattached online reports were found for this browser.',{exact:false}).waitFor();
   else await page.waitForFunction(async()=>{const {signedInOwner}=await import('/src/auth-client.js');return !!signedInOwner();});
   assert.equal(await page.getByRole('button',{name:'Attach selected reports and check online',exact:true}).count(),0);
   assert.equal(await page.getByRole('status').filter({hasText:'confirmed saved online'}).count(),0);
   if(scenario==='browser-only'){
    await page.locator('.guest-recovery-downloads summary').click();await page.getByLabel('I have permission to download these browser copies.',{exact:true}).check();
    const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Download Fictional browser-only.pdf',exact:true}).click();const download=await pending,stream=await download.createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);assert.deepEqual(Buffer.concat(chunks),fixture);
    await page.getByRole('button',{name:'Reports',exact:true}).click();await page.locator('#show-upload').click();await page.locator('#report-files').setInputFiles({name:'Fictional browser-only.pdf',mimeType:'application/pdf',buffer:fixture});await page.locator('#upload-submit').click();await page.getByText('1 report uploaded.',{exact:false}).waitFor();
    await page.reload({waitUntil:'networkidle'});await page.getByRole('button',{name:'Reports',exact:true}).click();await page.locator('.premium-report-card').getByRole('button',{name:/Open report/}).click();await page.locator('.original-viewer canvas').waitFor({state:'visible'});
    const remains=await page.evaluate(async()=>{const {browserReportStore}=await import('/src/report-cache.js');return !!(await browserReportStore().list()).find(row=>row.reportId==='fictional-cache-only-report'&&row.value instanceof Blob);});assert(remains);
    console.log('PASS browser-only: exact original downloads, explicit re-upload survives refresh and opens; browser original preserved; no false attachment success.');
   }else{
    const existing=await page.evaluate(async key=>{const {authClient}=await import('/src/auth-client.js'),{api}=await import('/convex/_generated/api.js'),client=authClient(),owner=await client.query(api.ownership.currentUser,{});const rows=await client.query(api.guestRecovery.preview,{sessionKey:key,expectedOwnerId:owner,cursor:null});return rows.reports.length;},key);assert.equal(existing,2);
    console.log('PASS lost browser key: no guessed attachment or success; both online originals remain hidden and untouched.');
   }
  }finally{await context.close();}
 }
}
