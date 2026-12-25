import {authHeaders,signedInOwner} from './auth-client.js';
import {pdfLibrary} from './pdf-library.js';
// Read from the authenticated server, never from the browser's original-file cache.
export async function checkRecoveredFile({site,sessionKey,ownerId,reportId,original}){
 const current=()=>{if(signedInOwner()!==ownerId)throw Error('Online saving could not be confirmed.');};
 current();
 const response=await fetch(`${site}/reports/open`,{method:'POST',cache:'no-store',headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify({sessionKey,reportId})});
 if(!response.ok)throw Error('Online saving could not be confirmed.');
 const blob=await response.blob();current();
 if(original){
  const digest=async value=>new Uint8Array(await crypto.subtle.digest('SHA-256',await value.arrayBuffer()));
  const [saved,local]=await Promise.all([digest(blob),digest(original)]);
  if(saved.some((byte,index)=>byte!==local[index]))throw Error('Online saving could not be confirmed.');
 }
 if(blob.type==='application/pdf'){
  const {getDocument}=await pdfLibrary(),task=getDocument({data:new Uint8Array(await blob.arrayBuffer())});
  try{const pdf=await task.promise,page=await pdf.getPage(1),viewport=page.getViewport({scale:1}),canvas=document.createElement('canvas');canvas.width=viewport.width;canvas.height=viewport.height;
   await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport}).promise;
  }finally{await task.destroy();}
 }else if(blob.type.startsWith('image/')){
  const url=URL.createObjectURL(blob);try{const image=new Image();image.src=url;await image.decode();}finally{URL.revokeObjectURL(url);}
 }else throw Error('Online saving could not be confirmed.');
 current();return true;
}
