// Public browser identifiers only. Restrict the key to Picker and the GitHub Pages origin.
window.invoiceDriveConfig = {clientId:'',pickerKey:'',projectNumber:''};
window.invoiceDrive = (() => {
 const folder='1zpE3px4URfo-c7_LAdVKXWhNOxzLWRjv', scope='https://www.googleapis.com/auth/drive.file';
 const cfg=window.invoiceDriveConfig;
 let token='',expiry=0,ready=false,owner=null,loading;
 function clear(){token='';expiry=0;owner=null;ready=false}
 function live(){return Boolean(owner && owner===usuarioActual && Date.now()<expiry && canAccess('compras') && owner.accounting)}
 function load(src){return new Promise((resolve,reject)=>{
   const tag=document.createElement('script');tag.src=src;tag.onload=resolve;
   tag.onerror=()=>reject(Error('Unable to load Google sign-in.')); document.head.append(tag);
 })}
 function init(){
   if(!cfg.clientId||!cfg.pickerKey||!cfg.projectNumber)return Promise.reject(Error('Drive setup is pending. You can preview a scan, but cannot post it yet.'));
   if(!loading)loading=Promise.all([load('https://accounts.google.com/gsi/client'),load('https://apis.google.com/js/api.js')])
   .then(()=>new Promise((resolve,reject)=>gapi.load('picker',{callback:resolve,onerror:()=>reject(Error('Picker unavailable'))})));
   return loading;
 }
 async function api(path,opts={}){
   if(!live())throw Error('Connect Drive again.');
   const res=await fetch('https://www.googleapis.com/'+path,{...opts,headers:{Authorization:'Bearer '+token}});
   if(!live())throw Error('Session changed.');
   if(res.status===401)clear();
   if(!res.ok)throw Object.assign(Error('Drive request failed ('+res.status+'). Check folder access before retrying.'),{status:res.status});
   return res.json();
 }
 function pick(){
  return new Promise((resolve,reject)=>{
   const view=new google.picker.DocsView(google.picker.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setQuery('Purchase Invoices');
   new google.picker.PickerBuilder().addView(view).setTitle('Select Purchase Invoices in THE CROSS INVENTORY')
   .setAppId(cfg.projectNumber).setOAuthToken(token).setDeveloperKey(cfg.pickerKey)
   .setCallback(r=>{
     if(r.action==='picked')r.docs[0]?.id===folder?resolve():reject(Error('Please select the designated Purchase Invoices folder.'));
     if(r.action==='cancel')reject(Error('Drive connection canceled.'));
   }).build().setVisible(true);
  })
 }
 async function connect(){
   const user=usuarioActual;
   clear();
   const grant=await new Promise((resolve,reject)=>{
     const fail=()=>reject(Error('Google authorization canceled or unavailable.'));
     google.accounts.oauth2.initTokenClient({client_id:cfg.clientId,scope,include_granted_scopes:false,login_hint:user.email,
       callback:r=>r.access_token?resolve(r):fail(),error_callback:fail}).requestAccessToken({prompt:''});
   });
   if(user!==usuarioActual)throw Error('Sign in again.');
   owner=user;token=grant.access_token;expiry=Date.now()+grant.expires_in*1000-60000;
   const check=()=>api('drive/v3/files/'+folder+'?fields=id,trashed,capabilities(canAddChildren)');
   let f;
   try{f=await check()}catch(e){if(e.status!==404&&e.status!==403)throw e;await pick();f=await check()}
   if(f.trashed||!f.capabilities.canAddChildren)throw Error('This Google account cannot save invoices here.');
   ready=true;
 }
 async function save(file,doc){
   if(!ready||!live())throw Error('Connect Drive before confirming.');
   const query="'"+folder+"' in parents and trashed=false and appProperties has { key='invoiceHash' and value='"+doc.digest+"' }";
   const prior=await api('drive/v3/files?q='+encodeURIComponent(query)+'&fields=files(id)');
   if(prior.files?.length)return prior.files[0].id;
   const ext={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','image/heif':'heif'}[file.type];
   if(!ext)throw Error('Choose a PDF, JPG, PNG, WebP or supported HEIC file.');
   const meta={name:[doc.date,doc.vendor,doc.number].join(' - ').replace(/[/\\:*?"<>|]/g,'_')+'.'+ext,
    parents:[folder],appProperties:{invoiceHash:doc.digest}};
   const sep='invoice_'+crypto.randomUUID();
   const body=new Blob(['--'+sep+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(meta),
     '\r\n--'+sep+'\r\nContent-Type: '+file.type+'\r\n\r\n',file,'\r\n--'+sep+'--\r\n'],{type:'multipart/related; boundary='+sep});
   const uploaded=await api('upload/drive/v3/files?uploadType=multipart&fields=id,parents,size',{method:'POST',body});
   if(!uploaded.parents?.includes(folder)||Number(uploaded.size)!==file.size)throw Error('Upload not verified. Check Drive.');
   return uploaded.id;
 }
 return {init,connect,save,clear,connected:()=>ready&&live()};
})();
