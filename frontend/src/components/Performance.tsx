import {useEffect,useState} from 'react';
import {apiRequest} from '../api/client';
import type {IntakeSummary} from '../types/api';
import {Dropdown} from './Dropdown';
import {PanelSketch} from './PanelSketch';

type Stats={
  trend:{semester:number;students:number;sgpa:number;cgpa:number;failed:number}[];
  subjects:{semester:number;code:string;title:string;attempts:number;failed:number;average:number}[];
};

export function Performance({courses}:{courses:IntakeSummary[]}){
  const [selected,select]=useState(0);
  const [stats,set]=useState<Stats>();
  const [error,fail]=useState('');
  const id=selected||courses[0]?.course_id;
  useEffect(()=>{
    if(!id)return;
    const controller=new AbortController();
    apiRequest<Stats>('/semester-results/performance/'+id+'/summary',{signal:controller.signal})
      .then(res=>set(res.data)).catch(e=>{if(!controller.signal.aborted)fail(e.message)});
    return ()=>controller.abort();
  },[id]);
  return <section className="vs-card p-5 space-y-4 text-sm min-w-0">
    <div className="flex gap-3 items-center"><PanelSketch kind="capacity"/><div>
      <h2>Academic performance</h2><p>Published results for active and completed enrolments</p>
    </div></div>
    {id?<Dropdown aria-label="Performance cohort" value={id} onChange={event=>{set(undefined);fail('');select(Number(event.target.value))}}>
      {courses.map(c=><option value={c.course_id} key={c.course_id}>{[c.institution_name,c.course_name,c.branch,c.academic_year].filter(Boolean).join(' · ')}</option>)}
    </Dropdown>:<p>No courses available.</p>}
    {error&&<p role="alert">{error}</p>}
    {stats&&(!stats.trend.length?<p>No published results yet.</p>:<>
      <p>Semester averages include students with recorded results that term. CGPA includes prior terms.</p>
      {stats.trend.map(t=><div key={t.semester} className="rounded-xl border border-stone-200 p-4 space-y-2">
        <div className="flex flex-wrap justify-between gap-2"><strong>Semester {t.semester} · {t.students} students</strong>
          <span>{t.failed} with failed subjects · {Math.round(100*(1-t.failed/t.students))}% passed all recorded subjects</span></div>
        {[t.sgpa,t.cgpa].map((value,i)=><div key={i} className="flex gap-3 items-center">
          <span>{i?'CGPA':'SGPA'}</span>
          <div className="grow bg-stone-100 rounded-full h-2"><div className={'h-2 rounded-full '+(i?'bg-amber-500':'bg-emerald-700')} style={{width:value*10+'%'}}/></div>
          <strong>{value.toFixed(2)}</strong>
        </div>)}
      </div>)}
      <div className="overflow-auto"><table className="w-full text-left"><thead><tr>
        {['Semester','Subject','Average points','Failed / graded','Failure rate'].map(h=><th key={h} className="p-3">{h}</th>)}
      </tr></thead><tbody>{stats.subjects.map(r=><tr key={r.semester+'-'+r.code} className="border-b border-stone-200">
        <td>{r.semester}</td><td>{r.code} · {r.title}</td><td>{r.average.toFixed(2)}</td><td>{r.failed} / {r.attempts}</td>
        <td>{(100*r.failed/r.attempts).toFixed(1)}%</td></tr>)}</tbody></table></div>
    </>)}
  </section>
}
