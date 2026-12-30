import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BarChart3,
  BrainCircuit,
  Info,
  Lock,
  Mail,
  QrCode,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiRequest, setStoredToken } from '../api/client';
import type { UserProfile } from '../types/api';
import { AicteEmblem, VidyaSetuLogo } from './BrandLogo';

interface LoginViewProps {
  onLoginSuccess: (user: UserProfile) => void;
  onOpenVerifierPortal: () => void;
}

type RoleTab = 'INSTITUTION' | 'AICTE' | 'STUDENT' | 'VERIFIER';

const ROLE_PRESETS: Record<Exclude<RoleTab, 'VERIFIER'>, { email: string; password: string; hint: string }> = {
  INSTITUTION: {
    email: 'registrar@piet.edu.in',
    password: 'Inst@2026',
    hint: 'Demo Institution: PIET Pune (or try admin@jsmt.edu.in)',
  },
  AICTE: {
    email: 'admin@aicte-india.org',
    password: 'Aicte@2026',
    hint: 'Demo AICTE Regulatory Administrator',
  },
  STUDENT: {
    email: 'aarav.sharma@student.vidyasetu.in',
    password: 'Student@2026',
    hint: 'Demo Student Academic Identity Wallet (Aarav Sharma)',
  },
};

export function LoginView({ onLoginSuccess, onOpenVerifierPortal }: LoginViewProps) {
  const [roleTab, setRoleTab] = useState<RoleTab>('INSTITUTION');
  const [email, setEmail] = useState(ROLE_PRESETS.INSTITUTION.email);
  const [password, setPassword] = useState(ROLE_PRESETS.INSTITUTION.password);
  const [showForgotInfo, setShowForgotInfo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function selectRoleTab(next: RoleTab) {
    setRoleTab(next);
    setError(null);
    setShowForgotInfo(false);
    if (next === 'VERIFIER') return;
    setEmail(ROLE_PRESETS[next].email);
    setPassword(ROLE_PRESETS[next].password);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ access_token: string; user: UserProfile }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setStoredToken(res.data.access_token);
      onLoginSuccess(res.data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#EEF4FB] flex flex-col">
      {/* Top Official Banner matching reference image */}
      <header className="bg-gradient-to-r from-white via-[#F5F9FF] to-white border-b border-[#DCE6F5] px-6 py-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <VidyaSetuLogo size="md" />
          <div className="hidden lg:block text-center">
            <div className="text-base font-extrabold text-[#0B2A6B] tracking-tight">
              National Academic Identity &amp; Student Enrolment Intelligence Platform
            </div>
            <div className="text-xs font-medium text-slate-500">for AICTE-Approved Institutions</div>
          </div>
          <AicteEmblem />
        </div>
      </header>

      {/* Main Split Card */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 sm:py-10 flex items-center">
        <div className="w-full rounded-3xl overflow-hidden shadow-[0_24px_60px_-15px_rgba(11,42,107,0.22)] border border-[#C7D7F2] bg-white grid lg:grid-cols-12">
          {/* Left Royal Blue Hero Illustration */}
          <div className="lg:col-span-6 bg-gradient-to-br from-[#071D4E] via-[#123D9A] to-[#1D56C8] text-white p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden">
            <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-cyan-400/20 blur-3xl pointer-events-none" />
            <div className="absolute -left-16 -bottom-16 h-64 w-64 rounded-full bg-indigo-400/25 blur-3xl pointer-events-none" />

            <div className="relative z-10 space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-3 py-1 text-[11px] font-semibold text-sky-100 backdrop-blur-xs">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" /> APAAR-Anchored National Registry
              </span>
              <h1 className="text-2xl sm:text-3xl font-extrabold leading-tight tracking-tight">
                Trusted &amp; Intelligent Academic Ecosystem for Viksit Bharat
              </h1>
            </div>

            {/* Glowing Layered Academic Books + Graduation Cap */}
            <div className="relative z-10 my-7 flex justify-center">
              <svg viewBox="0 0 280 165" className="w-72 h-40 drop-shadow-2xl" fill="none">
                <defs>
                  <radialGradient id="bookGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <circle cx="140" cy="82" r="78" fill="url(#bookGlow)" />
                <ellipse cx="140" cy="148" rx="96" ry="10" fill="#051336" opacity="0.55" />
                <rect x="52" y="114" width="176" height="25" rx="6" fill="#1E3A8A" stroke="#60A5FA" strokeWidth="1.5" />
                <rect x="64" y="121" width="110" height="4" rx="2" fill="#93C5FD" opacity="0.65" />
                <rect x="66" y="87" width="148" height="25" rx="6" fill="#2563EB" stroke="#93C5FD" strokeWidth="1.5" />
                <rect x="78" y="94" width="95" height="4" rx="2" fill="#DBEAFE" opacity="0.75" />
                <rect x="80" y="60" width="120" height="25" rx="6" fill="#0284C7" stroke="#BAE6FD" strokeWidth="1.5" />
                <path d="M140 12L206 36L140 60L74 36L140 12Z" fill="#F8FAFC" stroke="#38BDF8" strokeWidth="2" />
                <path d="M106 46V60C106 67 121 72 140 72C159 72 174 67 174 60V46" fill="#1D4ED8" stroke="#7DD3FC" strokeWidth="1.5" />
                <line x1="196" y1="39" x2="196" y2="68" stroke="#FBBF24" strokeWidth="2.8" strokeLinecap="round" />
                <circle cx="196" cy="71" r="4" fill="#FBBF24" />
              </svg>
            </div>

            <div className="relative z-10 grid grid-cols-3 gap-2 text-center pt-4 border-t border-white/15 text-[11px]">
              <div className="rounded-xl bg-white/8 py-2 px-1">
                <div className="font-bold text-white">TRUST</div>
                <div className="text-sky-200/80 text-[10px]">APAAR &amp; Audit Chain</div>
              </div>
              <div className="rounded-xl bg-white/8 py-2 px-1">
                <div className="font-bold text-white">INTELLIGENCE</div>
                <div className="text-sky-200/80 text-[10px]">Intake &amp; Duplicates</div>
              </div>
              <div className="rounded-xl bg-white/8 py-2 px-1">
                <div className="font-bold text-white">TRANSPARENCY</div>
                <div className="text-sky-200/80 text-[10px]">QR Verification</div>
              </div>
            </div>
          </div>

          {/* Right White Sign-In Panel */}
          <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center bg-white">
            <div className="max-w-md w-full mx-auto">
              <div className="text-center mb-6">
                <div className="inline-flex justify-center mb-2">
                  <VidyaSetuLogo size="sm" />
                </div>
                <h2 className="text-2xl font-extrabold text-slate-900 mt-2">Welcome Back!</h2>
                <p className="text-xs text-slate-500 mt-1">Sign in to access your VIDYA-SETU dashboard</p>
              </div>

              {/* Role Selector Tabs */}
              <div className="grid grid-cols-4 gap-1 bg-[#EEF4FB] p-1 rounded-xl border border-[#DCE6F5] mb-6">
                {(
                  [
                    ['INSTITUTION', 'Institution'],
                    ['AICTE', 'AICTE'],
                    ['STUDENT', 'Student'],
                    ['VERIFIER', 'Verifier'],
                  ] as Array<[RoleTab, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => selectRoleTab(key)}
                    className={`py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      roleTab === key
                        ? 'bg-white text-[#1D4ED8] shadow-xs border border-[#DCE6F5]'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {roleTab === 'VERIFIER' ? (
                <div className="rounded-2xl border border-[#DCE6F5] bg-[#F7FAFF] p-6 text-center space-y-4">
                  <div className="h-14 w-14 mx-auto rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center shadow-xs">
                    <QrCode className="h-7 w-7" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Employer / External Verifier Portal</h3>
                    <p className="text-xs text-slate-600 mt-1">
                      Verify student academic records using a QR verification token without accessing
                      the restricted central database.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenVerifierPortal}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] hover:from-[#1E40AF] hover:to-[#1D4ED8] text-white font-semibold py-2.5 text-xs shadow-[0_2px_8px_-2px_rgba(29,78,216,0.45),inset_0_1px_0_rgba(255,255,255,0.2)] transition-all duration-150 active:scale-[0.98] cursor-pointer"
                  >
                    Open Verification Portal
                  </button>
                </div>
              ) : (
                <>
                  {error && (
                    <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Enter Email Address
                      </label>
                      <div className="relative">
                        <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          Enter Password
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowForgotInfo(!showForgotInfo)}
                          className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          Forgot Password?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                        <input
                          type="password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                        />
                      </div>
                    </div>

                    {showForgotInfo && (
                      <div className="rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2.5 text-[11px] text-blue-900 flex items-start gap-2">
                        <Info className="h-4 w-4 shrink-0 mt-0.5 text-blue-700" />
                        <span>
                          Account resets are managed by your Institutional Registrar or the AICTE
                          National Nodal Officer for security compliance.
                        </span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] hover:from-[#1E40AF] hover:to-[#1D4ED8] disabled:opacity-60 text-white font-semibold py-2.5 px-4 text-sm shadow-[0_2px_10px_-2px_rgba(29,78,216,0.45),inset_0_1px_0_rgba(255,255,255,0.2)] transition-all duration-150 active:scale-[0.98] cursor-pointer"
                    >
                      {loading ? 'Signing In...' : 'Sign In'}
                    </button>
                  </form>

                  <div className="mt-4 rounded-xl bg-[#F4F8FF] border border-[#DCE6F5] px-3.5 py-2.5 text-[11px] text-slate-600">
                    <strong className="text-[#0B2A6B]">Prefilled Demo:</strong> {ROLE_PRESETS[roleTab].hint}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Bottom Trust Strip */}
      <footer className="bg-[#09235E] text-white py-3.5 px-6">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-around gap-4 text-xs font-medium text-sky-100">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-sky-300" /> Trusted Student Records
          </span>
          <span className="inline-flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-sky-300" /> Enrolment Analytics
          </span>
          <span className="inline-flex items-center gap-2">
            <Lock className="h-4 w-4 text-sky-300" /> Secure Verification
          </span>
          <span className="inline-flex items-center gap-2">
            <BrainCircuit className="h-4 w-4 text-sky-300" /> AI-Powered Insights
          </span>
          <span className="font-bold text-white">Digital India. Empowered Education.</span>
        </div>
      </footer>
    </div>
  );
}
