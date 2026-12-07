import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import AgentApp from './saas/AgentApp';
import BuyerListing from './saas/BuyerListing';
import './index.css';
import './saas/saas-theme.css';
import { ThemeProvider } from './saas/ThemeProvider';

// Early global listener and console tap for Google Maps Platform quota / auth limits
(window as any).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};
const origError = console.error;
console.error = (...args: unknown[]) => {
  origError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      {(() => { const q = new URLSearchParams(window.location.search); if (q.get('l')) return <BuyerListing slug={q.get('l')!} />; if (q.get('view') === 'agent') return <AgentApp />; return <App />; })()}
    </ThemeProvider>
  </StrictMode>,
);
