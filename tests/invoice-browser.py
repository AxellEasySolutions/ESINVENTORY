from playwright.sync_api import sync_playwright
import base64
from pathlib import Path
with sync_playwright() as pw:
 b=pw.chromium.launch()
 page=b.new_page(viewport={'width':390,'height':840})
 page.on('pageerror',lambda e: print(e))
 page.route('https://test.invalid/',lambda r:r.fulfill(content_type='text/html',body='<div><form id="purchase-form"></form></div>'))
 page.goto('https://test.invalid/')
 page.evaluate("""() => {
 window.invoiceDriveConfig={clientId:'mock',pickerKey:'mock',projectNumber:'mock'};window.usuarioActual={accounting:true};window.canAccess=()=>true;
 window.directoryOptions=async()=>[{nombre_empresa:'West Hardware'}];
 window.cargarDatos=()=>{};window.calls=[];
 window.invoiceDrive={clear(){},init:async()=>{},connect:async()=>{},connected:()=>true,save:async()=>{calls.push('drive');return 'test_drive_id'}};
 window._supabase={from:()=>({select:()=>({order:async()=>({data:[{id:'1',nombre:'Pine',sku:'P123'},{id:'2',nombre:'Cement'}]})})}),
 rpc:async(n,x)=>{calls.push(x.p_check?'check':'post');return {data:{valid:true,recorded:2}}}};
 window.Tesseract={createWorker:async()=>({setParameters:async()=>{},terminate(){},recognize:async()=>({data:{text:'West Hardware\\nInvoice # AB-1002\\nDate: 12/21/2026\\nP123 Pine 2 10.00 20.00\\n3 Cement 5.00 15.00\\nTax 2.89\\nTotal 37.89\\nPaid'}})})}
 }""")
 page.route('https://cdn.jsdelivr.net/**',lambda r:r.fulfill(content_type='application/javascript',body=''))
 for f in ['read','scan']: page.add_script_tag(path='invoices/'+f+'.js')
 page.set_input_files('#iv-file',{'name':'test.png','mimeType':'image/png','buffer':base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')})
 page.locator('#iv-review').wait_for(timeout=3000)
 assert page.evaluate('calls')==[]
 assert page.locator('#iv-lines article').count()==2
 page.fill('[name=total]','99')
 assert page.locator('#iv-post').is_disabled()
 page.fill('[name=total]','37.89')
 page.click('#iv-post',timeout=2500)
 assert page.evaluate('calls')==['check','drive','post']
 assert page.locator('#iv-review').is_hidden()
 print('Mobile review, total gate and posting sequence passed')
 b.close()
