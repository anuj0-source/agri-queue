import {Dropdown} from './Dropdown';
import {useEffect,useState} from 'react';
import {apiRequest} from '../api/client';
import {ActionButton as Button} from './ActionButton';
import {useConfirmation} from './useConfirmation';
import {toast} from './toastStore';

type Candidate = {id:number; name:string; roll:string; semester:number; block:string|null};

export function PromotionReview({courseId,maximum}:{courseId:number;maximum:number}){
  const [rows,setRows]=useState<Candidate[]>([]);
  const [revision,refresh]=useState(0);
  const [semester,setSemester]=useState(1);
  const [selected,setSelected]=useState<number[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,fail]=useState('');
  const {ask,confirmation}=useConfirmation();
  const url='/promotions/'+courseId;
  useEffect(()=>{
    const controller=new AbortController();
    apiRequest<Candidate[]>(url,{signal:controller.signal}).then(r=>{
      if(controller.signal.aborted)return;
      setRows(r.data);
      setSelected([]);
      fail('');
    }).catch(e=>{if(!controller.signal.aborted)fail(e.message)});
    return ()=>controller.abort();
  },[url,revision]);
  const visible=rows.filter(r=>r.semester===semester);
  const eligible=visible.filter(r=>!r.block);
  async function promote(){
    if(!await ask({title:'Promote selected students?',tone:'approve',action:'Promote students',
      description:'Move '+selected.length+' selected student(s) from semester '+semester+' to '+(semester+1)+'. Confirm that you have reviewed their results.'}))return;
    setBusy(true);
    try{
      const result=await apiRequest<number>(url,{method:'POST',body:JSON.stringify({semester,ids:selected})});
      toast.success(result.data+' student(s) promoted to semester '+(semester+1)+'.');
      setSelected([]);
      refresh(v=>v+1);
      window.dispatchEvent(new Event('academic-update'));
    }catch(err){fail(err instanceof Error?err.message:'Promotion failed.')}
    finally{setBusy(false)}
  }
  return <details className="promotion-review">
    <summary>Review batch promotion</summary>
    {confirmation}
    <p>Review active students by current semester. Only selected students advance. A batch can include up to 1,000 students.</p>
    <div className="flex items-end flex-wrap gap-3">
      <Dropdown disabled={busy} aria-label="Current semester" value={semester}
        onChange={e=>{setSemester(+e.target.value);setSelected([])}}>
        {Array.from({length:maximum},(_,i)=><option key={i} value={i+1}>
          Semester {i+1} · {rows.filter(r=>r.semester===i+1).length} students
        </option>)}
      </Dropdown>
      <Button variant="outline" size="sm" disabled={busy} onClick={()=>refresh(v=>v+1)}>Refresh review</Button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!visible.length?<p>No active students in this semester.</p>:<>
      <div className="flex flex-wrap gap-3 items-center">
        <Button variant="outline" size="sm" disabled={busy||!eligible.length} onClick={()=>setSelected(selected.length?[]:eligible.slice(0,1000).map(r=>r.id))}>
          {selected.length?'Clear selection':'Select eligible'}
        </Button>
        <small>{eligible.length} eligible · {visible.length-eligible.length} excluded</small>
      </div>
      <div className="promotion-rows">
        {visible.map(r=><label key={r.id}>
          <input type="checkbox" disabled={busy||!!r.block||(!selected.includes(r.id)&&selected.length>=1000)}
            checked={selected.includes(r.id)} onChange={e=>setSelected(e.target.checked?[...selected,r.id]:selected.filter(id=>id!==r.id))}/>
          <span>{r.name} <small>{r.roll}</small></span>
          <small>{r.block||'Eligible'}</small>
        </label>)}
      </div>
      {semester<maximum && <Button disabled={!selected.length||busy} onClick={promote}>Promote selected ({selected.length}) to semester {semester+1}</Button>}
    </>}
  </details>;
}
