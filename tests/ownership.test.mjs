import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const modules={};
for(const name of ['ownership','reports','evaluations','vision','visionJobs','smartSummary','testMatching']){
 const result=await build({entryPoints:[`convex/${name}.ts`],bundle:true,write:false,platform:'node',format:'esm'});
 modules[name]=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
}
function harness(user='account-a'){
 const rows=new Map();let sequence=0;
 const ctx={auth:{getUserIdentity:async()=>user?{subject:`${user}|fictional-session`}:null},db:{
 get:async(_table,id)=>rows.get(id)??null,
 patch:async(_table,id,patch)=>Object.assign(rows.get(id),patch),
 insert:async(table,record)=>{const id=`${table}-${++sequence}`;rows.set(id,{_id:id,table,...record});return id;},
 query:table=>({withIndex(_index,predicate){const conditions=[],q={eq(k,v){conditions.push([k,v]);return q;}};predicate(q);
 const found=()=>[...rows.values()].filter(r=>r.table===table&&conditions.every(([k,v])=>r[k]===v));
 const result={first:async()=>found()[0]??null,unique:async()=>found()[0]??null,take:async n=>found().slice(0,n),paginate:async()=>({page:found(),continueCursor:'',isDone:true}),order:()=>result};return result;}})
 },scheduler:{runAfter:async()=> 'scheduled'}};
 const as=next=>({...ctx,auth:{getUserIdentity:async()=>next?{subject:`${next}|fictional-session`}:null}});
 return {ctx,as,rows,sessionKey:'a'.repeat(64),report(){rows.set('report',{_id:'report',table:'reports',ownerId:'account-a',sessionKey:this.sessionKey,storageId:'fictional-storage',name:'fictional.pdf',contentType:'application/pdf',size:100});return 'report';}};
}
const denied=(promise)=>assert.rejects(promise,error=>error.data==='Not found');
test('every public report entry refuses anonymous access before any data access',async()=>{
 const ctx={auth:{getUserIdentity:async()=>null}};
 for(const name of ['ensureNumbers','list','listPage','trash','setDeleted','setPageCount','setContentHash','updateDetails'])await assert.rejects(modules.reports[name]._handler(ctx,{}),/Sign in/);
 for(const [name,args] of [['begin',{}],['get',{}],['finish',{}]])await assert.rejects(modules.evaluations[name]._handler(ctx,args),/Sign in/);
 await assert.rejects(modules.vision.begin._handler(ctx,{}),/Sign in/);
 await assert.rejects(modules.vision.read._handler(ctx,{}),/Sign in/);
 await assert.rejects(modules.visionJobs.enqueue._handler(ctx,{}),/Sign in/);
 await assert.rejects(modules.visionJobs.get._handler(ctx,{}),/Sign in/);
 await assert.rejects(modules.visionJobs.statuses._handler(ctx,{}),/Sign in/);
 await assert.rejects(modules.smartSummary.write._handler(ctx,{}),/Sign in/);
 await assert.rejects(modules.testMatching.match._handler(ctx,{}),/Sign in/);
 console.log('ANONYMOUS: report, scan, evaluation, summary and matching access refused.');
});
test('account B cannot read or change account A report even with its id and browser key',async()=>{
 const h=harness();h.report();const b=h.as('account-b'),args={sessionKey:h.sessionKey,reportId:'report'};
 assert.deepEqual(await modules.reports.list._handler(b,{sessionKey:h.sessionKey}),[]);
 assert.equal(await modules.reports.getOwned._handler(b,args),null);
 for(const [name,extra] of [['setDeleted',{deleted:true}],['setPageCount',{pageCount:2}],['updateDetails',{details:{}}],['setContentHash',{contentHash:'b'.repeat(64)}]])await denied(modules.reports[name]._handler(b,{...args,...extra}));
 await denied(modules.evaluations.begin._handler(b,{sessionKey:h.sessionKey,kind:'summary',reportIds:['report'],engine:'fictional'}));
 await denied(modules.vision.begin._handler(b,{sessionKey:h.sessionKey,reportIds:['report']}));
 await denied(modules.testMatching.claim._handler(b,{sessionKey:h.sessionKey,reportIds:['report'],entries:[]}));
 assert.equal(h.rows.get('report').deleted,undefined);
 console.log('ACCOUNT ISOLATION: B + A report id + A browser key = Not found; no record changed.');
});
test('new reports, scans, evaluations and test mappings store the signed-in owner',async()=>{
 const h=harness();h.report();
 const readingId=await modules.vision.begin._handler(h.ctx,{sessionKey:h.sessionKey,reportIds:['report']});assert.equal(h.rows.get(readingId).ownerId,'account-a');
 const jobId=await modules.visionJobs.enqueue._handler(h.ctx,{sessionKey:h.sessionKey,readingId,reportId:'report',page:1,image:'fictional'});assert.equal(h.rows.get(jobId).ownerId,'account-a');
 const runId=await modules.evaluations.begin._handler(h.ctx,{sessionKey:h.sessionKey,kind:'summary',reportIds:['report'],engine:'fictional'});assert.equal(h.rows.get(runId).ownerId,'account-a');
 await denied(modules.evaluations.get._handler(h.as('account-b'),{sessionKey:h.sessionKey,runId}));
 await denied(modules.visionJobs.get._handler(h.as('account-b'),{sessionKey:h.sessionKey,jobId}));
 const claimed=await modules.testMatching.claim._handler(h.ctx,{sessionKey:h.sessionKey,reportIds:['report'],entries:[{name:'Fictional unfamiliar analyte',unit:'mg/L',specimen:'blood',method:''}]});assert.equal(claimed.fresh[0].ownerId,'account-a');
 const saved=await modules.reports.save._handler(h.ctx,{sessionKey:h.sessionKey,storageId:'new-storage',name:'fictional.pdf',contentType:'application/pdf',size:100,uploadId:'fictional-upload'});assert.equal(h.rows.get(saved.reportId).ownerId,'account-a');
 console.log('OWNERSHIP: report, scan preparation, scan job, evaluation and test mapping saved with account A.');
});
test('legacy records stay hidden until the original browser claims them, and cannot be stolen later',async()=>{
 const h=harness();h.report();delete h.rows.get('report').ownerId;
 h.rows.set('old-evaluation',{_id:'old-evaluation',table:'evaluationRuns',sessionKey:h.sessionKey,reportIds:['report']});
 assert.deepEqual(await modules.reports.list._handler(h.ctx,{sessionKey:h.sessionKey}),[]);
 await modules.ownership.claimBrowser._handler(h.ctx,{sessionKey:'b'.repeat(64),table:'reports',cursor:null});assert.equal(h.rows.get('report').ownerId,undefined);
 await modules.ownership.claimBrowser._handler(h.ctx,{sessionKey:h.sessionKey,table:'reports',cursor:null});
 await modules.ownership.claimBrowser._handler(h.ctx,{sessionKey:h.sessionKey,table:'evaluationRuns',cursor:null});
 assert.equal(h.rows.get('report').ownerId,'account-a');assert.equal(h.rows.get('old-evaluation').ownerId,'account-a');
 await modules.ownership.claimBrowser._handler(h.as('account-b'),{sessionKey:h.sessionKey,table:'reports',cursor:null});assert.equal(h.rows.get('report').ownerId,'account-a');
 assert.equal((await modules.reports.list._handler(h.ctx,{sessionKey:h.sessionKey})).length,1);
 console.log('LEGACY: hidden -> original browser claims for A -> B cannot re-claim; records preserved.');
});

test('test mappings are private per account even when both accounts use the same test name',async()=>{
 const h=harness();h.report();h.rows.set('report-b',{...h.rows.get('report'),_id:'report-b',ownerId:'account-b'});
 const entry={name:'Fictional unfamiliar analyte',unit:'mg/L',specimen:'blood',method:''};
 const a=await modules.testMatching.claim._handler(h.ctx,{sessionKey:h.sessionKey,reportIds:['report'],entries:[entry]});
 const b=await modules.testMatching.claim._handler(h.as('account-b'),{sessionKey:h.sessionKey,reportIds:['report-b'],entries:[entry]});
 assert.equal(a.fresh.length,1);assert.equal(b.fresh.length,1);assert.notEqual(a.fresh[0]._id,b.fresh[0]._id);assert.equal(b.fresh[0].ownerId,'account-b');
});
test('legacy evaluation cannot be claimed when any source report belongs to another account',async()=>{
 const h=harness();h.report();h.rows.set('legacy',{_id:'legacy',table:'evaluationRuns',sessionKey:h.sessionKey,reportIds:['report']});
 await modules.ownership.claimBrowser._handler(h.as('account-b'),{sessionKey:h.sessionKey,table:'evaluationRuns',cursor:null});assert.equal(h.rows.get('legacy').ownerId,undefined);
});

test('another browser reuses the owner’s numbering counter without changing report numbers',async()=>{
 const h=harness();h.report();h.rows.get('report').serial=7;
 h.rows.set('counter',{_id:'counter',table:'reportCounters',ownerId:'account-a',sessionKey:h.sessionKey,nextSerial:8});
 await modules.reports.ensureNumbers._handler(h.ctx,{sessionKey:'b'.repeat(64)});assert.equal(h.rows.get('report').serial,7);assert.equal(h.rows.size,2);
});

test('browser callers cannot create or finish reserved server scan logs',async()=>{
 const h=harness();h.report();const args={sessionKey:h.sessionKey,kind:'report-reading',reportIds:['report'],engine:'OpenAI fictional-model vision / page 1'};
 await denied(modules.evaluations.begin._handler(h.ctx,args));
 h.rows.set('server-run',{_id:'server-run',table:'evaluationRuns',ownerId:'account-a',sessionKey:h.sessionKey,status:'running',engine:args.engine});
 await denied(modules.evaluations.owned._handler(h.ctx,{sessionKey:h.sessionKey,runId:'server-run'}));
});
