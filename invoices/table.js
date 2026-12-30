// Supplier invoice table. Use quantities shipped and extended charges, in cents.
(function(root){
const compact=s=>String(s||'').replace(/[^a-z0-9]/gi,'').toUpperCase();
const money=n=>Math.round(100*Number(n.replace(/,/g,'')));
function table(raw,products,vendors){
 const lines=raw.toUpperCase().replace(/[|{}()[\]]/g,' ').replace(/[ \t]+/g,' ').split(/\r?\n/).map(x=>x.trim());
 const vendor=/M[C0O]COY['’‘. ]*S/i.test(raw);
 const heading=lines.findIndex(x=>/QUANT|UNIT PRICE|EXTENDED|ITEM NUMBER/.test(x));
 const layout=/INVOICE[- ]CHARGE/i.test(raw)&&/SHIPPED/i.test(raw)&&/UNIT PRICE|EXTENDED/i.test(raw);
 if(!vendor&&!layout)return;
 if(!/INVOICE[- ]CHARGE|NET SALES|SHIPPED|UNIT PRICE|EXTENDED/i.test(raw))return;
 const result={items:[],warnings:[]},warnings=result.warnings;
 if(vendor)result.store="McCoy's";
 const names=vendors.filter(v=>vendor&&/^MC{1,2}OYS(?:BUILDINGSUPPLY)?$/.test(compact(v.nombre_empresa)));
 const primary=names.filter(v=>compact(v.nombre_empresa)==='MCCOYS');
 if(primary.length===1)result.vendor=primary[0].nombre_empresa;
 result.order=raw.match(/Our Order\s*:\s*(\d{4}-\d{8})(?:-\d+)?/i)?.[1];
 if(/INVOICE[- ](?:CHG|CASH)\s+RTN|CREDIT REASON|\bCREDIT\s+\d{6,}|\d+-\s*\|\s*X?\s*\d+-\s*\|/i.test(raw)){
   result.blocked='Return or credit detected. This document cannot add stock.';
   result.number=raw.match(/\bCREDIT\s+(\d{6,})/i)?.[1];return result;
 }
 if(/INVOICE[- ]CASH/i.test(raw))result.payment='Pagada';
 if(names.length===1)result.vendor=names[0].nombre_empresa;
 const ref=raw.match(/\bINV[O0]I(?:C|G)E\s*[:#]?\s*(\d{5,12})\b/i);
 if(ref)result.number=ref[1];
 if(/\bINVOICE[- ]CHARGE\b/i.test(raw))result.payment='Crédito';
 const charges=[];let fees=0;
 for(const row of lines.slice(Math.max(0,heading))){
   const clean=row.replace(/^(\d+) X\s*(\d+) /,'$1 $2 ').replace(/(\d{6})(\d{8})\b/g,'$1 $2').replace(/\b(\d+)(EA|PC)\b/g,'$1 $2').replace(/([0-9])\s*[/\\]\s*([A-Z]{1,4})(?=\d+\.)/g,'$1/$2 ').replace(/([0-9])\s*\.\s*(\d\d)/g,'$1.$2').replace(/[$]/g,'');
   const fee=clean.match(/\bFUELSURCHG\b.*\s([\d,]+\.\d\d)\s*[TX*]*$/);
   if(fee){fees+=money(fee[1]);continue}
   const m=clean.match(/^([0-9IL]{1,5})\s+([0-9IL]{1,5})\s+[A-Z]{1,4}\s+[A-Z0-9-]{1,12}\s+(\d{6,12})\s+(.+?)\s+(\d{1,5})\s*[/\\]\s*[A-Z]{1,5}\s+([\d,]*\.\d{2,4})\s+(?:\d+(?:\.\d+)?\s+)?([\d,]*\.\d{2})\s*[TX*]*$/);
   if(!m)continue;
   const [,ordered,shipped,sku,desc,extended,price,amount]=m;
   const qty=Number(shipped.replace(/[IL]/g,'1')),charge=money(amount),cost=Math.round(Number(price.replace(/,/g,""))*10000);
   if(!qty||qty!==Number(extended)||!Number.isSafeInteger(charge)||!Number.isSafeInteger(cost)){
     warnings.push('Check shipped quantity and price for '+sku);continue;
   }
   const matches=products.filter(p=>compact(p.sku)===sku);
   const item={supplierSku:sku,description:desc,label:sku+' · '+desc+' · $'+(charge/100).toFixed(2),id:matches.length===1?matches[0].id:'',qty};
   if(!item.id)warnings.push('Choose a catalog material for supplier item '+sku+'.');
   if(Math.round(qty*cost/100)===charge)item.unit=cost/10000;
   else warnings.push('Check unit price for '+sku+'. The printed columns disagree.');
   charges.push(charge);result.items.push(item);
 }
 if(!result.items.length){
   if(vendor&&/NET SALES/i.test(raw)&&/\.00\s*\|\s*\.00\s*\|\s*\d+\.\d+\s*\|\s*\.00\s*\|\s*\.00\s*\|/.test(raw)){
     result.blocked='Zero-value document. Review separately from purchases.';return result;
   }
   return;
 }
 if(fees){
   result.fees=fees;result.blocked='Fuel surcharge detected. Review with Accounting before entering this purchase manually.';
 }
 const sum=charges.reduce((a,b)=>a+b,fees);
 for(const row of lines.slice(-12).reverse()){
   const nums=[...row.replace(/(^|[^\d])\.(\d{2})/g,'$10.$2').matchAll(/(\d[\d,]*)\s*\.\s*(\d{2})/g)].map(m=>money(m[1]+'.'+m[2]));
   if(nums.length<3||nums[0]!==sum)continue;
   const total=nums.at(-1),tax=total-sum;
   if(tax<0||tax>sum)continue;
   const rate=nums[2],taxable=nums[1];
   const consistent=nums.length>=4&&taxable<=sum&&rate<=10000&&Math.round(taxable*rate/10000)===tax;
   if(!consistent && !(nums.length>=5&&nums.at(-2)===tax))continue;
   result.total=total;result.tax=tax;result.subtotal=sum;
   if(nums.length<5||nums.at(-2)!==tax)warnings.push('Tax calculated from total and net sales. Verify the amount.');
   result.items.forEach((item,i)=>{
     if(item.unit==null && charges[i]%item.qty===0)item.unit=charges[i]/item.qty/100;
   });
   break;
 }
 if(!result.total)warnings.push('Check net sales, tax and total. One or more lines may be missing.');
 if(!vendor&&!result.total)return;
 return result;
}
if(typeof module!=='undefined')module.exports=table;else root.readSupplierTable=table;
})(globalThis);
