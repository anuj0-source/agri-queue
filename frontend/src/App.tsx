import {createPortal} from 'react-dom';
import {ToastHost, toast} from './components/toastStore';
import { Toaster } from './components/Toaster';
import {Recovery} from './components/Workflows';
import { lazy, Suspense, useEffect, useState } from 'react';
import { apiRequest, clearSession, sessionProof } from './api/client';
import { LoginView } from './components/LoginView';
import type { UserProfile } from './types/api';

const AicteDashboard = lazy(() =>
  import('./components/AicteDashboard').then((m) => ({ default: m.AicteDashboard }))
);
const InstitutionDashboard = lazy(() =>
  import('./components/InstitutionDashboard').then((m) => ({ default: m.InstitutionDashboard }))
);
const StudentWalletView = lazy(() =>
  import('./components/StudentWalletView').then((m) => ({ default: m.StudentWalletView }))
);
function RouteLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen flex items-center justify-center bg-[#EEF4FB] text-sm font-medium text-slate-600"
    >
      Loading VIDYA-SETU workspace...
    </div>
  );
}

export function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [recovery,setRecovery]=useState('');
  useEffect(()=>{
    function issued(event:Event){
      clearSession();
      setUser(null);
      setRecovery((event as CustomEvent<string>).detail);
    }
    window.addEventListener('recovery-issued',issued);
    return ()=>window.removeEventListener('recovery-issued',issued);
  },[]);
  const [checkingSession, setCheckingSession] = useState(true);
  useEffect(() => {
    function expired() {
      setUser(null);
      toast.info('Your session ended. Please sign in again.');
    }
    window.addEventListener('session-expired', expired);
    const controller = new AbortController();
    async function restoreSession() {
      try {
        const res = await apiRequest<UserProfile>('/auth/me', {signal: controller.signal});
        if (!controller.signal.aborted) setUser(res.data);
      } catch {
        if (!controller.signal.aborted) setUser(null);
      } finally {
        if (!controller.signal.aborted) setCheckingSession(false);
      }
    }
    void restoreSession();
    return () => {
      controller.abort();
      window.removeEventListener('session-expired', expired);
    };
  }, []);

  async function handleLogout() {
    const previous = sessionProof();
    try {
      await apiRequest('/auth/logout', {method: 'POST', keepalive: true});
      if (previous === sessionProof()) {
        clearSession();
        setUser(null);
      }
    } catch {
      if (previous === sessionProof()) toast.warning('Could not sign out. Check your connection and try again.');
    }
  }

  const page = renderPage();
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  return <ToastHost.Provider value={setHost}>{page}{host ? createPortal(<Toaster />,host) : <Toaster />}</ToastHost.Provider>;

  function renderPage() {
  if (checkingSession) {
    return <RouteLoader />;
  }

  if(recovery)return <main className="min-h-screen grid place-items-center p-5">
    <section className="vs-card workflow max-w-md">
      <h2>Account security updated</h2>
      <Recovery code={recovery}/>
      <button className="action action-solid" onClick={()=>setRecovery('')}>Sign in again</button>
    </section>
  </main>;
  if (!user) {
    return (
      <LoginView
        onLoginSuccess={setUser}
      />
    );
  }

  return (
    <Suspense fallback={<RouteLoader />}>
      {user.role === 'AICTE_ADMIN' && <AicteDashboard user={user} onLogout={handleLogout} />}
      {user.role === 'INSTITUTION_ADMIN' && (
        <InstitutionDashboard user={user} onLogout={handleLogout} />
      )}
      {user.role === 'STUDENT' && (
        <StudentWalletView
          user={user}
          onLogout={handleLogout}
        />
      )}
    </Suspense>
  );
  }
}

export default App;
