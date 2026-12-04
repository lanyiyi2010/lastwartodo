import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AccessGate } from './components/AccessGate';
import { createBrowserEnvironment } from './env/browser';
import './index.css';

const env = createBrowserEnvironment();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AccessGate
      env={env}
      expectedPasscodeHash={import.meta.env.VITE_ACCESS_PASSCODE_HASH}
    />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`)
    .catch(() => {});
}
