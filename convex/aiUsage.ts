import {v,ConvexError} from 'convex/values';
import {internalMutation} from './_generated/server';
import type {MutationCtx} from './_generated/server';
import type {Id} from './_generated/dataModel';
import {requireUser} from './ownership';
import {visionDay} from '../src/vision-limits.js';
import {USER_DAILY_AI_CALLS,USER_AI_LIMIT_MESSAGE} from '../src/ai-user-limit.js';
// Called only with the authenticated owner, or a scheduled job's verified owner.
// Its indexed read and increment run in one Convex transaction across every tab.
export async function reserveAiCall(ctx:MutationCtx,ownerId:Id<'users'>,now=Date.now()){
 const day=visionDay(now),row=await ctx.db.query('aiUserDaily').withIndex('by_owner_day',q=>q.eq('ownerId',ownerId).eq('day',day)).first();
 if((row?.calls??0)>=USER_DAILY_AI_CALLS)throw new ConvexError(USER_AI_LIMIT_MESSAGE);
 if(row)await ctx.db.patch('aiUserDaily',row._id,{calls:row.calls+1});
 else await ctx.db.insert('aiUserDaily',{ownerId,day,calls:1});
}
export const reserve=internalMutation({args:{},returns:v.null(),handler:async(ctx)=>{
 const ownerId=await requireUser(ctx);await reserveAiCall(ctx,ownerId);return null;
}});
