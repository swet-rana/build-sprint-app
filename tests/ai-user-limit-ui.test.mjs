import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {build} from 'esbuild';
import {USER_AI_LIMIT_MESSAGE} from '../src/ai-user-limit.js';
test('the daily-limit notice leaves the completed plain summary and its counts visible',async()=>{
 const dom=new JSDOM('<div id="summary"></div>',{url:'http://localhost:5173'}),keys=['window','document','localStorage','MutationObserver'],before=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,MutationObserver:dom.window.MutationObserver});window.matchMedia=()=>({matches:true});window.HTMLElement.prototype.scrollIntoView=()=>{};
 localStorage.setItem('health-history-upload-session','a'.repeat(64));
 const parsed={reportKind:'blood',date:'2026-01-15',patientName:'Fictional Person',patientId:null,labName:'',pageCount:1,usedPages:[1],excludedPages:[],warnings:[],markers:[{key:'haemoglobin|g/dl',name:'Haemoglobin',value:10,unit:'g/dL',referenceText:'12-16',page:1}]};
 const replacements={
  'auth-client.js':`export const signedInOwner=()=> 'fictional-owner';export const authClient=()=>({action:async()=>({available:false,error:${JSON.stringify(USER_AI_LIMIT_MESSAGE)}})});`,
  'evaluation-log.js':`export const evaluationLogger=()=>({begin:async()=> 'fictional-summary',finish:async()=>{}});`,
  'report-reader.js':`export const readLabReport=async()=>(${JSON.stringify(parsed)});`,
  'report-viewer.js':'export async function openReportViewer(){}',
  'report-cache.js':"export const reportCache=()=>({original:async()=>new Blob(['fictional']),reading:async(_report,read)=>read(new Blob(['fictional']))});",
  'test-match-client.js':'export const testMatching=()=>null;',
  'vision-client.js':`export const VISION_FAILURE="We couldn't finish reading this report. Tap Try again.";export const savedVisionReading=()=>null;export const finishVisionReading=()=>{};export const visionReading=()=>null;`,
 };
 try{
  const compiled=await build({entryPoints:['src/analysis.js'],bundle:true,write:false,format:'esm',platform:'node',define:{'import.meta.env.VITE_CONVEX_URL':'"https://fictional.convex.cloud"'},loader:{'.css':'empty'},plugins:[{name:'fictional-daily-limit',setup(b){b.onResolve({filter:/\.js$/},args=>{const name=args.path.split('/').at(-1);if(replacements[name])return {path:name,namespace:'fictional'};});b.onLoad({filter:/.*/,namespace:'fictional'},args=>({contents:replacements[args.path]}));}}]});
  const {mountAnalysis}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64')),root=document.querySelector('#summary'),analysis=mountAnalysis(root,()=>{});
  analysis.updateReports([{id:'fictional-report',serial:1,name:'fictional.pdf',size:100,contentType:'application/pdf',pageCount:1}],['fictional-report']);await analysis.prepare();
  assert.equal(root.querySelector('#analysis-status').textContent,USER_AI_LIMIT_MESSAGE);assert(root.querySelector('.real-summary-paper'));assert(root.querySelector('.marker'));assert.equal(root.querySelector('#analysis-selection-count').textContent,'1 of 10 reports selected');assert.equal(root.querySelector('#retry-summary').hidden,true);
  console.log('USER LIMIT UI: exact message; Reports summary and counts remain visible; retry hidden until reset.');
 }finally{dom.window.close();for(const key of keys){if(before[key]===undefined)delete globalThis[key];else globalThis[key]=before[key];}}
});
