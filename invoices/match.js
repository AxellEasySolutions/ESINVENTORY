// Keep the line printed by the supplier distinct from the selected catalog entry.
(function(root){
const words={BLK:'BLACK',WHT:'WHITE',CLR:'CLEAR',BRN:'BROWN',GRN:'GREEN',TRT:'TREATED',
  FBRGLS:'FIBERGLASS',FBGL:'FIBERGLASS',WD:'WOOD',HDL:'HANDLE',HNDL:'HANDLE',
  FURN:'FURNACE',FILT:'FILTER',LBS:'LB',POUND:'LB',POUNDS:'LB',PACK:'PK',PAK:'PK',
  FEET:'FT',FOOT:'FT',INCHES:'IN',INCH:'IN',GAUGE:'GA',GALV:'GALVANIZED'};
function norm(value){
 return String(value||'').toUpperCase().replace(/[’′]/g,"'").replace(/[”″]/g,'"')
 .replace(/\bMC{1,2}OY'?S\b/g,' ').replace(/\bT[\s-]*POST\b/g,'TPOST')
 .replace(/(\d+)\s*(?:'|FT)\s*(\d+)\s*(?:"|IN\b)/g,(_,f,i)=>(+f+i/12).toFixed(4)+' FT ')
 .replace(/(?:(\d+)[ -])?(\d+)\/([1-9]\d*)/g,(_,w,n,d)=>((+w||0)+n/d).toFixed(4))
 .replace(/(\d)#/g,'$1 LB ').replace(/'/g,' FT ').replace(/"/g,' IN ')
 .replace(/(\d)([A-Z])/g,'$1 $2').replace(/([A-Z])(\d)/g,'$1 $2')
 .match(/[A-Z]+|\d+(?:\.\d+)?/g)?.map(w=>words[w]||(/^\d/.test(w)?String(+w):w)).join(' ')||'';
}
const key=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const family=s=>/^MC{1,2}OYS(BUILDINGSUPPLY)?$/.test(key(s))?'MCCOYS':String(s||'').trim().toUpperCase();
const attrs=s=>s.split(' ').filter(w=>/^\d|^(BLACK|WHITE|CLEAR|GREEN|BROWN|RED|BLUE|GRAY|FT|IN|MIL|MM|LB|KG|OZ|PK|GA|GAL|TREATED)$/.test(w)).join('|');
function tokens(s){return new Set(s.split(' ').filter(w=>w.length>1&&!/^\d|^(FT|IN|LB|OZ|PK|MM|GA|MIL)$/.test(w)))}
function rank(item,catalog,memory=[],scores=[]){
 const raw=item.description||item.label,src=norm(raw),sku=key(item.supplierSku);
 if(!src)return {choices:[]};
 const a=tokens(src),prior=memory.filter(m=>sku?m.sku===sku:!m.sku&&norm(m.title)===src);
 const learned=prior.length===1?prior[0]:null;
 const ranked=catalog.map((p,i)=>{
   const name=norm(p.nombre),b=tokens(name);
   const hits=[...a].filter(w=>b.has(w)).length;
   const safe=attrs(name)===attrs(src);
   const saved=learned?.product===p.id,code=!!sku&&key(p.sku)===sku;
   const exact=name===src&&a.size>0;
   const score=(saved?5:0)+(code?3:0)+(exact?2:0)+2*hits/(a.size+b.size||1)
     +(safe ? .12:0)+Math.max(0,(scores[i]||0)-.78)*3;
   return {p,score,safe,exact,code,saved,hits,semantic:scores[i]||0};
 }).filter(x=>x.hits||x.saved||x.code||x.exact||x.semantic>.85).sort((a,b)=>b.score-a.score);
 const top=ranked[0],choices=ranked.slice(0,3);
 if(!top)return {choices};
 const unique=!ranked[1]||ranked[1].score<top.score-.01;
 const conflicting=ranked.slice(1).some(x=>x.code||x.saved||x.exact);
 const reason=top.saved&&norm(learned.title)===src&&learned.catalog===top.p.nombre?'Confirmed match':
   !prior.length&&top.safe&&(top.code||top.exact)?(top.code?'Exact SKU':'Exact name'):'';
 return {choices,auto:unique&&!conflicting&&reason?top.p.id:'',reason};
}
const api={norm,rank,family};
if(typeof module!=='undefined')module.exports=api;else root.invoiceMatch=api;
})(globalThis);
