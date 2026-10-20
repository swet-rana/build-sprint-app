import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ConvexHttpClient} from 'convex/browser';
import {api} from '../convex/_generated/api.js';
const url=process.env.OWNERSHIP_TEST_URL??'https://elegant-schnauzer-503.convex.cloud';
if(!url.includes('elegant-schnauzer-503')&&!process.argv.includes('--allow-prod')){console.log('REFUSED: ownership tests default to dev; production requires --allow-prod.');process.exit(1);}
const site=url.replace('.convex.cloud','.convex.site'),sessionKey='c'.repeat(64);
async function account(label){
 const client=new ConvexHttpClient(url,{logger:false}),email=`ownership-${label}-${crypto.randomUUID()}@example.invalid`;
 const result=await client.action(api.auth.signIn,{provider:'password',params:{flow:'signUp',email,password:crypto.randomUUID()+'Aa1!',name:'Fictional ownership test'}});
 assert(result.tokens?.token,'Test sign-in must issue a token');client.setAuth(result.tokens.token);
 return {client,token:result.tokens.token};
}
const a=await account('a'),b=await account('b');console.log('DEV: two fictional accounts signed in using Convex Auth (password provider, not Google).');
const bytes=await readFile(new URL('./fixtures/sample-blood-report.pdf',import.meta.url));
const form=new FormData();form.set('sessionKey',sessionKey);form.set('uploadId',crypto.randomUUID());form.set('file',new Blob([bytes],{type:'application/pdf'}),'fictional-ownership.pdf');
const upload=await fetch(site+'/reports/upload',{method:'POST',headers:{Authorization:`Bearer ${a.token}`},body:form});assert.equal(upload.status,201);const {reportId}=await upload.json();console.log('A upload: HTTP 201.');
async function open(token){return fetch(site+'/reports/open',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({sessionKey,reportId})});}
assert.equal((await open(a.token)).status,200);console.log('A opens own report: HTTP 200.');
assert.equal((await open(b.token)).status,404);console.log('B opens A report with exact report id AND browser key: HTTP 404, Not found.');
assert.equal((await open()).status,404);console.log('Anonymous opens A report: HTTP 404, Not found.');
const listed=await b.client.query(api.reports.list,{sessionKey});assert(!listed.some(r=>r.id===reportId));console.log('B list using A browser key: A report absent.');
async function notFound(operation){await assert.rejects(operation,error=>String(error).includes('Not found'));}
await notFound(b.client.mutation(api.reports.setDeleted,{sessionKey,reportId,deleted:true}));console.log('B changes A report: Not found.');
const runId=await a.client.mutation(api.evaluations.begin,{sessionKey,kind:'summary',reportIds:[reportId],engine:'fictional ownership test'});
await notFound(b.client.query(api.evaluations.get,{sessionKey,runId}));
await notFound(b.client.action(api.evaluations.finish,{sessionKey,runId,outputJson:'{}'}));console.log('B reads or finishes A evaluation: Not found.');
await a.client.action(api.evaluations.finish,{sessionKey,runId,outputJson:'{"fictional":true}'});
const evaluation=await a.client.query(api.evaluations.get,{sessionKey,runId});assert.equal(evaluation.status,'succeeded');
assert.equal((await fetch(evaluation.outputUrl,{headers:{Authorization:`Bearer ${a.token}`}})).status,200);
assert.equal((await fetch(evaluation.outputUrl,{headers:{Authorization:`Bearer ${b.token}`}})).status,404);
assert.equal((await fetch(evaluation.outputUrl)).status,404);console.log('Evaluation output: A HTTP 200; B HTTP 404; anonymous HTTP 404.');
await notFound(b.client.mutation(api.vision.begin,{sessionKey,reportIds:[reportId]}));console.log('B starts scan using A report: Not found.');
await notFound(b.client.action(api.testMatching.match,{sessionKey,reportIds:[reportId],entries:[]}));console.log('B matches tests using A report: Not found.');
const readingId=await a.client.mutation(api.vision.begin,{sessionKey,reportIds:[reportId]});
await notFound(b.client.query(api.visionJobs.statuses,{sessionKey,readingId}));console.log('B reads A scan statuses: Not found.');
await a.client.mutation(api.reports.setDeleted,{sessionKey,reportId,deleted:true});console.log('Fictional report moved to trash by its owner.');
console.log('DEV OWNERSHIP INTEGRATION: PASS.');
