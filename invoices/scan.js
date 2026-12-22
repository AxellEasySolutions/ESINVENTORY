(() => {
 const preview=!window.invoiceDriveConfig?.clientId || !window.invoiceDriveConfig?.pickerKey || !window.invoiceDriveConfig?.projectNumber;
 const form=document.getElementById('purchase-form'), panel=document.createElement('div');
 panel.className='form-card no-print'; panel.hidden=true;
 panel.innerHTML='<style>.form-card[hidden]{display:none!important}#invoice-tools{padding:16px;display:grid;gap:12px;color:var(--text-dark)}#invoice-tools button,#invoice-tools a{font:inherit;font-weight:600;border-radius:8px;padding:10px 14px;cursor:pointer;border:1px solid #c5d6ce;background:white;color:#155646}#invoice-tools button.primary{background:#145745;color:white}#invoice-tools button:disabled{opacity:.5;cursor:default}#invoice-tools .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}#invoice-tools label{display:grid;gap:4px;font-size:13px;font-weight:600;min-width:0}#invoice-tools :is(input,select){padding:10px;border:1px solid #becfc8;border-radius:6px;width:100%;min-width:0;background:white;color:#18342c;font-size:16px}#invoice-tools .fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,176px),1fr));gap:10px}#invoice-tools article{border-top:1px solid #dde6e0;padding:12px 0;overflow-wrap:anywhere}#invoice-tools img{width:100%;max-height:340px;object-fit:contain}#invoice-tools pre{white-space:pre-wrap;overflow-wrap:anywhere}#invoice-tools [role=status]{font-size:14px;color:#774306}</style>'+
 '<section id="invoice-tools"><div class="bar"><strong>Invoice scanner</strong><a href="https://drive.google.com/drive/folders/1zpE3px4URfo-c7_LAdVKXWhNOxzLWRjv" target="_blank" rel="noopener">Purchase Invoices ↗</a></div>'+
 '<div class="bar"><button id="iv-connect" disabled>Connect Drive</button><button id="iv-photo" class="primary">Take Photo</button><button id="iv-choose">Choose Image</button><button id="iv-clear">Clear</button></div>'+
 '<input hidden type="file" accept="image/*" capture="environment" id="iv-camera"><input hidden type="file" accept="image/*" id="iv-file">'+
 '<div class="fields"><label>Receipt type<select id="iv-mode"><option value="auto">Auto · print and handwriting</option><option value="blue">Handwritten · blue ink</option><option value="dark">Handwritten · black ink or pencil</option><option value="print">Printed only</option></select></label>'+
 '<label>Handwriting model<select id="iv-quality"><option value="small">Standard · 64 MB</option><option value="base">Enhanced · 338 MB</option></select></label></div>'+
 '<small>Local handwriting models download on first use plus runtime files. Choose Enhanced before scanning for difficult handwriting. Use Wi-Fi for the first download.</small>'+
 '<small>US dates · USD · One invoice per photo. '+(preview?'Preview only. Photos stay on this device. Drive uploads and stock changes are disabled.':'Review all items before confirming. The original goes to Google Drive.')+'</small><div id="iv-status" role="status"></div>'+
 '<div hidden id="iv-review"><img alt="Invoice preview"><div><button type="button" id="iv-hand">Handwritten receipt</button></div>'+
 '<div hidden id="iv-pen"><p>Check outlined rows or drag over a single line. Compare the suggestions with your photo.</p><canvas id="iv-pen-view" style="display:block;max-width:100%;max-height:65vh;touch-action:none;cursor:crosshair"></canvas>'+
 '<div class="bar"><button type="button" id="iv-pen-read" class="primary">Read handwriting</button><button type="button" id="iv-pen-auto">Detect blue ink</button><button type="button" id="iv-pen-dark">Detect dark ink</button></div><p id="iv-pen-note" role="status"></p><div id="iv-pen-result"></div></div><details><summary>Recognized text</summary><pre></pre></details><div class="fields" id="iv-header"></div><div id="iv-lines"></div>'+
 '<button id="iv-add">+ Add missing item</button><p id="iv-sum"></p><div id="iv-warning"></div><button class="primary" id="iv-post" disabled>Confirm purchase & update stock</button></div></section>';
 form.parentElement.before(panel);
 const el=k=>panel.querySelector('#iv-'+k), say=s=>el('status').textContent=s;
 if(preview){
   el('connect').textContent='Drive setup pending';
   el('post').textContent='Preview only — stock unchanged';
 }
 let user,photo,url,digest,products=[],suppliers=[],seq=0,workerLib,inFlight=false;
 const allowed=()=>usuarioActual?.accounting && canAccess('compras');
 const interpret=text=>invoiceDraft.extract(text,products,suppliers);
 const resetPen=window.invoiceHandwriting?.(panel,panel.querySelector('img'),(key,value,auto=false)=>{
   if(!allowed()||!value||inFlight)return 'Check the text first.';
   if(key==='line'){
     const guess=interpret(value)?.item||invoiceInk.parse(value)||{label:value};
     if(auto&&[...el('lines').querySelectorAll('[name=id]')].some(x=>x.value===guess.id))return 'Already listed. Review this line.';
     if(auto&&el('lines').children.length>=200)return 'Review the item limit.';
     line(guess);update();return;
   }
   const input=el('header').querySelector('[name="'+key+'"]');
   if(auto&&input.value)return 'Check the existing value first.';
   if(key==='date')value=readPurchaseInvoice(value,[],[]).date||'';
   if(key==='vendor'){
     const hits=[...input.options].filter(o=>o.value&&o.value.toLowerCase()===value.toLowerCase());
     if(hits.length!==1)return 'No unique supplier. Choose the supplier below.';
     value=hits[0].value;
   }
   if(key==='tax'||key==='total'){
     if(!/^\$?\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{2})?$/.test(value))return 'Check the dollar amount first.';
     value=value.replace(/[$,\s]/g,'');
   }
   if(!value)return 'Check the date. Use MM/DD/YYYY.';
   if(input.value&&input.value!==value&&!confirm('Replace the existing '+key+' with '+value+'?'))return 'Value unchanged.';
   input.value=value;update();
 },interpret);
 function clear(){
   resetPen?.();
   seq++;photo=null;digest=null;products=[];suppliers=[];URL.revokeObjectURL(url);url=null;
   panel.querySelector('img').removeAttribute('src');panel.querySelector('pre').textContent='';
   for(const id of ['lines','header','warning','sum'])el(id).replaceChildren();
   el('review').hidden=true;el('file').value=el('camera').value='';say('');
 }
 function refresh(){
   if(!allowed()||user!==usuarioActual){clear();invoiceDrive.clear();user=usuarioActual;if(!preview)el('connect').textContent='Connect Drive'}
   panel.hidden=!allowed();
   if(!panel.hidden&&!preview)invoiceDrive.init().then(()=>el('connect').disabled=false).catch(e=>say(e.message));
 }
 window.purchaseScan={refresh,reset(){clear();user=null;invoiceDrive.clear();panel.hidden=true}};
 function ocrLib(){
   if(!workerLib)workerLib=new Promise((ok,fail)=>{
     const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';
     script.onload=ok;script.onerror=()=>{workerLib=null;fail(Error('Could not download the OCR reader.'))};document.head.append(script);
   });
   return workerLib;
 }
 async function recognize(file,ticket){
   await ocrLib();
   if(ticket!==seq)return '';
   const image=panel.querySelector('img');await image.decode();
   if(ticket!==seq)return '';
   const scale=Math.min(1,2600/Math.max(image.naturalWidth,image.naturalHeight));
   const canvas=document.createElement('canvas');canvas.width=image.naturalWidth*scale;canvas.height=image.naturalHeight*scale;
   const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(image,0,0,canvas.width,canvas.height);
   let hasGrid=false;
   if(window.prepareInvoice){
     const d=ctx.getImageData(0,0,canvas.width,canvas.height).data;
     const gray=new Uint8Array(d.length/4);
     for(let i=0;i<gray.length;i++)gray[i]=Math.round(.2126*d[i*4]+.7152*d[i*4+1]+.0722*d[i*4+2]);
     const {out,W,H,grid}=prepareInvoice(gray,canvas.width,canvas.height);
     hasGrid=grid;
     canvas.width=W;canvas.height=H;
     const raster=ctx.createImageData(W,H),dest=raster.data;
     for(let i=0;i<out.length;i++){
       const j=i*4;dest[j]=dest[j+1]=dest[j+2]=out[i];dest[j+3]=255;
     }
     ctx.putImageData(raster,0,0);
   }
   const w=await Tesseract.createWorker('eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',
     corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',langPath:'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int'});
   try{
     await w.setParameters({tessedit_pageseg_mode:'6'});
     const raw=(await w.recognize(canvas)).data.text;
     const rate=text=>{
       const r=window.readSupplierTable?.(text,[],[]);
       return r?(r.total?1000:0)+r.items.length*10+Number(!!r.number):0;
     };
     if(!hasGrid||ticket!==seq||rate(raw)>=1000)return raw;
     say('Checking the invoice table with a second contrast setting…');
     const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
     for(let i=0;i<pixels.data.length;i+=4){
       const v=255-(255-pixels.data[i])*1.55;
       pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v;
     }
     ctx.putImageData(pixels,0,0);
     const retry=(await w.recognize(canvas)).data.text;
     return rate(retry)>rate(raw)?retry:raw;
   }
   finally{await w.terminate()}
 }
 function field(parent,key,name,type,value,options){
   const label=document.createElement('label'),input=document.createElement(options?'select':'input');
   label.textContent=name;
   if(options){input.add(new Option('Check '+name.toLowerCase(),''));for(const [v,n] of options)input.add(new Option(n,v))}
   else {input.type=type;if(type==='number'){input.min=key==='qty'?1:0;input.step=key==='qty'?1:key==='unit'?0.0001:0.01}}
   input.required=true;input.name=key;input.value=value??'';label.append(input);parent.append(label);
 }
 function line(item={}){
   const row=document.createElement('article'),fields=document.createElement('div'),remove=document.createElement('button');
   row.textContent=item.label||'Additional item';fields.className='fields';
   field(fields,'id','Material','',item.id,products.map(p=>[p.id,[p.sku,p.nombre].filter(Boolean).join(' · ')]));
   field(fields,'qty','Quantity','number',item.qty);field(fields,'unit','Unit cost ($)','number',item.unit);
   remove.textContent='Remove';remove.onclick=()=>{row.remove();update()};fields.append(remove);row.append(fields);el('lines').append(row);
 }
 const usd=v=>(v/100).toFixed(2);
 function read(parent){return Object.fromEntries([...parent.querySelectorAll('[name]')].map(x=>[x.name,x.type==='number'?x.valueAsNumber:x.value.trim()]))}
 function update(){
   if(el('review').hidden)return;
   const doc=read(el('header'));doc.digest=digest;doc.items=[...el('lines').children].map(read);
   doc.tax=Math.round(doc.tax*100);doc.total=Math.round(doc.total*100);
   const sub=doc.items.reduce((s,x)=>s+Math.round(x.qty*Math.round(x.unit*10000)/100),0);
   const ok=doc.items.length>0 && doc.items.length<=200 && doc.total===doc.tax+sub && sub>0 &&
    [...el('review').querySelectorAll('input,select')].every(x=>x.checkValidity()&&x.value.trim());
   el('sum').textContent='Items: '+doc.items.length+' · Subtotal $'+(Number.isFinite(sub)?usd(sub):'—')+(ok?' · Total verified':' · Check missing fields, quantities, tax and total.');
   el('post').disabled=preview||inFlight||!ok||!invoiceDrive.connected()||!allowed();
   return ok?doc:null;
 }
 async function scan(file){
   if(!file||inFlight||!allowed())return;
   clear();const ticket=seq;
   if(!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)||file.size>20*1024*1024)return say('Choose a supported photo up to 20 MB.');
   photo=file;url=URL.createObjectURL(file);panel.querySelector('img').src=url;
   const mode=el('mode').value||'auto';
   say('Reading on this device. The first scan downloads the OCR model…');
   const readPhoto=async()=>{
     if(mode==='blue'||mode==='dark'){await panel.querySelector('img').decode();return ''}
     try{return await recognize(file,ticket)}
     catch(error){
       if(mode!=='auto'||ticket!==seq)throw error;
       await panel.querySelector('img').decode();
       return '';
     }
   };
   try{
     const [raw,stock,vendors,hash]=await Promise.all([readPhoto(),_supabase.from('productos').select('id,sku,nombre').order('nombre'),directoryOptions('proveedores'),file.arrayBuffer().then(b=>crypto.subtle.digest('SHA-256',b))]);
     if(ticket!==seq||!allowed())return;
     if(stock.error)throw stock.error;
     digest=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
     products=stock.data;suppliers=vendors;
     const basic=readPurchaseInvoice(raw,products,vendors);
     const table=window.readSupplierTable?.(raw,products,vendors);
     const x=table ? {...table,date:basic.date} : basic;
     panel.querySelector('pre').textContent=raw;
     const h=el('header');
     field(h,'vendor','Supplier','',x.vendor,vendors.map(v=>[v.nombre_empresa,v.nombre_empresa]));
     field(h,'number','Invoice #','text',x.number);field(h,'date','Date','date',x.date);
     field(h,'payment','Payment','',x.payment,[['Pagada','Paid'],['Pendiente','Pending'],['Crédito','Credit']]);
     for(const key of ['tax','total'])field(h,key,key==='tax'?'Tax ($)':'Invoice total ($)','number',x[key]==null?'':usd(x[key]));
     if(x.items.length>200)throw Error('Too many items. Use manual entry.');
     x.items.forEach(line);
     el('warning').textContent=x.warnings.join(' • ');el('review').hidden=false;
     say((preview||invoiceDrive.connected()?'':'Connect Drive to confirm. ')+(x.items.length?x.items.length+' item(s) found. '+(x.items.some(i=>!i.id)?'Match unlinked supplier items to the catalog below. ':'')+'Check each amount against the original.':'No complete lines found. For a handwritten slip, choose Handwritten receipt below the photo.'));
     update();
     if(mode==='blue'||mode==='dark'||(mode==='auto'&&!x.items.length&&!table)){
       resetPen?.start?.(mode);
       if(!el('pen').hidden)say('Handwriting review · compare the results with the original. Nothing has been saved.');
     }
   }catch(e){if(ticket===seq)say('Scan failed. Try a clearer JPG. '+e.message)}
 }
 el('connect').onclick=async()=>{try{await invoiceDrive.connect();el('connect').textContent='Drive connected';say('Purchase Invoices connected.')}catch(e){say(e.message)}update()};
 el('mode').onchange=()=>{
   if(photo&&!inFlight&&confirm('Rescan this photo? This will clear the current draft.'))scan(photo);
 };
 el('clear').onclick=clear;el('add').onclick=()=>{line();update()};
 el('photo').onclick=()=>el('camera').click();el('choose').onclick=()=>el('file').click();
 for(const k of ['camera','file'])el(k).onchange=e=>scan(e.target.files[0]);
 el('review').oninput=update;
 el('post').onclick=async()=>{
   if(preview)return;
   const doc=update();if(!doc||inFlight||!invoiceDrive.connected()||!allowed())return;
   const ticket=seq;inFlight=true;panel.inert=true;say('Checking invoice…');
   const post=async check=>{
     if(ticket!==seq||!allowed())throw Error('Access changed.');
     const r=await _supabase.rpc('inventory_invoice',{p_doc:doc,p_check:check});
     if(r.error)throw r.error;
     if(check?!r.data?.valid:r.data?.recorded!==doc.items.length)throw Error('Check purchase history before retrying.');
   };
   try{
     await post(true);if(ticket!==seq)return;
     say('Saving original in Drive…');doc.file=await invoiceDrive.save(photo,doc);
     await post(false);if(ticket!==seq)return;
     clear();say('Purchase recorded. Stock updated. Sales tax pending review.');cargarDatos();
   }catch(e){if(ticket===seq)say((doc.file?'Photo saved. Check purchase history before retrying. ':'')+e.message)}
   finally{inFlight=false;panel.inert=false;update()}
 };
 refresh();
})();

