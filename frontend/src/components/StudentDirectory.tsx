import {Dropdown} from './Dropdown';
import {StudentPortrait} from './StudentPortrait';
import {MetricArt} from './MetricArt';
import './studentList.css';
import {apiRequest} from '../api/client';
import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, Rows2, Rows3, ChevronLeft, ChevronRight, History, Search } from 'lucide-react';
import type { EnrolmentRecord, Institution } from '../types/api';
import { ActionButton } from './ActionButton';
import { StatusBadge } from './StatusBadge';

interface DirectoryProps {
  revision: EnrolmentRecord[];
  courseId?: number;
  institutionId?:number;
  history: (student: EnrolmentRecord) => void;
  actions?: (student: EnrolmentRecord) => ReactNode;
  activeOnly?: boolean;
  toolbar?: ReactNode;
  children?: ReactNode;
}

const pageSize = 12;

export function StudentDirectory({ revision, courseId, institutionId, history, actions, toolbar, children, activeOnly }: DirectoryProps) {
  const [compact,setCompact]=useState(()=>localStorage.getItem('student-density')==='compact');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(0);
  const [matches,setMatches]=useState<EnrolmentRecord[]>([]);
  const [total,setTotal]=useState(0);
  const [error,fail]=useState('');
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    const controller=new AbortController();
    const params=new URLSearchParams({page:String(page+1),page_size:String(pageSize)});
    if(courseId)params.set('course_id',String(courseId));
    if(institutionId)params.set('institution_id',String(institutionId));
    if(search.trim())params.set('search',search.trim());
    if(filter||activeOnly)params.set('enrolment_status',activeOnly?'ACTIVE':filter);
    const timer=setTimeout(()=>{
      setLoading(true);
      apiRequest<EnrolmentRecord[]>('/enrolments?'+params,{signal:controller.signal}).then(result=>{
        if(controller.signal.aborted)return;
        const count=Number(result.meta.total);
        if(page && page*pageSize>=count)setPage(Math.max(0,Math.ceil(count/pageSize)-1));
        setMatches(result.data);setTotal(count);fail('');
      }).catch(e=>{if(!controller.signal.aborted)fail(e.message);})
        .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    },search?200:0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[page,filter,search,courseId,institutionId,activeOnly,revision]);
  const last=Math.max(0,Math.ceil(total/pageSize)-1);
  const start=page*pageSize;
  return <section className="directory student-directory">
    <div className="directory-tools">
      <div className="search-box">
        <Search size={16}/>
        <input type="search" aria-label="Search students" placeholder="Search students, ID or course" value={search}
          onChange={event=>{setSearch(event.target.value);setPage(0);}}/>
      </div>
      {!activeOnly && <Dropdown aria-label="Filter by status" value={filter} onChange={event=>{setFilter(event.target.value);setPage(0);}}>
        <option value="">All statuses</option>
        <option value="ACTIVE">Active</option>
        <option value="REVIEW">Needs review</option>
        <option value="COMPLETED">Completed</option>
        <option value="SUSPENDED">Suspended</option>
        <option value="WITHDRAWN">Withdrawn</option>
        <option value="TRANSFERRED">Transferred</option>
        <option value="REMOVED">Removed</option>
      </Dropdown>}
      {toolbar}
    </div>
    {children}
    <div className={'student-list'+(actions?' managed':'')+(compact?' dense':'')}>
      <header className="list-heading">
        <h2 aria-live="polite">{loading?'Finding records…':error?'Student records':total.toLocaleString('en-IN')+(total===1?' enrolment':' enrolments')}</h2>
        <div role="group" aria-label="List layout">
          {[false,true].map(dense=><button type="button" key={String(dense)} aria-pressed={compact===dense}
            onClick={()=>{setCompact(dense);localStorage.setItem('student-density',dense?'compact':'illustrated')}}>
            {dense?<Rows3 size={15}/>:<Rows2 size={15}/>}{dense?'Compact':'Illustrated'}
          </button>)}
        </div>
      </header>
      {matches.map((s,index)=>
        <article key={s.id} className={'student-pass ink-'+s.student_identity_id%6}
          style={{animationDelay:Math.min(index,6)*42+'ms'}}>
          <div className="pass-main">
            <div className="pass-person">
              <span className="pass-picture"><StudentPortrait index={s.student_identity_id} gender={s.gender??null}/></span>
              <div>
                <strong>{s.full_name}</strong>
                <small>{s.institution_student_id}</small>
                <small>APAAR {s.masked_apaar}</small>
              </div>
            </div>
            <div className="pass-course">
              <strong>{s.course_name} · {s.branch}</strong>
              <small>{s.academic_year} · Year {s.study_year} · Sem {s.current_semester}</small>
              {!actions&&!institutionId&&<small>{s.institution_name}</small>}
            </div>
            <div className="pass-status">
              <StatusBadge status={s.enrolment_status}/>
              {s.validation_status !== 'VALID' && <small>{s.validation_status.replace(/^WARNING_/,'').replaceAll('_',' ').toLowerCase()}</small>}
            </div>
            <div className="pass-tools">
              <ActionButton variant="ghost" size="xs" icon={<History size={14}/>} onClick={()=>history(s)}>History</ActionButton>
              {actions?.(s)}
            </div>
          </div>
          <details className="pass-details">
            <summary title="Admission details" aria-label={'Admission details for '+s.full_name}><ChevronDown size={15}/><span>Details</span></summary>
            <dl>
              <div><dt>Date of birth</dt><dd>{s.dob}</dd></div>
              <div><dt>Admitted</dt><dd>{s.admission_date}</dd></div>
              <div><dt>Seat type</dt><dd>{s.seat_category.replaceAll('_',' ').toLowerCase()}</dd></div>
              <div><dt>Admission category</dt><dd>{s.admission_category.replaceAll('_',' ')}</dd></div>
            </dl>
          </details>
        </article>)}
      {error && <p role="alert">{error}</p>}
      {!error && !matches.length && <p className="p-8 text-center text-sm text-slate-600">{loading?'Loading records…':'No matching enrolments.'}</p>}
      {matches.length>0 && <footer className="directory-footer">
        <span aria-live="polite">{start+1}–{Math.min(start+pageSize,total)} of {total} records</span>
        <button aria-label="Previous page" disabled={start===0} onClick={()=>setPage(Math.max(0,Math.min(page,last)-1))}><ChevronLeft size={17}/></button>
        <button aria-label="Next page" disabled={page>=last} onClick={()=>setPage(page+1)}><ChevronRight size={17}/></button>
      </footer>}
    </div>
  </section>;
}

type CollegeProps = Pick<DirectoryProps,'revision'|'history'> & {institutions: Institution[]};

export function CollegeDirectory({institutions, revision, history}: CollegeProps) {
  const [collegeId, selectCollege] = useState<number>();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const college = institutions.find(i => i.id === collegeId);

  if (college) return <div className="directory">
    <div className="college-context">
      <div>
        <h2>{college.name}</h2>
        <small>{college.aicte_code} · {college.district}, {college.state}</small>
      </div>
      <ActionButton variant="outline" icon={<ChevronLeft size={15}/>} onClick={()=>selectCollege(undefined)}>
        Change college
      </ActionButton>
    </div>
    <StudentDirectory key={college.id} institutionId={college.id} revision={revision} history={history}/>
  </div>;

  const term = query.trim().toLowerCase();
  const matches = institutions.filter(i =>
    [i.name, i.aicte_code, i.district, i.state].join(' ').toLowerCase().includes(term));
  const start = Math.min(page, Math.max(0, Math.ceil(matches.length/pageSize)-1))*pageSize;
  return <section className="directory" aria-label="Choose a college">
    <div className="college-context directory-tools">
      <h2>Select a college</h2>
      <div className="search-box">
        <Search size={16}/>
        <input type="search" aria-label="Search colleges" placeholder="College name, code or location"
          value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/>
      </div>
    </div>
    <div className="campus-options">
      {matches.slice(start,start+pageSize).map((i,index)=>
        <button style={{animationDelay:Math.min(index,6)*42+'ms'}} className="college-choice" key={i.id} onClick={()=>selectCollege(i.id)}>
          <span className="college-icon"><MetricArt kind="Building2" utilisation={0}/></span>
          <span className="college-name">
            <strong>{i.name}</strong>
            <small>{i.aicte_code} · {i.district}, {i.state}</small>
          </span>
          {i.approval_status!=='APPROVED' && <StatusBadge status={i.approval_status}/>}
          <span className="college-count">{i.active_enrolments?.toLocaleString('en-IN')} active enrolments</span>
          <ChevronRight size={17} aria-hidden="true"/>
        </button>)}
      {!matches.length && <p className="p-8 text-center text-sm text-slate-600">
        {term?'No colleges match your search.':'No colleges registered yet.'}
      </p>}
      {matches.length>pageSize && <footer className="directory-footer">
        <span aria-live="polite">{start+1}–{Math.min(start+pageSize,matches.length)} of {matches.length} colleges</span>
        <button aria-label="Previous colleges" disabled={!start} onClick={()=>setPage(start/pageSize-1)}><ChevronLeft size={17}/></button>
        <button aria-label="Next colleges" disabled={start+pageSize>=matches.length} onClick={()=>setPage(start/pageSize+1)}><ChevronRight size={17}/></button>
      </footer>}
    </div>
  </section>;
}
