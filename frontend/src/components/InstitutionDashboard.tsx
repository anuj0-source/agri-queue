import { InputField } from './InputField';
import { StudentDirectory } from './StudentDirectory';
import { Overview } from './Overview';
import { listAll } from '../api/client';
import { useEffect, useState, type FormEvent } from 'react';
import {

  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  CloudUpload,
  Download,
  FileSpreadsheet,

  LayoutDashboard,
  Pencil,
  Plus,
  Settings2,
  ShieldAlert,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useConfirmation } from './useConfirmation';
import { ActionButton } from './ActionButton';
import { apiRequest, downloadFile } from '../api/client';
import type {
  BulkBatchItem,
  BulkUploadResult,
  CorrectionItem,
  Course,
  DuplicateFlag,
  EnrolmentRecord,
  Institution,
  IntakeSummary,
  QualityScoreData,
  UserProfile,
} from '../types/api';
import { AppShell, type NavItem } from './AppShell';
import { QualityGauge, StackedRatioBar } from './Charts';
import { StatusBadge } from './StatusBadge';
import { StudentHistoryPanel } from './StudentHistoryPanel';

type InstNav = 'dashboard' | 'students' | 'uploads' | 'courses' | 'warnings' | 'reports' | 'profile';

export function InstitutionDashboard({
  user,
  onLogout,
}: {
  user: UserProfile;
  onLogout: () => void;
}) {
  const institutionId = user.institution_id!;
  const { ask, confirmation } = useConfirmation();
  const [activeNav, setActiveNav] = useState<InstNav>('dashboard');
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [intakeSummary, setIntakeSummary] = useState<IntakeSummary[]>([]);
  const [qualityScore, setQualityScore] = useState<QualityScoreData | null>(null);
  const [showQualityDetails, setShowQualityDetails] = useState(false);
  const [students, setStudents] = useState<EnrolmentRecord[]>([]);
  const [batches, setBatches] = useState<BulkBatchItem[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateFlag[]>([]);
  const [corrections, setCorrections] = useState<CorrectionItem[]>([]);
  const [historyStudent, setHistoryStudent] = useState<EnrolmentRecord | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [showAddStudent, setShowAddStudent] = useState(false);
  const [formatFeedback, setFormatFeedback] = useState<string | null>(null);
  const [stuForm, setStuForm] = useState(() => ({
    apaar_id: '',
    full_name: '',
    dob: '',
    gender: null,
    course_id: '',
    institution_student_id: '',
    admission_date: new Date().toLocaleDateString('en-CA'),
    admission_category: 'GENERAL',
    seat_category: 'REGULAR',
    is_supernumerary: false,
    is_nri: false,
    is_oci: false,
    is_foreign_national: false,
  }));

  const [editIntake, setEditIntake] = useState<number | null>(null);
  const [editingStudent, setEditingStudent] = useState<EnrolmentRecord | null>(null);
  const [semester, setSemester] = useState('1');
  const [editStatus, setEditStatus] = useState<EnrolmentRecord['enrolment_status']>('WITHDRAWN');
  const [editReason, setEditReason] = useState('');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<BulkUploadResult | null>(null);

  const [courseForm, setCourseForm] = useState(() => ({
    course_name: 'B.Tech',
    branch: '',
    degree_level: 'UG',
    academic_year: String(new Date().getFullYear()) + '-' + String(new Date().getFullYear()+1).slice(-2),
    approved_intake: '60',
    permitted_supernumerary: '6',
    approval_conditions: '',
  }));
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
      const [instRes, crsRes, intRes, qualRes, stuRes, batRes, dupRes, corrRes] = await Promise.all([
        apiRequest<Institution>(`/institutions/${institutionId}`),
        apiRequest<Course[]>(`/institutions/${institutionId}/courses`),
        apiRequest<IntakeSummary[]>(`/institutions/${institutionId}/intake-summary`),
        apiRequest<QualityScoreData>(`/institutions/${institutionId}/quality-score`),
        listAll<EnrolmentRecord>('/enrolments'),
        apiRequest<BulkBatchItem[]>('/enrolments/batches'),
        apiRequest<DuplicateFlag[]>('/validation/duplicates'),
        apiRequest<CorrectionItem[]>('/enrolments/corrections'),
      ]);
      setInstitution(instRes.data);
      if (!editingProfile) setProfileForm({
        contact_email: instRes.data.contact_email,
        contact_phone: instRes.data.contact_phone,
        address: instRes.data.address,
      });
      setCourses(crsRes.data);
      setIntakeSummary(intRes.data);
      setQualityScore(qualRes.data);
      setStudents(stuRes.data.sort((a,b) => Number(needsDecision(b)) - Number(needsDecision(a))));
      setBatches(batRes.data);
      setDuplicates(dupRes.data);
      setCorrections(corrRes.data);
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
      listAll<EnrolmentRecord>('/enrolments'),
      apiRequest<BulkBatchItem[]>('/enrolments/batches'),
      apiRequest<DuplicateFlag[]>('/validation/duplicates'),
      apiRequest<CorrectionItem[]>('/enrolments/corrections'),
    ])
      .then(([instRes, crsRes, intRes, qualRes, stuRes, batRes, dupRes, corrRes]) => {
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
        setStudents(stuRes.data.sort((a,b) => Number(needsDecision(b)) - Number(needsDecision(a))));
        setBatches(batRes.data);
        setDuplicates(dupRes.data);
        setCorrections(corrRes.data);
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
        enrolment: Pick<EnrolmentRecord, 'apaar_verification_status'>;
      }>('/enrolments', {
        method: 'POST',
        body: JSON.stringify({
          ...stuForm,
          course_id: Number(stuForm.course_id),
          admission_year: Number(stuForm.admission_date.slice(0,4)),
          academic_year: courses.find(c => c.id === Number(stuForm.course_id))?.academic_year,
        }),
      });
      setShowAddStudent(false);
      setStuForm({ ...stuForm, apaar_id: '', full_name: '', dob: '', institution_student_id: '' });
      setFormatFeedback(null);
      setMessage(
        `Student saved. ${
          res.data.duplicate_flags_created > 0 ? `${res.data.duplicate_flags_created} duplicate flag(s) raised. ` : ''
        }${res.data.intake_warning ? 'Intake excess warning triggered. ' : ''}${res.data.enrolment.apaar_verification_status === 'MISMATCH_FLAGGED' ? 'APAAR details need review.' : ''}`.trim()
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
        body: JSON.stringify({ enrolment_status: editStatus, current_semester: Number(semester), reason: editReason }),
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

  async function changeAdmission(student: EnrolmentRecord, action: 'allow' | 'decline' | 'remove') {
    const record = student.full_name + ' · ' + student.course_name + ' / ' + student.branch + ' · ' + student.academic_year;
    const accepted = await ask({
      title: action === 'allow' ? 'Allow additional enrolment?' : action === 'decline' ? 'Decline additional enrolment?' : 'Remove enrolment?',
      description: record + '. ' + (action === 'allow'
        ? 'This enrolment will be active and AICTE will be notified.'
        : action === 'decline'
          ? 'This admission will be withdrawn. Other enrolments will stay unchanged.'
          : 'This record will be archived and AICTE will be notified.'),
      action: action === 'allow' ? 'Allow enrolment' : action === 'decline' ? 'Decline enrolment' : 'Remove enrolment',
      tone: action === 'allow' ? 'approve' : 'danger',
    });
    if (!accepted) return;
    setError(null);
    try {
      const path = '/enrolments/' + student.id;
      if (action === 'remove') {
        await apiRequest(path, {method: 'PATCH', body: JSON.stringify({ enrolment_status: 'REMOVED', reason: 'Removed by institution' })});
      } else {
        await apiRequest(path + '/decision', {method: 'POST', body: JSON.stringify({allow: action === 'allow'})});
      }
      setMessage(action === 'allow' ? 'Additional enrolment allowed. AICTE notified.' : action === 'remove' ? 'Enrolment removed. AICTE notified.' : 'Additional enrolment declined.');
      setEditingStudent(null);
      await loadAll();
    } catch (err) {setError(err instanceof Error ? err.message : 'Could not update admission.');}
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

  const [reviewCourse, setReviewCourse] = useState<number | null>(null);
  const [referring, setReferring] = useState<number | null>(null);

  async function refer(flag: DuplicateFlag) {
    if (!await ask({
      title: 'Refer to AICTE?',
      description: 'Flag #' + flag.id + ' will be sent to AICTE for review. Both enrolments will stay unchanged.',
      action: 'Send to AICTE',
      tone: 'send',
    })) return;
    setReferring(flag.id);
    setError(null);
    try {
      await apiRequest('/validation/duplicates/' + flag.id + '/refer', {method: 'POST'});
      setMessage('Sent to AICTE for review.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the flag to AICTE.');
    } finally { setReferring(null); }
  }

  const studentActions = (s: EnrolmentRecord) => needsDecision(s) ? <>
    <ActionButton size="xs" variant="success" onClick={()=>changeAdmission(s,'allow')}>Allow</ActionButton>
    <ActionButton size="xs" variant="danger" onClick={()=>changeAdmission(s,'decline')}>Decline</ActionButton>
  </> : s.enrolment_status !== 'REMOVED' && <>
    <ActionButton variant="outline" size="xs" icon={<Pencil size={13}/>} onClick={()=>{
      setActiveNav('students');
      setEditingStudent(s);
      setEditReason('');
      setShowAddStudent(false);
      setSemester(String(s.current_semester));
      setEditStatus(s.enrolment_status);
      window.scrollTo(0,0);
    }}>Edit</ActionButton>
    <ActionButton size="xs" variant="danger" onClick={()=>changeAdmission(s,'remove')}>Remove</ActionButton>
  </>;

  const overLimit = intakeSummary.filter(i => i.potential_excess > 0);
  const excessCourses = overLimit.length;
  const openCorrections = corrections.filter(c => c.status === 'OPEN').length;
  const decisions = students.filter(needsDecision);
  const decisionIds = new Set(decisions.map(s => s.id));
  const byId = new Map(students.map(s => [s.id, s]));
  const flags = duplicates.map(flag => {
    const conflict = byId.get(flag.conflicting_enrolment.enrolment_id);
    const local = conflict ?? byId.get(flag.primary_enrolment.enrolment_id);
    const decided = conflict && ['MULTIPLE_ALLOWED', 'DECLINED'].includes(conflict.validation_status);
    const actionable = flag.investigation_status === 'OPEN' && !flag.referred &&
      (flag.flag_type === 'IDENTITY_CONFLICT' || !decided);
    return {flag, local, actionable};
  }).filter(({flag}) => flag.flag_type === 'IDENTITY_CONFLICT' ||
    !decisionIds.has(flag.conflicting_enrolment.enrolment_id));
  const pendingIssues = excessCourses + openCorrections + decisions.length + flags.filter(f => f.actionable).length;
  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, section: 'Overview' },
    { id: 'students', label: 'Students', icon: <Users className="h-4 w-4" />, section: 'Academic Records' },
    { id: 'uploads', label: 'Bulk upload', icon: <Upload className="h-4 w-4" />, section: 'Academic Records' },
    { id: 'courses', label: 'Courses & intake', icon: <BookOpen className="h-4 w-4" />, section: 'Academic Records' },
    { id: 'warnings', label: 'Pending issues', icon: <ShieldAlert className="h-4 w-4" />, badge: pendingIssues, section: 'Compliance' },
    { id: 'profile', label: 'Institution profile', icon: <Settings2 />, section: 'Compliance' },
    { id: 'reports', label: 'Reports', icon: <FileSpreadsheet className="h-4 w-4" />, section: 'Compliance' },
  ];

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
      onRefresh={loadAll}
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

        {activeNav === 'dashboard' && institution && (
          <Overview courses={intakeSummary} students={students} onHistory={setHistoryStudent}
            onStudents={() => setActiveNav('students')} onCourses={() => setActiveNav('courses')}
            reviews={[
              {title: 'Additional admissions', value: decisions.length, open: () => setActiveNav('warnings')},
              {title: 'Correction requests', value: openCorrections, open: () => setActiveNav('warnings')},
              {title: 'Courses over intake', value: excessCourses, open: () => setActiveNav('warnings')},
            ]}
            actions={<>
              <ActionButton icon={<Plus size={16}/>} onClick={()=>{setActiveNav('students');setShowAddStudent(true);}}>Add student</ActionButton>
              <ActionButton variant="outline" icon={<Upload size={15}/>} onClick={()=>setActiveNav('uploads')}>Bulk upload</ActionButton>
            </>}
          />
        )}
        {activeNav === 'profile' && (
          <div className="space-y-6">
            {institution && (
              <div className="vs-card p-6 flex flex-wrap items-start justify-between gap-5">
                <div className="space-y-2 text-sm text-slate-600">
                  <h2>{institution.name}</h2>
                  <p>{institution.aicte_code} · {institution.institution_type}</p>
                  <p>{institution.address}</p>
                  <p>{institution.contact_email} · {institution.contact_phone}</p>
                </div>
                <ActionButton
                  variant="secondary"
                  size="sm"
                  icon={editingProfile ? <X className="h-3.5 w-3.5" /> : <Settings2 className="h-3.5 w-3.5" />}
                  onClick={() => setEditingProfile(!editingProfile)}
                >
                  {editingProfile ? 'Cancel' : 'Edit contact details'}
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
                <InputField
                  label="Official Contact Email"
                  type="email"
                  required
                  value={profileForm.contact_email}
                  onChange={(v) => setProfileForm({ ...profileForm, contact_email: v })}
                />
                <InputField
                  label="Official Phone"
                  required
                  value={profileForm.contact_phone}
                  onChange={(v) => setProfileForm({ ...profileForm, contact_phone: v })}
                />
                <InputField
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

            <div>
              <div className="vs-card p-6 flex flex-col sm:flex-row gap-4 items-center justify-between text-center sm:text-left">
                <div>
                  <h2 className="text-sm font-bold text-[#172f29]">Data quality</h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">Based on completeness and consistency checks.</p>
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
                  <h3 className="text-sm font-bold text-[#172f29]">Data Quality Parameter Breakdown</h3>
                  <span className="text-[11px] text-slate-500">{qualityScore.disclaimer}</span>
                </div>
                <div className="grid sm:grid-cols-5 gap-3">
                  {qualityScore.parameters.map((p) => {
                    const pct = Math.min(100, Math.round((p.score / Math.max(1, p.weight)) * 100));
                    return (
                      <div key={p.name} className="rounded-xl bg-[#f5f8f5] border border-[#dee6e0] p-3 space-y-2">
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

          </div>
        )}

        {activeNav === 'students' && (
          <div className="space-y-4">
            {students.some(s => needsDecision(s)) && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">A student already has an active enrolment. Allow or decline the additional course below. Allowing it notifies AICTE.</p>}
            <StudentDirectory students={students} history={setHistoryStudent}
              toolbar={<ActionButton icon={showAddStudent ? <X size={16}/> : <Plus size={16}/>}
                onClick={()=>{setShowAddStudent(!showAddStudent);setEditingStudent(null);}}>
                {showAddStudent ? 'Close form' : 'Add student'}
              </ActionButton>}
              actions={studentActions}>
            {showAddStudent && (
              <form
                onSubmit={handleAddStudent}
                className="vs-card p-5 grid sm:grid-cols-2 lg:grid-cols-3 gap-4"
              >
                <div>
                  <label htmlFor="apaar" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    12-Digit APAAR ID *
                  </label>
                  <input
                    required
                    id="apaar" inputMode="numeric"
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
                <InputField label="Full Name *" value={stuForm.full_name} onChange={(v) => setStuForm({ ...stuForm, full_name: v })} required />
                <InputField label="Date of Birth *" type="date" value={stuForm.dob} onChange={(v) => setStuForm({ ...stuForm, dob: v })} required />
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Course *</label>
                  <select
                    required
                    aria-label="Course"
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
                <InputField label="Institution Student ID *" value={stuForm.institution_student_id} onChange={(v) => setStuForm({ ...stuForm, institution_student_id: v })} required />
                <InputField label="Admission Date *" type="date" value={stuForm.admission_date} onChange={(v) => setStuForm({ ...stuForm, admission_date: v })} required />
                <InputField label="Admission Category" value={stuForm.admission_category} onChange={(v) => setStuForm({ ...stuForm, admission_category: v })} />
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Seat Category</label>
                  <select
                    aria-label="Seat category"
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
                    Save student
                  </ActionButton>
                </div>
              </form>
            )}

            {editingStudent && (
              <form
                onSubmit={handleUpdateStudentStatus}
                className="bg-blue-50/80 border border-blue-200 rounded-2xl p-4 flex flex-wrap items-end gap-3"
              >
                <div className="text-xs font-bold text-[#172f29]">
                  Update enrolment · {editingStudent.full_name} ({editingStudent.masked_apaar})
                </div>
                <label className="text-xs">Semester <input type="number" required min={1} max={12} value={semester}
                  onChange={event => setSemester(event.target.value)} className="rounded-lg border bg-white p-2 w-16" /></label>
                <select
                  aria-label="Enrolment status"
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
                  placeholder="Reason for change"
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


            </StudentDirectory>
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
                  <h2 className="text-sm font-bold text-[#172f29]">Upload student records</h2>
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
                      : 'border-blue-200 bg-[#f5f8f5] hover:bg-blue-50/75'
                  }`}
                >
                  <div className="h-16 w-16 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center mb-3 shadow-xs">
                    <CloudUpload className="h-8 w-8" />
                  </div>
                  <p className="text-sm font-bold text-slate-900">
                    {selectedFile ? selectedFile.name : 'Drag & drop your file here'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">or</p>
                  <span className="mt-2 rounded-xl bg-blue-700 text-white text-xs font-semibold px-4 py-2 shadow-xs">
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

              {/* Right Upload summary Card */}
              <div className="lg:col-span-5 vs-card p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-4">
                  <h2 className="text-sm font-bold text-[#172f29]">Upload summary</h2>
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
                    <SummaryRow label="Warnings" value={uploadResult?.summary.intake_warnings ?? 0} tone="amber" />
                  </div>
                </div>

                {uploadResult && (
                  <div className="mt-4 space-y-3">
                    {uploadResult.reconciliation && (
                      <div className="rounded-xl border border-[#dee6e0] bg-[#f5f8f5] p-3 text-[11px] space-y-1">
                        <div className="font-bold text-[#172f29]">Automated Reconciliation Summary</div>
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
                <h3 className="text-sm font-bold text-[#172f29]">Recent uploads</h3>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f8f5] text-slate-600 uppercase text-[10px] border-b border-[#dee6e0]">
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
                      <td data-label="Batch" className="px-4 py-2.5 font-mono">#{b.id}</td>
                      <td data-label="Filename" className="px-4 py-2.5 font-semibold text-slate-900">{b.filename}</td>
                      <td data-label="Total" className="px-4 py-2.5 text-right font-mono">{b.total_rows}</td>
                      <td data-label="Processed" className="px-4 py-2.5 text-right font-mono text-teal-700">{b.processed_count}</td>
                      <td data-label="Invalid" className="px-4 py-2.5 text-right font-mono text-rose-600">{b.invalid_count}</td>
                      <td data-label="Duplicates" className="px-4 py-2.5 text-right font-mono text-amber-700">{b.duplicate_count}</td>
                      <td data-label="Error CSV" className="px-4 py-2.5 text-right">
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
              <InputField label="Course *" value={courseForm.course_name} onChange={(v) => setCourseForm({ ...courseForm, course_name: v })} required />
              <InputField label="Branch *" value={courseForm.branch} onChange={(v) => setCourseForm({ ...courseForm, branch: v })} required />
              <InputField label="Academic Year *" value={courseForm.academic_year} onChange={(v) => setCourseForm({ ...courseForm, academic_year: v })} required />
              <InputField label="Approved Intake *" type="number" value={courseForm.approved_intake} onChange={(v) => setCourseForm({ ...courseForm, approved_intake: v })} required />
              <InputField label="Supernumerary" type="number" value={courseForm.permitted_supernumerary} onChange={(v) => setCourseForm({ ...courseForm, permitted_supernumerary: v })} />
              <ActionButton type="submit" variant="primary" size="md" icon={<Plus className="h-3.5 w-3.5" />}>
                Add course
              </ActionButton>
            </form>

            <div className="vs-card overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f8f5] text-slate-600 uppercase text-[10px] border-b border-[#dee6e0]">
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
                      <td data-label="Course" className="px-4 py-3 font-semibold text-slate-900">{c.course_name}</td>
                      <td data-label="Branch" className="px-4 py-3">{c.branch}</td>
                      <td data-label="Year" className="px-4 py-3 font-mono">{c.academic_year}</td>
                      <td data-label="Approved Intake" className="px-4 py-3 text-right">
                        {editIntake === c.course_id ? <form className="flex items-center gap-2" onSubmit={async event => {
                          event.preventDefault();
                          const data = new FormData(event.currentTarget);
                          try {
                            await apiRequest('/institutions/' + institutionId + '/courses/' + c.course_id, {
                              method: 'PUT', body: JSON.stringify({approved_intake: Number(data.get('seats')), permitted_supernumerary: Number(data.get('extra'))}),
                            });
                            setEditIntake(null);
                            setMessage('Intake updated.');
                            await loadAll();
                          } catch (err) {setError(err instanceof Error ? err.message : 'Cannot update intake.');}
                        }}>
                          <label>Regular <input className="w-16 border p-1" name="seats" type="number" min={1} max={5000} required defaultValue={c.approved_intake} /></label>
                          <label>Extra <input className="w-16 border p-1" name="extra" type="number" min={0} max={1000} required defaultValue={c.permitted_additional_seats} /></label>
                          <ActionButton size="xs" type="submit">Save</ActionButton>
                          <button type="button" onClick={() => setEditIntake(null)}>Cancel</button>
                        </form> : <>{c.approved_intake} <button className="text-blue-700 ml-2 cursor-pointer" onClick={() => setEditIntake(c.course_id)}>Edit intake</button></>}
                      </td>
                      <td data-label="Permitted Supernumerary" className="px-4 py-3 text-right font-mono">{c.permitted_additional_seats}</td>
                      <td data-label="Seat Utilization" className="px-4 py-3 min-w-[150px]">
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
                      <td data-label="Compliance" className="px-4 py-3"><StatusBadge status={c.compliance_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeNav === 'warnings' && (
          <div className="space-y-5">
            <h2 className="text-base font-extrabold text-[#172f29]">
              Records to review
            </h2>
            {pendingIssues === 0 ? (
              <div className="vs-card p-8 text-center text-xs text-slate-500">
                No pending actions.
              </div>
            ) : (
              <div className="space-y-3">
                {corrections.filter(cr => cr.status === 'OPEN').map((cr) => (
                  <div key={`correction-${cr.id}`} className="vs-card border-blue-200 p-4 text-xs space-y-2.5">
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
                  </div>
                ))}
                {decisions.map(s => (
                  <div key={'decision-' + s.id} className="vs-card p-5 space-y-3">
                    <h3 className="font-semibold">Additional admission · {s.full_name}</h3>
                    <p>{s.course_name} · {s.branch} · {s.academic_year} · {s.masked_apaar}</p>
                    <p className="text-sm text-slate-600">Another enrolment exists. Allowing this course notifies AICTE. Declining withdraws this admission.</p>
                    <div className="flex flex-wrap gap-2">
                      {studentActions(s)}
                      <ActionButton variant="outline" size="xs" onClick={() => setHistoryStudent(s)}>View history</ActionButton>
                    </div>
                  </div>
                ))}
                {overLimit.map(i => (
                  <div key={'course-' + i.course_id} className="vs-card p-5 space-y-3">
                    <div className="flex flex-wrap justify-between gap-2">
                      <h3 className="font-semibold">{i.course_name} · {i.branch} · {i.academic_year}</h3>
                      <StatusBadge status="EXCESS_WARNING" />
                    </div>
                    <p className="text-sm text-slate-600">
                      {i.actual_enrolment} active / {i.total_permitted_seats} permitted · {i.regular_enrolment} regular / {i.approved_intake} approved · <strong>{i.potential_excess} over limit</strong>
                    </p>
                    <ActionButton size="sm" onClick={() => setReviewCourse(reviewCourse === i.course_id ? null : i.course_id)}>
                      {reviewCourse === i.course_id ? 'Close roster' : 'Review enrolments'}
                    </ActionButton>
                    {reviewCourse === i.course_id && <>
                      <p className="text-sm text-slate-600">Check active records before making changes. This warning clears when enrolment is within the approved limits.</p>
                      <StudentDirectory activeOnly students={students.filter(s => s.course_id === i.course_id && s.enrolment_status === 'ACTIVE')}
                        history={setHistoryStudent} actions={studentActions} />
                    </>}
                  </div>
                ))}
                {flags.filter(f => f.actionable).map(({flag, local}) => (
                  <div key={'flag-' + flag.id} className="vs-card p-5 space-y-3">
                    <div className="flex flex-wrap justify-between gap-2">
                      <h3 className="font-semibold">{local?.full_name} · {flag.masked_apaar}</h3>
                      <StatusBadge status={flag.flag_type} />
                    </div>
                    <p className="text-sm text-slate-600">{flag.reason}</p>
                    <div className="flex flex-wrap gap-2">
                      <ActionButton size="sm" disabled={referring !== null} onClick={() => refer(flag)}>Refer to AICTE</ActionButton>
                      {local && <ActionButton variant="outline" size="sm" onClick={() => setHistoryStudent(local)}>View history</ActionButton>}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {(corrections.length > openCorrections || flags.some(f => !f.actionable)) && (
              <details className="vs-card p-5 text-sm">
                <summary className="font-semibold cursor-pointer">Review history</summary>
                {corrections.filter(cr => cr.status !== 'OPEN').map(cr => (
                  <div key={cr.id} className="mt-3 border-t border-slate-200 pt-3 space-y-2">
                    <StatusBadge status={cr.status} /> {cr.student_name} · {cr.masked_apaar} · {cr.requested_field} → {cr.requested_value}
                    <p>{cr.notes}</p><p>{cr.reviewer_notes}</p>
                  </div>
                ))}
                {flags.filter(f => !f.actionable).map(({flag, local}) => (
                  <div key={flag.id} className="mt-3 border-t border-slate-200 pt-3 space-y-2">
                    <StatusBadge status={flag.investigation_status === 'OPEN' ? 'Awaiting AICTE' : flag.investigation_status} />
                    {' '}{local?.full_name} · {flag.masked_apaar} · {flag.referred ? 'Referred to AICTE' : flag.flag_type.replaceAll('_', ' ')}
                    <p>{flag.reason}</p>
                  </div>
                ))}
              </details>
            )}
          </div>
        )}

        {activeNav === 'reports' && (
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="vs-card vs-card-hover p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#172f29]">Institution Enrolment Report</h3>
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
              <h3 className="text-sm font-bold text-[#172f29]">Intake Compliance Report</h3>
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
      {historyStudent && <StudentHistoryPanel student={historyStudent} onClose={()=>setHistoryStudent(null)}/>}
      {confirmation}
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

function needsDecision(s: EnrolmentRecord) {
  return s.enrolment_status === 'PENDING_REVIEW' || (s.enrolment_status === 'ACTIVE' && s.validation_status === 'REVIEW_REQUIRED');
}
