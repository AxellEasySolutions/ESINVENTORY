(() => {
 const preview=!window.invoiceDriveConfig?.clientId || !window.invoiceDriveConfig?.pickerKey || !window.invoiceDriveConfig?.projectNumber;
 const form=document.getElementById('purchase-form'), panel=document.createElement('div');
 panel.className='form-card no-print'; panel.hidden=true;
 panel.innerHTML='<style>.form-card[hidden]{display:none!important}#invoice-tools{padding:16px;display:grid;gap:12px;color:var(--text-dark)}#invoice-tools button,#invoice-tools a{font:inherit;font-weight:600;border-radius:8px;padding:10px 14px;cursor:pointer;border:1px solid #c5d6ce;background:white;color:#155646}#invoice-tools button.primary{background:#145745;color:white}#invoice-tools button:disabled{opacity:.5;cursor:default}#invoice-tools .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}#invoice-tools label{display:grid;gap:4px;font-size:13px;font-weight:600;min-width:0}#invoice-tools :is(input,select){padding:10px;border:1px solid #becfc8;border-radius:6px;width:100%;min-width:0;background:white;color:#18342c;font-size:16px}#invoice-tools .fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,176px),1fr));gap:10px}#invoice-tools article{border-top:1px solid #dde6e0;padding:12px 0;overflow-wrap:anywhere}#invoice-tools img{width:100%;max-height:340px;object-fit:contain}#invoice-tools pre{white-space:pre-wrap;overflow-wrap:anywhere}#invoice-tools [role=status]{font-size:14px;color:#774306}</style>'+
 '<style>#invoice-tools [hidden]{display:none!important}#invoice-tools summary{cursor:pointer;color:#155646;font-weight:600}#iv-result{max-width:880px}#iv-result>div{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #dae5e5;padding:10px 0;overflow-wrap:anywhere}#iv-result span{flex:1}#iv-result b{text-align:right}#iv-result>div:last-child{font-size:18px;color:#155646}#iv-review details{margin-top:12px}#iv-review img{margin-top:10px}</style>'+
 '<section id="invoice-tools"><div class="bar"><strong>Invoice scanner</strong><button id="iv-photo" class="primary">Take Photo</button><button id="iv-choose">Choose Document</button><button id="iv-clear" hidden>Clear</button><button id="iv-connect" disabled>Connect Drive</button></div>'+
 '<input hidden type="file" accept="image/*" capture="environment" id="iv-camera"><input hidden type="file" accept="application/pdf,.pdf,image/*" id="iv-file">'+
 '<small>Local review · PDF or image · One invoice per file · Up to 20 MB. '+(preview?'Preview only. Drive setup pending. You can save confirmed matches without changing stock.':'Review before confirming. The original goes to Google Drive.')+'</small><div id="iv-status" role="status"></div>'+
 '<div hidden id="iv-review"><div id="iv-result"></div><div id="iv-sum"></div><div id="iv-notice" role="status"></div><div class="bar" style="margin:14px 0"><button class="primary" type="button" id="iv-post" disabled aria-describedby="iv-reason">Save Purchase</button><small id="iv-reason" role="status"></small></div><div class="bar"><button hidden id="iv-learn">Save confirmed matches</button><button hidden id="iv-enhance">Improve suggestions · 118 MB once</button><small id="iv-progress"></small></div><details id="iv-edit"><summary>Edit details</summary><div class="fields" id="iv-header"></div><div id="iv-lines"></div>'+
 '<button type="button" hidden id="iv-retry">Try handwriting recognition (slower)</button><button id="iv-add">+ Add missing item</button><div id="iv-warning"></div></details><details id="iv-original"><summary>View photo</summary><img alt="Invoice preview"></details><a hidden id="iv-pdf" target="_blank" rel="noopener noreferrer">View PDF ↗</a></div></section>';
 form.parentElement.before(panel);
 const el=k=>panel.querySelector('#iv-'+k), say=s=>el('status').textContent=s;
 if(preview){
   el('connect').hidden=true;
 }
 let user,photo,url,digest,products=[],suppliers=[],seq=0,workerLib,inFlight=false;
 const allowed=()=>usuarioActual?.accounting && canAccess('compras');
 const interpret=text=>invoiceDraft.extract(text,products,suppliers);
 const resetPen=window.invoiceHandwriting?.(panel.querySelector('img'),interpret,say);
 let stopPDF,reader,busyReader=false,idle,semantic,context={},source={},pending=false,revision=0;
 const matcher=window.invoiceMatch,preference='es.materialSearch.multilingual-e5-small.q8';
 function release(){clearTimeout(idle);reader?.terminate();reader=null}
 function stopSuggestions(){semantic?.terminate();semantic=null;el('progress').textContent='';el('enhance').hidden=true}
 
 let store='',expectedSubtotal,uncertain=false;
 function clear(){
   stopSuggestions();context={};source={};pending=false;revision++;el('learn').hidden=true;el('notice').textContent='';
   stopPDF?.();stopPDF=null;
   el('pdf').removeAttribute('href');el('pdf').hidden=true;el('original').hidden=false;
   resetPen?.();el('retry').hidden=true;el('retry').onclick=null;
   seq++;photo=null;digest=null;products=[];suppliers=[];URL.revokeObjectURL(url);url=null;
   panel.querySelector('img').removeAttribute('src');store='';expectedSubtotal=undefined;uncertain=false;el('clear').hidden=true;el('edit').open=el('original').open=false;el('result').replaceChildren();
   for(const id of ['lines','header','warning','sum'])el(id).replaceChildren();
   el('review').hidden=true;el('file').value=el('camera').value='';say('');
 }
 function refresh(){
   if(!allowed()||user!==usuarioActual){clear();release();invoiceDrive.clear();user=usuarioActual;if(!preview)el('connect').textContent='Connect Drive'}
   panel.hidden=!allowed();
   if(!panel.hidden&&!preview)invoiceDrive.init().then(()=>el('connect').disabled=false).catch(e=>say(e.message));
 }
 window.purchaseScan={refresh,reset(){clear();release();user=null;invoiceDrive.clear();panel.hidden=true}};
 function ocrLib(){
   if(!workerLib)workerLib=new Promise((ok,fail)=>{
     const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';
     script.onload=ok;script.onerror=()=>{workerLib=null;fail(Error('Could not download the OCR reader.'))};document.head.append(script);
   });
   return workerLib;
 }
 // Compare independent local reads. A longer list alone cannot outrank reconciled totals.
 function inspect(text){
   const basic=readPurchaseInvoice(text,[],[]);
   const r=window.readRhcInvoice?.(text)||window.readSupplierTable?.(text,[],[])||basic;
   const number=r.number||basic.number,date=r.date||basic.date;
   const sum=r.items.reduce((s,i)=>s+Math.round(i.qty*Math.round(i.unit*10000)/100),0);
   const balanced=!!r.items.length&&sum>0&&r.items.every(i=>Number.isSafeInteger(i.qty)&&i.qty>0&&i.unit>=0)
     &&Number.isSafeInteger(r.tax)&&r.tax>=0&&r.total===sum+r.tax&&(r.subtotal==null||r.subtotal===sum)
     &&!r.warnings.some(w=>!w.startsWith('Choose a catalog'));
   const complete=balanced&&!!number&&!!date;
   const rank=(complete?4000:balanced?2000:0)+Math.min(200,r.items.length)*5+
     Number(!!number)+Number(!!date)+Number(r.tax!=null)+Number(r.total!=null);
   return {r,number,date,complete,balanced,rank,text};
 }
 function better(first,next){
   if(first.r.blocked)return first;
   if(next.r.blocked)return next;
   if(first.number&&next.number&&first.number!==next.number)return first;
   if(first.r.total!=null&&next.r.total!==first.r.total)return first;
   if(first.r.subtotal!=null&&next.balanced&&first.r.subtotal!==next.r.total-next.r.tax)return first;
   if(first.r.items.length&&next.r.items.length<first.r.items.length)return first;
   return next.rank>first.rank?next:first;
 }
 function localRead(text){
   const first=inspect(text);
   if(first.complete||first.r.blocked)return first;
   // Correct OCR lookalikes only in decimal tokens, never in descriptions or identifiers.
   const fixed=text.replace(/(^|[\s|$])([0-9OIl]{1,8}\.[0-9OIl]{2,4})(?=[\s|]|$)/gm,
     (all,p,n)=>/\d/.test(n)?p+n.replace(/O/g,'0').replace(/[Il]/g,'1'):all);
   if(fixed===text)return first;
   const candidate=inspect(fixed);
   return candidate.balanced?better(first,candidate):first;
 }
 async function recognize(file,ticket,page,onChange){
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
   clearTimeout(idle);
   const w=(!busyReader&&reader)||await Tesseract.createWorker('eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',
     corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',langPath:'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int'});
   if(ticket!==seq){w.terminate();return ''}
   reader=w;busyReader=true;
   let best;
   try{
     await w.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'0'});
     const raw=(await w.recognize(canvas)).data.text;
     best=localRead(raw);
     if(best.text!==raw)onChange();
     if(ticket!==seq||best.complete||best.r.blocked)return best.text;
     say('Checking quantities and totals locally with a second reading…');
     const grid=hasGrid||/SHIPPED|UNIT PRICE|EXTENDED/i.test(raw);
     if(!grid)await w.setParameters({tessedit_pageseg_mode:'4',preserve_interword_spaces:'1'});
     const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
     for(let i=0;i<pixels.data.length;i+=4){
       const v=255-(255-pixels.data[i])*1.55;
       pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v;
     }
     ctx.putImageData(pixels,0,0);
     const retry=(await w.recognize(canvas)).data.text;
     best=better(best,localRead(retry));
     if(ticket===seq&&grid&&!best.complete&&!best.r.blocked&&bands.length){
       const pieces=[];
       for(const [y,end] of bands){
         if(ticket!==seq)return '';
         if(end-y<10)continue;
         pieces.push((await w.recognize(canvas,{rectangle:{left:0,top:y,width:canvas.width,height:end-y}})).data.text);
       }
       const split=pieces.join('\n');
       best=better(best,localRead(split));
     }
     if(ticket===seq&&grid&&!best.complete&&!best.r.blocked){
       await w.setParameters({tessedit_pageseg_mode:'4',preserve_interword_spaces:'1'});
       const columns=(await w.recognize(canvas)).data.text;
       best=better(best,localRead(columns));
     }
     if(best.text!==raw)onChange();
     return best.text;
   }
   catch(e){
     if(reader===w)release();
     if(best&&!/Different invoice numbers/.test(e.message))return best.text;
     throw e;
   }
   finally{
     if(reader===w){busyReader=false;idle=setTimeout(release,90000)}
     else w.terminate();
   }
 }
 function field(parent,key,name,type,value,options){
   const label=document.createElement('label'),input=document.createElement(options?'select':'input');
   label.textContent=name;
   if(options){input.add(new Option('Check '+name.toLowerCase(),''));for(const [v,n] of options)input.add(new Option(n,v))}
   else {input.type=type;if(type==='number'){input.min=key==='qty'?1:0;input.step=key==='qty'?1:key==='unit'?0.0001:0.01}}
   input.required=true;input.name=key;input.value=value??'';label.append(input);parent.append(label);
 }
 function suggestions(row,scores){
   const item=row.original,select=row.querySelector('select'),box=row.box;
   box.replaceChildren();
   if(!matcher||!item.description||row.manual||source.blocked&&!source.fees)return;
   const result=matcher.rank(item,products,context.matches,scores);
   if(!scores){
     select.value=result.auto||'';
     row.reason=result.auto?result.reason:'';
   }
   if(select.value){box.textContent=row.reason;return}
   box.append(result.choices.length?'Review size, color and unit':'No close match · Select a material');
   for(const {p,safe} of result.choices){
     const btn=document.createElement('button');btn.type='button';
     btn.textContent=(safe?'':'Check specs · ')+p.sku+' · '+p.nombre;
     btn.onclick=()=>{select.value=p.id;select.dispatchEvent(new Event('input',{bubbles:true}))};
     box.append(btn);
   }
 }
 function rows(){return [...el('lines').children]}
 function mappings(){
   return rows().filter(r=>r.manual&&r.original.description&&r.querySelector('select').value).map(r=>({
     product:r.querySelector('select').value,title:r.original.description,sku:r.original.supplierSku||''
   }));
 }
 async function recall(save=false){
   const {vendor,number}=read(el('header')),version=++revision;
   stopSuggestions();context={};pending=!!vendor;
   if(save){panel.inert=true;say('Saving confirmed matches…')}
   try{
     if(vendor){
       const session=await inventorySession();
       if(version!==revision||!allowed())return;
       const {error,data}=await _supabase.rpc('inventory_invoice_memory',{p_vendor:vendor,p_rows:save?mappings():[],
         p_number:number,p_order:source.order||''}).setHeader('x-inventory-session',session);
       if(version!==revision||!allowed())return;
       if(error||!data?.matches)throw Error('Memory unavailable');
       context=data;context.number=number;
       if(save){
         rows().forEach(r=>{if(r.manual&&r.original.description&&r.querySelector('select').value){r.reason='Confirmed match';r.manual=false}});
         say('Matches saved for this supplier. Stock unchanged.');
       }
     }
   }catch{
     if(version===revision)say(save?'Could not save matches. Please retry.':'Using catalog only. Shared matches unavailable.');
   }finally{
     if(save)panel.inert=false;
     if(version===revision){
       pending=false;rows().forEach(r=>suggestions(r));update();offerModel();
     }
   }
 }
 function offerModel(){
   const queue=rows().filter(r=>r.original.description&&!r.manual&&!r.querySelector('select').value);
   if(!queue.length||!products.length||!window.Worker)return;
   const start=()=>{
     el('enhance').hidden=true;
     let i=0;
     const fail=()=>{stopSuggestions();el('progress').textContent='Local model unavailable. Catalog search is still active.'};
     try{
       const w=semantic=new Worker('material-worker.js?v=1',{type:'module'});
       const names=products.map(p=>p.nombre);
       function next(){
         while(i<queue.length&&(queue[i].manual||!queue[i].isConnected))i++;
         if(i===queue.length){stopSuggestions();el('progress').textContent='Local suggestions ready';return}
         el('progress').textContent='Comparing materials locally · '+(i+1)+' / '+queue.length;
         w.postMessage({id:i,names,query:matcher.norm(queue[i].original.description)});
       }
       w.onerror=()=>{if(w===semantic)fail()};
       w.onmessage=({data})=>{
         if(w!==semantic||data.id!==i)return;
         if(data.error)return fail();
         suggestions(queue[i++],data.scores);next();
       };
       next();
     }catch{fail()}
   };
   try{if(localStorage.getItem(preference)==='on')return start()}catch{}
   el('enhance').hidden=false;
   el('enhance').onclick=()=>{try{localStorage.setItem(preference,'on')}catch{}start()};
 }
 el('learn').onclick=()=>{if(!pending&&allowed()&&mappings().length&&read(el('header')).vendor)recall(true)};
 function line(item={}){
   const row=document.createElement('article'),fields=document.createElement('div'),remove=document.createElement('button');
   row.invoiceName=item.description||item.label;row.textContent=item.label||'Additional item';fields.className='fields';
   field(fields,'id','Material','',item.id,products.map(p=>[p.id,[p.sku,p.nombre].filter(Boolean).join(' · ')]));
   row.original=item;row.box=document.createElement('div');row.box.className='bar';row.append(row.box);
   const select=fields.querySelector('select');
   select.oninput=()=>{row.manual=true;row.reason=select.value?'Selected by you':'';row.box.textContent=row.reason};

   field(fields,'qty','Quantity','number',item.qty);field(fields,'unit','Unit cost ($)','number',item.unit);
   remove.textContent='Remove';remove.onclick=()=>{row.remove();update()};fields.append(remove);row.append(fields);el('lines').append(row);
   if(matcher&&item.description)suggestions(row);
 }
 const usd=v=>(v/100).toFixed(2);
 function read(parent){return Object.fromEntries([...parent.querySelectorAll('[name]')].map(x=>[x.name,x.type==='number'?x.valueAsNumber:x.value.trim()]))}
 function update(){
   if(el('review').hidden)return;
   const doc=read(el('header'));doc.digest=digest;doc.items=[...el('lines').children].map(read);
   doc.order=source.order;doc.matches=mappings();
   const duplicate=context.duplicate&&context.number===doc.number;
   el('learn').hidden=!matcher||!doc.vendor||!doc.matches.length||pending;
   doc.tax=Math.round(doc.tax*100);doc.total=Math.round(doc.total*100);
   const sub=doc.items.reduce((s,x)=>s+Math.round(x.qty*Math.round(x.unit*10000)/100),0);
   const balanced=doc.items.length>0&&doc.items.length<=200&&doc.total===doc.tax+sub&&sub>0&&
     (expectedSubtotal==null||expectedSubtotal===sub)&&doc.items.every(i=>i.qty>0&&i.unit>=0);
   const ok=!pending&&!duplicate&&!source.blocked&&balanced&&[...el('review').querySelectorAll('input,select')].every(x=>x.checkValidity()&&x.value.trim());
   const result=el('result');result.replaceChildren();
   const money=n=>Number.isFinite(n)?'$'+usd(n):'—';
   function pair(name,value){
     const row=document.createElement('div'),a=document.createElement('span'),b=document.createElement('b');
     a.textContent=name;b.textContent=value||'—';row.append(a,b);result.append(row);
   }
   pair('Store',doc.vendor||store);pair('Invoice #',doc.number);
   if(!doc.items.length)pair('Materials','—');
   const notices=[];
   if(source.blocked)notices.push(source.blocked);
   if(duplicate)notices.push('Already recorded under this invoice or order number. Check purchase history.');
   doc.items.forEach((item,i)=>{
     const name=products.find(p=>String(p.id)===item.id)?.nombre||el('lines').children[i].invoiceName||'Material';
     const row=el('lines').children[i],last=Number(context.prices?.[item.id]);
     if(last>0&&Math.abs(item.unit/last-1)>.2)notices.push(name+' · Check price. Last purchase $'+last.toFixed(4));
     pair(name+(item.id?(row.reason?' · '+row.reason:''):' · Choose material'),(item.qty||'—')+' × '+(Number.isFinite(item.unit)?'$'+item.unit.toFixed(4).replace(/(\.\d\d\d?)0$/,'$1').replace(/(\.\d\d)0$/,'$1'):'—')+' = '+money(Math.round(item.qty*Math.round(item.unit*10000)/100)));
   });
   if(source.fees)pair(source.feeLabel||'Fuel surcharge · no stock',money(source.fees));
   el('notice').textContent=notices.join(' • ');
   pair('Subtotal',money(doc.items.length?sub+(source.fees||0):NaN));pair('Sales tax',money(doc.tax));pair('Total',money(doc.total));
   const missing=[!doc.vendor&&!store&&'store',!doc.number&&'invoice number',(!doc.items.length||doc.items.some(i=>!(i.qty>0&&i.unit>=0)))&&'materials and prices',!Number.isFinite(doc.tax)&&'tax',!Number.isFinite(doc.total)&&'total'].filter(Boolean);
   el('sum').textContent=missing.length?'Check '+missing.join(', ')+'.':!balanced?'Amounts do not match. Check the invoice.':uncertain?'Totals match. Check the suggested values.':'Subtotal + tax matches the total.';
   if(source.blocked)el('sum').textContent='Review only';
   if((!preview&&!ok)||!balanced||doc.items.some(i=>!i.id))el('edit').open=true;
   const connected=!preview&&invoiceDrive.connected();
   el('post').disabled=inFlight||!ok||!connected||!allowed();
   el('reason').textContent=inFlight?'Saving purchase…':
     duplicate?'Already recorded. No stock will be added.':
     source.blocked?'Review only. This document cannot add stock.':
     preview?'Google Drive setup pending. The original must be archived before stock can be updated.':
     !connected?'Select Connect Drive to enable automatic archiving.':
     pending?'Checking purchase history…':
     !ok?'Review the required fields, materials and totals before saving.':
     'This will archive the original in Drive, record the purchase and update stock.';
   return ok?doc:null;
 }
 async function scan(file,handwriting=false){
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
   let reviewed=false;
   const readPDF=()=>readInvoicePDF(file,{active,progress:say,register:fn=>stopPDF=fn,
     choose:(text,scan,multi)=>{
       const first=localRead(text);
       if(scan===undefined)return first.complete||!!first.r.blocked||(multi&&first.r.items.length>0);
       const selected=better(first,localRead(scan));
       reviewed ||= selected.text!==text&&!!text.trim();
       return selected.text;
     },
     ocr:async(canvas,single)=>{
       const text=await recognize(file,ticket,canvas,()=>reviewed=true);
       if(handwriting&&active()&&single&&!inspect(text).r.items.length){
         const img=panel.querySelector('img');img.src=canvas.toDataURL('image/png');await img.decode();penImage=true;
       }
       return text;
     }
   });
   el('clear').hidden=false;say('Reading invoice…');
   const readPhoto=async()=>{
     try{return await recognize(file,ticket,null,()=>reviewed=true)}
     catch(error){
       if(ticket!==seq||/Different invoice numbers/.test(error.message))throw error;
       await panel.querySelector('img').decode();
       return '';
     }
   };
   try{
     const [initial,stock,vendors,hash]=await Promise.all([pdf?readPDF():readPhoto(),_supabase.from('productos').select('id,sku,nombre').order('nombre'),directoryOptions('proveedores'),file.arrayBuffer().then(b=>crypto.subtle.digest('SHA-256',b))]);
     if(ticket!==seq||!allowed())return;
     if(stock.error)throw stock.error;
     digest=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
     const raw=localRead(initial).text;
     reviewed ||= raw!==initial;
     products=stock.data;suppliers=vendors;
     const rhc=window.readRhcInvoice?.(raw,vendors);
     const basic=rhc||readPurchaseInvoice(raw,products,vendors);
     const table=rhc||window.readSupplierTable?.(raw,products,vendors);
     const x=table ? {...table,date:basic.date,number:table.number||basic.number,vendor:table.vendor||basic.vendor} : basic;
     if(reviewed&&!x.blocked)x.warnings.push('Local review revised the reading. Verify the original before saving.');
     const printed=/SHIPPED|UNIT PRICE|EXTENDED|INVOICE[- ]CHARGE/i.test(raw);
     if(!handwriting&&!x.items.length&&resetPen&&!printed&&!rhc&&!x.blocked){
       el('retry').hidden=false;el('edit').open=true;
       el('retry').onclick=()=>{if(active()&&confirm('Run the slower handwriting reader? This replaces any manual edits.'))scan(file,true)};
     }
     if(handwriting&&penImage&&!x.items.length&&resetPen&&!printed&&!rhc&&!x.blocked){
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
     source=x;
     if(matcher&&!table&&!uncertain){
       for(const item of x.items)if(!item.id&&item.label)item.description=item.label;
     }
     x.items.forEach(line);
     if(matcher){
       h.querySelector('[name=vendor]').onchange=()=>{
         rows().forEach(r=>{if(r.original.description){r.manual=false;r.querySelector('select').value='';r.box.replaceChildren()}});
         recall();update();
       };
     }
     if(pdf){el('pdf').href=url;el('pdf').hidden=false}
     el('warning').textContent=x.warnings.filter(w=>!matcher||!w.startsWith('Choose a catalog')).join(' • ');el('review').hidden=false;
     say(x.items.length||x.blocked?'':'Could not read the materials. Try a clearer file or edit details.');
     if(matcher&&x.items.length)recall();
     update();
   }catch(e){if(ticket===seq)say('Scan failed. '+e.message)}
 }
 el('connect').onclick=async()=>{try{await invoiceDrive.connect();el('connect').textContent='Drive connected';say('Purchase Invoices connected.')}catch(e){say(e.message)}update()};
 el('clear').onclick=clear;el('add').onclick=()=>{line();update()};
 el('photo').onclick=()=>el('camera').click();el('choose').onclick=()=>{el('file').click();window.readInvoicePDF?.warm?.()};
 for(const k of ['camera','file'])el(k).onchange=e=>scan(e.target.files[0]);
 el('review').oninput=update;
 el('post').onclick=async()=>{
   if(preview)return;
   const doc=update();if(!doc||inFlight||!invoiceDrive.connected()||!allowed())return;
   const ticket=seq;inFlight=true;panel.inert=true;update();say('Checking invoice…');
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

