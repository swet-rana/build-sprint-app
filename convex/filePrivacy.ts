import {v} from 'convex/values';
import {internalAction,internalMutation,internalQuery} from './_generated/server';
import {internal} from './_generated/api';
import type {Id} from './_generated/dataModel';
import {currentFile} from './privateFiles';
import {rewriteStorageReferences,scanImageIds} from './privateFileRules.js';
const runArgs={runId:v.id('filePrivacyRuns')};
// Internal functions require authenticated Convex CLI access; none are public.
export const start=internalMutation({args:{key:v.string()},returns:v.id('filePrivacyRuns'),handler:async(ctx,{key})=>{
 const previous=await ctx.db.query('filePrivacyRuns').withIndex('by_key',q=>q.eq('key',key)).unique();if(previous)return previous._id;
 return ctx.db.insert('filePrivacyRuns',{key,cutoff:Date.now(),phase:'snapshot',cursor:null,files:0,bytes:0,verified:0,deleted:0,oldLinksBlocked:0});
}});
export const state=internalQuery({args:runArgs,returns:v.any(),handler:(ctx,{runId})=>ctx.db.get('filePrivacyRuns',runId)});
export const snapshot=internalMutation({args:runArgs,returns:v.null(),handler:async(ctx,{runId})=>{
 const run=await ctx.db.get('filePrivacyRuns',runId);if(!run||run.phase!=='snapshot')return null;
 const page=await ctx.db.system.query('_storage').order('asc').paginate({cursor:run.cursor,numItems:25});let files=0,bytes=0,reached=false;
 for(const file of page.page){
  if(file._creationTime>run.cutoff){reached=true;break;}
  await ctx.db.insert('filePrivacyCopies',{runId,oldId:file._id,size:file.size,sha256:file.sha256,...(file.contentType?{contentType:file.contentType}:{}),state:'pending'});files++;bytes+=file.size;
 }
 await ctx.db.patch('filePrivacyRuns',runId,{files:run.files+files,bytes:run.bytes+bytes,cursor:page.continueCursor,...(page.isDone||reached?{phase:'copy',cursor:null}:{})});return null;
}});
export const batch=internalQuery({args:{...runArgs,state:v.string()},returns:v.any(),handler:(ctx,{runId,state})=>ctx.db.query('filePrivacyCopies').withIndex('by_run_state',q=>q.eq('runId',runId).eq('state',state)).take(10)});
export const mappings=internalQuery({args:{...runArgs,cursor:v.union(v.string(),v.null())},returns:v.any(),handler:(ctx,{runId,cursor})=>ctx.db.query('filePrivacyCopies').withIndex('by_run',q=>q.eq('runId',runId)).paginate({cursor,numItems:100})});
export const metadata=internalQuery({args:{storageId:v.id('_storage')},returns:v.any(),handler:(ctx,{storageId})=>ctx.db.system.get('_storage',storageId)});
export const copied=internalMutation({args:{id:v.id('filePrivacyCopies'),newId:v.id('_storage')},returns:v.null(),handler:async(ctx,{id,newId})=>{
 const row=await ctx.db.get('filePrivacyCopies',id);if(!row||row.state!=='pending')throw Error('Copy state changed; original retained.');
 const meta=await ctx.db.system.get('_storage',newId);
 if(newId===row.oldId||!meta||meta.sha256!==row.sha256||meta.size!==row.size||meta.contentType!==(row.contentType??undefined))throw Error('Copy verification failed; original retained.');
 await ctx.db.patch('filePrivacyCopies',id,{newId,state:'copied',expectedSha:meta.sha256,expectedSize:meta.size});return null;
}});
export const phase=internalMutation({args:{...runArgs,from:v.string(),to:v.string()},returns:v.null(),handler:async(ctx,{runId,from,to})=>{
 const run=await ctx.db.get('filePrivacyRuns',runId);if(run?.phase===from)await ctx.db.patch('filePrivacyRuns',runId,{phase:to,cursor:null});return null;
}});
export const rewritten=internalMutation({args:{id:v.id('filePrivacyCopies'),newId:v.id('_storage')},returns:v.null(),handler:async(ctx,{id,newId})=>{
 const row=await ctx.db.get('filePrivacyCopies',id);if(!row||!row.newId||row.state!=='copied')throw Error('Rewrite state changed; original retained.');
 const meta=await ctx.db.system.get('_storage',newId);if(!meta)throw Error('Replacement unavailable; original retained.');
 if(newId!==row.newId){
  await ctx.db.insert('filePrivacyCopies',{runId:row.runId,oldId:row.newId,newId,size:row.size,sha256:row.sha256,state:'ready',temporary:true,expectedSha:meta.sha256,expectedSize:meta.size});
 }
 await ctx.db.patch('filePrivacyCopies',id,{newId,state:'ready',expectedSha:meta.sha256,expectedSize:meta.size});return null;
}});
// Repoint references in transactions. New writers also resolve through this
// same journal, so an in-flight read cannot reintroduce a deleted storage ID.
export const repoint=internalMutation({args:{...runArgs,table:v.union(v.literal('reports'),v.literal('evaluationRuns'))},returns:v.null(),handler:async(ctx,{runId,table})=>{
 const run=await ctx.db.get('filePrivacyRuns',runId);if(!run)return null;
 const page=await ctx.db.query(table).order('asc').paginate({cursor:run.cursor,numItems:25});
 for(const row of page.page){
  if('storageId'in row){const storageId=await currentFile(ctx,row.storageId);if(storageId!==row.storageId)await ctx.db.patch('reports',row._id,{storageId});}
  else{
   const inputs=[];for(const input of row.inputs)inputs.push({...input,storageId:await currentFile(ctx,input.storageId)});
   const outputStorageId=row.outputStorageId?await currentFile(ctx,row.outputStorageId):undefined;
   const scanStorageIds=[];for(const id of row.scanStorageIds??[])scanStorageIds.push(await currentFile(ctx,id));
   await ctx.db.patch('evaluationRuns',row._id,{inputs,...(outputStorageId?{outputStorageId}:{}),...(scanStorageIds.length?{scanStorageIds}:{})});
  }
 }
 await ctx.db.patch('filePrivacyRuns',runId,{cursor:page.continueCursor,...(page.isDone?{phase:table==='reports'?'evaluations':'index-images',cursor:null}:{})});return null;
}});
export const outputBatch=internalQuery({args:{cursor:v.union(v.string(),v.null())},returns:v.any(),handler:(ctx,{cursor})=>ctx.db.query('evaluationRuns').order('asc').paginate({cursor,numItems:10})});
export const images=internalMutation({args:{runId:v.id('evaluationRuns'),ids:v.array(v.id('_storage'))},returns:v.null(),handler:async(ctx,{runId,ids})=>{
 const run=await ctx.db.get('evaluationRuns',runId);if(!run)return null;const scanStorageIds=[];
 for(const id of ids){const next=await currentFile(ctx,id);if(!await ctx.db.system.get('_storage',next))throw Error('Referenced scan image unavailable; originals retained.');scanStorageIds.push(next);}
 if(scanStorageIds.length)await ctx.db.patch('evaluationRuns',runId,{scanStorageIds});return null;
}});
export const advance=internalMutation({args:{...runArgs,cursor:v.string(),done:v.boolean()},returns:v.null(),handler:async(ctx,{runId,cursor,done})=>{await ctx.db.patch('filePrivacyRuns',runId,{cursor,...(done?{phase:'delete',cursor:null}:{})});return null;}});
export const remove=internalMutation({args:{id:v.id('filePrivacyCopies'),before:v.number()},returns:v.null(),handler:async(ctx,{id})=>{
 const row=await ctx.db.get('filePrivacyCopies',id);if(!row||row.state!=='ready'||!row.newId)return null;
 const active=await ctx.db.get('filePrivacyRuns',row.runId);if(active?.phase!=='delete')throw Error('References have not been updated; old file retained.');
 const target=await currentFile(ctx,row.newId),meta=await ctx.db.system.get('_storage',target);
 if(!meta||meta.sha256!==row.expectedSha||meta.size!==row.expectedSize)throw Error('Final copy verification failed; old file retained.');
 await ctx.storage.delete(row.oldId);await ctx.db.patch('filePrivacyCopies',id,{state:'deleted'});
 const run=await ctx.db.get('filePrivacyRuns',row.runId);if(run)await ctx.db.patch('filePrivacyRuns',run._id,{deleted:run.deleted+(row.temporary?0:1),verified:run.verified+(row.temporary?0:1)});return null;
}});
export const blocked=internalMutation({args:{...runArgs,count:v.number()},returns:v.null(),handler:async(ctx,{runId,count})=>{const run=await ctx.db.get('filePrivacyRuns',runId);if(run)await ctx.db.patch('filePrivacyRuns',runId,{oldLinksBlocked:run.oldLinksBlocked+count});return null;}});
export const step=internalAction({args:runArgs,returns:v.any(),handler:async(ctx,{runId}):Promise<any>=>{
 const run=await ctx.runQuery(internal.filePrivacy.state,{runId});if(!run)throw Error('Migration not found.');
 if(run.phase==='snapshot')await ctx.runMutation(internal.filePrivacy.snapshot,{runId});
 else if(run.phase==='copy'){
  const rows=await ctx.runQuery(internal.filePrivacy.batch,{runId,state:'pending'});
  for(let offset=0;offset<rows.length;offset+=3)await Promise.all(rows.slice(offset,offset+3).map(async row=>{const blob=await ctx.storage.get(row.oldId);if(!blob)throw Error('Source file missing; migration stopped without deleting files.');const newId=await ctx.storage.store(blob);await ctx.runMutation(internal.filePrivacy.copied,{id:row._id,newId});}));
  if(!rows.length)await ctx.runMutation(internal.filePrivacy.phase,{runId,from:'copy',to:'rewrite'});
 }else if(run.phase==='rewrite'){
  const rows=await ctx.runQuery(internal.filePrivacy.batch,{runId,state:'copied'}),map=new Map<string,string>();let cursor=null,done=false;
  while(!done){const page:any=await ctx.runQuery(internal.filePrivacy.mappings,{runId,cursor});for(const row of page.page)if(row.newId)map.set(row.oldId,row.newId);cursor=page.continueCursor;done=page.isDone;}
  for(const row of rows){if(!row.newId)throw Error("Verified copy missing; old file retained.");let newId=row.newId;
   if(row.contentType?.includes('json')){
    const blob=await ctx.storage.get(newId);if(!blob)throw Error('Copied result unavailable; old file retained.');
    const text=await blob.text();let value;try{value=JSON.parse(text);}catch{throw Error('Result file is not valid JSON; old file retained.');}
    const rewritten=rewriteStorageReferences(value,map);if(JSON.stringify(value)!==JSON.stringify(rewritten))newId=await ctx.storage.store(new Blob([JSON.stringify(rewritten)],{type:blob.type}));
   }
   await ctx.runMutation(internal.filePrivacy.rewritten,{id:row._id,newId});
  }
  if(!rows.length)await ctx.runMutation(internal.filePrivacy.phase,{runId,from:'rewrite',to:'reports'});
 }else if(run.phase==='reports'||run.phase==='evaluations')await ctx.runMutation(internal.filePrivacy.repoint,{runId,table:run.phase==='reports'?'reports':'evaluationRuns'});
 else if(run.phase==='index-images'){
  const page=await ctx.runQuery(internal.filePrivacy.outputBatch,{cursor:run.cursor});
  for(const record of page.page)if(record.outputStorageId){
   const storageId=await ctx.runQuery(internal.privateFiles.resolve,{storageId:record.outputStorageId}),blob=await ctx.storage.get(storageId);if(!blob)throw Error('Result file unavailable; originals retained.');
   let value;try{value=JSON.parse(await blob.text());}catch{throw Error('Result file is not valid JSON; originals retained.');}
   const ids=(record.scanStorageIds?.length?record.scanStorageIds:/^OpenAI .* vision \/ page \d+$/.test(record.engine)?scanImageIds(value):[]) as Id<'_storage'>[];await ctx.runMutation(internal.filePrivacy.images,{runId:record._id,ids});
  }
  await ctx.runMutation(internal.filePrivacy.advance,{runId,cursor:page.continueCursor,done:page.isDone});
 }else if(run.phase==='delete'){
  const rows=await ctx.runQuery(internal.filePrivacy.batch,{runId,state:'ready'});let blocked=0;
  for(let offset=0;offset<rows.length;offset+=3)await Promise.all(rows.slice(offset,offset+3).map(async row=>{
   // URL exists only in server memory for this revocation check. Never returned,
   // persisted, logged, or sent to a browser. Read headers only, no file content.
   const oldUrl=await ctx.storage.getUrl(row.oldId);if(!oldUrl)throw Error('Old-link verification unavailable; migration paused.');
   const before=(await fetch(oldUrl,{method:'HEAD',redirect:'manual'})).status;if(before!==200)throw Error('Old-link baseline failed; migration paused.');
   await ctx.runMutation(internal.filePrivacy.remove,{id:row._id,before});
   const after=(await fetch(oldUrl,{method:'HEAD',redirect:'manual',headers:{'Cache-Control':'no-cache'}})).status;
   if(after!==404&&after!==410)throw Error('Old link still responds; migration paused.');if(!row.temporary)blocked++;
   if(run.probeOldId===row.oldId)await ctx.runMutation(internal.filePrivacy.recordProof,{runId,before,after});
  }));
  if(blocked)await ctx.runMutation(internal.filePrivacy.blocked,{runId,count:blocked});
  if(!rows.length)await ctx.runMutation(internal.filePrivacy.phase,{runId,from:'delete',to:'complete'});
 }
 const state=await ctx.runQuery(internal.filePrivacy.state,{runId});if(!state)throw Error('Migration not found.');return {phase:state.phase,files:state.files,bytes:state.bytes,verified:state.verified,migrated:state.deleted,oldLinksBlocked:state.oldLinksBlocked};
}});

export const probe=internalQuery({args:{reportId:v.optional(v.id('reports'))},returns:v.id('_storage'),handler:async(ctx,{reportId})=>{
 const report=reportId?await ctx.db.get('reports',reportId):(await ctx.db.query('reports').order('asc').take(1))[0];if(!report)throw Error('No report available for the old-link check.');return report.storageId;
}});
export const recordProof=internalMutation({args:{...runArgs,before:v.number(),after:v.number()},returns:v.null(),handler:async(ctx,{runId,before,after})=>{await ctx.db.patch('filePrivacyRuns',runId,{proofBefore:before,proofAfter:after});return null;}});
export const run=internalAction({args:{key:v.string(),reportId:v.optional(v.id('reports'))},returns:v.any(),handler:async(ctx,{key,reportId}):Promise<any>=>{
 const runId=await ctx.runMutation(internal.filePrivacy.start,{key});
 const initial=await ctx.runQuery(internal.filePrivacy.state,{runId});if(initial?.phase==='complete')return {phase:'complete',files:initial.files,migrated:initial.deleted,verified:initial.verified,oldLinksBlocked:initial.oldLinksBlocked,oldUrlBefore:initial.proofBefore??null,oldUrlAfter:initial.proofAfter??null};
 let oldUrl:string|null=null,before=initial?.proofBefore;
 if(initial?.proofAfter===undefined){
  const storageId=initial?.probeOldId??await ctx.runQuery(internal.filePrivacy.probe,{...(reportId?{reportId}:{})});
  // This diagnostic URL never leaves this server action's memory.
  oldUrl=await ctx.storage.getUrl(storageId);if(!oldUrl)throw Error('Old-link baseline unavailable.');
  try{before=(await fetch(oldUrl,{method:'HEAD',redirect:'manual'})).status;}catch{throw Error('Old-link baseline request failed.');}
  if(before!==200)throw Error('Old-link baseline did not load.');
  await ctx.runMutation(internal.filePrivacy.setProbe,{runId,storageId});
 }
 let state:any;do{state=await ctx.runAction(internal.filePrivacy.step,{runId});}while(state.phase!=='complete');
 let after=initial?.proofAfter;if(oldUrl)try{after=(await fetch(oldUrl,{method:'HEAD',redirect:'manual',headers:{'Cache-Control':'no-cache'}})).status;}catch{throw Error('Old-link revocation request failed.');}
 if(after!==404&&after!==410)throw Error('Old link still loads.');
 await ctx.runMutation(internal.filePrivacy.recordProof,{runId,before:before!,after:after!});return {...state,oldUrlBefore:before,oldUrlAfter:after};
}});
// Internal, dev-only fixture helper. It cannot be called from the browser or
// used on production; the fixture has no patient or clinical content.
export const fictionalScan=internalAction({args:{runId:v.id('evaluationRuns')},returns:v.null(),handler:async(ctx,{runId})=>{
 if(process.env.CONVEX_SITE_URL!=='https://elegant-schnauzer-503.convex.site')throw Error('Fictional scan fixture is dev-only.');
 const image=await ctx.storage.store(new Blob([new Uint8Array([255,216,255,217])],{type:'image/jpeg'}));
 const output=await ctx.storage.store(new Blob([JSON.stringify({imageStorageId:image,page:1,tests:[]})],{type:'application/json'}));
 const run=await ctx.runQuery(internal.filePrivacy.fixtureRun,{runId});if(!run)throw Error('Fictional evaluation missing.');
 await ctx.runMutation(internal.evaluations.complete,{runId,sessionKey:run.sessionKey,outputStorageId:output,scanStorageIds:[image]});return null;
}});
export const fixtureRun=internalQuery({args:{runId:v.id('evaluationRuns')},returns:v.any(),handler:(ctx,{runId})=>ctx.db.get('evaluationRuns',runId)});

export const setProbe=internalMutation({args:{...runArgs,storageId:v.id('_storage')},returns:v.null(),handler:async(ctx,{runId,storageId})=>{await ctx.db.patch('filePrivacyRuns',runId,{probeOldId:storageId,proofBefore:200});return null;}});
export const startFictional=internalMutation({args:{key:v.string(),reportId:v.id('reports'),runIds:v.array(v.id('evaluationRuns'))},returns:v.null(),handler:async(ctx,{key,reportId,runIds})=>{
 if(process.env.CONVEX_SITE_URL!=='https://elegant-schnauzer-503.convex.site')throw Error('Fictional file fixture is dev-only.');
 const report=await ctx.db.get('reports',reportId);if(!report||report.name!=='fictional-private-file.pdf')throw Error('Fictional report required.');
 const ids=new Set<Id<'_storage'>>([report.storageId]);
 for(const id of runIds){const record=await ctx.db.get('evaluationRuns',id);if(!record||record.ownerId!==report.ownerId||!record.reportIds.includes(reportId)||!record.engine.startsWith('fictional private-file'))throw Error('Fictional owner mismatch.');if(record.outputStorageId)ids.add(record.outputStorageId);for(const image of record.scanStorageIds??[])ids.add(image);}
 const existing=await ctx.db.query('filePrivacyRuns').withIndex('by_key',q=>q.eq('key',key)).unique();if(existing)return null;
 const runId=await ctx.db.insert('filePrivacyRuns',{key,cutoff:Date.now(),phase:'copy',cursor:null,files:ids.size,bytes:0,verified:0,deleted:0,oldLinksBlocked:0});
 for(const oldId of ids){const file=await ctx.db.system.get('_storage',oldId);if(!file)throw Error('Fictional file unavailable.');await ctx.db.insert('filePrivacyCopies',{runId,oldId,size:file.size,sha256:file.sha256,...(file.contentType?{contentType:file.contentType}:{}),state:'pending'});}
 return null;
}});
export const status=internalQuery({args:{key:v.string()},returns:v.any(),handler:async(ctx,{key})=>{
 const run=await ctx.db.query('filePrivacyRuns').withIndex('by_key',q=>q.eq('key',key)).unique();if(!run)return null;
 return {phase:run.phase,files:run.files,migrated:run.deleted,verified:run.verified,oldLinksBlocked:run.oldLinksBlocked,oldUrlBefore:run.proofBefore??null,oldUrlAfter:run.proofAfter??null};
}});
// Short CLI requests keep a large rotation below individual action time limits.
export const begin=internalAction({args:{key:v.string()},returns:v.id('filePrivacyRuns'),handler:async(ctx,{key}):Promise<Id<'filePrivacyRuns'>>=>{
 const runId=await ctx.runMutation(internal.filePrivacy.start,{key}),run=await ctx.runQuery(internal.filePrivacy.state,{runId});
 if(run?.proofBefore===undefined){
  const storageId=await ctx.runQuery(internal.filePrivacy.probe,{}),url=await ctx.storage.getUrl(storageId);if(!url)throw Error('Old-link baseline unavailable.');
  let status;try{status=(await fetch(url,{method:'HEAD',redirect:'manual'})).status;}catch{throw Error('Old-link baseline request failed.');}if(status!==200)throw Error('Old-link baseline did not load.');
  await ctx.runMutation(internal.filePrivacy.setProbe,{runId,storageId});
 }
 return runId;
}});
export const verifyPage=internalQuery({args:{...runArgs,cursor:v.union(v.string(),v.null())},returns:v.any(),handler:async(ctx,{runId,cursor})=>{
 const page=await ctx.db.query('filePrivacyCopies').withIndex('by_run',q=>q.eq('runId',runId)).paginate({cursor,numItems:50});let retired=0,verified=0;
 for(const row of page.page){
  if(row.temporary)continue;
  if(row.state!=='deleted'||!row.newId||await ctx.db.system.get('_storage',row.oldId))throw Error('An old file has not been retired.');
  const target=await currentFile(ctx,row.newId),file=await ctx.db.system.get('_storage',target);
  if(!file||file.sha256!==row.expectedSha||file.size!==row.expectedSize)throw Error('A replacement failed final verification.');retired++;verified++;
 }
 return {cursor:page.continueCursor,done:page.isDone,retired,verified};
}});
export const verify=internalAction({args:{key:v.string()},returns:v.any(),handler:async(ctx,{key}):Promise<any>=>{
 const runId=await ctx.runMutation(internal.filePrivacy.start,{key}),run=await ctx.runQuery(internal.filePrivacy.state,{runId});if(run?.phase!=='complete')throw Error('Migration is not complete.');
 let cursor=null,done=false,retiredFiles=0,verifiedFiles=0;
 while(!done){const page:any=await ctx.runQuery(internal.filePrivacy.verifyPage,{runId,cursor});retiredFiles+=page.retired;verifiedFiles+=page.verified;cursor=page.cursor;done=page.done;}
 if(retiredFiles!==run.files||verifiedFiles!==run.files)throw Error('Final file totals do not agree.');
 return {phase:run.phase,files:run.files,migrated:run.deleted,verifiedFiles,retiredFiles,networkLinkChecksSaved:run.oldLinksBlocked,oldUrlBefore:run.proofBefore??null,oldUrlAfter:run.proofAfter??null};
}});
