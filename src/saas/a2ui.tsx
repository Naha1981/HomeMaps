// A2UI host. Renders agent UI with the REAL Google A2UI packages (Apache-2.0, https://github.com/google/A2UI):
//   @a2ui/react (v0_8 renderer: A2UIProvider, A2UIRenderer) + @a2ui/web_core (A2uiMessageProcessor).
// The UI is data (v0.8 messages: surfaceUpdate, dataModelUpdate, beginRendering) validated against the
// library's standard catalog; text is rendered as plain text, so an agent cannot inject markup or script.
import React, { forwardRef, useImperativeHandle } from 'react';
import { A2UIProvider, A2UIRenderer, useA2UIActions } from '@a2ui/react/v0_8';

export interface A2Component { id: string; component: Record<string, any> }
export type A2Msg =
  | { surfaceUpdate: { surfaceId: string; components: A2Component[] } }
  | { dataModelUpdate: { surfaceId: string; contents: { key: string; valueString?: string; valueNumber?: number; valueBoolean?: boolean }[] } }
  | { beginRendering: { surfaceId: string; root: string } };

type Str = { literalString?: string; path?: string };
export type ActionHandler = (name: string, context: Record<string, any>) => void;
export interface A2Handle { apply: (msgs: A2Msg[]) => void; reset: () => void }


const CSS = `
.a2ui-host{--g:#355241;color:#1D1D1F;font-family:inherit}
.a2ui-host .a2ui-column>section,.a2ui-host .a2ui-column{display:flex;flex-direction:column;gap:12px}
.a2ui-host section{margin:0!important;padding:0}
.a2ui-host p{font-size:14px!important;line-height:1.5!important;color:#1D1D1F!important;margin:0!important;white-space:pre-line}
.a2ui-host .a2ui-textfield>section,.a2ui-host .a2ui-multiplechoice>section{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:6px!important}
.a2ui-host label{font-size:12.5px!important;font-weight:500;color:#6E6E73!important;flex:none!important}
.a2ui-host input:not([type=checkbox]),.a2ui-host select{width:100%;height:48px;padding:0 14px!important;border-radius:12px!important;border:1px solid transparent!important;background:#F5F5F7!important;color:#1D1D1F!important;font-size:16px!important;outline:none;appearance:none;-webkit-appearance:none}
.a2ui-host select{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' fill='none' stroke='%236E6E73' stroke-width='2'%3E%3Cpath d='M1 1l5 5 5-5'/%3E%3C/svg%3E")!important;background-repeat:no-repeat!important;background-position:right 14px center!important;padding-right:36px!important}
.a2ui-host input:focus,.a2ui-host select:focus{border-color:var(--g)!important;background-color:#fff!important;box-shadow:0 0 0 4px rgba(53,82,65,.12)}
.a2ui-host .a2ui-checkbox>section{display:flex!important;align-items:flex-start;gap:10px}
.a2ui-host input[type=checkbox]{width:22px;height:22px;flex:none;margin:0!important;padding:0!important;accent-color:var(--g)}
.a2ui-host .a2ui-checkbox label,.a2ui-host .a2ui-checkbox section{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;min-width:0}
.a2ui-host .a2ui-checkbox label{font-size:12px!important;line-height:1.4!important}
.a2ui-host .a2ui-button button{width:100%;min-height:48px;border-radius:999px!important;border:0;background:var(--g)!important;color:#fff!important;font-size:15px;font-weight:600!important;box-shadow:0 6px 16px rgba(53,82,65,.28);cursor:pointer;opacity:1!important}
.a2ui-host .a2ui-button button p{color:#fff!important;font-size:15px!important;font-weight:600}
.a2ui-host .a2ui-button button:active{transform:scale(.98)}
.a2ui-host .a2ui-card{background:#F5F5F7;border-radius:16px;padding:14px}
.a2ui-host .a2ui-card .a2ui-button button{background:#fff!important;box-shadow:0 1px 8px rgba(0,0,0,.1)}
.a2ui-host .a2ui-card .a2ui-button button p{color:#1D1D1F!important}
.a2ui-host *{font-family:inherit!important}
.a2ui-host .a2ui-card>section{overflow:visible!important;background:transparent!important;padding:0!important;border-radius:0!important}
.a2ui-host h1,.a2ui-host h2,.a2ui-host h3{margin:0}
.a2ui-host .a2ui-text em{font-style:normal;font-size:11.5px;color:#86868B}
`;
let cssDone = false;
function ensureCss() { if (cssDone || typeof document === 'undefined') return; cssDone = true; const el = document.createElement('style'); el.setAttribute('data-a2ui-light', '1'); el.textContent = CSS; document.head.appendChild(el); }

const Inner = forwardRef<A2Handle, { surfaceId: string }>(function Inner({ surfaceId }, ref) {
  const actions = useA2UIActions();
  ensureCss();
  useImperativeHandle(ref, () => ({ apply: (m) => actions.processMessages(m as any), reset: () => actions.clearSurfaces() }), [actions]);
  return <div data-testid="a2ui-surface" className="a2ui-host"><A2UIRenderer surfaceId={surfaceId} /></div>;
});

export const A2Host = forwardRef<A2Handle, { surfaceId: string; onAction: ActionHandler }>(function A2Host({ surfaceId, onAction }, ref) {
  return (
    <A2UIProvider onAction={(m: any) => { const u = m?.userAction; if (u && typeof u.name === 'string') { const c: Record<string, any> = {}; for (const [k, v] of Object.entries(u.context || {})) c[k] = Array.isArray(v) ? v[0] : v; onAction(u.name, c); } }}>
      <Inner ref={ref} surfaceId={surfaceId} />
    </A2UIProvider>
  );
});

// ---- tiny builders so bots stay readable ----
export const lit = (s: string): Str => ({ literalString: s });
export const bind = (k: string): Str => ({ path: '/' + k });
export const T = (id: string, text: string | Str, hint?: string): A2Component => ({ id, component: { Text: { text: typeof text === 'string' ? lit(text) : text, ...(hint ? { usageHint: hint } : {}) } } });
export const Col = (id: string, ids: string[]): A2Component => ({ id, component: { Column: { children: { explicitList: ids } } } });
export const Row = (id: string, ids: string[]): A2Component => ({ id, component: { Row: { children: { explicitList: ids } } } });
export const CardC = (id: string, child: string): A2Component => ({ id, component: { Card: { child } } });
export const Field = (id: string, label: string, k: string, kind?: string): A2Component => ({ id, component: { TextField: { label: lit(label), text: bind(k), ...(kind ? { textFieldType: kind === 'tel' ? 'shortText' : kind } : {}) } } });
export const Choice = (id: string, label: string, k: string, options: [string, string][]): A2Component => ({ id, component: { MultipleChoice: { description: lit(label), selections: bind(k), maxAllowedSelections: 1, options: [['', 'Choose…'], ...options].map(([v, l]) => ({ label: lit(l), value: v })) } } });
export const Check = (id: string, label: string, k: string): A2Component => ({ id, component: { CheckBox: { label: lit(label), value: bind(k) } } });
export const Btn = (id: string, labelId: string, name: string, primary = true, context: { key: string; value: Str }[] = []): A2Component => ({ id, component: { Button: { child: labelId, primary, action: { name, context } } } });
export const data = (surfaceId: string, o: Record<string, string | number | boolean>): A2Msg => ({ dataModelUpdate: { surfaceId, contents: Object.entries(o).map(([key, v]) => (typeof v === 'string' ? { key, valueString: v } : typeof v === 'number' ? { key, valueString: String(v) } : { key, valueBoolean: v })) } });
export const comps = (surfaceId: string, c: A2Component[]): A2Msg => ({ surfaceUpdate: { surfaceId, components: c } });
export const begin = (surfaceId: string, root: string): A2Msg => ({ beginRendering: { surfaceId, root } });

// Set ONE value without clearing the rest of the data model (a root dataModelUpdate replaces the whole model).
export const setp = (surfaceId: string, key: string, v: string): A2Msg => ({ dataModelUpdate: { surfaceId, path: '/' + key, contents: [{ key: '.', valueString: v }] } as any });
