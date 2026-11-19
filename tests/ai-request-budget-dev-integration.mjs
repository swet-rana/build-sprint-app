import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ConvexHttpClient} from 'convex/browser';
import {api} from '../convex/_generated/api.js';
import {AI_REQUEST_SIZE_MESSAGES} from '../src/ai-request-limits.js';
const url=process.env.AI_BUDGET_TEST_URL??'https://elegant-schnauzer-503.convex.cloud';
if(url!=='https://elegant-schnauzer-503.convex.cloud'){console.log('REFUSED: fictional request-budget tests run on dev only.');process.exit(1);}
const execute=promisify(execFile),cli=new URL('../node_modules/.bin/convex',import.meta.url).pathname;
try{
 const client=new ConvexHttpClient(url,{logger:false}),signed=await client.action(api.auth.signIn,{provider:'password',params:{flow:'signUp',email:`ai-limit-proof-${crypto.randomUUID()}@example.invalid`,password:crypto.randomUUID()+'Aa1!',name:'Fictional budget proof'}});client.setAuth(signed.tokens.token);
 const ownerId=await client.query(api.ownership.currentUser,{}),sessionKey=crypto.randomUUID().replaceAll('-','').repeat(2);
 const count=async()=>{const {stdout}=await execute(cli,['run','aiUsageDev:count',JSON.stringify({ownerId}),'--deployment','elegant-schnauzer-503'],{timeout:60000});return JSON.parse(stdout);};
 const before=await count();assert.equal(before,0);
 const form=new FormData();form.set('sessionKey',sessionKey);form.set('uploadId',crypto.randomUUID());form.set('file',new Blob([await readFile(new URL('./fixtures/blood-sample-january.pdf',import.meta.url))],{type:'application/pdf'}),'fictional-budget.pdf');
 const uploaded=await fetch(url.replace('.cloud','.site')+'/reports/upload',{method:'POST',headers:{Authorization:`Bearer ${signed.tokens.token}`},body:form});assert.equal(uploaded.status,201);const {reportId}=await uploaded.json();
 const entries=Array.from({length:50},(_,i)=>({name:'Fictional unknown '+String(i)+' '+'x'.repeat(170),unit:'u'.repeat(60),method:'m'.repeat(100),specimen:'blood'}));
 let rejected=false;try{await client.action(api.testMatching.match,{sessionKey,reportIds:[reportId],entries});}catch(error){rejected=error.data===AI_REQUEST_SIZE_MESSAGES.matching;}assert(rejected);assert.equal(await count(),0);
 console.log('DEV MATCHING: '+AI_REQUEST_SIZE_MESSAGES.matching);console.log('DEV MATCHING: daily calls before = 0; after = 0.');
 const comparison={reports:[{id:reportId,date:'2026-01-15',pageCount:1,markers:[{key:'fictional',name:'Fictional test',value:1,unit:'x'.repeat(30000),referenceText:'0-2',page:1}]}]};
 // Save a fictional comparison through the existing owner-checked workflow.
 const summaryKey=crypto.randomUUID(),summary=await client.mutation(api.evaluations.begin,{sessionKey,kind:'summary',reportIds:[reportId],engine:'HealthStats comparison and summary renderer v1',runKey:summaryKey});
 await client.action(api.evaluations.finish,{sessionKey,runId:summary,outputJson:JSON.stringify({comparison})});
 const result=await client.action(api.smartSummary.write,{sessionKey,summaryKey});assert.deepEqual(result,{available:false,error:AI_REQUEST_SIZE_MESSAGES.summary});assert.equal(await count(),0);
 console.log('DEV SUMMARY: '+result.error);console.log('DEV SUMMARY: daily calls before = 0; after = 0.');
 console.log('DEV REQUEST BUDGET: PASS. No OpenAI call was reserved or sent.');
}catch{console.error('DEV REQUEST BUDGET: FAIL. Private exception output withheld.');process.exitCode=1;}
