// Answers use only the most recent application snapshots. The worker only proposes an intent.
function esAnswer(question, products, orders, intent='', now=new Date()){
  const norm=s=>String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const q=norm(question), es=/[¿ñáéíóú]|\b(que|cuanto[a-s]*|cuales|hay|del|de|en|dame|ver|mostrar|mostra|muestra|tenemos|quedan|valor|inventario|existencias|agotados?|faltan|materiales|productos|solicitudes|pedidos|pendientes|resumen|comprar|costo|reponer|minimo|mes|sin)\b/i.test(question);
  const t=(a,b)=>es?b:a;
  const unknown=t('Try inventory value, out of stock, below minimum, a SKU, or requests by creator.','Probá con valor del inventario, agotados, bajo mínimo, un SKU o solicitudes por creador.');
  const unavailable=t('Data unavailable. Refresh and try again.','Datos no disponibles. Actualizá e intentá de nuevo.');
  const has=re=>re.test(q);
  if(has(/\b(delete|add|edit|remove|create|change|update|approve|dispatch|elimina\w*|borra\w*|agrega\w*|crea|aproba\w*|modifica\w*|despacha\w*)\b/))
    return t('Read-only assistant. No changes made.','Asistente de solo lectura. No se hicieron cambios.');
  const orderQuery=has(/\b(requests?|orders?|solicitudes|solicitud|pedidos?|ordenes|orden|pendientes?|pending)\b/)||intent==='requests';
  if(has(/\b(last|previous|ayer|pasado|semana|week|yesterday|today|hoy|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|january|february|march|april|may|june|july|august|september|october|november|december|20\d\d)\b/)||(!orderQuery&&has(/\b(mes|month|days|dias)\b/)))
    return t('Available periods: current inventory, all loaded requests or this month’s requests.','Períodos disponibles: inventario actual, solicitudes cargadas o solicitudes de este mes.');
  if(orderQuery){
    if(!orders||orders.length>=1000)return unavailable;
    const month=has(/\b(mes|month)\b/);
    const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'2-digit'});
    const names=[...new Set(orders.map(r=>norm(r.created_by)).filter(Boolean))];
    const match=names.filter(n=>(' '+q+' ').includes(' '+n+' ')||(' '+q+' ').includes(' '+n.split(' ')[0]+' '));
    if(match.length>1)return t('Specify one creator.','Indicá un solo creador.');
    if(!match.length&&has(/\b(by|from|de|por|hizo|realizo|did|para) [a-z]/)&&!has(/\b(by creator|por creador|de materiales|de este mes)\b/))
      return t('Creator not identified. Use the registered name.','No identifiqué al creador. Usá el nombre registrado.');
    const status=has(/pendient|pending/)?'Pendiente':has(/cancel/)?'Cancelado':has(/complet/)?'Completado':'';
    const result=orders.filter(r=>(!status||r.estado===status)&&(!match.length||norm(r.created_by)===match[0])&&(!month||(!isNaN(Date.parse(r.fecha))&&fmt.format(new Date(r.fecha))===fmt.format(now))));
    const groups=new Map();
    for(const r of result){
      const key=String(r.created_by||'—').trim()+' · '+({Pendiente:t('Pending','Pendiente'),Cancelado:t('Canceled','Cancelada'),Completado:t('Completed','Completada')}[r.estado]||r.estado);
      groups.set(key,(groups.get(key)||0)+1);
    }
    return [result.length+' '+(result.length===1?t('loaded request','solicitud cargada'):t('loaded requests','solicitudes cargadas'))+' · '+(month?fmt.format(now)+' CT':t('all dates','todas las fechas'))+(match.length?' · '+match[0]:''),
      ...[...groups].map(([k,n])=>k+' — '+n),...result.slice(0,8).map(r=>[r.numero_orden,r.obra_destino].filter(Boolean).join(' · '))].join('\n');
  }
  if(!products||products.length>=1000)return unavailable;
  const stock=p=>Number(p.stock_actual),min=p=>Number(p.stock_minimo);
  const line=p=>p.sku+' · '+p.nombre+' — '+(p.stock_actual??'?')+' '+(p.unidad_medida||'')+' · min '+(p.stock_minimo??'?');
  const sku=products.filter(p=>p.sku&&(' '+q+' ').includes(' '+norm(p.sku)+' '));
  if(sku.length)return sku.map(line).join('\n');
  if(has(/\b[a-z]{2,6}\d{2,}\b/))return t('SKU not found.','SKU no encontrado.');
  const live=products.filter(p=>stock(p)>0);
  const missing=live.filter(p=>!(Number(p.costo_unitario)>0));
  const out=products.filter(p=>p.stock_actual!=null&&stock(p)<=0);
  const low=products.filter(p=>p.stock_actual!=null&&min(p)>0&&stock(p)<=min(p));
  function list(label,items){
    return [label+' · '+items.length,...items.slice(0,12).map(line),...(items.length>12?[t('First 12 shown. See Materials for the full catalog.','Se muestran los primeros 12. Consultá Materials para ver el catálogo.')]:[])].join('\n');
  }
  if(has(/sin costo|missing cost|without cost/))return list(t('In stock without positive cost','Con existencias sin costo positivo'),missing);
  if(has(/agotad|sin stock|sin existencia|out of stock|zero stock|stock cero|no stock|not in stock|no hay/)||intent==='out')return list(t('Out of stock','Agotados'),out);
  if(has(/minimum|minimo|replenish|reorder|restock|reponer|comprar|low stock|bajo stock/)||intent==='low')return list(t('At or below a configured positive minimum','En el mínimo configurado o por debajo (mínimo mayor que cero)'),low);
  if(has(/valor|vale|dinero|value|worth|valuation|cuanto cuesta el inventario/)||intent==='value'){
    const amount=live.reduce((sum,p)=>sum+(Number(p.costo_unitario)>0?Math.round(stock(p)*Number(p.costo_unitario)*100):0),0)/100;
    return t('Known inventory value','Valor conocido del inventario')+' · '+amount.toLocaleString('en-US',{style:'currency',currency:'USD'})+
      '\n'+(live.length-missing.length)+' / '+live.length+t(' in-stock SKUs with positive unit cost.',' SKU con existencias y costo unitario positivo.')+
      (missing.length?'\n'+t('Partial estimate. Excluded SKUs without cost: ','Estimación parcial. SKU excluidos por falta de costo: ')+missing.length:'');
  }
  const terms=q.split(' ').filter(w=>w.length>1&&!/^(how|many|much|stock|of|do|we|have|in|the|show|me|cuantos?|cuantas?|hay|tenemos|de|del|en|el|la|quedan|existencias|disponibles|buscar|find|for|available)$/.test(w));
  const found=terms.length?products.filter(p=>terms.every(w=>norm(p.nombre).includes(w))):[];
  if(found.length)return list(t('Name matches','Coincidencias por nombre'),found);
  if(has(/inventory|inventario|summary|resumen|productos|products|catalog|materiales|materials/)||intent==='summary')
    return [t('Loaded SKUs','SKU cargados')+' · '+products.length,t('In stock','Con existencias')+' · '+live.length,t('Out of stock','Agotados')+' · '+out.length,t('At or below minimum (>0)','En el mínimo o por debajo (>0)')+' · '+low.length].join('\n');
  return unknown;
}

if(typeof module!=='undefined'&&module.exports)module.exports=esAnswer;

if(typeof document!=='undefined')window.esAssistant=(()=>{
  const host=document.createElement('div');
  document.body.append(host);
  const ui=host.attachShadow({mode:'open'});
  ui.innerHTML=`<style>
  *{box-sizing:border-box;font:14px/1.45 system-ui,sans-serif}
  [hidden]{display:none!important}
  button{cursor:pointer;background:#e6f3f1;color:#105750;border:0;border-radius:9px;padding:8px 12px;font-weight:600}
  button:disabled{opacity:.55;cursor:wait}
  #launch,form button{background:#075c56;color:white}
  #launch{position:fixed;bottom:18px;right:20px;z-index:145;padding:12px 17px;border-radius:24px;box-shadow:0 3px 16px #142a3940}
  dialog{width:min(480px,96vw);height:min(680px,90dvh);max-width:96vw;max-height:92dvh;margin:auto 2vw 3vh auto;padding:0;border:0;border-radius:18px;box-shadow:0 14px 55px #0c263347;color:#143444;background:#f5f8fa}
  dialog[open]{display:flex;flex-direction:column}dialog::backdrop{background:#10263450}
  header,footer,form,nav{display:flex;gap:7px;align-items:center;padding:12px 15px;background:white;flex-wrap:wrap}
  header{background:#103344;color:white}strong{font-weight:700;font-size:17px;margin-right:auto}
  small,#status{font-size:12px}footer{padding-top:0;color:#365760}footer button,nav button{font-size:12px}
  main{flex:1;min-height:72px;overflow:auto;padding:14px}
  p{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 12px;padding:12px;background:white;border-radius:12px;width:fit-content;max-width:94%}
  .ask{margin-left:auto;background:#165753;color:white}
  input{flex:1;min-width:0;border:1px solid #9eb6bf;border-radius:8px;padding:10px;font-size:16px}
  @media(max-width:700px){#launch{bottom:70px;right:12px}dialog{margin:auto}}
  @media(max-height:510px){nav,footer{display:none}}
  </style>
  <button id="launch" hidden>✦ ES Intelligence</button>
  <dialog aria-label="ES Intelligence"><header><strong>ES Intelligence</strong><button id="clear">Clear</button><button id="close">Close</button></header>
  <nav><button>Inventory value</button><button>Out of stock</button><button>At or below minimum</button><button>Requests this month</button></nav>
  <main role="log" aria-live="polite"></main>
  <form><input aria-label="Question" maxlength="300" required autocomplete="off" placeholder="Ask in English or Spanish…"><button>Ask</button></form>
  <footer><small id="date"></small><button id="ai">Enable local AI</button><span id="status" role="status"></span></footer></dialog>`;
  const $=sel=>ui.querySelector(sel), log=$('main'), launch=$('#launch'), panel=$('dialog'), box=$('input'), status=$('#status');
  let products=null,orders=null,pt='',ot='',worker=null,ready=false,waiting='',epoch=0,last='',timeout;
  const allowed=()=>!!usuarioActual&&canAccess('management');
  const stamp=()=>new Date().toLocaleTimeString();
  function dates(){$('#date').textContent='Read only · Materials '+(pt||'—')+' · Requests '+(ot||'—');}
  function say(text,ask=false){
    const p=document.createElement('p');p.textContent=text;
    if(ask)p.className='ask';
    log.append(p);log.scrollTop=log.scrollHeight;
  }
  function clear(){
    last='';box.value='';log.replaceChildren();
    say('Ask about current stock, recorded costs or requests by creator. Try “¿Cuántas solicitudes hizo George este mes?”');
  }
  function stop(message='Standard search'){
    clearTimeout(timeout);worker?.terminate();worker=null;ready=false;waiting='';
    $('#ai').textContent='Enable local AI';status.textContent=message;
  }
  function access(){
    ++epoch;
    launch.hidden=!allowed();
    if(launch.hidden){
      panel.close();products=orders=null;pt=ot='';stop();clear();dates();
    }
  }
  function snapshot(kind,rows){
    if(!allowed())return;
    if(kind==='products'){products=rows;pt=rows?stamp():'';}
    else{orders=rows;ot=rows?stamp():'';}
    dates();
  }
  launch.onclick=async()=>{
    if(!allowed())return;
    const token=++epoch;
    launch.disabled=true;
    try{
      const {data,error}=await permissionsRPC('self');
      if(token!==epoch||!allowed())return;
      if(error||!data?.superadmin)throw Error();
      if(!log.children.length)clear();
      dates();panel.showModal();box.focus();
    }catch{if(token===epoch)alert('Unable to verify SuperAdmin access. Please sign in again.');}
    finally{launch.disabled=false;}
  };
  $('#close').onclick=()=>panel.close();
  $('#clear').onclick=()=>{if(waiting)stop();clear();};
  function answer(question,intent=''){
    if(!allowed())return;
    const result=esAnswer(question,canAccess('inventario')?products:null,canAccess('etiquetas')?orders:null,intent);
    if(!intent&&ready&&/^(Try inventory|Probá con)/.test(result)){
      waiting=question;status.textContent='Interpreting locally…';
      timeout=setTimeout(()=>{stop('AI timed out.');say(result);},25000);
      worker.postMessage({question});return;
    }
    say(result);
  }
  function ask(raw){
    if(!allowed()||waiting||!raw.trim())return;
    say(raw,true);box.value='';
    let question=raw.trim();
    if(/^(y |¿y |and |what about )/i.test(question)&&/request|solicitud|pedido/i.test(last)){
      question=(/request/i.test(last)?'Requests ':'Solicitudes ')+question.replace(/^(¿?y |and |what about )/i,'')+(/este mes|this month/i.test(last)?(/request/i.test(last)?' this month':' este mes'):'');
    }
    last=question;answer(question);
  }
  $('form').onsubmit=e=>{e.preventDefault();ask(box.value);};
  ui.querySelectorAll('nav button').forEach(b=>b.onclick=()=>ask(b.textContent));
  $('#ai').onclick=()=>{
    if(!allowed())return;
    if(worker)return stop();
    if(!navigator.gpu)return stop('WebGPU unavailable. Standard search active.');
    if(!confirm('Download Qwen 1.5B to this browser? Allow 1–2 GB of data and free disk space. AI helps interpret unfamiliar wording. Standard search works without this download.'))return;
    const fail=()=>{const q=waiting;stop('AI unavailable. Standard search active.');if(q)answer(q);};
    try{
      const current=worker=new Worker('intelligence-worker.js?v=1',{type:'module'});
      status.textContent='Loading…';$('#ai').textContent='Cancel AI';
      current.onerror=()=>{if(current===worker)fail();};
      current.onmessage=({data})=>{
        if(worker!==current||!allowed())return;
        if(data.error)return fail();
        if(data.progress!=null){status.textContent='Loading '+data.progress+'%';return;}
        if(data.ready){ready=true;$('#ai').textContent='Disable AI';status.textContent='Local AI ready';return;}
        if(!waiting)return;
        clearTimeout(timeout);const q=waiting;waiting='';status.textContent='Local AI ready';
        if(['summary','low','out','value','requests'].includes(data.intent)){
          say('AI · '+data.intent);answer(q,data.intent);
        }else answer(q,'unknown');
      };
      current.postMessage({start:true});
    }catch{fail();}
  };
  return {access,snapshot};
})();
