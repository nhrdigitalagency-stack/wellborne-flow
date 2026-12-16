import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __wellborneDeferredInstallPrompt?: Event | null;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.__wellborneDeferredInstallPrompt = e;
  });
  window.addEventListener('appinstalled', () => {
    window.__wellborneDeferredInstallPrompt = null;
  });
}

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
