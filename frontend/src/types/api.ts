export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  meta: Record<string, unknown>;
  error: {
    code: string;
    message: string;
    details?: unknown;
  } | null;
}

export interface UserProfile {
  id: number;
  email: string;
  full_name: string;
  role: 'AICTE_ADMIN' | 'INSTITUTION_ADMIN' | 'STUDENT';
  institution_id: number | null;
  institution_name: string | null;
  institution_status: string | null;
  student_identity_id: number | null;
}

export interface Institution {
  id: number;
  aicte_code: string;
  aicte_approval_ref: string;
  name: string;
  institution_type: string;
  state: string;
  district: string;
  address: string;
  contact_email: string;
  contact_phone: string;
  approval_status: 'PENDING' | 'APPROVED' | 'SUSPENDED' | 'REMOVED';
  course_count?: number;
  active_enrolments?: number;
  total_permitted_intake?: number;
  created_at: string;
}

export interface Course {
  id: number;
  institution_id: number;
  course_name: string;
  branch: string;
  degree_level: string;
  academic_year: string;
  approved_intake: number;
  permitted_supernumerary: number;
  approval_conditions: string | null;
}

export interface IntakeSummary {
  course_id: number;
  institution_id: number;
  institution_name?: string;
  aicte_code?: string;
  state?: string;
  course_name: string;
  branch: string;
  degree_level: string;
  academic_year: string;
  approved_intake: number;
  regular_enrolment: number;
  permitted_additional_seats: number;
  supernumerary_enrolment: number;
  total_permitted_seats: number;
  actual_enrolment: number;
  potential_excess: number;
  utilization_pct: number;
  compliance_status: 'WITHIN_INTAKE' | 'NEAR_CAPACITY' | 'EXCESS_WARNING';
}

export interface EnrolmentRecord {
  id: number;
  student_identity_id: number;
  masked_apaar: string;
  full_name: string;
  canonical_name: string;
  dob: string;
  gender: string | null;
  apaar_verification_status: string;
  verification_source: string;
  institution_id: number;
  institution_name: string;
  aicte_code: string;
  course_id: number;
  course_name: string;
  branch: string;
  institution_student_id: string;
  academic_year: string;
  admission_year: number;
  current_semester: number;
  enrolment_status: 'ACTIVE' | 'WITHDRAWN' | 'COMPLETED' | 'SUSPENDED' | 'PENDING_REVIEW' | 'REMOVED';
  study_year: number;
  admission_date: string;
  admission_category: string;
  seat_category: string;
  is_supernumerary: boolean;
  is_nri: boolean;
  is_oci: boolean;
  is_foreign_national: boolean;
  validation_status: string;
  mismatch_notes: string | null;
  created_at: string;
}

export interface BulkUploadResult {
  batch_id: number;
  filename: string;
  summary: {
    total_uploaded: number;
    successfully_processed: number;
    invalid_records: number;
    duplicate_records: number;
    pending_apaar_verification: number;
    intake_warnings: number;
  };
  reconciliation?: {
    new_students: number;
    updated_records: number;
    unchanged_records: number;
    withdrawn_students: number;
    conflicting_records: number;
    unexpected_status_changes: number;
    missing_from_batch: number;
  };
  errors: Array<{
    row_number: number;
    masked_apaar: string;
    institution_student_id: string;
    severity: 'ERROR' | 'WARNING';
    code: string;
    message: string;
  }>;
}

export interface BulkBatchItem {
  id: number;
  institution_id: number;
  filename: string;
  total_rows: number;
  processed_count: number;
  invalid_count: number;
  duplicate_count: number;
  pending_verification_count: number;
  intake_warning_count: number;
  reconciliation?: BulkUploadResult['reconciliation'];
  created_at: string;
}

export interface DuplicateFlag {
  referred?: boolean;
  id: number;
  masked_apaar: string;
  flag_type: 'CROSS_INSTITUTION' | 'INTRA_INSTITUTION' | 'IDENTITY_CONFLICT';
  severity: string;
  reason: string;
  investigation_status: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED_VALID' | 'CONFIRMED_DUPLICATE';
  investigator_notes: string | null;
  primary_enrolment: {
    enrolment_id: number;
    institution_id: number | null;
    institution_name: string;
    course_name: string;
    student_name: string;
    admission_year: number;
    admission_date: string;
    enrolment_status: string;
  };
  conflicting_enrolment: {
    enrolment_id: number;
    institution_id: number | null;
    institution_name: string;
    course_name: string;
    student_name: string;
    admission_year: number;
    admission_date: string;
    enrolment_status: string;
  };
  created_at: string;
}

export interface NationalOverview {
  kpis: {
    total_institutions: number;
    approved_institutions: number;
    total_student_records: number;
    active_enrolments: number;
    unique_apaar_identities: number;
    officially_verified_apaar: number;
    pending_apaar_verifications: number;
    mismatch_flagged_apaar: number;
    open_duplicate_flags: number;
    courses_with_excess_enrolment: number;
  };
  state_distribution: Array<{ state: string; institutions: number; enrolments: number }>;
  course_distribution: Array<{
    course_name: string;
    permitted_seats: number;
    active_enrolments: number;
  }>;
  intake_compliance: IntakeSummary[];
  verification_mode_notice: string;
}

export interface AuditEventItem {
  sequence_no: number;
  actor_user_id: number | null;
  actor_role: string;
  entity_type: string;
  entity_id: string;
  action: string;
  reason: string;
  previous_value_json: string | null;
  new_value_json: string | null;
  prev_hash: string;
  event_hash: string;
  created_at: string;
}

export interface QualityScoreData {
  overall_score: number;
  rating: string;
  disclaimer: string;
  improvements?: string[];
  parameters: Array<{
    name: string;
    score: number;
    weight: number;
  }>;
}

export interface InstitutionQualitySummary extends QualityScoreData {
  institution_id: number;
  aicte_code: string;
  institution_name: string;
  state: string;
}

export interface AnomalyItem {
  course_id: number | null;
  id: number;
  institution_id: number;
  institution_name: string;
  aicte_code: string;
  category: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  affected_records: string[];
  reason: string;
  evidence: Record<string, unknown>;
  recommended_investigation: string;
  investigation_status: 'OPEN' | 'UNDER_REVIEW' | 'DISMISSED_EXPLAINED' | 'ESCALATED';
  reviewer_notes: string | null;
  detected_at: string;
}

export interface StudentWalletData {
  identity: {
    id: number;
    masked_apaar: string;
    full_name: string;
    dob: string;
    gender: string | null;
    contact_info: string;
    apaar_verification_status: string;
    verification_source: string;
  };
  enrolments: Array<{
    id: number;
    institution_name: string;
    aicte_code: string;
    state: string;
    course_name: string;
    branch: string;
    degree_level: string;
    academic_year: string;
    admission_year: number;
    current_semester: number;
    admission_date: string;
    enrolment_status: string;
    institution_student_id: string;
    admission_category: string;
    seat_category: string;
    is_supernumerary: boolean;
    is_nri: boolean;
    is_oci: boolean;
    is_foreign_national: boolean;
  }>;
  verification_logs: Array<{
    id: number;
    provider_name: string;
    is_mock: boolean;
    outcome: string;
    details: { message?: string; recommended_status?: string; is_mock?: boolean };
    attempted_at: string;
  }>;
  correction_requests: Array<{
    id: number;
    requested_field: string;
    requested_value: string;
    notes: string;
    status: string;
    reviewer_notes: string | null;
    created_at: string;
  }>;

}

export interface CorrectionItem {
  id: number;
  enrolment_id: number;
  masked_apaar: string;
  student_name: string;
  institution_id: number;
  institution_name: string;
  requested_field: string;
  requested_value: string;
  notes: string;
  status: string;
  reviewer_notes: string | null;
  created_at: string;
}

export interface VerificationHistoryData {
  student_identity_id: number;
  masked_apaar: string;
  current_status: string;
  verification_source: string;
  attempts: Array<{
    id: number;
    provider_name: string;
    is_mock: boolean;
    outcome: string;
    details: { message?: string; recommended_status?: string; is_mock?: boolean };
    attempted_at: string;
  }>;
}

