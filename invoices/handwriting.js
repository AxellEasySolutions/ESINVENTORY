window.invoiceHandwriting=function(container,image,add,interpret){
 const el=k=>container.querySelector('#iv-'+k);
 let source,pixels,view,ctx,worker,selection,anchor,gen=0,ink,boxes,busy=false,abort,offset=0;
 function reset(){
   gen++;abort?.();abort=null;worker?.terminate();worker=null;source=null;pixels=null;ink=null;boxes=null;
   anchor=selection=null;busy=false;offset=0;
   el('pen').hidden=true;el('pen-result').replaceChildren();el('pen-note').textContent='';
   if(view)view.width=view.height=1;
   for(const k of ['pen-auto','pen-dark','quality'])el(k).disabled=false;
   if(el('pen-read'))el('pen-read').textContent='Read handwriting';
 }
 function draw(){
   ctx.drawImage(source,0,0);ctx.lineWidth=Math.max(1,source.width/320);ctx.strokeStyle='#007c69';
   for(const rect of selection?[selection]:boxes.slice(offset,offset+16))ctx.strokeRect(...rect);
   el('pen-read').disabled=!busy&&!selection&&!boxes.length;
 }
 function detect(mode){
   selection=null;offset=0;
   ({ink,boxes}=invoiceInk.rows(pixels,source.width,source.height,mode));
   const tiny=boxes.length&&boxes.filter(b=>b[3]<14).length>=boxes.length/2;
   el('pen-note').textContent=boxes.length?boxes.length+' regions. '+(tiny?'Very small writing. A closer photo will help. ':'')+'Check the outlines or drag over one line.':'Drag around a single line or try another ink color.';
   draw();
 }
 function open(mode='blue',automatic=false){
   reset();
   const ratio=Math.min(1,2100/Math.max(image.naturalWidth,image.naturalHeight));
   if(!image.naturalWidth)return;
   source=document.createElement('canvas');source.width=Math.max(1,Math.round(image.naturalWidth*ratio));source.height=Math.max(1,Math.round(image.naturalHeight*ratio));
   const c=source.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,source.width,source.height);c.drawImage(image,0,0,source.width,source.height);
   pixels=c.getImageData(0,0,source.width,source.height).data;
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
   detect(mode);
   if(automatic&&mode==='auto'&&boxes.length<2)detect('dark');
   if(automatic&&mode==='auto'&&(!boxes.length||boxes.length>32)){reset();return}
   el('pen').hidden=false;
   if(automatic&&boxes.length)run();
 }
 function recognize(rect,filtered,label){
   const patch=invoiceInk.patch(pixels,source.width,source.height,rect,filtered?ink:null);
   return new Promise((resolve,reject)=>{
     worker ||= new Worker(new URL('invoices/pen-worker.js?v=2',document.baseURI),{type:'module'});
     let timer;
     const fail=()=>{clearTimeout(timer);reject(Error('Reader unavailable'))};
     const restart=()=>{clearTimeout(timer);timer=setTimeout(fail,180000)};
     abort=fail;restart();
     worker.onmessage=e=>{
       if(e.data.progress!=null){restart();el('pen-note').textContent=label+' · '+e.data.part+' '+e.data.progress+'%';return}
       clearTimeout(timer);abort=null;
       if(e.data.error)fail();else resolve(e.data.text);
     };
     worker.onerror=fail;
     worker.postMessage({...patch,quality:el('quality').value},[patch.buffer]);
   });
 }
 function card(rect,first,second,id){
   const a=interpret(first),b=interpret(second),agree=invoiceDraft.agree(a,b);
   const row=document.createElement('article'),input=document.createElement('input'),crop=document.createElement('canvas');
   crop.width=rect[2];crop.height=rect[3];crop.style.cssText='display:block;max-width:100%;max-height:85px;min-height:28px;object-fit:contain;margin-bottom:6px';
   crop.getContext('2d').drawImage(source,...rect,0,0,crop.width,crop.height);
   input.value=(!a&&b?second:first)||second;input.placeholder='Check handwriting';input.setAttribute('aria-label','Check suggested text');
   const note=document.createElement('p'),actions=document.createElement('div');actions.className='bar';
   row.append(crop,input,note);
   let filled='';
   if(agree&&!add(a.key,a.value,true)){filled=a.key;note.textContent='Filled for review. Check against the original.'}
   else note.textContent=second&&first!==second?'Readings differ. Check this line.':'Review before applying.';
   if(second&&first&&second!==first){
     const alt=document.createElement('button');alt.type='button';alt.textContent='Other reading: '+(input.value===first?second:first);
     alt.onclick=()=>{const old=input.value;input.value=alt.textContent.slice(15);alt.textContent='Other reading: '+old};
     actions.append(alt);
   }
   for(const [key,title] of [['line','Add item'],['number','Invoice #'],['total','Total'],['tax','Tax'],['date','Date'],['vendor','Supplier']]){
     const btn=document.createElement('button');btn.type='button';btn.textContent=title;
     if(filled===key)btn.disabled=true;
     btn.onclick=()=>{
       if(id!==gen)return;
       const msg=add(key,input.value.trim());
       if(!msg)btn.disabled=true;
       note.textContent=msg||'Added for review. Check the invoice below.';
     };actions.append(btn);
   }
   row.append(actions);el('pen-result').append(row);
 }
 async function run(){
   if(busy){reset();return}
   if(!source)return;
   const id=gen,regions=selection?[selection]:boxes.slice(offset,offset+16);
   busy=true;draw();el('pen-read').textContent='Stop reading';
   for(const k of ['pen-auto','pen-dark','quality'])el(k).disabled=true;
   if(!offset&&!selection)el('pen-result').replaceChildren();
   try{
     for(const [i,rect] of regions.entries()){
       const label='Checking handwriting · '+(i+1)+' / '+regions.length;
       el('pen-note').textContent=label;
       const first=await recognize(rect,!selection,label);
       if(id!==gen)return;
       const second=selection?first:await recognize(rect,false,label);
       if(id!==gen)return;
       card(rect,first,selection?'':second,id);
     }
     if(!selection)offset+=regions.length;
     if(offset>=boxes.length)offset=0;
     el('pen-note').textContent=(regions.some(r=>r[3]<14)?'Very small writing. A closer photo may help. ':'')+'Verify each line below.'+(offset?' More rows are available.':'');
   }catch{
     if(id===gen)el('pen-note').textContent='Could not complete handwriting recognition. Check the connection, use Standard or select a single line.';
   }finally{
     if(id===gen){
       worker?.terminate();worker=null;busy=false;abort=null;
       el('pen-read').textContent=offset?'Read next lines':'Read handwriting';
       for(const k of ['pen-auto','pen-dark','quality'])el(k).disabled=false;
       draw();
     }
   }
 }
 el('pen-auto').onclick=()=>detect('blue');el('pen-dark').onclick=()=>detect('dark');
 el('hand').onclick=()=>{if(el('pen').hidden)open();else reset()};
 el('pen-read').onclick=run;
 reset.start=mode=>open(mode,true);
 return reset;
};
