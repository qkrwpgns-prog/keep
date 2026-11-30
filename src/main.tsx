import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/app.css';
import { App } from './App';
import { AuthProvider } from './lib/auth';
import { ToastProvider } from './lib/toast';
import { registerSW } from 'virtual:pwa-register';

// 앱 업데이트: 새 버전이 올라오면 바로 받아 새로고침한다(쓰던 초안은 기기에 저장돼 그대로 남음).
// 홈 화면 앱·카톡처럼 오래 켜 두는 경우를 위해 30분마다, 그리고 화면으로 돌아올 때마다 새 버전을 확인한다.
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => { if (navigator.onLine) void reg.update().catch(() => {}); };
    setInterval(check, 30 * 60e3);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  },
});

// 예전 주소 형식(#p-…, #s=…)으로 들어오면 홈으로
if (/^#(p-|s=|u=)/.test(location.hash)) history.replaceState(null, '', location.pathname + '#/');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ToastProvider>
  </StrictMode>,
);
