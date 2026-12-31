import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { StatusBadge } from './StatusBadge';

type Term = { id: number; institution: string; course: string; admitted: string; year: number;
  semester: number; status: string; events: {date: string; status?: string; action: string; semester?: number}[] };

export function Timeline({ identity }: { identity: number }) {
  const [terms, setTerms] = useState<Term[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => apiRequest<Term[]>('/students/' + identity + '/timeline', { signal: controller.signal })
      .then(res => {setTerms(res.data); setError(false);})
      .catch(() => {if (!controller.signal.aborted) setError(true);});
    void load();
    window.addEventListener('academic-update', load);
    return () => {controller.abort(); window.removeEventListener('academic-update', load);};
  }, [identity]);
  return <section className="vs-card p-5 space-y-4 text-xs">
    <h3 className="font-bold text-blue-950 text-sm">Academic history</h3>
    {error && <p>Could not load academic history.</p>}
    {terms.map(t => <div key={t.id} className="border-l-2 border-blue-300 pl-4 space-y-2">
      <div className="flex justify-between flex-wrap gap-2"><strong>{t.course}</strong><StatusBadge status={t.status} /></div>
      <div>{t.institution}</div>
      <div className="text-slate-600">Admitted {t.admitted} · Year {t.year} · Semester {t.semester}</div>
      <details><summary className="cursor-pointer text-blue-700">Record changes ({t.events.length})</summary>
        {t.events.map((e,i) => <p key={i} className="mt-2 text-slate-600">{e.date} · {e.action.toLowerCase().replaceAll('_',' ')} {e.status} {e.semester && '· Semester ' + e.semester}</p>)}
      </details>
    </div>)}
  </section>;
}
