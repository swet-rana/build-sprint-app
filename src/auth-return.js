export const OLD_APP_ORIGIN='https://zealous-kiwi-423.convex.site';
export const NEW_APP_ORIGIN='https://healthstats.in';
export function googleReturnUrl(location){return `${location.origin}/#profile`;}
// Never reflect an untrusted return URL in errors, or accept a hostname prefix.
export function allowedAuthReturn(redirectTo,{siteUrl=OLD_APP_ORIGIN,backendOrigin=OLD_APP_ORIGIN}={}){
 const fail=()=>{throw Error('Sign-in return address is not allowed.');};
 if(typeof redirectTo!=='string'||/[\\\x00-\x20\x7f]/.test(redirectTo)||redirectTo.startsWith('//'))return fail();
 let target,site;try{site=new URL(siteUrl);target=new URL(redirectTo,site);}catch{return fail();}
 const allowed=new Set([OLD_APP_ORIGIN,NEW_APP_ORIGIN]);
 if(backendOrigin!==OLD_APP_ORIGIN&&site.protocol==='http:'&&['localhost','127.0.0.1'].includes(site.hostname))allowed.add(site.origin);
 if(target.username||target.password||!allowed.has(target.origin))return fail();
 return target.href;
}
