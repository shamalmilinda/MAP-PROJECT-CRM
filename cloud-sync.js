/* Google Sheets cloud storage for MAP PROJECT CRM (no private credentials in repository). */
(() => {
  'use strict';
  const config = window.MAP_CLOUD_CONFIG || {};
  const scope = 'https://www.googleapis.com/auth/spreadsheets';
  const fields = ['id','name','category','location','phone','map','website','social','service','status','followup','quote','paid','notes','created'];
  const header = [...fields,'revision','updatedAt','deleted'];
  const settingHeader = ['overallTarget','dailyTarget','revision'];
  const projectFields = ['id','clientId','clientName','name','service','status','start','deadline','progress','price','advance','files','notes','created'];
  const projectHeader = [...projectFields,'revision','updatedAt','deleted'];
  const projectCols = 'Q';
  const projectStatuses = ['Pending','In Progress','On Hold','Under Review','Completed','Delivered','Cancelled'];
  const cols = 'R';
  let token = '', expires = 0, tokenClient, pending = null;
  const uid = () => crypto.randomUUID();
  const valid = () => !!token && Date.now() < expires;
  function configured() {
    return /^[\w-]+\.apps\.googleusercontent\.com$/.test(config.clientId || '') &&
      !config.clientId.startsWith('PASTE_') && /^[\w-]{15,}$/.test(config.spreadsheetId || '') &&
      !config.spreadsheetId.startsWith('PASTE_');
  }
  async function request(path, method='GET', body) {
    if (!valid()) throw new Error('Google session has expired. Connect Google again.');
    const response = await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+ encodeURIComponent(config.spreadsheetId)+path,{
      method, headers:{Authorization:'Bearer '+token, ...(body ? {'Content-Type':'application/json'} : {})},
      cache:'no-store', ...(body ? {body:JSON.stringify(body)} : {})
    });
    if (response.status===401) { token='';expires=0;throw new Error('Google session expired. Connect Google again.'); }
    const result=await response.json();
    if(!response.ok) throw new Error(result.error?.message || 'Google Sheets request failed ('+response.status+').');
    return result;
  }
  const range = a => '/values/'+encodeURIComponent(a);
  const get = a => request(range(a)+'?valueRenderOption=UNFORMATTED_VALUE').then(x=>x.values||[]);
  const put = (a, values) => request(range(a)+'?valueInputOption=RAW','PUT',{range:a,majorDimension:'ROWS',values});
  const append = values => request(range('Clients!A:'+cols)+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS','POST',{majorDimension:'ROWS',values});
  function checkHeader(actual, expected, tab) {
    if(expected.some((x,i)=>actual[i]!==x)) throw new Error(tab+' has unexpected headers. Use a new blank tab for this CRM.');
  }
  async function initialize() {
    const meta=await request('?fields=sheets(properties(title,sheetId))');
    const names=new Set(meta.sheets.map(s=>s.properties.title));
    const needed=['Clients','Settings','Projects'].filter(n=>!names.has(n));
    if(needed.length) {
      try { await request(':batchUpdate','POST',{requests:needed.map(title=>({addSheet:{properties:{title,gridProperties:{frozenRowCount:1}}}}))}); }
      catch(err){const latest=await request('?fields=sheets(properties(title,sheetId))');if(!needed.every(n=>latest.sheets.some(s=>s.properties.title===n)))throw err;}
    }
    const c=await get('Clients!A1:'+cols+'1');
    if(!c.length) {
      const existing=await get('Clients!A:'+cols);
      if(existing.length)throw new Error('Clients tab has existing data. Use a new blank tab.');
      await put('Clients!A1:'+cols+'1',[header]);
    } else checkHeader(c[0],header,'Clients');
    const s=await get('Settings!A1:C1');
    if(!s.length) {
      const existing=await get('Settings!A:C');
      if(existing.length)throw new Error('Settings tab has existing data. Use a new blank tab.');
      await put('Settings!A1:C2',[settingHeader,[100,5,uid()]]);
    } else checkHeader(s[0],settingHeader,'Settings');
    const pr=await get('Projects!A1:'+projectCols+'1');
    if(!pr.length){
      const existing=await get('Projects!A:'+projectCols);
      if(existing.length)throw new Error('Projects tab contains data without the CRM headers. No data was overwritten.');
      await put('Projects!A1:'+projectCols+'1',[projectHeader]);
    }else checkHeader(pr[0],projectHeader,'Projects');
  }
  function clean(c) {
    const out={};
    for (const k of fields) out[k]=['quote','paid'].includes(k)?Number(c[k]||0):String(c[k]??'');
    if(!out.id||!out.name.trim()||!Number.isFinite(out.quote)||out.quote<0||!Number.isFinite(out.paid)||out.paid<0) throw new Error('Invalid client record.');
    return out;
  }
  function parseRows(values) {
    if(!values.length)throw new Error('Clients sheet is empty.');
    checkHeader(values[0],header,'Clients');
    const result=[],seen=new Set();
    values.slice(1).forEach((row,i) => {
      if(!row.some(x=>x!==''&&x!==null&&x!==undefined))return;
      const data=clean(Object.fromEntries(fields.map((k,j)=>[k,row[j]??''])));
      if(seen.has(data.id))throw new Error('Duplicate client IDs in sheet. Resolve before editing.');
      seen.add(data.id);
      result.push({...data,_rev:String(row[15]||''),_updated:String(row[16]||''),_deleted:row[17]===true||String(row[17]).toLowerCase()==='true',_row:i+2});
    });
    return result;
  }
  async function records(){return parseRows(await get('Clients!A:'+cols))}
  async function read() {
    const [all,s,projects]=await Promise.all([records(),get('Settings!A1:C2'),projectRecords()]);
    checkHeader(s[0]||[],settingHeader,'Settings');
    const r=s[1]||[];
    return {clients:all.filter(c=>!c._deleted),projects:projects.filter(p=>!p._deleted),target:Math.max(1,Math.min(100000,Number(r[0])||100)),daily:Math.max(1,Math.min(10000,Number(r[1])||5)),_settingsRev:String(r[2]||'')};
  }
  const rowFor=(c,deleted=false)=>{const data=clean(c);return [...fields.map(k=>data[k]),uid(),new Date().toISOString(),deleted];};
  const signature=c=>JSON.stringify(fields.map(k=>clean(c)[k]));
  async function saveClient(next,original) {
    const data=clean(next),all=await records(),found=all.find(c=>c.id===data.id);
    if(!original) {
      if(found) {
        if(!found._deleted&&signature(found)===signature(data))return;
        throw new Error('This client ID already exists. Refresh or open the existing record.');
      }
      await append([rowFor(data)]);return;
    }
    if(!found||found._deleted)throw new Error('Client was deleted on another device. Close the form and refresh.');
    if(found._rev!==original._rev||signature(found)!==signature(original)) {
      if(signature(found)===signature(data))return;
      throw new Error('This client changed on another device. Close the form, refresh and reopen before editing.');
    }
    await put('Clients!A'+found._row+':'+cols+found._row,[rowFor(data)]);
  }
  async function remove(original) {
    const found=(await records()).find(c=>c.id===original.id);
    if(!found||found._deleted)return;
    if(found._rev!==original._rev||signature(found)!==signature(original))throw new Error('Client changed on another device. Refresh and try again.');
    await put('Clients!A'+found._row+':'+cols+found._row,[rowFor(found,true)]);
  }
  async function saveSettings(target,daily,originalRev) {
    if(!Number.isInteger(target)||target<1||target>100000||!Number.isInteger(daily)||daily<1||daily>10000)throw new Error('Invalid targets.');
    const current=await get('Settings!A1:C2');
    checkHeader(current[0]||[],settingHeader,'Settings');
    if(String(current[1]?.[2]||'')!==originalRev)throw new Error('Settings changed on another device. Refresh and try again.');
    await put('Settings!A2:C2',[[target,daily,uid()]]);
  }
  async function importMissing(clients) {
    const all=await records(),known=new Set(all.map(c=>c.id)),pending=[];
    for(const c of clients){const data=clean(c);if(!known.has(data.id)){pending.push(rowFor(data));known.add(data.id);}}
    for(let i=0;i<pending.length;i+=100)await append(pending.slice(i,i+100));
    return {added:pending.length,skipped:clients.length-pending.length};
  }
  // Projects use a separate sheet: existing Clients and Settings schema remain unchanged.
  function cleanProject(input) {
    const p={};
    for(const k of projectFields)p[k]=['progress','price','advance'].includes(k)?Number(input[k]||0):String(input[k]??'');
    if(!p.id||!p.clientId||!p.name.trim()||!projectStatuses.includes(p.status))throw new Error('Invalid project ID, name or status.');
    if(!Number.isInteger(p.progress)||p.progress<0||p.progress>100||!Number.isFinite(p.price)||p.price<0||!Number.isFinite(p.advance)||p.advance<0)throw new Error('Invalid project progress or payment.');
    for(const k of ['start','deadline'])if(p[k]&&!/^\d{4}-\d{2}-\d{2}$/.test(p[k]))throw new Error('Project dates must be YYYY-MM-DD.');
    if(p.start&&p.deadline&&p.deadline<p.start)throw new Error('Deadline cannot be before the start date.');
    if(['Completed','Delivered'].includes(p.status))p.progress=100;
    return p;
  }
  function parseProjects(rows){
    if(!rows.length)throw new Error('Projects sheet is empty.');
    checkHeader(rows[0],projectHeader,'Projects');
    const seen=new Set(),out=[];
    rows.slice(1).forEach((row,i)=>{
      if(!row.some(v=>v!==''&&v!==null&&v!==undefined))return;
      const p=cleanProject(Object.fromEntries(projectFields.map((k,j)=>[k,row[j]??''])));
      if(seen.has(p.id))throw new Error('Duplicate project IDs in Projects sheet.');
      seen.add(p.id);
      out.push({...p,_rev:String(row[14]||''),_updated:String(row[15]||''),_deleted:row[16]===true||String(row[16]).toLowerCase()==='true',_row:i+2});
    });
    return out;
  }
  const projectRecords=async()=>parseProjects(await get('Projects!A:'+projectCols));
  const projectRow=(p,deleted=false)=>{const data=cleanProject(p);return [...projectFields.map(k=>data[k]),uid(),new Date().toISOString(),deleted]};
  const projectSignature=p=>JSON.stringify(projectFields.map(k=>cleanProject(p)[k]));
  const appendProjects=values=>request(range('Projects!A:'+projectCols)+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS','POST',{majorDimension:'ROWS',values});
  async function saveProject(next,original){
    const p=cleanProject(next),all=await projectRecords(),found=all.find(x=>x.id===p.id);
    if(!original){
      if(found){if(!found._deleted&&projectSignature(found)===projectSignature(p))return;throw new Error('Project ID already exists. Refresh first.');}
      const client=(await records()).find(c=>c.id===p.clientId);
      if(!client||client._deleted||!['Confirmed','Completed'].includes(client.status))throw new Error('Confirm the client before creating a project.');
      p.clientName=client.name;
      await appendProjects([projectRow(p)]);return;
    }
    if(!found||found._deleted)throw new Error('Project was removed on another device. Refresh first.');
    if(p.clientId!==found.clientId)throw new Error('An existing project cannot be reassigned.');
    if(found._rev!==original._rev||projectSignature(found)!==projectSignature(original)){
      if(projectSignature(found)===projectSignature(p))return;
      throw new Error('Project changed on another device. Close the form, sync and reopen it.');
    }
    await put('Projects!A'+found._row+':'+projectCols+found._row,[projectRow(p)]);
  }
  async function removeProject(original){
    const found=(await projectRecords()).find(p=>p.id===original.id);
    if(!found||found._deleted)return;
    if(found._rev!==original._rev||projectSignature(found)!==projectSignature(original))throw new Error('Project changed on another device. Refresh and try again.');
    await put('Projects!A'+found._row+':'+projectCols+found._row,[projectRow(found,true)]);
  }
  async function importProjects(projects){
    if(!Array.isArray(projects))throw new Error('Invalid projects backup.');
    const data=projects.map(cleanProject),known=new Set((await projectRecords()).map(p=>p.id)),pending=[];
    for(const p of data)if(!known.has(p.id)){pending.push(projectRow(p));known.add(p.id);}
    for(let i=0;i<pending.length;i+=100)await appendProjects(pending.slice(i,i+100));
    return {added:pending.length,skipped:projects.length-pending.length};
  }
  // Portal access lives in a separate private tab; plaintext codes never enter Sheets.
  const portalHeader=['clientId','codeHash','expiresAt','active','updatedAt'];
  async function portalRecords(){
    const meta=await request('?fields=sheets(properties(title,sheetId))');
    if(!meta.sheets.some(s=>s.properties.title==='PortalAccess')){
      try{await request(':batchUpdate','POST',{requests:[{addSheet:{properties:{title:'PortalAccess',gridProperties:{frozenRowCount:1}}}}]});}
      catch(e){const latest=await request('?fields=sheets(properties(title))');if(!latest.sheets.some(s=>s.properties.title==='PortalAccess'))throw e;}
    }
    let rows=await get('PortalAccess!A:E');
    if(!rows.length){await put('PortalAccess!A1:E1',[portalHeader]);rows=[portalHeader];}
    checkHeader(rows[0],portalHeader,'PortalAccess');
    const seen=new Set(),out=[];
    rows.slice(1).forEach((r,i)=>{
      if(!r.some(v=>v!==''&&v!==null&&v!==undefined))return;
      const id=String(r[0]||'');
      if(!id||seen.has(id))throw new Error('Invalid or duplicate client ID in PortalAccess. Resolve the sheet before proceeding.');
      seen.add(id);out.push({id,hash:String(r[1]||''),expiresAt:Number(r[2]||0),active:r[3]===true||String(r[3]).toLowerCase()==='true',row:i+2});
    });
    return out;
  }
  const portalAppend=values=>request(range('PortalAccess!A:E')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS','POST',{majorDimension:'ROWS',values});
  async function portalInfo(id){
    const r=(await portalRecords()).find(r=>r.id===id);
    return {active:!!r?.active&&r.expiresAt>Date.now(),expiresAt:r?.expiresAt||0};
  }
  const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  async function portalGrant(id){
    const c=(await records()).find(x=>x.id===id);
    if(!c||c._deleted||!['Confirmed','Completed'].includes(c.status))throw new Error('Only active confirmed clients can receive portal access.');
    const existing=(await portalRecords()).find(x=>x.id===id);
    const code=hex(crypto.getRandomValues(new Uint8Array(32)));
    const hash=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code))));
    const expiresAt=Date.now()+30*24*60*60*1000;
    const row=[id,hash,expiresAt,true,new Date().toISOString()];
    if(existing)await put('PortalAccess!A'+existing.row+':E'+existing.row,[row]);
    else await portalAppend([row]);
    // Check for races or unexpected duplicate records before returning a code.
    const check=(await portalRecords()).find(x=>x.id===id);
    if(!check||check.hash!==hash||!check.active)throw new Error('Access changed on another device. Please generate a new code.');
    return {code,expiresAt};
  }
  async function portalRevoke(id){
    const r=(await portalRecords()).find(x=>x.id===id);
    if(r)await put('PortalAccess!A'+r.row+':E'+r.row,[[id,'',0,false,new Date().toISOString()]]);
  }
  function portalUrl(){
    try{const u=new URL(config.portalUrl);return u.protocol==='https:'&&u.hostname==='script.google.com'&&/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname)&&!u.search&&!u.hash?u.href:'';}catch{return '';}
  }
  // Per-project delivery, separate from existing Projects and internal file URLs.
  const deliveryHeader=['projectId','driveUrl','notice','releasedAt','expiresAt','enabled','revision'];
  const defaultDeliveryNotice='Please download your project files within {hours} hours of release. Download access through this portal will automatically expire after that period.';
  const legacyDeliveryNotice=defaultDeliveryNotice.replace('{hours}','48');
  const deliveryHourMs=60*60*1000;
  const deliveryHours=(r)=>{const h=(r.expiresAt-r.releasedAt)/deliveryHourMs;return Number.isInteger(h)&&h>=1&&h<=720?h:48;};
  function validDriveUrl(value){
    return /^https:\/\/drive\.google\.com\/(?:file\/d\/[A-Za-z0-9_-]+(?:\/view)?|drive\/(?:u\/\d+\/)?folders\/[A-Za-z0-9_-]+|open\?id=[A-Za-z0-9_-]+)(?:[?&][A-Za-z0-9_%-]+=[A-Za-z0-9_.%~-]+(?:&[A-Za-z0-9_%-]+=[A-Za-z0-9_.%~-]+)*)?$/.test(value);
  }
  async function deliveryRecords(){
    const meta=await request('?fields=sheets(properties(title))');
    if(!meta.sheets.some(s=>s.properties.title==='Deliveries')){
      try{await request(':batchUpdate','POST',{requests:[{addSheet:{properties:{title:'Deliveries',gridProperties:{frozenRowCount:1}}}}]});}
      catch(e){const latest=await request('?fields=sheets(properties(title))');if(!latest.sheets.some(s=>s.properties.title==='Deliveries'))throw e;}
    }
    let rows=await get('Deliveries!A:G');
    if(!rows.length){await put('Deliveries!A1:G1',[deliveryHeader]);rows=[deliveryHeader];}
    checkHeader(rows[0],deliveryHeader,'Deliveries');
    const seen=new Set(),out=[];
    rows.slice(1).forEach((r,i)=>{
      if(!r.some(v=>v!==''&&v!==null&&v!==undefined))return;
      const projectId=String(r[0]||'');
      if(!projectId||seen.has(projectId))throw new Error('Duplicate or invalid project ID in Deliveries. Resolve before editing.');
      seen.add(projectId);
      out.push({projectId,url:String(r[1]||''),notice:String(r[2]||''),releasedAt:Number(r[3]||0),expiresAt:Number(r[4]||0),enabled:r[5]===true||String(r[5]).toLowerCase()==='true',revision:String(r[6]||''),row:i+2});
    });
    return out;
  }
  const blankDelivery=id=>({projectId:id,url:'',notice:defaultDeliveryNotice,releasedAt:0,expiresAt:0,enabled:false,revision:''});
  async function deliveryInfo(id){const r=(await deliveryRecords()).find(r=>r.projectId===id)||blankDelivery(id);return {...r,notice:r.notice===legacyDeliveryNotice?defaultDeliveryNotice:r.notice,hours:deliveryHours(r)};}
  async function saveDelivery(id,input,original,action){
    if(!['save','release','disable'].includes(action))throw new Error('Invalid delivery action.');
    const p=(await projectRecords()).find(p=>p.id===id);
    if(!p||p._deleted)throw new Error('Project no longer exists.');
    if(action==='release'){
      const c=(await records()).find(c=>c.id===p.clientId);
      if(!c||c._deleted||!['Confirmed','Completed'].includes(c.status)||!['Completed','Delivered'].includes(p.status))throw new Error('Confirm the client and complete the project before releasing files.');
    }
    const current=await deliveryInfo(id);
    if(current.revision!==original.revision)throw new Error('Delivery changed on another device. Close and reopen the dialog.');
    let url=String(input.url||'').trim(),notice=String(input.notice??'').trim();
    if(url.length>2048||(url&&!validDriveUrl(url)))throw new Error('Use a valid HTTPS Google Drive file or folder link.');
    if(notice.length>500)throw new Error('Notice must be at most 500 characters.');
    if(action==='release'&&!url)throw new Error('Enter a Google Drive link first.');
    const hours=Number(input.hours??current.hours??48);
    if(action==='release'&&(!Number.isInteger(hours)||hours<1||hours>720))throw new Error('Choose a whole number from 1 to 720 hours.');
    let releasedAt=current.releasedAt,expiresAt=current.expiresAt,enabled=current.enabled;
    if(action==='release'){releasedAt=Date.now();expiresAt=releasedAt+hours*deliveryHourMs;enabled=true;}
    else if(action==='disable'||url!==current.url||!url){enabled=false;}
    const revision=uid(),row=[id,url,notice,releasedAt,expiresAt,enabled,revision];
    if(current.row)await put('Deliveries!A'+current.row+':G'+current.row,[row]);
    else await request(range('Deliveries!A:G')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS','POST',{majorDimension:'ROWS',values:[row]});
    const saved=await deliveryInfo(id);
    if(saved.revision!==revision)throw new Error('Delivery changed concurrently. Close and reopen to check.');
    return saved;
  }
  function authorize() {
    if(!configured())return Promise.reject(new Error('Fill in cloud-config.js with your OAuth client ID and spreadsheet ID first.'));
    if(!window.google?.accounts?.oauth2)return Promise.reject(new Error('Google sign-in is not loaded. Refresh and try again.'));
    if(pending)return Promise.reject(new Error('Google sign-in is already in progress.'));
    return new Promise((resolve,reject)=>{
      pending={resolve,reject};
      const fail=e=>{const p=pending;pending=null;p?.reject(new Error(e?.message||e?.type||'Google authorization was cancelled.'));};
      try{
        tokenClient=google.accounts.oauth2.initTokenClient({client_id:config.clientId,scope,include_granted_scopes:false,error_callback:fail,
          callback:r=>{
            const p=pending;pending=null;
            if(!p)return;
            if(r.error||!r.access_token||!google.accounts.oauth2.hasGrantedAllScopes(r,scope)){p.reject(new Error(r.error_description||r.error||'Google Sheets permission was not granted.'));return;}
            token=r.access_token;expires=Date.now()+Math.max(0,Number(r.expires_in||3600)-60)*1000;p.resolve();
          }});
        tokenClient.requestAccessToken({prompt:'select_account'});
      }catch(e){fail(e);}
    });
  }
  function disconnect(){token='';expires=0;pending=null;}
  window.MapCloud={configured,valid,authorize,initialize,read,saveClient,remove,saveSettings,importMissing,saveProject,removeProject,importProjects,cleanProject,portalInfo,portalGrant,portalRevoke,portalUrl,deliveryInfo,saveDelivery,disconnect,uid,sheetUrl:()=> 'https://docs.google.com/spreadsheets/d/'+encodeURIComponent(config.spreadsheetId)+'/edit',refreshSeconds:Math.max(10,Number(config.refreshSeconds)||20)};
})();
