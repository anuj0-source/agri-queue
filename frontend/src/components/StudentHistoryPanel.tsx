import { IssueCode, Records } from './Workflows';
import { Timeline } from './Timeline';
import { useContext, useEffect, useRef, useState } from 'react';
import { BookOpen, Files, Fingerprint, KeyRound, X, History } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { AuditEventItem, EnrolmentRecord } from '../types/api';
import { StatusBadge } from './StatusBadge';

import {ToastHost} from './toastStore';
import {StudentPortrait} from './StudentPortrait';
import './studentHistory.css';

export function StudentHistoryPanel({
  student, institution,
  onClose,
}: {
  student: EnrolmentRecord; institution?:boolean;
  onClose: () => void;
}) {
  const [auditEvents, setAuditEvents] = useState<AuditEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const toastHost = useContext(ToastHost);
  const dialog=useRef<HTMLDialogElement>(null);
  const body=useRef<HTMLDivElement>(null);
  const [page,setPage]=useState('Academic');
  const activation=institution&&['ACTIVE','COMPLETED'].includes(student.enrolment_status);
  const pages=[
    {label:'Academic',Icon:BookOpen},{label:'Documents',Icon:Files},
    ...(activation?[{label:'Activation',Icon:KeyRound}]:[]),
    {label:'Audit',Icon:Fingerprint}
  ];
  useEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[]);

  useEffect(() => {
    if(page!=='Audit')return;
    let cancelled = false;
    apiRequest<AuditEventItem[]>(
      `/analytics/audit-events?entity_type=ENROLMENT&entity_id=${student.id}&limit=20`
    ).then(ae => {
        if (!cancelled) {
          setAuditEvents(ae.data);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load audit history.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [student.id, page]);

  return <dialog className="student-history" ref={dialog} aria-label={'Student history for '+student.full_name}
    onCancel={e=>{if(e.target===e.currentTarget)onClose()}} onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
    <div className="history-sheet">
      <div ref={toastHost}/>
      <header className="history-cover">
        <div className="history-portrait"><StudentPortrait index={student.student_identity_id} gender={student.gender??null}/></div>
        <div className="history-name">
          <span>Student history</span>
          <h2>{student.full_name}</h2>
          <p><span>Roll ID <b>{student.institution_student_id}</b></span><span>APAAR <b>{student.masked_apaar}</b></span></p>
        </div>
        <svg className="history-flight" viewBox="0 0 200 100" fill="none" stroke="#20554c" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
          <path strokeDasharray="4 6" d="M4 79C49 91 88 24 57 30S52 108 129 47"/>
          <g><path d="M117 31L186 10L150 70L142 48Z" fill="#fffbee"/>
            <path d="M142 48L186 10L133 41L129 61L145 56Z" fill="#ffb469"/>
            <path d="M129 61L142 48L145 56Z" fill="#e0884f"/></g>
          <path d="M91 8q0 10-10 10q10 0 10 10q0-10 10-10q-10 0-10-10ZM170 66q0 9-9 9q9 0 9 9q0-9 9-9q-9 0-9-9Z" fill="#ffca62"/>
        </svg>
        <button type="button" aria-label="Close timeline dialog" onClick={onClose}><X size={18}/></button>
      </header>
      <nav aria-label="Student history sections" className="history-nav">
        {pages.map(({label,Icon})=><button type="button" key={label} aria-pressed={page===label}
          onClick={()=>{if(label==='Audit'&&page!==label){setLoading(true);setError(null)} setPage(label);body.current?.scrollTo(0,0)}}><Icon size={17}/>{label}</button>)}
      </nav>
      <div ref={body} className="history-body">
        <div hidden={page!=='Academic'}>
          <Timeline manage={institution} identity={student.student_identity_id} selected={student.id}/>
        </div>
        <div hidden={page!=='Documents'}>
          <Records expanded sid={student.student_identity_id} student={institution?student:undefined}/>
        </div>
        {activation&&page==='Activation'&&<div><IssueCode expanded eid={student.id}/></div>}
        {page==='Audit'&&<div>
          <h3>Audit events</h3>
          {error?<p role="alert">{error}</p>:loading?<p>Loading events…</p>:!auditEvents.length?<p>No audit events found for this record.</p>:
            <ol className="history-log">{auditEvents.map(ev=><li key={ev.sequence_no}>
              <History size={16}/>
              <div><strong>{ev.action.toLowerCase().replaceAll('_',' ')}</strong><StatusBadge status={ev.actor_role}/></div>
              <p>{ev.reason}</p>
              <small>#{ev.sequence_no} · {new Date(ev.created_at).toLocaleString('en-IN')} · Hash {ev.event_hash.slice(0,18)}…</small>
            </li>)}</ol>}
        </div>}
      </div>
    </div>
  </dialog>;
}
