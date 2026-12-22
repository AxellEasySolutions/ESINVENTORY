// Detect blue pen strokes separately from black form rules and shadows.
(function(root){
 function rows(data,w,h){
   const ink=new Uint8Array(w*h),counts=new Uint32Array(h);
   for(let p=0;p<ink.length;p++){
     const i=p*4,r=data[i],g=data[i+1],b=data[i+2];
     if(b>48 && b-r>20 && b-g>12 && b>r*1.12 && b>g*1.06){
       ink[p]=1;counts[Math.floor(p/w)]++;
     }
   }
   const ranges=[],gap=Math.max(2,Math.round(w/260));
   for(let y=0;y<h;y++){
     if(counts[y]<Math.max(3,w*.003)||counts[y]>w*.5)continue;
     const last=ranges.at(-1);
     if(last && y-last[1]<=gap)last[1]=y;
     else ranges.push([y,y]);
   }
   const boxes=[];
   for(const [a,b] of ranges){
     const height=b-a+1;
     if(height<Math.max(5,w*.006)||height>w*.14)continue;
     let l=w,r=0,n=0;
     for(let y=a;y<=b;y++)for(let x=0;x<w;x++)if(ink[y*w+x]){n++;l=Math.min(x,l);r=Math.max(x,r)}
     if(r-l<height*1.2||n<height*2||n>(r-l)*height*.48)continue;
     const pad=Math.ceil(height*.22),left=Math.max(0,l-pad),top=Math.max(0,a-pad);
     boxes.push([left,top,Math.min(w,r+pad+1)-left,Math.min(h,b+pad+1)-top]);
   }
   return {boxes:boxes.slice(0,14),ink};
 }
 function parse(s){
   s=s.trim().replace(/[|]/g,' ').replace(/\s+/g,' ');
   const m=s.match(/^(\d{1,5})\s+([a-z][a-z .'/#-]{1,70}?)\s+\$[\s]*([0-9,]+(?:\.\d\d)?)$/i);
   if(!m||!Number(m[1])||/^(tax|total|date|invoice|amount|balance|paid|cash|subtotal)\b/i.test(m[2]))return null;
   const amount=Number(m[3].replace(/,/g,''));
   if(!Number.isFinite(amount)||amount<=0)return null;
   return {label:s,qty:Number(m[1]),unit:m[1]==='1'?amount:undefined,id:''};
 }
 const api={rows,parse};
 if(typeof module!=='undefined')module.exports=api;else root.invoiceInk=api;
})(globalThis);
