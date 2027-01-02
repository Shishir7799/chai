// Component smoke test with an in-memory React adapter. No device, network, or shop access.
const fs=require('node:fs');
const ts=require(process.env.CHAI_TYPESCRIPT || 'typescript');
const assert=require('node:assert/strict');
const compile=fileName=>{
  const result=ts.transpileModule(fs.readFileSync('frontend/'+fileName,'utf8'),{
    fileName,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}});
  assert.equal(result.diagnostics.length,0);
  return result.outputText;
};
const ops={};
new Function('exports',compile('lib/operations.ts'))(ops);
assert.equal(ops.noteTotal({500:'2',20:'3',1:'1'}),1061);
for(const file of ['components/ShiftTools.tsx','components/OwnerTools.tsx','app/operations.tsx'])compile(file);
const menu=[{id:1,name:'Tea',price:15,active:true},{id:2,name:'Bun',price:30,active:true}];
const saved=[], state=[];
let i=0;
const shop={me:{id:1,name:'Sample'},mode:'demo',role:'owner',queue:[],recordSale:async(lines,pay)=>{
  saved.push({lines,pay});return {ok:true,message:'ok'};
}};
const jsx=(type,props)=>({type,props});
const imports={
  'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},
  'react':{useRef:v=>state[i++]??={current:v},useEffect:()=>{},useState:v=>{
    const k=i++;
    if(!(k in state))state[k]=v;
    return [state[k],next=>state[k]=typeof next==='function'?next(state[k]):next];
  }},
  'react-native':{StyleSheet:{create:x=>x},Text:'Text',View:'View',TextInput:'Input'},
  '@/hooks/useColors':{useColors:()=>({})},'@/lib/operations':ops,
  '@/lib/shop':{inr:n=>'INR '+n},'@/context/ShopContext':{useShop:()=>shop},
  '@/components/ui':new Proxy({F:{}},{get:(t,k)=>t[k]??k}),
  '@/components/Feedback':{useFeedback:()=>({notify:()=>{}})},
  '@/hooks/useShopData':{useMenuData:()=>({data:menu}),useMySales:()=>({loading:true})}
};
const component={};
new Function('exports','require',compile('app/(tabs)/sell.tsx'))(component,n=>imports[n]||{});
function tree(){
  i=0;
  const root=component.default();
  const elements=[];
  function walk(el){
    if(Array.isArray(el))return el.forEach(walk);
    if(!el?.props || el.props.visible===false)return;
    elements.push(el.props);
    walk(el.props.children);walk(el.props.footer);
  }
  walk(root.type(root.props));return elements;
}
function find(value){
  const p=tree().find(x=>[x.testID,x.label,x.accessibilityLabel].includes(value));
  assert.ok(p,'Missing control '+value);return p;
}
function press(value){
  const b=find(value);assert.ok(!b.disabled);return b.onPress();
}
async function check(){
  find('menu-1').onChangeText('3');
  press('Hold order');
  find('menu-2').onChangeText('1');
  press('Swap orders');
  assert.equal(find('menu-1').value,'3');
  press('review-sale');
  find('Cash received (optional)').onChangeText('30');
  assert.ok(find('record-sale').disabled);
  find('Cash received (optional)').onChangeText('50');
  const confirm=find('record-sale');
  await Promise.all([confirm.onPress(),confirm.onPress()]);
  assert.equal(saved.length,1);
  assert.equal(saved[0].lines[0].qty,3);
  press('Repeat last');
  assert.equal(find('menu-1').value,'3');
  press('Swap orders');
  assert.equal(find('menu-2').value,'1');
  console.log('Native component checks passed: order swap, repeat, tender guard and double-submit protection.');
}
check().catch(e=>{console.error(e);process.exitCode=1;});
