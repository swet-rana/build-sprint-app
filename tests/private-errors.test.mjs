import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {safeErrorMessage,safeErrorFields,parsePrivateJson} from '../src/safe-errors.js';
async function load(file){const result=await build({entryPoints:[file],bundle:true,write:false,platform:'node',format:'esm'});return import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));}
const evaluations=await load('convex/evaluations.ts');
const {createEvaluationLogger}=await load('src/evaluation-log.js');
test('fake report parse failure cannot expose report content in thrown errors, stored errors or console logs',async()=>{
 const logs=[],calls=[],originals={};
 for(const method of ['log','warn','error','info']){originals[method]=console[method];console[method]=(...args)=>logs.push(args.map(String).join(' '));}
 let logger;
 try{
  const fake='{"patientName":"Test Patient","value":"999",';let thrown;
  const ctx={auth:{getUserIdentity:async()=>({subject:'fictional-account|session'})},runQuery:async()=> 'running'};
  try{await evaluations.finish._handler(ctx,{sessionKey:'a'.repeat(64),runId:'fictional-run',outputJson:fake});}catch(error){thrown=error;}
  assert.equal(thrown.message,'Report data could not be read. [evaluation_parse_failed]');
  logger=createEvaluationLogger({mutation:async()=>{throw Error(fake);}},'fictional-session',undefined,{schedule:()=>1,cancel:()=>{},makeId:()=> 'fictional-retry'});
  await logger.begin('report-reading',['fictional-record'],'fictional-reader');
  const writable={auth:ctx.auth,db:{get:async()=>({status:'running',sessionKey:'a'.repeat(64)}),patch:async(_table,_id,patch)=>calls.push(patch)}};
  await evaluations.complete._handler(writable,{sessionKey:'a'.repeat(64),runId:'fictional-run',error:fake});
  const observed=[thrown.message,...logs,JSON.stringify(calls),JSON.stringify(safeErrorFields({error:{message:fake,body:fake}}))].join('\n');
  for(const forbidden of ['Test Patient','999'])assert.equal(observed.includes(forbidden),false);
  assert(logs.some(line=>line==='evaluation_log_failed'));assert.equal(calls[0].status,'failed');
 }finally{logger?.dispose();for(const method of Object.keys(originals))console[method]=originals[method];}
 console.log('PRIVATE ERROR CHECK: parse exception, console output and saved error contain no fictional report content.');
});
test('safe error wording keeps page and limit reasons but rejects extra report text',()=>{
 for(const reason of ["We couldn't read some rows on page 7",'11 rows on page 7 couldn\'t be read','Scan reading stopped: HealthStats has reached its app-wide daily limit of 400 vision pages. Try again tomorrow.','Page 7: No readable text found. Upload a clearer, upright photo or scan.'])assert.equal(safeErrorMessage(reason),reason);
 assert.equal(safeErrorMessage('We couldn\'t read some rows on page 7 Test Patient 999').includes('Test Patient'),false);
 assert.throws(()=>parsePrivateJson('{"value":"999",'),/report_parse_failed/);
 const output={markers:[{name:'fictional test',value:1}],error:'private provider echo'};
 assert.deepEqual(safeErrorFields(output).markers,output.markers);
});

test('malformed model output saves a page-only error without leaking the returned text',async()=>{
 const {read}=await load('convex/vision.ts'),previousFetch=globalThis.fetch,previousKey=process.env.OPENAI_API_KEY;
 const logs=[],records=[],blobs=[],info=console.info;process.env.OPENAI_API_KEY='fictional-key';console.info=(...args)=>logs.push(JSON.stringify(args));
 globalThis.fetch=async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:'{"patientName":"Test Patient","value":"999",'}]}]});
 const ctx={auth:{getUserIdentity:async()=>({subject:'fictional-user|session'})},runMutation:async(_ref,args)=>{if('readingId' in args)return 'fictional-run';records.push(args);return true;},storage:{store:async blob=>{blobs.push(blob);return 'fictional-storage';}}};
 try{
  let failure;try{await read._handler(ctx,{sessionKey:'a'.repeat(64),readingId:'fictional-reading',reportId:'fictional-report',page:7,image:'data:image/jpeg;base64,/9j/AA=='});}catch(error){failure=error;}
  assert.equal(failure.data,"We couldn't read some rows on page 7");
  const saved=JSON.parse(await blobs.at(-1).text());
  for(const text of [failure.message,saved.error,records[0].error,...logs])for(const word of ['Test Patient','999'])assert(!text.includes(word));
  assert.equal(records[0].runId,'fictional-run');assert(saved.error.includes('vision_parse_failed'));
 }finally{globalThis.fetch=previousFetch;console.info=info;if(previousKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=previousKey;}
 console.log('VISION ERROR CHECK: page 7 retained; parse code retained; no report content in thrown, logged or saved error.');
});
