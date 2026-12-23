// Rodriguez Home Center prints two layouts. The logo and some footer labels
// are images, but the line amounts and invoice reference are native PDF text.
(function(root){
 const cents=s=>Math.round(Number(s.replace(/,/g,''))*100);
 function parse(raw,vendors=[]){
   const text=raw.replace(/[ \t|]+/g,' ').trim();
   const rows=text.split(/\r?\n/).map(r=>r.trim());
   const head=rows.findIndex(s=>/\bITEM DESCRIPTION\b.*\b(?:UNIT PRICE|RATE)\b.*\bAMOUNT\b/i.test(s));
   const branding=/RODRIGUEZ (?:HOME CENTER|TILE GROUP)|\bRHC\b/i.test(text);
   const terms=/SPECIAL ORDERS ARE NOT REFUNDABLE/i.test(text)&&/STONE VENEER|ANTES DE INSTALACION|RESTOCKING FEE/i.test(text);
   if(head<0||(!branding&&!terms))return;
   const out={store:'Rodriguez Home Center',items:[],warnings:[],fees:0,feeLabel:'Delivery · no stock'};
   const names=vendors.filter(v=>/^(?:rodriguez home center(?: llc)?|rhc)$/i.test(v.nombre_empresa.trim()));
   if(names.length===1)out.vendor=names[0].nombre_empresa;
   const prefix=rows.slice(0,head).join('\n');
   const references=[...text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\s+(?:#\s*)?(\d{5,10})\b/g)];
   if(new Set(references.map(m=>m[4])).size>1)throw Error('Different invoice numbers found. Choose one invoice per PDF.');
   if(/\b(?:CREDIT MEMO|QUOTATION|QUOTE|ESTIMATE|SALES ORDER|RETURN AUTHORIZATION)\b/i.test(prefix)){
     out.blocked='This is not a purchase invoice. Review the original.';return out;
   }
   if(references.length){
     const [,m,d,y,id]=references[0],date=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');
     if(Number.isFinite(Date.parse(date))&&new Date(date).toISOString().startsWith(date))out.date=date;
     out.number=id;
   }
   if(/\bCREDIT\s+\d+\s+DAYS/i.test(prefix))out.payment='Crédito';
   let sum=0,tail=head+1;
   for(let i=head+1;i<rows.length;i++){
     const line=rows[i];
     if(/^[-(]|-\$?\d[\d,]*\.\d{2}T?$/i.test(line)&&/\d\.\d{2}T?\)?$/i.test(line)){
       out.blocked='Negative line detected. Check credits and returns.';continue;
     }
     const m=line.match(/^(\d{1,6})\s+([A-Z0-9_-]+)\s+(.+?)\s+\$?([\d,]+\.\d{2,4})\s+(?:([A-Z]{1,6})\s+)?\$?([\d,]+\.\d{2})\s*T?$/i);
     if(!m||!Number(m[1]))continue;
     const [,count,code,desc,price,unitName,amount]=m;
     const qty=Number(count),unit=Number(price.replace(/,/g,'')),extended=cents(amount);
     tail=i+1;
     if(Math.round(qty*Math.round(unit*10000)/100)!==extended){
       out.blocked='Check the printed quantity and price for '+code+'.';continue;
     }
     sum+=extended;
     if(/^(DELIVERY|FREIGHT|SHIPPING)$/i.test(code)){out.fees+=extended;continue}
     let description=desc;
     const more=rows[i+1]||'';
     if(/^(?:\d+(\.\d+)?\s*)?(?:LBS?|SF)\b|^\d+X\d+\s+[\d.]+ ?SF\b/i.test(more))description+=' '+more.split('***')[0].trim();
     out.items.push({supplierSku:code.toUpperCase(),description,qty,unit,id:'',
       label:code+' · '+description+(unitName?' · '+unitName:'')+' · $'+(extended/100).toFixed(2)});
   }
   // Match the first three printed totals, never a later balance after payments.
   const amounts=[...rows.slice(tail).join('\n').matchAll(/\$\s*([\d,]+\.\d{2})\b/g)].map(m=>cents(m[1]));
   const [subtotal,tax,total]=amounts;
   if(subtotal===sum&&sum>0&&subtotal+tax===total){
     Object.assign(out,{subtotal,tax,total});
   }else{
     out.warnings.push('Verify the printed subtotal, sales tax and total. Some lines may be missing.');
     if(subtotal>0&&subtotal+tax===total)Object.assign(out,{subtotal,tax,total});
   }
   if(out.fees&&!out.blocked)out.blocked='Delivery is separate from materials. Review this charge with Accounting before manual entry.';
   return out;
 }
 if(typeof module!=='undefined')module.exports=parse;else root.readRhcInvoice=parse;
})(globalThis);
