import {useState} from 'react';
import {apiRequest} from '../api/client';
import {ActionButton as Button} from './ActionButton';
import {useConfirmation} from './useConfirmation';
import {toast} from './toastStore';

import type {BulkUploadResult} from '../types/api';

type Fields=Record<string,string>;
type Issue={row_number:number;severity:string;code:string;message:string};
export type Preview={
  headers:string[];rows:{number:number;fields:Fields}[];issues:Issue[];
  reconciliation:{new_students:number;updated_records:number;unchanged_records:number};
};
const blocks=(i:Issue)=>i.severity==='ERROR'||i.code==='RECONCILIATION_CONFLICT';

export function UploadPreview({file,initial,done,close}:{
  file:File;initial:Preview;done:(result:BulkUploadResult)=>void;close:()=>void
}){
  const [checked,setChecked]=useState(initial);
  const [edits,change]=useState<Record<number,Fields>>({});
  const [skip,setSkip]=useState<Set<number>>(new Set());
  const [page,jump]=useState(0);
  const [dirty,mark]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,fail]=useState('');
  const {ask,confirmation}=useConfirmation();
  const issues=new Map<number,Issue[]>();
  for(const issue of checked.issues){
    const list=issues.get(issue.row_number)??[];
    list.push(issue);
    issues.set(issue.row_number,list);
  }
  const count=initial.rows.length-skip.size;
  const errors=checked.issues.filter(blocks).length;
  const ordered=[...initial.rows].sort((a,b)=>Number(issues.has(b.number))-Number(issues.has(a.number)));
  const summary=checked.reconciliation;
  async function submit(confirm:boolean){
    if(confirm&&!await ask({title:'Import '+count+' rows?',action:'Confirm import',tone:'approve',
      description:'This saves the reviewed admissions and queues invitations for eligible students. Skipped rows will be left out.'}))return;
    setBusy(true);fail('');
    const data=new FormData();
    data.append('file',file);
    data.append('mode',confirm?'confirm':'preview');
    data.append('changes',JSON.stringify({...edits,...Object.fromEntries([...skip].map(n=>[n,null]))}));
    const url='/enrolments/bulk-upload';
    try{
      if(confirm){
        const res=await apiRequest<BulkUploadResult>(url,{method:'POST',body:data});
        done(res.data);
      }else{
        const res=await apiRequest<Preview>(url,{method:'POST',body:data});
        setChecked(res.data);mark(false);jump(0);
        toast.success('Preview updated.');
      }
    }catch(e){fail(e instanceof Error?e.message:'Unable to check spreadsheet.');mark(true)}
    finally{setBusy(false)}
  }
  return <section className="vs-card p-5 space-y-4 text-sm">
    {confirmation}
    <div className="flex flex-wrap justify-between gap-3"><h2 className="font-bold break-all">Review · {file.name}</h2>
      <Button variant="ghost" disabled={busy} onClick={close}>Discard preview</Button></div>
    <p aria-live="polite">{count} included · {skip.size} skipped · {dirty?'Recheck your changes before importing':
      summary.new_students+' new · '+summary.updated_records+' updated · '+summary.unchanged_records+' unchanged · '+errors+' errors · '+(checked.issues.length-errors)+' warnings'}</p>
    <p className="text-slate-600">Rows with issues appear first. Expand a row to correct it. Leave the masked APAAR field blank to keep its original value. Warnings allow import.</p>
    <fieldset disabled={busy} className="divide-y divide-stone-200 min-w-0">
      {ordered.slice(page*10,page*10+10).map(({number:n,fields})=>{
        const values={...fields,...edits[n]};
        const notes=issues.get(n)??[];
        return <div key={n} className="flex gap-3 items-start py-3">
          <details className="grow min-w-0">
            <summary className="cursor-pointer break-words">#{n} · <b>{values.full_name||'Missing name'}</b> · {values.institution_student_id} · {values.course_name} · {values.branch}
              {!skip.has(n)&&notes.map((i,k)=><span key={k} className={'block mt-1 '+(blocks(i)?'text-red-800':'text-amber-800')}>{blocks(i)?'Error':'Warning'} · {i.message}</span>)}
            </summary>
            {!skip.has(n)&&<div className="grid gap-3 my-4 sm:grid-cols-2 lg:grid-cols-3">
              {initial.headers.map(key=><label key={key} className="grid gap-1 text-xs">{key.replaceAll('_',' ')}
                <input className="rounded-lg border p-2 w-full min-w-0" type={key==='apaar_id'?'password':'text'} autoComplete="off"
                  placeholder={key==='apaar_id'?fields[key]:''} value={key==='apaar_id'?edits[n]?.[key]??'':values[key]??''}
                  onChange={event=>{
                    const patch={...edits[n],[key]:event.target.value};
                    if(key==='apaar_id'&&!event.target.value)delete patch[key];
                    change({...edits,[n]:patch});mark(true);
                  }}/>
              </label>)}
            </div>}
          </details>
          <label className="whitespace-nowrap"><input type="checkbox" checked={skip.has(n)} onChange={()=>{
            const next=new Set(skip);
            if(next.has(n))next.delete(n);else next.add(n);
            setSkip(next);mark(true);
          }}/> Skip</label>
        </div>
      })}
    </fieldset>
    {error&&<p role="alert" className="text-red-800">{error}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" size="sm" disabled={!page} onClick={()=>jump(page-1)}>Previous</Button>
      {page+1} / {Math.ceil(ordered.length/10)}
      <Button variant="outline" size="sm" disabled={(page+1)*10>=ordered.length} onClick={()=>jump(page+1)}>Next</Button>
      <Button variant="outline" disabled={busy||!count} onClick={()=>submit(false)}>Recheck rows</Button>
      <Button variant="primary" disabled={busy||!count||dirty||!!errors} onClick={()=>submit(true)}>Confirm import</Button>
    </div>
  </section>;
}
