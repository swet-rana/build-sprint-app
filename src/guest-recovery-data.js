export const OLD_REPORT_ADDRESS='https://zealous-kiwi-423.convex.site';
export const RECOVERY_LINK_NOTE='Uploaded without signing up? Get your reports here';
export function recoveryLocation(location){return location.hostname==='healthstats.in'?'new':location.origin===OLD_REPORT_ADDRESS||['localhost','127.0.0.1'].includes(location.hostname)?'old':'none';}
// Read only known HealthStats stores, never authentication/localStorage secrets.
export async function browserRecoveryFiles({site,sessionKey,ownerId,reportStore,retryStore,excludedIds=[],storage,apiUrl}){
 const originals=[],readings=[],summaries=[],excluded=new Set(excludedIds);
 for(const record of await reportStore.list()){
  let scope,key,identity;try{scope=JSON.parse(record.scope);key=JSON.parse(record.key);identity=JSON.parse(record.identity);}catch{continue;}
  if(excluded.has(record.reportId))continue;
  if(scope[0]!==site||scope[1]!==sessionKey||scope[2]&&scope[2]!==ownerId)continue;
  const name=typeof identity?.[2]==='string'?identity[2]:'Medical report';
  if(key[2]==='original'&&record.value instanceof Blob)originals.push({id:record.reportId,name,blob:record.value});
  if(key[2]==='reading')readings.push({id:record.reportId,name,data:record.value});
 }
 for(const job of await retryStore.list())if(job.sessionKey===sessionKey&&(!job.ownerId||job.ownerId===ownerId)&&job.result?.outputJson&&!job.reportIds?.some(id=>excluded.has(id))){let data;try{data=JSON.parse(job.result.outputJson);}catch{data=job.result.outputJson;}summaries.push({data});}
 const references={};
 if(storage){
  const parse=key=>{try{return JSON.parse(storage.getItem(key)||'null');}catch{return null;}};
  const selected=parse('health-history-analysis-reports');if(Array.isArray(selected))references.selectedReportIds=selected.filter(id=>typeof id==='string'&&!excluded.has(id));
  const endpoint=apiUrl||site.replace(/\.convex\.site$/,'.convex.cloud'),pending=parse(`healthstats-pending-vision:${endpoint}:${sessionKey}`);
  if(pending&&Array.isArray(pending.reportIds)&&!pending.reportIds.some(id=>excluded.has(id)))references.pendingReading={readingId:pending.readingId,reportIds:pending.reportIds,status:pending.status};
 }
 return {originals,readings,summaries,references};
}
export async function recoverGuestReports({client,api,sessionKey,ownerId,reportIds,confirmed,openSavedFile}){
 if(!confirmed||!reportIds.length)throw Error('Review the reports and confirm before attaching them.');
 if(typeof openSavedFile!=='function')throw Error('Online saving could not be confirmed.');
 let count=0;for(let offset=0;offset<reportIds.length;offset+=25){const ids=reportIds.slice(offset,offset+25),args={sessionKey,expectedOwnerId:ownerId,reportIds:ids};
  await client.mutation(api.attach,{...args,confirmed:true});
  for(const table of ['evaluationRuns','visionReadings','visionJobs']){let cursor=null,done=false;while(!done){const page=await client.mutation(api.attachRelated,{...args,confirmed:true,table,cursor});cursor=page.cursor;done=page.done;}}
  const checked=await client.query(api.verify,args);if(!checked.verified||checked.count!==ids.length)throw Error('Online saving could not be confirmed. Your browser copies have not been changed.');for(const id of ids)if(await openSavedFile(id)!==true)throw Error('Online saving could not be confirmed.');count+=checked.count;
 }
 return count;
}
export function backupJson(files){return {format:'HealthStats browser backup',version:1,createdAt:new Date().toISOString(),readings:files.readings,summaries:files.summaries,references:files.references};}
