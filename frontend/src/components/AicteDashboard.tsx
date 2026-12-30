import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { ActionButton } from './ActionButton';
import { apiRequest, downloadFile } from '../api/client';
import type {
  AnomalyItem,
  ApaarProviderStatus,
  AuditEventItem,
  DuplicateFlag,
  EnrolmentRecord,
  Institution,
  InstitutionQualitySummary,
  NationalOverview,
  PredictiveAnalyticsData,
  UserProfile,
} from '../types/api';
import { AppShell, type NavItem } from './AppShell';
import {
  DonutBreakdownChart,
  HorizontalBarList,
  MiniScoreRing,
  StackedRatioBar,
  TrendAreaChart,
} from './Charts';
import { NLAnalyticsAssistant, PredictiveAnalyticsPanel } from './IntelligencePanels';
import { CardReviews } from './CardReviews';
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

export function AicteDashboard({
  user,
  onLogout,
}: {
  user: UserProfile;
  onLogout: () => void;
}) {
  const [activeNav, setActiveNav] = useState<AicteNav>('dashboard');
  const [overview, setOverview] = useState<NationalOverview | null>(null);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateFlag[]>([]);
  const [anomalies, setAnomalies] = useState<AnomalyItem[]>([]);
  const [qualityScores, setQualityScores] = useState<InstitutionQualitySummary[]>([]);
  const [predictive, setPredictive] = useState<PredictiveAnalyticsData | null>(null);
  const [students, setStudents] = useState<EnrolmentRecord[]>([]);
  const [providerStatus, setProviderStatus] = useState<ApaarProviderStatus | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEventItem[]>([]);
  const [chainResult, setChainResult] = useState<{
    valid: boolean;
    checked_events: number;
    reason: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const [analyticsSubTab, setAnalyticsSubTab] = useState<
    'overview' | 'courses' | 'compliance' | 'predictive' | 'nl' | 'quality'
  >('overview');
  const [activeAnomalyId, setActiveAnomalyId] = useState<number | null>(null);
  const [anomalyStatus, setAnomalyStatus] = useState<'UNDER_REVIEW' | 'DISMISSED_EXPLAINED' | 'ESCALATED'>('UNDER_REVIEW');
  const [anomalyNotes, setAnomalyNotes] = useState('');
  const [alertFilter, setAlertFilter] = useState<'ALL' | 'OPEN' | 'CROSS_INSTITUTION'>('ALL');
  const [showNewInst, setShowNewInst] = useState(false);
  const [instForm, setInstForm] = useState({
    aicte_code: '',
    aicte_approval_ref: '',
    name: '',
    institution_type: 'Engineering & Technology',
    state: '',
    district: '',
    address: '',
    contact_email: '',
    contact_phone: '',
    admin_email: '',
    admin_name: '',
    admin_password: '',
  });
  const [activeFlagId, setActiveFlagId] = useState<number | null>(null);
  const [flagStatus, setFlagStatus] = useState<'UNDER_REVIEW' | 'RESOLVED_VALID' | 'CONFIRMED_DUPLICATE'>('UNDER_REVIEW');
  const [flagNotes, setFlagNotes] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [historyStudent, setHistoryStudent] = useState<EnrolmentRecord | null>(null);

  // Settings toggles (UI preferences)
  const [strictFormatEnforcement, setStrictFormatEnforcement] = useState(true);
  const [autoCrossDupAlerts, setAutoCrossDupAlerts] = useState(true);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [ov, inst, dup, stu, aud, anom, qual, pred, prov] = await Promise.all([
        apiRequest<NationalOverview>('/analytics/national-overview'),
        apiRequest<Institution[]>('/institutions?page_size=50'),
        apiRequest<DuplicateFlag[]>('/validation/duplicates'),
        apiRequest<EnrolmentRecord[]>('/enrolments?page_size=50'),
        apiRequest<AuditEventItem[]>('/analytics/audit-events?limit=40'),
        apiRequest<AnomalyItem[]>('/intelligence/anomalies'),
        apiRequest<InstitutionQualitySummary[]>('/intelligence/quality-scores'),
        apiRequest<PredictiveAnalyticsData>('/intelligence/predictive-analytics'),
        apiRequest<ApaarProviderStatus>('/validation/apaar/provider-status').catch(() => null),
      ]);
      setOverview(ov.data);
      setInstitutions(inst.data);
      setDuplicates(dup.data);
      setStudents(stu.data);
      setAuditEvents(aud.data);
      setAnomalies(anom.data);
      setQualityScores(qual.data);
      setPredictive(pred.data);
      setProviderStatus(prov?.data ?? null);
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
      apiRequest<Institution[]>('/institutions?page_size=50'),
      apiRequest<DuplicateFlag[]>('/validation/duplicates'),
      apiRequest<EnrolmentRecord[]>('/enrolments?page_size=50'),
      apiRequest<AuditEventItem[]>('/analytics/audit-events?limit=40'),
      apiRequest<AnomalyItem[]>('/intelligence/anomalies'),
      apiRequest<InstitutionQualitySummary[]>('/intelligence/quality-scores'),
      apiRequest<PredictiveAnalyticsData>('/intelligence/predictive-analytics'),
      apiRequest<ApaarProviderStatus>('/validation/apaar/provider-status').catch(() => null),
    ])
      .then(([ov, inst, dup, stu, aud, anom, qual, pred, prov]) => {
        if (!cancelled) {
          setOverview(ov.data);
          setInstitutions(inst.data);
          setDuplicates(dup.data);
          setStudents(stu.data);
          setAuditEvents(aud.data);
          setAnomalies(anom.data);
          setQualityScores(qual.data);
          setPredictive(pred.data);
          setProviderStatus(prov?.data ?? null);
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

  async function handleStatusChange(instId: number, nextStatus: 'APPROVED' | 'SUSPENDED') {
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

  async function handleRegisterInstitution(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setActionMsg(null);
    try {
      await apiRequest('/institutions', {
        method: 'POST',
        body: JSON.stringify({
          ...instForm,
          approval_status: 'APPROVED',
          admin_email: instForm.admin_email || null,
          admin_name: instForm.admin_name || null,
          admin_password: instForm.admin_password || null,
        }),
      });
      setShowNewInst(false);
      setInstForm({
        aicte_code: '',
        aicte_approval_ref: '',
        name: '',
        institution_type: 'Engineering & Technology',
        state: '',
        district: '',
        address: '',
        contact_email: '',
        contact_phone: '',
        admin_email: '',
        admin_name: '',
        admin_password: '',
      });
      setActionMsg('Institution registered and logged in audit trail.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    }
  }

  async function handleResolveFlag(e: FormEvent) {
    e.preventDefault();
    if (!activeFlagId) return;
    try {
      await apiRequest(`/validation/duplicates/${activeFlagId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          investigation_status: flagStatus,
          investigator_notes: flagNotes,
        }),
      });
      setActiveFlagId(null);
      setFlagNotes('');
      setActionMsg(`Flag #${activeFlagId} updated to ${flagStatus}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update flag.');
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
  const excessCount = overview?.kpis.courses_with_excess_enrolment ?? 0;

  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, section: 'Overview' },
    { id: 'institutions', label: 'Institutions', icon: <Building2 className="h-4 w-4" />, section: 'Registry' },
    { id: 'students', label: 'Students', icon: <Users className="h-4 w-4" />, section: 'Registry' },
    { id: 'analytics', label: 'Analytics & AI', icon: <BarChart3 className="h-4 w-4" />, section: 'Intelligence' },
    {
      id: 'anomalies',
      label: 'Anomalies',
      icon: <ShieldAlert className="h-4 w-4" />,
      badge: openDupCount,
      section: 'Intelligence',
    },
    { id: 'reports', label: 'Reports', icon: <FileSpreadsheet className="h-4 w-4" />, section: 'Governance' },
    { id: 'settings', label: 'Settings & Audit', icon: <Settings className="h-4 w-4" />, section: 'Governance' },
  ];

  const filteredStudents = students.filter((s) => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.full_name.toLowerCase().includes(q) ||
      s.institution_name.toLowerCase().includes(q) ||
      s.masked_apaar.toLowerCase().includes(q) ||
      s.course_name.toLowerCase().includes(q)
    );
  });

  const filteredDuplicates = duplicates.filter((d) => {
    if (alertFilter === 'OPEN') return d.investigation_status === 'OPEN';
    if (alertFilter === 'CROSS_INSTITUTION') return d.flag_type === 'CROSS_INSTITUTION';
    return true;
  });

  return (
    <AppShell
      user={user}
      title="AICTE Dashboard"
      subtitle="National Academic Identity, Enrolment Intelligence & Compliance Command"
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={(id) => setActiveNav(id as AicteNav)}
      onLogout={onLogout}
      alertCount={openDupCount + excessCount}
    >
      <div className="space-y-6">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            {error}
          </div>
        )}
        {actionMsg && (
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs text-teal-800">
            {actionMsg}
          </div>
        )}

        {loading && !overview ? (
          <div className="vs-card p-10 text-center text-sm text-slate-500">
            Loading AICTE National Intelligence Dashboard...
          </div>
        ) : null}

        {activeNav === 'dashboard' && overview && (
          <div className="space-y-6">
            {/* 4 Hero KPI Cards matching reference image */}
            <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <MetricTile
                icon={<Building2 className="h-5 w-5 text-blue-700" />}
                iconBg="bg-blue-100"
                label="Total Institutions"
                value={overview.kpis.total_institutions}
                delta={`${overview.kpis.approved_institutions} Approved`}
                deltaTone="teal"
              />
              <MetricTile
                icon={<Users className="h-5 w-5 text-sky-700" />}
                iconBg="bg-sky-100"
                label="Total Students"
                value={overview.kpis.active_enrolments}
                delta={`${overview.kpis.unique_apaar_identities} Unique APAAR`}
                deltaTone="blue"
              />
              <MetricTile
                icon={<ShieldCheck className="h-5 w-5 text-emerald-700" />}
                iconBg="bg-emerald-100"
                label="Verified APAAR IDs"
                value={overview.kpis.officially_verified_apaar}
                delta="Requires Official API"
                deltaTone="amber"
              />
              <MetricTile
                icon={<Clock className="h-5 w-5 text-rose-700" />}
                iconBg="bg-rose-100"
                label="Pending Verifications"
                value={overview.kpis.pending_apaar_verifications}
                delta={`${openDupCount} Open Alerts`}
                deltaTone="red"
              />
            </div>

            <div className="vs-card p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-[#0B2A6B]">National Verification &amp; Compliance Snapshot</span>
                <span className="text-[11px] font-medium text-slate-500">
                  {overview.kpis.active_enrolments} active enrolments
                </span>
              </div>
              <StackedRatioBar
                segments={[
                  {
                    label: 'Officially Verified',
                    value: overview.kpis.officially_verified_apaar,
                    colorClass: 'bg-emerald-500',
                    dotClass: 'bg-emerald-500',
                  },
                  {
                    label: 'Pending APAAR',
                    value: overview.kpis.pending_apaar_verifications,
                    colorClass: 'bg-amber-400',
                    dotClass: 'bg-amber-400',
                  },
                  {
                    label: 'Mismatch Flagged',
                    value: overview.kpis.mismatch_flagged_apaar,
                    colorClass: 'bg-rose-500',
                    dotClass: 'bg-rose-500',
                  },
                  {
                    label: 'Excess Intake Courses',
                    value: overview.kpis.courses_with_excess_enrolment,
                    colorClass: 'bg-indigo-500',
                    dotClass: 'bg-indigo-500',
                  },
                ]}
              />
            </div>

            {/* Charts Row */}
            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 vs-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-sm font-bold text-[#0B2A6B]">Enrolment Trend</h2>
                    <p className="text-[11px] text-slate-500">Active enrolments vs permitted seats by course</p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1.5 text-blue-700">
                      <span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Active
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-slate-500">
                      <span className="h-2.5 w-2.5 rounded-full bg-blue-300" /> Permitted
                    </span>
                  </div>
                </div>
                <TrendAreaChart
                  labels={overview.intake_compliance.map((c) => `${c.course_name} (${c.branch.slice(0, 4)})`)}
                  currentSeries={overview.intake_compliance.map((c) => c.actual_enrolment)}
                  previousSeries={overview.intake_compliance.map((c) => c.total_permitted_seats)}
                />
              </div>

              <div className="lg:col-span-5 vs-card p-5">
                <h2 className="text-sm font-bold text-[#0B2A6B] mb-1">Top States</h2>
                <p className="text-[11px] text-slate-500 mb-4">Enrolment distribution across states</p>
                <DonutBreakdownChart
                  items={overview.state_distribution.map((s) => ({
                    label: s.state,
                    value: s.enrolments,
                  }))}
                />
              </div>
            </div>

            {/* Anomaly Detection Preview + Intake Compliance Table */}
            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 vs-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#0B2A6B]">Anomaly Detection</h2>
                  <ActionButton
                    variant="pill-blue"
                    size="xs"
                    icon={<ArrowRight className="h-3 w-3" />}
                    onClick={() => setActiveNav('anomalies')}
                    className="flex-row-reverse"
                  >
                    View All
                  </ActionButton>
                </div>

                {overview.intake_compliance
                  .filter((c) => c.potential_excess > 0)
                  .slice(0, 2)
                  .map((c) => (
                    <div key={c.course_id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="h-8 w-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                          <AlertTriangle className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">Potential Excess Enrolment</div>
                          <div className="text-[11px] text-slate-600 truncate">
                            {c.institution_name} — {c.course_name} ({c.actual_enrolment}/{c.total_permitted_seats})
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-bold">
                        High
                      </span>
                    </div>
                  ))}

                {duplicates.slice(0, 2).map((d) => (
                  <div key={d.id} className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="h-8 w-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                        <ShieldAlert className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {d.flag_type === 'CROSS_INSTITUTION' ? 'Duplicate APAAR ID Detected' : d.flag_type.replace(/_/g, ' ')}
                        </div>
                        <div className="text-[11px] text-slate-600 truncate">
                          APAAR {d.masked_apaar} • {d.primary_enrolment.institution_name}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5 text-[10px] font-bold">
                      {d.severity === 'HIGH' ? 'Critical' : d.severity}
                    </span>
                  </div>
                ))}
              </div>

              <div className="lg:col-span-7 vs-card overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#0B2A6B]">Intake &amp; Supernumerary Compliance</h2>
                  <span className="text-[11px] text-slate-500">Approved intake vs active enrolment</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F4F8FF] text-slate-600 uppercase text-[10px] border-b border-[#DCE6F5]">
                      <tr>
                        <th className="px-4 py-2.5">Institution &amp; Course</th>
                        <th className="px-4 py-2.5 text-right">Permitted</th>
                        <th className="px-4 py-2.5 text-right">Active</th>
                        <th className="px-4 py-2.5 text-right">Excess</th>
                        <th className="px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {overview.intake_compliance.map((row) => (
                        <tr key={row.course_id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900">{row.institution_name}</div>
                            <div className="text-[11px] text-slate-500">
                              {row.course_name} • {row.branch}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{row.total_permitted_seats}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums">{row.actual_enrolment}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-rose-600 tabular-nums">
                            {row.potential_excess > 0 ? `+${row.potential_excess}` : '0'}
                          </td>
                          <td className="px-4 py-2.5"><StatusBadge status={row.compliance_status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeNav === 'institutions' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#0B2A6B]">Institution Management</h2>
              </div>
              <ActionButton
                variant="primary"
                size="md"
                icon={showNewInst ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                onClick={() => setShowNewInst(!showNewInst)}
              >
                {showNewInst ? 'Close Form' : 'Add Institution'}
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

            {showNewInst && (
              <form
                onSubmit={handleRegisterInstitution}
                className="vs-card p-5 grid sm:grid-cols-2 lg:grid-cols-3 gap-4"
              >
                <InputField label="AICTE Code *" value={instForm.aicte_code} onChange={(v) => setInstForm({ ...instForm, aicte_code: v })} required placeholder="AICTE-DL-2026-004" />
                <InputField label="Approval Reference *" value={instForm.aicte_approval_ref} onChange={(v) => setInstForm({ ...instForm, aicte_approval_ref: v })} required />
                <InputField label="Institution Name *" value={instForm.name} onChange={(v) => setInstForm({ ...instForm, name: v })} required />
                <InputField label="Type *" value={instForm.institution_type} onChange={(v) => setInstForm({ ...instForm, institution_type: v })} required />
                <InputField label="State *" value={instForm.state} onChange={(v) => setInstForm({ ...instForm, state: v })} required />
                <InputField label="District *" value={instForm.district} onChange={(v) => setInstForm({ ...instForm, district: v })} required />
                <InputField label="Address *" value={instForm.address} onChange={(v) => setInstForm({ ...instForm, address: v })} required />
                <InputField label="Contact Email *" type="email" value={instForm.contact_email} onChange={(v) => setInstForm({ ...instForm, contact_email: v })} required />
                <InputField label="Contact Phone *" value={instForm.contact_phone} onChange={(v) => setInstForm({ ...instForm, contact_phone: v })} required />
                <InputField label="Admin Login Email" type="email" value={instForm.admin_email} onChange={(v) => setInstForm({ ...instForm, admin_email: v })} />
                <InputField label="Admin Name" value={instForm.admin_name} onChange={(v) => setInstForm({ ...instForm, admin_name: v })} />
                <InputField label="Admin Password (Min 8)" type="password" value={instForm.admin_password} onChange={(v) => setInstForm({ ...instForm, admin_password: v })} />
                <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                  <ActionButton type="submit" variant="success" size="md" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
                    Register Institution
                  </ActionButton>
                </div>
              </form>
            )}

            <div className="vs-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F4F8FF] text-slate-600 uppercase text-[10px] border-b border-[#DCE6F5]">
                    <tr>
                      <th className="px-4 py-3">Institution Name</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">State</th>
                      <th className="px-4 py-3 text-right">Active / Intake</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {institutions.map((inst) => (
                      <tr key={inst.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{inst.name}</div>
                          <div className="text-[11px] font-mono text-blue-700">{inst.aicte_code}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{inst.institution_type}</td>
                        <td className="px-4 py-3 text-slate-700">{inst.state}</td>
                        <td className="px-4 py-3 min-w-[140px]">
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
                        <td className="px-4 py-3"><StatusBadge status={inst.approval_status} /></td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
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

        {activeNav === 'students' && (
          <div className="space-y-4">
            <CardReviews role="aicte" />
            <div className="grid sm:grid-cols-3 gap-4">
              <MetricTile
                icon={<Users className="h-5 w-5 text-blue-700" />}
                iconBg="bg-blue-100"
                label="Loaded Student Records"
                value={students.length}
                delta={`${students.filter((s) => s.enrolment_status === 'ACTIVE').length} Active`}
                deltaTone="teal"
              />
              <MetricTile
                icon={<Clock className="h-5 w-5 text-amber-700" />}
                iconBg="bg-amber-100"
                label="Pending APAAR Verification"
                value={students.filter((s) => s.apaar_verification_status === 'PENDING_VERIFICATION').length}
                delta="Masked APAAR Active"
                deltaTone="amber"
              />
              <MetricTile
                icon={<AlertTriangle className="h-5 w-5 text-rose-700" />}
                iconBg="bg-rose-100"
                label="Validation Warnings"
                value={students.filter((s) => s.validation_status !== 'VALID').length}
                delta="Intake / Duplicate Flags"
                deltaTone="red"
              />
            </div>

            <div className="vs-card overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-[#0B2A6B]">Central Student Directory (Masked APAAR)</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ActionButton
                    variant="secondary"
                    size="md"
                    icon={<RefreshCw className="h-3.5 w-3.5 text-blue-700" />}
                    onClick={async () => {
                      setError(null);
                      try {
                        const res = await apiRequest<{
                          attempted: number;
                          verified_official: number;
                          still_pending: number;
                          mismatch_flagged: number;
                        }>('/validation/apaar/verify-pending', { method: 'POST' });
                        setActionMsg(
                          `National batch retry: ${res.data.attempted} checked (${res.data.verified_official} officially verified, ${res.data.still_pending} pending, ${res.data.mismatch_flagged} mismatch flagged).`
                        );
                        await loadAll();
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Batch retry failed.');
                      }
                    }}
                  >
                    Retry Pending APAAR
                  </ActionButton>
                  <input
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search student, institution, course..."
                    className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs w-64 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F4F8FF] text-slate-600 uppercase text-[10px] border-b border-[#DCE6F5]">
                    <tr>
                      <th className="px-4 py-3">Masked APAAR</th>
                      <th className="px-4 py-3">Student Name</th>
                      <th className="px-4 py-3">Institution</th>
                      <th className="px-4 py-3">Course / Branch</th>
                      <th className="px-4 py-3">APAAR Status</th>
                      <th className="px-4 py-3">Enrolment</th>
                      <th className="px-4 py-3">Validation</th>
                      <th className="px-4 py-3 text-right">History</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-semibold text-blue-900">{s.masked_apaar}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{s.full_name}</div>
                          <div className="text-[11px] text-slate-500">DOB: {s.dob} • {s.seat_category}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{s.institution_name}</td>
                        <td className="px-4 py-3">
                          <div>{s.course_name}</div>
                          <div className="text-[11px] text-slate-500">{s.branch} ({s.academic_year})</div>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={s.apaar_verification_status} /></td>
                        <td className="px-4 py-3"><StatusBadge status={s.enrolment_status} /></td>
                        <td className="px-4 py-3"><StatusBadge status={s.validation_status} /></td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <ActionButton
                            variant="pill-indigo"
                            size="xs"
                            icon={<History className="h-3 w-3" />}
                            onClick={() => setHistoryStudent(s)}
                          >
                            Audit Trail
                          </ActionButton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {historyStudent && (
              <StudentHistoryPanel
                student={historyStudent}
                onClose={() => setHistoryStudent(null)}
              />
            )}
          </div>
        )}

        {activeNav === 'analytics' && overview && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-extrabold text-[#0B2A6B]">Analytics &amp; Insights</h2>
              <div className="flex flex-wrap gap-1 bg-white border border-[#DCE6F5] p-1 rounded-xl">
                {(
                  [
                    ['overview', 'Overview'],
                    ['courses', 'Course Analytics'],
                    ['compliance', 'Intake Compliance'],
                    ['predictive', 'Predictive Forecast'],
                    ['nl', 'NL Assistant'],
                    ['quality', 'Quality Scores'],
                  ] as Array<[typeof analyticsSubTab, string]>
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setAnalyticsSubTab(k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      analyticsSubTab === k
                        ? 'bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {analyticsSubTab === 'overview' && (
              <div className="grid lg:grid-cols-3 gap-6">
                <div className="vs-card p-5">
                  <h3 className="text-sm font-bold text-[#0B2A6B] mb-3">State-wise Distribution</h3>
                  <DonutBreakdownChart
                    items={overview.state_distribution.map((s) => ({ label: s.state, value: s.enrolments }))}
                  />
                </div>
                <div className="vs-card p-5">
                  <h3 className="text-sm font-bold text-[#0B2A6B] mb-3">Top Courses Share</h3>
                  <DonutBreakdownChart
                    items={overview.course_distribution.map((c) => ({
                      label: c.course_name,
                      value: c.active_enrolments,
                    }))}
                  />
                </div>
                <div className="vs-card p-5">
                  <h3 className="text-sm font-bold text-[#0B2A6B] mb-3">Course Seat Utilization</h3>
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
                <h3 className="text-sm font-bold text-[#0B2A6B]">Course Capacity Utilization</h3>
                {overview.course_distribution.map((c) => {
                  const pct = c.permitted_seats > 0 ? Math.min(100, Math.round((c.active_enrolments / c.permitted_seats) * 100)) : 0;
                  return (
                    <div key={c.course_name} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-slate-900">{c.course_name}</span>
                        <span>{c.active_enrolments} / {c.permitted_seats} seats ({pct}%)</span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-blue-600 to-sky-500 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {analyticsSubTab === 'compliance' && (
              <div className="vs-card overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F4F8FF] text-slate-600 uppercase text-[10px] border-b border-[#DCE6F5]">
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
                        <td className="px-4 py-3 font-semibold text-slate-900">{r.institution_name}</td>
                        <td className="px-4 py-3">{r.course_name} ({r.branch})</td>
                        <td className="px-4 py-3 text-right font-mono">{r.approved_intake}</td>
                        <td className="px-4 py-3 text-right font-mono">{r.supernumerary_enrolment} / {r.permitted_additional_seats}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold">{r.actual_enrolment}</td>
                        <td className="px-4 py-3 text-right font-mono text-rose-600 font-bold">{r.potential_excess}</td>
                        <td className="px-4 py-3"><StatusBadge status={r.compliance_status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {analyticsSubTab === 'predictive' && predictive && (
              <PredictiveAnalyticsPanel data={predictive} />
            )}

            {analyticsSubTab === 'nl' && <NLAnalyticsAssistant />}

            {analyticsSubTab === 'quality' && (
              <div className="vs-card overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#0B2A6B]">Institution Data Quality Scores</h3>
                  <span className="text-[11px] text-slate-500">
                    Internal data readiness indicators — not official AICTE accreditations or rankings.
                  </span>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F4F8FF] text-slate-600 uppercase text-[10px] border-b border-[#DCE6F5]">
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
                        <td className="px-4 py-3 font-semibold text-slate-900">{q.institution_name}</td>
                        <td className="px-4 py-3">{q.state}</td>
                        <td className="px-4 py-3 text-right">
                          <MiniScoreRing score={q.overall_score} />
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={q.rating} /></td>
                        <td className="px-4 py-3 text-slate-600">{q.improvements?.[0] || '—'}</td>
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
                <h2 className="text-base font-extrabold text-[#0B2A6B]">Anomaly &amp; Duplicate Detection</h2>
                <p className="text-xs text-slate-500">
                  Explainable rule-based findings assist human investigators and never automatically accuse institutions.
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
                <div className="flex gap-1 bg-white border border-[#DCE6F5] p-1 rounded-xl">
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
                      onClick={() => setAlertFilter(k)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        alertFilter === k
                          ? 'bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {anomalies.length > 0 && (
              <div className="vs-card p-4">
                <div className="text-xs font-bold text-[#0B2A6B] mb-2">Anomaly Severity Breakdown</div>
                <StackedRatioBar
                  segments={[
                    {
                      label: 'Critical',
                      value: anomalies.filter((a) => a.severity === 'CRITICAL').length,
                      colorClass: 'bg-rose-600',
                      dotClass: 'bg-rose-600',
                    },
                    {
                      label: 'High',
                      value: anomalies.filter((a) => a.severity === 'HIGH').length,
                      colorClass: 'bg-amber-500',
                      dotClass: 'bg-amber-500',
                    },
                    {
                      label: 'Medium / Low',
                      value: anomalies.filter((a) => a.severity === 'MEDIUM' || a.severity === 'LOW').length,
                      colorClass: 'bg-blue-500',
                      dotClass: 'bg-blue-500',
                    },
                  ]}
                />
              </div>
            )}

            {anomalies.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Rule-Based Anomaly Findings ({anomalies.length})
                </h3>
                {anomalies.map((a) => (
                  <div key={a.id} className="vs-card p-5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900 text-xs">{a.institution_name}</span>
                        <StatusBadge status={a.category} />
                        <StatusBadge status={a.severity} />
                        <StatusBadge status={a.investigation_status} />
                      </div>
                      <ActionButton
                        variant="pill-blue"
                        size="xs"
                        icon={<ClipboardCheck className="h-3.5 w-3.5" />}
                        onClick={() => {
                          setActiveAnomalyId(a.id);
                          setAnomalyNotes(a.reviewer_notes || '');
                        }}
                      >
                        Review Finding
                      </ActionButton>
                    </div>
                    <p className="text-xs text-slate-700">{a.reason}</p>
                    <div className="text-[11px] text-slate-600 bg-[#F4F8FF] border border-[#DCE6F5] rounded-lg px-3 py-2">
                      <strong>Recommended Investigation:</strong> {a.recommended_investigation}
                    </div>
                    {activeAnomalyId === a.id && (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          try {
                            await apiRequest(`/intelligence/anomalies/${a.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                investigation_status: anomalyStatus,
                                reviewer_notes: anomalyNotes,
                              }),
                            });
                            setActiveAnomalyId(null);
                            setAnomalyNotes('');
                            setActionMsg(`Anomaly #${a.id} updated to ${anomalyStatus}.`);
                            await loadAll();
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Anomaly update failed.');
                          }
                        }}
                        className="pt-2 border-t border-slate-100 flex flex-wrap gap-2 items-end"
                      >
                        <select
                          value={anomalyStatus}
                          onChange={(e) =>
                            setAnomalyStatus(e.target.value as typeof anomalyStatus)
                          }
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                        >
                          <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                          <option value="DISMISSED_EXPLAINED">DISMISSED_EXPLAINED</option>
                          <option value="ESCALATED">ESCALATED</option>
                        </select>
                        <input
                          required
                          minLength={3}
                          value={anomalyNotes}
                          onChange={(e) => setAnomalyNotes(e.target.value)}
                          placeholder="Investigator findings..."
                          className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                        />
                        <ActionButton type="submit" variant="primary" size="sm" icon={<Check className="h-3.5 w-3.5" />}>
                          Save
                        </ActionButton>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            )}

            {filteredDuplicates.map((flag) => (
              <div key={flag.id} className="vs-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold bg-blue-50 text-blue-900 px-2.5 py-1 rounded-lg">
                      APAAR {flag.masked_apaar}
                    </span>
                    <StatusBadge status={flag.flag_type} />
                    <StatusBadge status={flag.investigation_status} />
                  </div>
                  <ActionButton
                    variant="pill-blue"
                    size="xs"
                    icon={<Search className="h-3.5 w-3.5" />}
                    onClick={() => {
                      setActiveFlagId(flag.id);
                      setFlagNotes(flag.investigator_notes || '');
                    }}
                  >
                    Investigate
                  </ActionButton>
                </div>
                <p className="text-xs text-slate-700">{flag.reason}</p>
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-[#F4F8FF] border border-[#DCE6F5] p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Primary Enrolment</div>
                    <div className="font-bold text-slate-900 mt-0.5">{flag.primary_enrolment.institution_name}</div>
                    <div className="text-slate-600">{flag.primary_enrolment.course_name}</div>
                    <div className="text-slate-500 mt-1">
                      {flag.primary_enrolment.student_name} • {flag.primary_enrolment.admission_date}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F4F8FF] border border-[#DCE6F5] p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Conflicting Enrolment</div>
                    <div className="font-bold text-slate-900 mt-0.5">{flag.conflicting_enrolment.institution_name}</div>
                    <div className="text-slate-600">{flag.conflicting_enrolment.course_name}</div>
                    <div className="text-slate-500 mt-1">
                      {flag.conflicting_enrolment.student_name} • {flag.conflicting_enrolment.admission_date}
                    </div>
                  </div>
                </div>

                {activeFlagId === flag.id && (
                  <form onSubmit={handleResolveFlag} className="pt-2 border-t border-slate-100 flex flex-wrap gap-3 items-end">
                    <select
                      value={flagStatus}
                      onChange={(e) =>
                        setFlagStatus(e.target.value as 'UNDER_REVIEW' | 'RESOLVED_VALID' | 'CONFIRMED_DUPLICATE')
                      }
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    >
                      <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                      <option value="RESOLVED_VALID">RESOLVED_VALID</option>
                      <option value="CONFIRMED_DUPLICATE">CONFIRMED_DUPLICATE</option>
                    </select>
                    <input
                      required
                      minLength={3}
                      value={flagNotes}
                      onChange={(e) => setFlagNotes(e.target.value)}
                      placeholder="Enter investigation notes..."
                      className="flex-1 min-w-[240px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <ActionButton type="submit" variant="primary" size="sm" icon={<Check className="h-3.5 w-3.5" />}>
                      Save Decision
                    </ActionButton>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}

        {activeNav === 'reports' && (
          <div className="space-y-5">
            <div className="vs-card p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-extrabold text-[#0B2A6B]">Executive &amp; Regulatory Reports</h2>
                <p className="text-xs text-slate-500">
                  Export single-domain CSV/Excel snapshots or download the multi-sheet Executive Regulatory Workbook.
                </p>
              </div>
              <ActionButton
                variant="navy"
                size="md"
                icon={<Download className="h-4 w-4" />}
                onClick={() =>
                  void downloadFile(
                    '/analytics/reports/export?report_type=executive_bundle&format=xlsx',
                    'vidya_setu_executive_bundle.xlsx'
                  )
                }
              >
                Download Multi-Sheet Executive Workbook (.xlsx)
              </ActionButton>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(
                [
                  ['enrolment', 'Enrolment Report', 'All student enrolments with masked APAAR & course tags'],
                  ['institution', 'Institution Report', 'Registered institutions, state distribution & approval status'],
                  ['verification', 'Verification Report', 'APAAR verification & validation status summary'],
                  ['compliance', 'Compliance Report', 'Approved intake vs actual & supernumerary utilization'],
                  ['anomalies', 'Anomaly Findings Report', 'Explainable admission anomaly cases & review status'],
                  ['quality_scores', 'Data Quality Report', 'Weighted data quality indicators & recommendations'],
                ] as const
              ).map(([type, title, desc]) => (
                <div key={type} className="vs-card vs-card-hover p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-blue-50 to-sky-100 text-blue-700 flex items-center justify-center mb-3 border border-blue-200/70">
                      <FileSpreadsheet className="h-6 w-6" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{title}</h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">{desc}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <ActionButton
                      variant="primary"
                      size="sm"
                      className="w-full"
                      icon={<Download className="h-3.5 w-3.5" />}
                      onClick={() =>
                        void downloadFile(
                          `/analytics/reports/export?report_type=${type}&format=csv`,
                          `vidya_setu_${type}_report.csv`
                        )
                      }
                    >
                      CSV
                    </ActionButton>
                    <ActionButton
                      variant="secondary"
                      size="sm"
                      className="w-full"
                      icon={<Download className="h-3.5 w-3.5" />}
                      onClick={() =>
                        void downloadFile(
                          `/analytics/reports/export?report_type=${type}&format=xlsx`,
                          `vidya_setu_${type}_report.xlsx`
                        )
                      }
                    >
                      Excel
                    </ActionButton>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeNav === 'settings' && (
          <div className="space-y-5">
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="vs-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[#0B2A6B]">
                    <Lock className="h-4 w-4" />
                    <h2 className="text-sm font-bold">Audit Hash-Chain Ledger</h2>
                  </div>
                  <ActionButton
                    variant="primary"
                    size="sm"
                    icon={<ShieldCheck className="h-3.5 w-3.5" />}
                    onClick={handleVerifyAuditChain}
                  >
                    Verify Chain
                  </ActionButton>
                </div>

                {/* Visual linked hash-chain nodes */}
                <div className="flex items-center gap-1.5 overflow-x-auto py-2">
                  {auditEvents.slice(0, 6).reverse().map((ev, idx, arr) => (
                    <div key={ev.sequence_no} className="flex items-center gap-1.5 shrink-0">
                      <div
                        className={`rounded-xl border px-2.5 py-2 text-[10px] font-mono ${
                          chainResult && !chainResult.valid
                            ? 'bg-rose-50 border-rose-200 text-rose-800'
                            : 'bg-[#F4F8FF] border-[#DCE6F5] text-[#0B2A6B]'
                        }`}
                      >
                        <div className="font-bold">#{ev.sequence_no}</div>
                        <div className="text-[9px] text-slate-500">{ev.event_hash.slice(0, 6)}</div>
                      </div>
                      {idx < arr.length - 1 && <span className="text-blue-400 font-bold">→</span>}
                    </div>
                  ))}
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

              <div className="vs-card p-5 space-y-4">
                <h2 className="text-sm font-bold text-[#0B2A6B]">Validation &amp; Alert Preferences</h2>
                <div className="space-y-3 text-xs">
                  <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 cursor-pointer">
                    <span className="font-medium text-slate-800">Strict 12-Digit APAAR Format Enforcement</span>
                    <input
                      type="checkbox"
                      checked={strictFormatEnforcement}
                      onChange={(e) => setStrictFormatEnforcement(e.target.checked)}
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 cursor-pointer">
                    <span className="font-medium text-slate-800">Cross-Institution Duplicate Alerts</span>
                    <input
                      type="checkbox"
                      checked={autoCrossDupAlerts}
                      onChange={(e) => setAutoCrossDupAlerts(e.target.checked)}
                    />
                  </label>
                  {providerStatus && (
                    <div className="rounded-xl border border-[#DCE6F5] bg-[#F4F8FF] p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#0B2A6B]">APAAR / ABC Gateway Status</span>
                        <StatusBadge
                          status={providerStatus.official_gateway_configured ? 'VERIFIED_OFFICIAL' : 'PENDING_VERIFICATION'}
                        />
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Mode: <strong className="uppercase">{providerStatus.provider_mode}</strong> • Provider:{' '}
                        <span className="font-mono">{providerStatus.provider_name}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {providerStatus.official_gateway_configured
                          ? `Connected to ${providerStatus.gateway_host}${providerStatus.verify_path}`
                          : 'Set VIDYA_SETU_APAAR_PROVIDER_MODE=official, VIDYA_SETU_APAAR_API_BASE_URL, and VIDYA_SETU_APAAR_API_KEY in backend/.env to enable live gateway calls.'}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="vs-card overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100">
                <h3 className="text-sm font-bold text-[#0B2A6B]">Recent Hash-Chained Audit Events</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F4F8FF] text-slate-600 uppercase text-[10px] border-b border-[#DCE6F5]">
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
                        <td className="px-4 py-2.5 font-mono">#{ev.sequence_no}</td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{ev.action}</td>
                        <td className="px-4 py-2.5">{ev.entity_type} #{ev.entity_id}</td>
                        <td className="px-4 py-2.5"><StatusBadge status={ev.actor_role} /></td>
                        <td className="px-4 py-2.5 text-slate-600">{ev.reason}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{ev.event_hash.slice(0, 14)}...</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

function MetricTile({
  icon,
  iconBg,
  label,
  value,
  delta,
  deltaTone,
}: {
  icon: React.ReactNode;
  iconBg: string;
  label: string;
  value: number;
  delta: string;
  deltaTone: 'teal' | 'blue' | 'amber' | 'red';
}) {
  const deltaClass =
    deltaTone === 'teal'
      ? 'text-teal-700 bg-teal-50'
      : deltaTone === 'red'
      ? 'text-rose-700 bg-rose-50'
      : deltaTone === 'amber'
      ? 'text-amber-700 bg-amber-50'
      : 'text-blue-700 bg-blue-50';

  return (
    <div className="vs-card vs-card-hover p-4 flex items-center gap-4">
      <div className={`h-12 w-12 rounded-2xl ${iconBg} flex items-center justify-center shrink-0`}>
        {icon}
      </div>
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-500 truncate">{label}</div>
        <div className="text-2xl font-extrabold text-slate-900 leading-tight mt-0.5 tabular-nums">{value}</div>
        <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold mt-1 ${deltaClass}`}>
          {delta}
        </span>
      </div>
    </div>
  );
}

function InputField({
  label,
  value,
  onChange,
  type = 'text',
  required = false,
  placeholder = '',
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <div>
      <label className="block text-[11px] font-semibold text-slate-700 mb-1">{label}</label>
      <input
        type={type}
        required={required}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
      />
    </div>
  );
}
