// NahaLabs industry pages. Every screen is drawn by the real Google A2UI renderer (@a2ui/react v0_8 + @a2ui/web_core).
// The screens are FIXED, approved cards written by us (no AI writes copy, no company lookup, no tracking, no cookies).
// A button can only trigger one of four named actions; links open only from the approved list below.
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { A2Host, A2Handle, A2Component, T, Col, CardC, Btn, comps, begin } from '../src/saas/a2ui';

type Ind = 'insurance' | 'logistics' | 'realestate';
const MAIL = 'ai-solutions@nahalabs.co.za';
const LINKS: Record<string, string> = {
  cargoiq: 'https://cargoiq.nahalabs.co.za',
  pvbuyer: 'https://www.nahalabs.co.za/s/property-vision-living',
  pvagent: 'https://www.nahalabs.co.za/s/property-vision-agent-demo',
};
const SUBJECT: Record<Ind, string> = { insurance: 'Free 6-month claims review', logistics: 'CargoIQ freight evidence', realestate: 'Property Vision for my listings' };
const NAME: Record<Ind, string> = { insurance: 'Insurance', logistics: 'Logistics and freight', realestate: 'Real estate' };
const IDS = Object.keys(NAME) as Ind[];

const lit = (s: string) => ({ literalString: s });
const Button = (id: string, label: string, name: string, ctx: Record<string, string>, primary = true): A2Component[] => [
  T(id + 'L', label),
  { id, component: { Button: { child: id + 'L', primary, action: { name, context: Object.entries(ctx).map(([key, v]) => ({ key, value: lit(v) })) } } } },
];
// A fixed card: bold title line then plain text.
const Card = (id: string, title: string, body: string): A2Component[] => [CardC(id, id + 'c'), Col(id + 'c', [id + 't', id + 'b']), T(id + 't', title, 'h4'), T(id + 'b', body)];

type Card = [string, string];
interface Screen { title: string; lead: string; cards: Card[]; actions: { label: string; name: string; ctx: Record<string, string>; primary?: boolean }[]; note: string }
const SCREENS: Record<Ind, Screen> = {
  insurance: {
    title: 'Insurance: find the money leaking out of your claims',
    lead: 'We review your own claims from the last 6 months, find where money leaked, and back every finding with evidence you can check.',
    cards: [
      ['The offer', 'R0 upfront. We take 15% of the savings you verify, and nothing else. If you verify nothing, you pay nothing.'],
      ['What we need from you', 'Your closed claims for the last 6 months, shared on terms we agree in writing first.'],
      ['What is proven, and what is not', 'We have not yet run this review for an insurer, so there are no case studies here and we will not invent any. Our claims evidence app, ClaimTrace, is still in development and is not part of this offer.'],
    ],
    actions: [{ label: 'Ask for the free review', name: 'email', ctx: { ind: 'insurance' } }],
    note: 'Pilot terms. Savings count only once you have checked the evidence.',
  },
  logistics: {
    title: 'Freight: put delay and demurrage disputes on one evidence timeline',
    lead: 'CargoIQ lines up what happened, where, and which party\'s clock counts, using your own documents. Every statement is tagged with its source.',
    cards: [
      ['What works today', 'A case register, an evidence timeline with source tags, document upload with a SHA-256 fingerprint, contradiction checks, a demurrage calculator and an evidence pack.'],
      ['What is proven, and what is not', 'The live demo runs on made-up records. CargoIQ is at pilot stage with no paying customers yet. It does not replace your TMS, ERP or port systems.'],
    ],
    actions: [{ label: 'Open the demo (made-up records)', name: 'open', ctx: { link: 'cargoiq' } }, { label: 'Talk to us about a pilot', name: 'email', ctx: { ind: 'logistics' }, primary: false }],
    note: 'CargoIQ is built for Southern African freight, starting with disputes over delay, demurrage and detention.',
  },
  realestate: {
    title: 'Real estate: answer every buyer while they are still looking',
    lead: 'Property Vision gives each listing a buyer page with six helpers: matching homes, price estimate, repayments, neighbourhood, viewing request and a buyer-readiness check.',
    cards: [
      ['What you get', 'Buyers ask for a viewing in two taps and it reaches you on WhatsApp. Your dashboard shows which buyers look ready, and pins your listings on a satellite map with For sale, Under offer and Sold.'],
      ['What is proven, and what is not', 'Built and tested by us. The demo uses sample data and says so on screen. Room photo sorting is done by AI and you can correct it. It is early stage and not yet in use by paying agents.'],
    ],
    actions: [{ label: 'Try the buyer page', name: 'open', ctx: { link: 'pvbuyer' } }, { label: 'Try the agent demo', name: 'open', ctx: { link: 'pvagent' }, primary: false }, { label: 'Ask about Property Vision', name: 'email', ctx: { ind: 'realestate' }, primary: false }],
    note: 'Free to try. No sign-in needed for either demo.',
  },
};

const chooser = (): A2Component[] => [
  Col('root', ['h', 'l', ...IDS.map((i) => 'b_' + i), 'oth', 'n']),
  T('h', 'Your industry?', 'h2'),
  T('l', 'Pick one. You see the part of NahaLabs that fits it, and what is proven.'),
  ...IDS.flatMap((i) => Button('b_' + i, NAME[i], 'select', { ind: i })),
  ...Button('oth', 'Another industry', 'email', { ind: 'other' }, false),
  T('n', 'NahaLabs is a revenue protection and recovery company.'),
];
const screen = (i: Ind): A2Component[] => {
  const s = SCREENS[i];
  return [
    Col('root', ['h', 'l', ...s.cards.map((_, k) => 'c' + k), ...s.actions.map((_, k) => 'a' + k), 'bk', 'n']),
    T('h', s.title, 'h2'), T('l', s.lead),
    ...s.cards.flatMap(([t, b], k) => Card('c' + k, t, b)),
    ...s.actions.flatMap((a, k) => Button('a' + k, a.label, a.name, a.ctx, a.primary !== false)),
    ...Button('bk', 'Choose a different industry', 'back', {}, false),
    T('n', s.note),
  ];
};

function indFromUrl(): Ind | null {
  const q = new URLSearchParams(window.location.search);
  for (const k of ['i', 'industry', 'utm_content']) {
    const v = (q.get(k) || '').toLowerCase().replace(/[^a-z]/g, '');
    if (v === 'insurance') return 'insurance'; if (v === 'logistics' || v === 'freight') return 'logistics'; if (v === 'realestate' || v === 'property') return 'realestate';
  }
  return null;
}

function App() {
  const host = useRef<A2Handle>(null);
  const [ind, setInd] = useState<Ind | null>(indFromUrl());
  const draw = (i: Ind | null) => { host.current?.reset(); host.current?.apply([comps('s', i ? screen(i) : chooser()), begin('s', 'root')]); };
  useEffect(() => { const t = setTimeout(() => draw(ind), 30); return () => clearTimeout(t); }, [ind]); // eslint-disable-line react-hooks/exhaustive-deps
  const onAction = (name: string, c: Record<string, any>) => {
    const v = String(c.ind || c.link || '');
    if (name === 'select' && IDS.includes(v as Ind)) { const u = new URL(window.location.href); u.searchParams.set('i', v); window.history.replaceState(null, '', u); setInd(v as Ind); window.scrollTo({ top: 0 }); }
    else if (name === 'back') { const u = new URL(window.location.href); ['i', 'industry', 'utm_content'].forEach((k) => u.searchParams.delete(k)); window.history.replaceState(null, '', u); setInd(null); window.scrollTo({ top: 0 }); }
    else if (name === 'open' && LINKS[v]) window.open(LINKS[v], '_blank', 'noopener');
    else if (name === 'email') { const subj = (IDS.includes(v as Ind) ? SUBJECT[v as Ind] : 'NahaLabs enquiry'); window.location.href = `mailto:${MAIL}?subject=${encodeURIComponent(subj)}`; }
  };
  return (
    <>
      <div className="hd"><img src="https://www.nahalabs.co.za/nahalabs-logo.svg" alt="NahaLabs" /><p>a revenue protection and recovery company</p></div>
      <div className="sc" data-testid="ind-screen" data-industry={ind || 'chooser'}><A2Host ref={host} surfaceId="s" onAction={onAction} /></div>
      <p className="ft">This page uses no cookies and no tracking. Every card is written by NahaLabs. Nothing is generated for you and no company lookup is done. Email: {MAIL}</p>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
