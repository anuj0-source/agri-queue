import { Toaster } from './components/Toaster';
import {Recovery} from './components/Workflows';
import { lazy, Suspense, useEffect, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from './api/client';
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
  const [recovery,setRecovery]=useState('');
  useEffect(()=>{
    function issued(event:Event){
      handleLogout();
      setRecovery((event as CustomEvent<string>).detail);
    }
    window.addEventListener('recovery-issued',issued);
    return ()=>window.removeEventListener('recovery-issued',issued);
  },[]);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  useEffect(() => {
    async function restoreSession() {
      const token = getStoredToken();
      if (!token) {
        setCheckingSession(false);
        return;
      }
      try {
        const res = await apiRequest<UserProfile>('/auth/me');
        setUser(res.data);
      } catch {
        setStoredToken(null);
      } finally {
        setCheckingSession(false);
      }
    }
    void restoreSession();
  }, []);

  function handleLogout() {
    setStoredToken(null);
    setUser(null);
  }

  const page = renderPage();
  return <>{page}<Toaster /></>;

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
