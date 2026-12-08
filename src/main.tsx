import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { CustomerViewerRoot } from './components/CustomerViewerRoot';
import { installMobileViewportAndKeyboardGuard } from './utils/mobileQaRuntime';
import './index.css';

const BootMiniViewer: React.FC = () => {
  useEffect(() => {
    const cleanup = installMobileViewportAndKeyboardGuard();
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      let refreshing = false;
      const hadController = Boolean(navigator.serviceWorker.controller);
      const onControllerChange = () => {
        if (!hadController || refreshing) return;
        refreshing = true;
        window.location.reload();
      };
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
      navigator.serviceWorker
        .register('./sw.js?v=53', { updateViaCache: 'none' })
        .then((reg) => {
          if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          reg.addEventListener('updatefound', () => {
            const nw = reg.installing;
            if (!nw) return;
            nw.addEventListener('statechange', () => {
              if (nw.state === 'installed' && navigator.serviceWorker.controller) {
                nw.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          });
          reg.update().catch(() => {});
        })
        .catch(() => {});
      return () => {
        cleanup();
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      };
    }
    return cleanup;
  }, []);
  return <CustomerViewerRoot />;
};

createRoot(document.getElementById('root')!).render(<BootMiniViewer />);
