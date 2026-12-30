import { useEffect, useState } from 'react';
import { AlertCircle, History, ShieldCheck, X } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { AuditEventItem, EnrolmentRecord, VerificationHistoryData } from '../types/api';
import { StatusBadge } from './StatusBadge';

export function StudentHistoryPanel({
  student,
  onClose,
}: {
  student: EnrolmentRecord;
  onClose: () => void;
}) {
  const [verHistory, setVerHistory] = useState<VerificationHistoryData | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiRequest<VerificationHistoryData>(
        `/validation/apaar/history/${student.student_identity_id}`
      ),
      apiRequest<AuditEventItem[]>(
        `/analytics/audit-events?entity_type=ENROLMENT&entity_id=${student.id}&limit=20`
      ),
    ])
      .then(([vh, ae]) => {
        if (!cancelled) {
          setVerHistory(vh.data);
          setAuditEvents(ae.data);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load verification and audit history.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [student.id, student.student_identity_id]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Verification and Audit Timeline for ${student.full_name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="vs-card w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl border-blue-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 bg-[#F4F8FF] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <History className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#0B2A6B] truncate">
                Verification &amp; Audit Timeline — {student.full_name} ({student.masked_apaar})
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {student.course_name} ({student.branch}) • Roll ID {student.institution_student_id}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close timeline dialog"
            onClick={onClose}
            className="rounded-lg border border-slate-200/80 bg-white/80 p-1.5 text-slate-500 hover:text-slate-900 hover:bg-white hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all active:scale-95 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Loading verification &amp; audit logs...
            </p>
          ) : (
            <div className="grid lg:grid-cols-2 gap-5 text-xs">
              <div className="space-y-2.5">
                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-teal-600" /> APAAR Verification Attempts
                </div>
                {verHistory?.attempts.length ? (
                  verHistory.attempts.map((a) => (
                    <div key={a.id} className="rounded-xl bg-[#F4F8FF] border border-[#DCE6F5] p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{a.provider_name}</span>
                        <StatusBadge status={a.outcome} />
                      </div>
                      <p className="text-slate-600">{a.details?.message}</p>
                      <div className="text-[10px] text-slate-400">
                        {new Date(a.attempted_at).toLocaleString()}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-slate-500 rounded-xl border border-slate-200 p-3">
                    No verification attempts recorded.
                  </p>
                )}
              </div>

              <div className="space-y-2.5">
                <div className="font-bold text-slate-800">Tamper-Evident Audit Events</div>
                {auditEvents.length ? (
                  auditEvents.map((ev) => (
                    <div key={ev.sequence_no} className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          #{ev.sequence_no} • {ev.action}
                        </span>
                        <StatusBadge status={ev.actor_role} />
                      </div>
                      <p className="text-slate-600">{ev.reason}</p>
                      <div className="text-[10px] font-mono text-slate-400">
                        Hash: {ev.event_hash.slice(0, 18)}... • {new Date(ev.created_at).toLocaleString()}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-slate-500 rounded-xl border border-slate-200 p-3">
                    No audit events found for this record.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
