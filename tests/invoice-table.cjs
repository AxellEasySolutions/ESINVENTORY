const assert=require('node:assert/strict');
const parse=require('../invoices/table.js'),prep=require('../invoices/print.js');
const data=["MCCOY'S BUILDING SUPPLY","INVOICE 987654","INVOICE-CHARGE","Quantity Quantity UM Location Item Number Description Unit Price Disc Extended",
 '3 3 EA 012345 12345678 NEW TEST TOOL 3/EA 20.00 2.5 60.00 T',
 '1 1 EA 012346 34567890 SPARE 1/EBA 16.00 2.5 18.00 T',
 'Net Sales Taxable Tax % Tax Total','Wt: 12 | 78.00) 78.00| 8.25) 6.4!) 84.44'].join('\n');
const run=s=>parse(s,[{sku:'12345678',id:'test'}],[{nombre_empresa:'Mccoys'}]);
const result=run(data);
assert.equal(result.number,'987654');assert.equal(result.tax,644);
assert.equal(result.total,8444);assert.equal(result.payment,'Crédito');
assert.deepEqual(result.items.map(x=>[x.qty,x.unit,x.id]),[[3,20,'test'],[1,18,'']]);
assert.equal(run(data.replace('84.44','99.00')).items[1].unit,undefined);
assert.equal(run(data.replace('84.44','99.00')).tax,undefined);
assert.equal(run(data.replace('MCCOY','OTHER')),undefined);
const white=new Uint8Array(100*150).fill(255);
assert.equal(prep(white,100,150).grid,false);
console.log('Invoice table checks passed');
const unknown=run(data.replace("MCCOY'S BUILDING SUPPLY","").replace("Quantity Quantity","Ordered Shipped").replace("012345 12345678","01234512345678"));
assert.equal(unknown.total,8444);
assert.equal(unknown.store,undefined);
assert.equal(unknown.vendor,undefined);
