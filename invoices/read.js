/* US invoices, monetary amounts in integer cents. Never guess an ambiguous SKU. */
(function(root){
const normal=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const cents=s=>Math.round(Number(s.replace(/[$, ]/g,''))*100);
function match(s,rows,key) {
 const v=' '+normal(s)+' ';
 const hits=rows.filter(r=>normal(r[key]) && v.includes(' '+normal(r[key])+' '));
 return hits.length===1?hits[0]:null;
}
function read(raw,products,vendors){
 const lines=raw.split(/\r?\n/).map(l=>l.trim().replace(/[ \t]+/g,' ')).filter(Boolean);
 const out={items:[],warnings:[]};
 for(const l of lines.slice(0,7)){
   const v=match(l,vendors,'nombre_empresa');
   if(v){out.vendor=v.nombre_empresa;break}
 }
 const number=raw.match(/\b(?:invoice|receipt|factura|ticket|transaction|inv\.?)(?:[ \t]*(?:number|num|no\.?|id|#))?[ \t:#-]+([A-Z0-9][A-Z0-9./-]*\d[A-Z0-9./-]*)/i);
 if(number)out.number=number[1];
 const d=lines.find(l=>/^(invoice date|fecha|date)\b/i.test(l))||raw;
 const date=d.match(/\b(\d{1,4})[-/](\d{1,2})[-/](\d{2,4})\b/);
 if(date){
   let [,m,day,y]=date;
   if(m.length===4)[y,m,day]=[m,day,y];
   if(y.length===2)y='20'+y;
   const iso=y+'-'+m.padStart(2,'0')+'-'+day.padStart(2,'0');
   if(Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().startsWith(iso))out.date=iso;
 }
 if(/\b(paid in full|paid|pagada)\b/i.test(raw)&&!/\b(not paid|unpaid|partially paid|balance due)\b/i.test(raw))out.payment='Pagada';
 else if(/\b(unpaid|payment due|amount due)\b/i.test(raw))out.payment='Pendiente';
 for(const l of lines){
   const total=l.match(/^(sub ?total|(?:sales )?tax|impuesto|iva|grand total|total(?: due)?|amount due)\b.*?(\$?\s*[\d,]+\.\d\d)$/i);
   if(total){
     const k=/^sub/i.test(total[1])?'subtotal':/tax|iva|impuesto/i.test(total[1])?'tax':'total';
     if(out[k]!=null&&out[k]!==cents(total[2]))out.warnings.push('Multiple '+k+' amounts');
     out[k]=cents(total[2]);continue;
   }
   if(/^(?:invoice|receipt|date|balance|paid|payment|change|cash|visa|mastercard|amount|card|tender)\b/i.test(l))continue;
   if(!/\d\.\d{2}$/.test(l))continue;
   const end=l.match(/^(.+?)\s+\$?([\d,]+\.\d{2,4})\s+\$?([\d,]+\.\d\d)$/);
   if(!end){
     const partial=l.match(/^(\d{1,5})\s+(.+?)\s+\$?([\d,]+\.\d\d)$/);
     if(partial && +partial[1]>0 && !/[-$]/.test(partial[2])){
       const product=match(partial[2],products,'sku')||match(partial[2],products,'nombre');
       if(product)out.items.push({label:l,qty:+partial[1],unit:+partial[1]===1?cents(partial[3])/100:undefined,id:product.id});
     }
     out.warnings.push('Check line: '+l);continue
   }
   const head=end[1].replace(/\s+(?:ea|pc|pcs|units?|@|x)$/i,'');
   const parts=head.match(/^(.+?)\s+(\d{1,6})$/)||head.match(/^(\d{1,6})\s+(.+)$/)?.map((v,i,a)=>i?a[3-i]:v);
   if(!parts || !/[A-Za-z0-9]/.test(parts[1]) || /-\s*\$?\d+\./.test(l)){out.warnings.push('Check line: '+l);continue}
   const label=parts[1], qty=Number(parts[2]), unit=Number(end[2].replace(/,/g,'')), amount=cents(end[3]);
   const product=match(label,products,'sku')||match(label,products,'nombre');
   if(!qty||Math.round(qty*unit*100)!==amount)out.warnings.push('Check amount: '+l);
   out.items.push({label,qty,unit,id:product?.id||''});
 }
 if(out.subtotal!=null&&out.total===out.subtotal&&out.tax==null)out.tax=0;
 return out;
}
if(typeof module!=='undefined')module.exports=read;else root.readPurchaseInvoice=read;
})(globalThis);

