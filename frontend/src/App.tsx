import {createPortal} from 'react-dom';
import {ToastHost, toast} from './components/toastStore';
import { Toaster } from './components/Toaster';
import {Recovery} from './components/Workflows';
import { lazy, Suspense, useEffect, useState } from 'react';
import { apiRequest, getStoredToken, revokeSession, setStoredToken } from './api/client';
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
      setStoredToken(null);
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
    async function restoreSession() {
      const token = getStoredToken();
      if (!token) {
        setCheckingSession(false);
        return;
      }
      try {
        const res = await apiRequest<UserProfile>('/auth/me');
        if (getStoredToken() === token) setUser(res.data);
      } catch {
        if (getStoredToken() === token) setStoredToken(null);
      } finally {
        setCheckingSession(false);
      }
    }
    void restoreSession();
    return () => window.removeEventListener('session-expired', expired);
  }, []);

  function handleLogout() {
    const token = getStoredToken();
    if (token) void revokeSession(token).catch(() =>
      toast.warning('Signed out locally. The server could not confirm sign-out.')
    );
    setStoredToken(null);
    setUser(null);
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
