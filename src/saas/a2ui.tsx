// Minimal A2UI renderer (Google A2UI, Apache-2.0, https://github.com/google/A2UI).
// Speaks the v0.8 message shapes: surfaceUpdate, dataModelUpdate, beginRendering.
// The UI is DATA validated against a fixed catalog; unknown component types render nothing and
// all text is rendered as plain text, so an agent can never inject markup or script.
import React, { useCallback, useReducer } from 'react';

type Str = { literalString?: string; path?: string };
type Num = { literalNumber?: number; path?: string };
export interface A2Component { id: string; component: Record<string, any> }
export type A2Msg =
  | { surfaceUpdate: { surfaceId: string; components: A2Component[] } }
  | { dataModelUpdate: { surfaceId: string; contents: { key: string; valueString?: string; valueNumber?: number; valueBoolean?: boolean }[] } }
  | { beginRendering: { surfaceId: string; root: string } };

export interface Surface { components: Record<string, Record<string, any>>; data: Record<string, string | number | boolean>; root: string | null }
const empty = (): Surface => ({ components: {}, data: {}, root: null });

export function applyMsg(s: Surface, m: A2Msg): Surface {
  if ('surfaceUpdate' in m) {
    const c = { ...s.components };
    for (const x of m.surfaceUpdate.components) if (x && typeof x.id === 'string' && x.component && typeof x.component === 'object') c[x.id] = x.component;
    return { ...s, components: c };
  }
  if ('dataModelUpdate' in m) {
    const d = { ...s.data };
    for (const e of m.dataModelUpdate.contents) {
      if (e.valueString !== undefined) d[e.key] = e.valueString;
      else if (e.valueNumber !== undefined) d[e.key] = e.valueNumber;
      else if (e.valueBoolean !== undefined) d[e.key] = e.valueBoolean;
    }
    return { ...s, data: d };
  }
  if ('beginRendering' in m) return { ...s, root: m.beginRendering.root };
  return s;
}

type Act = { type: 'msgs'; msgs: A2Msg[] } | { type: 'set'; key: string; value: string | number | boolean } | { type: 'reset' };
function reducer(s: Surface, a: Act): Surface {
  if (a.type === 'reset') return empty();
  if (a.type === 'set') return { ...s, data: { ...s.data, [a.key]: a.value } };
  return a.msgs.reduce(applyMsg, s);
}
export function useSurface(initial: A2Msg[] = []) {
  const [s, d] = useReducer(reducer, initial, (i) => i.reduce(applyMsg, empty()));
  return { surface: s, apply: useCallback((msgs: A2Msg[]) => d({ type: 'msgs', msgs }), []), set: useCallback((key: string, value: string | number | boolean) => d({ type: 'set', key, value }), []), reset: useCallback(() => d({ type: 'reset' }), []) };
}

export type ActionHandler = (name: string, context: Record<string, any>) => void;

const val = (s: Surface, v: Str | Num | undefined): string => {
  if (!v) return '';
  const o = v as any;
  if (typeof o.path === 'string') { const x = s.data[o.path.replace(/^\//, '')]; return x === undefined ? '' : String(x); }
  if (o.literalString !== undefined) return String(o.literalString);
  if (o.literalNumber !== undefined) return String(o.literalNumber);
  return '';
};
const key = (p: string | undefined) => (p || '').replace(/^\//, '');

const field = 'w-full h-12 px-3.5 rounded-xl bg-[#F5F5F7] text-[16px] text-[#1D1D1F] outline-none border border-transparent focus:border-[#355241] focus:bg-white focus:ring-4 focus:ring-[#355241]/10';

function Node({ id, s, set, onAction, depth }: { id: string; s: Surface; set: (k: string, v: string | number | boolean) => void; onAction: ActionHandler; depth: number }) {
  const def = s.components[id];
  if (!def || depth > 12) return null;
  const [type] = Object.keys(def);
  const p = def[type] || {};
  const kids = (): string[] => (Array.isArray(p.children?.explicitList) ? p.children.explicitList.filter((x: unknown) => typeof x === 'string') : []);
  const render = (cid: string) => <Node key={cid} id={cid} s={s} set={set} onAction={onAction} depth={depth + 1} />;
  switch (type) {
    case 'Column': return <div className="flex flex-col gap-2.5">{kids().map(render)}</div>;
    case 'Row': return <div className="flex flex-wrap items-center gap-2">{kids().map(render)}</div>;
    case 'Card': return <div className="rounded-2xl bg-[#F5F5F7] p-3.5">{typeof p.child === 'string' && render(p.child)}</div>;
    case 'Divider': return <hr className="border-black/[0.06]" />;
    case 'Text': {
      const t = val(s, p.text);
      const h = p.usageHint;
      if (h === 'h3') return <h3 className="text-[16px] font-semibold text-[#1D1D1F]">{t}</h3>;
      if (h === 'caption') return <p className="text-[11.5px] leading-snug text-[#86868B]">{t}</p>;
      if (h === 'big') return <p className="text-2xl font-bold text-[#355241]">{t}</p>;
      return <p className="text-[14px] leading-relaxed text-[#1D1D1F] whitespace-pre-line">{t}</p>;
    }
    case 'TextField': {
      const k = key(p.text?.path); const type2 = p.textFieldType === 'number' ? 'number' : p.textFieldType === 'date' ? 'date' : p.textFieldType === 'tel' ? 'tel' : 'text';
      const label = val(s, p.label);
      return (
        <label className="block text-[12.5px] text-[#6E6E73]">
          <span className="block mb-1.5 font-medium">{label}</span>
          <input data-a2={k} aria-label={label} type={type2} inputMode={type2 === 'number' ? 'decimal' : type2 === 'tel' ? 'tel' : undefined} className={field} value={val(s, p.text)} onChange={(e) => set(k, type2 === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value)} />
        </label>
      );
    }
    case 'MultipleChoice': {
      const k = key(p.selections?.path); const cur = val(s, p.selections);
      const opts: { label: Str; value: string }[] = Array.isArray(p.options) ? p.options : [];
      return (
        <div className="flex flex-col gap-1.5">
          {p.label && <span className="text-[12.5px] font-medium text-[#6E6E73]">{val(s, p.label)}</span>}
          <div className="flex flex-wrap gap-1.5" role="radiogroup">
            {opts.map((o) => <button key={o.value} type="button" role="radio" aria-checked={cur === o.value} data-a2opt={`${k}:${o.value}`} onClick={() => set(k, o.value)} className={`min-h-[44px] px-4 rounded-full text-[14px] font-medium transition ${cur === o.value ? 'bg-[#355241] text-white shadow-[0_4px_12px_rgba(53,82,65,0.3)]' : 'bg-white text-[#1D1D1F] shadow-[0_1px_6px_rgba(0,0,0,0.1)]'}`}>{val(s, o.label)}</button>)}
          </div>
        </div>
      );
    }
    case 'CheckBox': {
      const k = key(p.value?.path);
      return <label className="flex items-start gap-2 text-[12px] leading-snug text-[#6E6E73]"><input data-a2={k} type="checkbox" checked={s.data[k] === true} onChange={(e) => set(k, e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-[#355241]" /><span>{val(s, p.label)}</span></label>;
    }
    case 'Button': {
      const label = typeof p.child === 'string' && s.components[p.child]?.Text ? val(s, s.components[p.child].Text.text) : 'OK';
      const act = p.action || {};
      return <button type="button" data-a2act={act.name} onClick={() => { const ctx: Record<string, any> = {}; for (const c of act.context || []) ctx[c.key] = c.value?.path ? s.data[key(c.value.path)] : c.value?.literalString ?? c.value?.literalNumber; onAction(String(act.name || ''), ctx); }} className={`min-h-[48px] px-5 rounded-full text-[15px] font-semibold transition active:scale-[0.98] ${p.primary ? 'bg-[#355241] text-white shadow-[0_6px_16px_rgba(53,82,65,0.28)]' : 'bg-white text-[#1D1D1F] shadow-[0_1px_8px_rgba(0,0,0,0.1)]'}`}>{label}</button>;
    }
    default: return null; // not in the catalog: ignored by design
  }
}

export function A2Surface({ surface, set, onAction }: { surface: Surface; set: (k: string, v: string | number | boolean) => void; onAction: ActionHandler }) {
  if (!surface.root) return null;
  return <div data-testid="a2ui-surface"><Node id={surface.root} s={surface} set={set} onAction={onAction} depth={0} /></div>;
}

// ---- tiny builders so bots stay readable ----
export const lit = (s: string): Str => ({ literalString: s });
export const bind = (k: string): Str => ({ path: '/' + k });
export const T = (id: string, text: string | Str, hint?: string): A2Component => ({ id, component: { Text: { text: typeof text === 'string' ? lit(text) : text, ...(hint ? { usageHint: hint } : {}) } } });
export const Col = (id: string, ids: string[]): A2Component => ({ id, component: { Column: { children: { explicitList: ids } } } });
export const Row = (id: string, ids: string[]): A2Component => ({ id, component: { Row: { children: { explicitList: ids } } } });
export const CardC = (id: string, child: string): A2Component => ({ id, component: { Card: { child } } });
export const Field = (id: string, label: string, k: string, kind?: string): A2Component => ({ id, component: { TextField: { label: lit(label), text: bind(k), ...(kind ? { textFieldType: kind } : {}) } } });
export const Choice = (id: string, label: string, k: string, options: [string, string][]): A2Component => ({ id, component: { MultipleChoice: { label: lit(label), selections: bind(k), maxAllowedSelections: 1, options: options.map(([v, l]) => ({ label: lit(l), value: v })) } } });
export const Check = (id: string, label: string, k: string): A2Component => ({ id, component: { CheckBox: { label: lit(label), value: bind(k) } } });
export const Btn = (id: string, labelId: string, name: string, primary = true, context: { key: string; value: Str }[] = []): A2Component => ({ id, component: { Button: { child: labelId, primary, action: { name, context } } } });
export const data = (surfaceId: string, o: Record<string, string | number | boolean>): A2Msg => ({ dataModelUpdate: { surfaceId, contents: Object.entries(o).map(([key, v]) => (typeof v === 'string' ? { key, valueString: v } : typeof v === 'number' ? { key, valueNumber: v } : { key, valueBoolean: v })) } });
export const comps = (surfaceId: string, c: A2Component[]): A2Msg => ({ surfaceUpdate: { surfaceId, components: c } });
export const begin = (surfaceId: string, root: string): A2Msg => ({ beginRendering: { surfaceId, root } });
