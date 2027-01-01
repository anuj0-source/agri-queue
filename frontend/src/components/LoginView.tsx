import { Redeem } from './Workflows';
import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Landmark, Building2, GraduationCap } from 'lucide-react';
import { Campus } from './Campus';
import { apiRequest, setStoredToken } from '../api/client';
import type { UserProfile } from '../types/api';
import { VidyaSetuLogo } from './BrandLogo';

interface LoginViewProps {
  onLoginSuccess: (user: UserProfile) => void;
}

type RoleTab = 'INSTITUTION' | 'AICTE' | 'STUDENT';

const ROLE_PRESETS: Record<RoleTab, { email: string; password: string }> = {
  INSTITUTION: {
    email: 'registrar@piet.edu.in',
    password: 'Inst@2026',
  },
  AICTE: {
    email: 'admin@aicte-india.org',
    password: 'Aicte@2026',
  },
  STUDENT: {
    email: 'aarav.sharma@student.vidyasetu.in',
    password: 'Student@2026',
  },
};

export function LoginView({ onLoginSuccess }: LoginViewProps) {
  const [demo,setDemo]=useState(false);
  const [otp,setOtp]=useState('');
  const [challenge,setChallenge]=useState(false);
  const [roleTab, setRoleTab] = useState<RoleTab>('INSTITUTION');
  const [typedEmail,setEmail]=useState<string>();
  const [typedPassword,setPassword]=useState<string>();
  const email=typedEmail??(demo?ROLE_PRESETS[roleTab].email:'');
  const password=typedPassword??(demo?ROLE_PRESETS[roleTab].password:'');
  useEffect(()=>{
    apiRequest<{demo:boolean}>('/health').then(r=>setDemo(r.data.demo)).catch(()=>{});
  },[]);
  const [visible, setVisible] = useState(false);
  const [forgot,setForgot] = useState(false);
  const [showForgotInfo, setShowForgotInfo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function selectRoleTab(next: RoleTab) {
    setVisible(false);
    setRoleTab(next);setChallenge(false);setOtp('');
    setError(null);
    setShowForgotInfo(false);
    setEmail(undefined);
    setPassword(undefined);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ access_token: string; user: UserProfile }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, otp }),
      });
      setStoredToken(res.data.access_token);
      onLoginSuccess(res.data.user);
    } catch (err) {
      if(err instanceof Error && /authenticator|code already used/i.test(err.message))setChallenge(true);
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }


  return <main className="access">
    <section className="cover">
      <VidyaSetuLogo />
      <div className="cover-title">
        <span className="eyebrow">AICTE · Academic portal</span>
        <h1>Student records<br /><em>&amp; enrolment</em></h1>
      </div>
      <Campus />
    </section>
    <section className="sign-in">
      {showForgotInfo?<Redeem forgot={forgot} back={()=>{setShowForgotInfo(false);setError(null);setPassword('');setOtp('');setChallenge(false);}}/>:<form onSubmit={handleSubmit}>
        <h2>Sign in</h2>
        <p>Select your role and enter your account details.</p>
        <div className="roles" role="group" aria-label="Account type">
          {([
            ['INSTITUTION', Building2, 'Institution'], ['AICTE', Landmark, 'AICTE'], ['STUDENT', GraduationCap, 'Student'],
          ] as const).map(([role, Icon, label]) =>
            <button type="button" key={role} aria-pressed={role === roleTab} onClick={() => selectRoleTab(role)}>
              <Icon size={17} />{label}
            </button>)}
        </div>
        {error && <p role="alert"><AlertCircle size={16}/>{error}</p>}
        <label htmlFor="email">Email address</label>
        <input id="email" type="email" autoComplete="username" required value={email} onChange={event=>setEmail(event.target.value)} />
        <div className="password-label">
          <label htmlFor="password">Password</label>
          <button type="button" aria-expanded={showForgotInfo} onClick={()=>{setForgot(true);setShowForgotInfo(true)}}>Forgot password?</button>
        </div>
        <div className="password-input">
          <input id="password" type={visible?'text':'password'} required autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} />
          <button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button>
        </div>
        {challenge && <label>Authenticator code<input inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={e=>setOtp(e.target.value)} required/></label>}
        <button className="submit" disabled={loading}>{loading ? 'Signing in…' : 'Sign In'}<ArrowRight size={18}/></button>
        {demo && <div className="demo-note"><span>Demo</span>{roleTab === 'STUDENT' ? 'Aarav Sharma' : roleTab === 'AICTE' ? 'AICTE administrator' : 'PIET Pune'} credentials prefilled</div>}
        <button type="button" className="mt-3 text-sm font-semibold text-emerald-800" onClick={()=>{setForgot(false);setShowForgotInfo(true)}}>Activate student account</button>
      </form>}
      <small>All India Council for Technical Education</small>
    </section>
  </main>;
}
