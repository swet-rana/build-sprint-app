const OLD='https://zealous-kiwi-423.convex.site';
const PUBLIC='https://healthstats.in';
const loopback=url=>url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname);
function privateHeaders(headers=new Headers()){
 const result=new Headers(headers);
 result.set('Cache-Control','private, no-store, max-age=0');
 result.set('CDN-Cache-Control','no-store');result.set('Cloudflare-CDN-Cache-Control','no-store');
 result.set('Pragma','no-cache');result.set('Expires','0');
 result.set('X-Content-Type-Options','nosniff');return result;
}
function failure(status){return new Response(status===404?'Not found':'HealthStats could not be reached. Try again.',{status,headers:privateHeaders()});}
function publicAsset(request,response,url){
 if(!['GET','HEAD'].includes(request.method)||request.headers.has('Authorization')||request.headers.has('Cookie')||url.search||response.status!==200||response.headers.has('Set-Cookie'))return false;
 const type=response.headers.get('Content-Type')||'';
 return /^\/(assets|images|fonts)\/.+-[a-f0-9]{16,}\.(js|mjs|css|woff2?|ttf|svg|png|webp|gif|ico)$/.test(url.pathname)&&/^(?:application\/(?:javascript|octet-stream)|text\/(?:javascript|css)|image\/|font\/)/.test(type);
}
export async function proxyRequest(request,env={},upstreamFetch=fetch){
 let url,upstream;try{url=new URL(request.url);upstream=new URL(env.UPSTREAM_ORIGIN||OLD);}catch{return failure(404);}
 if(url.origin==='http://healthstats.in'){url.protocol='https:';return new Response(null,{status:308,headers:privateHeaders(new Headers({Location:url.href}))});}
 const local=env.LOCAL_TEST==='1'&&loopback(url)&&loopback(upstream);
 if(url.origin!==PUBLIC&&!local)return failure(404);
 if(upstream.origin!==OLD&&!local)return failure(404);
 if(upstream.username||upstream.password||upstream.pathname!=='/'||upstream.search||upstream.hash)return failure(404);
 let origin=upstream;
 if(local&&/^\/(?:reports\/(?:upload|open)|evaluations\/(?:output|scan)|api\/auth\/)/.test(url.pathname)){
  try{origin=new URL(env.LOCAL_HTTP_ORIGIN);if(!loopback(origin))return failure(404);}catch{return failure(404);}
 }
 const target=new URL(origin);target.pathname=url.pathname;target.search=url.search;
 // OAuth stays on the original Convex callback host. Never split its state cookies.
 if(url.pathname.startsWith('/api/auth/'))return new Response(null,{status:302,headers:privateHeaders(new Headers({Location:target.href}))});
 const headers=new Headers(request.headers);
 for(const name of ['host','forwarded','x-forwarded-host','x-forwarded-proto','x-forwarded-for'])headers.delete(name);
 headers.set('Cache-Control','no-store');headers.set('Pragma','no-cache');
 try{
  const outgoing=new Request(target,new Request(request,{headers,redirect:'manual',cache:'no-store'}));
  const response=await upstreamFetch(outgoing,{redirect:'manual',cache:'no-store'});
  const output=privateHeaders(response.headers);
  // Only unpersonalized content-hashed public assets may stay in the browser cache.
  // The Worker/edge still bypasses caching, including when an upstream rule says public.
  if(publicAsset(request,response,url)){
   output.set('Cache-Control','public, max-age=31536000, immutable');output.delete('Pragma');output.delete('Expires');
  }
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers:output});
 }catch{return failure(502);}
}
export default {fetch(request,env){return proxyRequest(request,env);}};
