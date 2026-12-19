import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    const msg =
      event.reason instanceof Error
        ? event.reason.message
        : String(event.reason ?? '');
    if (msg.includes('WebSocket closed without opened')) {
      event.preventDefault();
    }
  });
  if ('serviceWorker' in navigator) {
    registerSW({ immediate: true });
  }
}

createRoot(document.getElementById('root')!).render(<App />);
