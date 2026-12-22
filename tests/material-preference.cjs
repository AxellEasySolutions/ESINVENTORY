const assert=require('node:assert/strict');
const src=require('fs').readFileSync(require.resolve('../material-review.js'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function browser(store,cached=false){
  class Node {
    constructor(){this.children=[];}
    append(e){this.children.push(e);}
    replaceChildren(){this.children=[];}
    before(){} close(){} addEventListener(){} setAttribute(){}
  }
  const nodes={},get=id=>nodes[id]??=new Node();
  const posts=[],timers=new Set();
  const ctx={usuarioActual:{},canAccess:s=>s==='etiquetas',window:{},URL,
    document:{body:new Node(),head:new Node(),getElementById:get,createElement:()=>new Node()},
    setInterval(){},setTimeout:f=>{timers.add(f);return f;},clearTimeout:f=>timers.delete(f),
    localStorage:store,caches:{keys:async()=>['transformers-cache'],open:async()=>({keys:async()=>cached?[{url:'https://huggingface.co/Xenova/multilingual-e5-small/resolve/main/onnx/model_quantized.onnx'}]:[]})},
    Worker:class{postMessage(data){posts.push(this);this.id=data.id;}terminate(){this.closed=true;}}};
  require('vm').runInNewContext(src,ctx);
  return {posts,ctx,flush(){for(const f of timers)f();timers.clear();},async type(){
    get('external-name').value='cement';
    ctx.window.materialReview.suggest();await tick();
    return get('external-request').children[0].children.at(-1).children[0];
  }};
}
(async()=>{
 const map=new Map(),store={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 let b=browser(store);
 const button=await b.type();assert.match(button.textContent,/118 MB/);assert.equal(b.posts.length,0);
 button.onclick();assert.equal(b.posts.length,1);assert.equal(map.size,1);
 await b.type();b.ctx.usuarioActual=null;b.ctx.window.materialReview.access();b.flush();
 assert(b.posts[0].closed);assert.equal(b.posts.length,1);
 b.ctx.usuarioActual={};assert.equal(await b.type(),undefined);b.flush();assert.equal(b.posts.length,2);
 b=browser(store);assert.equal(await b.type(),undefined);b.flush();assert.equal(b.posts.length,1);
 b.posts[0].onerror();assert.match((await b.type()).textContent,/Retry/);
 map.clear();b=browser(store,true);assert.equal(await b.type(),undefined);b.flush();assert.equal(b.posts.length,1);
 b=browser({getItem(){throw Error()},setItem(){throw Error()}});
 (await b.type()).onclick();assert.equal(await b.type(),undefined);
 console.log('Activation, logout, reload, legacy cache, error and private storage checks passed');
})();
