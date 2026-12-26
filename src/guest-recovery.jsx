import {fileSite} from './http-site.js';
import React,{useState,useEffect,useRef} from 'react';
import {createPortal} from 'react-dom';
import {useConvexAuth,useQuery} from 'convex/react';
import {api} from '../convex/_generated/api';
import {authClient} from './auth-client.js';
import {browserReportStore} from './report-cache.js';
import {browserRetryStore} from './evaluation-retry-store.js';
import {browserRecoveryFiles,backupJson,recoverGuestReports,recoveryLocation,OLD_REPORT_ADDRESS,RECOVERY_LINK_NOTE} from './guest-recovery-data.js';
import './guest-recovery.css';
let oldBrowserKey=false;try{oldBrowserKey=/^[a-f0-9]{64}$/.test(localStorage.getItem('health-history-upload-session')||'');}catch{}
const EMPTY={originals:[],readings:[],summaries:[],references:{}};
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name.replace(/[\\/\x00-\x1f]/g,'_');a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
export function GuestRecovery(){
 const {isAuthenticated}=useConvexAuth(),owner=useQuery(api.ownership.currentUser,isAuthenticated?{}:'skip'),user=useQuery(api.profiles.me,isAuthenticated?{}:'skip');
 const currentOwner=useRef(owner);currentOwner.current=owner;
 const [verified,setVerified]=useState([]);
 const [files,setFiles]=useState(EMPTY),[reports,setReports]=useState([]),[excluded,setExcluded]=useState([]),[selected,setSelected]=useState([]),[consent,setConsent]=useState(false),[backupConsent,setBackupConsent]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState(''),[tick,setTick]=useState(0);
 const where=recoveryLocation(window.location),slot=document.getElementById('guest-recovery-banner-root');
 const [profileVisible,setProfileVisible]=useState(()=>!document.getElementById('profile-view')?.hidden);
 useEffect(()=>{const view=document.getElementById('profile-view');if(!view)return;const observer=new MutationObserver(()=>setProfileVisible(!view.hidden));observer.observe(view,{attributes:true,attributeFilter:['hidden']});return ()=>observer.disconnect();},[]);
 const sessionKey=localStorage.getItem('health-history-upload-session'),url=import.meta.env.VITE_CONVEX_URL,site=fileSite(import.meta.env?.VITE_CONVEX_SITE_URL||url?.replace(/\.convex\.cloud\/?$/,'.convex.site'));
 useEffect(()=>{const update=()=>setTick(n=>n+1);window.addEventListener('healthstats-guest-demo',update);return ()=>window.removeEventListener('healthstats-guest-demo',update);},[]);
 useEffect(()=>{let cancelled=false;setVerified([]);setSelected([]);setConsent(false);setBackupConsent(false);setBusy(false);setStatus('');setError('');setReports([]);setExcluded([]);
  if(where!=='old'||!owner||!/^[a-f0-9]{64}$/.test(sessionKey||''))return;
  (async()=>{const rows=[],blocked=[];let cursor=null,done=false;while(!done){const page=await authClient().query(api.guestRecovery.preview,{sessionKey,expectedOwnerId:owner,cursor});rows.push(...page.reports);blocked.push(...page.excludedIds);cursor=page.cursor;done=page.done;}if(!cancelled){setReports(rows);setExcluded(blocked);}})().catch(()=>{if(!cancelled)setError('Older reports could not be checked. Your browser copies have not been changed. Try again.');});
  return ()=>{cancelled=true;};
 },[owner,sessionKey,tick,where]);
 useEffect(()=>{let cancelled=false;if(where!=='old'||!site||!sessionKey)return;
  browserRecoveryFiles({site,sessionKey,ownerId:owner,excludedIds:excluded,storage:localStorage,apiUrl:url,reportStore:browserReportStore(),retryStore:browserRetryStore(()=>{})}).then(value=>{if(!cancelled)setFiles(value);}).catch(()=>{if(!cancelled)setError('Browser backups could not be opened. Keep this browser’s data and try again.');});return ()=>{cancelled=true;};
 },[owner,sessionKey,site,excluded,where,tick]);
 const pending=reports.filter(r=>!verified.includes(r.id)),backups=files.originals.length+files.readings.length+files.summaries.length+(files.references?.pendingReading?1:0);
 const potential=!isAuthenticated&&(oldBrowserKey||backups>0),show=where==='old'&&(potential||pending.length>0||backups>0||error||status);
 async function attach(){if(busy||!consent||!owner)return;const target=owner;setBusy(true);setStatus('Checking the selected files online…');setError('');
  try{const count=await recoverGuestReports({client:authClient(),api:api.guestRecovery,sessionKey,ownerId:target,reportIds:selected,confirmed:consent,openSavedFile:async reportId=>{const {checkRecoveredFile}=await import('./guest-file-check.js');return checkRecoveredFile({site,sessionKey,ownerId:target,reportId,original:files.originals.find(file=>file.id===reportId)?.blob});}});if(currentOwner.current!==target)return;
   setVerified(ids=>[...new Set([...ids,...selected])]);setReports(rows=>rows.map(r=>selected.includes(r.id)?{...r,owned:true}:r));setSelected([]);setConsent(false);setStatus(`${count} ${count===1?'report is':'reports are'} attached to this account and confirmed saved online and opened successfully. Browser copies have been kept.`);
  }catch{if(currentOwner.current===target){setStatus('');setError('Saving could not be confirmed. Your browser copies have not been changed. Review the account and try again.');}}
  finally{if(currentOwner.current===target)setBusy(false);}
 }
 const openProfile=()=>document.getElementById('profile-tab')?.click();
 const banner=where==='new'?<aside className="guest-recovery-note"><a href={`${OLD_REPORT_ADDRESS}/#profile`}>{RECOVERY_LINK_NOTE}</a></aside>:show?<aside className="guest-recovery-note"><strong>{potential?'Sign up to keep your reports':'Older reports from this browser'}</strong><p>On a shared device, attach only reports that belong to you or that you have permission to manage.</p><button type="button" onClick={openProfile}>{isAuthenticated?'Review reports and backups':'Sign up or sign in'}</button></aside>:null;
 if(where==='new')return slot?createPortal(banner,slot):banner;
 return <>{slot&&banner&&!profileVisible?createPortal(banner,slot):null}{show&&<section className="guest-recovery-panel" aria-labelledby="guest-recovery-title"><h2 id="guest-recovery-title">{potential?'Sign up to keep your reports':'Keep older reports from this browser'}</h2>
  {!isAuthenticated?<p>Sign up or sign in below, then review the reports. Nothing is attached automatically.</p>:<>
   {pending.length>0&&<><p>Attach the selected reports to <strong>{user?.email||'this signed-in account'}</strong>? Leave someone else’s reports unchecked.</p><div className="guest-recovery-list">{pending.map(r=><label key={r.id}><input type="checkbox" checked={selected.includes(r.id)} disabled={busy||!r.available} onChange={e=>{setSelected(ids=>e.target.checked?[...ids,r.id]:ids.filter(id=>id!==r.id));setConsent(false);setStatus('');}}/><span>{r.name}{r.patientName&&<small>{r.patientName}</small>}{!r.available&&<small>Online file could not be confirmed. Keep/download any browser copy.</small>}</span></label>)}</div>
   <label className="guest-recovery-consent"><input type="checkbox" checked={consent} disabled={busy||!selected.length} onChange={e=>setConsent(e.target.checked)}/>These selected reports belong to me, or I have permission to attach them to this account.</label><button type="button" disabled={busy||!consent||!selected.length} onClick={attach}>Attach selected reports and check online</button></>}
   {!pending.length&&!status&&!error&&<p>{reports.some(r=>r.owned&&r.available)?`${reports.filter(r=>r.owned&&r.available).length} reports from this browser are already attached to this account and opened successfully from this account.`:'No unattached online reports were found for this browser. Reports already linked to another account cannot be moved.'}</p>}
  </>}
  {backups>0&&<details className="guest-recovery-downloads"><summary>Download browser copies</summary><p>These copies may include files not saved online. Downloading does not upload them. Originals, readings and drafts stay in this browser; nothing is removed automatically. The saving confirmation covers the selected report files, not these browser-only drafts.</p><label><input type="checkbox" checked={backupConsent} onChange={e=>setBackupConsent(e.target.checked)}/>I have permission to download these browser copies.</label>
   {files.originals.map((file,index)=><button type="button" key={file.id+':'+index} disabled={!backupConsent} onClick={()=>download(file.blob,file.name)}>Download {file.name}</button>)}
   {(files.readings.length>0||files.summaries.length>0||files.references?.pendingReading)&&<button type="button" disabled={!backupConsent} onClick={()=>download(new Blob([JSON.stringify(backupJson(files),null,2)],{type:'application/json'}),'healthstats-browser-readings-and-summaries.json')}>Download readings and summary drafts</button>}
  </details>}
  <p role="status">{status}</p>{error&&<><p role="alert">{error}</p><button type="button" disabled={busy} onClick={()=>setTick(n=>n+1)}>Check again</button></>}
 </section>}</>;
}
