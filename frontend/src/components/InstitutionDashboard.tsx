import {Dropdown} from './Dropdown';
import { useToastBridge } from './toastStore';
import { FormModal, FormSection } from './FormModal';
import { useLocalState, usePersistedDraft, useSessionState } from './usePersistedDraft';
import { ReportLibrary } from './ReportLibrary';
import {Performance} from './Performance';
import {SemesterResults} from './SemesterResults';
import {CreditTargets} from './Credits';
import {UploadPreview,type Preview} from './UploadPreview';
import { Progression } from './Workflows';
import { InputField } from './InputField';
import { StudentDirectory } from './StudentDirectory';
import { Overview } from './Overview';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {

  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  CloudUpload,
  Download,
  Pencil,
  Plus,
  Settings2,
  Upload,
  UserPlus,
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
type InstModal = 'add-student' | 'edit-student' | 'add-course' | 'edit-intake' | 'edit-profile' | null;

type EditStudentDraft = {
  enrolment_id: number;
  masked_apaar: string;
  academic_year: string;
  full_name: string;
  dob: string;
  email: string;
  can_edit_email: boolean;
  institution_student_id: string;
  gender: string;
  course_id: string;
  current_semester: string;
  enrolment_status: EnrolmentRecord['enrolment_status'];
  admission_category: string;
  seat_category: string;
  reason: string;
};

type EditIntakeDraft = {
  course_id: number;
  course_label: string;
  academic_year: string;
  actual_enrolment: number;
  approved_intake: string;
  permitted_supernumerary: string;
};

const EMPTY_EDIT_STUDENT: EditStudentDraft = {
  enrolment_id: 0,
  masked_apaar: '',
  academic_year: '',
  full_name: '',
  dob: '',
  email: '',
  can_edit_email: false,
  institution_student_id: '',
  gender: '',
  course_id: '',
  current_semester: '1',
  enrolment_status: 'ACTIVE',
  admission_category: 'GENERAL',
  seat_category: 'REGULAR',
  reason: '',
};

const EMPTY_EDIT_INTAKE: EditIntakeDraft = {
  course_id: 0,
  course_label: '',
  academic_year: '',
  actual_enrolment: 0,
  approved_intake: '60',
  permitted_supernumerary: '6',
};

export function InstitutionDashboard({
  user,
  onLogout,
}: {
  user: UserProfile;
  onLogout: () => void;
}) {
  const institutionId = user.institution_id!;
  const storageScope = `vs:inst:${user.id}:${institutionId}`;
  const { ask, confirmation } = useConfirmation();
  const [activeNav, setActiveNav] = useSessionState<InstNav>(`${storageScope}:nav`, 'dashboard');
  const [activeModal, setActiveModal] = useSessionState<InstModal>(`${storageScope}:modal`, null);
  const [submittingModal, setSubmittingModal] = useState(false);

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
  useToastBridge(error, setError, 'error');
  useToastBridge(message, setMessage, 'success');

  const [formatFeedback, setFormatFeedback] = useState<string | null>(null);
  const [todayIso] = useState(() => new Date().toLocaleDateString('en-CA'));
  const defaultCourseId = courses[0] ? String(courses[0].id) : '';
  const stuDefaults = useMemo(() => ({
    apaar_id: '',
    email: '',
    full_name: '',
    dob: '',
    gender: null as string | null,
    course_id: defaultCourseId,
    institution_student_id: '',
    admission_date: todayIso,
    admission_category: 'GENERAL',
    seat_category: 'REGULAR',
    is_supernumerary: false,
    is_nri: false,
    is_oci: false,
    is_foreign_national: false,
  }), [defaultCourseId, todayIso]);

  const {
    value: stuForm,
    setValue: setStuForm,
    isDirty: stuDirty,
    clearDraft: clearStuDraft,
  } = usePersistedDraft(`${storageScope}:draft:add-student`, stuDefaults, {
    ignoreDirtyKeys: ['course_id', 'admission_date'],
  });

  const [editBaseline, setEditBaseline] = useLocalState<EditStudentDraft>(
    `${storageScope}:base:edit-student`,
    EMPTY_EDIT_STUDENT
  );
  const {
    value: editDraft,
    setValue: setEditDraft,
    isDirty: editStudentDirty,
    clearDraft: clearEditStudentDraft,
  } = usePersistedDraft(`${storageScope}:draft:edit-student`, editBaseline, {
    ignoreDirtyKeys: ['enrolment_id', 'masked_apaar', 'academic_year'],
  });

  const [intakeBaseline, setIntakeBaseline] = useLocalState<EditIntakeDraft>(
    `${storageScope}:base:edit-intake`,
    EMPTY_EDIT_INTAKE
  );
  const {
    value: intakeDraft,
    setValue: setIntakeDraft,
    isDirty: intakeDirty,
    clearDraft: clearIntakeDraft,
  } = usePersistedDraft(`${storageScope}:draft:edit-intake`, intakeBaseline, {
    ignoreDirtyKeys: ['course_id', 'course_label', 'academic_year', 'actual_enrolment'],
  });

  const [preview,setPreview]=useState<Preview|null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [resultsMode, setResultsMode] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<BulkUploadResult | null>(null);

  const [defaultAcademicYear] = useState(
    () => String(new Date().getFullYear()) + '-' + String(new Date().getFullYear() + 1).slice(-2)
  );
  const courseDefaults = useMemo(() => ({
    course_name: 'B.Tech',
    branch: '',
    degree_level: 'UG',
    academic_year: defaultAcademicYear,
    approved_intake: '60',
    permitted_supernumerary: '6',
    approval_conditions: '',
  }), [defaultAcademicYear]);
  const {
    value: courseForm,
    setValue: setCourseForm,
    isDirty: courseDirty,
    clearDraft: clearCourseDraft,
  } = usePersistedDraft(`${storageScope}:draft:add-course`, courseDefaults);

  const profileDefaults = useMemo(() => ({
    contact_email: institution?.contact_email ?? '',
    contact_phone: institution?.contact_phone ?? '',
    address: institution?.address ?? '',
  }), [institution]);
  const {
    value: profileForm,
    setValue: setProfileForm,
    isDirty: profileDirty,
    hasStoredDraft: hasProfileDraft,
    clearDraft: clearProfileDraft,
  } = usePersistedDraft(`${storageScope}:draft:edit-profile`, profileDefaults);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [instRes, crsRes, intRes, qualRes, stuRes, batRes, dupRes, corrRes] = await Promise.all([
        apiRequest<Institution>(`/institutions/${institutionId}`),
        apiRequest<Course[]>(`/institutions/${institutionId}/courses`),
        apiRequest<IntakeSummary[]>(`/institutions/${institutionId}/intake-summary`),
        apiRequest<QualityScoreData>(`/institutions/${institutionId}/quality-score`),
        apiRequest<EnrolmentRecord[]>('/enrolments?dashboard=true'),
        apiRequest<BulkBatchItem[]>('/enrolments/batches'),
        apiRequest<DuplicateFlag[]>('/validation/duplicates'),
        apiRequest<CorrectionItem[]>('/enrolments/corrections'),
      ]);
      setInstitution(instRes.data);
      if (!hasProfileDraft && activeModal !== 'edit-profile') {
        setProfileForm({
          contact_email: instRes.data.contact_email,
          contact_phone: instRes.data.contact_phone,
          address: instRes.data.address,
        });
      }
      setCourses(crsRes.data);
      setIntakeSummary(intRes.data);
      setQualityScore(qualRes.data);
      setStudents(stuRes.data.sort((a,b) => Number(needsDecision(b)) - Number(needsDecision(a))));
      setBatches(batRes.data);
      setDuplicates(dupRes.data);
      setCorrections(corrRes.data);
      if (crsRes.data.length > 0) {
        setStuForm((prev) =>
          prev.course_id && crsRes.data.some((c) => String(c.id) === prev.course_id)
            ? prev
            : { ...prev, course_id: String(crsRes.data[0].id) }
        );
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
      apiRequest<EnrolmentRecord[]>('/enrolments?dashboard=true'),
      apiRequest<BulkBatchItem[]>('/enrolments/batches'),
      apiRequest<DuplicateFlag[]>('/validation/duplicates'),
      apiRequest<CorrectionItem[]>('/enrolments/corrections'),
    ])
      .then(([instRes, crsRes, intRes, qualRes, stuRes, batRes, dupRes, corrRes]) => {
        if (cancelled) return;
        setInstitution(instRes.data);
        if (!hasProfileDraft) {
          setProfileForm({
            contact_email: instRes.data.contact_email,
            contact_phone: instRes.data.contact_phone,
            address: instRes.data.address,
          });
        }
        setCourses(crsRes.data);
        setIntakeSummary(intRes.data);
        setQualityScore(qualRes.data);
        setStudents(stuRes.data.sort((a,b) => Number(needsDecision(b)) - Number(needsDecision(a))));
        setBatches(batRes.data);
        setDuplicates(dupRes.data);
        setCorrections(corrRes.data);
        if (crsRes.data.length > 0) {
          setStuForm((prev) =>
            prev.course_id && crsRes.data.some((c) => String(c.id) === prev.course_id)
              ? prev
              : { ...prev, course_id: String(crsRes.data[0].id) }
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [institutionId]);

  useEffect(() => {
    if (activeModal === 'add-student' && stuForm.apaar_id && !formatFeedback) {
      void checkApaarFormat(stuForm.apaar_id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModal]);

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
    setSubmittingModal(true);
    try {
      const res = await apiRequest<{
        activation_email: 'queued' | 'awaiting_setup' | 'existing' | 'manual';
        duplicate_flags_created: number;
        intake_warning: boolean;
      }>('/enrolments', {
        method: 'POST',
        body: JSON.stringify({
          ...stuForm,
          course_id: Number(stuForm.course_id),
          admission_year: Number(stuForm.admission_date.slice(0,4)),
          academic_year: courses.find(c => c.id === Number(stuForm.course_id))?.academic_year,
        }),
      });
      const selectedCourse = stuForm.course_id || defaultCourseId;
      clearStuDraft({ ...stuDefaults, course_id: selectedCourse });
      setFormatFeedback(null);
      setActiveModal(null);
      setMessage(
        `Student saved. ${{
          queued: 'Activation email queued for delivery.',
          awaiting_setup: 'Activation email is waiting for the administrator to configure outgoing mail.',
          existing: 'The existing student account is unchanged.',
          manual: 'No activation email was queued.',
        }[res.data.activation_email]} ${
          res.data.duplicate_flags_created > 0 ? `${res.data.duplicate_flags_created} duplicate flag(s) raised. ` : ''
        }${res.data.intake_warning ? 'Intake excess warning triggered. ' : ''}`.trim()
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add student.');
    } finally {
      setSubmittingModal(false);
    }
  }

  function openEditStudentModal(s: EnrolmentRecord) {
    const base: EditStudentDraft = {
      enrolment_id: s.id,
      masked_apaar: s.masked_apaar,
      academic_year: s.academic_year,
      full_name: s.full_name,
      dob: s.dob,
      email: '',
      can_edit_email: false,
      institution_student_id: s.institution_student_id,
      gender: s.gender ?? '',
      course_id: String(s.course_id),
      current_semester: String(s.current_semester),
      enrolment_status: s.enrolment_status,
      admission_category: s.admission_category,
      seat_category: s.seat_category,
      reason: '',
    };
    setEditBaseline(base);
    if (editDraft.enrolment_id !== s.id) {
      clearEditStudentDraft(base);
    }
    setActiveModal('edit-student');
    if (s.enrolment_status === 'ACTIVE' || s.enrolment_status === 'COMPLETED') {
      void apiRequest<{ email: string; status: string; eligible: boolean }>(`/accounts/invitations/${s.id}`)
        .then((res) => {
          const editable = res.data.eligible && res.data.status !== 'Activated';
          const withEmail = { ...base, email: res.data.email, can_edit_email: editable };
          setEditBaseline(withEmail);
          setEditDraft((prev) =>
            prev.enrolment_id === s.id
              ? { ...prev, email: prev.email || res.data.email, can_edit_email: editable }
              : prev
          );
        })
        .catch(() => {});
    }
  }

  async function handleUpdateStudentStatus(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editDraft.enrolment_id) return;
    setError(null);
    setSubmittingModal(true);
    try {
      const nextEmail = editDraft.email.trim();
      if (editDraft.can_edit_email && nextEmail && nextEmail !== editBaseline.email) {
        await apiRequest(`/accounts/invitations/${editDraft.enrolment_id}`, {
          method: 'PATCH',
          body: JSON.stringify({ email: nextEmail }),
        });
      }
      await apiRequest(`/enrolments/${editDraft.enrolment_id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: editDraft.full_name,
          dob: editDraft.dob,
          institution_student_id: editDraft.institution_student_id,
          admission_category: editDraft.admission_category,
          seat_category: editDraft.seat_category,
          course_id: Number(editDraft.course_id),
          gender: editDraft.gender,
          enrolment_status: editDraft.enrolment_status,
          current_semester: Number(editDraft.current_semester),
          reason: editDraft.reason,
        }),
      });
      clearEditStudentDraft(EMPTY_EDIT_STUDENT);
      setEditBaseline(EMPTY_EDIT_STUDENT);
      setActiveModal(null);
      setMessage('Student status updated and recorded in audit trail.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setSubmittingModal(false);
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
      formData.append('mode','preview');
      const res = await apiRequest<Preview>('/enrolments/bulk-upload', {
        method: 'POST',
        body: formData,
      });
      setPreview(res.data);
      setUploadResult(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleAddCourse(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmittingModal(true);
    try {
      await apiRequest(`/institutions/${institutionId}/courses`, {
        method: 'POST',
        body: JSON.stringify({
          ...courseForm,
          approved_intake: Number(courseForm.approved_intake),
          permitted_supernumerary: Number(courseForm.permitted_supernumerary),
        }),
      });
      clearCourseDraft(courseDefaults);
      setActiveModal(null);
      setMessage('Course and approved intake configured.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to configure course.');
    } finally {
      setSubmittingModal(false);
    }
  }

  function openEditIntakeModal(c: IntakeSummary) {
    const base: EditIntakeDraft = {
      course_id: c.course_id,
      course_label: `${c.course_name} · ${c.branch}`,
      academic_year: c.academic_year,
      actual_enrolment: c.actual_enrolment,
      approved_intake: String(c.approved_intake),
      permitted_supernumerary: String(c.permitted_additional_seats),
    };
    setIntakeBaseline(base);
    if (intakeDraft.course_id !== c.course_id) {
      clearIntakeDraft(base);
    }
    setActiveModal('edit-intake');
  }

  async function handleUpdateIntake(e: FormEvent) {
    e.preventDefault();
    if (!intakeDraft.course_id) return;
    setError(null);
    setSubmittingModal(true);
    try {
      await apiRequest(`/institutions/${institutionId}/courses/${intakeDraft.course_id}`, {
        method: 'PUT',
        body: JSON.stringify({
          approved_intake: Number(intakeDraft.approved_intake),
          permitted_supernumerary: Number(intakeDraft.permitted_supernumerary),
        }),
      });
      clearIntakeDraft(EMPTY_EDIT_INTAKE);
      setIntakeBaseline(EMPTY_EDIT_INTAKE);
      setActiveModal(null);
      setMessage('Intake updated.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot update intake.');
    } finally {
      setSubmittingModal(false);
    }
  }

  async function handleUpdateProfile(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmittingModal(true);
    try {
      await apiRequest(`/institutions/${institutionId}`, {
        method: 'PUT',
        body: JSON.stringify(profileForm),
      });
      clearProfileDraft(profileForm);
      setActiveModal(null);
      setMessage('Institution contact profile updated.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profile update failed.');
    } finally {
      setSubmittingModal(false);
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
      if (editDraft.enrolment_id === student.id && activeModal === 'edit-student') {
        setActiveModal(null);
      }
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
  </> : !['REMOVED','TRANSFERRED'].includes(s.enrolment_status) && <>
    <ActionButton variant="outline" size="xs" icon={<Pencil size={13}/>} onClick={() => openEditStudentModal(s)}>Edit</ActionButton>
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
    { id: 'dashboard', label: 'Dashboard', section: 'Overview' },
    { id: 'students', label: 'Students', section: 'Academic Records' },
    { id: 'uploads', label: 'Bulk upload', section: 'Academic Records' },
    { id: 'courses', label: 'Courses & intake', section: 'Academic Records' },
    { id: 'warnings', label: 'Pending issues', badge: pendingIssues, section: 'Compliance' },
    { id: 'profile', label: 'Institution profile', section: 'Compliance' },
    { id: 'reports', label: 'Reports', section: 'Compliance' },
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
      onSelectNav={(id,target) => {
        setActiveNav(id as InstNav);
        if(target){
          const [kind,key]=target.split(':');
          if(kind==='course')setReviewCourse(Number(key));
          requestAnimationFrame(()=>{
            const node=document.getElementById(target);
            if(node)node.scrollIntoView({block:'center'});
            else if(kind==='correction'||kind==='flag'){
              const history=document.querySelector<HTMLDetailsElement>('#past-reviews');
              if(history){history.open=true;history.scrollIntoView({block:'center'});}
            }
          });
        }
      }}
      onLogout={onLogout}
      onRefresh={loadAll}
    >
      <div className="space-y-6">

        {loading && !institution ? (
          <div className="vs-card p-10 text-center text-sm text-slate-500">
            Loading institution workspace...
          </div>
        ) : null}

        {activeNav === 'dashboard' && institution && (
          <Overview courses={intakeSummary} students={students} onHistory={setHistoryStudent}
            hero={{
              eyebrow: `${institution.aicte_code} · ${institution.district}, ${institution.state}`,
              name: user.full_name,
            }}
            onStudents={() => setActiveNav('students')} onCourses={() => setActiveNav('courses')}
            reviews={[
              {title: 'Additional admissions', value: decisions.length, open: () => setActiveNav('warnings')},
              {title: 'Enrolment flags', value: flags.filter(f=>f.actionable).length, open: () => setActiveNav('warnings')},
              {title: 'Correction requests', value: openCorrections, open: () => setActiveNav('warnings')},
              {title: 'Courses over intake', value: excessCourses, open: () => setActiveNav('warnings')},
            ]}
            actions={<>
              <ActionButton icon={<Plus size={16}/>} onClick={() => setActiveModal('add-student')}>Add student</ActionButton>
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
                  icon={<Settings2 className="h-3.5 w-3.5" />}
                  onClick={() => {
                    if (!hasProfileDraft && institution) {
                      setProfileForm({
                        contact_email: institution.contact_email,
                        contact_phone: institution.contact_phone,
                        address: institution.address,
                      });
                    }
                    setActiveModal('edit-profile');
                  }}
                >
                  Edit contact details
                </ActionButton>
              </div>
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
                  <h3 className="text-sm font-bold text-[#172f29]">Quality indicators</h3>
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
            <StudentDirectory
              revision={students}
              history={setHistoryStudent}
              toolbar={
                <ActionButton icon={<Plus size={16} />} onClick={() => setActiveModal('add-student')}>
                  Add student
                </ActionButton>
              }
              actions={studentActions}
            />
          </div>
        )}

        {activeNav === 'uploads' && (
          <div className="space-y-6">
            <div className="flex gap-2 flex-wrap" role="group" aria-label="Upload type">
              <ActionButton aria-pressed={!resultsMode} variant={resultsMode?'outline':'primary'} onClick={()=>setResultsMode(false)}>Student records</ActionButton>
              <ActionButton aria-pressed={resultsMode} variant={resultsMode?'primary':'outline'} onClick={()=>setResultsMode(true)}>Semester results</ActionButton>
            </div>
            {resultsMode ? <SemesterResults courses={intakeSummary}/> : <>
            {preview && selectedFile && <UploadPreview file={selectedFile} initial={preview}
              close={()=>setPreview(null)} done={result=>{
                setPreview(null); setSelectedFile(null); setUploadResult(result); setMessage('Import confirmed.'); void loadAll();
              }}/> }
            <div hidden={!!preview} className={preview?'hidden':'grid lg:grid-cols-12 gap-6'}>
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
                  if (dropped && !uploading) setSelectedFile(dropped);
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
                    CSV template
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
                    {selectedFile ? selectedFile.name : 'Drop a spreadsheet here'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">or</p>
                  <span className="mt-2 rounded-xl bg-blue-700 text-white text-xs font-semibold px-4 py-2 shadow-xs">
                    Choose file
                  </span>
                  <p className="text-[11px] text-slate-400 mt-3">Supports CSV, XLSX (Max 5MB)</p>
                  <input
                    type="file"
                    disabled={uploading} accept=".csv,.xlsx"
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
                    {uploading ? 'Checking rows...' : 'Preview upload'}
                  </ActionButton>
                </div>
              </form>

              {/* Right Upload summary Card */}
              <div className="lg:col-span-5 vs-card p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-4">
                  {!uploadResult ? <div className="upload-guide">
                    <h2>Before you upload</h2>
                    <ol>
                      <li><strong>Start with the template</strong>Keep the column headings and use one row per admission.</li>
                      <li><strong>Include student emails</strong>Use the email column for activation codes. Blank addresses require manual activation.</li>
                      <li><strong>Check the course and year</strong>Use a course already listed under Courses &amp; intake.</li>
                      <li><strong>Preserve all 12 digits</strong>Format APAAR IDs as text to keep leading zeros.</li>
                    </ol>
                  </div> : <><h2>Upload summary</h2>
                  {uploadResult.summary.activation_emails && (
                    <div className="my-3 space-y-1 text-sm" role="status">
                      <p>Activation emails queued: {uploadResult.summary.activation_emails.queued}</p>
                      {uploadResult.summary.activation_emails.awaiting_setup > 0 &&
                        <p className="text-amber-800">{uploadResult.summary.activation_emails.awaiting_setup} waiting for outgoing mail configuration.</p>}
                      {uploadResult.summary.activation_emails.manual > 0 &&
                        <p>Without an invitation: {uploadResult.summary.activation_emails.manual}. Use Student history for manual activation.</p>}
                    </div>
                  )}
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
                    <SummaryRow label="Warnings" value={uploadResult.summary.intake_warnings} tone="amber" />
                  </div></>}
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
                      <span>Import confirmed.</span>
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
                  {!batches.length && <tr><td colSpan={7} className="empty-uploads">Your upload history will appear here after the first batch.</td></tr>}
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
            </>}
          </div>
        )}

        {activeNav === 'courses' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#172f29]">Approved programmes &amp; seat capacity</h2>
                <p className="text-xs text-slate-500">Manage AICTE-sanctioned intake and supernumerary limits by academic year.</p>
              </div>
              <ActionButton
                variant="primary"
                size="md"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => setActiveModal('add-course')}
              >
                Add course
              </ActionButton>
            </div>

            <Progression courses={intakeSummary}/>
            <CreditTargets courses={intakeSummary}/>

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
                        <span className="font-mono">{c.approved_intake}</span>
                        <button
                          type="button"
                          className="text-blue-700 hover:underline font-semibold ml-2.5 cursor-pointer"
                          onClick={() => openEditIntakeModal(c)}
                        >
                          Edit intake
                        </button>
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
                  <div id={'correction:'+cr.id} key={`correction-${cr.id}`} className="vs-card border-blue-200 p-4 text-xs space-y-2.5">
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
                  <div id={'admission:'+s.id} key={'decision-' + s.id} className="vs-card p-5 space-y-3">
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
                  <div id={'course:'+i.course_id} key={'course-' + i.course_id} className="vs-card p-5 space-y-3">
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
                      <StudentDirectory activeOnly revision={students} courseId={i.course_id}
                        history={setHistoryStudent} actions={studentActions} />
                    </>}
                  </div>
                ))}
                {flags.filter(f => f.actionable).map(({flag, local}) => (
                  <div id={'flag:'+flag.id} key={'flag-' + flag.id} className="vs-card p-5 space-y-3">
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
              <details id="past-reviews" className="vs-card p-5 text-sm">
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

        {activeNav === 'reports' && <div className="space-y-6"><Performance courses={intakeSummary}/><ReportLibrary/></div>}
      </div>

      {/* Add Student Modal */}
      <FormModal
        scene="enrol"
        open={activeModal === 'add-student'}
        onClose={() => {
          clearStuDraft({ ...stuDefaults, course_id: stuForm.course_id || defaultCourseId });
          setFormatFeedback(null);
          setActiveModal(null);
        }}
        onSubmit={handleAddStudent}
        eyebrow="Academic Records"
        title="Enrol new student"
        subtitle="Add the student’s details and assign a course and seat."
        icon={<UserPlus size={20} />}
        size="lg"
        submitLabel={submittingModal ? 'Saving student…' : 'Save student'}
        submitIcon={<CheckCircle2 className="h-4 w-4" />}
        submitting={submittingModal || courses.length === 0}
        isDirty={stuDirty}
        onReset={() => {
          clearStuDraft({ ...stuDefaults, course_id: stuForm.course_id || defaultCourseId });
          setFormatFeedback(null);
        }}
      >
        {courses.length === 0 && (
          <div className="vs-modal-callout">
            <span><strong>No courses configured yet.</strong> Add an approved course before enrolling students.</span>
            <ActionButton
              size="xs"
              variant="outline"
              onClick={() => {
                setActiveNav('courses');
                setActiveModal('add-course');
              }}
            >
              Configure course
            </ActionButton>
          </div>
        )}
        <FormSection
          title="Student identity"
          description="Enter the 12-digit APAAR ID, name and date of birth as shown on the student’s record."
          columns={3}
        >
          <div>
            <label htmlFor="apaar">12-Digit APAAR ID *</label>
            <input
              required
              id="apaar"
              inputMode="numeric"
              value={stuForm.apaar_id}
              onChange={(e) => {
                setStuForm({ ...stuForm, apaar_id: e.target.value });
                void checkApaarFormat(e.target.value);
              }}
              placeholder="12 numeric digits"
              className="font-mono"
            />
            {formatFeedback && (
              <p className={`vs-field-note ${formatFeedback.startsWith('Format valid') ? 'vs-field-note-valid' : 'vs-field-note-invalid'}`}>
                {formatFeedback}
              </p>
            )}
          </div>
          <InputField
            label="Full Name *"
            value={stuForm.full_name}
            onChange={(v) => setStuForm({ ...stuForm, full_name: v })}
            placeholder="As on APAAR record"
            required
          />
          <InputField
            label="Date of Birth *"
            type="date"
            value={stuForm.dob}
            onChange={(v) => setStuForm({ ...stuForm, dob: v })}
            required
          />
          <div>
            <label htmlFor="stu-gender">Gender (optional)</label>
            <Dropdown id="stu-gender" value={stuForm.gender ?? ''}
              onChange={e => setStuForm({...stuForm, gender:e.target.value || null})}>
              <option value="">Not specified</option>
              <option value="Female">Female</option>
              <option value="Male">Male</option>
              <option value="Other">Other</option>
            </Dropdown>
          </div>
          <div className="vs-field-span-full">
            <InputField
              label="Student Email *"
              type="email"
              placeholder="student@example.edu"
              required
              value={stuForm.email}
              onChange={(email) => setStuForm({ ...stuForm, email })}
            />
            <p className="vs-field-note">
              Check the address carefully. New students receive a one-time activation code here and use this email to sign in.
            </p>
          </div>
        </FormSection>

        <FormSection
          title="Admission details"
          description="Assign the student to an approved course cohort and seat category."
          columns={3}
        >
          <div>
            <label htmlFor="stu-course">Course *</label>
            <Dropdown
              id="stu-course"
              required
              aria-label="Course"
              value={stuForm.course_id}
              onChange={(e) => setStuForm({ ...stuForm, course_id: e.target.value })}
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.course_name} - {c.branch} ({c.academic_year})
                </option>
              ))}
            </Dropdown>
          </div>
          <InputField
            label="Institution Student ID *"
            value={stuForm.institution_student_id}
            onChange={(v) => setStuForm({ ...stuForm, institution_student_id: v })}
            placeholder="Roll / registration no."
            required
          />
          <InputField
            label="Admission Date *"
            type="date"
            value={stuForm.admission_date}
            onChange={(v) => setStuForm({ ...stuForm, admission_date: v })}
            required
          />
          <InputField
            label="Admission Category"
            value={stuForm.admission_category}
            onChange={(v) => setStuForm({ ...stuForm, admission_category: v })}
          />
          <div>
            <label htmlFor="stu-seat">Seat Category</label>
            <Dropdown
              id="stu-seat"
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
            >
              <option value="REGULAR">REGULAR</option>
              <option value="SUPERNUMERARY">SUPERNUMERARY</option>
              <option value="TFW">TFW</option>
              <option value="NRI">NRI</option>
              <option value="OCI">OCI</option>
              <option value="FN">Foreign National (FN)</option>
            </Dropdown>
          </div>
        </FormSection>
      </FormModal>

      {/* Update Student Enrolment Modal */}
      <FormModal
        scene="edit"
        open={activeModal === 'edit-student' && editDraft.enrolment_id > 0}
        onClose={() => {
          clearEditStudentDraft(editBaseline);
          setActiveModal(null);
        }}
        onSubmit={handleUpdateStudentStatus}
        eyebrow={`APAAR ${editDraft.masked_apaar} · ${editDraft.academic_year}`}
        title={`Update enrolment — ${editBaseline.full_name || editDraft.full_name}`}
        subtitle="Changes and your reason will appear in the audit history."
        icon={<Pencil size={19} />}
        size="lg"
        submitLabel={submittingModal ? 'Saving changes…' : 'Save changes'}
        submitIcon={<Check className="h-4 w-4" />}
        submitting={submittingModal}
        isDirty={editStudentDirty}
        onReset={() => clearEditStudentDraft(editBaseline)}
      >
        <FormSection title="Student & programme details" columns={3}>
          <InputField
            label="Submitted Name *"
            required
            value={editDraft.full_name}
            onChange={(full_name) => setEditDraft({ ...editDraft, full_name })}
          />
          <InputField
            label="Date of Birth *"
            type="date"
            required
            value={editDraft.dob}
            onChange={(dob) => setEditDraft({ ...editDraft, dob })}
          />
          <InputField
            label="Gender"
            placeholder="Optional"
            value={editDraft.gender}
            onChange={(gender) => setEditDraft({ ...editDraft, gender })}
          />
          <InputField
            label="Institution Student ID *"
            required
            value={editDraft.institution_student_id}
            onChange={(institution_student_id) => setEditDraft({ ...editDraft, institution_student_id })}
          />
          <div>
            <label htmlFor="edit-course">Course &amp; Branch</label>
            <Dropdown
              id="edit-course"
              value={editDraft.course_id}
              onChange={(e) => setEditDraft({ ...editDraft, course_id: e.target.value })}
            >
              {intakeSummary
                .filter((i) => i.academic_year === editDraft.academic_year)
                .map((i) => (
                  <option key={i.course_id} value={i.course_id}>
                    {i.course_name} · {i.branch}
                  </option>
                ))}
            </Dropdown>
          </div>
          <div>
            <label htmlFor="edit-seat">Seat Category</label>
            <Dropdown
              id="edit-seat"
              value={editDraft.seat_category}
              onChange={(e) => setEditDraft({ ...editDraft, seat_category: e.target.value })}
            >
              {Array.from(
                new Set([editDraft.seat_category, 'REGULAR', 'SUPERNUMERARY', 'TFW', 'NRI', 'OCI', 'FN'])
              ).map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </Dropdown>
          </div>
          <InputField
            label="Admission Category *"
            required
            value={editDraft.admission_category}
            onChange={(admission_category) => setEditDraft({ ...editDraft, admission_category })}
          />
          <div>
            <label htmlFor="edit-semester">Current Semester *</label>
            <input
              id="edit-semester"
              type="number"
              required
              min={1}
              max={12}
              value={editDraft.current_semester}
              onChange={(e) => setEditDraft({ ...editDraft, current_semester: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="edit-status">Enrolment Status *</label>
            <Dropdown
              id="edit-status"
              aria-label="Enrolment status"
              value={editDraft.enrolment_status}
              onChange={(e) =>
                setEditDraft({
                  ...editDraft,
                  enrolment_status: e.target.value as EnrolmentRecord['enrolment_status'],
                })
              }
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="WITHDRAWN">WITHDRAWN</option>
              {editDraft.enrolment_status==="COMPLETED" && <option value="COMPLETED">COMPLETED</option>}
              <option value="SUSPENDED">SUSPENDED</option>
            </Dropdown>
          </div>
          {editDraft.can_edit_email && (
            <div className="vs-field-span-full">
              <InputField
                label="Student Email (for account activation)"
                type="email"
                placeholder="student@example.edu"
                value={editDraft.email}
                onChange={(email) => setEditDraft({ ...editDraft, email })}
              />
            </div>
          )}
        </FormSection>

        <FormSection title="Audit justification" columns={1}>
          <div>
            <label htmlFor="edit-reason">Reason for Change *</label>
            <input
              id="edit-reason"
              required
              minLength={3}
              value={editDraft.reason}
              onChange={(e) => setEditDraft({ ...editDraft, reason: e.target.value })}
              placeholder="Briefly explain what changed (minimum 3 characters)"
            />
          </div>
        </FormSection>
      </FormModal>

      {/* Add Course Modal */}
      <FormModal
        scene="course"
        open={activeModal === 'add-course'}
        onClose={() => {
          clearCourseDraft(courseDefaults);
          setActiveModal(null);
        }}
        onSubmit={handleAddCourse}
        eyebrow="Courses & Intake"
        title="Configure course & approved intake"
        subtitle="Set the programme, admission year and seat limits."
        icon={<BookOpen size={20} />}
        size="md"
        submitLabel={submittingModal ? 'Adding course…' : 'Add course'}
        submitIcon={<Plus className="h-4 w-4" />}
        submitting={submittingModal}
        isDirty={courseDirty}
        onReset={() => clearCourseDraft(courseDefaults)}
      >
        <FormSection title="Programme details" columns={2}>
          <InputField
            label="Course *"
            value={courseForm.course_name}
            onChange={(v) => setCourseForm({ ...courseForm, course_name: v })}
            placeholder="e.g. B.Tech, MBA, MCA"
            required
          />
          <InputField
            label="Branch / Specialization *"
            value={courseForm.branch}
            onChange={(v) => setCourseForm({ ...courseForm, branch: v })}
            placeholder="e.g. Computer Science & Engineering"
            required
          />
          <div>
            <label htmlFor="course-degree">Degree Level *</label>
            <Dropdown
              id="course-degree"
              value={courseForm.degree_level}
              onChange={(e) => setCourseForm({ ...courseForm, degree_level: e.target.value })}
            >
              <option value="UG">Undergraduate (UG)</option>
              <option value="PG">Postgraduate (PG)</option>
              <option value="DIPLOMA">Diploma</option>
            </Dropdown>
          </div>
          <InputField
            label="Academic Year *"
            value={courseForm.academic_year}
            onChange={(v) => setCourseForm({ ...courseForm, academic_year: v })}
            placeholder="e.g. 2026-27"
            required
          />
        </FormSection>

        <FormSection
          title="Sanctioned seat capacity"
          description="Enrolments exceeding these limits automatically trigger compliance warnings."
          columns={2}
        >
          <InputField
            label="Approved Regular Intake *"
            type="number"
            value={courseForm.approved_intake}
            onChange={(v) => setCourseForm({ ...courseForm, approved_intake: v })}
            required
          />
          <InputField
            label="Permitted Supernumerary Seats"
            type="number"
            value={courseForm.permitted_supernumerary}
            onChange={(v) => setCourseForm({ ...courseForm, permitted_supernumerary: v })}
          />
          <div className="vs-field-span-full">
            <InputField
              label="Approval Conditions / Reference (Optional)"
              value={courseForm.approval_conditions}
              onChange={(v) => setCourseForm({ ...courseForm, approval_conditions: v })}
              placeholder="Optional EOA reference or condition notes"
            />
          </div>
        </FormSection>
      </FormModal>

      {/* Edit Intake Modal */}
      <FormModal
        scene="intake"
        open={activeModal === 'edit-intake' && intakeDraft.course_id > 0}
        onClose={() => {
          clearIntakeDraft(intakeBaseline);
          setActiveModal(null);
        }}
        onSubmit={handleUpdateIntake}
        eyebrow={`Academic Year ${intakeDraft.academic_year}`}
        title="Update approved intake"
        subtitle={intakeDraft.course_label}
        icon={<BookOpen size={19} />}
        size="sm"
        submitLabel={submittingModal ? 'Saving…' : 'Save intake'}
        submitIcon={<Check className="h-4 w-4" />}
        submitting={submittingModal}
        isDirty={intakeDirty}
        onReset={() => clearIntakeDraft(intakeBaseline)}
      >
        <div className="vs-modal-callout">
          <span>Active enrolled students in this cohort</span>
          <strong>{intakeDraft.actual_enrolment}</strong>
        </div>
        <FormSection columns={2}>
          <div>
            <label htmlFor="intake-regular">Approved Regular Seats *</label>
            <input
              id="intake-regular"
              type="number"
              min={1}
              max={5000}
              required
              value={intakeDraft.approved_intake}
              onChange={(e) => setIntakeDraft({ ...intakeDraft, approved_intake: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="intake-extra">Permitted Supernumerary *</label>
            <input
              id="intake-extra"
              type="number"
              min={0}
              max={1000}
              required
              value={intakeDraft.permitted_supernumerary}
              onChange={(e) => setIntakeDraft({ ...intakeDraft, permitted_supernumerary: e.target.value })}
            />
          </div>
        </FormSection>
      </FormModal>

      {/* Edit Institution Contact Profile Modal */}
      <FormModal
        scene="contact"
        open={activeModal === 'edit-profile' && Boolean(institution)}
        onClose={() => {
          clearProfileDraft(profileDefaults);
          setActiveModal(null);
        }}
        onSubmit={handleUpdateProfile}
        eyebrow={institution?.aicte_code ?? 'Institution Profile'}
        title="Edit contact details"
        subtitle="Update where students and AICTE can reach your institution."
        icon={<Settings2 size={19} />}
        size="md"
        submitLabel={submittingModal ? 'Saving profile…' : 'Save profile'}
        submitIcon={<Check className="h-4 w-4" />}
        submitting={submittingModal}
        isDirty={profileDirty}
        onReset={() => clearProfileDraft(profileDefaults)}
      >
        <FormSection columns={2}>
          <InputField
            label="Official Contact Email *"
            type="email"
            required
            value={profileForm.contact_email}
            onChange={(v) => setProfileForm({ ...profileForm, contact_email: v })}
          />
          <InputField
            label="Official Phone *"
            required
            value={profileForm.contact_phone}
            onChange={(v) => setProfileForm({ ...profileForm, contact_phone: v })}
          />
          <div className="vs-field-span-full">
            <InputField
              label="Campus Address *"
              required
              value={profileForm.address}
              onChange={(v) => setProfileForm({ ...profileForm, address: v })}
            />
          </div>
        </FormSection>
      </FormModal>

      {historyStudent && <StudentHistoryPanel institution student={historyStudent} onClose={()=>setHistoryStudent(null)}/>}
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
