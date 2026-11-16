import { useEffect, useRef, useState } from 'preact/hooks';
import './OfferCalculator.css';

type VestPreset = '25-25-25-25' | '5-15-40-40' | '10-20-30-40' | 'custom';
type Offer = {
  name: string;
  fixed: string;
  varPct: string;
  payoutPct: string;
  signOn1: string;
  signOn2: string;
  stock: string;
  preset: VestPreset;
  vest: [string, string, string, string];
  other: string;
};
type State = { currency: string; offers: Offer[] };

const STORAGE_KEY = 'prepos:offer-calculator:v1';
const PRESETS: Record<Exclude<VestPreset, 'custom'>, number[]> = {
  '25-25-25-25': [25, 25, 25, 25],
  '5-15-40-40': [5, 15, 40, 40],
  '10-20-30-40': [10, 20, 30, 40],
};
const blank = (name: string): Offer => ({
  name, fixed: '0', varPct: '0', payoutPct: '100', signOn1: '0', signOn2: '0', stock: '0',
  preset: '25-25-25-25', vest: ['25', '25', '25', '25'], other: '0',
});
// Salary guide hypothetical (expected: A 132.0 · B 183.8 · C 216.0)
const GUIDE: State = {
  currency: 'LPA',
  offers: [
    { ...blank('Offer A'), fixed: '30', varPct: '10' },
    { ...blank('Offer B'), fixed: '32', varPct: '10', stock: '40', signOn1: '3' },
    { ...blank('Offer C'), fixed: '34', signOn1: '12', signOn2: '8', stock: '60', preset: '5-15-40-40', vest: ['5', '15', '40', '40'] },
  ],
};

const num = (s: string) => {
  const v = parseFloat(s);
  return Number.isFinite(v) ? v : 0;
};
const r1 = (x: number) => (Math.round(x * 10) / 10).toFixed(1);

type YearBreak = { fixed: number; variable: number; signOn: number; stock: number; other: number; total: number; cash: number };
function compute(o: Offer) {
  const fixed = num(o.fixed);
  const variable = fixed * (num(o.varPct) / 100) * (num(o.payoutPct) / 100);
  const vest = o.preset === 'custom' ? o.vest.map(num) : PRESETS[o.preset];
  const stock = num(o.stock);
  const other = num(o.other);
  const so = [num(o.signOn1), num(o.signOn2), 0, 0];
  const years: YearBreak[] = [0, 1, 2, 3].map((y) => {
    const st = stock * (vest[y] / 100);
    const cash = fixed + variable + so[y] + other;
    return { fixed, variable, signOn: so[y], stock: st, other, cash, total: cash + st };
  });
  const total4 = years.reduce((a, y) => a + y.total, 0);
  const vestSum = vest.reduce((a, b) => a + b, 0);
  return { years, total4, guaranteedY1: fixed + so[0], guaranteed4: fixed * 4 + so[0] + so[1], vestSum };
}

const PARTS: { key: keyof Omit<YearBreak, 'total' | 'cash'>; label: string; cls: string }[] = [
  { key: 'fixed', label: 'Fixed', cls: 'c-fixed' },
  { key: 'variable', label: 'Variable', cls: 'c-var' },
  { key: 'signOn', label: 'Sign-on', cls: 'c-sign' },
  { key: 'stock', label: 'Stock', cls: 'c-stock' },
  { key: 'other', label: 'Other', cls: 'c-other' },
];

function Chart({ years, max, cur, name }: { years: YearBreak[]; max: number; cur: string; name: string }) {
  const W = 260, Hh = 150, pad = 22, bw = 38;
  const gap = (W - pad * 2 - bw * 4) / 3;
  const scale = (v: number) => (max > 0 ? (v / max) * (Hh - 34) : 0);
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} class="offer-calculator-chart" role="img"
      aria-label={`${name} yearly totals: ${years.map((y, i) => `Y${i + 1} ${r1(y.total)} ${cur}`).join(', ')}`}>
      <line x1={pad - 6} x2={W - pad + 6} y1={Hh - 18} y2={Hh - 18} class="axis" />
      {years.map((y, i) => {
        const x = pad + i * (bw + gap);
        let base = Hh - 18;
        return (
          <g key={i}>
            {PARTS.map((p) => {
              const h = scale(y[p.key]);
              if (h <= 0) return null;
              base -= h;
              return <rect key={p.key} x={x} y={base} width={bw} height={h} class={p.cls} />;
            })}
            <text x={x + bw / 2} y={base - 4} class="val">{r1(y.total)}</text>
            <text x={x + bw / 2} y={Hh - 5} class="lbl">Y{i + 1}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Field({ label, value, onInput, suffix, step = '0.1', id }: { label: string; value: string; onInput: (v: string) => void; suffix?: string; step?: string; id: string }) {
  return (
    <label class="offer-calculator-field" for={id}>
      <span>{label}</span>
      <span class="in">
        <input id={id} type="number" inputMode="decimal" min="0" step={step} value={value}
          onInput={(e) => onInput((e.currentTarget as HTMLInputElement).value)} />
        {suffix && <em>{suffix}</em>}
      </span>
    </label>
  );
}

export default function OfferCalculator() {
  const [state, setState] = useState<State>(GUIDE);
  const loaded = useRef(false);
  const uid = useRef('oc' + Math.random().toString(36).slice(2, 7)).current;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw) as State;
        if (s && Array.isArray(s.offers) && s.offers.length) {
          setState({ currency: String(s.currency ?? 'LPA'), offers: s.offers.slice(0, 3).map((o) => ({ ...blank('Offer'), ...o })) });
        }
      }
    } catch { /* storage unavailable */ }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* ignore */ }
  }, [state]);

  const cur = state.currency || 'LPA';
  const results = state.offers.map(compute);
  const max = Math.max(1, ...results.flatMap((r) => r.years.map((y) => y.total)));
  const best4 = results.reduce((m, r, i) => (r.total4 > results[m].total4 ? i : m), 0);
  const bestG = results.reduce((m, r, i) => (r.guaranteedY1 > results[m].guaranteedY1 ? i : m), 0);

  const upd = (i: number, patch: Partial<Offer>) =>
    setState((s) => ({ ...s, offers: s.offers.map((o, k) => (k === i ? { ...o, ...patch } : o)) }));
  const setPreset = (i: number, p: VestPreset) => {
    const o = state.offers[i];
    upd(i, { preset: p, vest: p === 'custom' ? o.vest : (PRESETS[p].map(String) as Offer['vest']) });
  };

  return (
    <div class="offer-calculator">
      <div class="offer-calculator-top">
        <label class="offer-calculator-cur">
          Currency / unit
          <input value={state.currency} maxLength={12} onInput={(e) => setState((s) => ({ ...s, currency: (e.currentTarget as HTMLInputElement).value }))} />
        </label>
        <button type="button" onClick={() => setState(GUIDE)}>Load guide example</button>
        {state.offers.length < 3 && (
          <button type="button" onClick={() => setState((s) => ({ ...s, offers: [...s.offers, blank(`Offer ${String.fromCharCode(65 + s.offers.length)}`)] }))}>+ Add offer</button>
        )}
      </div>

      <div class="offer-calculator-summary" aria-live="polite">
        {state.offers.length > 1 ? (
          <>
            <span>Highest 4-year total: <b>{state.offers[best4].name}</b> ({r1(results[best4].total4)} {cur})</span>
            <span>Most guaranteed Y1 cash: <b>{state.offers[bestG].name}</b> ({r1(results[bestG].guaranteedY1)} {cur})</span>
          </>
        ) : <span>4-year total: <b>{r1(results[0].total4)} {cur}</b></span>}
      </div>

      <div class="offer-calculator-offers">
        {state.offers.map((o, i) => {
          const r = results[i];
          const id = (f: string) => `${uid}-${i}-${f}`;
          return (
            <section key={i} class={`offer-calculator-card ${i === best4 && state.offers.length > 1 ? 'is-best' : ''}`} aria-label={o.name}>
              <div class="offer-calculator-cardhead">
                <input class="name" value={o.name} aria-label="Offer name" maxLength={30} onInput={(e) => upd(i, { name: (e.currentTarget as HTMLInputElement).value })} />
                {state.offers.length > 1 && (
                  <button type="button" class="rm" aria-label={`Remove ${o.name}`} onClick={() => setState((s) => ({ ...s, offers: s.offers.filter((_, k) => k !== i) }))}>✕</button>
                )}
              </div>
              <div class="offer-calculator-fields">
                <Field id={id('fixed')} label="Fixed / base" value={o.fixed} suffix={cur} onInput={(v) => upd(i, { fixed: v })} />
                <Field id={id('other')} label="Other cash / yr" value={o.other} suffix={cur} onInput={(v) => upd(i, { other: v })} />
                <Field id={id('var')} label="Variable (% of fixed)" value={o.varPct} suffix="%" step="1" onInput={(v) => upd(i, { varPct: v })} />
                <Field id={id('pay')} label="Expected payout" value={o.payoutPct} suffix="%" step="5" onInput={(v) => upd(i, { payoutPct: v })} />
                <Field id={id('so1')} label="Sign-on year 1" value={o.signOn1} suffix={cur} onInput={(v) => upd(i, { signOn1: v })} />
                <Field id={id('so2')} label="Sign-on year 2" value={o.signOn2} suffix={cur} onInput={(v) => upd(i, { signOn2: v })} />
                <Field id={id('stock')} label="Stock grant (total)" value={o.stock} suffix={cur} onInput={(v) => upd(i, { stock: v })} />
                <label class="offer-calculator-field" for={id('vest')}>
                  <span>Vesting schedule</span>
                  <select id={id('vest')} value={o.preset} onChange={(e) => setPreset(i, (e.currentTarget as HTMLSelectElement).value as VestPreset)}>
                    <option value="25-25-25-25">25 / 25 / 25 / 25</option>
                    <option value="5-15-40-40">5 / 15 / 40 / 40</option>
                    <option value="10-20-30-40">10 / 20 / 30 / 40</option>
                    <option value="custom">Custom…</option>
                  </select>
                </label>
              </div>
              {o.preset === 'custom' && (
                <div class="offer-calculator-vest">
                  {o.vest.map((v, y) => (
                    <label key={y}>
                      Y{y + 1} %
                      <input type="number" min="0" max="100" step="1" inputMode="decimal" value={v}
                        onInput={(e) => { const nv = o.vest.slice() as Offer['vest']; nv[y] = (e.currentTarget as HTMLInputElement).value; upd(i, { vest: nv }); }} />
                    </label>
                  ))}
                  {Math.abs(r.vestSum - 100) > 0.01 && <p class="warn">Vesting adds up to {r1(r.vestSum)}%, not 100%.</p>}
                </div>
              )}

              <div class="offer-calculator-out">
                <table>
                  <thead><tr><th></th><th>Y1</th><th>Y2</th><th>Y3</th><th>Y4</th></tr></thead>
                  <tbody>
                    <tr><th>Total</th>{r.years.map((y, k) => <td key={k}>{r1(y.total)}</td>)}</tr>
                    <tr class="sub"><th>Cash only</th>{r.years.map((y, k) => <td key={k}>{r1(y.cash)}</td>)}</tr>
                  </tbody>
                </table>
                <dl>
                  <div class="big"><dt>4-year total</dt><dd>{r1(r.total4)} <small>{cur}</small></dd></div>
                  <div><dt>Guaranteed Y1 (fixed + sign-on)</dt><dd>{r1(r.guaranteedY1)}</dd></div>
                  <div><dt>Guaranteed 4-yr</dt><dd>{r1(r.guaranteed4)}</dd></div>
                  <div><dt>Cash Y1 → Y4</dt><dd>{r1(r.years[0].cash)} → {r1(r.years[3].cash)}</dd></div>
                </dl>
                <Chart years={r.years} max={max} cur={cur} name={o.name} />
              </div>
            </section>
          );
        })}
      </div>

      <div class="offer-calculator-legend" aria-hidden="true">
        {PARTS.map((p) => <span key={p.key}><i class={p.cls} /> {p.label}</span>)}
      </div>
      <p class="offer-calculator-note">
        Year total = fixed + fixed × variable% × payout% + that year's sign-on + stock × vest% + other cash.
        Stock assumed flat (no price change); check clawback terms on sign-on bonuses and the cliff on stock.
        Inputs are saved in this browser only.
      </p>
    </div>
  );
}
