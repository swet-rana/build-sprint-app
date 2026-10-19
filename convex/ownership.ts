import {getAuthUserId} from '@convex-dev/auth/server';
import {ConvexError,v} from 'convex/values';
import {mutation,query} from './_generated/server';
import type {QueryCtx,MutationCtx,ActionCtx} from './_generated/server';
import type {Id} from './_generated/dataModel';
import {isSessionKey} from './fileRules.js';

export async function requireUser(ctx:QueryCtx|MutationCtx|ActionCtx){
 const id=await getAuthUserId(ctx);
 if(!id)throw new ConvexError('Sign in to access your reports.');
 return id;
}
export function assertOwner(record:{ownerId?:Id<'users'>}|null,userId:Id<'users'>){
 if(!record||record.ownerId!==userId)throw new ConvexError('Not found');
}
export async function requireReport(ctx:QueryCtx|MutationCtx,id:Id<'reports'>){
 const userId=await requireUser(ctx),report=await ctx.db.get('reports',id);
 assertOwner(report,userId);if(!report||report.deleted)throw new ConvexError('Not found');return report;
}
// Claim only still-unowned records. Transactions prevent a second account from
// claiming a record after the original browser has attached it to an account.
export const claimBrowser=mutation({
 args:{sessionKey:v.string(),table:v.union(v.literal('reports'),v.literal('evaluationRuns'),v.literal('visionReadings'),v.literal('visionJobs'),v.literal('reportCounters')),cursor:v.union(v.string(),v.null())},
 returns:v.object({cursor:v.string(),done:v.boolean()}),
 handler:async(ctx,{sessionKey,table,cursor})=>{
  const ownerId=await requireUser(ctx);if(!isSessionKey(sessionKey))throw new ConvexError('Not found');
  const page=await ctx.db.query(table).withIndex('by_session',q=>q.eq('sessionKey',sessionKey)).paginate({cursor,numItems:50});
  for(const record of page.page){
   if(record.ownerId)continue;
   const ids='reportIds'in record?record.reportIds:'reportId'in record?[record.reportId]:[];
   let allowed=true;for(const id of ids){const report=await ctx.db.get('reports',id);if(!report||report.ownerId!==ownerId)allowed=false;}
   if(!allowed)continue;
   await ctx.db.patch(table,record._id,{ownerId,...(table==='visionReadings'?{owner:`user:${ownerId}`}:{})});
  }
  return {cursor:page.continueCursor,done:page.isDone};
 }
});

export const currentUser=query({args:{},returns:v.union(v.id('users'),v.null()),handler:ctx=>getAuthUserId(ctx)});
