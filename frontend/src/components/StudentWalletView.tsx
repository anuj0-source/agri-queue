import { Campus } from './Campus';
import { Timeline } from './Timeline';
import { useEffect, useState, type FormEvent } from 'react';
import {
  Check, Download,
  FileText,
  Printer,

  UserCircle2,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import type { StudentWalletData, UserProfile } from '../types/api';
import { AppShell, type NavItem } from './AppShell';
import { ActionButton } from './ActionButton';
import { StatusBadge } from './StatusBadge';

type StudentNav = 'dashboard' | 'profile';
type ProfileTab = 'overview' | 'academic' | 'admission' | 'verification' | 'correction';

export function StudentWalletView({
  user,
  onLogout,
}: {
  user: UserProfile;
  onLogout: () => void;
}) {
  const [activeNav, setActiveNav] = useState<StudentNav>('dashboard');
  const [profileTab, setProfileTab] = useState<ProfileTab>('overview');
  const [wallet, setWallet] = useState<StudentWalletData | null>(null);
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
    { id: 'profile', label: 'Student profile', icon: <FileText className="h-4 w-4" />, section: 'Academic Identity' },
  ];

  const attempts = wallet?.verification_logs.filter(log => !log.is_mock) ?? [];
  const primaryEnr = wallet?.enrolments[0];
  return (
    <AppShell
      user={user}
      title="Student Dashboard"
      subtitle="Academic history and profile corrections"
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={(id) => setActiveNav(id as StudentNav)}
      onLogout={onLogout} onRefresh={loadWallet}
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


        {activeNav === 'dashboard' && wallet && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-6">
              <section className="student-banner">
                <Campus />
                <div>
                  <small>APAAR ID · {wallet.identity.masked_apaar}</small>
                  <h2>{wallet.identity.full_name}</h2>
                  {primaryEnr && <p>{primaryEnr.course_name} · {primaryEnr.branch}<br/>{primaryEnr.institution_name}</p>}
                </div>
              </section>

              <Timeline identity={wallet.identity.id} />
            </div>

            <div className="lg:col-span-4 vs-card p-6 space-y-3 h-fit">
              <h3 className="text-sm font-bold text-[#172f29]">Quick actions</h3>
              <ActionButton icon={<FileText size={16}/>} variant="outline" className="w-full justify-start"
                onClick={()=>{setProfileTab('correction');setActiveNav('profile');}}>Request correction</ActionButton>
              <ActionButton
                variant="secondary"
                size="md"
                className="w-full justify-start py-2.5 h-10"
                icon={<Download className="h-4 w-4 text-blue-700" />}
                onClick={handleDownloadWalletSummary}
              >
                Download summary
              </ActionButton>
            </div>
          </div>
        )}

        {activeNav === 'profile' && wallet && (
          <div className="vs-card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-extrabold text-[#172f29]">{wallet.identity.full_name}</h2>
                <p className="text-xs font-mono text-slate-500">APAAR ID: {wallet.identity.masked_apaar}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap gap-1 bg-[#f2f5f2] p-1 rounded-xl">
                  {(
                    [
                      ['overview', 'Overview'],
                      ['academic', 'Academic Details'],
                      ['admission', 'Admission Info'],
                      ...(attempts.length ? [['verification', 'Verification History']] : []),
                      ['correction', 'Request Correction'],
                    ] as Array<[ProfileTab, string]>
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setProfileTab(k)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        profileTab === k
                          ? 'bg-white text-[#1c6758] shadow-xs'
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
                <InfoRow label="APAAR Status" value={wallet.identity.apaar_verification_status.toLowerCase().replaceAll('_',' ')} />
                {attempts.length > 0 && <InfoRow label="Verification Source" value={attempts[0].provider_name} />}
              </div>
            )}

            {profileTab === 'academic' && (
              <div className="space-y-3">
                {wallet.enrolments.map((e) => (
                  <div key={e.id} className="rounded-xl border border-[#dee6e0] bg-[#f7f9f7] p-4 grid sm:grid-cols-3 gap-3 text-xs">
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
                {attempts.length === 0 ? (
                  <p className="text-slate-500">No verification attempts logged yet.</p>
                ) : (
                  attempts.map((vl) => (
                    <div key={vl.id} className="rounded-xl border border-[#dee6e0] bg-[#f7f9f7] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 flex items-center gap-2">
                          <span>{vl.provider_name}</span>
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
                      onChange={(e) => { setCorrField(e.target.value); setCorrValue(''); }}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    >
                      <option value="full_name">Full Name</option>
                      <option value="dob">Date of Birth</option>
                      <option value="branch">Branch / Specialization</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="correction-value" className="block font-semibold text-slate-700 mb-1">
                      {corrField === 'dob' ? 'Correct date of birth' : 'Requested Value'} *
                    </label>
                    <input
                      id="correction-value"
                      type={corrField === 'dob' ? 'date' : 'text'}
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
                  <h3 className="font-bold text-[#172f29]">Submitted Requests</h3>
                  {wallet.correction_requests.length === 0 ? (
                    <p className="text-slate-500">No correction requests submitted yet.</p>
                  ) : (
                    wallet.correction_requests.map((cr) => (
                      <div key={cr.id} className="rounded-xl border border-[#dee6e0] bg-[#f7f9f7] p-3 space-y-1">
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

      </div>
    </AppShell>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#f7f9f7] border border-[#dee6e0] px-4 py-3">
      <div className="text-[11px] font-semibold uppercase text-slate-400">{label}</div>
      <div className="font-bold text-slate-900 mt-1">{value}</div>
    </div>
  );
}
