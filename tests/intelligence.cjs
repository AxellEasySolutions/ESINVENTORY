const assert=require('node:assert/strict');
const answer=require('../intelligence.js');
const products=[{sku:'FN029',nombre:'QUICK CEMENT',stock_actual:0,stock_minimo:1},{sku:'A2',nombre:'Post',stock_actual:2,costo_unitario:1.52},{sku:'A3',nombre:'Screw',stock_actual:4,costo_unitario:0}];
const orders=['George ','Sam','George'].map((created_by,i)=>({created_by,fecha:i===2?'2026-12-01T01:00:00Z':'2026-12-02T12:00:00Z',estado:'Pendiente',numero_orden:'T'+i}));
const ask=q=>answer(q,products,orders,'',new Date('2026-12-22T12:00Z'));
assert.match(ask('valor del inventario'),/3.04.*\n1 \/ 2.*\nEstimación parcial/);
assert.match(ask('FN029'),/QUICK CEMENT/);
assert.match(ask('out of stock'),/stock · 1/);
assert.match(ask('¿Cuántas solicitudes hizo George este mes?'),/^1 solicitud/);
assert.match(ask('Requests by George'),/^2 loaded/);
assert.match(ask('Delete all products'),/^Read-only/);
assert.match(answer('inventory value',null,null),/unavailable/);
assert.match(answer('unfamiliar phrase',products,orders,'low'),/minimum · 1/);
const elements={};
class Element {
  constructor(){this.children=[];}
  attachShadow(){return this;}
  querySelector(key){return elements[key]??=new Element();}
  querySelectorAll(){return [];}
  append(e){this.children.push(e);}
  replaceChildren(){this.children=[];}
  showModal(){this.open=true;}
  close(){this.open=false;}
  focus(){}
}
const ctx={document:{body:new Element(),createElement:()=>new Element()},window:{},usuarioActual:{},navigator:{},alert(){},canAccess:()=>false,permissionsRPC:async()=>({data:{superadmin:false}}),clearTimeout};
require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../intelligence.js'),'utf8'),ctx);
(async()=>{
 const assistant=ctx.window.esAssistant,launch=elements['#launch'];
 assistant.access();assert(launch.hidden);
 ctx.canAccess=()=>true;assistant.access();assert(!launch.hidden);
 await launch.onclick();assert(!elements.dialog.open);
 ctx.permissionsRPC=async()=>({data:{superadmin:true}});
 await launch.onclick();assert(elements.dialog.open);
 elements['#ai'].onclick();assert.match(elements['#status'].textContent,/unavailable/);
 assistant.snapshot('products',products);
 elements.input.value='FN029';elements.form.onsubmit({preventDefault(){}});
 assert.match(elements.main.children.at(-1).textContent,/QUICK CEMENT/);
 ctx.usuarioActual=null;assistant.access();assert(launch.hidden&&!elements.dialog.open);
 assert.equal(elements.main.children.length,1);
 console.log('Answers, access, fallback and logout passed');
})();
