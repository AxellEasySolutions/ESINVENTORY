// Local PDF reader. Only the renderer and its shared resources come from the CDN.
(function(root){
 const base='https://cdn.jsdelivr.net/npm/pdfjs-dist@5.6.205/';
 async function load(){
   const pdf=await import(base+'legacy/build/pdf.min.mjs');
   pdf.GlobalWorkerOptions.workerSrc=base+'legacy/build/pdf.worker.min.mjs';
   return pdf;
 }
 function lines(items,viewport,util){
   const words=[];
   for(const item of items){
     if(!item.str?.trim())continue;
     const m=util.transform(viewport.transform,item.transform);
     words.push({x:m[4],y:m[5],height:Math.hypot(m[2],m[3]),width:item.width,text:item.str.trim()});
   }
   const rows=[];
   for(const word of words.sort((a,b)=>a.y-b.y)){
     const last=rows.at(-1);
     if(!last||word.y-last[0].y>Math.max(1.5,Math.min(word.height,last[0].height)*.35))rows.push([word]);
     else last.push(word);
   }
   return rows.map(row=>{
     let text='',end;
     for(const w of row.sort((a,b)=>a.x-b.x)){
       if(text&&w.x-end>w.height*.12)text+=' ';
       text+=w.text;end=w.x+w.width;
     }
     return text;
   }).join('\n');
 }
 async function read(file,{active,ocr,progress,choose,register},getLibrary=load){
   const bytes=new Uint8Array(await file.arrayBuffer());
   if(!new TextDecoder().decode(bytes.subarray(0,1024)).includes('%PDF-'))throw Error('Choose a valid PDF.');
   let pdf;
   try{pdf=await getLibrary()}catch{throw Error('Could not load the PDF reader. Check your connection.')}
   if(!active())return '';
   const task=pdf.getDocument({data:bytes,isEvalSupported:false,enableXfa:false,
     standardFontDataUrl:base+'standard_fonts/',cMapUrl:base+'cmaps/',cMapPacked:true,wasmUrl:base+'wasm/'});
   let closing;
   const close=()=>closing??=task.destroy().catch(()=>{});
   register(close);
   try{
     const doc=await task.promise,parts=[],numbers=new Set();
     for(let n=1;n<=doc.numPages;n++){
       if(!active())return '';
       progress('Reading invoice · page '+n+' of '+doc.numPages+'…');
       const page=await doc.getPage(n),view=page.getViewport({scale:1});
       let text='';
       try{text=lines((await page.getTextContent()).items,view,pdf.Util)}catch{}
       if(!active())return '';
       if(!choose(text,undefined,doc.numPages>1)){
         // Keep a full-page scan at its native resolution. The OCR stage handles enlargement.
         let scale=3;
         if(!text.trim()){
           const ops=await page.getOperatorList();
           const images=[];
           ops.fnArray.forEach((op,i)=>{
             const a=ops.argsArray[i];
             if(op===pdf.OPS.paintImageXObject)images.push([a[1],a[2]]);
             if(op===pdf.OPS.paintInlineImageXObject)images.push([a[0].width,a[0].height]);
           });
           if(images.length===1){
             const [w,h]=images[0];
             if(Math.max(w,h)>450&&Math.abs(w/h-view.width/view.height)<.04)scale=w/view.width;
           }
         }
         if(!active())return '';
         const viewport=page.getViewport({scale:Math.min(scale,2600/Math.max(view.width,view.height))});
         const canvas=document.createElement('canvas');
         canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
         try{
           await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport}).promise;
           if(!active())return '';
           let scan;
           try{scan=await ocr(canvas,doc.numPages===1)}
           catch(error){
             if(!text.trim()||/Different invoice numbers/.test(error.message))throw error;
             scan=text;
           }
           if(!active())return '';
           text=choose(text,scan);
         }finally{canvas.width=canvas.height=1}
       }
       for(const m of text.matchAll(/\binvoice(?:[ \t]+(?:number|no\.?))?[ \t:#]+([a-z\d-]*\d[a-z\d-]*)\b/gi))numbers.add(m[1].toUpperCase());
       if(numbers.size>1)throw Error('Different invoice numbers found. Choose one invoice per PDF.');
       parts.push(text);page.cleanup();
     }
     return parts.join('\n');
   }catch(e){
     if(e.name==='PasswordException')throw Error('Choose a PDF without a password.');
     if(e.name==='InvalidPDFException')throw Error('Could not open this PDF. Check the file.');
     throw e;
   }finally{await close();if(active())register(null)}
 }
 read.warm=()=>load().catch(()=>{});
 if(typeof module!=='undefined')module.exports={read,lines};else root.readInvoicePDF=read;
})(globalThis);
