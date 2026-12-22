(function(root){
 const norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
 const dollars=s=>Number(s.replace(/[$, ]/g,''));
 function extract(text,products=[],vendors=[]){
   const s=text.trim().replace(/\s+/g,' ');
   const amount=s.match(/^(grand total|total|sales tax|tax|iva|impuesto)\s*[:=]?\s*(\$?\s*(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})$/i);
   if(amount)return {key:/total/i.test(amount[1])?'total':'tax',value:dollars(amount[2]).toFixed(2)};
   const num=s.match(/^(?:invoice|receipt|factura|ticket|inv\.?)(?:\s*(?:number|no\.?|#))?[\s:#-]+([A-Z0-9-]{3,32})$/i);
   if(num&&/\d/.test(num[1]))return {key:'number',value:num[1]};
   const dt=s.match(/^(?:(?:date|fecha)\s*[:#]?\s*)?(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/i);
   if(dt){
     const iso=dt[3]+'-'+dt[1].padStart(2,'0')+'-'+dt[2].padStart(2,'0');
     if(Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().startsWith(iso))return {key:'date',value:iso};
   }
   const supplier=vendors.filter(v=>norm(s).length>=4&&norm(v.nombre_empresa||'')===norm(s));
   if(supplier.length===1)return {key:'vendor',value:supplier[0].nombre_empresa};
   const row=s.match(/^([1-9]\d{0,4})\s*(?:[x×]\s+|\s+)([a-zA-Z][a-zA-Z0-9 .#/'"-]{1,70}?)\s+(?:(?:@|at)\s*)?(\$?\s*[\d,]+\.\d{2})(?:\s*(?:=|\s)\s*(\$?\s*[\d,]+\.\d{2}))?$/i);
   if(!row||/^(?:total|tax|date|paid|balance|invoice|cash|change|subtotal|discount|refund|credit|payment|amount|shipping|due|check)\b/i.test(row[2]))return null;
   const qty=+row[1],price=dollars(row[3]),sum=row[4]?dollars(row[4]):price;
   if(!Number.isFinite(price)||!Number.isFinite(sum)||price<=0||sum<=0)return null;
   const matches=products.filter(p=>[p.sku,p.nombre].some(v=>v&&norm(v)===norm(row[2])));
   const verified=!!row[4]&&Math.round(price*100)*qty===Math.round(sum*100);
   const item={qty,label:s,id:matches.length===1?matches[0].id:'',unit:verified||(!row[4]&&qty===1)?price:undefined};
   return {key:'line',value:s,item,verified};
 }
 function agree(a,b){
   if(!a||!b||a.key!==b.key)return false;
   if(a.key==='line')return a.verified&&b.verified&&a.item.qty===b.item.qty&&a.item.unit===b.item.unit&&a.item.id&&a.item.id===b.item.id;
   return a.value===b.value;
 }
 const api={extract,agree};
 if(typeof module!=='undefined')module.exports=api;else root.invoiceDraft=api;
})(globalThis);
