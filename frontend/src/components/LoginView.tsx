import { Redeem } from './Workflows';
import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Check, LockKeyhole, Mail } from 'lucide-react';
import { CampusScene } from './CampusScene';
import { MetricArt } from './MetricArt';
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
        <h1>Student records<br /><em>&amp; enrolment<svg viewBox="0 0 370 18" aria-hidden="true"><path fill="#edaa4f" d="M2 14Q150 -9 356 8Q377 11 353 13Q188 6 7 18Z"/></svg></em></h1>
      </div>
      <div className="campus-poster">
        <CampusScene />
        <svg className="paper-flight" viewBox="0 0 310 150" aria-hidden="true" fill="none">
          <path d="M5 135C145 158 177 45 118 60S127 176 245 57" stroke="#428574" strokeWidth="2.5" strokeDasharray="6 8" strokeLinecap="round"/>
          <g stroke="#154d43" strokeWidth="3" strokeLinejoin="round">
            <path fill="#ffcd71" d="M206 34 298 7 267 84 244 53Z"/>
            <path fill="#e88743" d="M244 53 235 77 234 48 298 7Z"/>
            <path fill="#fff2c8" d="M235 77 244 53 253 65Z"/>
          </g>
        </svg>
      </div>
    </section>
    <section className="sign-in">
      {showForgotInfo?<Redeem institution={roleTab === 'INSTITUTION'} forgot={forgot} back={()=>{setShowForgotInfo(false);setError(null);setPassword('');setOtp('');setChallenge(false);}}/>:<form onSubmit={handleSubmit}>
        <h2>Sign in</h2>
        <p>Choose your role to continue.</p>
        <div className="roles" role="group" aria-label="Account type">
          {([
            ['INSTITUTION', 'Institution'], ['AICTE', 'AICTE'], ['STUDENT', 'Student'],
          ] as const).map(([role, label]) =>
            <button type="button" key={role} aria-pressed={role === roleTab} onClick={() => selectRoleTab(role)}>
              {role === 'AICTE' ?
                <svg className="metric-art" viewBox="0 0 72 64" stroke="#194741" strokeWidth="2.3" strokeLinejoin="round" fill="#fffae7" aria-hidden="true">
                  <circle cx="36" cy="32" r="29" fill="#f9eacb" stroke="none"/>
                  <path fill="#ffc36b" d="M8 24 36 6 64 24v3H8Z"/>
                  <circle cx="36" cy="18" r="4"/>
                  {[14,27,40,53].map(x=><rect key={x} x={x} y="27" width="6" height="22"/>)}
                  <path fill="#6cb59f" d="M10 49H62V53H66V57H6V53H10Z"/>
                </svg> :
                <MetricArt kind={role === 'STUDENT' ? 'Users' : 'Building2'} utilisation={0}/>}
              {label}
              {role === roleTab && <Check className="role-check" size={15} aria-hidden="true"/>}
            </button>)}
        </div>
        {error && <p role="alert"><AlertCircle size={16}/>{error}</p>}
        <label htmlFor="email">Email address</label>
        <div className="access-field">
          <Mail size={17} aria-hidden="true"/>
          <input id="email" type="email" autoComplete="username" required value={email} onChange={event=>setEmail(event.target.value)} />
        </div>
        <div className="password-label">
          <label htmlFor="password">Password</label>
          <button type="button" aria-expanded={showForgotInfo} onClick={()=>{setForgot(true);setShowForgotInfo(true)}}>Forgot password?</button>
        </div>
        <div className="password-input access-field">
          <LockKeyhole size={17} aria-hidden="true"/>
          <input id="password" type={visible?'text':'password'} required autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} />
          <button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button>
        </div>
        {challenge && <label>Authenticator code<input inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={e=>setOtp(e.target.value)} required/></label>}
        <button className="submit" disabled={loading}>{loading ? 'Signing in…' : 'Sign In'}<ArrowRight size={18}/></button>
        {demo && <div className="demo-note"><span>Demo</span>{roleTab === 'STUDENT' ? 'Aarav Sharma' : roleTab === 'AICTE' ? 'AICTE administrator' : 'PIET Pune'} credentials prefilled</div>}
        {roleTab !== 'AICTE' && <button type="button" className="activate-link" onClick={()=>{setForgot(false);setShowForgotInfo(true)}}>Activate {roleTab === 'INSTITUTION' ? 'institution' : 'student'} account <ArrowRight size={15}/></button>}
      </form>}
      <small>All India Council for Technical Education</small>
    </section>
  </main>;
}
