import {ConvexReactClient} from 'convex/react';
let client;
// Reuse the existing sign-in connection so limits follow a signed-in user across browsers.
export function authClient(){return client??=new ConvexReactClient(import.meta.env.VITE_CONVEX_URL);}

let token=null,owner=null;
export function authHeaders(){if(!token||!owner)throw Error('Sign in to access your reports.');return {Authorization:`Bearer ${token}`};}
export function signedInOwner(){return owner;}
export function publishAuth(nextToken,nextOwner){token=nextToken;owner=nextOwner;window.dispatchEvent(new Event('healthstats-auth'));}
export function authenticatedSubscriptions(){
 const client=authClient();
 return {mutation:(...args)=>client.mutation(...args),onUpdate(ref,args,success,failure){
  const watch=client.watchQuery(ref,args),notify=()=>{try{const result=watch.localQueryResult();if(result!==undefined)success(result);}catch(error){failure?.(error);}};
  const stop=watch.onUpdate(notify);notify();return {unsubscribe:stop};
 }};
}
