import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
// A static URL import is transformed in both Vite development and production.
export async function pdfLibrary(){
 const library=await import('pdfjs-dist/legacy/build/pdf.mjs');
 library.GlobalWorkerOptions.workerSrc=workerUrl;
 return library;
}
