const demoMenu=['Masala chai','Ginger chai','Irani chai','Black tea','Filter coffee','Badam milk','Osmania biscuits','Bun maska','Samosa','Veg puff'].map((name,i)=>({id:i+1,name,price:[15,20,15,10,30,40,10,30,20,25][i],active:true}));
const sample=new Map([['t','demo'],['r','owner'],['n','Demo']]);
const localStorage={getItem:k=>sample.get(k)||null,setItem:(k,v)=>sample.set(k,v),removeItem:k=>sample.delete(k)};
const rows=[], bills=[];
let sampleShift=true;
const minutesAgo=m=>new Date(Date.now()-m*60000).toISOString();
async function api(path,o={}){
  if(path==='/menu'&&!o.method)return demoMenu;
  if(path==='/sales/batch'){
    const results=o.json.sales.map(x=>{
      if(!rows.some(line=>line.client_id===x.client_id))rows.push({...x,worker:st.role==='worker'?'Arjun':'Owner',item:x.item_name});
      return {status:'ok',client_id:x.client_id};
    });
    return {results};
  }
  if(path==='/sales/undo-last'){
    if(!rows.length)throw Error('No new demo sale to undo');
    rows.pop();return {};
  }
  if(path==='/expenses'){bills.push({...o.json,at:minutesAgo(0)});return {};}
  if(path==='/expenses?days=30')return [...bills.slice().reverse(),{category:'Milk',amount:620},{category:'Sugar',amount:240}];
  if(path==='/clock-out'){sampleShift=false;return {hours:4,earned:320};}
  if(path==='/clock-in'){sampleShift=true;return {};}
  const own=rows.filter(x=>x.worker==='Arjun');
  const added=own.reduce((n,x)=>n+x.amount,0);
  const pieces=own.reduce((n,x)=>n+x.qty,0);
  const cash=1150+rows.filter(x=>x.payment_mode==='cash').reduce((a,x)=>a+x.amount,0);
  const upi=2170+rows.filter(x=>x.payment_mode==='upi').reduce((a,x)=>a+x.amount,0);
  const sales=cash+upi,expenses=860+bills.reduce((a,b)=>a+b.amount,0),salary=720,profit=sales-expenses-salary;
  const qty=184+rows.reduce((a,x)=>a+x.qty,0);
  const workers=[{name:'Kavya',hours:5,sales:1930,qty:108,status:'ok',on_shift:true},{name:'Arjun',hours:4,sales:1390+added,qty:76+pieces,status:'ok',on_shift:true}];
  const base=[['Masala chai',3,45],['Bun maska',1,30],['Filter coffee',2,60],['Samosa',4,80],['Ginger chai',2,40]].map(([item,qty,amount],i)=>({item,qty,amount,worker:workers[i%2].name,payment_mode:i%2?'cash':'upi',sold_at:minutesAgo(3+7*i)}));
  const pace=[0,155,387,852,1264,1455,1635,2027,2255,2485,2852,sales].map((today,i)=>({hour:6+i,today,typical:i*255}));
  if(path==='/analytics/home')return {weekday:'Saturday',daily_target:5000,total_sales:sales,profit_today:profit,total_expenses:expenses,salary_today:salary,cash_sales:cash,upi_sales:upi,total_qty:qty,orders:97+rows.length,workers,on_shift:workers,alerts:[],last5_sales:[...rows.slice().reverse(),...base].slice(0,5),best_seller:'Masala chai',headline:inr(Math.max(0,5000-sales))+' to reach the daily target.',now_hour:17,pace,ahead:sales-2805,typical_now:2805};
  if(path.startsWith('/analytics/overview')){
    const days=Number(path.split('=')[1]);
    const daily=Array.from({length:days},(_,i)=>({date:new Date(Date.now()+19800000-(days-i-1)*86400000).toISOString().slice(0,10),sales:i===days-1?sales:2300+(i*631)%1700,expenses:i===days-1?expenses:860,salary})).map(d=>({...d,profit:d.sales-d.salary-d.expenses}));
    const sum=daily.reduce((a,x)=>a+x.sales,0);
    const by_item=demoMenu.map((m,i)=>({item:m.name,qty:[60,17,20,17,10,5,14,10,21,10][i]*days,amount:0}));rows.forEach(x=>by_item[x.item_id-1].qty+=x.qty);by_item.forEach((x,i)=>x.amount=demoMenu[i].price*x.qty);
    const spent=expenses+860*(days-1);
    const by_hour=[7,8,9,10,11,12,13,14,15,16,17].map((hour,i)=>({hour,label:hour<12?hour+'am':(hour===12?12:hour-12)+'pm',qty:[8,22,30,28,15,11,9,16,14,18,13][i]*days+(i===10?qty-184:0)}));
    return {days,daily,totals:{sales:sum,profit:sum-spent-days*salary,expenses:spent,salary:salary*days,qty:qty+(days-1)*184},change:{},by_hour,by_item,by_weekday:[],by_worker:workers.map(w=>({worker:w.name,amount:w.sales,hours:w.hours})),payments:{cash:cash+(days-1)*1150,upi:sum-cash-(days-1)*1150},insights:['Sample figures for exploring reports.']};
  }
  if(path==='/salary/today')return {workers:workers.map(w=>({...w,worker:w.name,rate:80,earned:w.hours*80})),total_payout:720};
  if(path==='/me/salary/today')return {hours:4,earned:320,on_shift:sampleShift};
  if(path==='/me/sales/today')return {total_amount:1390+added,total_qty:76+pieces};
  if(path==='/me/photo-status')return {due:false,minutes_left:35};
  if(path.startsWith('/photos'))return [];
  if(path==='/workers'&&!o.method)return workers.map((w,i)=>({...w,id:i+1,username:w.name.toLowerCase(),hourly_rate:80,active:true}));
  if(path==='/settings/target'&&!o.method)return {daily_target:5000};
  if(path==='/settings/shop'&&!o.method)return {configured:false};
  throw Error('This action is disabled in the demo.');
}
function switchRole(){
  if(hasItems()||held){toast('Clear the active and held orders before switching.',true);return;}
  resetCounter();st.tab='home';st.role=st.role==='owner'?'worker':'owner';start();
}
