const assert=require('node:assert/strict'),ink=require('../invoices/ink.js');
const w=500,h=850,pixels=new Uint8ClampedArray(w*h*4).fill(255);
function paint(x,y,c){pixels.set(c,(y*w+x)*4)}
for(let y=20;y<h;y+=25)for(let x=0;x<w;x++)paint(x,y,[110,110,110]);
assert.deepEqual(ink.rows(pixels,w,h).boxes,[]);
for(const y of [100,185])for(let x=50;x<320;x++)for(let i=0;i<3;i++)paint(x,y+(x%14)+i,[60,77,140]);
assert.equal(ink.rows(pixels,w,h).boxes.length,2);
assert.equal(ink.parse('1 Bag cement $25.00').unit,25);
assert.equal(ink.parse('3 Bags cement $75').unit,undefined);
for(const s of ['KEEP THIS SLIP FOR REFERENCE','2 3 $45','4 total $55','1 bag $abc'])assert.equal(ink.parse(s),null);
console.log('Ink segmentation and draft safeguards passed');
const read=require('../invoices/read.js');
const catalog=[{nombre:'Cement',sku:'CMT01',id:'a'}];
const partial=read('2 Cement $20.00',catalog,[]);
assert.equal(partial.items.length,1);
assert.equal(partial.items[0].unit,undefined);
assert.equal(read('1 Cement $20.00',catalog,[]).items[0].unit,20);
assert.equal(read('1 Unknown $20.00',catalog,[]).items.length,0);
