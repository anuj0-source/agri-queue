import {useState} from 'react';
import {ArrowLeft, ArrowRight, BookOpen, CalendarDays, Check, Flag, GraduationCap, Route} from 'lucide-react';
import type {Term} from './Timeline';
import './semesterJourney.css';

const labels:Record<string,string> = {
  SEMESTER_ADVANCED:'Scheduled promotion', BATCH_PROMOTION:'Semester promotion',
  SEMESTER_RESULTS_IMPORTED:'Results published', ACADEMIC_REPEAT:'Repeat term assigned',
  ACADEMIC_RESUME:'Progression resumed', ACADEMIC_BACKLOG:'Academic hold placed',
  ACADEMIC_REVOKE:'Certificate revoked', ACADEMIC_ALUMNI:'Alumni status updated',
  TRANSFER_IN:'Joined by transfer', TRANSFER_ACCEPTED:'Transfer accepted',
  CREDIT_ADDED:'Subject result added', CREDIT_UPDATED:'Subject result revised',
  CREDIT_REMOVED:'Result withdrawn', BACKLOG_OPENED:'Result backlog opened',
  BACKLOG_CLEARED:'Result backlog cleared', ACADEMIC_GRADUATE:'Graduation recorded',
  ENROLMENT_CREATED:'Admission recorded',
};
const dateLabel=(s:string)=>new Date(s.slice(0,10)+'T00:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});

type Milestone={date:string;semester?:number;title:string;kind?:'award'|'alert'|'clear'};

function milestones(t:Term){
  const admission=t.events.find(e=>e.action==='ENROLMENT_CREATED');
  const list:Milestone[]=[{date:t.admitted,semester:admission?.semester,
    title:t.admission_category==='TRANSFER'?'Transfer admission':'Admitted'}];
  for(const e of [...t.events].reverse()){
    if(['ENROLMENT_CREATED','ACADEMIC_PDF_DOWNLOADED','SUBJECT_CLEARED'].includes(e.action))continue;
    if(e.action==='ACADEMIC_GRADUATE'&&t.progress?.graduated&&e.date===t.progress.graduated)continue;
    const title=labels[e.action]??e.action.toLowerCase().replaceAll('_',' ').replace(/^./,a=>a.toUpperCase());
    list.push({date:e.date,semester:e.semester,title:[title,e.subject,e.status?.replaceAll('_',' ')].filter(Boolean).join(' · '),
      kind:e.action==='BACKLOG_OPENED'?'alert':e.action==='BACKLOG_CLEARED'?'clear':undefined});
  }
  for(const s of t.subjects){
    list.push({date:s.recorded,semester:s.semester,title:'Backlog · '+s.subject,kind:'alert'});
    if(s.cleared)list.push({date:s.cleared,semester:s.semester,title:'Cleared · '+s.subject,kind:'clear'});
  }
  if(t.progress?.graduated)list.push({date:t.progress.graduated,semester:t.semester,title:'Graduated · '+t.progress.award,kind:'award'});
  return list.sort((a,b)=>a.date.localeCompare(b.date));
}

export function SemesterJourney({term:t}:{term:Term}){
  const [chosen,choose]=useState<number>();
  const [all,showAll]=useState(false);
  const history=milestones(t);
  const last=Math.max(t.semester,...t.credits.terms.map(x=>x.semester),...history.map(x=>x.semester||0));
  const active=Math.min(chosen??t.semester,last);
  const grades=t.credits.terms.find(x=>x.semester===active);
  const entries=t.credits.entries.filter(x=>x.semester===active);
  const visible=all?history:history.filter(x=>x.semester===active);
  const pick=(n:number)=>{choose(n===t.semester?undefined:n);showAll(false)};
  return <section className="semester-journey" aria-label={'Semester timeline for '+t.course}>
    <div className="journey-intro">
      <div><CalendarDays size={15}/> Admitted {dateLabel(t.admitted)}</div>
      <div>Year {t.year} · Semester {t.semester}{t.final_semester&&' of '+t.final_semester}</div>
      <strong>CGPA {t.credits.gpa?.toFixed(2)??'—'}</strong>
    </div>
    <div className="journey-map">
      <div className="journey-tools">
        <h4><Route size={17}/> Semester timeline</h4>
        <button type="button" aria-pressed={all} onClick={()=>showAll(!all)}>{all?'View semester':'All milestones'}</button>
      </div>
      <div className="journey-stops" role="group" aria-label="Select semester">
        {Array.from({length:last},(_,i)=>{
          const n=i+1;
          const score=t.credits.terms.find(r=>r.semester===n);
          const pending=t.subjects.some(b=>b.semester===n&&!b.cleared)||t.grade_backlogs.some(g=>g.semester===n);
          return <button type="button" key={n} aria-pressed={!all&&active===n} aria-label={'Semester '+n+(pending?', backlog':'')}
            aria-current={t.status==='ACTIVE'&&n===t.semester?'step':undefined} onClick={()=>pick(n)}>
            <b>{n}</b>
            <span>{score?'SGPA '+score.gpa?.toFixed(2):'Sem '+n}</span>
            {pending&&<em>Backlog</em>}
          </button>
        })}
      </div>
      <div className="journey-paper">
        <div className="journey-tools">
          <strong aria-live="polite">{all?'All milestones':('Year '+Math.ceil(active/2)+' · Semester '+active)}
            {!all&&active===t.semester&&t.status==='ACTIVE'&&<small>Current</small>}
          </strong>
          {!all&&last>1&&<div>
            <button type="button" aria-label="Previous semester" disabled={active<=1} onClick={()=>pick(active-1)}><ArrowLeft size={16}/></button>
            <button type="button" aria-label="Next semester" disabled={active>=last} onClick={()=>pick(active+1)}><ArrowRight size={16}/></button>
          </div>}
        </div>
        {!all&&(grades?<div>
          <dl className="journey-results">
            <div><dt>SGPA</dt><dd>{grades.gpa?.toFixed(2)}</dd></div>
            <div><dt>CGPA to date</dt><dd>{grades.cumulative.toFixed(2)}</dd></div>
            <div><dt>Credits earned</dt><dd>{grades.earned} / {grades.attempted}</dd></div>
          </dl>
          {entries.map(g=><div key={g.id} className="journey-grade" data-fail={g.points<4}>
            <span>{g.code} · {g.title}{g.transferred&&' (transferred)'}</span>
            <span>{g.marks!==null&&g.marks+'/'+g.max_marks+' marks · '}{g.points}/10 points</span>
            <strong>{g.points<4?'Fail':'Pass'}</strong>
          </div>)}
        </div>:<p className="journey-empty"><BookOpen size={17}/>No published results for this semester.</p>)}
        {visible.length>0&&<ol className="journey-events">
          {visible.map((e,i)=><li key={i} data-kind={e.kind}>
            <i>{e.kind==='award'?<GraduationCap size={15}/>:e.kind==='clear'?<Check size={13}/>:<Flag size={12}/>}</i>
            <div><time dateTime={e.date}>{dateLabel(e.date)}</time>{all&&e.semester&&' · Sem '+e.semester}<p>{e.title}</p></div>
          </li>)}
        </ol>}
      </div>
    </div>
  </section>;
}
