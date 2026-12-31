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

  if (checkingSession) {
    return <RouteLoader />;
  }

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

export default App;
