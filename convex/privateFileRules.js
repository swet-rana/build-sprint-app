// Only storage references change. Clinical text, values, ordering and page data
// are copied unchanged. JSON embedded inside a string is kept verbatim unless
// it contains a storage reference that needs replacing.
export function rewriteStorageReferences(value, replacements){
 if(typeof value==='string'){
  if(replacements.has(value))return replacements.get(value);
  if(/^[\s]*[\[{]/.test(value))try{const parsed=JSON.parse(value),next=rewriteStorageReferences(parsed,replacements);if(JSON.stringify(parsed)!==JSON.stringify(next))return JSON.stringify(next);}catch{}
  return value;
 }
 if(Array.isArray(value))return value.map(item=>rewriteStorageReferences(item,replacements));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,rewriteStorageReferences(item,replacements)]));
 return value;
}
export function scanImageIds(value){
 const found=new Set();
 function visit(node){
  if(!node||typeof node!=='object')return;
  for(const [key,item]of Object.entries(node)){
   if((key==='imageStorageId'||key==='storageId'&&node.type==='input_image')&&typeof item==='string')found.add(item);
   if(item&&typeof item==='object')visit(item);
  }
 }
 visit(value);return [...found];
}
