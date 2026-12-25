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
// Older clients called this automatically at sign-in. Keep it harmless: only
// guestRecovery.attach can transfer reports after an explicit review.
export const claimBrowser=mutation({
 args:{sessionKey:v.string(),table:v.union(v.literal('reports'),v.literal('evaluationRuns'),v.literal('visionReadings'),v.literal('visionJobs'),v.literal('reportCounters')),cursor:v.union(v.string(),v.null())},
 returns:v.object({cursor:v.string(),done:v.boolean()}),
 handler:async(ctx)=>{await requireUser(ctx);return {cursor:'',done:true};}
});

export const currentUser=query({args:{},returns:v.union(v.id('users'),v.null()),handler:ctx=>getAuthUserId(ctx)});
