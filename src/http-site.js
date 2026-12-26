// Existing browsers at the old address keep their original endpoint/cache scope.
export function fileSite(configuredSite,location=globalThis.window?.location,localProxyOrigin=import.meta.env?.DEV?import.meta.env?.VITE_LOCAL_PROXY_ORIGIN:undefined){
 const local=localProxyOrigin&&location?.origin===localProxyOrigin&&/^http:\/\/(?:localhost|127\.0\.0\.1):8787$/.test(localProxyOrigin);
 return location?.origin==='https://healthstats.in'||local?location.origin:configuredSite;
}
