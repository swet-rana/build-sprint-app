import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build} from 'vite';

test('fresh production build contains no fictional guest button, seed module or sample data',async()=>{
 const output=await mkdtemp(join(tmpdir(),'healthstats-guest-prod-check-'));
 try{
  await build({mode:'production',logLevel:'silent',build:{outDir:output,emptyOutDir:true}});
  async function inspect(dir){for(const entry of await readdir(dir,{withFileTypes:true})){
   const path=join(dir,entry.name);if(entry.isDirectory()){await inspect(path);continue;}
   assert(!/guest-recovery-demo|guestRecoveryLocal/.test(entry.name),'Local fixture module must not be emitted');
   const contents=await readFile(path);
   for(const marker of ['Load two fictional guest reports','Local fictional guest demo','Fictional guest report 1','Fictional guest report 2','guest-demo-summary-draft','Local recovery test - no real patient data'])assert(!entry.name.includes(marker)&&!contents.includes(Buffer.from(marker)),`Production artifact includes local fixture marker: ${marker}`);
  }}
  await inspect(output);
  const main=await readFile('src/main.js','utf8');assert.match(main,/import\.meta\.env\.DEV&&\['localhost','127\.0\.0\.1'\]\.includes\(location\.hostname\)/);
 }finally{await rm(output,{recursive:true,force:true});}
});
