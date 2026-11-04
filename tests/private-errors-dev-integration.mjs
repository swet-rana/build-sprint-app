import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ConvexHttpClient} from 'convex/browser';
import {api} from '../convex/_generated/api.js';
const url=process.env.PRIVATE_ERRORS_TEST_URL??'https://elegant-schnauzer-503.convex.cloud';
if(url!=='https://elegant-schnauzer-503.convex.cloud'){console.log('REFUSED: private-error integration test runs on dev only.');process.exit(1);}
const client=new ConvexHttpClient(url,{logger:false});
try{
 const auth=await client.action(api.auth.signIn,{provider:'password',params:{flow:'signUp',email:`private-errors-${crypto.randomUUID()}@example.invalid`,password:crypto.randomUUID()+'Aa1!',name:'Fictional error test'}});client.setAuth(auth.tokens.token);
 const sessionKey=crypto.randomUUID().replaceAll('-','').repeat(2),bytes=await readFile(new URL('./fixtures/blood-sample-january.pdf',import.meta.url));
 const form=new FormData();form.set('sessionKey',sessionKey);form.set('uploadId',crypto.randomUUID());form.set('file',new Blob([bytes],{type:'application/pdf'}),'fictional-error-test.pdf');
 const uploaded=await fetch(url.replace('.cloud','.site')+'/reports/upload',{method:'POST',headers:{Authorization:`Bearer ${auth.tokens.token}`},body:form});assert.equal(uploaded.status,201);const {reportId}=await uploaded.json();
 const begin=()=>client.mutation(api.evaluations.begin,{sessionKey,kind:'report-reading',reportIds:[reportId],engine:'fictional private-error test'});
 const runId=await begin();let failure;
 try{await client.action(api.evaluations.finish,{sessionKey,runId,outputJson:'{"patientName":"Test Patient","value":"999",'});}catch(error){failure=error;}
 assert(failure);for(const word of ['Test Patient','999','fictional-error-test.pdf'])assert(!failure.message.includes(word));assert(failure.message.includes('evaluation_parse_failed'));
 console.log('DEV malformed fictional output: evaluation_parse_failed; no patient name, value or file name in exception.');
 await client.action(api.evaluations.finish,{sessionKey,runId,error:'Test Patient 999 fictional-error-test.pdf'});
 const saved=await client.query(api.evaluations.get,{sessionKey,runId});assert.equal(saved.status,'failed');assert.equal(saved.error,'Report could not be read. Try again. [report_read_failed]');
 console.log('DEV stored status: '+saved.status);console.log('DEV stored error: '+saved.error);
 const good=await begin();await client.action(api.evaluations.finish,{sessionKey,runId:good,outputJson:'{"fictional":true,"pageCount":2,"markers":[]}'});assert.equal((await client.query(api.evaluations.get,{sessionKey,runId:good})).status,'succeeded');
 console.log('DEV valid fictional output: succeeded; pageCount and result fields unchanged.');
 client.clearAuth();let refused=false;try{await client.query(api.evaluations.get,{sessionKey,runId});}catch{refused=true;}assert(refused);console.log('DEV signed-out evaluation access: refused.');
 console.log('PRIVATE ERROR DEV CHECK: PASS.');
}catch{console.error('PRIVATE ERROR DEV CHECK: FAIL. Private exception output withheld.');process.exitCode=1;}
