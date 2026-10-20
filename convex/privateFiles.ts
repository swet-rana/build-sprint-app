import {v,ConvexError} from 'convex/values';
import {internalQuery,internalMutation} from './_generated/server';
import type {QueryCtx,MutationCtx,ActionCtx} from './_generated/server';
import type {Id} from './_generated/dataModel';
import {internal} from './_generated/api';
import {requireUser,assertOwner} from './ownership';

// The migration journal contains IDs and checksums only; never URLs or content.
export async function currentFile(ctx:QueryCtx|MutationCtx,id:Id<'_storage'>):Promise<Id<'_storage'>>{
 let current=id;const seen=new Set<string>();
 while(!seen.has(current)){
  seen.add(current);const row=await ctx.db.query('filePrivacyCopies').withIndex('by_old',q=>q.eq('oldId',current)).unique();
  if(!row?.newId)return current;current=row.newId;
 }
 throw new ConvexError('File reference could not be resolved.');
}
export const resolve=internalQuery({args:{storageId:v.id('_storage')},returns:v.id('_storage'),handler:(ctx,{storageId})=>currentFile(ctx,storageId)});
export async function privateBlob(ctx:ActionCtx,id:Id<'_storage'>){
 const resolved=await ctx.runQuery(internal.privateFiles.resolve,{storageId:id});
 const blob=await ctx.storage.get(resolved);if(blob)return blob;
 const retry=await ctx.runQuery(internal.privateFiles.resolve,{storageId:id});return ctx.storage.get(retry);
}
export const scan=internalQuery({args:{runId:v.id('evaluationRuns'),image:v.number()},returns:v.id('_storage'),handler:async(ctx,{runId,image})=>{
 const ownerId=await requireUser(ctx),run=await ctx.db.get('evaluationRuns',runId);assertOwner(run,ownerId);
 if(!Number.isSafeInteger(image)||image<0||!run?.scanStorageIds?.[image])throw new ConvexError('Not found');
 return currentFile(ctx,run.scanStorageIds[image]);
}});
