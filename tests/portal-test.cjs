'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const a='a'.repeat(64),b='b'.repeat(64),expiry=Date.now()+86400000;
const ACCESS=['clientId','codeHash','expiresAt','active','updatedAt'];
const CLIENT=['id','name','category','location','phone','map','website','social','service','status','followup','quote','paid','notes','created','revision','updatedAt','deleted'];
const PROJECT=['id','clientId','clientName','name','service','status','start','deadline','progress','price','advance','files','notes','created','revision','updatedAt','deleted'];
const row=(header,values)=>header.map(k=>values[k]??'');
let tables;
function reset(){
  tables={
    PortalAccess:[ACCESS,['c1',hash(a),expiry,true,''],['c2',hash(b),expiry,true,'']],
    Clients:[CLIENT,row(CLIENT, {id:'c1',name:'Alpha',status:'Confirmed',phone:'PRIVATE-PHONE',notes:'PRIVATE-NOTE',deleted:false}),row(CLIENT,{id:'c2',name:'Beta',status:'Completed',deleted:false})],
    Projects:[PROJECT,row(PROJECT,{id:'p1',clientId:'c1',name:'Alpha website',service:'Website',status:'In Progress',progress:42,price:20000,advance:5000,files:'PRIVATE-LINK',notes:'PRIVATE-NOTE',start:'2027-01-01',deadline:'2027-01-20',deleted:false}),row(PROJECT,{id:'p2',clientId:'c2',name:'Beta video',status:'Completed',progress:20,deleted:false}),row(PROJECT,{id:'p3',clientId:'c1',name:'Deleted project',status:'Pending',deleted:true})]
  };
}
const sandbox={Sheets:{Spreadsheets:{Values:{get:(_id,range)=>{const values=tables[range.split('!')[0]];if(!values)throw Error('missing');return {values};}}}},Utilities:{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_,s)=>Array.from(crypto.createHash('sha256').update(s).digest(),v=>v>127?v-256:v)}};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../portal-backend/Code.gs'),'utf8'),sandbox);
const get=sandbox.getPortal;
const denied=code=>assert.equal(get(code).ok,false);
reset();
let result=get(a);
assert.equal(result.ok,true);assert.equal(result.clientName,'Alpha');assert.equal(result.projects.length,1);assert.equal(result.projects[0].name,'Alpha website');assert.equal(result.projects[0].progress,42);
for(const secret of ['PRIVATE','Beta','20000','5000','Deleted project','clientId','codeHash'])assert(!JSON.stringify(result).includes(secret),'private field leaked '+secret);
assert.equal(get(b).projects.length,1);assert.equal(get(b).projects[0].progress,100);
tables.Projects[1][5]='On Hold';assert.equal(get(a).projects[0].status,'On Hold');
denied('wrong');denied('f'.repeat(64));denied({clientId:'c1'});denied(a.toUpperCase());
reset();tables.PortalAccess[1][2]=Date.now()-1;denied(a);
reset();tables.PortalAccess[1][3]=false;denied(a);
reset();tables.PortalAccess[1][1]=hash('d'.repeat(64));denied(a);assert.equal(get('d'.repeat(64)).ok,true);
reset();tables.Clients[1][17]=true;denied(a);
reset();tables.Clients[1][9]='New';denied(a);
reset();tables.PortalAccess.push(['c1',hash('d'.repeat(64)),expiry,true,'']);denied(a);
reset();tables.PortalAccess[2][1]=hash(a);denied(a);
reset();tables.Clients.push(tables.Clients[1].slice());denied(a);
reset();tables.Projects[0][1]='wrong';denied(a);
reset();delete tables.PortalAccess;denied(a);
console.log('PASS: scoped access, field allowlist, current status, progress, unknown/expired/revoked/rotated codes, deleted/unconfirmed clients, duplicate grants and malformed schemas.');
