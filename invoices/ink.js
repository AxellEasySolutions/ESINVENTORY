// Detect blue pen strokes separately from black form rules and shadows.
(function(root){
 // Local brightness and colour contrast suppress shadows without removing thin pen strokes.
 function rows(data,w,h,mode='blue'){
   const ink=new Uint8Array(w*h),gray=new Uint8Array(w*h),s=w+1;
   const sums=new Uint32Array(s*(h+1)),counts=new Uint32Array(h);
   for(let y=0;y<h;y++){
     let sum=0;
     for(let x=0;x<w;x++){
       const p=y*w+x,i=4*p;
       gray[p]=(data[i]*77+data[i+1]*150+data[i+2]*29)>>8;
       sum+=gray[p];sums[(y+1)*s+x+1]=sums[y*s+x+1]+sum;
     }
   }
   const radius=Math.max(5,Math.round(w*.014));
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
     const a=Math.max(0,x-radius),b=Math.min(w,x+radius+1),c=Math.max(0,y-radius),f=Math.min(h,y+radius+1);
     const avg=(sums[f*s+b]-sums[f*s+a]-sums[c*s+b]+sums[c*s+a])/((b-a)*(f-c));
     const p=y*w+x,i=p*4,r=data[i],g=data[i+1],blue=data[i+2],contrast=avg-gray[p];
     if(avg<55)continue;
     const color=blue-(r+g)*.5;
     if(mode==='dark'?contrast>Math.max(13,avg*.105):
       blue>g+3&&blue>r+2&&((color>7&&contrast>6)||(color>22&&contrast>1))){
       ink[p]=1;counts[y]++;
     }
   }
   if(mode==='dark'){
     // Remove long straight form rules before grouping the strokes.
     for(let y=0;y<h;y++){
       let start=0;
       for(let x=0;x<=w;x++)if(x===w||!ink[y*w+x]){
         if(x-start>w*.23){ink.fill(0,y*w+start,y*w+x);counts[y]-=x-start}
         start=x+1;
       }
     }
     for(let x=0;x<w;x++){
       let start=0;
       for(let y=0;y<=h;y++)if(y===h||!ink[y*w+x]){
         if(y-start>h*.13)for(let j=start;j<y;j++){ink[j*w+x]=0;counts[j]--}
         start=y+1;
       }
     }
   }
   const ranges=[],gap=Math.max(1,Math.round(w/480));
   for(let y=0;y<h;y++){
     if(counts[y]<Math.max(2,w*.0025)||counts[y]>w*.6)continue;
     const last=ranges.at(-1);
     if(last&&y-last[1]<=gap)last[1]=y;
     else ranges.push([y,y]);
   }
   const boxes=[];
   function split(a,b){
     const height=b-a+1;
     if(height<Math.max(3,w*.004))return;
     if(height>Math.max(10,w*.065)){
       const margin=Math.ceil(height*.23);
       let best=a+margin;
       for(let y=best;y<=b-margin;y++)if(counts[y]<counts[best])best=y;
       if(counts[best]<Math.max(...counts.subarray(a,b+1))*.42){
         split(a,best);split(best+1,b);return;
       }
     }
     if(height>w*.15)return;
     let l=w,r=0,n=0;
     for(let y=a;y<=b;y++)for(let x=0;x<w;x++)if(ink[y*w+x]){n++;l=Math.min(x,l);r=Math.max(x,r)}
     if(r-l<height*1.2||n<height*2||n>(r-l+1)*height*.60)return;
     const pad=Math.ceil(height*.25),left=Math.max(0,l-pad),top=Math.max(0,a-pad);
     boxes.push([left,top,Math.min(w,r+pad+1)-left,Math.min(h,b+pad+1)-top]);
   }
   for(const [a,b] of ranges)split(a,b);
   return {boxes,ink};
 }
 // Get a well-padded line with local contrast. Keep a separate grayscale version for verification.
 function patch(data,w,h,rect,mask){
   const [x,y,width,height]=rect;
   const pad=Math.max(3,Math.round(height*.17)),W=width+2*pad,H=height+2*pad;
   const rgba=new Uint8ClampedArray(W*H*4).fill(255);
   let low=255,high=0;
   for(let j=0;j<height;j++)for(let i=0;i<width;i++){
     const p=(y+j)*w+x+i,idx=p*4,k=((j+pad)*W+i+pad)*4;
     const v=mask?(mask[p]?12:255):(data[idx]*77+data[idx+1]*150+data[idx+2]*29)>>8;
     low=Math.min(low,v);high=Math.max(high,v);rgba[k]=v;
   }
   for(let j=pad;j<height+pad;j++)for(let i=pad;i<width+pad;i++){
     const k=(j*W+i)*4;
     const v=mask?rgba[k]:255-(high-rgba[k])*255/Math.max(32,high-low);
     rgba[k]=rgba[k+1]=rgba[k+2]=v;
   }
   return {buffer:rgba.buffer,w:W,h:H};
 }
 function parse(s){
   s=s.trim().replace(/[|]/g,' ').replace(/\s+/g,' ');
   const m=s.match(/^(\d{1,5})\s+([a-z][a-z .'/#-]{1,70}?)\s+\$[\s]*([0-9,]+(?:\.\d\d)?)$/i);
   if(!m||!Number(m[1])||/^(tax|total|date|invoice|amount|balance|paid|cash|subtotal)\b/i.test(m[2]))return null;
   const amount=Number(m[3].replace(/,/g,''));
   if(!Number.isFinite(amount)||amount<=0)return null;
   return {label:s,qty:Number(m[1]),unit:m[1]==='1'?amount:undefined,id:''};
 }
 const api={rows,parse,patch};
 if(typeof module!=='undefined')module.exports=api;else root.invoiceInk=api;
})(globalThis);
