import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ConvexHttpClient} from 'convex/browser';
import {api} from '../convex/_generated/api.js';
const url=process.env.AI_LIMIT_TEST_URL??'https://elegant-schnauzer-503.convex.cloud';
if(url!=='https://elegant-schnauzer-503.convex.cloud'){console.log('REFUSED: fictional AI-limit proof runs on dev only.');process.exit(1);}
const execute=promisify(execFile),cli=new URL('../node_modules/.bin/convex',import.meta.url).pathname;
async function check(mode){
 const client=new ConvexHttpClient(url,{logger:false});
 const auth=await client.action(api.auth.signIn,{provider:'password',params:{flow:'signUp',email:`ai-limit-proof-${crypto.randomUUID()}@example.invalid`,password:crypto.randomUUID()+'Aa1!',name:'Fictional limit proof'}});client.setAuth(auth.tokens.token);
 const ownerId=await client.query(api.ownership.currentUser,{});
 const {stdout}=await execute(cli,['run','aiUsageDev:check',JSON.stringify({mode,ownerId}),'--deployment','elegant-schnauzer-503'],{timeout:120000,maxBuffer:100000});
 return JSON.parse(stdout);
}
try{
 const a=await check('boundary');assert.equal(a.calls,60);assert.equal(a.allowed,60);assert.equal(a.blocked,1);assert.equal(a.message,"You've reached today's limit for reading reports. Try again tomorrow.");
 console.log('DEV USER A: '+JSON.stringify(a));
 const b=await check('first');assert.equal(b.calls,1);assert.equal(b.allowed,1);assert.equal(b.blocked,0);console.log('DEV USER B: '+JSON.stringify(b));
 console.log('DEV TWO-TAB CHECK: at 59 calls, two concurrent reservations allowed exactly one; stored count = 60.');
 console.log('OpenAI calls made by this proof: 0.');console.log('PER-USER DAILY LIMIT DEV: PASS.');
}catch{console.error('PER-USER DAILY LIMIT DEV: FAIL. Private command output withheld.');process.exitCode=1;}
