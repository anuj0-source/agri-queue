import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Printer,
  QrCode,
  Share2,
  ShieldCheck,
  Trash2,
  UserCircle2,
  Wallet,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { apiRequest } from '../api/client';
import type { QrTokenCreated, StudentWalletData, UserProfile } from '../types/api';
import { AppShell, type NavItem } from './AppShell';
import { ActionButton } from './ActionButton';
import { CardReviews } from './CardReviews';
import { StatusBadge } from './StatusBadge';

type StudentNav = 'dashboard' | 'profile' | 'wallet' | 'activity';
type ProfileTab = 'overview' | 'academic' | 'admission' | 'verification' | 'correction';

const CONSENT_OPTIONS = [
  { key: 'full_name', label: 'Full Name' },
  { key: 'masked_apaar', label: 'Masked APAAR ID' },
  { key: 'institution_name', label: 'Institution Name' },
  { key: 'course_name', label: 'Course' },
  { key: 'branch', label: 'Branch / Specialization' },
  { key: 'admission_year', label: 'Admission Year' },
  { key: 'enrolment_status', label: 'Enrolment Status' },
  { key: 'apaar_verification_status', label: 'APAAR Verification Status' },
];

export function StudentWalletView({
  user,
  onLogout,
  onOpenVerificationToken,
}: {
  user: UserProfile;
  onLogout: () => void;
  onOpenVerificationToken: (rawToken: string) => void;
}) {
  const [activeNav, setActiveNav] = useState<StudentNav>('dashboard');
  const [profileTab, setProfileTab] = useState<ProfileTab>('overview');
  const [wallet, setWallet] = useState<StudentWalletData | null>(null);
  const [audience, setAudience] = useState<'EMPLOYER' | 'HIGHER_EDUCATION' | 'OTHER'>('EMPLOYER');
  const [expiresHours, setExpiresHours] = useState<number>(72);
  const [selectedFields, setSelectedFields] = useState<string[]>(
    CONSENT_OPTIONS.map((o) => o.key)
  );
  const [latestQr, setLatestQr] = useState<QrTokenCreated | null>(null);
  const [copied, setCopied] = useState(false);
  const [corrField, setCorrField] = useState('full_name');
  const [corrValue, setCorrValue] = useState('');
  const [corrNotes, setCorrNotes] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadWallet() {
    setError(null);
    try {
      const res = await apiRequest<StudentWalletData>('/student/wallet');
      setWallet(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load academic wallet.');
    }
  }

  useEffect(() => {
    let cancelled = false;
    apiRequest<StudentWalletData>('/student/wallet')
      .then((res) => {
        if (!cancelled) {
          setWallet(res.data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load academic wallet.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleGenerateQr() {
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<QrTokenCreated>('/student/qr-tokens', {
        method: 'POST',
        body: JSON.stringify({
          audience,
          consented_fields: selectedFields,
          expires_in_hours: expiresHours,
        }),
      });
      setLatestQr(res.data);
      setActiveNav('wallet');
      setMessage('Verification QR token generated with your selected consent scope.');
      await loadWallet();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate QR token.');
    }
  }

  async function handleRevokeToken(tokenId: number) {
    try {
      await apiRequest(`/student/qr-tokens/${tokenId}`, { method: 'DELETE' });
      if (latestQr?.id === tokenId) setLatestQr(null);
      setMessage('Verification token revoked immediately.');
      await loadWallet();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke token.');
    }
  }

  async function handleSubmitCorrection(e: FormEvent) {
    e.preventDefault();
    if (!wallet || wallet.enrolments.length === 0) return;
    try {
      await apiRequest('/student/corrections', {
        method: 'POST',
        body: JSON.stringify({
          enrolment_id: wallet.enrolments[0].id,
          requested_field: corrField,
          requested_value: corrValue,
          notes: corrNotes,
        }),
      });
      setCorrValue('');
      setCorrNotes('');
      setMessage('Correction request submitted to your institution.');
      await loadWallet();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit correction request.');
    }
  }

  function handleDownloadWalletSummary() {
    if (!wallet) return;
    const enr = wallet.enrolments[0];
    const lines = [
      'VIDYA-SETU — STUDENT ACADEMIC IDENTITY SUMMARY',
      `Student: ${wallet.identity.full_name}`,
      `Masked APAAR: ${wallet.identity.masked_apaar}`,
      `APAAR Status: ${wallet.identity.apaar_verification_status}`,
      enr ? `Institution: ${enr.institution_name} (${enr.aicte_code})` : '',
      enr ? `Course: ${enr.course_name} - ${enr.branch} (${enr.academic_year})` : '',
      enr ? `Enrolment Status: ${enr.enrolment_status}` : '',
    ].filter(Boolean);
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vidya_setu_academic_wallet.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <UserCircle2 className="h-4 w-4" />, section: 'Academic Identity' },
    { id: 'profile', label: 'Student Profile', icon: <FileText className="h-4 w-4" />, section: 'Academic Identity' },
    { id: 'wallet', label: 'Academic Wallet', icon: <Wallet className="h-4 w-4" />, section: 'Verification' },
    { id: 'activity', label: 'Verification Activity', icon: <Activity className="h-4 w-4" />, section: 'Verification' },
  ];

  const primaryEnr = wallet?.enrolments[0];
  const verifyUrl = latestQr ? `${window.location.origin}/?verify=${latestQr.raw_token}` : '';

  async function handleCopyLink() {
    if (!verifyUrl) return;
    await navigator.clipboard.writeText(verifyUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <AppShell
      user={user}
      title="Student Dashboard"
      subtitle="APAAR-anchored academic identity, consent controls & QR verification"
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={(id) => setActiveNav(id as StudentNav)}
      onLogout={onLogout}
    >
      <div className="space-y-6">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            {error}
          </div>
        )}
        {message && (
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs text-teal-800">
            {message}
          </div>
        )}

        {wallet && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/85 px-4 py-2.5 text-xs text-blue-950 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-blue-700 shrink-0" />
            <span>{wallet.wallet_notice}</span>
          </div>
        )}

        {activeNav === 'dashboard' && wallet && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-6">
              {/* Digital Academic Smart Card */}
              <div className="rounded-2xl overflow-hidden shadow-md border border-[#C7D7F2] bg-gradient-to-br from-[#0B2A6B] via-[#1543A0] to-[#1D4ED8] text-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 pb-4 mb-5">
                  <div className="flex items-center gap-2 text-xs font-bold tracking-wider uppercase text-sky-200">
                    <ShieldCheck className="h-4 w-4 text-emerald-300" /> VIDYA-SETU Academic Identity
                  </div>
                  <StatusBadge status={wallet.identity.apaar_verification_status} />
                </div>

                <div className="flex flex-wrap items-center gap-5">
                  <div className="relative h-20 w-20 rounded-2xl bg-white/15 border border-white/25 text-white text-2xl font-extrabold flex items-center justify-center shrink-0">
                    {wallet.identity.full_name
                      .split(' ')
                      .map((p) => p[0])
                      .join('')
                      .slice(0, 2)}
                    <span className="absolute -bottom-1.5 -right-1.5 h-6 w-6 rounded-full bg-emerald-400 border-2 border-[#0B2A6B] flex items-center justify-center">
                      <CheckCircle2 className="h-3.5 w-3.5 text-slate-950" />
                    </span>
                  </div>
                  <div className="flex-1 min-w-[200px] space-y-1.5">
                    <h2 className="text-2xl font-extrabold tracking-tight">{wallet.identity.full_name}</h2>
                    <div className="inline-flex items-center gap-2 rounded-lg bg-white/10 border border-white/15 px-3 py-1 text-xs font-mono text-sky-100">
                      APAAR: {wallet.identity.masked_apaar}
                    </div>
                    {primaryEnr && (
                      <p className="text-xs text-sky-100/90 pt-1">
                        {primaryEnr.course_name} ({primaryEnr.branch}) • {primaryEnr.institution_name}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <CardReviews role="student" />
              <div className="vs-card p-6">
                <h3 className="text-sm font-bold text-[#0B2A6B] mb-6">Your Academic Journey</h3>
                <div className="relative">
                  <div className="hidden sm:block absolute top-5 left-12 right-12 h-1 bg-gradient-to-r from-emerald-400 via-blue-500 to-slate-200 rounded-full" />
                  <div className="grid sm:grid-cols-3 gap-4 relative z-10">
                    <div className="rounded-xl bg-[#F4F8FF] border border-[#DCE6F5] p-4 flex sm:flex-col items-center sm:text-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs">
                        <CheckCircle2 className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900">Admitted</div>
                        <div className="text-[11px] text-slate-500">
                          {primaryEnr ? primaryEnr.admission_date : '—'}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#F4F8FF] border border-blue-200 p-4 flex sm:flex-col items-center sm:text-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-[#1D4ED8] text-white flex items-center justify-center shadow-xs">
                        <GraduationCap className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          {primaryEnr?.enrolment_status || 'ACTIVE'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Semester {primaryEnr?.current_semester ?? 1} • Current
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 flex sm:flex-col items-center sm:text-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-slate-200 text-slate-500 flex items-center justify-center">
                        <CheckCircle2 className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900">Expected Graduation</div>
                        <div className="text-[11px] text-slate-500">
                          {primaryEnr ? primaryEnr.admission_year + 4 : '—'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 vs-card p-6 space-y-3 h-fit">
              <h3 className="text-sm font-bold text-[#0B2A6B]">Quick Actions</h3>
              <ActionButton
                variant="secondary"
                size="md"
                className="w-full justify-start py-2.5 h-10"
                icon={<Download className="h-4 w-4 text-blue-700" />}
                onClick={handleDownloadWalletSummary}
              >
                Download Wallet Summary
              </ActionButton>
              <ActionButton
                variant="primary"
                size="md"
                className="w-full justify-start py-2.5 h-10"
                icon={<QrCode className="h-4 w-4" />}
                onClick={handleGenerateQr}
              >
                Generate QR
              </ActionButton>
              <ActionButton
                variant="outline"
                size="md"
                className="w-full justify-start py-2.5 h-10"
                icon={<Share2 className="h-4 w-4 text-blue-700" />}
                onClick={() => setActiveNav('wallet')}
              >
                Share Profile
              </ActionButton>
            </div>
          </div>
        )}

        {activeNav === 'profile' && wallet && (
          <div className="vs-card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-extrabold text-[#0B2A6B]">{wallet.identity.full_name}</h2>
                <p className="text-xs font-mono text-slate-500">APAAR ID: {wallet.identity.masked_apaar}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap gap-1 bg-[#EEF4FB] p-1 rounded-xl">
                  {(
                    [
                      ['overview', 'Overview'],
                      ['academic', 'Academic Details'],
                      ['admission', 'Admission Info'],
                      ['verification', 'Verification History'],
                      ['correction', 'Request Correction'],
                    ] as Array<[ProfileTab, string]>
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setProfileTab(k)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        profileTab === k
                          ? 'bg-white text-[#1D4ED8] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <ActionButton
                  variant="outline"
                  size="sm"
                  icon={<Printer className="h-3.5 w-3.5" />}
                  onClick={() => window.print()}
                >
                  Print
                </ActionButton>
              </div>
            </div>

            {profileTab === 'overview' && (
              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <InfoRow label="Date of Birth" value={wallet.identity.dob} />
                <InfoRow label="Gender" value={wallet.identity.gender || 'Not specified'} />
                <InfoRow label="APAAR Status" value={wallet.identity.apaar_verification_status} />
                <InfoRow label="Verification Source" value={wallet.identity.verification_source} />
              </div>
            )}

            {profileTab === 'academic' && (
              <div className="space-y-3">
                {wallet.enrolments.map((e) => (
                  <div key={e.id} className="rounded-xl border border-[#DCE6F5] bg-[#F7FAFF] p-4 grid sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{e.institution_name}</div>
                      <div className="text-slate-500">{e.aicte_code} • {e.state}</div>
                    </div>
                    <div>
                      <div className="font-semibold text-slate-800">{e.course_name} — {e.branch}</div>
                      <div className="text-slate-500">Roll ID: {e.institution_student_id} • {e.academic_year}</div>
                    </div>
                    <div className="flex items-center sm:justify-end">
                      <StatusBadge status={e.enrolment_status} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {profileTab === 'admission' && primaryEnr && (
              <div className="grid sm:grid-cols-3 gap-4 text-xs">
                <InfoRow label="Admission Date" value={primaryEnr.admission_date} />
                <InfoRow label="Admission Category" value={primaryEnr.admission_category} />
                <InfoRow label="Seat Category" value={primaryEnr.seat_category} />
                <InfoRow label="Supernumerary Seat" value={primaryEnr.is_supernumerary ? 'Yes' : 'No'} />
                <InfoRow label="NRI / OCI / Foreign" value={`${primaryEnr.is_nri ? 'NRI' : 'Non-NRI'} / ${primaryEnr.is_oci ? 'OCI' : 'Non-OCI'}`} />
                <InfoRow label="Current Semester" value={`Semester ${primaryEnr.current_semester}`} />
              </div>
            )}

            {profileTab === 'verification' && (
              <div className="space-y-2.5 text-xs">
                {wallet.verification_logs.length === 0 ? (
                  <p className="text-slate-500">No verification attempts logged yet.</p>
                ) : (
                  wallet.verification_logs.map((vl) => (
                    <div key={vl.id} className="rounded-xl border border-[#DCE6F5] bg-[#F7FAFF] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 flex items-center gap-2">
                          <span>{vl.provider_name}</span>
                          {vl.is_mock && (
                            <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                              MOCK SANDBOX
                            </span>
                          )}
                        </div>
                        <div className="text-slate-600 mt-0.5">{vl.details?.message || vl.outcome}</div>
                      </div>
                      <div className="text-right">
                        <StatusBadge status={vl.outcome} />
                        <div className="text-[11px] text-slate-500 mt-1">
                          {new Date(vl.attempted_at).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {profileTab === 'correction' && (
              <div className="grid lg:grid-cols-2 gap-6 text-xs">
                <form onSubmit={handleSubmitCorrection} className="space-y-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Field to Correct</label>
                    <select
                      value={corrField}
                      onChange={(e) => setCorrField(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    >
                      <option value="full_name">Full Name</option>
                      <option value="dob">Date of Birth (YYYY-MM-DD)</option>
                      <option value="branch">Branch / Specialization</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Requested Value *</label>
                    <input
                      required
                      value={corrValue}
                      onChange={(e) => setCorrValue(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Supporting Explanation *</label>
                    <textarea
                      required
                      minLength={3}
                      value={corrNotes}
                      onChange={(e) => setCorrNotes(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                      rows={3}
                    />
                  </div>
                  <ActionButton type="submit" variant="primary" size="md" icon={<Check className="h-3.5 w-3.5" />}>
                    Submit Correction Request
                  </ActionButton>
                </form>

                <div className="space-y-2.5">
                  <h3 className="font-bold text-[#0B2A6B]">Submitted Requests</h3>
                  {wallet.correction_requests.length === 0 ? (
                    <p className="text-slate-500">No correction requests submitted yet.</p>
                  ) : (
                    wallet.correction_requests.map((cr) => (
                      <div key={cr.id} className="rounded-xl border border-[#DCE6F5] bg-[#F7FAFF] p-3 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900">
                            {cr.requested_field} → {cr.requested_value}
                          </span>
                          <StatusBadge status={cr.status} />
                        </div>
                        <p className="text-slate-600">{cr.notes}</p>
                        {cr.reviewer_notes && (
                          <p className="text-blue-800 font-medium">Reviewer: {cr.reviewer_notes}</p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {activeNav === 'wallet' && wallet && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 vs-card p-6 space-y-5">
              <h2 className="text-sm font-bold text-[#0B2A6B]">Student Academic Wallet &amp; Selective Consent</h2>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-1.5">Share with:</div>
                  <select
                    value={audience}
                    onChange={(e) => setAudience(e.target.value as 'EMPLOYER' | 'HIGHER_EDUCATION' | 'OTHER')}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="EMPLOYER">Employer</option>
                    <option value="HIGHER_EDUCATION">Higher Education</option>
                    <option value="OTHER">Other Authorized Body</option>
                  </select>
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-1.5">Token Expiration:</div>
                  <select
                    value={expiresHours}
                    onChange={(e) => setExpiresHours(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value={24}>24 Hours</option>
                    <option value={72}>72 Hours (3 Days)</option>
                    <option value={168}>7 Days</option>
                    <option value={720}>30 Days</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-2">Select Fields to Disclose:</div>
                <div className="grid sm:grid-cols-2 gap-2 text-xs">
                  {CONSENT_OPTIONS.map((opt) => {
                    const checked = selectedFields.includes(opt.key);
                    return (
                      <label
                        key={opt.key}
                        className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 cursor-pointer hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedFields((prev) =>
                              checked ? prev.filter((k) => k !== opt.key) : [...prev, opt.key]
                            )
                          }
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <ActionButton
                variant="primary"
                size="md"
                className="w-full h-10"
                icon={<QrCode className="h-4 w-4" />}
                onClick={handleGenerateQr}
              >
                Generate Unpredictable Verification QR
              </ActionButton>
            </div>

            <div className="lg:col-span-6 space-y-4">
              {latestQr ? (
                <div className="vs-card bg-gradient-to-br from-[#F4F8FF] via-white to-[#EEF7FF] p-6 flex flex-wrap items-center gap-6">
                  <div className="bg-white p-3.5 rounded-2xl border border-[#DCE6F5] shadow-sm">
                    <QRCodeSVG value={verifyUrl} size={136} />
                  </div>
                  <div className="flex-1 min-w-[200px] space-y-2 text-xs">
                    <div className="font-extrabold text-[#0B2A6B] text-base">{wallet.identity.full_name}</div>
                    <div className="font-mono text-blue-800 font-semibold">APAAR: {wallet.identity.masked_apaar}</div>
                    {primaryEnr && (
                      <div className="text-slate-600">
                        {primaryEnr.course_name} • {primaryEnr.institution_name}
                      </div>
                    )}
                    <div className="text-slate-600">
                      Scope: <strong>{latestQr.audience}</strong> • Expires{' '}
                      {new Date(latestQr.expires_at).toLocaleDateString()}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <ActionButton
                        variant="success"
                        size="sm"
                        icon={<ExternalLink className="h-3.5 w-3.5" />}
                        onClick={() => onOpenVerificationToken(latestQr.raw_token)}
                      >
                        Verify Now
                      </ActionButton>
                      <ActionButton
                        variant="outline"
                        size="sm"
                        icon={copied ? <Check className="h-3.5 w-3.5 text-teal-600" /> : <Copy className="h-3.5 w-3.5" />}
                        onClick={() => void handleCopyLink()}
                      >
                        {copied ? 'Copied' : 'Copy URL'}
                      </ActionButton>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="vs-card p-6 text-xs text-slate-500 text-center">
                  Click &quot;Generate Unpredictable Verification QR&quot; to issue a scannable token. No PII is embedded inside the QR payload.
                </div>
              )}

              <div className="vs-card p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#0B2A6B]">Issued QR Tokens</h3>
                  {wallet.qr_tokens.some((t) => !t.revoked_at) && (
                    <ActionButton
                      variant="pill-rose"
                      size="xs"
                      icon={<Trash2 className="h-3 w-3" />}
                      onClick={async () => {
                        setError(null);
                        try {
                          const res = await apiRequest<{ revoked_count: number }>(
                            '/student/qr-tokens/revoke-all',
                            { method: 'POST' }
                          );
                          setLatestQr(null);
                          setMessage(`Revoked all ${res.data.revoked_count} active QR token(s).`);
                          await loadWallet();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Failed to revoke tokens.');
                        }
                      }}
                    >
                      Revoke All Active
                    </ActionButton>
                  )}
                </div>
                {wallet.qr_tokens.length === 0 ? (
                  <p className="text-xs text-slate-500">No verification tokens issued yet.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {wallet.qr_tokens.map((t) => (
                      <div key={t.id} className="rounded-xl border border-slate-200 px-3.5 py-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-mono font-semibold text-slate-900">
                              {t.token_preview} • {t.audience}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Expires {new Date(t.expires_at).toLocaleDateString()}
                            </div>
                          </div>
                          {t.revoked_at ? (
                            <StatusBadge status="SUSPENDED" />
                          ) : (
                            <ActionButton
                              variant="pill-rose"
                              size="xs"
                              icon={<Trash2 className="h-3 w-3" />}
                              onClick={() => handleRevokeToken(t.id)}
                            >
                              Revoke
                            </ActionButton>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {t.consented_fields.map((f) => (
                            <span key={f} className="rounded bg-[#EEF4FB] text-slate-700 px-1.5 py-0.5 text-[10px]">
                              {f.replace(/_/g, ' ')}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeNav === 'activity' && wallet && (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="vs-card p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
                  <QrCode className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 font-medium">Total Issued Tokens</div>
                  <div className="text-xl font-extrabold text-slate-900 tabular-nums">{wallet.qr_tokens.length}</div>
                </div>
              </div>
              <div className="vs-card p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 font-medium">Active QR Tokens</div>
                  <div className="text-xl font-extrabold text-slate-900 tabular-nums">
                    {wallet.qr_tokens.filter((t) => !t.revoked_at).length}
                  </div>
                </div>
              </div>
              <div className="vs-card p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                  <Activity className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 font-medium">External Scans</div>
                  <div className="text-xl font-extrabold text-slate-900 tabular-nums">
                    {wallet.verification_activity.length}
                  </div>
                </div>
              </div>
            </div>

            <div className="vs-card p-6 space-y-4">
              <h2 className="text-sm font-bold text-[#0B2A6B]">Verification Activity Log</h2>
            {wallet.verification_activity.length === 0 ? (
              <p className="text-xs text-slate-500">No external verifications recorded yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {wallet.verification_activity.map((act) => (
                  <div key={act.id} className="rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">{act.verifier_label}</div>
                      <div className="text-slate-500">Disclosed: {act.accessed_fields.join(', ')}</div>
                    </div>
                    <div className="text-slate-500">{new Date(act.accessed_at).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#F7FAFF] border border-[#DCE6F5] px-4 py-3">
      <div className="text-[11px] font-semibold uppercase text-slate-400">{label}</div>
      <div className="font-bold text-slate-900 mt-1">{value}</div>
    </div>
  );
}
