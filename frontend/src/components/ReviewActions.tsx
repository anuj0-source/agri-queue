import { useState } from 'react';
import { ActionButton } from './ActionButton';
import { apiRequest } from '../api/client';
import type { AnomalyItem, DuplicateFlag } from '../types/api';
import type { useConfirmation } from './useConfirmation';

const labels = {
  REQUEST: 'Request clarification',
  UNDER_REVIEW: 'Start review',
  ESCALATED: 'Escalate',
  DISMISSED_EXPLAINED: 'Dismiss finding',
  RESOLVED_VALID: 'Mark valid',
  CONFIRMED_DUPLICATE: 'Confirm duplicate',
};
type Decision = keyof typeof labels;

interface Props {
  scanOnly?: boolean;
  item: AnomalyItem | DuplicateFlag;
  ask: ReturnType<typeof useConfirmation>['ask'];
  refresh: () => Promise<void>;
}

export function ReviewActions({item, ask, refresh, scanOnly}: Props) {
  const [choice, setChoice] = useState<Decision | null>(null);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const flag = 'primary_enrolment' in item;
  const recipients = flag
    ? [...new Set([item.primary_enrolment.institution_name, item.conflicting_enrolment.institution_name])].join(' and ')
    : item.institution_name;
  const previous = flag ? item.investigator_notes : item.reviewer_notes;
  const actions: Decision[] = scanOnly ? [] : ['UNDER_REVIEW', 'REQUEST'];
  if (flag) actions.push('RESOLVED_VALID', 'CONFIRMED_DUPLICATE');
  else actions.push('ESCALATED', 'DISMISSED_EXPLAINED');
  const request = choice === 'REQUEST';
  const subject = (flag ? 'flag #' : 'finding #') + item.id;

  function select(next: Decision | null) {
    setChoice(next);
    setNotes('');
    setError('');
    setMessage('');
  }

  async function save() {
    if (!choice || saving || notes.trim().length < 3) return;
    const description = scanOnly ? 'Update the scan finding only? The duplicate flag will keep its current status.' : request
      ? 'Send your message to ' + recipients + ' and mark ' + subject + ' under review?'
      : 'Update ' + subject + (flag ? ' and notify ' + recipients : '') + '? Enrolments will stay unchanged.';
    if (!await ask({title: labels[choice] + '?', description,
      action: request ? 'Send request' : 'Save decision', tone: request ? 'send' : choice === 'CONFIRMED_DUPLICATE' ? 'danger' : 'approve'})) return;
    setSaving(true);
    setError('');
    try {
      await apiRequest((flag ? '/validation/duplicates/' : '/intelligence/anomalies/') + item.id, {
        method: 'PATCH',
        body: JSON.stringify({
          investigation_status: request ? 'UNDER_REVIEW' : choice,
          request_clarification: request,
          [flag ? 'investigator_notes' : 'reviewer_notes']: notes.trim(),
        }),
      });
      select(null);
      setMessage(request ? 'Clarification requested.' : 'Decision recorded.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this review.');
    } finally { setSaving(false); }
  }

  return <div className="space-y-3">
    {previous && <p className="text-sm break-words"><strong>Latest note</strong> · {previous}</p>}
    <div className="flex flex-wrap gap-2">
      {actions.filter(a => a !== item.investigation_status).map(a =>
        <ActionButton key={a} size="sm" disabled={saving} aria-pressed={choice === a}
          variant={choice === a ? 'primary' : a === 'CONFIRMED_DUPLICATE' ? 'danger' : 'outline'}
          onClick={() => select(choice === a ? null : a)}>{labels[a]}</ActionButton>)}
    </div>
    {choice && <form className="space-y-3 border-t border-slate-200 pt-3"
      onSubmit={e => {e.preventDefault(); void save();}}>
      <label className="block text-sm font-semibold">
        {request ? 'Message to ' + recipients : labels[choice] + ' · Internal notes'}
        <textarea className="block w-full mt-2 rounded-lg border border-slate-300 p-3 font-normal"
          rows={3} required minLength={3} maxLength={1000} disabled={saving}
          placeholder={request ? 'Describe the records or explanation needed. Avoid personal data.' : 'Explain the decision for the audit trail.'}
          value={notes} onChange={e => setNotes(e.target.value)} />
      </label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex gap-2">
        <ActionButton size="sm" type="submit" disabled={saving || notes.trim().length < 3}>
          {saving ? 'Saving…' : request ? 'Send request' : 'Save decision'}
        </ActionButton>
        <ActionButton size="sm" variant="ghost" disabled={saving} onClick={() => select(null)}>Cancel</ActionButton>
      </div>
    </form>}
    {message && <p role="status" className="text-sm text-emerald-800">{message}</p>}
  </div>;
}
