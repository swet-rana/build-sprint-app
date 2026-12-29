export const INSTALL_ORIGIN='https://healthstats.in';
export function installAllowed(target){return target?.location?.origin===INSTALL_ORIGIN&&target.isSecureContext===true;}
export function installMetadata(target){
 if(!installAllowed(target))return false;
 const doc=target.document;
 function link(rel,href,extra={}){if(doc.querySelector(`link[rel="${rel}"]`))return;const element=doc.createElement('link');element.rel=rel;element.href=href;Object.assign(element,extra);doc.head.append(element);}
 function meta(name,content){if(doc.querySelector(`meta[name="${name}"]`))return;const element=doc.createElement('meta');element.name=name;element.content=content;doc.head.append(element);}
 link('manifest','/manifest.webmanifest');link('icon','/app-icons/favicon-9b1257f8c803b128.png',{type:'image/png',sizes:'32x32'});link('apple-touch-icon','/app-icons/apple-touch-565a57e077838a95.png',{sizes:'180x180'});
 meta('mobile-web-app-capable','yes');meta('apple-mobile-web-app-capable','yes');meta('apple-mobile-web-app-title','HealthStats');meta('apple-mobile-web-app-status-bar-style','default');return true;
}
// Only public install metadata is added here. Auth/report storage is untouched.
export function registerInstallWorker(target=window){
 if(!installMetadata(target)||!target.navigator.serviceWorker)return Promise.resolve(null);
 const start=async()=>{try{
  const service=target.navigator.serviceWorker,registration=await service.register('/sw.js',{scope:'/',updateViaCache:'none'});let reload=false;
  service.addEventListener('controllerchange',()=>{if(reload){reload=false;target.location.reload();}});
  const offer=()=>{
   if(!registration.waiting||!service.controller||target.document.getElementById('healthstats-update-notice'))return;
   const notice=target.document.createElement('aside');notice.id='healthstats-update-notice';notice.setAttribute('role','status');
   notice.style.cssText='position:sticky;top:0;z-index:2000;padding:12px 16px;background:#F8F7FF;color:#17145C;border-bottom:1px solid #E7E3FA;font:inherit';
   const text=target.document.createElement('span');text.textContent="An update is ready. Reload when you're finished. ";const button=target.document.createElement('button');button.type='button';button.textContent='Reload update';
   button.addEventListener('click',()=>{const waiting=registration.waiting;if(!waiting)return;reload=true;button.disabled=true;waiting.postMessage({type:'HEALTHSTATS_ACTIVATE_UPDATE'});});notice.append(text,button);target.document.body.prepend(notice);
  };
  const watch=()=>{const worker=registration.installing;if(worker)worker.addEventListener('statechange',()=>{if(worker.state==='installed')offer();});};
  registration.addEventListener('updatefound',watch);watch();offer();
  const update=()=>{if(target.document.visibilityState==='visible')void registration.update().catch(()=>{});};
  target.document.addEventListener('visibilitychange',update);target.setInterval(update,60*60*1000);update();return registration;
 }catch{return null;}};
 if(target.document.readyState==='complete')return start();
 return new Promise(resolve=>target.addEventListener('load',()=>{void start().then(resolve);},{once:true}));
}
