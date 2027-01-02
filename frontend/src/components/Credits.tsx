import {Dropdown} from './Dropdown';
import {useState,useEffect} from 'react';
import {apiRequest,downloadFile} from '../api/client';
import {ActionButton as Button} from './ActionButton';
import {useConfirmation} from './useConfirmation';
import {toast} from './toastStore';

import type {IntakeSummary} from '../types/api';

type Entry={id:number;semester:number;code:string;title:string;credits:number;points:number;marks:number|null;max_marks:number|null;transferred:boolean};
type Total={earned:number;attempted:number;gpa:number|null};
export type Ledger=Total&{required:number|null;terms:(Total&{semester:number;cumulative:number})[];entries:Entry[]};

export function CreditTargets({courses}:{courses:IntakeSummary[]}){
  const [targets,set]=useState<Record<number,number>>({});
  const [selected,choose]=useState(0);
  const [error,fail]=useState('');
  const [busy,lock]=useState(false);
  const id=selected||courses[0]?.course_id;
  useEffect(()=>{
    apiRequest<Record<number,number>>('/credit-target').then(r=>set(r.data)).catch(e=>fail(e.message));
  },[]);
  if(!id)return null;
  return <details className="vs-card workflow">
    <summary>Graduation credit requirements</summary>
    <p>Set the minimum earned credits for a cohort. This applies to all future graduation decisions for that course.</p>
    <form onSubmit={async event=>{
      event.preventDefault();
      const required=Number(new FormData(event.currentTarget).get('required'));
      lock(true);fail('');
      try{
        await apiRequest('/credit-target/'+id,{method:'PUT',body:JSON.stringify({required})});
        set({...targets,[id]:required});toast.success('Credit requirement saved.');
      }catch(e){fail(e instanceof Error?e.message:'Unable to save target.')}
      finally{lock(false)}
    }}>
      <label>Course<Dropdown disabled={busy} value={id} onChange={e=>choose(Number(e.target.value))}>
        {courses.map(c=><option key={c.course_id} value={c.course_id}>{c.course_name} · {c.branch} · {c.academic_year}</option>)}
      </Dropdown></label>
      <label>Required credits<input key={id+'-'+targets[id]} defaultValue={targets[id]} name="required" type="number" required min=".5" max="1000" step=".5" placeholder="No minimum set"/></label>
      <Button type="submit" variant="primary" disabled={busy}>Save requirement</Button>
    </form>
    {error&&<p role="alert">{error}</p>}
  </details>;
}

export function Credits({eid,semester,ledger,editable,review,showGpa=true}:{review?:boolean;showGpa?:boolean;eid:number;semester:number;ledger:Ledger;editable:boolean}){
  const [editing,edit]=useState<Entry|null|undefined>();
  const [busy,lock]=useState(false);
  const [error,fail]=useState('');
  const {ask,confirmation}=useConfirmation();
  async function pdf(term?:number){
    lock(true);fail('');
    try{await downloadFile('/semester-results/records/'+eid+'/pdf'+(term?'?semester='+term:''),term?'semester-'+term+'-marksheet.pdf':'transcript.pdf')}
    catch{fail('Could not download the record.')}
    finally{lock(false)}
  }
  async function save(fields?:FormData,entry?:Entry){
    if(entry&&!await ask({title:'Withdraw '+entry.code+'?',description:'This removes the result and recalculates earned credits and CGPA.',tone:'danger',action:'Withdraw result'}))return;
    lock(true);fail('');
    try{
      const url='/credits/'+eid;
      let pending=false;
      if(entry)await apiRequest(url+'/'+entry.id,{method:'DELETE'});
      else if(fields)pending=typeof (await apiRequest(url,{method:'PUT',body:JSON.stringify({...Object.fromEntries(fields),id:editing?.id,
        marks:fields.get('marks')||null,max_marks:fields.get('max_marks')||null})})).data==='object';
      edit(undefined);
      window.dispatchEvent(new Event('academic-update'));
      toast.success(pending?'Draft saved. Open Bulk upload → Semester results to approve and publish.':'Academic credits updated.');
    }catch(e){fail(e instanceof Error?e.message:'Could not update result.')}
    finally{lock(false)}
  }
  return <details className="workflow">
    <summary>Credits · {ledger.earned}{ledger.required!==null?' / '+ledger.required:''} earned{showGpa&&' · CGPA '+(ledger.gpa?.toFixed(2)??'—')}</summary>
    {confirmation}
    <p>CGPA weights grade points by attempted credits. A grade of 4/10 or higher earns the subject credits.</p>
    {!!ledger.terms.length&&<Button variant="outline" disabled={busy} onClick={()=>pdf()}>Download transcript</Button>}
    {ledger.terms.map(term=><section key={term.semester} className="space-y-2 my-3">
      <h4 className="font-bold">Semester {term.semester} · {term.earned}/{term.attempted} credits · SGPA {term.gpa?.toFixed(2)}</h4>
      <Button variant="outline" size="xs" disabled={busy} onClick={()=>pdf(term.semester)}>Semester {term.semester} marksheet</Button>
      {ledger.entries.filter(row=>row.semester===term.semester).map(row=><div key={row.id} className="flex gap-2 items-center flex-wrap border-b border-stone-200 py-2">
        <span className="grow">{row.code} · {row.title} · {row.credits} credits · {row.marks!==null && <>{row.marks}/{row.max_marks} marks · </>}{row.points}/10 {row.points<4?'· Failed':''}</span>
        {row.transferred?'Transferred':editable&&<>
          <Button variant="outline" size="xs" disabled={busy} onClick={()=>edit(row)}>Edit</Button>
          {!review&&<Button size="xs" disabled={busy} variant="danger" onClick={()=>save(undefined,row)}>Withdraw</Button>}
        </>}
      </div>)}
    </section>)}
    {editable&&(editing===undefined?<Button onClick={()=>edit(null)}>Add subject result</Button>:
      <form key={editing?.id??'add'} onSubmit={e=>{e.preventDefault();void save(new FormData(e.currentTarget))}}>
        <label>Semester<input type="number" name="semester" min={1} max={semester} required defaultValue={editing?.semester??semester}/></label>
        <label>Subject code<input name="code" required maxLength={40} defaultValue={editing?.code}/></label>
        <label>Title<input name="title" required maxLength={150} defaultValue={editing?.title}/></label>
        <label>Credits<input name="credits" required type="number" min=".5" max="60" step=".5" defaultValue={editing?.credits}/></label>
        <label>Marks<input name="marks" required={review} type="number" min="0" max="100000" step=".01" defaultValue={editing?.marks??''}/></label>
        <label>Maximum marks<input name="max_marks" required={review} type="number" min=".01" max="100000" step=".01" defaultValue={editing?.max_marks??''}/></label>
        <label>Grade points<input name="points" required type="number" min="0" max="10" step=".01" defaultValue={editing?.points}/></label>
        <div className="flex gap-2"><Button type="submit" disabled={busy} variant="primary">{review?'Save draft':'Save result'}</Button><Button variant="ghost" onClick={()=>edit(undefined)}>Cancel</Button></div>
      </form>)}
    {error&&<p role="alert">{error}</p>}
  </details>;
}
