import { useState, type ReactNode } from 'react';
import { ArrowRight, ChevronRight, BookOpen, Users, Building2, ClipboardList, Armchair } from 'lucide-react';
import type { EnrolmentRecord, IntakeSummary } from '../types/api';
import { StatusBadge } from './StatusBadge';

interface OverviewProps {
  courses: IntakeSummary[];
  students: EnrolmentRecord[];
  institutions?: number;
  reviews: { title: string; value: number; open: () => void }[];
  actions: ReactNode;
  onStudents: () => void;
  onHistory: (student: EnrolmentRecord) => void;
  onCourses: () => void;
}

function Capacity({courses, open}: {courses: IntakeSummary[]; open: () => void}) {
  const [year,setYear] = useState('');
  const years = [...new Set(courses.map(c=>c.academic_year))].sort().reverse();
  const rows = courses.filter(c=>!year || c.academic_year === year)
    .sort((a,b)=>b.potential_excess-a.potential_excess || b.utilization_pct-a.utilization_pct);
  return <section className="vs-card capacity">
    <div className="panel-title">
      <h2>Course capacity</h2>
      <select aria-label="Filter capacity by academic year" value={year} onChange={e=>setYear(e.target.value)}>
        <option value="">All years</option>
        {years.map(y=><option key={y}>{y}</option>)}
      </select>
    </div>
    <p className="caption">Active enrolments out of permitted seats</p>
    <div className="bars">
      {rows.slice(0,4).map(c=><div key={c.course_id} className="bar-row">
        <div className="bar-label">
          <span title={c.institution_name ? c.institution_name + " · " + c.branch : c.branch}>{c.course_name} · {c.branch} <small>{c.aicte_code} {c.academic_year}</small></span>
          <b>{c.actual_enrolment} <em>/ {c.total_permitted_seats}</em></b>
        </div>
        <div className="track"><i className={c.potential_excess ? 'over' : ''} style={{width:Math.min(c.utilization_pct,100)+'%'}} /></div>
      </div>)}
      {!rows.length && <p className="caption">No courses for this selection.</p>}
    </div>
    <button className="view-link" onClick={open}>View all courses <ArrowRight size={15}/></button>
  </section>;
}

export function Overview({ courses, students, institutions, reviews, actions, onStudents, onHistory, onCourses }: OverviewProps) {
  const active = courses.reduce((sum,c)=>sum+c.actual_enrolment,0);
  const seats = courses.reduce((sum,c)=>sum+c.total_permitted_seats,0);
  const recent = [...students].sort((a,b)=>b.admission_date.localeCompare(a.admission_date) || b.id-a.id).slice(0,5);
  const metrics = [
    {label:'Active enrolments',value:active,Icon:Users},
    {label:'Permitted seats',value:seats,Icon:Armchair},
    institutions === undefined ? {label:'Courses',value:courses.length,Icon:BookOpen}
      : {label:'Institutions',value:institutions,Icon:Building2},
    {label:'Seat utilisation',value:seats ? Math.round(active/seats*100)+'%' : '—',Icon:ClipboardList},
  ];
  return <div className="overview">
    <div className="vs-card metrics">
      {metrics.map(({label,value,Icon})=><div key={label}><span><Icon size={16}/>{label}</span>
        <strong>{value.toLocaleString('en-IN')}</strong></div>)}
    </div>
    <div className="overview-grid">
      <Capacity courses={courses} open={onCourses}/>
      <section className="vs-card priorities">
        <h2>Needs attention</h2>
        <div className="review-list">
          {reviews.map(item=><button key={item.title} onClick={item.open}>
            <b className={item.value ? 'has-items' : ''}>{item.value}</b>
            {item.title}<ChevronRight size={16}/>
          </button>)}
        </div>
        <div className="overview-actions">{actions}</div>
      </section>
    </div>
    <section className="vs-card recent">
      <div className="panel-title"><h2>Recent admissions</h2>
        <button className="view-link" onClick={onStudents}>All students <ArrowRight size={15}/></button>
      </div>
      {recent.map(s=><button key={s.id} className="recent-entry" onClick={()=>onHistory(s)}>
        <span className="monogram">{s.full_name.split(' ').map(n=>n[0]).slice(0,2).join('')}</span>
        <span>{s.full_name}<small>{s.institution_student_id}</small></span>
        <span>{s.course_name} · {s.branch}<small>{institutions === undefined ? s.academic_year : s.institution_name}</small></span>
        <StatusBadge status={s.enrolment_status} /><ChevronRight size={16}/>
      </button>)}
      {!recent.length && <p className="caption p-5">Admissions will appear here when students are added.</p>}
    </section>
  </div>;
}
