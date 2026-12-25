// Fictional demo only: this cannot run on a cloud deployment.
import {v,ConvexError} from 'convex/values';
import {action,internalMutation,query} from './_generated/server';
import {internal} from './_generated/api';
import {getAuthUserId} from '@convex-dev/auth/server';
import {isSessionKey} from './fileRules.js';
function local(){if(process.env.GUEST_RECOVERY_DEMO!=='1'||!/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.CONVEX_SITE_URL??''))throw new ConvexError('Local fictional demo only.');}
const scenarioRule=v.union(v.literal('earliest'),v.literal('metadata'),v.literal('cached'),v.literal('scheduled'),v.literal('rotated'),v.literal('image'));
function pdf(n:number){const text=`BT /F1 16 Tf 50 740 Td (Fictional guest report ${n}) Tj 0 -30 Td (Local recovery test - no real patient data) Tj ET`,objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',`<< /Length ${text.length} >>\nstream\n${text}\nendstream`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];let result='%PDF-1.4\n',offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(result.length);result+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`;}const start=result.length;result+=`xref\n0 6\n0000000000 65535 f \n`+offsets.slice(1).map(x=>`${String(x).padStart(10,'0')} 00000 n \n`).join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;return result;}
export const save=internalMutation({args:{sessionKey:v.string(),scenario:v.optional(scenarioRule),files:v.array(v.object({storageId:v.id('_storage'),size:v.number(),name:v.string(),contentType:v.string(),replacement:v.optional(v.id('_storage'))}))},returns:v.any(),handler:async(ctx,{sessionKey,files,scenario='cached'})=>{
 local();if(!isSessionKey(sessionKey)||await getAuthUserId(ctx))throw new ConvexError('Use a signed-out local test browser.');
 const existing=await ctx.db.query('reports').withIndex('by_session',q=>q.eq('sessionKey',sessionKey)).take(3);if(existing.length)throw new ConvexError('This browser already has test reports. Use a new private window for a new guest.');
 const ids=[];for(let i=0;i<files.length;i++){
  const {replacement,...file}=files[i];
  const enhanced=scenario==='earliest'?{}:{serial:i+1,details:{labName:'Fictional laboratory',testType:'Medical report',patientName:'',testDate:''}};
  ids.push(await ctx.db.insert('reports',{...file,sessionKey,uploadId:`guest-demo-${i+1}`,...enhanced}));
  if(replacement){const runId=await ctx.db.insert('filePrivacyRuns',{key:`local-fixture-${file.storageId}`,cutoff:Date.now(),phase:'done',cursor:null,files:1,bytes:file.size,verified:1,deleted:1,oldLinksBlocked:1});
   await ctx.db.insert('filePrivacyCopies',{runId,oldId:file.storageId,newId:replacement,size:file.size,sha256:'local-fictional-fixture',state:'deleted'});}
 }
 if(scenario==='scheduled'){
  const readingId=await ctx.db.insert('visionReadings',{sessionKey,owner:`browser:${sessionKey}`,reportIds:ids,pages:1,createdAt:Date.now()});
  for(const reportId of ids)await ctx.db.insert('visionJobs',{sessionKey,readingId,reportId,page:1,status:'succeeded',attempt:1,createdAt:Date.now(),finishedAt:Date.now(),result:{fixture:true}});
  await ctx.db.insert('evaluationRuns',{sessionKey,kind:'summary',reportIds:ids,engine:'Fictional historical fixture',inputs:ids.map((reportId,i)=>({reportId,storageId:files[i].storageId,name:files[i].name,contentType:files[i].contentType,contentHash:null})),status:'succeeded',startedAt:Date.now(),finishedAt:Date.now()});
 }
 return ids;
}});
export const seed=action({args:{sessionKey:v.string(),scenario:v.optional(scenarioRule)},returns:v.any(),handler:async(ctx,{sessionKey,scenario='cached'}):Promise<any>=>{
 local();if(await getAuthUserId(ctx))throw new ConvexError('Sign out first to try the guest demo.');
 const rows=[],created=[];try{for(let n=1;n<=2;n++){
  const text=pdf(n),image=scenario==='image';
  const blob=image?new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII='),c=>c.charCodeAt(0))],{type:'image/png'}):new Blob([text],{type:'application/pdf'});
  const storageId=await ctx.storage.store(blob);created.push(storageId);
  let replacement;if(scenario==='rotated'){replacement=await ctx.storage.store(blob);created.push(replacement);}
  rows.push({storageId,size:blob.size,name:`Fictional guest report ${n}.${image?'png':'pdf'}`,contentType:blob.type,text,...(replacement?{replacement}:{})});
 }
  const ids=await ctx.runMutation(internal.guestRecoveryLocal.save,{sessionKey,scenario,files:rows.map(({text,...row})=>row)});
  for(const row of rows)if(row.replacement)await ctx.storage.delete(row.storageId);
  return rows.map((row,i)=>({id:ids[i],name:row.name,size:row.size,text:row.text,contentType:row.contentType}));
 }catch{for(const id of created)await ctx.storage.delete(id);throw new ConvexError('Guest demo could not be created. Sign out and use a new private window for a new guest.');}
}});

export const checkRelated=query({args:{sessionKey:v.string()},returns:v.object({readings:v.number(),jobs:v.number(),evaluations:v.number()}),handler:async(ctx,{sessionKey})=>{
 local();const owner=await getAuthUserId(ctx);if(!owner||!isSessionKey(sessionKey))throw new ConvexError('Not found');
 const count=async(table:'visionReadings'|'visionJobs'|'evaluationRuns')=>(await ctx.db.query(table).withIndex('by_session',q=>q.eq('sessionKey',sessionKey)).take(25)).filter(row=>row.ownerId===owner).length;
 return {readings:await count('visionReadings'),jobs:await count('visionJobs'),evaluations:await count('evaluationRuns')};
}});
