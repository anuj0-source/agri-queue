import { PanelSketch } from './PanelSketch';
import { StudentPortrait } from './StudentPortrait';
import {Dropdown} from './Dropdown';
import { useState, type ReactNode } from 'react';
import {
  ArrowRight, ChevronRight,
  CheckCircle2,
} from 'lucide-react';
import type { EnrolmentRecord, IntakeSummary } from '../types/api';
import { StatusBadge } from './StatusBadge';
import { MetricArt } from "./MetricArt";
import { CampusScene } from './CampusScene';

interface OverviewProps {
  courses: IntakeSummary[];
  students: EnrolmentRecord[];
  institutions?: number;
  reviews: { title: string; value: number; open: () => void }[];
  actions: ReactNode;
  onStudents: () => void;
  onHistory: (student: EnrolmentRecord) => void;
  onCourses: () => void;
  hero: { eyebrow: string; name: string };
}

const fmt = (n: number) => n.toLocaleString('en-IN');
const admissionDate = new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function Capacity({ courses, open }: { courses: IntakeSummary[]; open: () => void }) {
  const [year, setYear] = useState('');
  const years = [...new Set(courses.map(c => c.academic_year))].sort().reverse();
  const rows = courses.filter(c => !year || c.academic_year === year)
    .sort((a, b) => b.potential_excess - a.potential_excess || b.utilization_pct - a.utilization_pct);
  const count = (s: IntakeSummary['compliance_status']) => rows.filter(r => r.compliance_status === s).length;
  return <section className="vs-card dash-panel capacity">
    <div className="panel-title">
      <PanelSketch kind="capacity" />
      <div><h2>Course capacity</h2><p className="caption">Active enrolments against permitted seats</p></div>
      <Dropdown aria-label="Filter capacity by academic year" value={year} onChange={e => setYear(e.target.value)}>
        <option value="">All years</option>
        {years.map(y => <option key={y}>{y}</option>)}
      </Dropdown>
    </div>
    <div className="legend">
      <span className="lg-ok"><i />Within intake <b>{count('WITHIN_INTAKE')}</b></span>
      <span className="lg-near"><i />Near capacity <b>{count('NEAR_CAPACITY')}</b></span>
      <span className="lg-over"><i />Over intake <b>{count('EXCESS_WARNING')}</b></span>
    </div>
    <div className="bars">
      {rows.slice(0, 5).map((c, i) => {
        const state = c.potential_excess ? 'over' : c.compliance_status === 'NEAR_CAPACITY' ? 'near' : '';
        const scale = Math.max(c.total_permitted_seats, c.actual_enrolment, 1);
        const filled = Math.min(c.actual_enrolment, c.total_permitted_seats);
        return <div key={c.course_id} className="bar-row">
          <div className="bar-label">
            <span title={c.institution_name ? c.institution_name + ' · ' + c.branch : c.branch}>
              {c.course_name} · {c.branch}<small>{c.institution_name ? c.institution_name + ' · ' : ''}{c.academic_year}</small>
            </span>
            <b>{c.actual_enrolment}<em> / {c.total_permitted_seats}</em>
              <mark className={state}>{Math.round(c.utilization_pct)}%</mark>
              {c.potential_excess > 0 && <strong>{c.potential_excess} over</strong>}</b>
          </div>
          <div className="seat-meter" aria-hidden="true">
            <i className={state}
            style={{ width: filled / scale * 100 + '%', animationDelay: i * 70 + 'ms' }} />
            {c.potential_excess > 0 && <span style={{width: c.potential_excess / scale * 100 + '%'}} />}
          </div>
        </div>;
      })}
      {!rows.length && <p className="caption">No courses for this selection.</p>}
    </div>
    <button className="view-link" onClick={open}>View all courses <ArrowRight size={15} /></button>
  </section>;
}

export function Overview({ courses, students, institutions, reviews, actions, onStudents, onHistory, onCourses, hero }: OverviewProps) {
  const active = courses.reduce((sum, c) => sum + c.actual_enrolment, 0);
  const seats = courses.reduce((sum, c) => sum + c.total_permitted_seats, 0);
  const util = seats ? Math.round(active / seats * 100) : 0;
  const over = courses.filter(c => c.potential_excess > 0).length;
  const recent = [...students].sort((a, b) => b.admission_date.localeCompare(a.admission_date) || b.id - a.id).slice(0, 5);
  const openItems = reviews.reduce((s, r) => s + r.value, 0);
  const utilTone = util > 100 ? 'Over capacity' : util >= 85 ? 'Near capacity' : 'Healthy headroom';

  const metrics = [
    { label: 'Active enrolments', value: fmt(active), art: 'Users', tone: 'pine', note: `across ${fmt(courses.length)} course intakes` },
    { label: 'Permitted seats', value: fmt(seats), art: 'Armchair', tone: 'sand', note: `${fmt(Math.max(seats - active, 0))} seats still available` },
    institutions === undefined
      ? { label: 'Courses', value: fmt(courses.length), art: 'BookOpen', tone: 'slate', note: over ? `${over} over approved intake` : 'All within approved intake' }
      : { label: 'Institutions', value: fmt(institutions), art: 'Building2', tone: 'slate', note: 'registered on VIDYA-SETU' },
    { label: 'Seat utilisation', value: seats ? util + '%' : '—', art: 'Gauge', tone: util > 100 ? 'clay' : 'plum', note: utilTone, bar: Math.min(util, 100) },
  ];
  const displayName = hero.name.replace(/\s*\([^)]*\)\s*$/, '').trim();
  const today = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format();

  return <div className="overview">
    <section className="welcome">
      <CampusScene />
      <div className="welcome-text">
        <div className="welcome-date">{today}</div>
        <h1>{greeting()}, <span>{displayName}</span></h1>
        <p>{hero.eyebrow}</p>
        <div className="welcome-actions">
          {actions}
          {openItems > 0 && <button className="welcome-review" onClick={() => {
            const panel = document.getElementById('review-priorities');
            panel?.focus({preventScroll:true});
            panel?.scrollIntoView({block:'center'});
          }}>{fmt(openItems)} {openItems === 1 ? 'item' : 'items'} to review <ArrowRight size={15}/></button>}
        </div>
      </div>
    </section>

    <div className="kpis">
      {metrics.map(({ label, value, art, tone, note, bar }, i) => <div key={label} className={'vs-card kpi kpi-' + tone} style={{ animationDelay: i * 60 + 'ms' }}>
        <div className="kpi-top"><span>{label}</span><MetricArt kind={art} utilisation={util}/></div>
        <strong>{value}</strong>
        {bar !== undefined && <div className="kpi-bar"><i style={{ width: bar + '%' }} /></div>}
        <small>{note}</small>
      </div>)}
    </div>

    <div className="overview-grid">
      <Capacity courses={courses} open={onCourses} />
      <section id="review-priorities" tabIndex={-1} className="vs-card dash-panel priorities">
        <div className="panel-title"><PanelSketch kind="reviews" /><div><h2>Needs attention</h2><p className="caption">{openItems ? 'Review queue' : 'No pending reviews'}</p></div>
          <span className={'pill ' + (openItems ? 'pill-warn' : 'pill-ok')}>{openItems ? `${openItems} open` : 'All clear'}</span></div>
        <div className="review-list">
          {[...reviews].sort((a,b) => b.value - a.value).map(item => <button key={item.title} onClick={item.open} className={item.value ? 'has-items' : ''}>
            <b>{item.value ? item.value : <CheckCircle2 aria-label="Clear" size={19} />}</b>
            <span>{item.title}{item.value > 0 && <small>Review now <ArrowRight size={14} /></small>}</span>
            {!item.value && <ChevronRight size={16} />}
          </button>)}
        </div>
      </section>
    </div>

    <section className="vs-card recent">
      <div className="panel-title"><PanelSketch kind="register" /><div><h2>Recent admissions</h2><p className="caption">Select a student to view their history</p></div>
        <button className="view-link" onClick={onStudents}>All students <ArrowRight size={15} /></button>
      </div>
      {recent.map(s => <button key={s.id} className="recent-entry" onClick={() => onHistory(s)}>
        <span className="recent-face"><StudentPortrait index={s.student_identity_id} gender={s.gender??null}/></span>
        <span>{s.full_name}<small>{s.institution_student_id} · APAAR {s.masked_apaar}</small></span>
        <span>{s.course_name} · {s.branch}<small>{institutions === undefined ? s.academic_year : s.institution_name}</small></span>
        <time dateTime={s.admission_date}>{admissionDate.format(new Date(s.admission_date))}</time>
        <StatusBadge status={s.enrolment_status} /><ChevronRight size={16} />
      </button>)}
      {!recent.length && <p className="caption p-5">Admissions will appear here when students are added.</p>}
    </section>
  </div>;
}
