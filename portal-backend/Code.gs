/** Read-only client portal. Deploy from the CRM owner's Apps Script account.
 *  All access checks take place here, not in the browser.
 */
const SHEET_ID = '1LAXn1R_q-kOG5TmGEwuXT5_LhY0sjC1OlsaOOz135x4';
const ACCESS_HEADER = ['clientId','codeHash','expiresAt','active','updatedAt'];
const CLIENT_HEADER = ['id','name','category','location','phone','map','website','social','service','status','followup','quote','paid','notes','created','revision','updatedAt','deleted'];
const PROJECT_HEADER = ['id','clientId','clientName','name','service','status','start','deadline','progress','price','advance','files','notes','created','revision','updatedAt','deleted'];
const STAGES = ['Pending','In Progress','On Hold','Under Review','Completed','Delivered','Cancelled'];

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Portal')
    .setTitle('MAP PROJECT | Client Portal')
    .addMetaTag('viewport','width=device-width, initial-scale=1');
}
function hash_(code) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, code, Utilities.Charset.UTF_8)
    .map(b => ('0'+((b+256)%256).toString(16)).slice(-2)).join('');
}
function truth_(value) {return value === true || String(value).toLowerCase() === 'true';}
function false_(value) {return value === false || String(value).toLowerCase() === 'false';}
function table_(name,header) {
  const last=String.fromCharCode(64+header.length);
  const rows=Sheets.Spreadsheets.Values.get(SHEET_ID,name+'!A:'+last,{valueRenderOption:'UNFORMATTED_VALUE'}).values||[];
  if(!rows.length)throw new Error('Unavailable');
  if(header.some((v,i)=>rows[0][i]!==v))throw new Error('Unavailable');
  return rows.slice(1).filter(row=>row.some(v=>v!==''&&v!==null));
}
function date_(value) {
  const str=String(value||'');
  return /^\d{4}-\d{2}-\d{2}$/.test(str)?str:'';
}
function text_(value,limit) {return String(value??'').slice(0,limit);}
function denied_(){return {ok:false,reason:'access'};}

// Only this function is callable from a portal page. No client ID is accepted.
// Invalid, expired, revoked and duplicate grants all fail closed.
function getPortal(code) {
  if(typeof code!=='string'||!/^[a-f0-9]{64}$/.test(code))return denied_();
  try {
    const access=table_('PortalAccess',ACCESS_HEADER);
    const hash=hash_(code);
    const hits=access.filter(r=>r[1]===hash);
    if(hits.length!==1)return denied_();
    const grant=hits[0],id=String(grant[0]||''),expiry=Number(grant[2]);
    if(!id||access.filter(r=>String(r[0])===id).length!==1||!truth_(grant[3])||!Number.isFinite(expiry)||expiry<=Date.now())return denied_();
    const clients=table_('Clients',CLIENT_HEADER).filter(r=>String(r[0])===id);
    if(clients.length!==1||!false_(clients[0][17])||!['Confirmed','Completed'].includes(clients[0][9]))return denied_();
    const rows=table_('Projects',PROJECT_HEADER);
    const seen=new Set(),projects=[];
    for(const r of rows){
      if(String(r[1])!==id||!false_(r[16]))continue;
      if(!r[0]||seen.has(String(r[0]))||!STAGES.includes(r[5]))throw new Error('Unavailable');
      seen.add(String(r[0]));
      const num=Number(r[8]);
      const progress=['Completed','Delivered'].includes(r[5])?100:Number.isFinite(num)?Math.max(0,Math.min(100,Math.round(num))):0;
      // Explicit allowlist. Never return internal notes, money, phone, URLs, access hashes, or other clients.
      projects.push({name:text_(r[3],150),service:text_(r[4],100),status:r[5],start:date_(r[6]),deadline:date_(r[7]),progress});
    }
    return {ok:true,clientName:text_(clients[0][1],150),projects,expiresAt:expiry};
  } catch(err) {
    // Keep error details and spreadsheet identifiers out of the client response.
    return {ok:false,reason:'unavailable'};
  }
}
