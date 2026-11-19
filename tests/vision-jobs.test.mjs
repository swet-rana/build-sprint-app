import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {getFunctionName} from 'convex/server';
const compiled=await build({entryPoints:['convex/visionJobs.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const jobs=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const scan={reportKind:'blood',patientName:'Fictional Patient',reportDate:'2026-07-15',tests:[{name:'Haemoglobin',value:'13.2',unit:'g/dL',referenceRange:'12-16',readable:true,sourceTop:.2}]};
function harness(){
 const sessionKey='a'.repeat(64),rows=new Map([['reading',{_id:'reading',sessionKey,owner:'user:user-a',ownerId:'user-a',reportIds:['report'],pages:0,createdAt:Date.now()}],['report',{_id:'report',ownerId:'user-a',sessionKey,name:'Fictional multi-page.pdf',storageId:'original',contentType:'application/pdf'}]]),scheduled=[];
 const db={get:async(_t,id)=>rows.get(id)??null,patch:async(_t,id,change)=>{const row=rows.get(id);for(const[k,v]of Object.entries(change))if(v===undefined)delete row[k];else row[k]=v;},insert:async(table,value)=>{const id=table+'-'+rows.size;rows.set(id,{_id:id,table,...value});return id;},query:table=>({withIndex(_name,filter){const fields=[];const q={eq(k,v){fields.push([k,v]);return q;}};filter(q);const found=()=>[...rows.values()].filter(r=>r.table===table&&fields.every(([k,v])=>r[k]===v));return{unique:async()=>found()[0]??null,first:async()=>found()[0]??null,take:async n=>found().slice(0,n)}}})};
 const ctx={db,auth:{getUserIdentity:async()=>({subject:'user-a|session-a'})},scheduler:{runAfter:async(delay,ref,args)=>{scheduled.push({delay,name:getFunctionName(ref),args});return 'scheduled';}}};
 return {ctx,rows,scheduled,args:{sessionKey,readingId:'reading',reportId:'report',page:3,image:'data:image/jpeg;base64,/9j/AA=='}};
}
test('enqueue atomically saves reading and schedules once; completed page is reused after reconnect',async()=>{
 const h=harness(),id=await jobs.enqueue._handler(h.ctx,h.args);
 assert.equal(h.rows.get(id).status,'reading');assert.equal(h.scheduled[0].delay,0);assert.equal(h.scheduled[0].name,'visionJobs:run');
 assert.equal(await jobs.enqueue._handler(h.ctx,h.args),id);assert.equal(h.scheduled.length,2,'One action and its timeout guard only');
 const claimed=await jobs.claim._handler(h.ctx,{jobId:id,attempt:1});assert(claimed.image);assert.equal(await jobs.claim._handler(h.ctx,{jobId:id,attempt:1}),null,'Cannot run a provider call twice');
 await jobs.finish._handler(h.ctx,{jobId:id,attempt:1,result:scan});
 const result=await jobs.get._handler(h.ctx,{sessionKey:h.args.sessionKey,jobId:id});assert.equal(result.status,'succeeded');assert.deepEqual(result.result,scan);assert(!('image'in result));assert(!('image'in h.rows.get(id)));
 assert.equal(await jobs.enqueue._handler(h.ctx,{...h.args,retry:true}),id);assert.equal(h.scheduled.length,2,'Reopening/retrying a completed page must not schedule another read');
 console.log('STATUS reading -> succeeded; reconnect reused the same job and result; new AI calls: 0.');
});
test('failed jobs show plain error, retry explicitly and ignore stale completion',async()=>{
 const h=harness(),id=await jobs.enqueue._handler(h.ctx,h.args);
 await jobs.finish._handler(h.ctx,{jobId:id,attempt:1,error:'[CONVEX A(vision:read)] Connection lost while action was in flight'});
 assert.equal((await jobs.get._handler(h.ctx,{sessionKey:h.args.sessionKey,jobId:id})).error,jobs.READING_FAILURE);
 await jobs.enqueue._handler(h.ctx,h.args);assert.equal(h.scheduled.length,2,'Reconnecting must not retry a failed provider call');
 await jobs.enqueue._handler(h.ctx,{...h.args,retry:true});assert.equal(h.rows.get(id).attempt,2);assert.equal(h.rows.get(id).status,'reading');
 await jobs.finish._handler(h.ctx,{jobId:id,attempt:1,result:scan});assert.equal(h.rows.get(id).status,'reading');
 await jobs.finish._handler(h.ctx,{jobId:id,attempt:2,result:scan});assert.equal(h.rows.get(id).status,'succeeded');
 console.log('STATUS reading -> failed -> reading -> succeeded; Try again is explicit; raw Convex error hidden.');
});
test('job access is private and an interrupted scheduler cannot leave reading forever',async()=>{
 const h=harness(),id=await jobs.enqueue._handler(h.ctx,h.args);
 await assert.rejects(jobs.get._handler({...h.ctx,auth:{getUserIdentity:async()=>({subject:'user-b|session-b'})}},{sessionKey:h.args.sessionKey,jobId:id}),/Not found/);
 await assert.rejects(jobs.enqueue._handler(h.ctx,{...h.args,sessionKey:'b'.repeat(64)}));
 await jobs.expire._handler(h.ctx,{jobId:id,attempt:1});assert.equal(h.rows.get(id).status,'failed');
 assert.equal((await jobs.get._handler(h.ctx,{sessionKey:h.args.sessionKey,jobId:id})).error,jobs.READING_FAILURE);
});

test('scheduled action writes the real reader result and cannot call the provider twice',async()=>{
 const h=harness(),id=await jobs.enqueue._handler(h.ctx,h.args),beforeFetch=globalThis.fetch,beforeKey=process.env.OPENAI_API_KEY;let providerCalls=0;
 process.env.OPENAI_API_KEY='fictional-key';
 const ctx={...h.ctx,storage:{store:async()=> 'fictional-log'},runMutation:async(ref,args)=>{
  const name=getFunctionName(ref);
  if(name==='visionJobs:claim')return jobs.claim._handler(h.ctx,args);
  if(name==='visionJobs:finish')return jobs.finish._handler(h.ctx,args);
  if(name==='vision:reserve'){assert.equal(args.jobId,id);return 'fictional-evaluation';}
  if(name==='evaluations:complete')return true;
  assert.fail(name);
 }};
 globalThis.fetch=async()=>{providerCalls++;return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(scan)}]}]});};
 try{await jobs.run._handler(ctx,{jobId:id,attempt:1});assert.equal(h.rows.get(id).status,'succeeded');assert.equal(h.rows.get(id).result.tests[0].value,'13.2');await jobs.run._handler(ctx,{jobId:id,attempt:1});assert.equal(providerCalls,1);}
 finally{globalThis.fetch=beforeFetch;if(beforeKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=beforeKey;}
});

test('failed job keeps friendly message and exposes the saved cap reason without a stack trace',async()=>{
 const h=harness(),id=await jobs.enqueue._handler(h.ctx,h.args);
 const reason='Scan reading stopped: the limit is 30 vision pages per summary preparation. Choose a smaller set of result pages.';
 await jobs.finish._handler(h.ctx,{jobId:id,attempt:1,error:`Uncaught ConvexError: ${reason}\n    at handler (../../convex/vision.ts:33:7)\n`});
 const result=await jobs.get._handler(h.ctx,{sessionKey:h.args.sessionKey,jobId:id});
 assert.equal(result.error,jobs.READING_FAILURE);assert.equal(result.failureReason,reason);assert(!result.failureReason.includes('at handler'));
});

test('retry receipt identifies the new attempt while successful pages keep their original attempt',async()=>{
 const h=harness(),first=await jobs.enqueueAttempt._handler(h.ctx,h.args);
 assert.equal(first.attempt,1);await jobs.finish._handler(h.ctx,{jobId:first.jobId,attempt:1,result:scan});
 const success=await jobs.enqueueAttempt._handler(h.ctx,{...h.args,retry:true});assert.deepEqual(success,first);
 const failed=await jobs.enqueueAttempt._handler(h.ctx,{...h.args,page:4});await jobs.finish._handler(h.ctx,{jobId:failed.jobId,attempt:1,error:'Invalid OCR details.'});
 const next=await jobs.enqueueAttempt._handler(h.ctx,{...h.args,page:4,retry:true});assert.equal(next.jobId,failed.jobId);assert.equal(next.attempt,2);
 await jobs.finish._handler(h.ctx,{jobId:next.jobId,attempt:2,result:scan});assert.equal(h.rows.get(first.jobId).attempt,1);assert.equal(h.rows.get(next.jobId).status,'succeeded');
 console.log('RETRY RECEIPT: succeeded page attempt=1 reused; failed page attempt=1 -> attempt=2 -> succeeded.');
});

test('daily cap exposes midnight IST retry time only while the current app counter is exhausted',async()=>{
 const h=harness(),id=await jobs.enqueue._handler(h.ctx,h.args);
 const {visionDay,nextVisionReset,dailyVisionMessage}=await import('../src/vision-limits.js');
 const now=Date.now();h.rows.set('today',{table:'visionAppDaily',day:visionDay(now),pages:400});
 await jobs.finish._handler(h.ctx,{jobId:id,attempt:1,error:'Uncaught ConvexError: Scan reading stopped: HealthStats has reached its app-wide daily limit of 400 vision pages. Try again tomorrow.'});
 let result=await jobs.get._handler(h.ctx,{sessionKey:h.args.sessionKey,jobId:id});
 assert.equal(result.retryAt,nextVisionReset(now));assert.equal(result.error,dailyVisionMessage(result.retryAt));assert(!result.error.includes('Tap Try again'));
 h.rows.get('today').pages=150;
 result=await jobs.get._handler(h.ctx,{sessionKey:h.args.sessionKey,jobId:id});assert.equal(result.retryAt,undefined);assert.equal(result.error,jobs.READING_FAILURE,'Raising the limit must unlock an old daily failure');
 h.rows.get('today').day='2000-01-01';
 result=await jobs.get._handler(h.ctx,{sessionKey:h.args.sessionKey,jobId:id});assert.equal(result.retryAt,undefined,'Yesterday’s failure must allow retry after reset');
});

test('saved validation errors show the page-specific wording without a Convex stack trace',()=>{
 assert.equal(jobs.failureReason("Uncaught ConvexError: We couldn't read some rows on page 2\n at handler"),"We couldn't read some rows on page 2");
});

test('personal daily cap shows the required message, blocks retry until IST reset and preserves completed pages',async()=>{
 const {USER_AI_LIMIT_MESSAGE}=await import('../src/ai-user-limit.js'),{visionDay,nextVisionReset}=await import('../src/vision-limits.js');
 const h=harness(),completed=await jobs.enqueue._handler(h.ctx,h.args);await jobs.finish._handler(h.ctx,{jobId:completed,attempt:1,result:scan});
 const failed=await jobs.enqueue._handler(h.ctx,{...h.args,page:4});await jobs.finish._handler(h.ctx,{jobId:failed,attempt:1,error:USER_AI_LIMIT_MESSAGE});
 h.rows.set('user-today',{table:'aiUserDaily',ownerId:'user-a',day:visionDay(Date.now()),calls:60});
 const state=await jobs.get._handler(h.ctx,{sessionKey:h.args.sessionKey,jobId:failed});assert.equal(state.error,USER_AI_LIMIT_MESSAGE);assert.equal(state.failureReason,USER_AI_LIMIT_MESSAGE);assert.equal(state.userDailyLimit,true);assert.equal(state.retryAt,nextVisionReset(Date.now()));
 assert.equal((await jobs.get._handler(h.ctx,{sessionKey:h.args.sessionKey,jobId:completed})).status,'succeeded');
 h.rows.get('user-today').day='2000-01-01';const reset=await jobs.get._handler(h.ctx,{sessionKey:h.args.sessionKey,jobId:failed});assert.equal(reset.retryAt,undefined);assert.equal(reset.userDailyLimit,undefined);
 console.log('PERSONAL LIMIT SCREEN: exact daily message; completed page still visible; retry unlocks after midnight IST.');
});
