import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {rewriteStorageReferences,scanImageIds} from '../convex/privateFileRules.js';
const directory=await mkdtemp(tmpdir()+'/healthstats-files-test-');
async function load(name){const outfile=`${directory}/${name}.mjs`;await build({entryPoints:[`convex/${name}.ts`],outfile,bundle:true,platform:'node',format:'esm'});return import(pathToFileURL(outfile));}
const migration=await load('filePrivacy'),files=await load('privateFiles');
function harness(){
 const rows=new Map(),storage=new Map(),deleted=[];let sequence=0;
 const query=table=>({withIndex(_name,fn){const conditions=[],q={eq(k,v){conditions.push([k,v]);return q;}};fn(q);const found=()=>[...rows.values()].filter(row=>row.table===table&&conditions.every(([k,v])=>row[k]===v));return {unique:async()=>found()[0]??null,first:async()=>found()[0]??null,take:async n=>found().slice(0,n),paginate:async()=>({page:found(),isDone:true,continueCursor:''})};}});
 const ctx={auth:{getUserIdentity:async()=>({subject:'fictional-a|session'})},db:{get:async(_t,id)=>rows.get(id)??null,query,insert:async(table,data)=>{const id='row-'+ ++sequence;rows.set(id,{_id:id,table,...data});return id;},patch:async(_t,id,patch)=>Object.assign(rows.get(id),patch),system:{get:async(_t,id)=>storage.get(id)??null}},storage:{delete:async id=>{deleted.push(id);storage.delete(id);}}};
 rows.set('run',{_id:'run',table:'filePrivacyRuns',phase:'delete',files:1,verified:0,deleted:0,oldLinksBlocked:0});return {ctx,rows,storage,deleted};
}
test('rewriting storage references preserves every other result and page field, including embedded JSON',()=>{
 const original={imageStorageId:'old-image',request:{content:[{type:'input_image',storageId:'old-image'}]},page:7,result:{tests:[{name:'Fictional analyte',value:'fictional',unit:'fictional',page:7}]},embedded:JSON.stringify({storageId:'old-image',page:7})};
 const result=rewriteStorageReferences(original,new Map([['old-image','new-image']]));assert.equal(result.imageStorageId,'new-image');assert.deepEqual(result.result,original.result);assert.equal(result.page,7);assert.equal(JSON.parse(result.embedded).storageId,'new-image');assert.equal(original.imageStorageId,'old-image');assert.deepEqual(scanImageIds(result),['new-image']);
});
test('a copy with a different checksum or size never replaces or deletes the original',async()=>{
 const h=harness();h.rows.set('copy',{_id:'copy',table:'filePrivacyCopies',runId:'run',oldId:'old',size:12,sha256:'correct',state:'pending'});h.storage.set('new',{size:12,sha256:'wrong'});
 await assert.rejects(migration.copied._handler(h.ctx,{id:'copy',newId:'new'}),/verification failed/);assert.equal(h.rows.get('copy').state,'pending');assert.deepEqual(h.deleted,[]);
});
test('old storage is deleted only after the final replacement checksum is verified; no records are deleted',async()=>{
 const h=harness();h.rows.set('copy',{_id:'copy',table:'filePrivacyCopies',runId:'run',oldId:'old',newId:'new',state:'ready',expectedSha:'correct',expectedSize:12});h.storage.set('old',{size:12,sha256:'correct'});h.storage.set('new',{size:12,sha256:'wrong'});
 await assert.rejects(migration.remove._handler(h.ctx,{id:'copy',before:200}),/verification failed/);assert.deepEqual(h.deleted,[]);h.storage.get('new').sha256='correct';await migration.remove._handler(h.ctx,{id:'copy',before:200});assert.deepEqual(h.deleted,['old']);assert(h.storage.has('new'));assert.equal(h.rows.size,2);assert.equal(h.rows.get('run').deleted,1);
});
test('scan files require the evaluation owner; neither another user nor signed out can obtain their storage id',async()=>{
 const h=harness();h.rows.set('evaluation',{_id:'evaluation',table:'evaluationRuns',ownerId:'fictional-a',scanStorageIds:['image']});
 assert.equal(await files.scan._handler(h.ctx,{runId:'evaluation',image:0}),'image');
 await assert.rejects(files.scan._handler({...h.ctx,auth:{getUserIdentity:async()=>({subject:'fictional-b|session'})}},{runId:'evaluation',image:0}),e=>e.data==='Not found');
 await assert.rejects(files.scan._handler({...h.ctx,auth:{getUserIdentity:async()=>null}},{runId:'evaluation',image:0}));
});
test('stale internal references resolve through rotation without changing the reader',async()=>{
 const h=harness();h.rows.set('alias-1',{table:'filePrivacyCopies',oldId:'old',newId:'middle'});h.rows.set('alias-2',{table:'filePrivacyCopies',oldId:'middle',newId:'new'});assert.equal(await files.currentFile(h.ctx,'old'),'new');
});
test('migration is internal only, never deletes a record, and no browser code requests a storage URL',async()=>{
 const source=await readFile(new URL('../convex/filePrivacy.ts',import.meta.url),'utf8');assert(!/\bctx\.db\.delete\s*\(/.test(source));assert(!/export const \w+=(?:action|mutation|query)\(/.test(source));
 for(const name of ['http.ts','evaluations.ts','reports.ts','privateFiles.ts'])assert(!(await readFile(new URL('../convex/'+name,import.meta.url),'utf8')).includes('storage.getUrl('));
});

test('migration copies up to three files together and verifies every copy before any deletion',async()=>{
 const h=harness();h.rows.get('run').phase='copy';let active=0,maximum=0,sequence=0;
 for(let i=0;i<3;i++)h.rows.set('copy-'+i,{_id:'copy-'+i,table:'filePrivacyCopies',runId:'run',oldId:'old-'+i,state:'pending',size:4,sha256:'same',contentType:'application/pdf'});
 h.ctx.runQuery=async(ref,args)=>{
  const {getFunctionName}=await import('convex/server'),name=getFunctionName(ref);
  if(name==='filePrivacy:state')return h.rows.get('run');
  if(name==='filePrivacy:batch')return [...h.rows.values()].filter(row=>row.table==='filePrivacyCopies'&&row.state===args.state);
  assert.fail('Unexpected query');
 };
 h.ctx.storage.get=async()=>new Blob(['same'],{type:'application/pdf'});
 h.ctx.storage.store=async blob=>{active++;maximum=Math.max(maximum,active);await new Promise(resolve=>setImmediate(resolve));active--;const id='new-'+ ++sequence;h.storage.set(id,{sha256:'same',size:blob.size,contentType:blob.type});return id;};
 h.ctx.runMutation=async(ref,args)=>migration.copied._handler(h.ctx,args);
 await migration.step._handler(h.ctx,{runId:'run'});assert.equal(maximum,3);assert.equal([...h.rows.values()].filter(row=>row.state==='copied').length,3);assert.deepEqual(h.deleted,[]);
});
test('deletion cannot run while records are still being repointed',async()=>{
 const h=harness();h.rows.get('run').phase='reports';h.rows.set('copy',{_id:'copy',table:'filePrivacyCopies',runId:'run',oldId:'old',newId:'new',state:'ready'});
 await assert.rejects(migration.remove._handler(h.ctx,{id:'copy',before:200}),/References have not been updated/);assert.deepEqual(h.deleted,[]);
});

test('final verification checks that each old object is absent and its replacement still matches',async()=>{
 const h=harness();h.rows.set('copy',{_id:'copy',table:'filePrivacyCopies',runId:'run',oldId:'old',newId:'new',state:'deleted',expectedSha:'correct',expectedSize:4});h.storage.set('new',{sha256:'correct',size:4});
 const result=await migration.verifyPage._handler(h.ctx,{runId:'run',cursor:null});assert.equal(result.retired,1);assert.equal(result.verified,1);
 h.storage.set('old',{sha256:'correct',size:4});await assert.rejects(migration.verifyPage._handler(h.ctx,{runId:'run',cursor:null}),/not been retired/);
 h.storage.delete('old');h.storage.get('new').sha256='wrong';await assert.rejects(migration.verifyPage._handler(h.ctx,{runId:'run',cursor:null}),/failed final verification/);
});
