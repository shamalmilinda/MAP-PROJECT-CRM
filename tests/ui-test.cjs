'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.join(__dirname,'../portal-backend/Portal.html')).href);
 await page.evaluate(()=>{
   const client={ok:true,clientName:'Example client',expiresAt:Date.now()+100000,projects:[{name:'Example website',service:'Web design',status:'Pending',start:'2027-01-01',deadline:'2027-01-20',progress:0}]};
   window.sample=client;window.google={script:{run:{withSuccessHandler(fn){this.success=fn;return this},withFailureHandler(fn){this.failure=fn;return this},getPortal(code){this.success(code==='a'.repeat(64)?window.sample:{ok:false,reason:'access'})}}}};
 });
 await page.locator('#code').fill('a'.repeat(64));await page.locator('#submit').click();await page.locator('#dashboard').waitFor({state:'visible'});
 assert.equal(await page.locator('#name').textContent(),'Example client');assert.equal(await page.locator('.badge').textContent(),'Pending');
 await page.evaluate(()=>window.sample.projects[0].status='In Progress');await page.locator('#refresh').click();assert.equal(await page.locator('.badge').textContent(),'In Progress');
 await page.evaluate(()=>window.sample={ok:false,reason:'access'});await page.locator('#refresh').click();await page.locator('#login').waitFor({state:'visible'});assert.equal(await page.locator('#projects').count(),1);assert.equal(await page.locator('#projects article').count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
 await page.setViewportSize({width:1280,height:850});
 await page.route('https://accounts.google.com/**',r=>r.abort());
 await page.goto(pathToFileURL(path.join(__dirname,'../index.html')).href);
 await page.evaluate(()=>{
   const client={id:'c1',name:'Example client',category:'Other',status:'Confirmed',phone:'',quote:0,paid:0,created:'2027-01-01'};
   const data={clients:[client],projects:[],target:100,daily:5};
   let active=false;
   window.MapCloud={configured:()=>true,valid:()=>true,authorize:async()=>{},initialize:async()=>{},read:async()=>data,refreshSeconds:20,portalUrl:()=> 'https://script.google.com/macros/s/TEST/exec',portalInfo:async()=>({active,expiresAt:Date.now()+100000}),portalGrant:async()=>{active=true;return {code:'b'.repeat(64),expiresAt:Date.now()+100000}},portalRevoke:async()=>{active=false}};
   cloudReady();
 });
 await page.locator('#loginSubmit').click();
 await page.locator('body.crm-unlocked').waitFor();
 await page.locator('.nav[data-page="profiles"]').click();
 await page.locator('[data-action="profile"]').first().click();
 await page.locator('[data-action="portal"]').click();await page.locator('#portalGenerate').waitFor({state:'visible'});
 await page.waitForFunction(()=>!document.getElementById('portalGenerate').disabled);
 page.on('dialog',d=>d.accept());
 await page.locator('#portalGenerate').click();await page.locator('#portalCodeArea').waitFor({state:'visible'});assert.equal(await page.locator('#portalCode').inputValue(),'b'.repeat(64));
 await page.locator('#portalRevoke').click();await page.locator('#portalCodeArea').waitFor({state:'hidden'});assert.equal(await page.locator('#portalCode').inputValue(),'');
 await page.locator('#portalClose').click();await page.locator('#portalModal').waitFor({state:'hidden'});assert.deepEqual(errors,[]);
 console.log('PASS: mobile portal login, refresh, denial clears data; desktop CRM profile, code generation and revocation (mock services).');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
