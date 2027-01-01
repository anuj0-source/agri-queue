import {Dropdown} from './Dropdown';
import {useState,useEffect} from 'react';
import {apiRequest} from '../api/client';
import {ActionButton as Button} from './ActionButton';
import {useConfirmation} from './useConfirmation';
import {toast} from './toastStore';

import type {StudentWalletData} from '../types/api';
import type {Ledger} from './Credits';

type Transfer={id:number;source:number;side:string;state:string;name:string;reason:string;decision:string;
  semester:number;origin:string;destination:string;programme:string;year:string;credits:Ledger};
type Option={id:number;name:string};

function Request({source,send,busy}:{source:number;send:(data:object)=>void;busy:boolean}){
  const [options,set]=useState<Option[]>();
  const [error,fail]=useState('');
  useEffect(()=>{
    apiRequest<Option[]>('/transfer-options/'+source).then(r=>set(r.data)).catch(e=>fail(e.message));
  },[source]);
  if(error)return <p role="alert">{error}</p>;
  if(!options)return <p>Checking destinations…</p>;
  if(!options.length)return <p>No other approved institution offers this programme at the same degree level for your admission year.</p>;
  return <form onSubmit={e=>{
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    send({source,destination:Number(form.get('destination')),reason:form.get('reason'),consent:form.has('consent')});
  }}>
    <label>Destination<Dropdown name="destination" required defaultValue="">
      <option disabled value="">Choose a course</option>
      {options.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
    </Dropdown></label>
    <label>Reason<textarea name="reason" minLength={3} maxLength={400} required/></label>
    <label><input type="checkbox" name="consent" required/> I agree to share my admission details, reason and grades with the institutions and AICTE and move my enrolment and credits if accepted.</label>
    <Button type="submit" variant="primary" disabled={busy}>Request transfer</Button>
  </form>;
}

export function Transfers({role}:{role:string}){
  const [data,set]=useState<Transfer[]>();
  const [records,setRecords]=useState<StudentWalletData['enrolments']>([]);
  const [source,select]=useState(0);
  const [revision,refresh]=useState(0);
  const [error,fail]=useState('');
  const [busy,lock]=useState(false);
  const {ask,confirmation}=useConfirmation();
  const student=role==='STUDENT';
  useEffect(()=>{
    const update=()=>refresh(n=>n+1);
    window.addEventListener('academic-update',update);
    return ()=>window.removeEventListener('academic-update',update);
  },[]);
  const current=records.find(e=>e.id===source)??records[0];
  useEffect(()=>{
    const controller=new AbortController();
    const opts={signal:controller.signal};
    Promise.all([apiRequest<Transfer[]>('/transfers',opts),
      student?apiRequest<StudentWalletData>('/student/wallet',opts):null]).then(([r,w])=>{
      set(r.data);setRecords(w?.data.enrolments.filter(e=>e.enrolment_status==='ACTIVE')??[]);
    }).catch(e=>{if(!controller.signal.aborted)fail(e.message)});
    return ()=>controller.abort();
  },[revision,student]);
  async function send(body:object,id?:number){
    lock(true);fail('');
    try{
      await apiRequest('/transfers'+(id?'/'+id:''),{method:'POST',body:JSON.stringify(body)});
      toast.success(id?'Transfer updated.':'Transfer requested.');
      window.dispatchEvent(new Event('academic-update'));
    }catch(e){fail(e instanceof Error?e.message:'Unable to submit transfer.')}
    finally{lock(false)}
  }
  async function decide(t:Transfer,action:string,label:string,form:HTMLFormElement){
    const roll=String(new FormData(form).get('roll')??'').trim();
    const note=String(new FormData(form).get('note')??'').trim();
    const accept=action==='ACCEPTED';
    const release=action==='RELEASED';
    if(accept&&!roll){fail('Enter the new student ID to accept.');return}
    if(['REJECTED','DECLINED'].includes(action)&&!note){fail('Enter a reason for declining.');return}
    if(await ask({title:label+' · #'+t.id+'?',action:label,tone:accept||release?'approve':'danger',
      description:accept?'Move '+t.name+' to '+t.destination+' as '+roll+' and recognise all listed credits. The original admission will close.':
      release?'Share the record with the destination for review. The student keeps the original seat until accepted.':
      'Close this request. The current admission will stay active.'}))await send({action,roll,note},t.id);
  }
  return <div className="space-y-4">
    {confirmation}
    <div className="flex items-center justify-between gap-3 text-sm">
      <p>The current institution releases the record first. Enrolment changes only after the destination accepts.</p>
      <Button variant="outline" size="sm" disabled={busy} onClick={()=>{fail('');refresh(n=>n+1)}}>Refresh</Button>
    </div>
    {student&&current&&<section className="workflow vs-card">
      <h2 className="font-semibold">Request a transfer</h2>
      <label>Current admission<Dropdown value={current.id} onChange={e=>select(Number(e.target.value))}>
        {records.map(e=><option key={e.id} value={e.id}>{e.institution_name} · {e.course_name} · {e.branch}</option>)}
      </Dropdown></label>
      {data?.some(t=>t.source===current.id&&['REQUESTED','RELEASED'].includes(t.state))
        ?<p>A transfer is already in progress for this admission.</p>
        :<Request key={current.id} source={current.id} send={send} busy={busy}/>}
    </section>}
    {error&&<p role="alert" className="text-red-800 sticky top-16 bg-white p-3 z-10">{error}</p>}
    {data?.length===0&&<p className="vs-card p-5">No transfer requests yet.</p>}
    {data?.map(t=>{
      const actions=student&&['REQUESTED','RELEASED'].includes(t.state)?[['CANCELLED','Cancel request']]:
        t.side==='source'&&t.state==='REQUESTED'?[['RELEASED','Release record'],['REJECTED','Reject']]:
        t.side==='destination'&&t.state==='RELEASED'?[['ACCEPTED','Accept transfer'],['DECLINED','Decline']]:[];
      return <section className="vs-card workflow" key={t.id}>
        <h3 className="font-semibold">#{t.id} · {t.name} · <span className="capitalize">{t.state.toLowerCase()}</span></h3>
        <p>{t.programme} · {t.year} · Semester {t.semester}</p>
        <p>{t.origin} → {t.destination}</p>
        <p className="break-words">Reason · {t.reason}</p>
        {t.decision&&<p>Decision · {t.decision}</p>}
        <details><summary>{t.credits.earned} earned credits · CGPA {t.credits.gpa??'—'}</summary>
          {t.credits.entries.map(r=><p key={r.id}>Sem {r.semester} · {r.code} · {r.title} · {r.credits} credits · {r.points}/10</p>)}
        </details>
        {!!actions.length&&<form onSubmit={e=>e.preventDefault()}>
          {t.side==='destination'&&<label>New student ID<input name="roll" maxLength={64}/></label>}
          {!student&&<label>Decision note (required if declining)<textarea name="note" maxLength={400}/></label>}
          <div className="flex flex-wrap gap-2">{actions.map(([a,label])=><Button key={a} variant={['RELEASED','ACCEPTED'].includes(a)?'primary':'danger'}
            disabled={busy} onClick={e=>void decide(t,a,label,e.currentTarget.form!)}>{label}</Button>)}</div>
        </form>}
      </section>;
    })}
  </div>;
}
