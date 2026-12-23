(() => {
 const body=document.getElementById('purchases-table-body');
 const allowed=()=>['ADMIN','SUPERADMIN'].includes(usuarioActual?.rol)&&usuarioActual.accounting===true&&canAccess('compras');
 const heading=document.createElement('th');
 heading.textContent='Edit';heading.className='purchase-action no-print';heading.hidden=true;
 body.closest('table').tHead.rows[0].append(heading);
 const dialog=document.createElement('dialog');
 dialog.id='purchase-correction';
 dialog.setAttribute('aria-labelledby','pc-title');
 dialog.innerHTML=`
 <style>
 .tax-history-section .custom-table .purchase-action{position:sticky;right:0;z-index:1;background:white;box-shadow:-3px 0 6px #17364b12;text-align:center;width:66px;padding:7px}
 .tax-history-section .custom-table th.purchase-action{background:#eaf1f4}
 .purchase-action[hidden]{display:none!important}
 #purchase-correction{margin:auto;padding:0;border:none;border-radius:14px;width:min(720px,95vw);max-height:92dvh;overflow:auto;color:#17354a;background:white}
 #purchase-correction::backdrop{background:#09263888}
 #purchase-correction form{padding:20px;display:grid;gap:15px}
 #purchase-correction h2{font-size:20px;margin:0}
 #purchase-correction .pc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
 #purchase-correction label{display:grid;gap:5px;font-size:13px;font-weight:600;min-width:0}
 #purchase-correction :is(input,select,textarea){border:1px solid #c5d5df;border-radius:6px;background:white;color:inherit;min-width:0;width:100%;box-sizing:border-box;font:400 15px system-ui;padding:9px}
 #purchase-correction .pc-wide{grid-column:1/-1}
 #purchase-correction .pc-info{background:#eaf5f2;padding:12px;border-radius:8px;font-size:14px;line-height:1.6;white-space:pre-line}
 #purchase-correction footer{display:flex;justify-content:flex-end;gap:10px}
 #purchase-correction button{font:600 14px system-ui;padding:10px 16px;border-radius:7px;border:1px solid #b7cbd6;cursor:pointer;background:white;color:#174464}
 #purchase-correction button[type=submit]{background:#135a4b;color:white}
 #purchase-correction button:disabled{opacity:.5;cursor:default}
 #purchase-correction [role=alert]{color:#9a3412;font-size:14px}
 @media(max-width:520px){#purchase-correction .pc-grid{grid-template-columns:minmax(0,1fr)}}
 </style>
 <form>
 <h2 id="pc-title">Edit purchase</h2>
 <div class="pc-grid">
 <label class="pc-wide">Product<select name="producto_id" required></select></label>
 <label>Supplier<select name="proveedor" required></select></label>
 <label>Invoice #<input name="factura" maxlength="100" required></label>
 <label>Purchase date<input type="date" name="fecha_compra" required></label>
 <label>Accounting period<input type="month" name="tax_ciclo" required></label>
 <label>Quantity<input name="cantidad" type="number" min="1" max="1000000" step="1" required></label>
 <label>Unit cost ($)<input name="costo_unitario" type="number" min="0" max="10000000" step="0.0001" required></label>
 <label>Sales tax<select name="tax_tipo"><option value="PORCENTAJE">Percentage</option><option value="MONTO">Fixed amount</option></select></label>
 <label><span id="pc-tax">Rate (%)</span><input name="tax" required type="number" min="0"></label>
 <label>Payment status<select name="estado_pago"><option value="Pagada">Paid</option><option value="Pendiente">Pending</option><option value="Crédito">Credit</option></select></label>
 <label>Batch code<input name="codigo_lote"></label>
 <label>Product expiration<input type="date" name="vencimiento_producto"></label>
 <label>Notes<textarea name="notas" rows="2"></textarea></label>
 </div>
 <div class="pc-info" aria-live="polite"></div>
 <div role="alert"></div>
 <footer><button type="button">Cancel</button><button type="submit">Save Changes</button></footer>
 </form>`;
 document.body.append(dialog);
 const form=dialog.querySelector('form'),el=n=>form.elements.namedItem(n);
 const error=dialog.querySelector('[role=alert]'),save=dialog.querySelector('[type=submit]');
 let prior,owner,initial,busy=false;
 function values(){
   const v=Object.fromEntries([...form.elements].filter(x=>x.name).map(x=>[x.name,x.value]));
   v.factura=v.factura.trim();
   v.vencimiento_producto=v.vencimiento_producto||null;
   v.cantidad=Number(v.cantidad);v.costo_unitario=Number(v.costo_unitario);
   v.tax_porcentaje=v.tax_tipo==='PORCENTAJE'?Number(v.tax):0;
   v.tax_monto=v.tax_tipo==='MONTO'?Number(v.tax):0;delete v.tax;
   return v;
 }
 function preview(){
   const v=values(),fixed=v.tax_tipo==='MONTO';
   el('tax').step=fixed?'0.01':'0.0001';el('tax').max=fixed?'10000000000000':'100';
   dialog.querySelector('#pc-tax').textContent=fixed?'Tax amount ($)':'Rate (%)';
   const sub=Math.round(v.cantidad*Math.round(v.costo_unitario*10000)/100);
   const tax=fixed?Math.round(v.tax_monto*100):Math.round(sub*Math.round(v.tax_porcentaje*10000)/1000000);
   const delta=v.cantidad-prior.cantidad;
   const stock=v.producto_id!==prior.producto_id?'Stock: remove '+prior.cantidad+' from '+prior.productos.nombre+' and add '+v.cantidad+' to the selected product.':
      delta?'Stock adjustment: '+(delta>0?'+':'')+delta:'Stock quantity unchanged.';
   dialog.querySelector('.pc-info').textContent='Subtotal '+dineroTax(sub)+'   ·   Tax '+dineroTax(tax)+'   ·   Total '+dineroTax(sub+tax)+'\n'+stock+
     (prior.tax_estado==='REPORTADO'?'\nSaving will return this purchase to Pending for accounting review.':'');
   save.disabled=busy||!v.factura||JSON.stringify(v)===initial;
 }
 function open(c){
   if(!allowed()||busy)return;
   prior=c;owner=usuarioActual;error.textContent='';
   for(const [name,id,label] of [['producto_id','compra-producto',c.productos.nombre],['proveedor','compra-proveedor',c.proveedor]]){
     const select=el(name);select.replaceChildren();
     for(const o of document.getElementById(id).options)if(o.value)select.add(new Option(o.text,o.value));
     if(![...select.options].some(o=>o.value===c[name]))select.add(new Option(label,c[name]));
   }
   for(const input of form.elements)if(input.name)input.value=c[input.name]??'';
   el('fecha_compra').value=c.fecha_compra||c.fecha.slice(0,10);
   el('tax_ciclo').value=c.tax_ciclo||el('fecha_compra').value.slice(0,7);
   el('tax_tipo').value=c.tax_tipo||'PORCENTAJE';
   el('tax').value=Number(c.tax_tipo==='MONTO'?c.tax_monto:c.tax_porcentaje)||0;
   const archived=String(c.notas||'').startsWith('https://drive.google.com/open?id=');
   el('proveedor').disabled=el('factura').readOnly=el('notas').readOnly=archived;
   initial=JSON.stringify(values());preview();dialog.showModal();
 }
 form.oninput=preview;
 el('tax_tipo').onchange=()=>{el('tax').value='';preview()};
 el('fecha_compra').onchange=()=>{if(el('fecha_compra').value)el('tax_ciclo').value=el('fecha_compra').value.slice(0,7);preview()};
 dialog.querySelector('[type=button]').onclick=()=>dialog.close();
 dialog.oncancel=e=>{if(busy)e.preventDefault()};
 form.onsubmit=async e=>{
   e.preventDefault();
   if(busy||save.disabled||!allowed()||owner!==usuarioActual)return;
   const v=values(),before=prior;
   if(before.tax_estado==='REPORTADO'&&!confirm('Reset this reported purchase to Pending and save changes?'))return;
   busy=true;form.inert=true;save.textContent='Saving…';error.textContent='';
   let saved=false;
   try{
     const session=await inventorySession();
     if(!allowed()||usuarioActual!==owner)return;
     const {data,error:problem}=await _supabase.rpc('inventory_correct_purchase',{p_before:before,p_values:v}).setHeader('x-inventory-session',session);
     if(problem)throw problem;
     if(data?.id!==before.id)throw Error('Refresh purchase history to verify this change.');
     saved=true;dialog.close();
   }catch(err){error.textContent=err.message||'Unable to update this purchase.'}
   finally{busy=false;form.inert=false;save.textContent='Save Changes'}
   if(saved&&usuarioActual===owner&&allowed()){
     await cargarHistorialCompras();
     if(usuarioActual===owner)await cargarDatos();
   }
 };
 // The existing renderer replaces the tbody contents on refresh and period changes.
 function render(){
   const visible=allowed();heading.hidden=!visible;
   if(!visible||owner!==usuarioActual){if(dialog.open)dialog.close();if(!visible)return}
   const list=comprasFiltradasPorCiclo();
   if(list.length!==body.rows.length)return;
   for(const [i,row] of [...body.rows].entries()){
     if(row.cells.length!==15)continue;
     const c=list[i];
     const action=row.cells[14]?.querySelector('button')?.getAttribute('onclick');
     if(action&&!action.includes(c.id))continue;
     const cell=row.insertCell(),button=document.createElement('button');
     cell.className='purchase-action no-print';button.type='button';button.className='tax-action-btn';
     button.textContent='Edit';button.title='Edit purchase · '+c.productos.nombre;
     button.onclick=()=>open(c);cell.append(button);
   }
 }
 new MutationObserver(render).observe(body,{childList:true});
 render();
})();
