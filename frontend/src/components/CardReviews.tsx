import { useEffect, useState } from 'react';
import { FileCheck2, RefreshCw } from 'lucide-react';
import { apiRequest, getStoredToken } from '../api/client';
import { ActionButton } from './ActionButton';
import { StatusBadge } from './StatusBadge';

type Role = 'student' | 'institution' | 'aicte';
type Review = {
  enrolment_id: number;
  version: number;
  student: string;
  student_id: string;
  institution: string;
  masked_apaar: string;
  status: string;
  sandbox: string;
  official: string;
  checks: Record<string, string>;
  pending: boolean;
  duplicate: boolean;
  reason: string | null;
};

export function CardReviews({ role }: { role: Role }) {
  const [rows, setRows] = useState<Review[]>([]);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  function refresh() {
    setError('');
    setLoading(true);
    setReload(n => n + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<Review[]>('/documents', { signal: controller.signal })
      .then(res => { if (!controller.signal.aborted) setRows(res.data); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);

  return <section className="vs-card p-5 space-y-3 text-xs text-slate-600 print:hidden">
    <div className="flex items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 font-bold text-sm text-[#0B2A6B]">
        <FileCheck2 size={18} /> APAAR card review
      </h3>
      <ActionButton size="xs" variant="outline" onClick={refresh} disabled={loading}
        icon={<RefreshCw size={13} />}>Refresh</ActionButton>
    </div>
    <p>Local checks compare the card with enrolment data. Only the official registry can confirm an APAAR identity.</p>
    {error ? <p role="alert" className="text-red-700">{error}</p> : loading ? <p>Loading reviews…</p> :
      rows.length === 0 ? <p>No submissions yet.</p> :
      <div className="max-h-[36rem] overflow-auto space-y-3">
        {rows.map(row => <ReviewRow key={row.enrolment_id + '-' + row.version} row={row} role={role} refresh={refresh} />)}
      </div>}
  </section>;
}

function ReviewRow({ row, role, refresh }: { row: Review; role: Role; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [show, setShow] = useState(false);
  const [preview, setPreview] = useState('');
  const path = '/documents/' + row.enrolment_id;
  const version = '?version=' + row.version;
  useEffect(() => {
    if (!show) return;
    const controller = new AbortController();
    let url = '';
    fetch('/api/v1' + path + '/preview' + version, {
      headers: { Authorization: 'Bearer ' + getStoredToken() }, signal: controller.signal,
    }).then(async res => {
      if (!res.ok) throw new Error('Preview unavailable. Refresh the list.');
      const image = await res.blob();
      if (!controller.signal.aborted) {
        url = URL.createObjectURL(image);
        setPreview(url);
      }
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [show, path, version]);

  async function send(method: string, body?: BodyInit) {
    setBusy(true);
    setError('');
    try {
      await apiRequest(path + (method === 'DELETE' ? version : ''), { method, body });
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally { setBusy(false); }
  }
  const approve = !row.duplicate && row.status === 'AWAITING_REVIEW' && row.sandbox !== 'MISMATCH_FLAGGED'
    && row.official !== 'MISMATCH_FLAGGED';
  const decide = (decision: string) => send('PATCH', JSON.stringify({ decision, reason: reason.trim(), version: row.version }));
  return <article className="border border-blue-100 rounded-xl bg-slate-50 p-4 space-y-3">
    <div className="flex flex-wrap justify-between gap-2">
      <div>
        <strong className="text-slate-900">{role === 'student' ? row.institution : row.student}</strong>
        <p className="mt-1">{row.student_id} · {row.masked_apaar}{role === 'aicte' && ' · ' + row.institution}</p>
      </div>
      <div><StatusBadge status={row.status} /></div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <StatusBadge status={row.sandbox} />
      {row.duplicate && <StatusBadge status="DUPLICATE_DETECTED" />}
      <span>APAAR registry · {row.official === 'PENDING_VERIFICATION' ? 'Pending official verification' : row.official.replaceAll('_', ' ')}</span>
    </div>
    {Object.keys(row.checks).length > 0 && <div className="flex flex-wrap gap-2">
      {Object.entries(row.checks).map(([key, result]) =>
        <span key={key} className={'rounded-md px-2 py-1 font-medium ' + (result === 'MATCH' ? 'bg-teal-50 text-teal-800' : 'bg-amber-100 text-amber-900')}>
          {key.toUpperCase()} · {result.toLowerCase()}
        </span>)}
    </div>}
    {row.reason && <p className="break-words">Reviewer note · {row.reason}</p>}
    {role === 'student' && (row.pending ?
      <div className="space-y-2">
        {row.status !== 'AWAITING_REVIEW' && <p>Withdraw and submit a clearer card if the extracted fields are incorrect.</p>}
        <ActionButton size="xs" variant="outline" disabled={busy} onClick={() => send('DELETE')}>Withdraw and remove preview</ActionButton>
      </div> : row.status !== 'INSTITUTION_VERIFIED' &&
      <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        void send('POST', new FormData(event.currentTarget));
      }}>
        <p>Use synthetic data only. PNG, JPEG or single-page PDF up to 5 MB.{' '}
          <a href="/sample-apaar.png" download className="text-blue-700 underline">Download Aarav’s sample card</a>
        </p>
        <input required name="file" type="file" accept="image/png,image/jpeg,application/pdf" aria-label="APAAR card"
          className="w-full file:bg-white file:border file:border-slate-300 file:rounded-lg file:px-3 file:py-2 file:mr-2 file:cursor-pointer" />
        <label className="flex items-start gap-2 leading-5">
          <input type="checkbox" required name="consent" value="true" className="mt-1" />
          I consent to local OCR and sharing the full card preview with my institution until review or withdrawal. AICTE can see the results.
        </label>
        <ActionButton type="submit" size="sm" disabled={busy}>{busy ? 'Reading card…' : 'Submit for review'}</ActionButton>
      </form>)}
    {role === 'institution' && row.pending && <>
      <ActionButton size="xs" variant="outline" onClick={() => { setPreview(''); setError(''); setShow(!show); }}>
        {show ? 'Close preview' : 'Review card'}
      </ActionButton>
      {show && preview && <div className="space-y-3">
        <img className="max-h-80 max-w-full rounded-lg" src={preview} alt="Submitted APAAR card" />
        <input className="block border rounded-lg border-slate-300 p-2 bg-white w-full" value={reason}
          onChange={event => setReason(event.target.value)} maxLength={200} aria-label="Decision reason"
          placeholder="Decision reason, visible to the student. Omit personal data." />
        <div className="flex flex-wrap gap-2">
          <ActionButton size="sm" variant="success" disabled={busy || !approve || reason.trim().length < 3}
            onClick={() => decide('APPROVE')}>Approve locally</ActionButton>
          <ActionButton size="sm" variant="danger" disabled={busy || reason.trim().length < 3}
            onClick={() => decide('REJECT')}>Reject</ActionButton>
        </div>
        {!approve && <p>Approval requires matching fields, a current record and no unresolved duplicates.</p>}
      </div>}
    </>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </article>;
}
