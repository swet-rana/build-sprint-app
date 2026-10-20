import {nodeTestTarget} from './test-target-node.mjs';
// Real PDF -> real OCR rejection -> Convex action -> OpenAI vision -> production comparison data.
// Uses only fictional data in a fresh isolated session; no API key is read by this script.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {createCanvas,DOMMatrix,ImageData,Path2D} from '@napi-rs/canvas';
import {createWorker} from 'tesseract.js';
import {ConvexHttpClient} from 'convex/browser';
import {api} from '../convex/_generated/api.js';
import {ocrPage} from '../src/ocr-page.js';
import {scanPageCheck} from '../src/scan-screening.js';
import {mergeScanResults} from '../src/scan-results.js';
import {execFileSync} from 'node:child_process';
const url=nodeTestTarget('vision-integration.mjs','VISION_TEST_CONVEX_URL');
const client=new ConvexHttpClient(url),sessionKey=randomBytes(32).toString('hex'),other=randomBytes(32).toString('hex'),site=url.replace('.cloud','.site');
const credentials=await client.action(api.auth.signIn,{provider:'password',params:{flow:'signUp',email:`vision-${randomUUID()}@example.invalid`,password:randomUUID()+'Aa1!',name:'Fictional vision test'}});const token=credentials.tokens.token;client.setAuth(token);
const bytes=await readFile(new URL('./fixtures/scan-filter-sample.pdf',import.meta.url));
const form=new FormData();form.set('sessionKey',sessionKey);form.set('uploadId',randomUUID());form.set('file',new File([bytes],'fictional-27-page-scan.pdf',{type:'application/pdf'}));
const uploaded=await fetch(`${site}/reports/upload`,{method:'POST',headers:{Origin:site,Authorization:`Bearer ${token}`},body:form});assert(uploaded.ok,await uploaded.clone().text());const reportId=(await uploaded.json()).reportId;
Object.assign(globalThis,{DOMMatrix,ImageData,Path2D});const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');const task=getDocument({data:new Uint8Array(bytes),useSystemFonts:true});let worker;
try{
 const pdf=await task.promise;assert.equal(pdf.numPages,27);
 worker=await createWorker('eng',1,{langPath:new URL('../node_modules/@tesseract.js-data/eng/4.0.0_best_int',import.meta.url).pathname,cacheMethod:'none'});await worker.setParameters({preserve_interword_spaces:'1'});
 const eligible=[],skipped=[];
 for(let n=1;n<=pdf.numPages;n++){
  const page=await pdf.getPage(n);assert.equal((await page.getTextContent()).items.length,0,'Fictional scans must not contain a text layer');
  const viewport=page.getViewport({scale:2}),canvas=createCanvas(viewport.width,viewport.height);await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport}).promise;
  const ocr=await worker.recognize(canvas.toBuffer('image/png'),{}, {blocks:true}),screening=scanPageCheck(ocr.data);
  if(!screening.hasTestContent){skipped.push(n);continue;}
  assert.throws(()=>ocrPage(ocr.data,canvas.width,canvas.height,n),e=>['NO_TABLE','LOW_CONFIDENCE'].includes(e.code));eligible.push({n,canvas,ocr});
 }
 assert.deepEqual(skipped,Array.from({length:26},(_,i)=>i+1));assert.deepEqual(eligible.map(p=>p.n),[27]);
 console.log('Real local OCR checked all 27 image-only pages: 26 covers/images skipped before AI; only physical page 27 contains test-like content.');
 const {n,canvas,ocr}=eligible[0];
 const readingId=await client.mutation(api.vision.begin,{sessionKey,reportIds:[reportId]});
 const image=canvas.toDataURL('image/jpeg',0.85),args={sessionKey,readingId,reportId,page:n,image};
 let diagnostics;try{ocrPage(ocr.data,canvas.width,canvas.height,n);}catch(error){diagnostics=error.diagnostics;}
 const scan=await client.action(api.vision.read,{...args,...(diagnostics?{ocrDiagnostics:JSON.stringify(diagnostics)}:{})}),result=mergeScanResults([{page:n,result:scan}],null,27);
 assert.equal(result.date,'2026-07-15');assert.equal(result.patientName,'Sample Patient');
 assert.deepEqual(result.markers.map(m=>[m.name,m.value,m.unit]),[['Haemoglobin',13.2,'g/dL'],['C-reactive protein',3,'mg/L'],['Vitamin D',24,'ng/mL']]);
 assert.deepEqual(result.markers.map(m=>m.referenceText.replace(/\s/g,'')),['12-16','0-5','30-100']);assert(result.markers.every(m=>m.readPath==='vision'&&m.page===27));
 console.log('Real Convex/OpenAI vision returned all fictional expected results; values omitted from output.');
 await assert.rejects(client.action(api.vision.read,{...args,sessionKey:other}));console.log('A different browser session cannot read this scan.');
 const production=url.includes('zealous-kiwi-423');
 const logs=JSON.parse(execFileSync(new URL('../node_modules/.bin/convex',import.meta.url).pathname,['run','--inline-query',`return (await ctx.db.query('evaluationRuns').withIndex('by_session',q=>q.eq('sessionKey',${JSON.stringify(sessionKey)})).take(20)).map(r=>({id:r._id,status:r.status}));`,...(production?['--prod']:[])],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));
 const saved=logs.find(r=>r.status==='succeeded');assert(saved);const own=await client.query(api.evaluations.get,{sessionKey,runId:saved.id});assert(own.outputUrl);const logged=await(await fetch(own.outputUrl,{headers:{Authorization:`Bearer ${token}`}})).json();assert(logged.imageStorageId);assert(logged.request);assert(logged.rawResponse);assert.deepEqual(logged.result,scan);console.log('The owner-authenticated reading log retained its scan image and structured result.');
 console.log('Exactly one real AI vision call; all known values retain physical source page 27 and scan provenance.');
}finally{await worker?.terminate();await task.destroy();await client.mutation(api.reports.setDeleted,{sessionKey,reportId,deleted:true});console.log('Fictional upload moved to its isolated session’s trash.');}
