import {isAiRequestSizeMessage} from '../src/ai-request-limits.js';
import {USER_AI_LIMIT_MESSAGE,USER_DAILY_AI_CALLS} from '../src/ai-user-limit.js';
import {safeErrorMessage,safeErrorCode} from '../src/safe-errors.js';
import {requireUser,assertOwner} from './ownership';
import {v,ConvexError} from 'convex/values';
import {mutation,query,internalMutation,internalAction} from './_generated/server';
import type {QueryCtx,MutationCtx} from './_generated/server';
import type {Id} from './_generated/dataModel';
import {internal} from './_generated/api';
import {isSessionKey} from './fileRules.js';
import {readArgs,readPage,scanValidator} from './vision';
import {visionDay,nextVisionReset,isDailyVisionLimit,dailyVisionMessage,DAILY_VISION_PAGES} from '../src/vision-limits.js';
export const READING_FAILURE="We couldn't finish reading this report. Tap Try again.";
// Expose the saved operational reason, never a Convex stack trace or arbitrary error payload.
export function failureReason(error=''){
 if(isAiRequestSizeMessage(safeErrorMessage(error)))return safeErrorMessage(error);
 if(safeErrorMessage(error)===USER_AI_LIMIT_MESSAGE)return USER_AI_LIMIT_MESSAGE;
 const quota=error.match(/Scan reading stopped: (?:the limit is \d+ vision pages per summary preparation\. Choose a smaller set of result pages\.|HealthStats has reached its app-wide daily limit of \d+ vision pages\. Try again tomorrow\.)/);
 if(quota)return quota[0];
 const validation=error.match(/We couldn't read some rows on page \d+/);if(validation)return validation[0];
 const known=['The scan image is too large or invalid. Upload a smaller clear copy.','Invalid scan image.','Invalid OCR details.','This scan reading expired or the report is unavailable. Prepare the summary again.','Scan reading is unavailable: the server API key is missing.','Scheduled scan did not finish within three minutes.','Scan reading stopped: the AI service did not finish this page. Try again.','Scan reading stopped: the AI service returned no readable results. Upload a clearer copy.','Scan reading stopped: the AI service failed. Try again later.'];
 const api=error.match(/Scan reading stopped: the AI service could not read this page \(API \d{3}\)\. Try again later\./);
 return api?.[0]??known.find(reason=>error.includes(reason))??'The server could not finish this page. Try again.';
}
const status=v.union(v.literal('reading'),v.literal('succeeded'),v.literal('failed'));
async function owned(ctx:QueryCtx|MutationCtx,sessionKey:string,readingId:Id<'visionReadings'>){
 const userId=await requireUser(ctx),owner=`user:${userId}`;
 const reading=await ctx.db.get('visionReadings',readingId);
 assertOwner(reading,userId);
 if(!isSessionKey(sessionKey)||!reading||reading.sessionKey!==sessionKey||reading.owner!==owner)throw new ConvexError('Not found');
 return reading;
}
async function enqueuePage(ctx:MutationCtx,args:any){
 const reading=await owned(ctx,args.sessionKey,args.readingId),report=await ctx.db.get('reports',args.reportId);
 if(!reading.reportIds.includes(args.reportId)||!report||report.ownerId!==reading.ownerId||report.deleted||!Number.isInteger(args.page)||args.page<1||args.page>100)throw new ConvexError('Not found');
 if(args.image.length>750000||args.ocrDiagnostics&&args.ocrDiagnostics.length>100000)throw new ConvexError(READING_FAILURE);
 const previous=await ctx.db.query('visionJobs').withIndex('by_reading_report_page',q=>q.eq('readingId',args.readingId).eq('reportId',args.reportId).eq('page',args.page)).unique();
 if(previous)assertOwner(previous,reading.ownerId!);
 if(previous&&(previous.status!=='failed'||!args.retry))return {jobId:previous._id,attempt:previous.attempt};
 const {retry,...request}=args,attempt=(previous?.attempt??0)+1;
 let jobId:Id<'visionJobs'>;
 if(previous){jobId=previous._id;await ctx.db.patch('visionJobs',jobId,{...request,status:'reading',attempt,startedAt:undefined,finishedAt:undefined,result:undefined,error:undefined,errorCode:undefined});}
 else jobId=await ctx.db.insert('visionJobs',{...request,ownerId:reading.ownerId,status:'reading',attempt,createdAt:Date.now()});
 await ctx.scheduler.runAfter(0,internal.visionJobs.run,{jobId,attempt});
 // A killed/timed-out scheduled action must not leave the screen stuck forever.
 await ctx.scheduler.runAfter(180000,internal.visionJobs.expire,{jobId,attempt});
 return {jobId,attempt};
}
// Keep the existing ID-only endpoint for older clients and diagnostics.
export const enqueue=mutation({args:{...readArgs,retry:v.optional(v.boolean())},returns:v.id('visionJobs'),handler:async(ctx,args)=>(await enqueuePage(ctx,args)).jobId});
export const enqueueAttempt=mutation({args:{...readArgs,retry:v.optional(v.boolean())},returns:v.object({jobId:v.id('visionJobs'),attempt:v.number()}),handler:enqueuePage});
export const get=query({args:{sessionKey:v.string(),jobId:v.id('visionJobs')},returns:v.union(v.null(),v.object({status,attempt:v.number(),reportId:v.id('reports'),page:v.number(),result:v.optional(scanValidator),error:v.optional(v.string()),failureReason:v.optional(v.string()),retryAt:v.optional(v.number()),userDailyLimit:v.optional(v.boolean())})),handler:async(ctx,{sessionKey,jobId})=>{
 const ownerId=await requireUser(ctx);const job=await ctx.db.get('visionJobs',jobId);assertOwner(job,ownerId);if(!job)throw new ConvexError('Not found');
 await owned(ctx,sessionKey,job.readingId);
 const report=await ctx.db.get('reports',job.reportId);if(!report||report.deleted||report.ownerId!==ownerId)throw new ConvexError('Not found');
 // Only a currently exhausted day blocks retry; older failures can resume after reset
 // or after a limit increase. Read the same bounded counters as reservation.
 let retryAt:number|undefined;
 const personal=job.status==='failed'&&safeErrorMessage(job.error)===USER_AI_LIMIT_MESSAGE;
 if(personal){const now=Date.now(),day=visionDay(now),daily=await ctx.db.query('aiUserDaily').withIndex('by_owner_day',q=>q.eq('ownerId',ownerId).eq('day',day)).first();if((daily?.calls??0)>=USER_DAILY_AI_CALLS)retryAt=nextVisionReset(now);}
 if(job.status==='failed'&&isDailyVisionLimit(job.error)){
  const now=Date.now(),day=visionDay(now),daily=await ctx.db.query('visionAppDaily').withIndex('by_day',q=>q.eq('day',day)).first();
  const used=daily?.pages??(await ctx.db.query('visionDaily').withIndex('by_day',q=>q.eq('day',day)).take(DAILY_VISION_PAGES+1)).reduce((sum,row)=>sum+row.calls,0);
  if(used>=DAILY_VISION_PAGES)retryAt=nextVisionReset(now);
 }
 return {status:job.status,attempt:job.attempt,reportId:job.reportId,page:job.page,...(retryAt?{retryAt,...(personal?{userDailyLimit:true}:{})}:{}),...(job.status==='succeeded'?{result:job.result}:{}),...(job.status==='failed'?{error:isAiRequestSizeMessage(safeErrorMessage(job.error))?safeErrorMessage(job.error):retryAt?(personal?USER_AI_LIMIT_MESSAGE:dailyVisionMessage(retryAt)):READING_FAILURE,failureReason:failureReason(job.error)}:{})};
}});
export const statuses=query({args:{sessionKey:v.string(),readingId:v.id('visionReadings')},returns:v.array(v.object({jobId:v.id('visionJobs'),reportId:v.id('reports'),page:v.number(),status})),handler:async(ctx,{sessionKey,readingId})=>{
 const reading=await owned(ctx,sessionKey,readingId);
 const jobs=await ctx.db.query('visionJobs').withIndex('by_reading',q=>q.eq('readingId',readingId)).take(1000);
 for(const job of jobs)assertOwner(job,reading.ownerId!);
 return jobs.map(j=>({jobId:j._id,reportId:j.reportId,page:j.page,status:j.status}));
}});
export const claim=internalMutation({args:{jobId:v.id('visionJobs'),attempt:v.number()},returns:v.union(v.null(),v.any()),handler:async(ctx,{jobId,attempt})=>{
 const job=await ctx.db.get('visionJobs',jobId);
 if(!job||!job.ownerId||job.attempt!==attempt||job.status!=='reading'||job.startedAt)return null;
 await ctx.db.patch('visionJobs',jobId,{startedAt:Date.now()});return job;
}});
export const finish=internalMutation({args:{jobId:v.id('visionJobs'),attempt:v.number(),result:v.optional(scanValidator),error:v.optional(v.string())},returns:v.null(),handler:async(ctx,{jobId,attempt,result,error})=>{
 const job=await ctx.db.get('visionJobs',jobId);if(!job||job.attempt!==attempt||job.status!=='reading')return null;
 await ctx.db.patch('visionJobs',jobId,{status:error?'failed':'succeeded',...(result?{result}:{}),...(error?{error:safeErrorMessage(error),errorCode:safeErrorCode(error,'vision_read_failed')}:{}),finishedAt:Date.now(),image:undefined,ocrDiagnostics:undefined});return null;
}});
export const expire=internalMutation({args:{jobId:v.id('visionJobs'),attempt:v.number()},returns:v.null(),handler:async(ctx,{jobId,attempt})=>{
 const job=await ctx.db.get('visionJobs',jobId);if(job?.attempt===attempt&&job.status==='reading')await ctx.db.patch('visionJobs',jobId,{status:'failed',error:'Scheduled scan did not finish within three minutes.',errorCode:'vision_timeout',finishedAt:Date.now(),image:undefined,ocrDiagnostics:undefined});return null;
}});
export const run=internalAction({args:{jobId:v.id('visionJobs'),attempt:v.number()},returns:v.null(),handler:async(ctx,{jobId,attempt}):Promise<null>=>{
 const job=await ctx.runMutation(internal.visionJobs.claim,{jobId,attempt});if(!job)return null;
 try{const result=await readPage(ctx,job,jobId);await ctx.runMutation(internal.visionJobs.finish,{jobId,attempt,result});}
 catch(error){await ctx.runMutation(internal.visionJobs.finish,{jobId,attempt,error:safeErrorMessage(error)});}return null;
}});
