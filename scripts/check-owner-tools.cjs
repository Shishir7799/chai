// Run with Node from the repository root after installing the workspace dependencies.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require(process.env.CHAI_TYPESCRIPT || 'typescript');
const source = f => fs.readFileSync('frontend/'+f,'utf8');
function compile(fileName) {
  const result = ts.transpileModule(source(fileName), {fileName, reportDiagnostics:true,
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}});
  assert.equal(result.diagnostics.length,0,fileName);
  return result.outputText;
}
for(const name of ['app/operations.tsx','app/(tabs)/index.tsx','app/(tabs)/more.tsx','app/(tabs)/sell.tsx',
  'app/(tabs)/team.tsx','app/photos.tsx','app/_layout.tsx','hooks/useShopData.ts','hooks/usePhotoCapture.ts',
  'components/Feedback.tsx','components/OwnerTools.tsx','components/ui.tsx','constants/colors.ts']) compile(name);
const api={};
new Function('exports',compile('lib/operations.ts'))(api);
const {emptyBook, moveStock, cashExpected, decimal, todayIST, totals, offset}=api;
assert.equal(todayIST(Date.parse('2026-12-31T18:30:00Z')),'2027-01-01');
assert.equal(todayIST(Date.parse('2026-12-31T18:29:59Z')),'2026-12-31');
assert.equal(decimal(' 100.05 '),100.05);
for(const input of ['-1','2.345','','1e6','Infinity','12abc']) assert.ok(Number.isNaN(decimal(input)));
const book=emptyBook();
const after=moveStock(moveStock(book,0,2.5,2),0,-1.25,2);
assert.equal(book.items[0].qty,0);
assert.equal(after.items[0].qty,1.25);
assert.equal(after.moves.length,2);
assert.throws(()=>moveStock(book,3,1.2,10));
assert.throws(()=>moveStock(book,0,-1,0));
assert.equal(cashExpected(200,1500,175.65),1524.35);
assert.equal(cashExpected(0.1,0.2,0.3),0);
assert.deepEqual(totals([{sales:500,salary:50,expenses:100,profit:350},{sales:0,salary:0,expenses:40,profit:-40}]),
  {sales:500,salary:50,expenses:140,profit:310});
assert.equal(offset(17,78,17,78).distance,0);
assert.ok(offset(17.001,78,17,78).y<0);
assert.equal(Math.round(offset(17.001,78,17,78).distance),111);
assert.ok(offset(17,78.01,17,78).x>0);
console.log('TS/TSX syntax, IST, input validation, stock, cash, profit and map checks passed.');
