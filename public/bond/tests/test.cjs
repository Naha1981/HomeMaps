const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../calc.js'), 'utf8');
const sandbox = vm.createContext({ console });
vm.runInContext(source, sandbox, { filename: 'calc.js' });
const c = sandbox.BondCalc;
if (!c) throw new Error('BondCalc did not attach to the browser global.');
let fail = 0;
const eq = (n, a, b, tol = 0.011) => { const ok = Math.abs(a - b) <= tol; if (!ok) fail++; console.log(ok ? 'PASS' : 'FAIL', n, a, b); };
// Sheet values supplied by the user
eq('R1,410,037.50 @9.82% 240m', c.r2(c.pmt(1410037.5, 9.82, 240)), 13439.44);
eq('R1,410,037.50 @9.82% 72m', c.r2(c.pmt(1410037.5, 9.82, 72)), 25994.32);
// Independent loop check: balance after n payments of PMT is ~0, and simulation matches closed form
for (const [P, rt, n] of [[1000000, 11.75, 240], [850000, 10.5, 360], [2500000, 9.25, 120], [450000, 13, 60], [3200000, 10.25, 300]]) {
  const p = c.pmt(P, rt, n); let bal = P; const r = rt / 1200; for (let i = 0; i < n; i++) bal = bal * (1 + r) - p;
  eq(`balance after ${n} pmts of ${P}@${rt}`, Math.abs(bal), 0, 0.01);
  const s = c.simulate(P, rt, c.r2(p), 0); eq(`sim months ${P}@${rt}`, s.months, n, 1);
  eq(`total interest ${P}@${rt}`, s.interest, c.r2(p * n - P), 15);
}
// Extra and lump sum reduce time and interest
const a = c.analyse({ loan: 1410037.5, rate: 9.82, termMonths: 240, extra: 2000, lump: 50000 });
eq('extra+lump shortens term', a.withExtra.months < 240 ? 1 : 0, 1, 0); eq('interest saved > 0', a.rows[1].saved > 0 ? 1 : 0, 1, 0);
console.log(JSON.stringify(a.rows));
// Target date 72 months out
const b = c.analyse({ loan: 1410037.5, rate: 9.82, termMonths: 240, targetDate: '2032-12-07', now: new Date('2026-12-07T08:00:00') });
eq('target 72m payment', b.target.payment, 25994.32); eq('target months', b.target.months, 72, 0);
eq('zero-rate loan', c.r2(c.pmt(120000, 0, 120)), 1000);
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
