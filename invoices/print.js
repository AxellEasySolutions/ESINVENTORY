// Shared by the browser and the offline OCR regression test.
(function(root){
function prepare(gray,w,h){
 const scale=Math.min(5,Math.max(1,Math.floor(3200/Math.max(w,h))));
 const X=new Uint32Array(w),Y=new Uint32Array(h);
 let white=0;
 for(let p=0;p<gray.length;p++){
   if(gray[p]>224)white++;
   if(gray[p]<231){X[p%w]++;Y[Math.floor(p/w)]++}
 }
 const paper=white>gray.length*.69;
 const vertical=[],horizontal=[];
 if(paper){
   X.forEach((v,i)=>{if(v>h*.17)vertical.push(i)});
   Y.forEach((v,i)=>{if(v>w*.66)horizontal.push(i)});
 }
 const grid=vertical.length>=6&&vertical.length<.10*w&&horizontal.length>=2&&horizontal.length<.08*h;
 const copy=gray.slice();
 if(grid){
   for(const x of vertical)for(let y=horizontal[0];y<h;y++)copy[y*w+x]=255;
   for(const y of horizontal)copy.fill(255,y*w,y*w+w);
 }
 const W=w*scale,H=h*scale,out=new Uint8ClampedArray(W*H);
 const gain=paper && scale>1?2.25:1.13;
 for(let y=0;y<H;y++){
   const sy=Math.max(0,(y+.5)/scale-.5),a=Math.floor(sy),b=Math.min(h-1,a+1),fy=sy-a;
   for(let x=0;x<W;x++){
     const sx=Math.max(0,(x+.5)/scale-.5),l=Math.floor(sx),r=Math.min(w-1,l+1),fx=sx-l;
     const top=copy[a*w+l]*(1-fx)+copy[a*w+r]*fx;
     const bot=copy[b*w+l]*(1-fx)+copy[b*w+r]*fx;
     out[y*W+x]=255-(255-top*(1-fy)-bot*fy)*gain;
   }
 }
 return {out,W,H,grid,scale};
}
if(typeof module!=='undefined')module.exports=prepare;else root.prepareInvoice=prepare;
})(globalThis);
