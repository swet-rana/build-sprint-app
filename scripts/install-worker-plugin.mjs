import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
// Public assets only. Never derive this list from a browser request or app data.
export function installWorkerPlugin(){
 return {name:'healthstats-install-worker',apply:'build',async generateBundle(_options,bundle){
  const assets=Object.keys(bundle).filter(file=>/^assets\/.+\.(?:js|css)$/.test(file)).map(file=>'/'+file);
  const fonts=(await readdir(new URL('../public/fonts/',import.meta.url))).filter(file=>/\.(?:woff2?|woff)$/.test(file)).map(file=>'/fonts/'+file);
  assets.push('/typography.css',...fonts);assets.sort();
  const hash=createHash('sha256');
  for(const path of assets){hash.update(path);if(path.startsWith('/assets/')){const entry=bundle[path.slice(1)];hash.update(entry.type==='chunk'?entry.code:entry.source);}else hash.update(await readFile(new URL('../public'+path,import.meta.url)));}
  const template=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
  hash.update(template);
  hash.update(await readFile(new URL('../public/manifest.webmanifest',import.meta.url)));
  hash.update(await readFile(new URL('../index.html',import.meta.url)));
  const source=template.replace('/* BUILD_ASSETS */ []',JSON.stringify(assets)).replace('BUILD_VERSION',hash.digest('hex').slice(0,16));
  this.emitFile({type:'asset',fileName:'sw.js',source});
 }};
}
