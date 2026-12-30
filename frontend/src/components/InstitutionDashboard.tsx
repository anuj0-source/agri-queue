import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  CloudUpload,
  Download,
  FileSpreadsheet,
  GraduationCap,
  History,
  LayoutDashboard,
  Pencil,
  Plus,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { ActionButton } from './ActionButton';
import { apiRequest, downloadFile } from '../api/client';
import type {
  ApaarProviderStatus,
  BulkBatchItem,
  BulkUploadResult,
  CorrectionItem,
  Course,
  DuplicateFlag,
  EnrolmentRecord,
  Institution,
  IntakeSummary,
  PredictiveAnalyticsData,
  QualityScoreData,
  UserProfile,
} from '../types/api';
import { AppShell, type NavItem } from './AppShell';
import { GroupedBarChart, QualityGauge, StackedRatioBar } from './Charts';
import { PredictiveAnalyticsPanel } from './IntelligencePanels';
import { CardReviews } from './CardReviews';
import { StatusBadge } from './StatusBadge';
import { StudentHistoryPanel } from './StudentHistoryPanel';

type InstNav = 'dashboard' | 'students' | 'uploads' | 'courses' | 'warnings' | 'reports';

export function InstitutionDashboard({
  user,
  onLogout,
}: {
  user: UserProfile;
  onLogout: () => void;
}) {
  const institutionId = user.institution_id!;
  const [activeNav, setActiveNav] = useState<InstNav>('dashboard');
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [intakeSummary, setIntakeSummary] = useState<IntakeSummary[]>([]);
  const [qualityScore, setQualityScore] = useState<QualityScoreData | null>(null);
  const [predictive, setPredictive] = useState<PredictiveAnalyticsData | null>(null);
  const [showQualityDetails, setShowQualityDetails] = useState(false);
  const [students, setStudents] = useState<EnrolmentRecord[]>([]);
  const [batches, setBatches] = useState<BulkBatchItem[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateFlag[]>([]);
  const [corrections, setCorrections] = useState<CorrectionItem[]>([]);
  const [providerStatus, setProviderStatus] = useState<ApaarProviderStatus | null>(null);
  const [historyStudent, setHistoryStudent] = useState<EnrolmentRecord | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [showAddStudent, setShowAddStudent] = useState(false);
  const [formatFeedback, setFormatFeedback] = useState<string | null>(null);
  const [stuForm, setStuForm] = useState({
    apaar_id: '',
    full_name: '',
    dob: '',
    gender: 'Male',
    course_id: '',
    institution_student_id: '',
    academic_year: '2026-27',
    admission_year: '2026',
    admission_date: '2026-08-15',
    admission_category: 'GENERAL',
    seat_category: 'REGULAR',
    is_supernumerary: false,
    is_nri: false,
    is_oci: false,
    is_foreign_national: false,
  });

  const [editingStudent, setEditingStudent] = useState<EnrolmentRecord | null>(null);
  const [editStatus, setEditStatus] = useState<'ACTIVE' | 'WITHDRAWN' | 'COMPLETED' | 'SUSPENDED'>('WITHDRAWN');
  const [editReason, setEditReason] = useState('');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<BulkUploadResult | null>(null);

  const [courseForm, setCourseForm] = useState({
    course_name: 'B.Tech',
    branch: '',
    degree_level: 'UG',
    academic_year: '2026-27',
    approved_intake: '60',
    permitted_supernumerary: '6',
    approval_conditions: '',
  });
  const [studentSearch, setStudentSearch] = useState('');
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    contact_email: '',
    contact_phone: '',
    address: '',
  });

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [instRes, crsRes, intRes, qualRes, stuRes, batRes, dupRes, corrRes, predRes, provRes] = await Promise.all([
        apiRequest<Institution>(`/institutions/${institutionId}`),
        apiRequest<Course[]>(`/institutions/${institutionId}/courses`),
        apiRequest<IntakeSummary[]>(`/institutions/${institutionId}/intake-summary`),
        apiRequest<QualityScoreData>(`/institutions/${institutionId}/quality-score`),
        apiRequest<EnrolmentRecord[]>('/enrolments?page_size=100'),
        apiRequest<BulkBatchItem[]>('/enrolments/batches'),
        apiRequest<DuplicateFlag[]>('/validation/duplicates'),
        apiRequest<CorrectionItem[]>('/enrolments/corrections'),
        apiRequest<PredictiveAnalyticsData>('/intelligence/predictive-analytics'),
        apiRequest<ApaarProviderStatus>('/validation/apaar/provider-status').catch(() => null),
      ]);
      setInstitution(instRes.data);
      setProfileForm({
        contact_email: instRes.data.contact_email,
        contact_phone: instRes.data.contact_phone,
        address: instRes.data.address,
      });
      setCourses(crsRes.data);
      setIntakeSummary(intRes.data);
      setQualityScore(qualRes.data);
      setStudents(stuRes.data);
      setBatches(batRes.data);
      setDuplicates(dupRes.data);
      setCorrections(corrRes.data);
      setPredictive(predRes.data);
      setProviderStatus(provRes?.data ?? null);
      if (crsRes.data.length > 0 && !stuForm.course_id) {
        setStuForm((prev) => ({ ...prev, course_id: String(crsRes.data[0].id) }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load institution dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiRequest<Institution>(`/institutions/${institutionId}`),
      apiRequest<Course[]>(`/institutions/${institutionId}/courses`),
      apiRequest<IntakeSummary[]>(`/institutions/${institutionId}/intake-summary`),
      apiRequest<QualityScoreData>(`/institutions/${institutionId}/quality-score`),
      apiRequest<EnrolmentRecord[]>('/enrolments?page_size=100'),
      apiRequest<BulkBatchItem[]>('/enrolments/batches'),
      apiRequest<DuplicateFlag[]>('/validation/duplicates'),
      apiRequest<CorrectionItem[]>('/enrolments/corrections'),
      apiRequest<PredictiveAnalyticsData>('/intelligence/predictive-analytics'),
      apiRequest<ApaarProviderStatus>('/validation/apaar/provider-status').catch(() => null),
    ])
      .then(([instRes, crsRes, intRes, qualRes, stuRes, batRes, dupRes, corrRes, predRes, provRes]) => {
        if (cancelled) return;
        setInstitution(instRes.data);
        setProfileForm({
          contact_email: instRes.data.contact_email,
          contact_phone: instRes.data.contact_phone,
          address: instRes.data.address,
        });
        setCourses(crsRes.data);
        setIntakeSummary(intRes.data);
        setQualityScore(qualRes.data);
        setStudents(stuRes.data);
        setBatches(batRes.data);
        setDuplicates(dupRes.data);
        setCorrections(corrRes.data);
        setPredictive(predRes.data);
        setProviderStatus(provRes?.data ?? null);
        if (crsRes.data.length > 0) {
          setStuForm((prev) =>
            prev.course_id ? prev : { ...prev, course_id: String(crsRes.data[0].id) }
          );
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load institution dashboard.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [institutionId]);

  async function checkApaarFormat(val: string) {
    if (!val.trim()) {
      setFormatFeedback(null);
      return;
    }
    try {
      const res = await apiRequest<{ is_valid: boolean; error_message: string | null; authenticity_disclaimer: string }>(
        '/validation/apaar/check-format',
        { method: 'POST', body: JSON.stringify({ apaar_id: val }) }
      );
      setFormatFeedback(
        res.data.is_valid
          ? `Format valid (12 digits). ${res.data.authenticity_disclaimer}`
          : res.data.error_message || 'Invalid APAAR format.'
      );
    } catch {
      setFormatFeedback(null);
    }
  }

  async function handleAddStudent(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{
        duplicate_flags_created: number;
        intake_warning: boolean;
        verification_message: string;
      }>('/enrolments', {
        method: 'POST',
        body: JSON.stringify({
          ...stuForm,
          course_id: Number(stuForm.course_id),
          admission_year: Number(stuForm.admission_year),
        }),
      });
      setShowAddStudent(false);
      setStuForm({ ...stuForm, apaar_id: '', full_name: '', dob: '', institution_student_id: '' });
      setFormatFeedback(null);
      setMessage(
        `Student saved. ${
          res.data.duplicate_flags_created > 0 ? `${res.data.duplicate_flags_created} duplicate flag(s) raised. ` : ''
        }${res.data.intake_warning ? 'Intake excess warning triggered. ' : ''}(${res.data.verification_message})`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add student.');
    }
  }

  async function handleUpdateStudentStatus(e: FormEvent) {
    e.preventDefault();
    if (!editingStudent) return;
    setError(null);
    try {
      await apiRequest(`/enrolments/${editingStudent.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enrolment_status: editStatus, reason: editReason }),
      });
      setEditingStudent(null);
      setEditReason('');
      setMessage('Student status updated and recorded in audit trail.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  }

  async function handleBulkUpload(e: FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;
    setUploading(true);
    setError(null);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      const res = await apiRequest<BulkUploadResult>('/enrolments/bulk-upload', {
        method: 'POST',
        body: formData,
      });
      setUploadResult(res.data);
      setSelectedFile(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleAddCourse(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest(`/institutions/${institutionId}/courses`, {
        method: 'POST',
        body: JSON.stringify({
          ...courseForm,
          approved_intake: Number(courseForm.approved_intake),
          permitted_supernumerary: Number(courseForm.permitted_supernumerary),
        }),
      });
      setCourseForm({ ...courseForm, branch: '', approval_conditions: '' });
      setMessage('Course and approved intake configured.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to configure course.');
    }
  }

  async function handleRetryVerification(studentIdentityId: number) {
    setError(null);
    try {
      const res = await apiRequest<{ message: string; apaar_verification_status: string }>(
        `/validation/apaar/verify/${studentIdentityId}`,
        { method: 'POST' }
      );
      setMessage(`${res.data.apaar_verification_status}: ${res.data.message}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification check failed.');
    }
  }

  async function handleBatchVerifyPending() {
    setError(null);
    try {
      const res = await apiRequest<{
        attempted: number;
        verified_official: number;
        still_pending: number;
        mismatch_flagged: number;
      }>('/validation/apaar/verify-pending', { method: 'POST' });
      setMessage(
        `Retried ${res.data.attempted} pending APAAR check(s): ${res.data.verified_official} officially verified, ${res.data.still_pending} pending, ${res.data.mismatch_flagged} mismatch flagged.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch verification failed.');
    }
  }

  async function handleReviewCorrection(correctionId: number, decision: 'APPROVED' | 'REJECTED') {
    const notes = (reviewNotes[correctionId] || '').trim();
    if (notes.length < 3) {
      setError('Please enter reviewer notes (at least 3 characters) before deciding.');
      return;
    }
    setError(null);
    try {
      await apiRequest(`/enrolments/corrections/${correctionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, reviewer_notes: notes }),
      });
      setMessage(`Correction request #${correctionId} ${decision.toLowerCase()} and audited.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Correction review failed.');
    }
  }

  const totalPermitted = intakeSummary.reduce((sum, i) => sum + i.total_permitted_seats, 0);
  const totalActual = intakeSummary.reduce((sum, i) => sum + i.actual_enrolment, 0);
  const excessCourses = intakeSummary.filter((i) => i.potential_excess > 0).length;
  const openCorrections = corrections.filter((c) => c.status === 'OPEN').length;
  const pendingIssues =
    excessCourses + duplicates.filter((d) => d.investigation_status === 'OPEN').length + openCorrections;
  const utilPct = totalPermitted > 0 ? Math.round((totalActual / totalPermitted) * 1000) / 10 : 0;

  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, section: 'Overview' },
    { id: 'students', label: 'Students', icon: <Users className="h-4 w-4" />, section: 'Academic Records' },
    { id: 'uploads', label: 'Bulk Upload', icon: <Upload className="h-4 w-4" />, section: 'Academic Records' },
    { id: 'courses', label: 'Courses & Intake', icon: <BookOpen className="h-4 w-4" />, section: 'Academic Records' },
    { id: 'warnings', label: 'Pending Issues', icon: <ShieldAlert className="h-4 w-4" />, badge: pendingIssues, section: 'Compliance' },
    { id: 'reports', label: 'Reports', icon: <FileSpreadsheet className="h-4 w-4" />, section: 'Compliance' },
  ];

  const filteredStudents = students.filter((s) => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.full_name.toLowerCase().includes(q) ||
      s.institution_student_id.toLowerCase().includes(q) ||
      s.masked_apaar.toLowerCase().includes(q) ||
      s.branch.toLowerCase().includes(q)
    );
  });

  return (
    <AppShell
      user={user}
      title={institution?.name || user.institution_name || 'Institution Dashboard'}
      subtitle={
        institution
          ? `${institution.aicte_code} • ${institution.institution_type} • ${institution.district}, ${institution.state}`
          : undefined
      }
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={(id) => setActiveNav(id as InstNav)}
      onLogout={onLogout}
      alertCount={pendingIssues}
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

        {loading && !institution ? (
          <div className="vs-card p-10 text-center text-sm text-slate-500">
            Loading institution workspace...
          </div>
        ) : null}

        {activeNav === 'dashboard' && (
          <div className="space-y-6">
            {institution && (
              <div className="vs-card p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  <span className="font-bold text-[#0B2A6B] mr-2">Institution Profile:</span>
                  {institution.contact_email} • {institution.contact_phone} • {institution.address}
                </div>
                <ActionButton
                  variant="secondary"
                  size="sm"
                  icon={editingProfile ? <X className="h-3.5 w-3.5" /> : <Settings2 className="h-3.5 w-3.5" />}
                  onClick={() => setEditingProfile(!editingProfile)}
                >
                  {editingProfile ? 'Close Profile Editor' : 'Manage Profile'}
                </ActionButton>
              </div>
            )}

            {editingProfile && institution && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError(null);
                  try {
                    await apiRequest(`/institutions/${institutionId}`, {
                      method: 'PUT',
                      body: JSON.stringify(profileForm),
                    });
                    setEditingProfile(false);
                    setMessage('Institution contact profile updated.');
                    await loadAll();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Profile update failed.');
                  }
                }}
                className="vs-card p-5 grid sm:grid-cols-3 gap-3 items-end"
              >
                <SimpleInput
                  label="Official Contact Email"
                  type="email"
                  required
                  value={profileForm.contact_email}
                  onChange={(v) => setProfileForm({ ...profileForm, contact_email: v })}
                />
                <SimpleInput
                  label="Official Phone"
                  required
                  value={profileForm.contact_phone}
                  onChange={(v) => setProfileForm({ ...profileForm, contact_phone: v })}
                />
                <SimpleInput
                  label="Campus Address"
                  required
                  value={profileForm.address}
                  onChange={(v) => setProfileForm({ ...profileForm, address: v })}
                />
                <div className="sm:col-span-3 flex justify-end">
                  <ActionButton type="submit" variant="primary" size="md" icon={<Check className="h-3.5 w-3.5" />}>
                    Save Profile
                  </ActionButton>
                </div>
              </form>
            )}

            {/* 3 Hero KPI Tiles */}
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="vs-card vs-card-hover p-5 flex items-center gap-4">
                <div className="h-12 w-12 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                  <GraduationCap className="h-6 w-6" />
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-500">Approved Intake</div>
                  <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{totalPermitted}</div>
                  <span className="inline-block rounded-full bg-blue-50 text-blue-700 px-2 py-0.5 text-[10px] font-bold mt-1">
                    {courses.length} Courses Configured
                  </span>
                </div>
              </div>

              <div className="vs-card vs-card-hover p-5 flex items-center gap-4">
                <div className="h-12 w-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Users className="h-6 w-6" />
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-500">Actual Enrolment</div>
                  <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{totalActual}</div>
                  <span className="inline-block rounded-full bg-teal-50 text-teal-700 px-2 py-0.5 text-[10px] font-bold mt-1">
                    {utilPct}% Utilization
                  </span>
                </div>
              </div>

              <div className="vs-card vs-card-hover p-5 flex items-center gap-4">
                <div className="h-12 w-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-6 w-6" />
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-500">Pending Issues</div>
                  <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{pendingIssues}</div>
                  <span className="inline-block rounded-full bg-amber-50 text-amber-700 px-2 py-0.5 text-[10px] font-bold mt-1">
                    {excessCourses} Excess • {duplicates.length} Duplicate
                  </span>
                </div>
              </div>
            </div>

            {/* Course-wise Enrolment + Data Quality Score Radial Gauge */}
            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 vs-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-sm font-bold text-[#0B2A6B]">Course-wise Enrolment</h2>
                    <p className="text-[11px] text-slate-500">
                      Permitted seats (approved + supernumerary) vs active enrolled students
                    </p>
                  </div>
                  <ActionButton
                    variant="primary"
                    size="md"
                    icon={<Upload className="h-3.5 w-3.5" />}
                    onClick={() => setActiveNav('uploads')}
                  >
                    Bulk Upload
                  </ActionButton>
                </div>
                <GroupedBarChart
                  items={intakeSummary.map((item) => ({
                    label: `${item.course_name} (${item.branch.split(' ').map((w) => w[0]).join('')})`,
                    approved: item.total_permitted_seats,
                    enrolled: item.actual_enrolment,
                  }))}
                />
              </div>

              <div className="lg:col-span-4 vs-card p-6 flex flex-col items-center justify-between text-center">
                <div>
                  <h2 className="text-sm font-bold text-[#0B2A6B]">Data Quality Score</h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">Internal institutional readiness metric</p>
                </div>

                {qualityScore && (
                  <div className="my-2">
                    <QualityGauge score={qualityScore.overall_score} rating={qualityScore.rating} />
                  </div>
                )}

                <ActionButton
                  variant="secondary"
                  size="sm"
                  icon={<BarChart3 className="h-3.5 w-3.5 text-blue-700" />}
                  onClick={() => setShowQualityDetails(!showQualityDetails)}
                >
                  {showQualityDetails ? 'Hide Details' : 'View Details'}
                </ActionButton>
              </div>
            </div>

            {showQualityDetails && qualityScore && (
              <div className="vs-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#0B2A6B]">Data Quality Parameter Breakdown</h3>
                  <span className="text-[11px] text-slate-500">{qualityScore.disclaimer}</span>
                </div>
                <div className="grid sm:grid-cols-5 gap-3">
                  {qualityScore.parameters.map((p) => {
                    const pct = Math.min(100, Math.round((p.score / Math.max(1, p.weight)) * 100));
                    return (
                      <div key={p.name} className="rounded-xl bg-[#F4F8FF] border border-[#DCE6F5] p-3 space-y-2">
                        <div className="text-[11px] font-semibold text-slate-600">{p.name}</div>
                        <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                          {p.score} <span className="text-xs font-medium text-slate-500">/ {p.weight}</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {qualityScore.improvements && qualityScore.improvements.length > 0 && (
                  <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 text-xs text-amber-950 space-y-1">
                    <div className="font-bold">Recommended Improvements:</div>
                    {qualityScore.improvements.map((imp, idx) => (
                      <div key={idx}>• {imp}</div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {predictive && <PredictiveAnalyticsPanel data={predictive} />}
          </div>
        )}

        {activeNav === 'students' && (
          <div className="space-y-4">
            <CardReviews role="institution" />
            <div className="vs-card p-4">
              <StackedRatioBar
                segments={[
                  {
                    label: 'Active',
                    value: students.filter((s) => s.enrolment_status === 'ACTIVE').length,
                    colorClass: 'bg-emerald-500',
                    dotClass: 'bg-emerald-500',
                  },
                  {
                    label: 'Pending APAAR',
                    value: students.filter((s) => s.apaar_verification_status === 'PENDING_VERIFICATION').length,
                    colorClass: 'bg-amber-400',
                    dotClass: 'bg-amber-400',
                  },
                  {
                    label: 'Withdrawn / Other',
                    value: students.filter((s) => s.enrolment_status !== 'ACTIVE').length,
                    colorClass: 'bg-slate-400',
                    dotClass: 'bg-slate-400',
                  },
                  {
                    label: 'Flagged',
                    value: students.filter((s) => s.validation_status !== 'VALID').length,
                    colorClass: 'bg-rose-500',
                    dotClass: 'bg-rose-500',
                  },
                ]}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search name, roll ID, masked APAAR, branch..."
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs w-80 focus:border-blue-600 focus:outline-none"
              />
              <div className="flex flex-wrap gap-2 items-center">
                {providerStatus && (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold ${
                      providerStatus.official_gateway_configured
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        providerStatus.official_gateway_configured ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    />
                    {providerStatus.official_gateway_configured
                      ? `APAAR Gateway: ${providerStatus.gateway_host}`
                      : providerStatus.provider_mode === 'official'
                      ? 'Official Mode: Gateway Credentials Missing'
                      : 'APAAR Mode: Mock Sandbox'}
                  </span>
                )}
                <ActionButton
                  variant="outline"
                  size="md"
                  icon={<RefreshCw className="h-3.5 w-3.5 text-blue-700" />}
                  onClick={() => void handleBatchVerifyPending()}
                >
                  Retry Pending APAAR
                </ActionButton>
                <ActionButton
                  variant="primary"
                  size="md"
                  icon={showAddStudent ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  onClick={() => setShowAddStudent(!showAddStudent)}
                >
                  {showAddStudent ? 'Close Form' : 'Add Individual Student'}
                </ActionButton>
              </div>
            </div>

            {showAddStudent && (
              <form
                onSubmit={handleAddStudent}
                className="vs-card p-5 grid sm:grid-cols-2 lg:grid-cols-3 gap-4"
              >
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    12-Digit APAAR ID *
                  </label>
                  <input
                    required
                    value={stuForm.apaar_id}
                    onChange={(e) => {
                      setStuForm({ ...stuForm, apaar_id: e.target.value });
                      void checkApaarFormat(e.target.value);
                    }}
                    placeholder="12 numeric digits"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-mono"
                  />
                  {formatFeedback && <p className="text-[11px] text-slate-600 mt-1">{formatFeedback}</p>}
                </div>
                <SimpleInput label="Full Name *" value={stuForm.full_name} onChange={(v) => setStuForm({ ...stuForm, full_name: v })} required />
                <SimpleInput label="Date of Birth *" type="date" value={stuForm.dob} onChange={(v) => setStuForm({ ...stuForm, dob: v })} required />
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Course *</label>
                  <select
                    required
                    value={stuForm.course_id}
                    onChange={(e) => setStuForm({ ...stuForm, course_id: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.course_name} - {c.branch} ({c.academic_year})
                      </option>
                    ))}
                  </select>
                </div>
                <SimpleInput label="Institution Student ID *" value={stuForm.institution_student_id} onChange={(v) => setStuForm({ ...stuForm, institution_student_id: v })} required />
                <SimpleInput label="Admission Date *" type="date" value={stuForm.admission_date} onChange={(v) => setStuForm({ ...stuForm, admission_date: v })} required />
                <SimpleInput label="Admission Category" value={stuForm.admission_category} onChange={(v) => setStuForm({ ...stuForm, admission_category: v })} />
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Seat Category</label>
                  <select
                    value={stuForm.seat_category}
                    onChange={(e) =>
                      setStuForm({
                        ...stuForm,
                        seat_category: e.target.value,
                        is_supernumerary: e.target.value !== 'REGULAR',
                        is_nri: e.target.value === 'NRI',
                        is_oci: e.target.value === 'OCI',
                        is_foreign_national: e.target.value === 'FN',
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                  >
                    <option value="REGULAR">REGULAR</option>
                    <option value="SUPERNUMERARY">SUPERNUMERARY</option>
                    <option value="TFW">TFW</option>
                    <option value="NRI">NRI</option>
                    <option value="OCI">OCI</option>
                    <option value="FN">Foreign National (FN)</option>
                  </select>
                </div>
                <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                  <ActionButton type="submit" variant="success" size="md" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
                    Validate &amp; Save Student Record
                  </ActionButton>
                </div>
              </form>
            )}

            {editingStudent && (
              <form
                onSubmit={handleUpdateStudentStatus}
                className="bg-blue-50/80 border border-blue-200 rounded-2xl p-4 flex flex-wrap items-end gap-3"
              >
                <div className="text-xs font-bold text-[#0B2A6B]">
                  Update Status: {editingStudent.full_name} ({editingStudent.masked_apaar})
                </div>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as 'ACTIVE' | 'WITHDRAWN' | 'COMPLETED' | 'SUSPENDED')}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="WITHDRAWN">WITHDRAWN</option>
                  <option value="COMPLETED">COMPLETED</option>
                  <option value="SUSPENDED">SUSPENDED</option>
                </select>
                <input
                  required
                  minLength={3}
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Mandatory audit reason..."
                  className="flex-1 min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
                <ActionButton type="submit" variant="primary" size="sm" icon={<Check className="h-3.5 w-3.5" />}>
                  Save Status
                </ActionButton>
                <ActionButton variant="outline" size="sm" icon={<X className="h-3.5 w-3.5" />} onClick={() => setEditingStudent(null)}>
                  Cancel
                </ActionButton>
              </form>
            )}

            <div className="vs-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F4F8FF] text-slate-600 uppercase text-[10px] border-b border-[#DCE6F5]">
                    <tr>
                      <th className="px-4 py-3">Masked APAAR</th>
                      <th className="px-4 py-3">Student &amp; Roll ID</th>
                      <th className="px-4 py-3">Course / Seat</th>
                      <th className="px-4 py-3">APAAR Status</th>
                      <th className="px-4 py-3">Enrolment</th>
                      <th className="px-4 py-3">Validation</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-semibold text-blue-900">{s.masked_apaar}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{s.full_name}</div>
                          <div className="text-[11px] text-slate-500">{s.institution_student_id} • DOB {s.dob}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div>{s.course_name} ({s.branch})</div>
                          <div className="text-[11px] text-slate-500">{s.seat_category} • {s.admission_category}</div>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={s.apaar_verification_status} /></td>
                        <td className="px-4 py-3"><StatusBadge status={s.enrolment_status} /></td>
                        <td className="px-4 py-3"><StatusBadge status={s.validation_status} /></td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <ActionButton
                              variant="pill-blue"
                              size="xs"
                              icon={<RefreshCw className="h-3 w-3" />}
                              onClick={() => handleRetryVerification(s.student_identity_id)}
                            >
                              Verify
                            </ActionButton>
                            <ActionButton
                              variant="pill-indigo"
                              size="xs"
                              icon={<History className="h-3 w-3" />}
                              onClick={() => setHistoryStudent(s)}
                            >
                              History
                            </ActionButton>
                            <ActionButton
                              variant="pill-slate"
                              size="xs"
                              icon={<Pencil className="h-3 w-3" />}
                              onClick={() => {
                                setEditingStudent(s);
                                setEditStatus(s.enrolment_status);
                              }}
                            >
                              Edit
                            </ActionButton>
                          </div>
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

        {activeNav === 'uploads' && (
          <div className="space-y-6">
            <div className="grid lg:grid-cols-12 gap-6">
              {/* Left Dropzone */}
              <form
                onSubmit={handleBulkUpload}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) setSelectedFile(dropped);
                }}
                className="lg:col-span-7 vs-card p-6 flex flex-col justify-between gap-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#0B2A6B]">Bulk Upload</h2>
                  <ActionButton
                    variant="secondary"
                    size="xs"
                    icon={<Download className="h-3 w-3" />}
                    onClick={() => void downloadFile('/enrolments/template', 'vidya_setu_bulk_template.csv')}
                  >
                    CSV Template
                  </ActionButton>
                </div>

                <label
                  className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-10 text-center transition-all cursor-pointer ${
                    dragging
                      ? 'border-blue-600 bg-blue-50'
                      : 'border-sky-300 bg-[#F4F8FF] hover:bg-blue-50/75'
                  }`}
                >
                  <div className="h-16 w-16 rounded-full bg-gradient-to-br from-blue-100 to-sky-100 text-blue-700 flex items-center justify-center mb-3 shadow-xs">
                    <CloudUpload className="h-8 w-8" />
                  </div>
                  <p className="text-sm font-bold text-slate-900">
                    {selectedFile ? selectedFile.name : 'Drag & drop your file here'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">or</p>
                  <span className="mt-2 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] text-white text-xs font-semibold px-4 py-2 shadow-xs">
                    Browse Files
                  </span>
                  <p className="text-[11px] text-slate-400 mt-3">Supports CSV, XLSX (Max 5MB)</p>
                  <input
                    type="file"
                    accept=".csv,.xlsx"
                    className="hidden"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  />
                </label>

                <div className="flex justify-end">
                  <ActionButton
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={!selectedFile || uploading}
                    icon={<Upload className="h-4 w-4" />}
                  >
                    {uploading ? 'Processing Batch...' : 'Upload & Validate Batch'}
                  </ActionButton>
                </div>
              </form>

              {/* Right Upload Summary Card */}
              <div className="lg:col-span-5 vs-card p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-4">
                  <h2 className="text-sm font-bold text-[#0B2A6B]">Upload Summary</h2>
                  {uploadResult && (
                    <StackedRatioBar
                      segments={[
                        {
                          label: 'Processed',
                          value: uploadResult.summary.successfully_processed,
                          colorClass: 'bg-emerald-500',
                          dotClass: 'bg-emerald-500',
                        },
                        {
                          label: 'Invalid',
                          value: uploadResult.summary.invalid_records,
                          colorClass: 'bg-rose-500',
                          dotClass: 'bg-rose-500',
                        },
                        {
                          label: 'Duplicates',
                          value: uploadResult.summary.duplicate_records,
                          colorClass: 'bg-amber-400',
                          dotClass: 'bg-amber-400',
                        },
                      ]}
                    />
                  )}
                  <div className="divide-y divide-slate-100 text-xs">
                    <SummaryRow label="Total Records" value={uploadResult?.summary.total_uploaded ?? 0} />
                    <SummaryRow label="Processed" value={uploadResult?.summary.successfully_processed ?? 0} tone="teal" />
                    <SummaryRow label="Invalid" value={uploadResult?.summary.invalid_records ?? 0} tone="red" />
                    <SummaryRow label="Duplicates" value={uploadResult?.summary.duplicate_records ?? 0} tone="amber" />
                    <SummaryRow label="Pending APAAR" value={uploadResult?.summary.pending_apaar_verification ?? 0} tone="amber" />
                    <SummaryRow label="Warnings" value={uploadResult?.summary.intake_warnings ?? 0} tone="amber" />
                  </div>
                </div>

                {uploadResult && (
                  <div className="mt-4 space-y-3">
                    {uploadResult.reconciliation && (
                      <div className="rounded-xl border border-[#DCE6F5] bg-[#F4F8FF] p-3 text-[11px] space-y-1">
                        <div className="font-bold text-[#0B2A6B]">Automated Reconciliation Summary</div>
                        <div className="grid grid-cols-3 gap-1.5 text-slate-700">
                          <span>New: <strong>{uploadResult.reconciliation.new_students}</strong></span>
                          <span>Updated: <strong>{uploadResult.reconciliation.updated_records}</strong></span>
                          <span>Unchanged: <strong>{uploadResult.reconciliation.unchanged_records}</strong></span>
                          <span>Withdrawn: <strong>{uploadResult.reconciliation.withdrawn_students}</strong></span>
                          <span>Conflicts: <strong>{uploadResult.reconciliation.conflicting_records}</strong></span>
                          <span>Unexpected: <strong>{uploadResult.reconciliation.unexpected_status_changes}</strong></span>
                        </div>
                      </div>
                    )}
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span>Upload completed with partial-success &amp; reconciliation.</span>
                    </div>
                    {uploadResult.errors.length > 0 && (
                      <ActionButton
                        variant="secondary"
                        size="md"
                        className="w-full"
                        icon={<Download className="h-3.5 w-3.5 text-blue-700" />}
                        onClick={() =>
                          void downloadFile(
                            `/enrolments/batches/${uploadResult.batch_id}/errors?format=csv`,
                            `batch_${uploadResult.batch_id}_errors.csv`
                          )
                        }
                      >
                        Download Error Report CSV ({uploadResult.errors.length} notes)
                      </ActionButton>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="vs-card overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100">
                <h3 className="text-sm font-bold text-[#0B2A6B]">Recent Upload Batches</h3>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4F8FF] text-slate-600 uppercase text-[10px] border-b border-[#DCE6F5]">
                  <tr>
                    <th className="px-4 py-3">Batch</th>
                    <th className="px-4 py-3">Filename</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Processed</th>
                    <th className="px-4 py-3 text-right">Invalid</th>
                    <th className="px-4 py-3 text-right">Duplicates</th>
                    <th className="px-4 py-3 text-right">Error CSV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {batches.map((b) => (
                    <tr key={b.id}>
                      <td className="px-4 py-2.5 font-mono">#{b.id}</td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{b.filename}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{b.total_rows}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-teal-700">{b.processed_count}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-rose-600">{b.invalid_count}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-amber-700">{b.duplicate_count}</td>
                      <td className="px-4 py-2.5 text-right">
                        <ActionButton
                          variant="pill-blue"
                          size="xs"
                          icon={<Download className="h-3 w-3" />}
                          onClick={() => void downloadFile(`/enrolments/batches/${b.id}/errors?format=csv`, `batch_${b.id}_errors.csv`)}
                        >
                          Download
                        </ActionButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeNav === 'courses' && (
          <div className="space-y-6">
            <form
              onSubmit={handleAddCourse}
              className="vs-card p-5 grid sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end"
            >
              <SimpleInput label="Course *" value={courseForm.course_name} onChange={(v) => setCourseForm({ ...courseForm, course_name: v })} required />
              <SimpleInput label="Branch *" value={courseForm.branch} onChange={(v) => setCourseForm({ ...courseForm, branch: v })} required />
              <SimpleInput label="Academic Year *" value={courseForm.academic_year} onChange={(v) => setCourseForm({ ...courseForm, academic_year: v })} required />
              <SimpleInput label="Approved Intake *" type="number" value={courseForm.approved_intake} onChange={(v) => setCourseForm({ ...courseForm, approved_intake: v })} required />
              <SimpleInput label="Supernumerary" type="number" value={courseForm.permitted_supernumerary} onChange={(v) => setCourseForm({ ...courseForm, permitted_supernumerary: v })} />
              <ActionButton type="submit" variant="primary" size="md" icon={<Plus className="h-3.5 w-3.5" />}>
                Add Course
              </ActionButton>
            </form>

            <div className="vs-card overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4F8FF] text-slate-600 uppercase text-[10px] border-b border-[#DCE6F5]">
                  <tr>
                    <th className="px-4 py-3">Course</th>
                    <th className="px-4 py-3">Branch</th>
                    <th className="px-4 py-3">Year</th>
                    <th className="px-4 py-3 text-right">Approved Intake</th>
                    <th className="px-4 py-3 text-right">Permitted Supernumerary</th>
                    <th className="px-4 py-3">Seat Utilization</th>
                    <th className="px-4 py-3">Compliance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {intakeSummary.map((c) => (
                    <tr key={c.course_id}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{c.course_name}</td>
                      <td className="px-4 py-3">{c.branch}</td>
                      <td className="px-4 py-3 font-mono">{c.academic_year}</td>
                      <td className="px-4 py-3 text-right font-mono">{c.approved_intake}</td>
                      <td className="px-4 py-3 text-right font-mono">{c.permitted_additional_seats}</td>
                      <td className="px-4 py-3 min-w-[150px]">
                        <div className="flex justify-between text-[11px] font-mono mb-1">
                          <span className="font-bold text-slate-900">{c.actual_enrolment}</span>
                          <span className="text-slate-400">/ {c.total_permitted_seats} ({c.utilization_pct}%)</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              c.potential_excess > 0
                                ? 'bg-rose-500'
                                : c.utilization_pct >= 90
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.min(100, c.utilization_pct)}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3"><StatusBadge status={c.compliance_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeNav === 'warnings' && (
          <div className="space-y-5">
            <h2 className="text-base font-extrabold text-[#0B2A6B]">
              Duplicate, Intake &amp; Student Correction Queue
            </h2>
            {duplicates.length === 0 && excessCourses === 0 && corrections.length === 0 ? (
              <div className="vs-card p-8 text-center text-xs text-slate-500">
                No active warnings or correction requests for your institution.
              </div>
            ) : (
              <div className="space-y-3">
                {corrections.map((cr) => (
                  <div key={cr.id} className="vs-card border-blue-200 p-4 text-xs space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-slate-900">
                          Correction Request: {cr.student_name} ({cr.masked_apaar})
                        </span>
                        <span className="ml-2 text-slate-500">
                          {cr.requested_field} → <strong>{cr.requested_value}</strong>
                        </span>
                      </div>
                      <StatusBadge status={cr.status} />
                    </div>
                    <p className="text-slate-600">{cr.notes}</p>
                    {cr.status === 'OPEN' ? (
                      <div className="flex flex-wrap gap-2 items-center pt-1">
                        <input
                          value={reviewNotes[cr.id] || ''}
                          onChange={(e) =>
                            setReviewNotes({ ...reviewNotes, [cr.id]: e.target.value })
                          }
                          placeholder="Reviewer verification notes..."
                          className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                        />
                        <ActionButton
                          variant="success"
                          size="sm"
                          icon={<Check className="h-3.5 w-3.5" />}
                          onClick={() => void handleReviewCorrection(cr.id, 'APPROVED')}
                        >
                          Approve &amp; Apply
                        </ActionButton>
                        <ActionButton
                          variant="danger"
                          size="sm"
                          icon={<X className="h-3.5 w-3.5" />}
                          onClick={() => void handleReviewCorrection(cr.id, 'REJECTED')}
                        >
                          Reject
                        </ActionButton>
                      </div>
                    ) : (
                      cr.reviewer_notes && (
                        <p className="text-[11px] text-blue-800 font-medium">
                          Reviewer decision: {cr.reviewer_notes}
                        </p>
                      )
                    )}
                  </div>
                ))}
                {intakeSummary
                  .filter((i) => i.potential_excess > 0)
                  .map((i) => (
                    <div key={i.course_id} className="vs-card border-rose-200 p-4 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">
                          Intake Excess Warning: {i.course_name} — {i.branch}
                        </span>
                        <StatusBadge status="EXCESS_WARNING" />
                      </div>
                      <p className="text-slate-600">
                        Active enrolment ({i.actual_enrolment}) exceeds total permitted seats ({i.total_permitted_seats}) by {i.potential_excess}.
                      </p>
                    </div>
                  ))}
                {duplicates.map((flag) => (
                  <div key={flag.id} className="vs-card p-4 text-xs space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold bg-blue-50 text-blue-900 px-2 py-0.5 rounded">
                        APAAR {flag.masked_apaar}
                      </span>
                      <StatusBadge status={flag.flag_type} />
                      <StatusBadge status={flag.investigation_status} />
                    </div>
                    <p className="text-slate-700">{flag.reason}</p>
                    <p className="text-[11px] text-slate-500">
                      Other institutions&apos; private student data remains masked and restricted to AICTE investigators.
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeNav === 'reports' && (
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="vs-card vs-card-hover p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#0B2A6B]">Institution Enrolment Report</h3>
              <p className="text-xs text-slate-500">Download all student enrolments and verification statuses (masked APAAR).</p>
              <div className="flex gap-2">
                <ActionButton
                  variant="primary"
                  size="md"
                  icon={<Download className="h-3.5 w-3.5" />}
                  onClick={() => void downloadFile('/analytics/reports/export?report_type=enrolment&format=csv', 'institution_enrolments.csv')}
                >
                  CSV
                </ActionButton>
                <ActionButton
                  variant="secondary"
                  size="md"
                  icon={<Download className="h-3.5 w-3.5" />}
                  onClick={() => void downloadFile('/analytics/reports/export?report_type=enrolment&format=xlsx', 'institution_enrolments.xlsx')}
                >
                  Excel (.xlsx)
                </ActionButton>
              </div>
            </div>
            <div className="vs-card vs-card-hover p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#0B2A6B]">Intake Compliance Report</h3>
              <p className="text-xs text-slate-500">Course-wise approved intake, supernumerary seats &amp; utilization breakdown.</p>
              <div className="flex gap-2">
                <ActionButton
                  variant="primary"
                  size="md"
                  icon={<Download className="h-3.5 w-3.5" />}
                  onClick={() => void downloadFile('/analytics/reports/export?report_type=compliance&format=csv', 'institution_compliance.csv')}
                >
                  CSV
                </ActionButton>
                <ActionButton
                  variant="secondary"
                  size="md"
                  icon={<Download className="h-3.5 w-3.5" />}
                  onClick={() => void downloadFile('/analytics/reports/export?report_type=compliance&format=xlsx', 'institution_compliance.xlsx')}
                >
                  Excel (.xlsx)
                </ActionButton>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

function SummaryRow({
  label,
  value,
  tone = 'slate',
}: {
  label: string;
  value: number;
  tone?: 'slate' | 'teal' | 'red' | 'amber';
}) {
  const valClass =
    tone === 'teal'
      ? 'text-teal-700'
      : tone === 'red'
      ? 'text-rose-600'
      : tone === 'amber'
      ? 'text-amber-700'
      : 'text-slate-900';
  return (
    <div className="py-2.5 flex items-center justify-between">
      <span className="text-slate-600 font-medium">{label}</span>
      <span className={`font-extrabold text-sm tabular-nums ${valClass}`}>{value}</span>
    </div>
  );
}

function SimpleInput({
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
        className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
      />
    </div>
  );
}
