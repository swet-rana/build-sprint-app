import {authClient,signedInOwner} from './auth-client.js';
import {api} from '../convex/_generated/api';
import {browserReportStore} from './report-cache.js';
import {browserRetryStore} from './evaluation-retry-store.js';
export function mountGuestDemo(){
 if(!import.meta.env.DEV||!['localhost','127.0.0.1'].includes(location.hostname))return;
 const box=document.createElement('aside');box.className='guest-recovery-note guest-demo-tools';const label=document.createElement('strong');label.textContent='Local fictional guest demo';const button=document.createElement('button');button.textContent='Load two fictional guest reports';const status=document.createElement('p');status.setAttribute('role','status');box.append(label,button,status);document.querySelector('#guest-recovery-banner-root').before(box);
 button.onclick=async()=>{if(signedInOwner()){status.textContent='Sign out first, or open this link in a new private window.';return;}button.disabled=true;status.textContent='Preparing fictional reports…';
  try{const sessionKey=localStorage.getItem('health-history-upload-session'),site=import.meta.env?.VITE_CONVEX_SITE_URL||import.meta.env.VITE_CONVEX_URL.replace(/\.convex\.cloud\/?$/,'.convex.site');const rows=await authClient().action(api.guestRecoveryLocal.seed,{sessionKey}),store=browserReportStore(),scope=JSON.stringify([site,sessionKey]);
   for(const row of rows)await store.put({key:JSON.stringify([scope,row.id,'original']),scope,reportId:row.id,identity:JSON.stringify([row.id,null,row.name,row.size,'application/pdf',null]),version:null,value:new Blob([row.text],{type:'application/pdf'})});
   await browserRetryStore(()=>{}).put({id:'guest-demo-summary-draft',sessionKey,kind:'summary',reportIds:rows.map(r=>r.id),engine:'Local fictional demo',result:{outputJson:JSON.stringify({draft:'Fictional browser-only summary draft'})}});
   status.textContent='Two fictional reports and a browser-only draft are ready. Follow “Sign up to keep your reports”.';window.dispatchEvent(new Event('healthstats-guest-demo'));
  }catch{status.textContent='Demo could not be created. Use a new private window and try again.';button.disabled=false;}
 };
}
