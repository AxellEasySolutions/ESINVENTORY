const assert=require('node:assert/strict');
global.window=global;global.usuarioActual={email:'test@example.org',accounting:true};global.canAccess=()=>true;
global.google={accounts:{oauth2:{initTokenClient(c){assert.equal(c.scope,'https://www.googleapis.com/auth/drive.file');return {requestAccessToken(){c.callback({access_token:'fixture',expires_in:3600})}}}}}};
require('../invoices/google.js');
const file=new Blob(['fixture'],{type:'image/jpeg'}),folder='1zpE3px4URfo-c7_LAdVKXWhNOxzLWRjv';
let uploaded=false;
global.fetch=async(url,o)=>{
 assert(url.startsWith('https://www.googleapis.com/'));assert.equal(o.headers.Authorization,'Bearer fixture');
 if(url.includes('/upload/')){
   const text=await o.body.text();if(o.body.type.includes('multipart')&&text.includes('application/pdf'))assert(text.includes('123.pdf'));assert(text.includes(folder)&&text.includes('fixture'));uploaded=true;
   return Response.json({id:'test_drive_id',parents:[folder],size:file.size});
 }
 if(url.includes('?q='))return Response.json({files:uploaded?[{id:'test_drive_id'}]:[]});
 return Response.json({capabilities:{canAddChildren:true}});
};
(async()=>{
 const doc={number:'123',vendor:'Hardware',digest:'a'.repeat(64),date:'2026-12-01'};
 await assert.rejects(invoiceDrive.save(file,doc));await invoiceDrive.connect();
 assert.equal(await invoiceDrive.save(file,doc),'test_drive_id');assert(uploaded);
 assert.equal(await invoiceDrive.save(file,doc),'test_drive_id');
 uploaded=false;assert.equal(await invoiceDrive.save(new Blob(['fixture'],{type:'application/pdf'}),doc),'test_drive_id');assert(uploaded);
 invoiceDrive.clear();await assert.rejects(invoiceDrive.save(file,doc));console.log('Drive simulation passed');
})();
