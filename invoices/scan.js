(() => {
 const preview=!window.invoiceDriveConfig?.clientId || !window.invoiceDriveConfig?.pickerKey || !window.invoiceDriveConfig?.projectNumber;
 const form=document.getElementById('purchase-form'), panel=document.createElement('div');
 panel.className='form-card no-print'; panel.hidden=true;
 panel.innerHTML='<style>.form-card[hidden]{display:none!important}#invoice-tools{padding:16px;display:grid;gap:12px;color:var(--text-dark)}#invoice-tools button,#invoice-tools a{font:inherit;font-weight:600;border-radius:8px;padding:10px 14px;cursor:pointer;border:1px solid #c5d6ce;background:white;color:#155646}#invoice-tools button.primary{background:#145745;color:white}#invoice-tools button:disabled{opacity:.5;cursor:default}#invoice-tools .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}#invoice-tools label{display:grid;gap:4px;font-size:13px;font-weight:600;min-width:0}#invoice-tools :is(input,select){padding:10px;border:1px solid #becfc8;border-radius:6px;width:100%;min-width:0;background:white;color:#18342c;font-size:16px}#invoice-tools .fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,176px),1fr));gap:10px}#invoice-tools article{border-top:1px solid #dde6e0;padding:12px 0;overflow-wrap:anywhere}#invoice-tools img{width:100%;max-height:340px;object-fit:contain}#invoice-tools pre{white-space:pre-wrap;overflow-wrap:anywhere}#invoice-tools [role=status]{font-size:14px;color:#774306}</style>'+
 '<style>#invoice-tools [hidden]{display:none!important}#invoice-tools summary{cursor:pointer;color:#155646;font-weight:600}#iv-result{max-width:880px}#iv-result>div{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #dae5e5;padding:10px 0;overflow-wrap:anywhere}#iv-result span{flex:1}#iv-result b{text-align:right}#iv-result>div:last-child{font-size:18px;color:#155646}#iv-review details{margin-top:12px}#iv-review img{margin-top:10px}</style>'+
 '<section id="invoice-tools"><div class="bar"><strong>Invoice scanner</strong><button id="iv-photo" class="primary">Take Photo</button><button id="iv-choose">Choose Document</button><button id="iv-clear" hidden>Clear</button><button id="iv-connect" disabled>Connect Drive</button></div>'+
 '<input hidden type="file" accept="image/*" capture="environment" id="iv-camera"><input hidden type="file" accept="application/pdf,.pdf,image/*" id="iv-file">'+
 '<small>PDF or image · One invoice per file · Up to 20 MB. '+(preview?'Preview only. Files stay on this device. Stock stays unchanged.':'Review before confirming. The original goes to Google Drive.')+'</small><div id="iv-status" role="status"></div>'+
 '<div hidden id="iv-review"><div id="iv-result"></div><div id="iv-sum"></div><details id="iv-edit"><summary>Edit details</summary><div class="fields" id="iv-header"></div><div id="iv-lines"></div>'+
 '<button id="iv-add">+ Add missing item</button><div id="iv-warning"></div></details><details id="iv-original"><summary>View photo</summary><img alt="Invoice preview"></details><a hidden id="iv-pdf" target="_blank" rel="noopener noreferrer">View PDF ↗</a><button class="primary" id="iv-post" disabled>Confirm purchase & update stock</button></div></section>';
 form.parentElement.before(panel);
 const el=k=>panel.querySelector('#iv-'+k), say=s=>el('status').textContent=s;
 if(preview){
   el('connect').hidden=el('post').hidden=true;
 }
 let user,photo,url,digest,products=[],suppliers=[],seq=0,workerLib,inFlight=false;
 const allowed=()=>usuarioActual?.accounting && canAccess('compras');
 const interpret=text=>invoiceDraft.extract(text,products,suppliers);
 const resetPen=window.invoiceHandwriting?.(panel.querySelector('img'),interpret,say);
 let stopPDF;
 let store='',expectedSubtotal,uncertain=false;
 function clear(){
   stopPDF?.();stopPDF=null;
   el('pdf').removeAttribute('href');el('pdf').hidden=true;el('original').hidden=false;
   resetPen?.();
   seq++;photo=null;digest=null;products=[];suppliers=[];URL.revokeObjectURL(url);url=null;
   panel.querySelector('img').removeAttribute('src');store='';expectedSubtotal=undefined;uncertain=false;el('clear').hidden=true;el('edit').open=el('original').open=false;el('result').replaceChildren();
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
 async function recognize(file,ticket,page){
   await ocrLib();
   if(ticket!==seq)return '';
   const image=page||panel.querySelector('img');if(!page)await image.decode();
   if(ticket!==seq)return '';
   const width=page?image.width:image.naturalWidth,height=page?image.height:image.naturalHeight;
   const scale=Math.min(1,2600/Math.max(width,height));
   const canvas=document.createElement('canvas');canvas.width=width*scale;canvas.height=height*scale;
   const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(image,0,0,canvas.width,canvas.height);
   let hasGrid=false,bands=[];
   if(window.prepareInvoice){
     const d=ctx.getImageData(0,0,canvas.width,canvas.height).data;
     const gray=new Uint8Array(d.length/4);
     for(let i=0;i<gray.length;i++)gray[i]=Math.round(.2126*d[i*4]+.7152*d[i*4+1]+.0722*d[i*4+2]);
     const {out,W,H,grid}=prepareInvoice(gray,canvas.width,canvas.height);
     hasGrid=grid;
     if(grid){
       const rules=[];
       for(let y=0;y<canvas.height;y++){
         let n=0;
         for(let x=0;x<canvas.width;x++)if(gray[y*canvas.width+x]<231)n++;
         if(n>canvas.width*.66)rules.push(Math.round(y*H/canvas.height));
       }
       const top=rules.find(y=>y>H*.08&&y<H*.65),bottom=rules.filter(y=>y>H*.55).at(-1);
       if(top&&bottom&&bottom>top+H*.16)bands=[[0,top],[top,bottom],[bottom,H]];
     }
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
       const r=window.readSupplierTable?.(text,[],[])||readPurchaseInvoice(text,[],[]);
       return r?(r.total&&r.items.length&&r.tax!=null&&r.items.reduce((v,x)=>v+Math.round(x.qty*x.unit*100),0)+r.tax===r.total?1000:0)+r.items.length*10+Number(!!r.number):0;
     };
     if(ticket!==seq||rate(raw)>=1000||(!hasGrid&&!/SHIPPED|UNIT PRICE|EXTENDED/i.test(raw)))return raw;
     say('Checking the invoice table with a second contrast setting…');
     const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
     for(let i=0;i<pixels.data.length;i+=4){
       const v=255-(255-pixels.data[i])*1.55;
       pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v;
     }
     ctx.putImageData(pixels,0,0);
     const retry=(await w.recognize(canvas)).data.text;
     let best=rate(retry)>rate(raw)?retry:raw;
     if(ticket===seq&&rate(best)<1000&&bands.length){
       const pieces=[];
       for(const [y,end] of bands){
         if(ticket!==seq)return '';
         if(end-y<10)continue;
         pieces.push((await w.recognize(canvas,{rectangle:{left:0,top:y,width:canvas.width,height:end-y}})).data.text);
       }
       const split=pieces.join('\n');
       if(rate(split)>rate(best))best=split;
     }
     if(ticket===seq&&rate(best)<1000){
       await w.setParameters({tessedit_pageseg_mode:'4',preserve_interword_spaces:'1'});
       const columns=(await w.recognize(canvas)).data.text;
       if(rate(columns)>rate(best))best=columns;
     }
     return best;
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
   row.invoiceName=item.description||item.label;row.textContent=item.label||'Additional item';fields.className='fields';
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
   const balanced=doc.items.length>0&&doc.items.length<=200&&doc.total===doc.tax+sub&&sub>0&&
     (expectedSubtotal==null||expectedSubtotal===sub)&&doc.items.every(i=>i.qty>0&&i.unit>=0);
   const ok=balanced&&[...el('review').querySelectorAll('input,select')].every(x=>x.checkValidity()&&x.value.trim());
   const result=el('result');result.replaceChildren();
   const money=n=>Number.isFinite(n)?'$'+usd(n):'—';
   function pair(name,value){
     const row=document.createElement('div'),a=document.createElement('span'),b=document.createElement('b');
     a.textContent=name;b.textContent=value||'—';row.append(a,b);result.append(row);
   }
   pair('Store',doc.vendor||store);pair('Invoice #',doc.number);
   if(!doc.items.length)pair('Materials','—');
   doc.items.forEach((item,i)=>{
     const name=products.find(p=>String(p.id)===item.id)?.nombre||el('lines').children[i].invoiceName||'Material';
     pair(name,(item.qty||'—')+' × '+money(item.unit*100)+' = '+money(Math.round(item.qty*Math.round(item.unit*10000)/100)));
   });
   pair('Subtotal',money(doc.items.length?sub:NaN));pair('Sales tax',money(doc.tax));pair('Total',money(doc.total));
   const missing=[!doc.vendor&&!store&&'store',!doc.number&&'invoice number',(!doc.items.length||doc.items.some(i=>!(i.qty>0&&i.unit>=0)))&&'materials and prices',!Number.isFinite(doc.tax)&&'tax',!Number.isFinite(doc.total)&&'total'].filter(Boolean);
   el('sum').textContent=missing.length?'Check '+missing.join(', ')+'.':!balanced?'Amounts do not match. Check the invoice.':uncertain?'Totals match. Check the suggested values.':'Subtotal + tax matches the total.';
   if(!preview&&!ok)el('edit').open=true;
   el('post').disabled=preview||inFlight||!ok||!invoiceDrive.connected()||!allowed();
   return ok?doc:null;
 }
 async function scan(file){
   if(!file||inFlight||!allowed())return;
   clear();const ticket=seq;
   const pdf=file.type==='application/pdf'||/\.pdf$/i.test(file.name||'');
   if((!pdf&&!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type))||!file.size||file.size>20*1024*1024)return say('Choose a PDF or image up to 20 MB.');
   if(pdf&&file.type!=='application/pdf')file=file.slice(0,file.size,'application/pdf');
   photo=file;url=URL.createObjectURL(file);
   el('original').hidden=pdf;
   if(!pdf)panel.querySelector('img').src=url;
   let penImage=!pdf;
   const active=()=>ticket===seq&&allowed();
   function score(text){
     const x=window.readSupplierTable?.(text,[],[])||readPurchaseInvoice(text,[],[]);
     return x.items.length*8+Number(!!x.number)+Number(x.tax!=null)+Number(x.total!=null);
   }
   const readPDF=()=>readInvoicePDF(file,{active,progress:say,register:fn=>stopPDF=fn,
     choose:(text,scan)=>scan===undefined?score(text)>=8:score(scan)>score(text)||!text.trim()?scan:text,
     ocr:async(canvas,single)=>{
       const text=await recognize(file,ticket,canvas);
       if(active()&&single&&score(text)<8){
         const img=panel.querySelector('img');img.src=canvas.toDataURL('image/png');await img.decode();penImage=true;
       }
       return text;
     }
   });
   el('clear').hidden=false;say('Reading invoice…');
   const readPhoto=async()=>{
     try{return await recognize(file,ticket)}
     catch(error){
       if(ticket!==seq)throw error;
       await panel.querySelector('img').decode();
       return '';
     }
   };
   try{
     const [raw,stock,vendors,hash]=await Promise.all([pdf?readPDF():readPhoto(),_supabase.from('productos').select('id,sku,nombre').order('nombre'),directoryOptions('proveedores'),file.arrayBuffer().then(b=>crypto.subtle.digest('SHA-256',b))]);
     if(ticket!==seq||!allowed())return;
     if(stock.error)throw stock.error;
     digest=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
     products=stock.data;suppliers=vendors;
     const basic=readPurchaseInvoice(raw,products,vendors);
     const table=window.readSupplierTable?.(raw,products,vendors);
     const x=table ? {...table,date:basic.date,number:table.number||basic.number,vendor:table.vendor||basic.vendor} : basic;
     const printed=/SHIPPED|UNIT PRICE|EXTENDED|INVOICE[- ]CHARGE/i.test(raw);
     if(penImage&&!x.items.length&&resetPen&&!printed){
       const suggestions=await resetPen.start();
       if(ticket!==seq||!allowed())return;
       uncertain=true;
       const conflict=new Set();
       for(const {key,value,item} of suggestions){
         if(key==='line'){x.items.push(item);continue}
         const v=['tax','total'].includes(key)?Math.round(Number(value)*100):value;
         if(x[key]!=null&&x[key]!==v)conflict.add(key);
         else x[key]=v;
       }
       for(const k of conflict)delete x[k];
     }
     store=x.store||(/\bM[C0O]COY['’‘. ]*S\b/i.test(raw)?"McCoy's":'');
     if(!store&&!x.vendor){
       const name=raw.split(/\r?\n/).slice(0,5).map(s=>s.trim()).find(s=>/^[a-z][a-z &.'’-]{3,48}$/i.test(s)&&/\b(?:hardware|supply|lumber|depot|tools|materials|market|store|inc|llc)\b/i.test(s));
       if(name){store=name;uncertain=true}
     }
     expectedSubtotal=x.subtotal;
     uncertain ||= x.warnings.some(w=>!w.startsWith('Choose a catalog'));
     const h=el('header');
     field(h,'vendor','Supplier','',x.vendor,vendors.map(v=>[v.nombre_empresa,v.nombre_empresa]));
     field(h,'number','Invoice #','text',x.number);field(h,'date','Date','date',x.date);
     field(h,'payment','Payment','',x.payment,[['Pagada','Paid'],['Pendiente','Pending'],['Crédito','Credit']]);
     for(const key of ['tax','total'])field(h,key,key==='tax'?'Tax ($)':'Invoice total ($)','number',x[key]==null?'':usd(x[key]));
     if(x.items.length>200)throw Error('Too many items. Use manual entry.');
     x.items.forEach(line);
     if(pdf){el('pdf').href=url;el('pdf').hidden=false}
     el('warning').textContent=x.warnings.join(' • ');el('review').hidden=false;
     say(x.items.length?'':'Could not read the materials. Try a clearer file or edit details.');
     update();
   }catch(e){if(ticket===seq)say('Scan failed. '+e.message)}
 }
 el('connect').onclick=async()=>{try{await invoiceDrive.connect();el('connect').textContent='Drive connected';say('Purchase Invoices connected.')}catch(e){say(e.message)}update()};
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
   }catch(e){if(ticket===seq)say((doc.file?'File saved. Check purchase history before retrying. ':'')+e.message)}
   finally{inFlight=false;panel.inert=false;update()}
 };
 refresh();
})();

