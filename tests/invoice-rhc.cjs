const assert=require('node:assert/strict'),parse=require('../invoices/rhc');
const vendors=[{nombre_empresa:'Casa Rodriguez Tile'},{nombre_empresa:'Rodriguez Home Center'}];
const sample=[
 'INVOICE','3/1/2026','123456','CREDIT 30 Days',
 'QTY ITEM CODE ITEM DESCRIPTION UNIT PRICE U/M AMOUNT',
 '2 GL001 BLUE TILE 12X12 10.50 15.00 BOX 30.00T','SF',
 '1 DELIVERY TO CURB 10.00 EA 10.00T',
 'Special orders are NOT REFUNDABLE','Terms $40.00','restocking fee $3.30','$43.30',
 'Payments/Credits $30.00','Balance Due $13.30'
].join('\n');
const x=parse(sample,vendors);
assert.equal(x.items.length,1);assert.equal(x.items[0].description,'BLUE TILE 12X12 10.50 SF');
assert.deepEqual([x.number,x.date,x.vendor,x.payment,x.items[0].unit,x.fees,x.tax,x.total],
 ['123456','2026-03-01','Rodriguez Home Center','Crédito',15,1000,330,4330]);
assert(x.blocked);
const legacy='4/2/2026\n123457\nQUAN... ITEM DESCRIPTION RATE AMOUNT\n4 G22 WHITE GROUT 25 LB 5.00 20.00T\n$20.00\nANTES DE INSTALACION\n$1.65\n$21.65\nSpecial orders are NOT REFUNDABLE';
const y=parse(legacy,vendors);
assert.equal(y.total,2165);assert.equal(y.items[0].qty,4);assert(!y.blocked);
assert.throws(()=>parse(sample+'\n'+legacy),/Different invoice/);
assert(parse(sample.replace('INVOICE','CREDIT MEMO')).blocked);
assert(parse(legacy.replace('5.00','6.00')).blocked);
assert.equal(parse(legacy.replace('ANTES DE INSTALACION','OTHER SUPPLIER')),undefined);
console.log('Both RHC layouts, freight, tax, credits, multiple documents and vendor checks passed');
