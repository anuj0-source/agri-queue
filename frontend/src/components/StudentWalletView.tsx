import {Dropdown} from './Dropdown';
import { useToastBridge } from './toastStore';
import { FormModal, FormSection } from './FormModal';
import { usePersistedDraft, useSessionState } from './usePersistedDraft';
import { Records, ConsentSettings } from './Workflows';
import { CampusScene } from './CampusScene';
import { Timeline } from './Timeline';
import { useEffect, useState, type FormEvent } from 'react';
import {
  Check, Download,
  FileText,
  Plus,
  Printer,

  UserCircle2,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import type { StudentWalletData, UserProfile } from '../types/api';
import { AppShell, type NavItem } from './AppShell';
import { ActionButton } from './ActionButton';
import { StatusBadge } from './StatusBadge';

type StudentNav = 'dashboard' | 'profile';
type ProfileTab = 'overview' | 'academic' | 'admission' | 'correction';

const CORR_DEFAULTS = {
  corrField: 'full_name',
  corrValue: '',
  corrNotes: '',
};

export function StudentWalletView({
  user,
  onLogout,
}: {
  user: UserProfile;
  onLogout: () => void;
}) {
  const storageScope = `vs:student:${user.id}`;
  const [activeNav, setActiveNav] = useSessionState<StudentNav>(`${storageScope}:nav`, 'dashboard');
  const [profileTab, setProfileTab] = useSessionState<ProfileTab>(`${storageScope}:tab`, 'overview');
  const [showCorrectionModal, setShowCorrectionModal] = useSessionState<boolean>(`${storageScope}:modal:corr`, false);
  const [submittingCorr, setSubmittingCorr] = useState(false);
  const [wallet, setWallet] = useState<StudentWalletData | null>(null);
  const [selected,setSelected]=useState(0);
  const primaryEnr=wallet?.enrolments.find(e=>e.id===selected)??wallet?.enrolments[0];
  const {
    value: corrDraft,
    setValue: setCorrDraft,
    isDirty: corrDirty,
    clearDraft: clearCorrDraft,
  } = usePersistedDraft(`${storageScope}:draft:correction`, CORR_DEFAULTS);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useToastBridge(error, setError, 'error');
  useToastBridge(message, setMessage, 'success');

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
    if (!wallet || !primaryEnr) return;
    setSubmittingCorr(true);
    try {
      await apiRequest('/student/corrections', {
        method: 'POST',
        body: JSON.stringify({
          enrolment_id: primaryEnr.id,
          requested_field: corrDraft.corrField,
          requested_value: corrDraft.corrValue,
          notes: corrDraft.corrNotes,
        }),
      });
      clearCorrDraft(CORR_DEFAULTS);
      setShowCorrectionModal(false);
      setMessage('Correction request submitted to your institution.');
      await loadWallet();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit correction request.');
    } finally {
      setSubmittingCorr(false);
    }
  }

  function handleDownloadWalletSummary() {
    if (!wallet) return;
    const enr = primaryEnr;
    const lines = [
      'VIDYA-SETU — STUDENT ACADEMIC IDENTITY SUMMARY',
      `Student: ${wallet.identity.full_name}`,
      `Masked APAAR: ${wallet.identity.masked_apaar}`,
      enr ? `Institution: ${enr.institution_name} (${enr.aicte_code})` : '',
      enr ? `Course: ${enr.course_name} - ${enr.branch} (${enr.academic_year})` : '',
      enr ? `Student ID: ${enr.institution_student_id} · Year ${enr.study_year} · Semester ${enr.current_semester}` : '',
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


  const requests=wallet?.correction_requests.filter(r=>r.enrolment_id===primaryEnr?.id)??[];
  return (
    <AppShell
      user={user}
      title="Student Dashboard"
      subtitle="Academic history and profile corrections"
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={(id,target) => {
        setActiveNav(id as StudentNav);
        if(target){setSelected(Number(target.split(':')[1]));}
        if(target?.startsWith('correction:'))setProfileTab('correction');
      }}
      onLogout={onLogout} onRefresh={loadWallet}
    >
      <div className="space-y-6">


        {wallet && wallet.enrolments.length>1 && <label className="workflow block">Selected enrolment
          <Dropdown value={primaryEnr?.id} onChange={e=>{setSelected(+e.target.value);if(corrDraft.corrField==='branch')setCorrDraft({...corrDraft,corrValue:''});}}>
            {wallet.enrolments.map(e=><option key={e.id} value={e.id}>{e.institution_name} · {e.branch} · {e.academic_year} · {e.enrolment_status}</option>)}
          </Dropdown></label>}
        {activeNav === 'dashboard' && wallet && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-6">
              <section className="student-banner">
                <CampusScene />
                <div>
                  <small>APAAR ID · {wallet.identity.masked_apaar}</small>
                  <h2>{wallet.identity.full_name}</h2>
                  {primaryEnr && <p>{primaryEnr.course_name} · {primaryEnr.branch}<br/>{primaryEnr.institution_name}</p>}
                </div>
              </section>

              <Timeline identity={wallet.identity.id} />
            </div>

            <div className="lg:col-span-4 vs-card p-6 space-y-3 h-fit">
              <h3 className="text-sm font-bold text-[#172f29]">Student services</h3>
              <ActionButton icon={<FileText size={16}/>} variant="outline" className="w-full justify-start"
                onClick={() => setShowCorrectionModal(true)}>Request correction</ActionButton>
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

        {wallet && activeNav==='dashboard' && <><Records sid={wallet.identity.id}/><ConsentSettings wallet={wallet}/></>}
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
                      ['academic', 'Academic details'],
                      ['admission', 'Admission info'],
                      ['correction', 'Request correction'],
                    ] as Array<[ProfileTab, string]>
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={profileTab===k} onClick={() => setProfileTab(k)}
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
                <InfoRow label="NRI / OCI / Foreign" value={`${primaryEnr.is_nri ? 'NRI' : 'Non-NRI'} / ${primaryEnr.is_oci ? 'OCI' : 'Non-OCI'} / ${primaryEnr.is_foreign_national?'FN':'Non-FN'}`} />
                <InfoRow label="Study year and semester" value={`Year ${primaryEnr.study_year} · Semester ${primaryEnr.current_semester}`} />
              </div>
            )}

            {profileTab === 'correction' && (
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-[#172f29]">Submitted Correction Requests</h3>
                    <p className="text-slate-500 mt-0.5">
                      Submit official updates to your name, date of birth, or branch for institutional verification.
                    </p>
                  </div>
                  {primaryEnr && !['REMOVED','TRANSFERRED'].includes(primaryEnr.enrolment_status) && (
                    <ActionButton
                      variant="primary"
                      size="sm"
                      icon={<Plus className="h-3.5 w-3.5" />}
                      onClick={() => setShowCorrectionModal(true)}
                    >
                      New correction request
                    </ActionButton>
                  )}
                </div>

                {requests.length === 0 ? (
                  <div className="rounded-xl border border-[#dee6e0] bg-[#f7f9f7] p-6 text-center text-slate-500">
                    No correction requests submitted yet for this enrolment.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {requests.map((cr) => (
                      <div key={cr.id} className="rounded-xl border border-[#dee6e0] bg-[#f7f9f7] p-3.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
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
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

      </div>

      <FormModal
        open={showCorrectionModal && Boolean(primaryEnr) && !['REMOVED','TRANSFERRED'].includes(primaryEnr?.enrolment_status??'')}
        onClose={() => {
          clearCorrDraft(CORR_DEFAULTS);
          setShowCorrectionModal(false);
        }}
        onSubmit={handleSubmitCorrection}
        eyebrow={primaryEnr ? `${primaryEnr.institution_name} · ${primaryEnr.academic_year}` : 'Student Profile'}
        title="Request record correction"
        subtitle="Your institution's registrar will verify supporting details and record the decision in the audit trail."
        icon={<FileText size={19} />}
        size="md"
        submitLabel={submittingCorr ? 'Submitting…' : 'Submit correction request'}
        submitIcon={<Check className="h-4 w-4" />}
        submitting={submittingCorr}
        isDirty={corrDirty}
        onReset={() => clearCorrDraft(CORR_DEFAULTS)}
      >
        <FormSection columns={2}>
          <div>
            <label htmlFor="corr-field">Field to Correct *</label>
            <Dropdown
              id="corr-field"
              value={corrDraft.corrField}
              onChange={(e) => setCorrDraft({ ...corrDraft, corrField: e.target.value, corrValue: '' })}
            >
              <option value="full_name">Full Name</option>
              <option value="dob">Date of Birth</option>
              <option value="branch">Branch / Specialization</option>
            </Dropdown>
          </div>
          <div>
            <label htmlFor="correction-value">
              {corrDraft.corrField === 'dob' ? 'Correct Date of Birth *' : 'Requested Value *'}
            </label>
            {corrDraft.corrField === 'branch' ? (
              <Dropdown
                id="correction-value"
                required
                value={corrDraft.corrValue}
                onChange={(e) => setCorrDraft({ ...corrDraft, corrValue: e.target.value })}
              >
                <option value="">
                  {primaryEnr?.branches.length ? 'Select branch' : 'No other branch configured for this programme'}
                </option>
                {primaryEnr?.branches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </Dropdown>
            ) : (
              <input
                id="correction-value"
                type={corrDraft.corrField === 'dob' ? 'date' : 'text'}
                required
                value={corrDraft.corrValue}
                onChange={(e) => setCorrDraft({ ...corrDraft, corrValue: e.target.value })}
                placeholder={corrDraft.corrField === 'full_name' ? 'Enter corrected full name' : undefined}
              />
            )}
          </div>
          <div className="vs-field-span-full">
            <label htmlFor="corr-notes">Supporting Explanation *</label>
            <textarea
              id="corr-notes"
              required
              minLength={3}
              rows={3}
              value={corrDraft.corrNotes}
              onChange={(e) => setCorrDraft({ ...corrDraft, corrNotes: e.target.value })}
              placeholder="Explain why this record needs correction (minimum 3 characters)"
            />
          </div>
        </FormSection>
      </FormModal>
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
