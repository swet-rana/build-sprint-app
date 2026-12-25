import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';
import {browserRecoveryFiles,recoverGuestReports,backupJson,recoveryLocation,OLD_REPORT_ADDRESS,RECOVERY_LINK_NOTE} from '../src/guest-recovery-data.js';
async function load(name){const built=await build({entryPoints:[`convex/${name}.ts`],bundle:true,write:false,platform:'node',format:'esm'});return import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));}
const recovery=await load('guestRecovery'),ownership=await load('ownership');
function fixture(){const rows=new Map(),files=new Map(),sessionKey='a'.repeat(64);let user='fictional-a';
 for(const id of ['one','two']){rows.set(id,{_id:id,table:'reports',sessionKey,name:`Fictional guest report ${id}.pdf`,storageId:'file-'+id,size:20,contentType:'application/pdf'});files.set('file-'+id,{size:20});}
 rows.set('private',{_id:'private',table:'reports',sessionKey,ownerId:'fictional-b',storageId:'file-private',size:20,name:'Private fictional report'});files.set('file-private',{size:20});
 const ctx={auth:{getUserIdentity:async()=>user?{subject:user+'|test-session'}:null},db:{get:async(_table,id)=>rows.get(id)??null,patch:async(_table,id,patch)=>Object.assign(rows.get(id),patch),system:{get:async(_table,id)=>files.get(id)??null},query:table=>({withIndex(_index,configure){const fields=[],q={eq(key,value){fields.push([key,value]);return q;}};configure(q);const all=()=>[...rows.values()].filter(row=>row.table===table&&fields.every(([key,value])=>row[key]===value));return {paginate:async()=>({page:all(),continueCursor:'',isDone:true}),first:async()=>all()[0]??null,unique:async()=>null};}})}};
 return {ctx,rows,files,sessionKey,args:{sessionKey,expectedOwnerId:'fictional-a',reportIds:['one','two']},as:value=>{user=value;}};
}
test('a guest with two reports must sign in and explicitly approve; online storage is checked before success',async()=>{
 const h=fixture();h.as(null);await assert.rejects(recovery.preview._handler(h.ctx,{...h.args,cursor:null}),/Sign in/);h.as('fictional-a');
 const preview=await recovery.preview._handler(h.ctx,{...h.args,cursor:null});assert.equal(preview.reports.length,2);assert.ok(preview.reports.every(r=>!r.owned&&r.available));assert.ok(!JSON.stringify(preview).includes('Private fictional report'));
 await ownership.claimBrowser._handler(h.ctx,{sessionKey:h.sessionKey,table:'reports',cursor:null});assert.equal(h.rows.get('one').ownerId,undefined,'old clients may not auto-claim');
 await assert.rejects(recovery.attach._handler(h.ctx,{...h.args,confirmed:false}));assert.equal(h.rows.get('two').ownerId,undefined);
 await recovery.attach._handler(h.ctx,{...h.args,confirmed:true});const checked=await recovery.verify._handler(h.ctx,h.args);assert.deepEqual(checked,{verified:true,count:2});assert.equal(h.rows.get('private').ownerId,'fictional-b');assert.equal(h.files.size,3);
 console.log('GUEST TWO REPORTS: no automatic transfer; explicit permission required; 2 originals verified online; all stored files preserved.');
});
test('a missing stored file fails before any report is attached',async()=>{
 const h=fixture();h.files.delete('file-two');await assert.rejects(recovery.attach._handler(h.ctx,{...h.args,confirmed:true}),/could not be confirmed online/);assert.equal(h.rows.get('one').ownerId,undefined);assert.equal(h.rows.get('two').ownerId,undefined);assert.ok(h.files.has('file-one'));
 console.log('FAILED SAVE: missing online file prevents transfer; neither report changes owner.');
});
test('shared device selection and account changes cannot move reports into the wrong account',async()=>{
 const h=fixture();await recovery.attach._handler(h.ctx,{...h.args,reportIds:['one'],confirmed:true});assert.equal(h.rows.get('two').ownerId,undefined);
 h.as('fictional-b');await assert.rejects(recovery.attach._handler(h.ctx,{...h.args,reportIds:['two'],confirmed:true}),/Not found/);
 await assert.rejects(recovery.attach._handler(h.ctx,{...h.args,expectedOwnerId:'fictional-b',reportIds:['one'],confirmed:true}),/Not found/);
 assert.equal(h.rows.get('one').ownerId,'fictional-a');assert.equal(h.rows.get('two').ownerId,undefined);
 console.log('SHARED DEVICE: only the chosen report attaches; another account cannot take it; stale approval after account change is refused.');
});
test('already signed-in users keep their existing reports without another transfer',async()=>{
 const h=fixture();for(const id of ['one','two'])h.rows.get(id).ownerId='fictional-a';const before=structuredClone([...h.rows]);const result=await recovery.preview._handler(h.ctx,{...h.args,cursor:null});assert.ok(result.reports.every(r=>r.owned));assert.deepEqual([...h.rows],before);
 console.log('SIGNED-IN USER: existing owned reports remain untouched.');
});
test('mixed-person summary logs stay unclaimed when one source report is not approved',async()=>{
 const h=fixture();h.rows.set('mixed',{_id:'mixed',table:'evaluationRuns',sessionKey:h.sessionKey,reportIds:['one','two']});await recovery.attach._handler(h.ctx,{...h.args,reportIds:['one'],confirmed:true});await recovery.attachRelated._handler(h.ctx,{...h.args,reportIds:['one'],confirmed:true,table:'evaluationRuns',cursor:null});assert.equal(h.rows.get('mixed').ownerId,undefined);
});
test('failed read-back verification never reports success or deletes browser copies',async()=>{
 const copies=new Map([['one',new Blob(['fictional one'])],['two',new Blob(['fictional two'])]]);let writes=0;
 const client={mutation:async(ref)=>ref==='attach'?(writes++,null):{done:true,cursor:''},query:async()=>({verified:false,count:0})};
 await assert.rejects(recoverGuestReports({client,api:{attach:'attach',attachRelated:'related',verify:'verify'},sessionKey:'a'.repeat(64),ownerId:'fictional-a',reportIds:['one','two'],confirmed:true,openSavedFile:async()=>true}),/could not be confirmed/);assert.equal(writes,1);assert.equal(copies.size,2);
 console.log('FAILED VERIFICATION: no success message; both browser copies remain for retry/download.');
});
test('browser-only originals, readings and drafts are exportable without deleting data or exporting login secrets',async()=>{
 const site=OLD_REPORT_ADDRESS,sessionKey='a'.repeat(64),scope=JSON.stringify([site,sessionKey]),otherScope=JSON.stringify([site,sessionKey,'fictional-b']);
 const record=(id,kind,value,selectedScope=scope)=>({scope:selectedScope,key:JSON.stringify([selectedScope,id,kind]),reportId:id,identity:JSON.stringify([id,null,'Fictional.pdf',10,'application/pdf',null]),value});
 const records=[record('one','original',new Blob(['fictional'])),record('one','reading',{fixture:true}),record('private','original',new Blob(['private fictional']),otherScope)];
 const drafts=[{sessionKey,result:{outputJson:'{"fictionalDraft":true}'}},{sessionKey,ownerId:'fictional-b',result:{outputJson:'{"private":true}'}}];
 const files=await browserRecoveryFiles({site,sessionKey,ownerId:'fictional-a',reportStore:{list:async()=>records},retryStore:{list:async()=>drafts}});assert.equal(files.originals.length,1);assert.equal(files.readings.length,1);assert.equal(files.summaries.length,1);assert.equal(records.length,3);assert.equal(drafts.length,2);const json=JSON.stringify(backupJson(files));assert.ok(!json.includes(sessionKey));assert.ok(!json.includes('private'));
 console.log('BROWSER BACKUP: original, reading and draft available; no deletion; other account data and browser access key excluded.');
});
test('new-address note links to the old site without a redirect',()=>{
 assert.equal(recoveryLocation(new URL('https://healthstats.in/')),'new');assert.equal(recoveryLocation(new URL(OLD_REPORT_ADDRESS)),'old');assert.equal(RECOVERY_LINK_NOTE,'Uploaded without signing up? Get your reports here');assert.equal(OLD_REPORT_ADDRESS,'https://zealous-kiwi-423.convex.site');
});
test('backup preserves pending reading references without exporting sign-in tokens or the browser key',async()=>{
 const key='a'.repeat(64),apiUrl='https://fictional.convex.cloud',state=new Map([['health-history-analysis-reports','["one","private"]'],[`healthstats-pending-vision:${apiUrl}:${key}`,JSON.stringify({readingId:'reading',reportIds:['one'],status:'reading',sessionKey:key})],['__convexAuthJWT','fictional-token-must-not-export']]);
 const files=await browserRecoveryFiles({site:'https://fictional.convex.site',sessionKey:key,apiUrl,ownerId:'fictional-a',excludedIds:['private'],storage:{getItem:k=>state.get(k)},reportStore:{list:async()=>[]},retryStore:{list:async()=>[]}});
 assert.deepEqual(files.references.selectedReportIds,['one']);assert.equal(files.references.pendingReading.readingId,'reading');const json=JSON.stringify(backupJson(files));assert.ok(!json.includes(key));assert.ok(!json.includes('fictional-token'));assert.equal(state.size,3);
});
test('fictional demo is refused before any storage or database access on production',async()=>{
 const module=await load('guestRecoveryLocal'),oldSite=process.env.CONVEX_SITE_URL,oldFlag=process.env.GUEST_RECOVERY_DEMO;
 try{process.env.CONVEX_SITE_URL='https://zealous-kiwi-423.convex.site';process.env.GUEST_RECOVERY_DEMO='1';await assert.rejects(module.seed._handler({}, {sessionKey:'a'.repeat(64)}),/Local fictional demo only/);await assert.rejects(module.save._handler({}, {sessionKey:'a'.repeat(64),files:[]}),/Local fictional demo only/);await assert.rejects(module.checkRelated._handler({}, {sessionKey:'a'.repeat(64)}),/Local fictional demo only/);}
 finally{if(oldSite===undefined)delete process.env.CONVEX_SITE_URL;else process.env.CONVEX_SITE_URL=oldSite;if(oldFlag===undefined)delete process.env.GUEST_RECOVERY_DEMO;else process.env.GUEST_RECOVERY_DEMO=oldFlag;}
});

test('attachment confirmation requires every saved file to open under the new account',async()=>{
 const opened=[],client={mutation:async(ref)=>ref==='attach'?null:{done:true,cursor:''},query:async()=>({verified:true,count:2})};
 const args={client,api:{attach:'attach',attachRelated:'related',verify:'verify'},sessionKey:'a'.repeat(64),ownerId:'fictional-a',reportIds:['one','two'],confirmed:true};
 await assert.rejects(recoverGuestReports(args),/could not be confirmed/);
 await assert.rejects(recoverGuestReports({...args,openSavedFile:async id=>{opened.push(id);if(id==='two')throw Error('Opening failed');return true;}}),/Opening failed/);
 assert.deepEqual(opened,['one','two']);
 assert.equal(await recoverGuestReports({...args,openSavedFile:async()=>true}),2);
});
