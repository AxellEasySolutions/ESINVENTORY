window.invoiceHandwriting=function(container,image,add){
 const el=k=>container.querySelector('#iv-'+k);
 let source,view,ctx,worker,selection,anchor,gen=0,ink,boxes,busy=false;
 function reset(){
   gen++;worker?.terminate();worker=null;source=null;ink=null;boxes=null;anchor=selection=null;busy=false;
   el('pen').hidden=true;el('pen-result').replaceChildren();el('pen-note').textContent='';
   if(view)view.width=view.height=1;
 }
 function draw(){
   ctx.drawImage(source,0,0);
   ctx.lineWidth=Math.max(2,source.width/260);
   ctx.strokeStyle='#007c69';
   for(const rect of selection?[selection]:boxes)ctx.strokeRect(...rect);
   el('pen-read').disabled=busy||(!selection&&!boxes.length);
 }
 function open(){
   reset();el('pen').hidden=false;
   const ratio=Math.min(1,2100/Math.max(image.naturalWidth,image.naturalHeight));
   source=document.createElement('canvas');source.width=Math.round(image.naturalWidth*ratio);source.height=Math.round(image.naturalHeight*ratio);
   const c=source.getContext('2d');c.drawImage(image,0,0,source.width,source.height);
   ({ink,boxes}=invoiceInk.rows(c.getImageData(0,0,source.width,source.height).data,source.width,source.height));
   view=el('pen-view');view.width=source.width;view.height=source.height;ctx=view.getContext('2d');
   const point=e=>{
     const b=view.getBoundingClientRect();
     return [Math.round(Math.min(1,Math.max(0,(e.clientX-b.left)/b.width))*view.width),Math.round(Math.min(1,Math.max(0,(e.clientY-b.top)/b.height))*view.height)];
   };
   view.onpointerdown=e=>{if(!busy){anchor=point(e);view.setPointerCapture(e.pointerId)}};
   view.onpointermove=e=>{
     if(!anchor||busy)return;
     const [x,y]=point(e),[a,b]=anchor;
     selection=[Math.min(x,a),Math.min(y,b),Math.abs(x-a),Math.abs(y-b)];draw();
   };
   view.onpointerup=view.onpointercancel=()=>{anchor=null;if(selection&&(selection[2]<14||selection[3]<6))selection=null;draw()};
   el('pen-auto').onclick=()=>{selection=null;draw()};
   el('pen-note').textContent=boxes.length?'Check the outlined lines or drag to select one line.':'Drag a box around a single handwritten line.';
   draw();
 }
 function recognize(rect,blue){
   const [x,y,w,h]=rect;
   const patch=source.getContext('2d').getImageData(x,y,w,h),d=patch.data;
   if(blue)for(let j=0;j<h;j++)for(let i=0;i<w;i++){
     const offset=4*(j*w+i),v=ink[(y+j)*source.width+x+i]?20:255;
     d[offset]=d[offset+1]=d[offset+2]=v;
   }
   return new Promise((resolve,reject)=>{
     worker ||= new Worker(new URL('invoices/pen-worker.js?v=1',document.baseURI),{type:'module'});
     const timer=setTimeout(reject,120000);
     worker.onmessage=e=>{clearTimeout(timer);if(e.data.error)reject();else resolve(e.data.text)};
     worker.onerror=()=>{clearTimeout(timer);reject()};
     worker.postMessage({buffer:d.buffer,w,h},[d.buffer]);
   });
 }
 async function run(){
   if(busy||!source)return;
   const id=gen,regions=selection?[selection]:boxes,blue=!selection;
   busy=true;draw();el('pen-auto').disabled=true;el('pen-result').replaceChildren();
   try{
     for(const [i,rect] of regions.entries()){
       el('pen-note').textContent='Reading handwriting on this device · '+(i+1)+' / '+regions.length;
       const text=await recognize(rect,blue);
       if(id!==gen)return;
       const card=document.createElement('article'),input=document.createElement('input'),crop=document.createElement('canvas');
       crop.width=rect[2];crop.height=rect[3];crop.style.cssText='display:block;max-width:100%;max-height:85px;margin-bottom:6px';
       crop.getContext('2d').drawImage(source,...rect,0,0,crop.width,crop.height);
       input.value=text;input.placeholder='Could not read this line';input.setAttribute('aria-label','Check suggested text');
       card.append(crop,input);
       const actions=document.createElement('div');actions.className='bar';
       for(const [key,title] of [['line','Add item'],['number','Invoice #'],['total','Total'],['tax','Tax'],['date','Date'],['vendor','Supplier']]){
         const btn=document.createElement('button');btn.type='button';btn.textContent=title;
         btn.onclick=()=>{
           if(id!==gen)return;
           const msg=add(key,input.value.trim());
           if(!msg)btn.disabled=true;
           el('pen-note').textContent=msg||'Added for review. Check the invoice below.';
         };actions.append(btn);
       }
       card.append(actions);el('pen-result').append(card);
     }
     el('pen-note').textContent='Verify each suggestion against the image, then choose the matching field.';
   }catch{
     if(id===gen)el('pen-note').textContent='Handwriting reader unavailable. Check the connection or retry with one line.';
   }finally{
     if(id===gen){worker?.terminate();worker=null;busy=false;el('pen-auto').disabled=false;draw()}
   }
 }
 el('hand').onclick=()=>{if(el('pen').hidden){el('pen-auto').disabled=false;open()}else reset()};
 el('pen-read').onclick=run;
 return reset;
};
