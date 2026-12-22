const assert=require('node:assert/strict');
global.window=global;global.invoiceInk=require('../invoices/ink.js');global.invoiceDraft=require('../invoices/draft.js');
require('../invoices/handwriting.js');
const w=600,h=400,rgba=new Uint8ClampedArray(4*w*h).fill(255);
const ctx={fillRect(){},drawImage(){},strokeRect(){},getImageData(){return {data:rgba}}};
const boxes={};
const node=()=>({style:{},children:[],replaceChildren(){this.children=[]},append(...c){this.children.push(...c)},getContext:()=>ctx,setAttribute(){}});
const container={querySelector:k=>boxes[k]??=node()};
global.document={createElement:node,baseURI:'https://test.invalid/app/'};
const expected=['Total $45.00','Total $42.00','Invoice # A120','Invoice # A120'];
let calls=0;
global.Worker=class{
 postMessage(d){
   assert.equal(d.buffer.byteLength,d.w*d.h*4);assert.equal(d.quality,'base');
   const text=expected[calls++];queueMicrotask(()=>this.onmessage({data:{text}}));
 }
 terminate(){}
};
const added=[];
const reset=window.invoiceHandwriting({naturalWidth:w,naturalHeight:h},t=>invoiceDraft.extract(t),()=>{});

function paint(rgb){
 rgba.fill(255);
 for(const y of [50,170])for(let x=90;x<360;x++)for(let i=0;i<5;i++)rgba.set(rgb,4*((y+i+x%16)*w+x));
}
(async()=>{
 for(const rgb of [[35,45,90],[55,55,55]]){
   paint(rgb);calls=0;added.length=0;const fields=await reset.start();added.push(...fields.map(a=>[a.key,a.value]));
   await new Promise(r=>setImmediate(r));
   assert.equal(calls,4);assert.deepEqual(added,[['number','A120']]);

   reset();
 }
 paint([55,55,55]);added.length=0;calls=0;const cancelled=reset.start();reset();assert.deepEqual(await cancelled,[]);await new Promise(r=>setImmediate(r));assert.equal(added.length,0);
 console.log('Simulated worker: blue, dark, cross-check, cancellation passed');
})();
