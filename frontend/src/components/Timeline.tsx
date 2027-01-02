import {SemesterJourney} from './SemesterJourney';
import {Dropdown} from './Dropdown';
import { useEffect, useState } from 'react';
import { ActionButton as Button } from './ActionButton';
import { useConfirmation } from './useConfirmation';
import { apiRequest, downloadFile } from '../api/client';
import { StatusBadge } from './StatusBadge';

type Progress = {mode:string; backlogs:number; note:string; serial?:string; graduated?:string;
  award?:string; alumni?:string; download:boolean};
type Subject = {id:number;subject:string;semester:number;marks:number|null;recorded:string;cleared:string|null;result:number|null};
import {MetricArt} from './MetricArt';
import {Credits,type Ledger} from './Credits';
export type Term = {cohort:string;admission_category:string;final_semester:number|null;graduation_eligible:boolean;review:boolean;grade_backlogs:Ledger['entries'];credits:Ledger;subjects:Subject[];graduation_block:string|null;earliest:string|null; progress?:Progress; id: number; institution: string; course: string; admitted: string; year: number;
  semester: number; status: string; events: {subject?:string;date: string; status?: string; action: string; semester?: number}[] };

export function Timeline({ identity, manage, selected }: { identity: number; manage?:boolean; selected?:number }) {
  const [terms, setTerms] = useState<Term[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let request:AbortController|undefined;
    const load = () => {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      return apiRequest<Term[]>('/students/' + identity + '/timeline', { signal: controller.signal })
      .then(res => {setTerms(res.data); setError(false);})
      .catch(() => {if (!controller.signal.aborted) setError(true);});
    };
    void load();
    window.addEventListener('academic-update', load);
    return () => {request?.abort(); window.removeEventListener('academic-update', load);};
  }, [identity]);
  return <section className="academic-timeline vs-card p-5 space-y-4 text-xs">
    <h3 className="font-bold text-blue-950 text-sm">Academic history</h3>
    {error && <p>Could not load academic history.</p>}
    {!terms.length&&!error&&<p>Loading academic history…</p>}
    {[...terms].sort((a,b)=>Number(b.id===selected)-Number(a.id===selected)).map(t => <div key={t.id} className="border-l-2 border-blue-300 pl-4 space-y-2">
      <div className="journey-course">
        <MetricArt kind="Building2" utilisation={0}/>
        <div><strong>{t.course}</strong><p>{t.institution} · {t.cohort}</p></div>
        <StatusBadge status={t.status}/>
      </div>
      <SemesterJourney term={t}/>
      {!!t.grade_backlogs?.length&&<p className="rounded-lg bg-amber-50 p-3 text-amber-900">
        Result backlogs · {t.grade_backlogs.map(g=>g.code+' (semester '+g.semester+')').join(', ')}. A published passing result clears each subject.
      </p>}
      {t.status==='ACTIVE'&&<p className="font-semibold">{t.graduation_eligible?'Eligible for graduation · Awaiting registrar approval':'Graduation · '+t.graduation_block}</p>}
      <Credits review={t.review} showGpa={false} eid={t.id} ledger={t.credits} semester={t.semester} editable={!!manage&&t.status==='ACTIVE'}/>
      <AcademicRecord key={[t.id,t.progress?.mode,t.progress?.serial,t.events.length].join("-")} term={t} manage={manage}/>
      <details className="changes"><summary className="cursor-pointer">Record changes ({t.events.length})</summary>
        {t.events.map((e,i) => <p key={i} className="mt-2 text-slate-600">{e.date} · {e.action.toLowerCase().replaceAll('_',' ')} {e.status} {e.semester && '· Semester ' + e.semester}</p>)}
      </details>
    </div>)}
  </section>;
}

function AcademicRecord({term,manage}:{term:Term;manage?:boolean}){
  const p=term.progress;
  const outstanding=term.subjects.some(s=>!s.cleared);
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
    {term.subjects.length>0 && <section className="subject-history">
      <strong>Subject history</strong>
      {term.subjects.map(s=><div key={s.id} className="thread-entry">
        <strong>{s.subject} · Semester {s.semester}</strong>
        <p>Recorded {s.recorded}{s.marks!==null?' · '+s.marks+'%':''}</p>
        {s.cleared?<p>Cleared {s.cleared}{s.result!==null?' · '+s.result+'%':''}</p>:<>
          <p>Outstanding</p>
          {manage && term.status==='ACTIVE' && <form onSubmit={async e=>{
            e.preventDefault();
            const score=new FormData(e.currentTarget).get('result');
            if(!await ask({title:'Clear '+s.subject+'?',description:'Confirm that this subject has been passed. Promotion stays paused until you resume progression.',action:'Clear subject',tone:'approve'}))return;
            setBusy(true);fail('');
            try{
              await apiRequest('/backlogs/'+s.id+'/clear',{method:'POST',body:JSON.stringify({result:score?Number(score):null})});
              window.dispatchEvent(new Event('academic-update'));
            }catch(err){fail(err instanceof Error?err.message:'Could not clear this subject.')}
            finally{setBusy(false)}
          }}>
            <label>Passing marks (%) · optional<input type="number" min="0" max="100" name="result"/></label>
            <Button size="sm" type="submit" variant="outline" disabled={busy}>Clear subject</Button>
          </form>}
        </>}
      </div>)}
    </section>}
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
          await apiRequest('/progress/'+term.id,{method:'POST',body:JSON.stringify({...fields,action,
            subjects:fields.subject?[fields.subject]:[],marks:fields.marks?Number(fields.marks):null,
            credits_confirmed:fields.confirmed==='on'})});
          window.dispatchEvent(new Event('academic-update'));
        }catch(e){fail(e instanceof Error?e.message:'Unable to save.')}
        finally{setBusy(false)}
      }}>
        <label>Action<Dropdown value={action} onChange={e=>choose(e.target.value)}>
          {Object.entries(options).map(([k,v])=><option key={k} value={k}>{v}</option>)}
        </Dropdown></label>
        {['REPEAT','BACKLOG','RESUME'].includes(action) && <>
          <p>{action==='RESUME'?(outstanding?'Clear each outstanding subject above before resuming.':'Resume from the current semester after confirming all requirements are met.'):'Automatic promotion pauses until you resume progression.'}</p>
          <div className="record-fields">
            <label>Semester<input type="number" key={action} name="semester" required min="1" max={term.semester} readOnly={action!=='REPEAT'} defaultValue={term.semester}/></label>
            {action==='BACKLOG' && <>
              <label>Subject name or code<input required name="subject" maxLength={100} placeholder="e.g. CS201 · Data structures"/></label>
              <label>Marks (%) · optional<input type="number" name="marks" min="0" max="100"/></label>
            </>}
          </div>
        </>}
        {action==='GRADUATE'?<>
          {term.graduation_block && <p role="alert">{term.graduation_block}</p>}
          {term.earliest && <p>Earliest completion date · {term.earliest}</p>}
          <label>Award title<input name="award" required maxLength={150} placeholder="Full qualification title"/></label>
          <label>Completion date<input type="date" name="graduated" min={term.earliest && term.earliest>term.admitted?term.earliest:term.admitted} required/></label>
          <label><input type="checkbox" name="confirmed" required/> I have checked all semesters, subject results and required credits.</label>
        </>:action==='ALUMNI'?<label>After graduation<Dropdown name="alumni" defaultValue={p?.alumni}>
          {['Employed','Further study','Seeking work','Self-employed','Other'].map(s=><option key={s}>{s}</option>)}
        </Dropdown></label>:<label>Reason<input name="note" required maxLength={200}/></label>}
        <Button size="sm" type="submit" disabled={busy || (action==='RESUME' && outstanding) || (action==='GRADUATE' && !!term.graduation_block)}>{options[action]}</Button>
      </form>
    </details>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
