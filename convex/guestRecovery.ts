import {v,ConvexError} from 'convex/values';
import {query,mutation} from './_generated/server';
import {requireUser} from './ownership';
import {currentFile} from './privateFiles';
import {isSessionKey} from './fileRules.js';
async function owner(ctx:any,expectedOwnerId:string){const id=await requireUser(ctx);if(id!==expectedOwnerId)throw new ConvexError('Not found');return id;}
async function present(ctx:any,report:any){const id=await currentFile(ctx,report.storageId),file=await ctx.db.system.get('_storage',id);return !!file&&file.size>0&&file.size===report.size;}
const args={sessionKey:v.string(),expectedOwnerId:v.id('users')};
const reportIds=v.array(v.id('reports'));
export const preview=query({args:{...args,cursor:v.union(v.string(),v.null())},returns:v.any(),handler:async(ctx,{sessionKey,expectedOwnerId,cursor})=>{
 const userId=await owner(ctx,expectedOwnerId);if(!isSessionKey(sessionKey))throw new ConvexError('Not found');
 const page=await ctx.db.query('reports').withIndex('by_session',q=>q.eq('sessionKey',sessionKey)).paginate({cursor,numItems:25});
 const reports=[],excludedIds=[];for(const r of page.page){if(r.ownerId&&r.ownerId!==userId){excludedIds.push(r._id);continue;}if(r.deleted)continue;reports.push({id:r._id,name:r.name,patientName:r.details?.patientName??'',owned:r.ownerId===userId,available:await present(ctx,r)});}
 return {reports,excludedIds,cursor:page.continueCursor,done:page.isDone};
}});
export const attach=mutation({args:{...args,reportIds,confirmed:v.literal(true)},returns:v.null(),handler:async(ctx,{sessionKey,expectedOwnerId,reportIds,confirmed})=>{
 const userId=await owner(ctx,expectedOwnerId);if(!confirmed||!isSessionKey(sessionKey)||!reportIds.length||reportIds.length>25||new Set(reportIds).size!==reportIds.length)throw new ConvexError('Review the reports and confirm before attaching them.');
 const reports=[];for(const id of reportIds){const r=await ctx.db.get('reports',id);if(!r||r.deleted||r.sessionKey!==sessionKey||r.ownerId&&r.ownerId!==userId)throw new ConvexError('Not found');if(!await present(ctx,r))throw new ConvexError('Some files could not be confirmed online. Your browser copies have not been changed.');reports.push(r);}
 for(const r of reports)if(!r.ownerId)await ctx.db.patch('reports',r._id,{ownerId:userId});
 const counter=await ctx.db.query('reportCounters').withIndex('by_owner_session',q=>q.eq('ownerId',userId)).first();
 const next=Math.max(1,...reports.map(r=>(r.serial??0)+1));if(counter&&counter.nextSerial<next)await ctx.db.patch('reportCounters',counter._id,{nextSerial:next});
 return null;
}});
export const verify=query({args:{...args,reportIds},returns:v.object({verified:v.boolean(),count:v.number()}),handler:async(ctx,{sessionKey,expectedOwnerId,reportIds})=>{
 const userId=await owner(ctx,expectedOwnerId);if(!isSessionKey(sessionKey)||reportIds.length>25)throw new ConvexError('Not found');let count=0;
 for(const id of reportIds){const r=await ctx.db.get('reports',id);if(r?.ownerId===userId&&r.sessionKey===sessionKey&&!r.deleted&&await present(ctx,r))count++;}
 return {verified:count===reportIds.length,count};
}});
export const attachRelated=mutation({args:{...args,reportIds,confirmed:v.literal(true),table:v.union(v.literal('evaluationRuns'),v.literal('visionReadings'),v.literal('visionJobs')),cursor:v.union(v.string(),v.null())},returns:v.object({cursor:v.string(),done:v.boolean()}),handler:async(ctx,{sessionKey,expectedOwnerId,reportIds,confirmed,table,cursor})=>{
 const userId=await owner(ctx,expectedOwnerId);if(!confirmed||!isSessionKey(sessionKey)||!reportIds.length||reportIds.length>25)throw new ConvexError('Not found');
 for(const id of reportIds){const r=await ctx.db.get('reports',id);if(!r||r.ownerId!==userId||r.sessionKey!==sessionKey)throw new ConvexError('Not found');}
 const approved=new Set(reportIds),page=await ctx.db.query(table).withIndex('by_session',q=>q.eq('sessionKey',sessionKey)).paginate({cursor,numItems:25,maximumBytesRead:2000000});
 for(const row of page.page){if(row.ownerId)continue;const ids='reportIds'in row?row.reportIds:'reportId'in row?[row.reportId]:[];if(!ids.length||!ids.some(id=>approved.has(id)))continue;let safe=true;for(const id of ids){const r=await ctx.db.get('reports',id);if(r?.ownerId!==userId)safe=false;}if(safe)await ctx.db.patch(table,row._id,{ownerId:userId,...(table==='visionReadings'?{owner:`user:${userId}`}:{})});}
 return {cursor:page.continueCursor,done:page.isDone};
}});
