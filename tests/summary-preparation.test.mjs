import test from 'node:test';
import assert from 'node:assert/strict';
import {build as esbuild} from 'esbuild';
function build(options){return esbuild({...options,plugins:[{name:'signed-in-fictional-account',setup(b){
 b.onResolve({filter:/auth-client\.js$/},()=>({path:'fictional-auth',namespace:'fictional-auth'}));
 b.onLoad({filter:/.*/,namespace:'fictional-auth'},()=>({contents:"export const signedInOwner=()=> 'fictional-user';export const authHeaders=()=>({Authorization:'Bearer fictional-token'});export const authClient=()=>({});"}));
}},...(options.plugins??[])]});}

import {JSDOM} from 'jsdom';

test('Summary preserves selected originals, waits for a click and offers retry after a download error',async()=>{
 const dom=new JSDOM('<div id="summary"></div>',{url:'http://localhost:5173'});
 const globals=['window','document','localStorage','MutationObserver','fetch'];
 const previous=Object.fromEntries(globals.map(key=>[key,globalThis[key]]));
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,MutationObserver:dom.window.MutationObserver});
 const downloads=[],removed=[];let visits=0;
 globalThis.fetch=async(url,options)=>{downloads.push(JSON.parse(options.body).reportId);return Response.json({error:'Reports are temporarily unavailable. Try again.'},{status:503});};
 const bundle=await build({entryPoints:['src/analysis.js'],bundle:true,write:false,format:'esm',platform:'node',define:{'import.meta.env.VITE_CONVEX_URL':'"https://fictional.convex.cloud"'},loader:{'.css':'empty'},plugins:[{
  name:'isolated-summary-reader',setup(builder){
   builder.onResolve({filter:/report-viewer\.js$|report-reader\.js$/},args=>({path:args.path,namespace:'isolated'}));
   builder.onLoad({filter:/.*/,namespace:'isolated'},args=>({contents:args.path.includes('report-viewer')?'export async function openReportViewer(){}':'export async function readLabReport(){throw Error("Download must succeed before reading");}'}));
  }
 }]});
 try{
  const {mountAnalysis}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
  const root=document.querySelector('#summary');
  const saved=[{id:'january',serial:3,name:'Filename-2099.pdf',contentType:'application/pdf',size:4096,details:{testDate:'2026-01-15',labName:'Recorded lab'}},{id:'july',serial:4,name:'Original-July.pdf',contentType:'application/pdf',size:4096}];
  const analysis=mountAnalysis(root,()=>{},{onAddReports:()=>visits++,onRemoveReport:id=>removed.push(id)});
  analysis.updateReports(saved,['january','july']);
  assert.equal(downloads.length,0,'Entering Summary must not read PDF reports automatically');
  assert.equal(root.querySelector('#real-summary').textContent,'');
  assert.equal(root.querySelector('#analysis-selection-count').textContent,'2 of 10 reports selected');
  assert.equal(root.querySelector('.preparation-date-note').hidden,false);
  assert.equal(root.querySelector('.preparation-date-note p').textContent,'Add missing test dates so trends line up on a proper timeline.');
  assert(root.querySelector('.selected-report-details').textContent.includes('15 Jan 2026'),'Use the recorded date, not a date in the filename');
  assert(root.querySelectorAll('.selected-report-details')[1].textContent.includes('Date not added'));
  root.querySelector('#add-analysis-reports').click();assert.equal(visits,1);
  root.querySelector('[data-summary-remove="july"]').click();assert.deepEqual(removed,['july']);
  await analysis.prepare();assert.deepEqual(downloads,['january','july']);
  assert(root.querySelector('#reading-failures').textContent.includes('temporarily unavailable'));
  assert.equal(root.querySelector('#retry-summary').hidden,false);
  assert.equal(root.querySelector('#retry-summary').disabled,false);
  assert.equal(root.querySelector('#prepare-summary').disabled,false);
  assert.equal(root.querySelector('#real-summary').textContent,'','Failed analysis cannot show fabricated results');
  analysis.updateReports(saved,['january']);
  assert.equal(root.querySelector('#prepare-summary').disabled,false);
  assert.equal(root.querySelector('#analysis-selection-count').textContent,'1 of 10 reports selected');
  assert.equal(root.querySelector('.preparation-date-note').hidden,true);
 }finally{dom.window.close();for(const key of globals){if(previous[key]===undefined)delete globalThis[key];else globalThis[key]=previous[key];}}
});

test('Per-summary and AI service failures offer retry; daily exhaustion waits for reset',async()=>{
 const dom=new JSDOM('<div id="summary"></div>',{url:'http://localhost:5173'}),keys=['window','document','localStorage','MutationObserver','fetch'];const old=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,MutationObserver:dom.window.MutationObserver});let downloads=0;
 globalThis.fetch=async()=>{downloads++;return new Response('fictional scan',{headers:{'Content-Type':'application/pdf'}});};
 try{
  const bundle=await build({entryPoints:['src/analysis.js'],bundle:true,write:false,format:'esm',platform:'node',define:{'import.meta.env.VITE_CONVEX_URL':'"https://fictional.convex.cloud"'},loader:{'.css':'empty'},plugins:[{name:'failed-scan-service',setup(b){b.onResolve({filter:/report-viewer\.js$|report-reader\.js$/},a=>({path:a.path,namespace:'failure'}));b.onLoad({filter:/.*/,namespace:'failure'},a=>({contents:a.path.includes('report-viewer')?'export async function openReportViewer(){}':`export async function readLabReport(){const error=Error(globalThis.scanFailure);error.code='VISION_STOP';throw error;}`}));}}]});
  const {mountAnalysis}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`),root=document.querySelector('#summary'),analysis=mountAnalysis(root,()=>{});
  analysis.updateReports([{id:'one',serial:1,name:'scan.pdf',contentType:'application/pdf',size:100},{id:'two',serial:2,name:'text.pdf',contentType:'application/pdf',size:100}],['one','two']);
  for(const text of ['Scan reading stopped: the limit is 100 vision pages per summary preparation.','Scan reading stopped: the AI service could not read this page (API 429). Try again later.','Scan reading stopped: HealthStats has reached its app-wide daily limit of 400 vision pages. Try again tomorrow.']){
   const firstAttempt=globalThis.scanFailure===undefined;
   globalThis.scanFailure=text;downloads=0;await analysis.prepare();assert.equal(downloads,firstAttempt?1:0,'Retry reuses the original and never downloads the next report after a scan cap or API failure');assert(root.querySelector('#analysis-status').textContent.includes(text.includes('daily limit')?'daily AI vision limit of 400 pages':text));assert.equal(root.querySelector('#real-summary').textContent,'');assert.equal(root.querySelector('#retry-summary').hidden,text.includes('daily limit'));
  }
 }finally{delete globalThis.scanFailure;dom.window.close();for(const key of keys){if(old[key]===undefined)delete globalThis[key];else globalThis[key]=old[key];}}
});

test('saved scan failure shows its real cap reason under See page details and keeps the friendly error',async()=>{
 const dom=new JSDOM('<div id="summary"></div>',{url:'http://localhost:5173'}),keys=['window','document','localStorage','MutationObserver','fetch'];const old=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,MutationObserver:dom.window.MutationObserver});
 globalThis.fetch=async()=>new Response('fictional PDF',{headers:{'Content-Type':'application/pdf'}});
 const reason='Scan reading stopped: the limit is 100 vision pages per summary preparation. Choose a smaller set of result pages.';
 try{
  const bundle=await build({entryPoints:['src/analysis.js'],bundle:true,write:false,format:'esm',platform:'node',define:{'import.meta.env.VITE_CONVEX_URL':'"https://fictional.convex.cloud"'},loader:{'.css':'empty'},plugins:[{name:'saved-cap-failure',setup(b){
   b.onResolve({filter:/report-viewer\.js$|report-reader\.js$|vision-client\.js$/},a=>({path:a.path,namespace:'saved-cap'}));
   b.onLoad({filter:/.*/,namespace:'saved-cap'},a=>({contents:a.path.includes('report-viewer')?'export async function openReportViewer(){}':a.path.includes('vision-client')?`export const VISION_FAILURE="We couldn't finish reading this report. Tap Try again.";export const savedVisionReading=()=>null;export const finishVisionReading=()=>{};export function visionReading(_ids,{onStatus}){return async(_canvas,page,file)=>{onStatus({status:'failed',reportId:file.id,page,failureReason:${JSON.stringify(reason)}});throw Error(VISION_FAILURE);};}`:`export async function readLabReport(_blob,_progress,_type,options){try{await options.vision(null,57);}catch(error){error.pageCoverage={read:0,vision:0,ocr:0,pdfTotal:69,total:44,checked:34,skipped:[{page:1,reason:'No test-like content.'}]};throw error;}}`}));
  }}]});
  const {mountAnalysis}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`),root=document.querySelector('#summary'),analysis=mountAnalysis(root,()=>{});
  analysis.updateReports([{id:'cap-one',serial:1,name:'fictional-cap.pdf',contentType:'application/pdf',size:100},{id:'cap-two',serial:2,name:'fictional-other.pdf',contentType:'application/pdf',size:100}],['cap-one','cap-two']);
  await analysis.prepare();assert.equal(root.querySelector('#analysis-status').textContent,"We couldn't finish reading this report. Tap Try again.");
  const details=root.querySelector('#scan-page-coverage details');assert(details);assert.equal(details.querySelector('summary').textContent,'See page details');assert(!details.textContent.includes(reason));const stopped=root.querySelector('.reading-stopped');assert(stopped);assert(stopped.textContent.includes(reason));assert(stopped.textContent.includes('Reading stopped on page 57'));assert.equal(stopped.closest('details'),null);assert(details.textContent.includes('34 of 44 scan/fallback pages checked · PDF total: 69 pages'));assert.equal(root.querySelector('.page-coverage-summary').textContent,"59 pages checked · test results found on 25 · 1 had no test results · 1 page couldn't be read, try uploading again");assert(!/scan|fallback|OCR|AI vision/.test(root.querySelector('.page-coverage-summary').textContent));assert(details.textContent.includes('No test-like content.'));assert(!details.textContent.includes('at handler'));
  assert.equal(root.querySelector('#retry-summary').hidden,false);console.log('UI PROOF: friendly error retained; stored cap reason visible outside collapsed details; PDF total shown; no stack trace.');
 }finally{dom.window.close();for(const key of keys){if(old[key]===undefined)delete globalThis[key];else globalThis[key]=old[key];}}
});

test('daily-limit banner hides retry until midnight IST, then restores retry without an automatic read',async()=>{
 const dom=new JSDOM('<div id="summary"></div>',{url:'http://localhost:5173'}),keys=['window','document','localStorage','MutationObserver','fetch'],old=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,MutationObserver:dom.window.MutationObserver});
 const realNow=Date.now;let now=Date.parse('2026-10-16T18:29:59Z'),resume;Date.now=()=>now;
 dom.window.setTimeout=callback=>{resume=callback;return 1;};dom.window.clearTimeout=()=>{};
 globalThis.fetch=async()=>new Response('fictional scanned PDF',{headers:{'Content-Type':'application/pdf'}});
 try{
 const bundle=await build({entryPoints:['src/analysis.js'],bundle:true,write:false,format:'esm',platform:'node',define:{'import.meta.env.VITE_CONVEX_URL':'"https://fictional.convex.cloud"'},loader:{'.css':'empty'},plugins:[{name:'daily-limit-ui',setup(b){
 b.onResolve({filter:/report-viewer\.js$|report-reader\.js$|vision-client\.js$/},a=>({path:a.path,namespace:'daily-cap'}));
 b.onLoad({filter:/.*/,namespace:'daily-cap'},a=>({contents:a.path.includes('report-viewer')?'export async function openReportViewer(){}':a.path.includes('vision-client')?`export const VISION_FAILURE="We couldn't finish reading this report. Tap Try again.";export const savedVisionReading=()=>null;export const finishVisionReading=()=>{};export function visionReading(_ids,{onStatus}){return async(_canvas,page,file)=>{onStatus({status:'failed',reportId:file.id,page,retryAt:Date.parse('2026-10-16T18:30:00Z'),failureReason:'Scan reading stopped: HealthStats has reached its app-wide daily limit of 400 vision pages. Try again tomorrow.'});throw Error(VISION_FAILURE);};}`:`export async function readLabReport(_blob,_progress,_type,options){await options.vision(null,1);}`}));
 }}]});
 const {mountAnalysis}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`),root=document.querySelector('#summary'),analysis=mountAnalysis(root,()=>{});
 analysis.updateReports([{id:'daily-one',name:'fictional-scan.pdf',contentType:'application/pdf',size:100},{id:'daily-two',name:'fictional-second.pdf',contentType:'application/pdf',size:100}],['daily-one','daily-two']);
 await analysis.prepare();
 assert.equal(root.querySelector('#analysis-status').textContent,'HealthStats has reached its daily AI vision limit of 400 pages. Reading resumes at 00:00 IST (India time) on 17 Oct 2026.');
 assert.equal(root.querySelector('#retry-summary').hidden,true);assert.equal(root.querySelector('#prepare-summary').disabled,true);assert(!root.querySelector('#reading-failures').textContent.includes('Tap Try again'));assert.equal(root.querySelector('#real-summary').textContent,'');
 now=Date.parse('2026-10-16T18:30:00Z');resume();
 assert.equal(root.querySelector('#retry-summary').hidden,false);assert.equal(root.querySelector('#retry-summary').disabled,false);assert.equal(root.querySelector('#prepare-summary').disabled,false);assert(root.querySelector('#analysis-status').textContent.includes('has reset'));assert.equal(root.querySelector('#real-summary').textContent,'','Reset never starts an AI call automatically');
 console.log('DAILY LIMIT UI: 400-page banner; resumes 17 Oct 2026 at 00:00 IST; Try again hidden before reset and available after reset; no automatic read.');
 }finally{Date.now=realNow;dom.window.close();for(const key of keys){if(old[key]===undefined)delete globalThis[key];else globalThis[key]=old[key];}}
});

test('Summary pauses just the differing-name file; Yes retains all pages and No removes it while the other report finishes',async()=>{
 for(const answer of ['yes','no']){
  const dom=new JSDOM('<div id="summary" hidden></div>',{url:'http://localhost:5173'}),keys=['window','document','localStorage','MutationObserver','fetch'];const old=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,MutationObserver:dom.window.MutationObserver});
  globalThis.fetch=async()=>new Response('fictional PDF',{headers:{'Content-Type':'application/pdf'}});
  try{
   const bundle=await build({entryPoints:['src/analysis.js'],bundle:true,write:false,format:'esm',platform:'node',define:{'import.meta.env.VITE_CONVEX_URL':'"https://fictional.convex.cloud"'},loader:{'.css':'empty'},plugins:[{name:'identity-pause-flow',setup(b){
    b.onResolve({filter:/report-reader\.js$|report-viewer\.js$|smart-summary-client\.js$/},a=>({path:a.path,namespace:'identity-flow'}));
    b.onLoad({filter:/.*/,namespace:'identity-flow'},a=>({resolveDir:process.cwd(),contents:a.path.includes('report-viewer')?'export async function openReportViewer(){}':a.path.includes('smart-summary-client')?'export async function requestSmartSummary(){return {available:false};}':`
     import {confirmReportIdentity} from './src/identity-confirmation.js';
     import {mergeScanResults} from './src/scan-results.js';let calls=0;
     export async function readLabReport(_b,_p,_t,options){calls++;
      const name=calls===1?'Alex Other':'Alex Sample';const sources=[{page:1,patientName:'Alex Sample',reportDate:calls===1?'2026-01-15':'2026-07-15'},{page:7,patientName:name,reportDate:null}];
      const identity=await confirmReportIdentity(sources,options.confirmIdentity);
      const scans=sources.map((s,i)=>({page:s.page,result:{reportKind:'blood',patientName:s.patientName,reportDate:s.reportDate,tests:[{name:i?'CRP':'Haemoglobin',value:i?'3':'13',unit:i?'mg/L':'g/dL',referenceRange:i?'0-5':'12-16',readable:true,sourceTop:.4}]}}));
      return mergeScanResults(scans,null,7,[],identity);
     }`}));
   }}]});
   const {mountAnalysis}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}#${answer}`),root=document.querySelector('#summary'),removed=[];
   const saved=[{id:'names-'+answer,serial:1,name:'fictional-names.pdf',contentType:'application/pdf',size:100},{id:'good-'+answer,serial:2,name:'fictional-good.pdf',contentType:'application/pdf',size:100}];let ids=saved.map(r=>r.id);
   const analysis=mountAnalysis(root,()=>{},{onRemoveReport:id=>{removed.push(id);ids=ids.filter(x=>x!==id);analysis.updateReports(saved,ids);}});analysis.updateReports(saved,ids);
   const pending=analysis.prepare();
   for(let n=0;n<100&&!root.querySelector('[data-identity-answer]');n++)await new Promise(r=>setTimeout(r,5));
   assert.equal(root.querySelector('#identity-confirmation').hidden,false);assert.equal(root.querySelector('#real-summary').textContent,'');
   root.querySelector(`[data-identity-answer="${answer}"]`).click();await pending;
   assert(root.querySelector('.real-summary-paper'),'The remaining readable report must finish');
   assert.equal(removed.length,answer==='no'?1:0);assert.equal(root.querySelectorAll('.analysis-selected-list>li').length,answer==='no'?1:2);
   assert(root.querySelector('#analysis-status').textContent.includes(answer==='no'?'1 report read':'2 reports read'));
   if(answer==='no')assert.equal(root.querySelector('#identity-confirmation').textContent,'Upload a separate file for each person.');
   console.log(`IDENTITY ${answer.toUpperCase()}: paused one file; ${answer==='yes'?'both pages retained; 2 reports finished':'only that report removed from selection; 1 report finished'}; no pages sent to AI again.`);
  }finally{dom.window.close();for(const k of keys){if(old[k]===undefined)delete globalThis[k];else globalThis[k]=old[k];}}
 }
});

test('Summary confirms different names across reports; Yes finishes and No returns to selection',async()=>{
 for(const answer of ['yes','no']){
  const dom=new JSDOM('<div id="summary" hidden></div>',{url:'http://localhost:5173'}),keys=['window','document','localStorage','MutationObserver','fetch'];const old=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,MutationObserver:dom.window.MutationObserver});globalThis.fetch=async()=>new Response('fictional PDF',{headers:{'Content-Type':'application/pdf'}});
  try{
   const bundle=await build({entryPoints:['src/analysis.js'],bundle:true,write:false,format:'esm',platform:'node',define:{'import.meta.env.VITE_CONVEX_URL':'"https://fictional.convex.cloud"'},loader:{'.css':'empty'},plugins:[{name:'cross-report-confirmation',setup(b){
    b.onResolve({filter:/report-reader\.js$|report-viewer\.js$|smart-summary-client\.js$/},a=>({path:a.path,namespace:'cross-report'}));
    b.onLoad({filter:/.*/,namespace:'cross-report'},a=>({contents:a.path.includes('report-viewer')?'export async function openReportViewer(){}':a.path.includes('smart-summary-client')?'export async function requestSmartSummary(){return {available:false};}':`let calls=0;export async function readLabReport(){calls++;return {date:calls===1?'2026-01-15':'2026-07-15',patientName:calls===1?'Alex Sample':'Alex Other',patientId:null,pageCount:1,usedPages:[1],warnings:[],unreadable:[],markers:[{key:'crp|mg/l',name:'CRP',value:3,unit:'mg/L',page:1,referenceText:'0-5'}]};}`}));
   }}]});
   const {mountAnalysis}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}#cross-${answer}`),root=document.querySelector('#summary');let visits=0;
   const analysis=mountAnalysis(root,()=>{},{onAddReports:()=>visits++});const saved=[{id:'cross-a-'+answer,serial:1,name:'fictional-first.pdf',contentType:'application/pdf',size:100},{id:'cross-b-'+answer,serial:2,name:'fictional-second.pdf',contentType:'application/pdf',size:100}];analysis.updateReports(saved,saved.map(r=>r.id));
   const pending=analysis.prepare();for(let n=0;n<100&&!root.querySelector('[data-report-set-answer]');n++)await new Promise(r=>setTimeout(r,5));
   const question=root.querySelector('#report-set-confirmation');assert.equal(question.hidden,false);assert(question.textContent.startsWith('These reports show different names. Are they the same person?'));assert(!question.textContent.includes('Alex'));assert.equal(root.querySelector('#real-summary').textContent,'');
   question.querySelector(`[data-report-set-answer="${answer}"]`).click();await pending;
   assert.equal(visits,answer==='no'?1:0);assert.equal(root.querySelectorAll('.real-summary-paper').length,answer==='yes'?1:0);assert.equal(root.querySelectorAll('.analysis-selected-list>li').length,2,'No returns to selection without removing reports');assert.equal(question.hidden,true);
   console.log(`CROSS-REPORT ${answer.toUpperCase()}: ${answer==='yes'?'summary finished for both original reports; set approval saved':'returned to selection; no summary generated; selection preserved'}; names absent from the question and saved answer.`);
  }finally{dom.window.close();for(const k of keys){if(old[k]===undefined)delete globalThis[k];else globalThis[k]=old[k];}}
 }
});
