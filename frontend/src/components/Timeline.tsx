import { useEffect, useState } from 'react';
import { ActionButton as Button } from './ActionButton';
import { useConfirmation } from './useConfirmation';
import { apiRequest, downloadFile } from '../api/client';
import { StatusBadge } from './StatusBadge';

type Progress = {mode:string; backlogs:number; note:string; serial?:string; graduated?:string;
  award?:string; alumni?:string; download:boolean};
type Term = { progress?:Progress; id: number; institution: string; course: string; admitted: string; year: number;
  semester: number; status: string; events: {date: string; status?: string; action: string; semester?: number}[] };

export function Timeline({ identity, manage }: { identity: number; manage?:boolean }) {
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
  return <section className="academic-timeline vs-card p-5 space-y-4 text-xs">
    <h3 className="font-bold text-blue-950 text-sm">Academic history</h3>
    {error && <p>Could not load academic history.</p>}
    {terms.map(t => <div key={t.id} className="border-l-2 border-blue-300 pl-4 space-y-2">
      <div className="flex justify-between flex-wrap gap-2"><strong>{t.course}</strong><StatusBadge status={t.status} /></div>
      <div>{t.institution}</div>
      <div className="text-slate-600">Admitted {t.admitted} · Year {t.year} · Semester {t.semester}</div>
      <AcademicRecord key={[t.id,t.progress?.mode,t.progress?.serial,t.events.length].join("-")} term={t} manage={manage}/>
      <details><summary className="cursor-pointer text-blue-700">Record changes ({t.events.length})</summary>
        {t.events.map((e,i) => <p key={i} className="mt-2 text-slate-600">{e.date} · {e.action.toLowerCase().replaceAll('_',' ')} {e.status} {e.semester && '· Semester ' + e.semester}</p>)}
      </details>
    </div>)}
  </section>;
}

function AcademicRecord({term,manage}:{term:Term;manage?:boolean}){
  const p=term.progress;
  const held=p && p.mode!=='REGULAR';
  const [action,choose]=useState(p?.serial?'ALUMNI':held?'RESUME':term.status==='COMPLETED'?'GRADUATE':'BACKLOG');
  const [error,fail]=useState('');
  const [busy,setBusy]=useState(false);
  const {ask,confirmation}=useConfirmation();
  const options:Record<string,string> = p?.serial ?
    {ALUMNI:'Update alumni status',REVOKE:'Revoke certificate'} :
    {...(term.status==='ACTIVE'?{BACKLOG:'Backlog hold',REPEAT:'Repeat semester or year'}:{}),
      ...(held?{RESUME:'Resume progression'}:{GRADUATE:'Graduate and issue certificate'})};
  return <div className="workflow">
    {confirmation}
    {held && <p>Progression paused · {p.mode==='REPEAT'?'Repeat term':'Backlog'} · {p.backlogs} outstanding subjects<br/>{p.note}</p>}
    {p?.serial && <>
      <strong>{p.award} · Graduated {p.graduated}</strong>
      <p>Alumni · {p.alumni||'Destination not recorded'} · {p.serial}</p>
      {p.download && term.status==='COMPLETED' && <Button size="sm" variant="outline" onClick={async()=>{
        try{await downloadFile('/certificates/'+p.serial,p.serial+'.pdf')}
        catch{fail('Certificate unavailable. Refresh the record.')}
      }}>Download certificate · PDF with full APAAR ID</Button>}
    </>}
    {manage && ['ACTIVE','COMPLETED'].includes(term.status) && <details>
      <summary>Progression and graduation</summary>
      <form onSubmit={async e=>{
        e.preventDefault();
        const fields=Object.fromEntries(new FormData(e.currentTarget));
        if(!await ask({title:options[action]+'?',action:'Confirm',tone:action==='REVOKE'?'danger':'approve',
          description:action==='GRADUATE'?'This marks the student as completed and releases their active seat. The PDF includes the full APAAR ID.':
          action==='REVOKE'?'Future downloads will stop. Completion stays recorded. Previously downloaded copies cannot be recalled.':
          'This change will appear in the student’s academic history.'}))return;
        setBusy(true);fail('');
        try{
          await apiRequest('/progress/'+term.id,{method:'POST',body:JSON.stringify({...fields,action})});
          window.dispatchEvent(new Event('academic-update'));
        }catch(e){fail(e instanceof Error?e.message:'Unable to save.')}
        finally{setBusy(false)}
      }}>
        <label>Action<select value={action} onChange={e=>choose(e.target.value)}>
          {Object.entries(options).map(([k,v])=><option key={k} value={k}>{v}</option>)}
        </select></label>
        {['REPEAT','BACKLOG','RESUME'].includes(action) && <>
          <p>{action==='RESUME'?'Clear outstanding subjects and resume from the semester below.':'Automatic promotion pauses until you resume progression.'}</p>
          <div className="record-fields">
            <label>Semester<input type="number" name="semester" required min="1" max="12" defaultValue={term.semester}/></label>
            {action!=='RESUME' && <label>Outstanding subjects<input type="number" name="backlogs" required min={action==='BACKLOG'?1:0} max="100" defaultValue={p?.backlogs||1}/></label>}
          </div>
        </>}
        {action==='GRADUATE'?<>
          <label>Award title<input name="award" required maxLength={150} placeholder="Full qualification title"/></label>
          <label>Completion date<input type="date" name="graduated" min={term.admitted} required/></label>
        </>:action==='ALUMNI'?<label>After graduation<select name="alumni" defaultValue={p?.alumni}>
          {['Employed','Further study','Seeking work','Self-employed','Other'].map(s=><option key={s}>{s}</option>)}
        </select></label>:<label>Reason<input name="note" required maxLength={200}/></label>}
        <Button size="sm" type="submit" disabled={busy}>{options[action]}</Button>
      </form>
    </details>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
