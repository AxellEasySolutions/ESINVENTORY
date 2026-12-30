window.materialReview = (() => {
  const $ = id => document.getElementById(id);
  const panel = document.createElement('dialog');
  panel.id='mr-panel';
  panel.setAttribute('aria-label','AI Material Review');
  panel.innerHTML=`<div class="mr-row"><strong>AI Material Review</strong><button id="mr-refresh">Refresh</button><button id="mr-close">Close</button></div>
    <p>Decisions affect the catalog only. External purchases stay on the order.</p>
    <div role="status" id="mr-status"></div><div id="mr-list"></div>`;
  document.body.append(panel);
  const badge=document.createElement('button');
  badge.id='mr-badge';
  badge.hidden=true;
  $('online-users-container').before(badge);
  const hints=document.createElement('div');
  hints.id='mr-hints';
  $('external-request').append(hints);
  const css=document.createElement('style');
  css.textContent=`
  #mr-panel{width:min(640px,94vw);max-height:85dvh;margin:auto;padding:20px;border:0;border-radius:16px;color:#18364d;background:#fff;box-sizing:border-box}
  #mr-panel::backdrop{background:#10293899}
  #mr-panel p,#mr-hints{font-size:14px;line-height:1.5;margin:8px 0}
  #mr-panel article{padding:16px 0;border-top:1px solid #dae2eb;overflow-wrap:anywhere}
  #mr-panel .mr-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  #mr-panel strong{margin-right:auto}
  #mr-panel :is(input,select){display:block;width:100%;padding:9px;border:1px solid #bac9d5;border-radius:6px;margin:5px 0 10px;box-sizing:border-box;background:white;color:#18364d}
  #mr-badge,#mr-panel button,#mr-hints button{border:none;border-radius:7px;padding:9px 12px;background:#e4eff6;color:#164161;cursor:pointer;font:600 13px system-ui}
  #mr-badge[data-alert="yes"]{background:#ffd78a;color:#482800}
  #mr-panel button.primary{background:#116256;color:white}
  #mr-hints{grid-column:1/-1;margin:0;overflow-wrap:anywhere}
  #mr-hints button{margin:3px;text-align:left;white-space:normal}
  #mr-status{color:#884500}
  @media(max-width:700px){#mr-badge{position:fixed;right:12px;bottom:14px;z-index:150;box-shadow:0 2px 12px #10293833}}
  `;
  document.head.append(css);
  let catalog=[],rows=[],epoch=0,busy=false,worker,seq=0,timer;
  const input=$('external-name');
  const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/(\d)x(?=\d)/g,'$1 ').replace(/[^a-z0-9/]+/g,' ').trim().split(/\s+/)
    .filter(x=>!['de','ft','inch','inches','in','the','x','bag','pcs'].includes(x))
    .map(x=>({cemento:'cement',rapido:'quick',tornillo:'screw',tornillos:'screw',poste:'post',postes:'post',tratado:'treated',tratados:'treated',negro:'black',negros:'black',blanco:'white',gris:'gray',clavos:'nail',silicona:'silicone',cerca:'fence',puerta:'door'}[x]||x.replace(/s$/,'')));
  function similarity(a,b){
    if(a===b) return 1;
    if(/\d/.test(a+b)||Math.min(a.length,b.length)<4) return 0;
    const grams=s=>new Set([...s.slice(1)].map((_,i)=>s.slice(i,i+2)));
    const x=grams(a),y=grams(b);
    return 2*[...x].filter(g=>y.has(g)).length/(x.size+y.size);
  }
  function rank(name,scores){
    const terms=normalize(name);
    return catalog.map((p,i)=>{
      const words=normalize(p.nombre+' '+p.sku);
      const lexical=terms.reduce((n,t)=>n+Math.max(0,...words.map(w=>similarity(t,w))),0)/Math.max(1,terms.length);
      const exact=[p.nombre,p.sku].some(x=>String(x??'').trim().toLowerCase()===name.trim().toLowerCase());
      const score=exact?2:lexical+(scores?Math.max(0,scores[i]-.75)*3:0);
      return {p,score};
    }).sort((a,b)=>b.score-a.score);
  }
  function el(parent,tag,text){
    const node=document.createElement(tag);
    node.textContent=text;parent.append(node);return node;
  }
  function button(parent,label,handler){
    const b=el(parent,'button',label);b.type='button';b.onclick=handler;return b;
  }
  // Device preference only. Never persist names, searches, or account data.
  const preference='es.materialSearch.multilingual-e5-small.q8';
  let enabled=false,failed=false,cacheCheck;
  try{enabled=localStorage.getItem(preference)==='on';}catch{}
  function remember(){
    enabled=true;
    try{localStorage.setItem(preference,'on');}catch{}
  }
  async function alreadyDownloaded(){
    // Recognize installs from before the preference was added, without a network request.
    try{
      for(const key of await caches.keys()){
        const cache=await caches.open(key);
        const files=await cache.keys();
        if(files.some(file=>/\/Xenova\/multilingual-e5-small\/resolve\/[^/]+\/onnx\/model_(quantized|q8)\.onnx$/i.test(new URL(file.url).pathname)))return true;
      }
    }catch{}
    return false;
  }
  function suggest(){
    const id=++seq;
    clearTimeout(timer);
    hints.replaceChildren();
    const query=input.value.trim();
    hints.hidden=input.hidden;
    if(input.hidden) return;
    el(hints,'div','New materials go to SuperAdmin review. You can submit your request immediately.');
    if(query.length<2) return;
    const results=el(hints,'div','');
    function show(scores){
      results.replaceChildren();
      const matches=rank(query,scores).filter(x=>x.score>=.4).slice(0,4);
      el(results,'div',matches.length?'Possible matches · Check size, color and unit before selecting.':'No close matches found.');
      for(const {p} of matches){
        const stocked=Number(p.stock_actual)>0;
        button(results,p.sku+' · '+p.nombre+' · '+(stocked?'Stock: '+p.stock_actual:'Out of stock'),()=>{
          const select=$(stocked?'req-producto-select':'external-select');
          select.value=p.id;
          if(select.value!==p.id) return alert('Catalog changed. Refresh and try again.');
          select.dispatchEvent(new Event('change',{bubbles:true}));
          if(stocked){
            $('req-cantidad-input').value=$('external-qty').value;
            $('external-qty').value='';
            $('external-select').value='';
            $('req-cantidad-input').focus();
          }else $('external-qty').focus();
          input.value='';toggleExternalName(false);
        });
      }
    }
    show();
    const status=el(hints,'div','');
    function retry(){
      status.textContent='AI unavailable. Standard search is active. ';
      button(status,'Retry AI search',search);
    }
    function search(){
      if(id!==seq||!usuarioActual||!canAccess('etiquetas'))return;
      failed=false;
      status.textContent='Comparing materials on this device…';
      const fallback=()=>{
        if(id!==seq)return;
        worker?.terminate();worker=null;failed=true;retry();
      };
      try{
        worker??=new Worker('material-worker.js?v=1',{type:'module'});
        worker.onerror=fallback;
        worker.onmessage=({data})=>{
          if(data.id!==seq||id!==seq)return;
          if(data.error)return fallback();
          show(data.scores);
          status.textContent='AI ready · Verify specifications.';
        };
        worker.postMessage({id,query,names:catalog.map(p=>p.nombre)});
      }catch{fallback();}
    }
    if(failed)return retry();
    if(enabled){timer=setTimeout(search,350);return;}
    cacheCheck??=alreadyDownloaded();
    cacheCheck.then(cached=>{
      if(id!==seq)return;
      if(cached||enabled){
        remember();timer=setTimeout(search,350);
      }else{
        button(status,'Enable local AI search (~118 MB download)',()=>{
          remember();search();
        });
      }
    });
  }
  input.addEventListener('input',suggest);
  const rpc=(action,item=null,data={})=>_supabase.rpc('material_review',{
    p_email:usuarioActual.email,p_password:usuarioActual.password,p_action:action,p_item:item,p_input:data
  });
  const skuFields=new Map();
  function fillSkus(select,name){
    const previous=select.value;
    const options=rank(name).map(({p})=>new Option((p.sku||'—')+' · '+(p.nombre||'—'),p.id));
    const prompt=options.length?'Select an existing SKU · closest matches first':'No materials loaded · Refresh to retry';
    select.replaceChildren(new Option(prompt,''),...options);
    if(previous && options.some(option=>option.value===previous)) select.value=previous;
    select.disabled=!options.length;
  }
  function setCatalog(products){
    const changed=products.length!==catalog.length || products.some((p,i)=>
      p.id!==catalog[i].id || p.nombre!==catalog[i].nombre || p.sku!==catalog[i].sku);
    catalog=products;
    if(changed && panel.open){
      for(const [select,name] of skuFields) fillSkus(select,name);
    }
  }
  function render(){
    skuFields.clear();
    const list=$('mr-list');list.replaceChildren();
    if(!rows.length) el(list,'p','No materials awaiting review.');
    for(const row of rows){
      const card=el(list,'article','');
      el(card,'strong',row.name);
      el(card,'p',[row.order,row.site,row.by,'Qty '+row.qty].join(' · '));
      const select=el(card,'select','');
      select.setAttribute('aria-label','Existing product');
      skuFields.set(select,row.name);
      fillSkus(select,row.name);
      const actions=el(card,'div','');actions.className='mr-row';
      button(actions,'Link SKU',()=>select.value?decide('link',row,{product:select.value},select.selectedOptions[0].text):select.focus());
      button(actions,'Reject catalog entry',()=>decide('reject',row,{},row.name));
      const details=el(card,'details','');details.style.marginTop='12px';
      el(details,'summary','Create new product');
      const fields={};
      function textField(label,max,value=''){
        const field=el(el(details,'label',label),'input','');
        field.value=value;field.maxLength=max;field.required=true;
        return field;
      }
      fields.name=textField('Product name',160,row.name);
      const category=el(el(details,'label','Category'),'select','');
      category.required=true;
      category.dataset.category='';
      const add=new Option('+ Add new category','new');
      add.dataset.create='';
      category.add(add);
      fillMaterialCategories('',category);
      const custom=textField('New category name',60);
      custom.pattern='.*\\S.*';
      custom.parentElement.hidden=true;
      custom.disabled=true;
      fields.category=category;
      category.onchange=()=>{
        const adding=category.selectedOptions[0]===add;
        custom.parentElement.hidden=custom.disabled=!adding;
        fields.category=adding?custom:category;
        if(adding) custom.focus();
      };
      fields.unit=textField('Unit (pcs, box, roll…)',20);
      button(details,'Approve · Generate SKU with zero stock',()=>{
        const data={};
        for(const [k,f] of Object.entries(fields)){
          if(!f.reportValidity()) return;
          data[k]=f.value.trim();
        }
        data.category=materialCategories.get(categoryKey(data.category))||cleanCategory(data.category);
        decide('create',row,data,data.name);
      }).className='primary';
    }
  }
  async function decide(action,row,data,label){
    if(busy||!canAccess('management')||!confirm(action.toUpperCase()+' — '+label+'? This will not change the order or inventory quantities.')) return;
    busy=true;const owner=usuarioActual;
    ++epoch;
    try{
      const result=await rpc(action,row.id,data);
      if(owner!==usuarioActual) return;
      if(result.error) return alert(result.error.message);
      $('mr-status').textContent=result.data.sku?'Saved · '+result.data.sku:'Catalog entry rejected. Order unchanged.';
      if(action==='create') await cargarDatos();
    }finally{
      busy=false;
      if(owner===usuarioActual) refresh(true);
    }
  }
  async function refresh(draw=false){
    if(!canAccess('management')||busy||(!draw && panel.open)) return;
    const token=++epoch;
    // The dashboard may still be loading when a reviewer opens the queue.
    const [{data,error},products]=await Promise.all([
      rpc('list'),
      draw ? _supabase.from('productos').select('id,sku,nombre,categoria,stock_actual') : null
    ]);
    if(token!==epoch||!canAccess('management')) return;
    badge.textContent=error?'Review unavailable':'Material Review · '+data.length;
    badge.dataset.alert=error||data.length?'yes':'no';
    if(error){if(draw) $('mr-list').replaceChildren();$('mr-status').textContent='Could not retrieve materials. Please refresh.';return;}
    rows=data;
    if(draw){
      skuFields.clear();
      if(products.error){
        $('mr-status').textContent=catalog.length?'Catalog refresh failed. Showing the last loaded materials.':'Could not load SKUs. Click Refresh to retry.';
      }else{
        setCatalog(products.data);
        updateMaterialCategories(catalog);
      }
      render();
    }
  }
  function access(){
    ++epoch;
    badge.hidden=!canAccess('management');
    if(badge.hidden){
      panel.close();skuFields.clear();rows=[];$('mr-list').replaceChildren();$('mr-status').textContent='';
      if(!usuarioActual||!canAccess('etiquetas')){
        ++seq;clearTimeout(timer);failed=false;
        catalog=[];worker?.terminate();worker=null;input.value='';hints.replaceChildren();
      }
    }else{badge.textContent='Material Review';refresh();}
  }
  function openQueue(){
    if(busy || !canAccess('management')) return;
    if(!panel.open) panel.showModal();
    skuFields.clear();
    $('mr-list').replaceChildren();
    $('mr-status').textContent='';
    el($('mr-list'),'p','Loading materials…');
    refresh(true);
  }
  badge.onclick=openQueue;
  $('mr-close').onclick=()=>panel.close();
  $('mr-refresh').onclick=openQueue;
  setInterval(()=>{if(!document.hidden&&!panel.open)refresh();},45000);
  return {suggest,access,refresh,setCatalog};
})();
