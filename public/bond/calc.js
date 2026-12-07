// Bond maths. Monthly compounding, payment at month end: PMT = P*r / (1-(1+r)^-n). Estimate only.
(function (root) {
  const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
  function pmt(P, annualPct, n) {
    const r = annualPct / 100 / 12;
    return r === 0 ? P / n : (P * r) / (1 - Math.pow(1 + r, -n));
  }
  // Simulate with a fixed monthly payment. Returns months, total interest, total paid, final payment.
  function simulate(P, annualPct, payment, lump) {
    const r = annualPct / 100 / 12;
    let bal = Math.max(0, P - (lump || 0)), months = 0, interest = 0, paid = lump || 0, last = 0;
    if (payment <= bal * r + 1e-9 && bal > 0) return { months: Infinity, interest: Infinity, paid: Infinity, last: 0 };
    while (bal > 0.005 && months < 1200) {
      const i = bal * r; let due = Math.min(payment, bal + i);
      if (bal + i - due < 1) due = bal + i; // cents left over from rounding the payment are cleared in the last payment
      interest += i; bal = bal + i - due; paid += due; last = due; months++;
    }
    return { months, interest: r2(interest), paid: r2(paid), last: r2(last) };
  }
  function monthsUntil(dateStr, now) {
    const d = new Date(dateStr + 'T00:00:00'), n = now || new Date();
    return (d.getFullYear() - n.getFullYear()) * 12 + (d.getMonth() - n.getMonth()) + (d.getDate() > n.getDate() ? 1 : 0);
  }
  function analyse(inp) {
    const { loan, rate, termMonths, extra = 0, lump = 0, targetDate, now } = inp;
    const base = pmt(loan, rate, termMonths);
    const baseSim = simulate(loan, rate, base, 0);
    const withExtra = simulate(loan, rate, base + extra, lump);
    const rows = [{ label: 'Bank schedule', payment: r2(base), months: baseSim.months, interest: baseSim.interest, saved: 0 }];
    if (extra > 0 || lump > 0) rows.push({ label: 'With your extra / lump sum', payment: r2(base + extra), months: withExtra.months, interest: withExtra.interest, saved: r2(baseSim.interest - withExtra.interest) });
    let target = null;
    if (targetDate) {
      const m = monthsUntil(targetDate, now);
      if (m >= 1 && m <= 1200) {
        const need = r2(pmt(Math.max(0, loan - lump), rate, m));
        const s = simulate(loan, rate, need, lump);
        target = { months: m, payment: need, extraNeeded: r2(Math.max(0, need - base)), interest: s.interest, saved: r2(baseSim.interest - s.interest) };
        rows.push({ label: 'To be paid off by ' + targetDate, payment: need, months: m, interest: s.interest, saved: target.saved });
      }
    }
    return { base: r2(base), baseSim, withExtra, rows, target };
  }
  const api = { pmt, simulate, analyse, monthsUntil, r2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BondCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
