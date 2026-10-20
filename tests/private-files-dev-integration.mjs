import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ConvexHttpClient} from 'convex/browser';
import {api} from '../convex/_generated/api.js';
const execute=promisify(execFile),url=process.env.PRIVATE_FILES_TEST_URL??'https://elegant-schnauzer-503.convex.cloud';
if(url!=='https://elegant-schnauzer-503.convex.cloud'){console.log('REFUSED: fictional private-file tests run on dev only.');process.exit(1);}
const site=url.replace('.cloud','.site'),sessionKey=crypto.randomUUID().replaceAll('-','').repeat(2),cli=new URL('../node_modules/.bin/convex',import.meta.url).pathname;
async function operator(name,args){try{const {stdout}=await execute(cli,['run',name,JSON.stringify(args),'--deployment','elegant-schnauzer-503'],{maxBuffer:2e6,timeout:660000});return stdout.trim()?JSON.parse(stdout):null;}catch(error){console.error('Internal test operation failed; private command output withheld.');throw Error('Private-file test operator failed.');}}
async function account(label){const client=new ConvexHttpClient(url,{logger:false});const result=await client.action(api.auth.signIn,{provider:'password',params:{flow:'signUp',email:`files-${label}-${crypto.randomUUID()}@example.invalid`,password:crypto.randomUUID()+'Aa1!',name:'Fictional file access test'}});client.setAuth(result.tokens.token);return {client,token:result.tokens.token};}
const a=await account('a'),b=await account('b');
const bytes=await readFile(new URL('./fixtures/blood-sample-january.pdf',import.meta.url)),form=new FormData();form.set('sessionKey',sessionKey);form.set('uploadId',crypto.randomUUID());form.set('file',new Blob([bytes],{type:'application/pdf'}),'fictional-private-file.pdf');
const uploaded=await fetch(site+'/reports/upload',{method:'POST',headers:{Authorization:`Bearer ${a.token}`},body:form});assert.equal(uploaded.status,201);const {reportId}=await uploaded.json();
const resultRun=await a.client.mutation(api.evaluations.begin,{sessionKey,kind:'summary',reportIds:[reportId],engine:'fictional private-file test'});await a.client.action(api.evaluations.finish,{sessionKey,runId:resultRun,outputJson:'{"fictional":true,"pages":1}'});
const scanRun=await a.client.mutation(api.evaluations.begin,{sessionKey,kind:'report-reading',reportIds:[reportId],engine:'fictional private-file scan'});await operator('filePrivacy:fictionalScan',{runId:scanRun});
async function checks(label){
 for(const [kind,path,method,body]of [['original','/reports/open','POST',JSON.stringify({sessionKey,reportId})],['result',`/evaluations/output?runId=${resultRun}`,'GET'],['scan',`/evaluations/scan?runId=${scanRun}`,'GET']]){
  for(const [who,token,status]of [['A',a.token,200],['B',b.token,404],['signed out',null,404]]){
   const result=await fetch(site+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body}:{})});assert.equal(result.status,status,kind+' '+who);
   if(status===404)assert.equal((await result.json()).error,'Not found');
   else{const actual=new Uint8Array(await result.arrayBuffer());if(kind==='original')assert.deepEqual(actual,new Uint8Array(bytes));if(kind==='result')assert.deepEqual(JSON.parse(new TextDecoder().decode(actual)),{fictional:true,pages:1});}
   console.log(`${label} ${kind}: ${who} = ${status}${status===404?' Not found':''}`);
  }
 }
}
await checks('BEFORE');
const existing=await operator('filePrivacy:run',{key:'private-files-v1'});console.log('DEV existing-file migration:',JSON.stringify(existing));
const key='fictional-file-proof-'+reportId;await operator('filePrivacy:startFictional',{key,reportId,runIds:[resultRun,scanRun]});
const result=await operator('filePrivacy:run',{key,reportId});assert.equal(result.phase,'complete');assert.equal(result.files,result.migrated);assert.equal(result.files,result.verified);assert.equal(result.files,result.oldLinksBlocked);assert.equal(result.oldUrlBefore,200);assert([404,410].includes(result.oldUrlAfter));
console.log('DEV fictional proof migration:',JSON.stringify(result));console.log(`OLD URL: captured before migration = ${result.oldUrlBefore}; after migration = ${result.oldUrlAfter}; URL never printed or saved.`);
await checks('AFTER');
console.log('PRIVATE FILE ACCESS DEV: PASS. Original bytes and fictional result fields unchanged.');
