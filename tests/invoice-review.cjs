// Simulate the preview DOM and RPC. No production account or network calls.
const assert=require('node:assert/strict');
const elements=new Map();
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.value='';this.textContent=''}
 append(...nodes){this.children.push(...nodes)}
 add(node){this.append(node)}
 removeAttribute(){}
 replaceChildren(){this.children=[]}
 get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
 checkValidity(){return this.value!==''}
 all(){return this.children.filter(n=>n instanceof Element).flatMap(n=>[n,...n.all()])}
 querySelectorAll(s){return s==='[name]'?this.all().filter(x=>x.name):this.all()}
 querySelector(s){
   if(s==='select')return this.all().find(x=>x.tag===s);
   if(s==='[name=vendor]')return this.all().find(x=>x.name==='vendor');
   if(!elements.has(s))elements.set(s,new Element('div'));return elements.get(s)
 }
}
global.window=global;global.Option=class{};
global.document={getElementById:()=>({parentElement:{before(){}}}),createElement:k=>new Element(k)};
global.invoiceMatch=require('../invoices/match');global.readPurchaseInvoice=require('../invoices/read');
global.readSupplierTable=require('../invoices/table');global.usuarioActual={accounting:true};
global.canAccess=()=>true;const active=process.argv.includes('--connected'),events=[];
if(active)global.invoiceDriveConfig={clientId:'test',pickerKey:'test',projectNumber:'test'};
global.invoiceDrive={clear(){},init:async()=>{},connected:()=>active,save:async()=>{events.push('archive');return 'example_file'}};
global.cargarDatos=()=>{};
global.directoryOptions=async()=>[{nombre_empresa:'Mccoys'}];
let duplicate=true;
const cat=[{id:'z',sku:'123',nombre:'Heavy Duty T Post'}],matches=[];
global.inventorySession=async()=> 'test';
global._supabase={from:()=>({select:()=>({order:async()=>({data:cat})})}),
 rpc:(name,args)=>name==='inventory_invoice'?(async()=>{
   events.push(args.p_check?'check':'post');
   if(!args.p_check)assert.equal(args.p_doc.file,'example_file');
   return {data:{valid:true,recorded:1}};
 })():({setHeader:async(key,value)=>{
   assert.equal(key,'x-inventory-session');assert.equal(value,'test');
   assert.equal(name,'inventory_invoice_memory');
   matches.push(...args.p_rows.map(m=>({...m,catalog:cat[0].nombre})));
   return {data:{matches,prices:{z:0.75},duplicate}};
 }})};
global.readInvoicePDF=async()=>"McCoy's\nDate: 12/19/2026\nINVOICE 12345678\nINVOICE-CHARGE\nQuantity Shipped Unit Price Extended\n5 X 5 EA 123456 000001 T POST HD 5/EA 1.334 5.0 6.67 T\nNet Sales Taxable Tax Total\n6.67 6.67 8.25 .55 7.22";
global.readRhcInvoice=require('../invoices/rhc');
let penRuns=0;
global.invoiceHandwriting=()=>Object.assign(()=>{},{start:async()=>{penRuns++;return []}});
require('../invoices/scan');
const el=k=>elements.get('#iv-'+k);
const run=async()=>{
 await el('file').onchange({target:{files:[new Blob(['fixture'],{type:'application/pdf'})]}});
 await new Promise(r=>setImmediate(r));
 assert(!el('review').hidden,el('status').textContent);
 assert.equal(el('lines').children.length,1);
 return el('lines').children[0].querySelector('select');
};
(async()=>{
 const previous=global.readInvoicePDF;
 global.readInvoicePDF=async(file,{choose})=>{
   const raw='3/1/2026\n123456\nQUAN... ITEM DESCRIPTION RATE AMOUNT\n2 T22 TILE 5.00 10.00T\n$10.00\nANTES DE INSTALACION\n$0.83\n$10.83\nSpecial orders are NOT REFUNDABLE';
   assert(choose(raw),'Native RHC text must skip OCR');
   return raw;
 };
 await run();
 assert.equal(penRuns,0);assert(el('retry').hidden);
 global.readInvoicePDF=previous;
 const input=await run();
 assert.equal(input.value,'');input.value='z';input.oninput();el('review').oninput();
 assert(!el('learn').hidden);assert(el('post').disabled);
 el('learn').onclick();await new Promise(r=>setImmediate(r));
 assert.equal(matches.length,1);
 assert.equal((await run()).value,'z');
 assert.match(el('notice').textContent,/Already recorded/);
 assert.match(el('notice').textContent,/Check price/);
 assert(el('post').disabled);assert.match(el('reason').textContent,/Already recorded/);
 duplicate=false;await run();
 if(active){
   assert(!el('post').disabled,el('reason').textContent);
   await el('post').onclick();
   assert.deepEqual(events,['check','archive','post']);
   console.log('Connected Drive archive-before-stock sequence passed');return;
 }
 assert(!el('post').hidden&&el('post').disabled);
 assert.match(el('reason').textContent,/Drive setup pending/);
 await el('post').onclick();
 assert(!el('review').hidden);purchaseScan.reset();
 console.log('Shared matches, duplicate and price warnings, and preview gate passed');
})()
