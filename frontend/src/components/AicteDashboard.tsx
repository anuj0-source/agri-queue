import { toast, useToastBridge } from './toastStore';
import { FormModal, FormSection } from './FormModal';
import { usePersistedDraft, useSessionState } from './usePersistedDraft';
import { ReportLibrary } from './ReportLibrary';
import { ReviewActions } from './ReviewActions';
import { InputField } from './InputField';
import { CollegeDirectory, StudentDirectory } from './StudentDirectory';
import {Performance} from './Performance';
import {Outlook} from './Outlook';
import { Overview } from './Overview';
import { listAll } from '../api/client';
import { useEffect, useState, type FormEvent } from 'react';
import {

  Ban,
  Building2,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  } from 'lucide-react';
import { useConfirmation } from './useConfirmation';
import { ActionButton } from './ActionButton';
import { apiRequest } from '../api/client';
import type {
  AnomalyItem,
  AuditEventItem,
  DuplicateFlag,
  EnrolmentRecord,
  Institution,
  InstitutionQualitySummary,
  NationalOverview,
  UserProfile,
} from '../types/api';
import { AppShell, type NavItem } from './AppShell';
import {
  DonutBreakdownChart,
  HorizontalBarList,
  MiniScoreRing,
  StackedRatioBar,

} from './Charts';
import { StatusBadge } from './StatusBadge';
import { StudentHistoryPanel } from './StudentHistoryPanel';

type AicteNav =
  | 'dashboard'
  | 'institutions'
  | 'students'
  | 'analytics'
  | 'anomalies'
  | 'reports'
  | 'settings';

const INST_DEFAULTS = {
  aicte_code: '',
  aicte_approval_ref: '',
  name: '',
  institution_type: 'Engineering & Technology',
  state: '',
  district: '',
  address: '',
  contact_email: '',
  contact_phone: '',
  admin_name: '',
};

export function AicteDashboard({
  user,
  onLogout,
}: {
  user: UserProfile;
  onLogout: () => void;
}) {
  const storageScope = `vs:v2:aicte:${user.id}`;
  const { ask, confirmation } = useConfirmation();
  const [activeNav, setActiveNav] = useSessionState<AicteNav>(`${storageScope}:nav`, 'dashboard');
  const [overview, setOverview] = useState<NationalOverview | null>(null);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateFlag[]>([]);
  const [anomalies, setAnomalies] = useState<AnomalyItem[]>([]);
  const [qualityScores, setQualityScores] = useState<InstitutionQualitySummary[]>([]);
  const [students, setStudents] = useState<EnrolmentRecord[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEventItem[]>([]);
  const [chainResult, setChainResult] = useState<{
    valid: boolean;
    checked_events: number;
    reason: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  useToastBridge(error, setError, 'error');
  useToastBridge(actionMsg, setActionMsg, 'success');

  const [analyticsSubTab, setAnalyticsSubTab] = useState<
    'overview' | 'performance' | 'outlook' | 'courses' | 'compliance' | 'quality'
  >('overview');
  const [roster, setRoster] = useState<number | null>(null);
  const [alertFilter, setAlertFilter] = useState<'ALL' | 'OPEN' | 'CROSS_INSTITUTION'>('ALL');
  const [institutionQuery,setInstitutionQuery] = useState("");
  const [showNewInst, setShowNewInst] = useSessionState<boolean>(`${storageScope}:modal:new-inst`, false);
  const [registeringInst, setRegisteringInst] = useState(false);
  const {
    value: instForm,
    setValue: setInstForm,
    isDirty: instDirty,
    clearDraft: clearInstDraft,
  } = usePersistedDraft(`${storageScope}:draft:new-inst-v2`, INST_DEFAULTS);
  const [historyStudent, setHistoryStudent] = useState<EnrolmentRecord | null>(null);


  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [ov, inst, dup, stu, aud, anom, qual] = await Promise.all([
        apiRequest<NationalOverview>('/analytics/national-overview'),
        listAll<Institution>('/institutions'),
        apiRequest<DuplicateFlag[]>('/validation/duplicates'),
        apiRequest<EnrolmentRecord[]>('/enrolments?dashboard=true'),
        apiRequest<AuditEventItem[]>('/analytics/audit-events?limit=40'),
        apiRequest<AnomalyItem[]>('/intelligence/anomalies'),
        apiRequest<InstitutionQualitySummary[]>('/intelligence/quality-scores'),
      ]);
      setOverview(ov.data);
      setInstitutions(inst.data);
      setDuplicates(dup.data);
      setStudents(stu.data);
      setAuditEvents(aud.data);
      setAnomalies(anom.data);
      setQualityScores(qual.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load AICTE dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiRequest<NationalOverview>('/analytics/national-overview'),
      listAll<Institution>('/institutions'),
      apiRequest<DuplicateFlag[]>('/validation/duplicates'),
      apiRequest<EnrolmentRecord[]>('/enrolments?dashboard=true'),
      apiRequest<AuditEventItem[]>('/analytics/audit-events?limit=40'),
      apiRequest<AnomalyItem[]>('/intelligence/anomalies'),
      apiRequest<InstitutionQualitySummary[]>('/intelligence/quality-scores'),
    ])
      .then(([ov, inst, dup, stu, aud, anom, qual]) => {
        if (!cancelled) {
          setOverview(ov.data);
          setInstitutions(inst.data);
          setDuplicates(dup.data);
          setStudents(stu.data);
          setAuditEvents(aud.data);
          setAnomalies(anom.data);
          setQualityScores(qual.data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load AICTE dashboard.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleStatusChange(instId: number, nextStatus: 'APPROVED' | 'SUSPENDED' | 'REMOVED') {
    setActionMsg(null);
    try {
      await apiRequest(`/institutions/${instId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          approval_status: nextStatus,
          reason: `AICTE administrator updated approval status to ${nextStatus}.`,
        }),
      });
      setActionMsg(`Institution #${instId} updated to ${nextStatus}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  }

  function showInvitation(email: string, ready: boolean) {
    if (ready) toast.success(email, {title: 'Activation code queued', artwork: 'mail'});
    else toast.warning('Invitation queued for ' + email + '. Delivery will start once SMTP is configured.');
  }

  async function resendInvitation(id: number, email: string) {
    if (!await ask({
      title: 'Resend activation code?',
      description: 'A new code will be emailed to ' + email + '. The previous code will stop working.',
      action: 'Resend code', tone: 'send',
    })) return;
    try {
      const res = await apiRequest<{mail_ready:boolean}>('/institutions/' + id + '/resend-activation', {method:'POST'});
      showInvitation(email, res.data.mail_ready);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not resend the invitation.');
    }
    await loadAll();
  }

  async function handleRegisterInstitution(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setActionMsg(null);
    setRegisteringInst(true);
    try {
      const invitation = await apiRequest<{created_admin_email:string;mail_ready:boolean}>('/institutions', {
        method: 'POST',
        body: JSON.stringify({
          ...instForm,
          approval_status: 'APPROVED',
          admin_name: instForm.admin_name || null,
        }),
      });
      clearInstDraft(INST_DEFAULTS);
      setShowNewInst(false);
      showInvitation(invitation.data.created_admin_email, invitation.data.mail_ready);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setRegisteringInst(false);
    }
  }

  async function handleVerifyAuditChain() {
    try {
      const res = await apiRequest<{ valid: boolean; checked_events: number; reason: string }>(
        '/analytics/audit-verify-chain'
      );
      setChainResult(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audit chain verification failed.');
    }
  }

  const openDupCount = duplicates.filter((d) => d.investigation_status === 'OPEN').length;

  // Link by the source flag before filtering so resolved flags cannot reappear as open findings.
  const flagIds = new Set(duplicates.map(flag => flag.id));
  const linked = new Map<number, AnomalyItem>();
  const standalone = anomalies.filter(a => {
    const id = a.evidence.duplicate_flag_id;
    if (typeof id !== 'number' || !flagIds.has(id)) return true;
    linked.set(id, a);
    return false;
  });
  const findings = standalone.filter(a => alertFilter === 'ALL' || (alertFilter === 'OPEN'
    ? a.investigation_status === 'OPEN' : a.evidence.flag_type === 'CROSS_INSTITUTION'));
  const records = new Map(students.map(s => [s.id, s]));
  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', section: 'Overview' },
    { id: 'institutions', label: 'Institutions', section: 'Registry' },
    { id: 'students', label: 'Students', section: 'Registry' },
    { id: 'analytics', label: 'Analytics', section: 'Intelligence' },
    {
      id: 'anomalies',
      label: 'Anomalies',
      badge: openDupCount + standalone.filter(a => a.investigation_status === 'OPEN').length,
      section: 'Intelligence',
    },
    { id: 'reports', label: 'Reports', section: 'Governance' },
    { id: 'settings', label: 'Audit', section: 'Governance' },
  ];

  const filteredDuplicates = duplicates.filter((d) => {
    if (alertFilter === 'OPEN') return d.investigation_status === 'OPEN';
    if (alertFilter === 'CROSS_INSTITUTION') return d.flag_type === 'CROSS_INSTITUTION';
    return true;
  });

  const severities = [
    ...findings.map(a => a.severity),
    ...filteredDuplicates.map(flag => linked.get(flag.id)?.severity ?? flag.severity),
  ];

  return (
    <AppShell
      user={user}
      title="AICTE Dashboard"
      subtitle="National Academic Identity, Enrolment Intelligence & Compliance Command"
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={(id,target) => {
        setActiveNav(id as AicteNav);
        if(target?.startsWith('flag:')){
          setAlertFilter('ALL');
          requestAnimationFrame(()=>document.getElementById(target)?.scrollIntoView({block:'center'}));
        }
        if(target?.startsWith('record:')){
          void apiRequest<EnrolmentRecord[]>('/enrolments?record_id='+Number(target.split(':')[1]))
            .then(r=>setHistoryStudent(r.data[0]??null)).catch(e=>setError(e.message));
        }
        if(target?.startsWith('course:')){
          setAlertFilter('ALL');
          const match=anomalies.find(a=>a.course_id===Number(target.split(':')[1])&&a.category==='EXCESS_ENROLMENT');
          if(match){
            setRoster(match.id);
            requestAnimationFrame(()=>document.getElementById('finding-'+match.id)?.scrollIntoView({block:'start'}));
          }else{setAnalyticsSubTab('compliance');setActiveNav('analytics');}
        }
      }}
      onLogout={onLogout}
      onRefresh={loadAll}
    >
      <div className="space-y-6">

        {loading && !overview ? (
          <div className="vs-card p-10 text-center text-sm text-slate-500">
            Loading AICTE dashboard…
          </div>
        ) : null}

        {activeNav === 'dashboard' && overview && (
          <Overview students={students} institutions={overview.kpis.total_institutions}
            courses={overview.intake_compliance} onHistory={setHistoryStudent}
            hero={{
              eyebrow: `National overview · ${overview.kpis.total_institutions.toLocaleString('en-IN')} institutions · ${overview.kpis.unique_apaar_identities.toLocaleString('en-IN')} APAAR identities`,
              name: user.full_name,
            }}
            onStudents={()=>setActiveNav('students')}
            onCourses={()=>{setAnalyticsSubTab('compliance'); setActiveNav('analytics');}}
            reviews={[
              {title:'Courses over intake',value:overview.kpis.courses_with_excess_enrolment,open:()=>{setAnalyticsSubTab('compliance');setActiveNav('analytics');}},
              {title:'Open duplicate flags',value:openDupCount,open:()=>{setAlertFilter('OPEN');setActiveNav('anomalies');}},
              {title:'Pending institutions',value:institutions.filter(i=>i.approval_status==='PENDING').length,open:()=>setActiveNav('institutions')},
            ]}
            actions={<>
              <ActionButton icon={<Plus size={16}/>} onClick={() => setShowNewInst(true)}>Add institution</ActionButton>
              <ActionButton variant="outline" icon={<FileSpreadsheet size={15}/>} onClick={()=>setActiveNav('reports')}>Reports</ActionButton>
            </>}
          />
        )}

        {activeNav === 'institutions' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <input type="search" aria-label="Search institutions" className="w-80" placeholder="Search by institution, code or state"
                  value={institutionQuery} onChange={e=>setInstitutionQuery(e.target.value)}/>
              </div>
              <ActionButton
                variant="primary"
                size="md"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => setShowNewInst(true)}
              >
                Add institution
              </ActionButton>
            </div>

            <div className="vs-card p-4">
              <StackedRatioBar
                segments={[
                  {
                    label: 'Approved',
                    value: institutions.filter((i) => i.approval_status === 'APPROVED').length,
                    colorClass: 'bg-emerald-500',
                    dotClass: 'bg-emerald-500',
                  },
                  {
                    label: 'Pending Approval',
                    value: institutions.filter((i) => i.approval_status === 'PENDING').length,
                    colorClass: 'bg-amber-400',
                    dotClass: 'bg-amber-400',
                  },
                  {
                    label: 'Suspended',
                    value: institutions.filter((i) => i.approval_status === 'SUSPENDED').length,
                    colorClass: 'bg-rose-500',
                    dotClass: 'bg-rose-500',
                  },
                ]}
              />
            </div>

            <div className="vs-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f8f5] text-slate-600 uppercase text-[10px] border-b border-[#dee6e0]">
                    <tr>
                      <th className="px-4 py-3">Institution Name</th>
                      <th className="px-4 py-3">State</th>
                      <th className="px-4 py-3 text-right">Active / Intake</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {institutions.filter(i => [i.name,i.aicte_code,i.state].join(' ').toLowerCase().includes(institutionQuery.trim().toLowerCase())).map((inst) => (
                      <tr key={inst.id} className="hover:bg-slate-50/70">
                        <td data-label="Institution Name" className="px-4 py-3">
                          <div className="font-bold text-slate-900">{inst.name}</div>
                          <div className="text-[11px] font-mono text-blue-700">{inst.aicte_code} · {inst.institution_type}</div>
                          {inst.activation_email && <div className="text-xs mt-1">Awaiting activation · {inst.activation_email}</div>}
                        </td>
                        <td data-label="State" className="px-4 py-3 text-slate-700">{inst.state}</td>
                        <td data-label="Active / Intake" className="px-4 py-3 min-w-[140px]">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                            <span className="font-bold text-slate-900">{inst.active_enrolments ?? 0}</span>
                            <span className="text-slate-400">/ {inst.total_permitted_intake ?? 0}</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-blue-600"
                              style={{
                                width: `${Math.min(
                                  100,
                                  inst.total_permitted_intake
                                    ? Math.round(((inst.active_enrolments ?? 0) / inst.total_permitted_intake) * 100)
                                    : 0
                                )}%`,
                              }}
                            />
                          </div>
                        </td>
                        <td data-label="Status" className="px-4 py-3"><StatusBadge status={inst.approval_status} /></td>
                        <td data-label="Actions" className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {inst.approval_status !== 'REMOVED' && <>
                            {inst.approval_status === 'APPROVED' && inst.activation_email && (
                              <ActionButton variant="pill-teal" size="xs" onClick={() => resendInvitation(inst.id, inst.activation_email!)}>
                                Resend code
                              </ActionButton>
                            )}
                            {inst.approval_status !== 'APPROVED' && (
                              <ActionButton
                                variant="pill-teal"
                                size="xs"
                                icon={<Check className="h-3 w-3" />}
                                onClick={() => handleStatusChange(inst.id, 'APPROVED')}
                              >
                                Approve
                              </ActionButton>
                            )}
                            {inst.approval_status !== 'SUSPENDED' && (
                              <ActionButton
                                variant="pill-rose"
                                size="xs"
                                icon={<Ban className="h-3 w-3" />}
                                onClick={() => handleStatusChange(inst.id, 'SUSPENDED')}
                              >
                                Suspend
                              </ActionButton>
                            )}
                            <ActionButton variant="danger" size="xs" onClick={async () => {
                              if (await ask({
                                title: 'Remove institution?',
                                description: inst.name + ' will lose sign-in access. Active student records will be archived.',
                                action: 'Remove institution',
                                tone: 'danger',
                              })) await handleStatusChange(inst.id, 'REMOVED');
                            }}>Remove</ActionButton>
                            </>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeNav === 'students' && <CollegeDirectory institutions={institutions} revision={students} history={setHistoryStudent} />}

        {activeNav === 'analytics' && overview && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-extrabold text-[#172f29]">Enrolment data</h2>
              <div className="flex flex-wrap gap-1 bg-white border border-[#dee6e0] p-1 rounded-xl">
                {(
                  [
                    ['overview', 'Overview'],
                    ['outlook','India & outlook'],
                    ['performance','Academic performance'],
                    ['courses', 'Course Analytics'],
                    ['compliance', 'Intake Compliance'],
                    ['quality', 'Quality Scores'],
                  ] as Array<[typeof analyticsSubTab, string]>
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={analyticsSubTab===k} onClick={() => setAnalyticsSubTab(k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      analyticsSubTab === k
                        ? 'bg-blue-700 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {analyticsSubTab === 'performance' && <Performance courses={overview.intake_compliance}/>}
            {analyticsSubTab === 'outlook' && <Outlook/>}
            {analyticsSubTab === 'overview' && (
              <div className="grid lg:grid-cols-3 gap-6">
                <div className="vs-card p-5">
                  <h3 className="text-sm font-bold text-[#172f29] mb-3">Enrolment by state</h3>
                  <DonutBreakdownChart
                    items={overview.state_distribution.map((s) => ({ label: s.state, value: s.enrolments }))}
                  />
                </div>
                <div className="vs-card p-5">
                  <h3 className="text-sm font-bold text-[#172f29] mb-3">Enrolment by course</h3>
                  <DonutBreakdownChart
                    items={overview.course_distribution.map((c) => ({
                      label: c.course_name,
                      value: c.active_enrolments,
                    }))}
                  />
                </div>
                <div className="vs-card p-5">
                  <h3 className="text-sm font-bold text-[#172f29] mb-3">Seat utilisation</h3>
                  <HorizontalBarList
                    items={overview.course_distribution.map((c) => ({
                      label: c.course_name,
                      value: c.active_enrolments,
                      sub: `/ ${c.permitted_seats}`,
                    }))}
                  />
                </div>
              </div>
            )}

            {analyticsSubTab === 'courses' && (
              <div className="vs-card p-5 space-y-3">
                <h3 className="text-sm font-bold text-[#172f29]">Course capacity</h3>
                {overview.course_distribution.map((c) => {
                  const pct = c.permitted_seats > 0 ? Math.min(100, Math.round((c.active_enrolments / c.permitted_seats) * 100)) : 0;
                  return (
                    <div key={c.course_name} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-slate-900">{c.course_name}</span>
                        <span>{c.active_enrolments} / {c.permitted_seats} seats ({pct}%)</span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-blue-600 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {analyticsSubTab === 'compliance' && (
              <div className="vs-card overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f8f5] text-slate-600 uppercase text-[10px] border-b border-[#dee6e0]">
                    <tr>
                      <th className="px-4 py-3">Institution</th>
                      <th className="px-4 py-3">Course / Branch</th>
                      <th className="px-4 py-3 text-right">Approved</th>
                      <th className="px-4 py-3 text-right">Supernumerary</th>
                      <th className="px-4 py-3 text-right">Actual</th>
                      <th className="px-4 py-3 text-right">Excess</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overview.intake_compliance.map((r) => (
                      <tr key={r.course_id}>
                        <td data-label="Institution" className="px-4 py-3 font-semibold text-slate-900">{r.institution_name}</td>
                        <td data-label="Course / Branch" className="px-4 py-3">{r.course_name} ({r.branch})</td>
                        <td data-label="Approved" className="px-4 py-3 text-right font-mono">{r.approved_intake}</td>
                        <td data-label="Supernumerary" className="px-4 py-3 text-right font-mono">{r.supernumerary_enrolment} / {r.permitted_additional_seats}</td>
                        <td data-label="Actual" className="px-4 py-3 text-right font-mono font-bold">{r.actual_enrolment}</td>
                        <td data-label="Excess" className="px-4 py-3 text-right font-mono text-rose-600 font-bold">{r.potential_excess}</td>
                        <td data-label="Status" className="px-4 py-3"><StatusBadge status={r.compliance_status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}


            {analyticsSubTab === 'quality' && (
              <div className="vs-card overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#172f29]">Institution data quality</h3>
                  <span className="text-[11px] text-slate-500">
                    Internal data readiness indicators — not official AICTE accreditations or rankings.
                  </span>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f8f5] text-slate-600 uppercase text-[10px] border-b border-[#dee6e0]">
                    <tr>
                      <th className="px-4 py-3">Institution</th>
                      <th className="px-4 py-3">State</th>
                      <th className="px-4 py-3 text-right">Score</th>
                      <th className="px-4 py-3">Rating</th>
                      <th className="px-4 py-3">Key Improvement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {qualityScores.map((q) => (
                      <tr key={q.institution_id}>
                        <td data-label="Institution" className="px-4 py-3 font-semibold text-slate-900">{q.institution_name}</td>
                        <td data-label="State" className="px-4 py-3">{q.state}</td>
                        <td data-label="Score" className="px-4 py-3 text-right">
                          <MiniScoreRing score={q.overall_score} />
                        </td>
                        <td data-label="Rating" className="px-4 py-3"><StatusBadge status={q.rating} /></td>
                        <td data-label="Key Improvement" className="px-4 py-3 text-slate-600">{q.improvements?.[0] || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeNav === 'anomalies' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#172f29]">Flagged records</h2>
                <p className="text-xs text-slate-500">
                  Check the evidence before recording a decision.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ActionButton
                  variant="primary"
                  size="md"
                  icon={<RefreshCw className="h-3.5 w-3.5" />}
                  onClick={async () => {
                    setError(null);
                    try {
                      const res = await apiRequest<AnomalyItem[]>('/intelligence/anomalies/scan', {
                        method: 'POST',
                      });
                      setAnomalies(res.data);
                      setActionMsg(`Anomaly scan complete: ${res.data.length} active finding(s).`);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Anomaly scan failed.');
                    }
                  }}
                >
                  Run Anomaly Scan
                </ActionButton>
                <div className="flex gap-1 bg-white border border-[#dee6e0] p-1 rounded-xl">
                  {(
                    [
                      ['ALL', 'All Alerts'],
                      ['OPEN', 'Open Only'],
                      ['CROSS_INSTITUTION', 'Cross-Institution'],
                    ] as Array<['ALL' | 'OPEN' | 'CROSS_INSTITUTION', string]>
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={alertFilter===k} onClick={() => setAlertFilter(k)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        alertFilter === k
                          ? 'bg-blue-700 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {severities.length > 0 && (
              <div className="vs-card p-4">
                <div className="text-xs font-bold text-[#172f29] mb-2">Severity</div>
                <StackedRatioBar
                  segments={[
                    {
                      label: 'Critical',
                      value: severities.filter(severity => severity === 'CRITICAL').length,
                      colorClass: 'bg-rose-600',
                      dotClass: 'bg-rose-600',
                    },
                    {
                      label: 'High',
                      value: severities.filter(severity => severity === 'HIGH').length,
                      colorClass: 'bg-amber-500',
                      dotClass: 'bg-amber-500',
                    },
                    {
                      label: 'Medium / Low',
                      value: severities.filter(severity => severity === 'MEDIUM' || severity === 'LOW').length,
                      colorClass: 'bg-blue-500',
                      dotClass: 'bg-blue-500',
                    },
                  ]}
                />
              </div>
            )}

            {findings.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Scan findings ({findings.length})
                </h3>
                {findings.map((a) => (
                  <div id={'finding-'+a.id} key={a.id} className="vs-card p-5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900 text-xs">{a.institution_name}</span>
                        <StatusBadge status={a.category} />
                        <StatusBadge status={a.severity} />
                        <StatusBadge status={a.investigation_status} />
                      </div>
                      <ActionButton variant="outline" size="sm" onClick={() => setRoster(roster === a.id ? null : a.id)}>
                        {roster === a.id ? 'Close records' : a.category === 'EXCESS_ENROLMENT' ? 'Review enrolments' : 'View records'}
                      </ActionButton>
                    </div>
                    <p className="text-xs text-slate-700">{a.reason}</p>
                    <div className="text-[11px] text-slate-600 bg-[#f5f8f5] border border-[#dee6e0] rounded-lg px-3 py-2">
                      <strong>What to check ·</strong> {a.recommended_investigation}
                    </div>
                    {roster === a.id && <StudentDirectory revision={students} institutionId={a.institution_id} courseId={a.course_id??undefined} history={setHistoryStudent}
                      activeOnly={a.category === 'EXCESS_ENROLMENT'} />}
                    <ReviewActions item={a} ask={ask} refresh={loadAll} />
                  </div>
                ))}
              </div>
            )}

            {!filteredDuplicates.length && !findings.length && <p className="vs-card p-5">No matching findings or flags.</p>}
            {filteredDuplicates.length > 0 && <h3 className="font-semibold">Duplicate flags ({filteredDuplicates.length})</h3>}
            {filteredDuplicates.map(flag => {
              const scan = linked.get(flag.id);
              return (
              <div key={flag.id} id={'flag:'+flag.id} className="vs-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold bg-blue-50 text-blue-900 px-2.5 py-1 rounded-lg">
                      APAAR {flag.masked_apaar}
                    </span>
                    <StatusBadge status={flag.flag_type} />
                    <StatusBadge status={scan?.severity ?? flag.severity} />
                    <StatusBadge status={flag.investigation_status} />
                  </div>
                </div>
                <p className="text-xs text-slate-700">{flag.reason}</p>
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-[#f5f8f5] border border-[#dee6e0] p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Primary Enrolment</div>
                    <div className="font-bold text-slate-900 mt-0.5">{flag.primary_enrolment.institution_name}</div>
                    <div className="text-slate-600">{flag.primary_enrolment.course_name}</div>
                    <div className="text-slate-500 mt-1">
                      {flag.primary_enrolment.student_name} • {flag.primary_enrolment.admission_date}
                    </div>
                    {records.has(flag.primary_enrolment.enrolment_id) && <ActionButton size="sm" variant="outline" className="mt-3"
                      onClick={() => setHistoryStudent(records.get(flag.primary_enrolment.enrolment_id)!)}>View history</ActionButton>}
                  </div>
                  <div className="rounded-xl bg-[#f5f8f5] border border-[#dee6e0] p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Conflicting Enrolment</div>
                    <div className="font-bold text-slate-900 mt-0.5">{flag.conflicting_enrolment.institution_name}</div>
                    <div className="text-slate-600">{flag.conflicting_enrolment.course_name}</div>
                    <div className="text-slate-500 mt-1">
                      {flag.conflicting_enrolment.student_name} • {flag.conflicting_enrolment.admission_date}
                    </div>
                    {records.has(flag.conflicting_enrolment.enrolment_id) && <ActionButton size="sm" variant="outline" className="mt-3"
                      onClick={() => setHistoryStudent(records.get(flag.conflicting_enrolment.enrolment_id)!)}>View history</ActionButton>}
                  </div>
                </div>

                <ReviewActions item={flag} ask={ask} refresh={loadAll} />
                {scan && <details className="border-t border-slate-200 pt-3 text-sm">
                  <summary className="cursor-pointer font-semibold">
                    Scan recommendation {scan.investigation_status !== 'OPEN' && <StatusBadge status={scan.investigation_status} />}
                  </summary>
                  <p className="my-3">{scan.recommended_investigation}</p>
                  <ReviewActions item={scan} scanOnly ask={ask} refresh={loadAll} />
                </details>}
              </div>
              );
            })}
          </div>
        )}

        {activeNav === 'reports' && <ReportLibrary national/>}

        {activeNav === 'settings' && (
          <div className="space-y-5">
            <div className="grid gap-6">
              <div className="vs-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[#172f29]">
                    <Lock className="h-4 w-4" />
                    <h2 className="text-sm font-bold">Audit integrity</h2>
                  </div>
                  <ActionButton
                    variant="primary"
                    size="sm"
                    icon={<ShieldCheck className="h-3.5 w-3.5" />}
                    onClick={handleVerifyAuditChain}
                  >
                    Check integrity
                  </ActionButton>
                </div>

                {chainResult && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                      chainResult.valid
                        ? 'border-teal-200 bg-teal-50 text-teal-900'
                        : 'border-red-200 bg-red-50 text-red-900'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      <strong>{chainResult.valid ? 'CHAIN VERIFIED:' : 'TAMPER DETECTED:'}</strong> {chainResult.reason} ({chainResult.checked_events} events)
                    </span>
                  </div>
                )}
              </div>

            </div>

            <div className="vs-card overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100">
                <h3 className="text-sm font-bold text-[#172f29]">Recent events</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f8f5] text-slate-600 uppercase text-[10px] border-b border-[#dee6e0]">
                    <tr>
                      <th className="px-4 py-3">Seq</th>
                      <th className="px-4 py-3">Action</th>
                      <th className="px-4 py-3">Entity</th>
                      <th className="px-4 py-3">Actor</th>
                      <th className="px-4 py-3">Reason</th>
                      <th className="px-4 py-3">Hash</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditEvents.map((ev) => (
                      <tr key={ev.sequence_no}>
                        <td data-label="Seq" className="px-4 py-2.5 font-mono">#{ev.sequence_no}</td>
                        <td data-label="Action" className="px-4 py-2.5 font-semibold text-slate-900">{ev.action.toLowerCase().replaceAll('_',' ').replace(/^./,s=>s.toUpperCase())}</td>
                        <td data-label="Entity" className="px-4 py-2.5">{ev.entity_type.toLowerCase().replaceAll('_',' ')} #{ev.entity_id}</td>
                        <td data-label="Actor" className="px-4 py-2.5"><StatusBadge status={ev.actor_role} /></td>
                        <td data-label="Reason" className="px-4 py-2.5 text-slate-600">{ev.reason}</td>
                        <td data-label="Hash" className="px-4 py-2.5 font-mono text-[11px] text-slate-500" title={ev.event_hash}>{ev.event_hash.slice(0, 10)}…</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
      <FormModal
        scene="campus"
        open={showNewInst}
        onClose={() => {
          clearInstDraft(INST_DEFAULTS);
          setShowNewInst(false);
        }}
        onSubmit={handleRegisterInstitution}
        eyebrow="National Registry"
        title="Register new institution"
        subtitle="Register the campus and invite its administrator by email."
        icon={<Building2 size={20} />}
        size="lg"
        submitLabel={registeringInst ? 'Registering…' : 'Register institution'}
        submitIcon={<CheckCircle2 className="h-4 w-4" />}
        submitting={registeringInst}
        isDirty={instDirty}
        onReset={() => clearInstDraft(INST_DEFAULTS)}
      >
        <FormSection
          title="Institution details"
          description="Official AICTE approval identifiers and campus correspondence address."
          columns={3}
        >
          <InputField
            label="AICTE Code *"
            value={instForm.aicte_code}
            onChange={(v) => setInstForm({ ...instForm, aicte_code: v })}
            required
            placeholder="AICTE-DL-2026-004"
          />
          <InputField
            label="Approval Reference *"
            value={instForm.aicte_approval_ref}
            onChange={(v) => setInstForm({ ...instForm, aicte_approval_ref: v })}
            placeholder="F.No. Northern/2026/..."
            required
          />
          <InputField
            label="Type *"
            value={instForm.institution_type}
            onChange={(v) => setInstForm({ ...instForm, institution_type: v })}
            required
          />
          <div className="vs-field-span-2">
            <InputField
              label="Institution Name *"
              value={instForm.name}
              onChange={(v) => setInstForm({ ...instForm, name: v })}
              placeholder="Full registered name of the institution"
              required
            />
          </div>
          <InputField
            label="State *"
            value={instForm.state}
            onChange={(v) => setInstForm({ ...instForm, state: v })}
            required
          />
          <InputField
            label="District *"
            value={instForm.district}
            onChange={(v) => setInstForm({ ...instForm, district: v })}
            required
          />
          <InputField
            label="Contact Phone *"
            value={instForm.contact_phone}
            onChange={(v) => setInstForm({ ...instForm, contact_phone: v })}
            required
          />
          <div className="vs-field-span-full">
            <InputField
              label="Campus Address *"
              value={instForm.address}
              onChange={(v) => setInstForm({ ...instForm, address: v })}
              required
            />
          </div>
        </FormSection>

        <FormSection
          title="Administrator invitation"
          description="The institution uses this address to sign in. We’ll email a one-time code so the administrator can set their own password within 30 minutes."
          columns={2}
        >
          <InputField
            label="Institution email *"
            type="email"
            value={instForm.contact_email}
            onChange={(v) => setInstForm({ ...instForm, contact_email: v })}
            required
          />
          <InputField
            label="Admin Full Name"
            value={instForm.admin_name}
            onChange={(v) => setInstForm({ ...instForm, admin_name: v })}
          />
        </FormSection>
      </FormModal>

      {historyStudent && <StudentHistoryPanel student={historyStudent} onClose={()=>setHistoryStudent(null)}/>}
      {confirmation}
    </AppShell>
  );
}

