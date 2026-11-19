// Internal, fictional-account-only proof. Never calls OpenAI or reads reports.
import {safeErrorMessage} from '../src/safe-errors.js';
import {v,ConvexError} from 'convex/values';
import {internalAction,internalQuery,internalMutation} from './_generated/server';
import {internal} from './_generated/api';
import {reserveAiCall} from './aiUsage';
import {visionDay} from '../src/vision-limits.js';
import {USER_AI_LIMIT_MESSAGE} from '../src/ai-user-limit.js';
function devOnly(){if(process.env.CONVEX_SITE_URL!=='https://elegant-schnauzer-503.convex.site')throw new ConvexError('Fictional usage proof is dev-only.');}
export const count=internalQuery({args:{ownerId:v.id('users')},returns:v.number(),handler:async(ctx,{ownerId})=>{
 devOnly();const user=await ctx.db.get('users',ownerId);
 if(!user?.email?.startsWith('ai-limit-proof-')||!user.email.endsWith('@example.invalid'))throw new ConvexError('Fictional account required.');
 const row=await ctx.db.query('aiUserDaily').withIndex('by_owner_day',q=>q.eq('ownerId',ownerId).eq('day',visionDay(Date.now()))).first();return row?.calls??0;
}});
export const reserveFixture=internalMutation({args:{ownerId:v.id('users')},returns:v.null(),handler:async(ctx,{ownerId})=>{
 devOnly();const user=await ctx.db.get('users',ownerId);if(!user?.email?.startsWith('ai-limit-proof-')||!user.email.endsWith('@example.invalid'))throw new ConvexError('Fictional account required.');await reserveAiCall(ctx,ownerId);return null;
}});
export const check=internalAction({args:{ownerId:v.id('users'),mode:v.union(v.literal('boundary'),v.literal('first'))},returns:v.object({allowed:v.number(),blocked:v.number(),calls:v.number(),message:v.string()}),handler:async(ctx,{mode,ownerId}):Promise<{allowed:number,blocked:number,calls:number,message:string}>=>{
 devOnly();
 if(await ctx.runQuery(internal.aiUsageDev.count,{ownerId})!==0)throw new ConvexError('Use a fresh fictional account.');
 if(mode==='first'){await ctx.runMutation(internal.aiUsageDev.reserveFixture,{ownerId});return {allowed:1,blocked:0,calls:await ctx.runQuery(internal.aiUsageDev.count,{ownerId}),message:''};}
 for(let n=0;n<59;n++)await ctx.runMutation(internal.aiUsageDev.reserveFixture,{ownerId});
 const attempts=await Promise.allSettled([ctx.runMutation(internal.aiUsageDev.reserveFixture,{ownerId}),ctx.runMutation(internal.aiUsageDev.reserveFixture,{ownerId})]);
 const allowed=attempts.filter(r=>r.status==='fulfilled').length,blocked=attempts.length-allowed;
 if(allowed!==1||blocked!==1||attempts.some(r=>r.status==='rejected'&&safeErrorMessage(r.reason)!==USER_AI_LIMIT_MESSAGE))throw new ConvexError('Concurrent usage check failed.');
 return {allowed:59+allowed,blocked,calls:await ctx.runQuery(internal.aiUsageDev.count,{ownerId}),message:USER_AI_LIMIT_MESSAGE};
}});
