interface StatusBadgeProps {
  status: string;
}

const STYLE_MAP: Record<string, string> = {
  SANDBOX_MATCHED: 'bg-blue-50 text-blue-800 border-blue-200',
  INSTITUTION_VERIFIED: 'bg-teal-50 text-teal-800 border-teal-200',
  AWAITING_REVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
  REJECTED: 'bg-red-50 text-red-800 border-red-200',
  DUPLICATE_DETECTED: 'bg-red-50 text-red-800 border-red-200',
  INCOMPLETE: 'bg-amber-50 text-amber-800 border-amber-200',
  APPROVED: 'bg-teal-50 text-teal-800 border-teal-200',
  ACTIVE: 'bg-teal-50 text-teal-800 border-teal-200',
  VALID: 'bg-teal-50 text-teal-800 border-teal-200',
  WITHIN_INTAKE: 'bg-teal-50 text-teal-800 border-teal-200',
  VERIFIED_OFFICIAL: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  RESOLVED_VALID: 'bg-teal-50 text-teal-800 border-teal-200',

  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  PENDING_VERIFICATION: 'bg-amber-50 text-amber-800 border-amber-200',
  NEAR_CAPACITY: 'bg-amber-50 text-amber-800 border-amber-200',
  WARNING_INTAKE_EXCESS: 'bg-amber-50 text-amber-800 border-amber-200',
  WARNING_DUPLICATE: 'bg-amber-50 text-amber-800 border-amber-200',
  OPEN: 'bg-amber-50 text-amber-800 border-amber-200',
  UNDER_REVIEW: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  WITHDRAWN: 'bg-slate-100 text-slate-700 border-slate-200',
  COMPLETED: 'bg-indigo-50 text-indigo-800 border-indigo-200',

  SUSPENDED: 'bg-red-50 text-red-800 border-red-200',
  EXCESS_WARNING: 'bg-red-50 text-red-800 border-red-200',
  FLAGGED_MISMATCH: 'bg-red-50 text-red-800 border-red-200',
  MISMATCH_FLAGGED: 'bg-red-50 text-red-800 border-red-200',
  CONFIRMED_DUPLICATE: 'bg-red-50 text-red-800 border-red-200',
  CROSS_INSTITUTION: 'bg-red-50 text-red-800 border-red-200',
  IDENTITY_CONFLICT: 'bg-red-50 text-red-800 border-red-200',
  INTRA_INSTITUTION: 'bg-amber-50 text-amber-800 border-amber-200',
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const normalized = status.toUpperCase();
  const classes = STYLE_MAP[normalized] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium tracking-tight ${classes}`}
    >
      {normalized.replace(/_/g, ' ')}
    </span>
  );
}
