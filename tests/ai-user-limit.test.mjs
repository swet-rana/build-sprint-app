import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundle=await build({entryPoints:['convex/aiUsage.ts'],bundle:true,write:false,platform:'node',format:'esm'});
const {reserveAiCall,reserve}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const MESSAGE="You've reached today's limit for reading reports. Try again tomorrow.";
function harness(){
 const rows=[];return {rows,ctx:{db:{query:()=>({withIndex(_index,predicate){const pairs=[],q={eq(k,v){pairs.push([k,v]);return q;}};predicate(q);return {first:async()=>rows.find(row=>pairs.every(([key,value])=>row[key]===value))??null,take:async()=>[]};}}),insert:async(_table,value)=>{const _id='counter-'+rows.length;rows.push({_id,...value});return _id;},patch:async(_table,id,patch)=>Object.assign(rows.find(row=>row._id===id),patch)}}};
}
test('fictional user is blocked after 60 AI calls while a second user is not blocked',async()=>{
 const {ctx,rows}=harness(),now=Date.parse('2026-11-19T10:00:00Z');
 for(let n=0;n<60;n++)await reserveAiCall(ctx,'fictional-a',now);
 await assert.rejects(reserveAiCall(ctx,'fictional-a',now),error=>error.data===MESSAGE);
 await reserveAiCall(ctx,'fictional-b',now);
 assert.equal(rows.find(row=>row.ownerId==='fictional-a').calls,60);assert.equal(rows.find(row=>row.ownerId==='fictional-b').calls,1);
 console.log('USER A: calls 1–60 allowed; call 61 blocked.');console.log('USER A MESSAGE: '+MESSAGE);console.log('USER B: call 1 allowed; counter = 1.');
});
test('daily counter resets at midnight IST without changing yesterday’s count',async()=>{
 const {ctx,rows}=harness(),before=Date.parse('2026-11-19T18:29:59Z'),after=Date.parse('2026-11-19T18:30:00Z');
 for(let n=0;n<60;n++)await reserveAiCall(ctx,'fictional-a',before);
 await reserveAiCall(ctx,'fictional-a',after);assert.deepEqual(rows.map(row=>[row.day,row.calls]),[['2026-11-19',60],['2026-11-20',1]]);
 console.log('RESET: 00:00 IST; previous day = 60; new day = 1.');
});
test('reservation refuses signed-out callers before changing any counter',async()=>{
 await assert.rejects(reserve._handler({auth:{getUserIdentity:async()=>null}},{}),/Sign in to access your reports/);
});

test('all three server paths block before OpenAI when the shared user counter is exhausted',async()=>{
 const {getFunctionName}=await import('convex/server');
 const modules={};for(const name of ['vision','testMatching','smartSummary']){const compiled=await build({entryPoints:[`convex/${name}.ts`],bundle:true,write:false,platform:'node',format:'esm'});modules[name]=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));}
 const {ctx,rows}=harness(),ownerId='fictional-a',sessionKey='a'.repeat(64);
 for(let n=0;n<60;n++)await reserveAiCall(ctx,ownerId);
 const report={_id:'report',ownerId,sessionKey,storageId:'fictional-storage',name:'fictional.pdf',contentType:'application/pdf'},reading={ownerId,owner:'user:'+ownerId,sessionKey,reportIds:['report'],pages:0,createdAt:Date.now()};
 ctx.auth={getUserIdentity:async()=>({subject:ownerId+'|fictional-session'})};ctx.db.get=async(_table,id)=>id==='report'?report:id==='reading'?reading:rows.find(row=>row._id===id);
 const comparison={reports:[{id:'report',date:'2026-01-15',markers:[{key:'fictional-test',name:'Fictional test',value:1,unit:'fictional',referenceText:'0-2',page:1}]}]};
 const outputs=[];ctx.storage={get:async()=>new Blob([JSON.stringify({comparison})]),store:async blob=>{outputs.push(JSON.parse(await blob.text()));return 'fictional-result';}};
 ctx.runQuery=async(ref,args)=>getFunctionName(ref)==='smartSummary:source'?{storageId:'fictional-summary',reportIds:['report']}:args.storageId;
 ctx.runMutation=async(ref,args)=>{const name=getFunctionName(ref);if(name==='vision:reserve')return modules.vision.reserve._handler(ctx,args);if(name==='testMatching:claim')return modules.testMatching.claim._handler(ctx,args);if(name==='aiUsage:reserve')return reserve._handler(ctx,{});return 'fictional-run';};
 const beforeFetch=globalThis.fetch,beforeKey=process.env.OPENAI_API_KEY;let providerCalls=0;process.env.OPENAI_API_KEY='fictional-key';globalThis.fetch=async()=>{providerCalls++;throw Error('Provider must not be called');};
 try{
  await assert.rejects(modules.vision.read._handler(ctx,{sessionKey,readingId:'reading',reportId:'report',page:1,image:'data:image/jpeg;base64,/9j/AA=='}),error=>error.data===MESSAGE);
  await assert.rejects(modules.testMatching.match._handler(ctx,{sessionKey,reportIds:['report'],entries:[{name:'Fictional unfamiliar analyte',unit:'fictional',specimen:'blood',method:''}]}),error=>error.data===MESSAGE);
  const summary=await modules.smartSummary.write._handler(ctx,{sessionKey,summaryKey:'fictional-summary'});assert.deepEqual(summary,{available:false,error:MESSAGE});
  assert.equal(providerCalls,0);assert.equal(reading.pages,0);assert.equal(rows.find(row=>row.ownerId===ownerId&&row.day).calls,60);assert.equal(outputs.at(-1).error,MESSAGE);
 }finally{globalThis.fetch=beforeFetch;if(beforeKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=beforeKey;}
 console.log('SERVER GATES: scan, name matching and smart summary blocked; OpenAI calls = 0; saved results retained.');
});
