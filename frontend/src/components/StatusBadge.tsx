const category = {
  good: ['ACTIVE','APPROVED','VALID','WITHIN_INTAKE','VERIFIED_OFFICIAL','RESOLVED_VALID','COMPLETED'],
  review: ['PENDING','PENDING_VERIFICATION','NEAR_CAPACITY','WARNING_INTAKE_EXCESS','WARNING_DUPLICATE','OPEN','UNDER_REVIEW','PENDING_REVIEW','REVIEW_REQUIRED'],
  risk: ['SUSPENDED','EXCESS_WARNING','FLAGGED_MISMATCH','MISMATCH_FLAGGED','CONFIRMED_DUPLICATE','CROSS_INSTITUTION','IDENTITY_CONFLICT','DECLINED','REJECTED'],
};
export function StatusBadge({status}:{status:string}) {
  const key = status.toUpperCase();
  const tone = Object.entries(category).find(([, values])=>values.includes(key))?.[0] ?? 'neutral';
  const label = key.replaceAll('_',' ').toLowerCase().replace(/apaar/g,'APAAR');
  return <span className={'status status-' + tone}>{label.charAt(0).toUpperCase()+label.slice(1)}</span>;
}
