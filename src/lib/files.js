/* ================= PDF LOADER ================= */
let pdfPromise=null;
function loadPdfJs(){
  if(pdfPromise)return pdfPromise;
  pdfPromise=new Promise((res,rej)=>{
    const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload=()=>{try{const lib=window.pdfjsLib;const workerBlob=new Blob(["importScripts('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js');"],{type:'application/javascript'});lib.GlobalWorkerOptions.workerSrc=URL.createObjectURL(workerBlob);res(lib);}catch(e){rej(e);}};
    s.onerror=()=>rej(new Error('PDF engine failed to load'));document.head.appendChild(s);
  });
  return pdfPromise;
}
async function extractFile(file,onProgress){
  const name=file.name.toLowerCase();
  if(file.size>10*1024*1024)throw new Error('File exceeds the 10 MB limit.');
  if(name.endsWith('.txt')||name.endsWith('.md')){
    const text=await file.text();
    const parts=text.split(/\f/);const pages=[];
    parts.forEach(part=>{
      const paras=part.split(/\n\s*\n/);let buf='',pn=pages.length+1;
      paras.forEach(p=>{if((buf+p).length>2800&&buf){pages.push({page:pages.length+1,text:buf.trim()});buf='';}buf+=p+'\n\n';});
      if(buf.trim())pages.push({page:pages.length+1,text:buf.trim()});
    });
    if(!pages.length)throw new Error('This file appears to be empty.');
    return{pages,kind:name.endsWith('.md')?'md':'txt'};
  }
  if(name.endsWith('.pdf')){
    const lib=await loadPdfJs();
    const data=await file.arrayBuffer();
    const pdf=await lib.getDocument({data}).promise;
    const pages=[];
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i);const tc=await page.getTextContent();
      let text='';tc.items.forEach(it=>{text+=it.str;if(it.hasEOL)text+='\n';else text+=' ';});
      pages.push({page:i,text:text.trim()||'(no extractable text on this page)'});
      onProgress&&onProgress(i/pdf.numPages);
    }
    if(!pages.length)throw new Error('No pages found in this PDF.');
    return{pages,kind:'pdf'};
  }
  throw new Error('Unsupported file type. Upload PDF, TXT or MD (max 10 MB).');
}

export { extractFile, loadPdfJs, pdfPromise };
