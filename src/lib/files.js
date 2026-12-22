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
const NO_TEXT='(no extractable text on this page)';
const OCR_MAX_PAGES=15;
/* Pages that are only pictures (scans, photos of a worksheet) have no text layer. We read them on the student's own device with
   Tesseract (English), loaded on demand. Nothing is uploaded anywhere. */
let ocrPromise=null;
function loadTesseract(){
  if(window.Tesseract)return Promise.resolve(window.Tesseract);
  if(ocrPromise)return ocrPromise;
  ocrPromise=new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
    s.onload=()=>res(window.Tesseract);s.onerror=()=>{ocrPromise=null;rej(new Error('OCR engine failed to load'));};document.head.appendChild(s);});
  return ocrPromise;
}
async function ocrPdfPages(pdf,pageNums,onStep){
  const T=await loadTesseract();const worker=await T.createWorker('eng');const out={};
  try{for(let k=0;k<pageNums.length;k++){
    const n=pageNums[k];const page=await pdf.getPage(n);const vp=page.getViewport({scale:2});
    const cv=document.createElement('canvas');cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);
    await page.render({canvasContext:cv.getContext('2d'),viewport:vp}).promise;
    const r=await worker.recognize(cv);out[n]=((r&&r.data&&r.data.text)||'').trim();
    onStep&&onStep(k+1,pageNums.length);}}
  finally{try{await worker.terminate();}catch(_){}}
  return out;
}
async function extractFile(file,onProgress,onStatus){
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
    // pages with no text layer: try to read them as pictures
    let ocrDone=0;const blank=pages.filter(p=>p.text===NO_TEXT).map(p=>p.page);
    if(blank.length){
      try{onStatus&&onStatus('Reading pictures on '+Math.min(blank.length,OCR_MAX_PAGES)+' page(s)… this can take a minute');
        const got=await ocrPdfPages(pdf,blank.slice(0,OCR_MAX_PAGES),(k,t)=>onStatus&&onStatus('Reading pictures… page '+k+' of '+t));
        pages.forEach(p=>{const t=got[p.page];if(t&&t.replace(/\s+/g,'').length>=15){p.text=t;ocrDone++;}});}
      catch(_){/* offline or blocked: keep the placeholder, the caller explains it */}
    }
    const unreadable=pages.filter(p=>p.text===NO_TEXT).length;
    return{pages,kind:'pdf',ocrPages:ocrDone,unreadablePages:unreadable};
  }
  throw new Error('Unsupported file type. Upload PDF, TXT or MD (max 10 MB).');
}

export { NO_TEXT, extractFile, loadPdfJs, pdfPromise };
