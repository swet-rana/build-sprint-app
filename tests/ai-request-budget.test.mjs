import test from 'node:test';
import assert from 'node:assert/strict';
import {AI_REQUEST_LIMITS,AI_REQUEST_SIZE_MESSAGES} from '../src/ai-request-limits.js';
import {assertAiRequestBudget,inputTokenUpperBound} from '../convex/aiRequestBudget.js';
const request=(text,max_output_tokens=1600)=>({model:'gpt-4.1-mini',store:false,input:[{role:'user',content:[{type:'input_text',text}]}],text:{format:{type:'json_schema',name:'fictional',strict:true,schema:{type:'object',properties:{},additionalProperties:false}}},max_output_tokens});
test('oversized input and output are refused locally without any OpenAI request',()=>{
 let calls=0;const send=(kind,body)=>{assertAiRequestBudget(kind,body);calls++;};
 assert.throws(()=>send('summary',request('fictional '.repeat(10000))),error=>(error.data??error.message)===AI_REQUEST_SIZE_MESSAGES.summary);
 assert.throws(()=>send('matching',request('fictional '.repeat(10000),6000)),error=>(error.data??error.message)===AI_REQUEST_SIZE_MESSAGES.matching);
 for(const kind of ['summary','matching','vision']){const body=request('fictional',AI_REQUEST_LIMITS[kind].output+1);if(kind==='vision')body.input[0].content.push({type:'input_image',image_url:'data:image/jpeg;base64,/9j/AA==',detail:'high'});assert.throws(()=>send(kind,body),error=>(error.data??error.message)===AI_REQUEST_SIZE_MESSAGES[kind]);}
 assert.equal(calls,0);console.log('LOCAL SIZE GATE: oversized input/output refused; OpenAI requests = 0.');
});
test('UTF-8 input, the reply schema and image input all count toward the conservative bound',()=>{
 const body=request('fictional');const initial=inputTokenUpperBound(body);body.input[0].content[0].text='例'.repeat(100);assert(inputTokenUpperBound(body)>initial);
 body.text.format.schema.description='x'.repeat(25000);assert.throws(()=>assertAiRequestBudget('summary',body));
 const vision=request('fictional',10000);vision.input[0].content.push({type:'input_image',image_url:'data:image/jpeg;base64,/9j/AA==',detail:'high'});
 assert(inputTokenUpperBound(vision)>=9954);assertAiRequestBudget('vision',vision);
 const encoded=inputTokenUpperBound(vision);vision.input[0].content[1].image_url='data:image/jpeg;base64,'+'A'.repeat(700000);assert.equal(inputTokenUpperBound(vision),encoded);
});

test('normal matching batches fit and exact input boundaries are enforced',async()=>{
 const {matchingRequest}=await import('../convex/testMatchingRequest.js');
 const rows=Array.from({length:50},(_,i)=>({key:'fictional-key-'+i,name:'Fictional analyte '+i,unit:'fictional',method:'',specimen:'blood'}));
 const body=matchingRequest(rows);assertAiRequestBudget('matching',body);assert.equal(body.max_output_tokens,6000);
 const boundary=request('');boundary.input[0].content[0].text='x'.repeat(AI_REQUEST_LIMITS.summary.input-inputTokenUpperBound(boundary));assert.equal(inputTokenUpperBound(boundary),24000);assertAiRequestBudget('summary',boundary);boundary.input[0].content[0].text+='x';assert.throws(()=>assertAiRequestBudget('summary',boundary));
 console.log('NORMAL MATCHING: 50 fictional names allowed; exact 24,000-token upper bound allowed; 24,001 refused.');
});

const load=async file=>{const {build}=await import('esbuild'),compiled=await build({entryPoints:[file],bundle:true,write:false,platform:'node',format:'esm'});return import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));};
for(const reports of [2,4])test(`normal ${reports}-report summary fits the server budget with unchanged results`,async()=>{
 const {write}=await load('convex/smartSummary.ts'),{smartFacts}=await import('../src/smart-summary-rules.js');
 const comparison={reports:Array.from({length:reports},(_,r)=>({id:'fictional-report-'+r,date:`2026-0${r+1}-15`,pageCount:2,markers:Array.from({length:60},(_,i)=>({key:'fictional-'+i,name:'Fictional test '+i,unit:'fictional',value:(r===reports-1)===(i%2===0)?1:3,referenceText:'0-2',page:2}))}))},facts=smartFacts(comparison);
 const priorFetch=globalThis.fetch,priorKey=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='fictional-key';let calls=0,upperBound;
 const ctx={auth:{getUserIdentity:async()=>({subject:'fictional-user|session'})},runQuery:async(_ref,args)=>args.storageId??{storageId:'fictional-summary',reportIds:comparison.reports.map(r=>r.id)},runMutation:async(_ref,args)=>args.kind?'fictional-run':null,storage:{get:async()=>new Blob([JSON.stringify({comparison})]),store:async()=> 'fictional-output'}};
 globalThis.fetch=async(_url,options)=>{calls++;const body=JSON.parse(options.body);upperBound=inputTokenUpperBound(body);assertAiRequestBudget('summary',body);return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({hits:facts.hits.map(f=>({id:f.id,line:f.lines[0]})),misses:facts.misses.map(f=>({id:f.id,line:f.lines[0]})),questions:[]})}]}]});};
 try{const result=await write._handler(ctx,{sessionKey:'a'.repeat(64),summaryKey:'fictional-summary'});assert.equal(result.available,true);assert.equal(calls,1);assert.equal(result.totalHits,facts.totalHits);assert.equal(result.totalMisses,facts.totalMisses);console.log(`NORMAL SUMMARY: ${reports} reports; ${reports*60} source results; input upper bound = ${upperBound}; accepted.`);}
 finally{globalThis.fetch=priorFetch;if(priorKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=priorKey;}
});

test('oversized saved summary is refused before the provider or daily-call reservation',async()=>{
 const {write}=await load('convex/smartSummary.ts'),{getFunctionName}=await import('convex/server');
 const comparison={reports:[{id:'fictional-report',date:'2026-01-15',pageCount:1,markers:[{key:'fictional',name:'Fictional test',value:1,unit:'x'.repeat(30000),referenceText:'0-2',page:1}]}]},saved=[];
 const priorFetch=globalThis.fetch,priorKey=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='fictional-key';let calls=0,reserved=0;
 globalThis.fetch=async()=>{calls++;throw Error('Must not call provider');};
 const ctx={auth:{getUserIdentity:async()=>({subject:'fictional-user|session'})},runQuery:async(_ref,args)=>args.storageId??{storageId:'fictional-summary',reportIds:['fictional-report']},runMutation:async(ref,args)=>{if(getFunctionName(ref)==='aiUsage:reserve')reserved++;return args.kind?'fictional-run':null;},storage:{get:async()=>new Blob([JSON.stringify({comparison})]),store:async blob=>{saved.push(JSON.parse(await blob.text()));return 'fictional-output';}}};
 try{const result=await write._handler(ctx,{sessionKey:'a'.repeat(64),summaryKey:'fictional-summary'});assert.deepEqual(result,{available:false,error:AI_REQUEST_SIZE_MESSAGES.summary});assert.equal(calls,0);assert.equal(reserved,0);assert.equal(saved.at(-1).error,AI_REQUEST_SIZE_MESSAGES.summary);console.log('OVERSIZED SUMMARY: plain refusal; OpenAI requests = 0; daily calls consumed = 0.');}
 finally{globalThis.fetch=priorFetch;if(priorKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=priorKey;}
});

test('unchanged 60-call limit and per-request caps bound standard daily AI cost',async()=>{
 const {USER_DAILY_AI_CALLS}=await import('../src/ai-user-limit.js');assert.equal(USER_DAILY_AI_CALLS,60);
 const ceilings=Object.fromEntries(Object.entries(AI_REQUEST_LIMITS).map(([kind,cap])=>[kind,(cap.input*4+cap.output*16)*USER_DAILY_AI_CALLS/10000000]));
 assert.equal(Math.max(...Object.values(ceilings)),1.344);
 console.log('TOKEN CAPS: summary input=24000 output=1600; matching input=24000 output=6000; vision input=16000 output=10000.');
 console.log('DAILY COST CEILING: 60 calls; standard input $0.40/M, output $1.60/M; maximum $1.344 before taxes and hosting.');
});

test('the existing saved-summary size guard also gives a plain refusal without an AI call',async()=>{
 const {write}=await load('convex/smartSummary.ts'),priorKey=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='fictional-key';
 const ctx={auth:{getUserIdentity:async()=>({subject:'fictional-user|session'})},runQuery:async(_ref,args)=>args.storageId??{storageId:'fictional-summary',reportIds:['fictional-report']},storage:{get:async()=>({size:8000001})},runMutation:async()=>assert.fail('Oversized source must not reserve a call')};
 try{assert.deepEqual(await write._handler(ctx,{sessionKey:'a'.repeat(64),summaryKey:'fictional-summary'}),{available:false,error:AI_REQUEST_SIZE_MESSAGES.summary});}
 finally{if(priorKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=priorKey;}
});
