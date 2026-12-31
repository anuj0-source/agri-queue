import { useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, History, Search } from 'lucide-react';
import type { EnrolmentRecord } from '../types/api';
import { ActionButton } from './ActionButton';
import { StatusBadge } from './StatusBadge';

interface DirectoryProps {
  students: EnrolmentRecord[];
  history: (student: EnrolmentRecord) => void;
  actions?: (student: EnrolmentRecord) => ReactNode;
  activeOnly?: boolean;
  toolbar?: ReactNode;
  children?: ReactNode;
}

const pageSize = 12;

export function StudentDirectory({ students, history, actions, toolbar, children, activeOnly }: DirectoryProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(0);
  const query = search.toLowerCase().trim();
  const matches = students.filter(s => {
    if (filter === 'REVIEW') {
      if (s.enrolment_status !== 'PENDING_REVIEW' && s.validation_status !== 'REVIEW_REQUIRED') return false;
    } else if (filter && filter !== s.enrolment_status) return false;
    return !query || [s.full_name, s.institution_student_id, s.masked_apaar, s.institution_name, s.branch, s.course_name, s.academic_year]
      .some(value => value.toLowerCase().includes(query));
  });
  const last = Math.max(0, Math.ceil(matches.length / pageSize)-1);
  const start = Math.min(page,last) * pageSize;
  return <section className="directory">
    <div className="directory-tools">
      <div className="search-box">
        <Search size={16}/>
        <input type="search" aria-label="Search students" placeholder="Search students, ID or course" value={search}
          onChange={event=>{setSearch(event.target.value);setPage(0);}}/>
      </div>
      {!activeOnly && <select aria-label="Filter by status" value={filter} onChange={event=>{setFilter(event.target.value);setPage(0);}}>
        <option value="">All statuses</option>
        <option value="ACTIVE">Active</option>
        <option value="REVIEW">Needs review</option>
        <option value="COMPLETED">Completed</option>
        <option value="SUSPENDED">Suspended</option>
        <option value="WITHDRAWN">Withdrawn</option>
        <option value="REMOVED">Removed</option>
      </select>}
      {toolbar}
    </div>
    {children}
    <div className="vs-card">
      <div className="record record-heading" aria-hidden="true">
        <span>Student</span><span>Course &amp; year</span><span>Status</span><span>Actions</span>
      </div>
      {matches.slice(start,start+pageSize).map(s=>
        <article key={s.id} className="record">
          <div><strong>{s.full_name}</strong><small>{s.institution_student_id} · {s.masked_apaar}</small><small>DOB {s.dob}</small></div>
          <div>{s.course_name} · {s.branch}
            <small>{s.academic_year} · Year {s.study_year} · Sem {s.current_semester}</small>
            <small>{actions ? s.seat_category + ' · ' + s.admission_category : s.institution_name}</small>
          </div>
          <div className="record-status"><StatusBadge status={s.enrolment_status}/>
            {s.validation_status !== 'VALID' && <small>{s.validation_status.replaceAll('_',' ').toLowerCase()}</small>}
          </div>
          <div className="record-actions">
            <ActionButton variant="ghost" size="xs" icon={<History size={14}/>} onClick={()=>history(s)}>History</ActionButton>
            {actions?.(s)}
          </div>
        </article>)}
      {!matches.length && <p className="p-8 text-center text-sm text-slate-600">{students.length?'No students match these filters.':'No students enrolled yet.'}</p>}
      {matches.length>0 && <footer className="directory-footer">
        <span aria-live="polite">{start+1}–{Math.min(start+pageSize,matches.length)} of {matches.length} records</span>
        <button aria-label="Previous page" disabled={start===0} onClick={()=>setPage(Math.min(page,last)-1)}><ChevronLeft size={17}/></button>
        <button aria-label="Next page" disabled={page>=last} onClick={()=>setPage(page+1)}><ChevronRight size={17}/></button>
      </footer>}
    </div>
  </section>;
}
