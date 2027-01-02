// Run from the repository root. All browser and API effects are isolated.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('backend/shop/index.html','utf8').split('<script>')[1].split('</script>')[0];
const browser = {addEventListener(){},querySelector(){return null;},getElementById(){return browser;},
  body:{classList:{toggle(){},remove(){}}}};
const storage = new Map([['t','test'],['r','owner'],['n','test']]);
const box = {console, document:browser, window:browser, navigator:{userAgent:'',onLine:true},
  localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  AbortController,setTimeout,clearTimeout,matchMedia:()=>({matches:false}),confirm:()=>true};
browser.matchMedia=box.matchMedia;
vm.createContext(box);
const run=s=>vm.runInContext(s,box);
new vm.Script(source);
run(source.slice(0,source.lastIndexOf('start();')).replace('const render = (opt = {}) =>','const render = () => {}; const realRender = (opt = {}) =>'));
run("toast=()=>{};fillDraft=()=>{};updateOrder=()=>{};window.scrollTo=()=>{};shiftReady=true;currentMenu=[{id:1,name:'Tea',price:15},{id:2,name:'Bun',price:27.5}];");
async function check(){
  run("putItem(1,2);putItem(2,1);ticket.given='100'");
  assert.equal(run('orderTotal(orderLines())'),5750);
  assert.equal(run('changeDue(5750)'),4250);
  for(const text of ['4','-50','0','2.245','100x']){
    box.amount=text;
    assert.equal(run('ticket.given=amount;canRecord(orderLines())'),false);
  }
  assert.equal(run("ticket.pay='upi';canRecord(orderLines())"),true);
  run("orderTap({dataset:{ui:'hold'}});putItem(1,1);orderTap({dataset:{ui:'hold'}})");
  assert.equal(run('orderTotal(orderLines())'),5750);
  assert.equal(run('held.qty[1]'),1);
  assert.equal(run("currentMenu[1].price=30;canRecord(orderLines())"),false);
  assert.equal(run("currentMenu.pop();canRecord(orderLines())"),false);
  run("currentMenu.push({id:2,name:'Bun',price:27.5});shiftReady=false;");
  assert.equal(run("canRecord(orderLines())"),false);
  run("shiftReady=true;api=async()=>{throw Error('offline')};orderTap({dataset:{ui:'record'}})");
  await new Promise(resolve=>setImmediate(resolve));
  const first=JSON.parse(storage.get('chai_offline_q'));
  assert.equal(first.length,2);
  assert.equal(first[0].payment_mode,'upi');
  assert.equal(first[0].sold_at,first[1].sold_at);
  assert.notEqual(first[0].client_id,first[1].client_id);
  run("orderTap({dataset:{ui:'repeat'}})");
  assert.equal(run('orderTotal(orderLines())'),5750);
  assert.equal(run('ticket.given'),'');
  run("api=async (p,{json})=>({results:json.sales.map((x,i)=>({client_id:x.client_id,status:i?'error':'duplicate', detail:'Check menu'}))})");
  await run('syncOffline()');
  assert.equal(run('qLoad().length'),1);
  assert.equal(run('qLoad()[0].issue'),'Check menu');
  assert.equal(run('qLoad()[0].client_id'),first[1].client_id);
  assert.equal(run('qLoad()[0].sold_at'),first[1].sold_at);
  run("api=async()=>{throw Error('should not retry rejected items automatically')}");
  await run('syncOffline()');
  assert.equal(run('qLoad().length'),1);
  run("qSave(qLoad().map(({issue,...sale})=>sale));api=async(p,{json})=>({results:[{client_id:json.sales[0].client_id,status:'ok'}]})");
  await run('syncOffline()');
  assert.equal(run('qLoad().length'),0);
  assert.equal(run("orderLines().length"),2);
  let file,clicked=false;
  box.Blob=Blob;
  box.URL={createObjectURL:b=>{file=b;return 'blob:test';},revokeObjectURL:()=>{}};
  box.setTimeout=()=>{};
  browser.createElement=()=>({click(){clicked=true;}});
  run("api=async()=>({daily:[{date:'2027-01-02',qty:3,sales:50,expenses:20,salary:10,profit:20}]})");
  await run('downloadReport()');
  assert.ok(clicked);
  assert.equal(await file.text(),'Date,Items,Sales INR,Expenses INR,Pay INR,Profit INR\r\n2027-01-02,3,50,20,10,20');
  run("api=async()=>({daily:[{date:'2027-01-02',qty:3}]})");
  await assert.rejects(run('downloadReport()'),/Incomplete totals/);
  console.log('CSV content and missing data checks passed.');
  console.log('Counter checks passed: prices, tender, swaps, repeat, shift guard, offline storage, rejection and retry.');
}
check().catch(e=>{console.error(e);process.exitCode=1;});
