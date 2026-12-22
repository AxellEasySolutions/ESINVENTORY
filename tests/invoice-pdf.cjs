const assert=require('node:assert/strict');
const {read}=require('../invoices/pdf.js');
const parse=require('../invoices/read.js');
const data=new Blob(['%PDF-test']);
let stopped=0,rendered=0,other=false;
const options={active:()=>true,register(){},progress(){},choose:(s,ocr)=>ocr??!!s,
 ocr:async()=>{rendered++;return '3 Pine 5.00 15.00\nSales Tax 2.89\nTotal 37.89'}};
const library=async()=>({Util:{transform:(_,x)=>x},OPS:{},getDocument:()=>({
 destroy:async()=>{stopped++},promise:Promise.resolve({numPages:2,getPage:async n=>({
  getViewport:()=>({width:400,height:700}),getOperatorList:async()=>({fnArray:[]}),
  render:()=>({promise:Promise.resolve()}),cleanup(){},
  getTextContent:async()=>({items:(n===1?[['Invoice # AB-1234',0,0],['Cement',30,16],['2',0,16],['10.00',100,16],['20.00',180,16]]:other?[['Invoice # AB-2222',0,0]]:[]).map(([str,x,y])=>({str,width:10,transform:[10,0,0,10,x,y]}))})
 })})})});
global.document={createElement:()=>({getContext(){}})};
(async()=>{
 const text=await read(data,options,library);
 const x=parse(text,[],[]);
 assert.deepEqual([x.number,x.items.length,x.tax,x.total,rendered],['AB-1234',2,289,3789,1]);
 other=true;
 await assert.rejects(read(data,options,library),/Different invoice/);
 await assert.rejects(read(new Blob(['invalid']),options,library),/valid PDF/);
 assert.equal(stopped,2);
 console.log('PDF grouping, mixed pages, multi-invoice rejection and cleanup passed');
})();
