import {safeErrorMessage,safeErrorFields} from './safe-errors.js';
import {withoutPatientNames} from './private-log.js';
import {authClient,signedInOwner} from './auth-client.js';
import {api} from '../convex/_generated/api';
import {memoryRetryStore,browserRetryStore} from './evaluation-retry-store.js';

export function createEvaluationLogger(client,sessionKey,onFailure=()=>console.warn('evaluation_log_failed'),{ownerId,store=memoryRetryStore(),schedule=(fn,ms)=>setTimeout(fn,ms),cancel=clearTimeout,makeId=()=>crypto.randomUUID()}={}){
 let running,timer,delay=1000,closed=false,saving=Promise.resolve();
 async function flush(){
  if(closed)return;
  if(running)return running;
  if(timer){cancel(timer);timer=null;}
  running=(async()=>{
   let failed=false;
   for(const job of await store.list()){
    if(job.sessionKey!==sessionKey||(ownerId&&job.ownerId!==ownerId))continue;
    try{
     if(!job.runId){job.runId=await client.mutation(api.evaluations.begin,{sessionKey,kind:job.kind,reportIds:job.reportIds,engine:job.engine,runKey:job.id});await store.put(job);}
     if(job.result){await client.action(api.evaluations.finish,{sessionKey,runId:job.runId,...safeErrorFields(job.result)});await store.remove(job.id);}
    }catch(error){failed=true;onFailure(Error(safeErrorMessage(error,'Evaluation logging failed. [evaluation_log_failed]')));}
   }
   if(failed&&!closed){timer=schedule(()=>{timer=null;void flush();},delay);timer?.unref?.();delay=Math.min(delay*2,60000);}else delay=1000;
  })().catch(()=>onFailure(Error('Evaluation logging failed. [evaluation_log_failed]'))).finally(()=>{running=null;});
  return running;
 }
 // Serialize saves behind active flushes so a late begin response cannot overwrite a finish.
 function save(job){const pending=saving.then(async()=>{if(running)await running;await store.put(job);await flush();});saving=pending.catch(()=>onFailure(Error('Evaluation logging failed. [evaluation_log_failed]')));return pending;}
 return {
  async begin(kind,reportIds,engine){const id=makeId();await save({id,sessionKey,kind,reportIds,engine,...(ownerId?{ownerId}:{})});return id;},
  async finish(id,output,error){if(!id)return;if(running)await running;const job=await store.get(id);if(!job)return;job.result=error?{error:safeErrorMessage(error),...((error.diagnostics||error.pageCoverage)?{outputJson:JSON.stringify({... (error.diagnostics?{diagnostics:error.diagnostics}:{}),...(error.pageCoverage?{pageCoverage:error.pageCoverage}:{})})}:{})}:{outputJson:JSON.stringify(safeErrorFields(withoutPatientNames(output)))};await save(job);},
  flush,dispose(){closed=true;if(timer)cancel(timer);},
 };
}
let active,activeSession;
export function evaluationLogger(){
 const url=import.meta.env.VITE_CONVEX_URL,sessionKey=localStorage.getItem('health-history-upload-session');
 if(!url||!sessionKey||!signedInOwner())return {begin:async()=>null,finish:async()=>{}};
 if(activeSession!==`${sessionKey}:${signedInOwner()}`){active?.dispose();activeSession=`${sessionKey}:${signedInOwner()}`;active=createEvaluationLogger(authClient(),sessionKey,undefined,{ownerId:signedInOwner(),store:browserRetryStore(()=>console.warn('evaluation_retry_storage_failed'))});void active.flush();}
 return active;
}
if(typeof window!=='undefined')window.addEventListener('online',()=>{void evaluationLogger().flush?.();});
