import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
const production=process.argv.includes('--prod');
if(production&&!process.argv.includes('--allow-prod')){console.log('REFUSED: private-file migration defaults to dev; production requires --prod --allow-prod.');process.exit(1);}
const label=production?'PROD':'DEV',cli=new URL('../node_modules/.bin/convex',import.meta.url).pathname;
console.log(`${label}: starting resumable private-file rotation; no file URLs or report contents will be printed.`);
const execute=promisify(execFile),target=production?['--prod']:['--deployment','elegant-schnauzer-503'];
async function invoke(name,args){const {stdout}=await execute(cli,['run',name,JSON.stringify(args),...target],{maxBuffer:2e6,timeout:660000});return JSON.parse(stdout);}
let result;
try{result=await invoke('filePrivacy:run',{key:'private-files-v1'});}
catch{
 // A lost CLI response does not undo a server action. Poll saved progress,
 // never start a duplicate migration while the original action is running.
 console.log(`${label}: command response interrupted; checking saved migration status.`);
 for(let attempt=0;attempt<120;attempt++){
  const saved=await invoke('filePrivacy:status',{key:'private-files-v1'});
  if(saved?.phase==='complete'){result=saved;break;}
  await new Promise(resolve=>setTimeout(resolve,5000));
 }
 if(!result){console.error('Migration paused. Verified replacements and remaining originals are preserved.');process.exit(1);}
}
assert.equal(result.phase,'complete');assert.equal(result.files,result.migrated);assert.equal(result.files,result.verified);assert.equal(result.files,result.oldLinksBlocked);assert.equal(result.oldUrlBefore,200);assert([404,410].includes(result.oldUrlAfter));
console.log(`${label} migration: ${JSON.stringify(result)}`);
const site=production?'https://zealous-kiwi-423.convex.site':'https://elegant-schnauzer-503.convex.site';
for(const [path,method]of [['/reports/open','POST'],['/evaluations/output','GET'],['/evaluations/scan','GET']]){const response=await fetch(site+path,{method});assert.equal(response.status,404);assert.equal((await response.json()).error,'Not found');console.log(`${label} signed out ${method} ${path}: 404 Not found`);}
console.log(`${label} PRIVATE FILE ROTATION: PASS.`);
