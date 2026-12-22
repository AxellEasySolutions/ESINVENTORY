// Automatic fallback. Only return fields supported by two readings of the same region.
window.invoiceHandwriting=function(image,interpret,progress){
 let generation=0,worker,abort;
 function reset(){
   generation++;abort?.();abort=null;worker?.terminate();worker=null;
 }
 function recognize(patch,quality){
   return new Promise((resolve,reject)=>{
     worker ||= new Worker(new URL('invoices/pen-worker.js?v=2',document.baseURI),{type:'module'});
     let timer;
     const fail=()=>{clearTimeout(timer);reject(Error('Reader unavailable'))};
     const restart=()=>{clearTimeout(timer);timer=setTimeout(fail,120000)};
     abort=fail;restart();
     worker.onmessage=e=>{
       if(e.data.progress!=null){restart();return}
       clearTimeout(timer);abort=null;
       if(e.data.error)fail();else resolve(e.data.text);
     };
     worker.onerror=fail;
     worker.postMessage({...patch,quality},[patch.buffer]);
   });
 }
 reset.start=async function(){
   reset();
   const id=generation,found=[];
   const ratio=Math.min(1,2100/Math.max(image.naturalWidth,image.naturalHeight));
   const source=document.createElement('canvas');
   const w=source.width=Math.max(1,Math.round(image.naturalWidth*ratio));
   const h=source.height=Math.max(1,Math.round(image.naturalHeight*ratio));
   const c=source.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,w,h);c.drawImage(image,0,0,w,h);
   const pixels=c.getImageData(0,0,w,h).data;
   let {ink,boxes}=invoiceInk.rows(pixels,w,h,'blue');
   if(boxes.length<2)({ink,boxes}=invoiceInk.rows(pixels,w,h,'dark'));
   if(!boxes.length||boxes.length>32)return found;
   let quality=(globalThis.navigator?.deviceMemory??8)>=6&&!globalThis.navigator?.connection?.saveData?'base':'small';
   try{
     for(const [i,rect] of boxes.entries()){
       progress('Reading invoice… '+(i+1)+' / '+boxes.length);
       const read=filtered=>recognize(invoiceInk.patch(pixels,w,h,rect,filtered?ink:null),quality);
       let first;
       try{first=await read(true)}catch(e){
         if(id!==generation||quality==='small')throw e;
         worker?.terminate();worker=null;quality='small';first=await read(true);
       }
       if(id!==generation)return [];
       const second=await read(false);
       if(id!==generation)return [];
       const a=interpret(first),b=interpret(second);
       if(invoiceDraft.agree(a,b)||a?.key==='line'&&b?.key==='line'&&a.value===b.value&&a.item.unit!=null)found.push(a);
     }
   }catch{if(id!==generation)return [];found.incomplete=true}
   finally{if(id===generation)reset()}
   return found;
 };
 return reset;
};
