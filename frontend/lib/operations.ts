export type Day = { date: string; sales: number; salary: number; expenses: number; profit: number };
export type Staff = { worker: string; hours: number; dates?: string[]; pay?: number; id?: number };
export type Report = { daily: Day[]; by_worker: Staff[]; attendance?: Staff[] };
export type Item = { name: string; unit: string; qty: number; low: number };
export type Close = { at: string; expected: number; actual: number; opening: number; paid: number; note: string };
export type Book = { items: Item[]; moves: string[]; closes: Close[] };

export function todayIST(now = Date.now()) {
  return new Date(now + 19800000).toISOString().slice(0, 10);
}

export function emptyBook(): Book {
  return { items: [
    { name: 'Milk', unit: 'L', qty: 0, low: 3 },
    { name: 'Tea powder', unit: 'kg', qty: 0, low: 0.5 },
    { name: 'Sugar', unit: 'kg', qty: 0, low: 1 },
    { name: 'Cups', unit: 'pcs', qty: 0, low: 100 },
  ], moves: [], closes: [] };
}

export function decimal(input: string, digits = 2) {
  const v = input.trim();
  return /^\d{1,8}(\.\d+)?$/.test(v) && (v.split('.')[1]?.length ?? 0) <= digits ? Number(v) : NaN;
}

export function moveStock(book: Book, index: number, delta: number, low: number): Book {
  const item = book.items[index];
  const qty = Math.round((item.qty + delta) * 1000) / 1000;
  if (!Number.isFinite(qty) || qty < 0 || !Number.isFinite(low) || low < 0 ||
      (item.unit === 'pcs' && (!Number.isInteger(qty) || !Number.isInteger(low)))) {
    throw Error('Check quantity and threshold. Use whole pieces and keep stock at or above zero.');
  }
  const log = todayIST() + '  ' + item.name + '  ' + (delta > 0 ? '+' : '') + delta + ' → ' + qty + ' ' + item.unit;
  return { ...book, items: book.items.map((v,i) => i === index ? { ...v, qty, low } : v),
    moves: [log, ...book.moves].slice(0, 100) };
}

export function cashExpected(opening: number, cash: number, paid: number) {
  return (Math.round(opening * 100) + Math.round(cash * 100) - Math.round(paid * 100)) / 100;
}

export function totals(days: Day[]) {
  return days.reduce((a,d) => ({ sales: a.sales + d.sales, profit: a.profit + d.profit,
    salary: a.salary + d.salary, expenses: a.expenses + d.expenses }),
    { sales: 0, profit: 0, salary: 0, expenses: 0 });
}

export function offset(lat: number, lng: number, originLat: number, originLng: number) {
  const x = ((lng - originLng + 540) % 360 - 180) * 111195 * Math.cos(originLat * Math.PI / 180);
  const y = (originLat - lat) * 111195;
  return { x, y, distance: Math.hypot(x,y) };
}

export const denominations = [500,200,100,50,20,10,5,2,1];
export function noteTotal(counts: Record<number,string>) {
  return denominations.reduce((sum,n)=>sum+n*Number(counts[n] || 0),0);
}
