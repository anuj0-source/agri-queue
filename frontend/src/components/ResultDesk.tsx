import {useEffect, useState} from 'react';
import {apiRequest} from '../api/client';
import {ActionButton as Button} from './ActionButton';
import {useConfirmation} from './useConfirmation';
import {toast} from './toastStore';
import type {Preview} from './SemesterResults';

type Batch = {id:number;state:'DRAFT'|'APPROVED';count:number;created:string};
type Band = [number,number];
type Desk = {subjects:string[];bands:Band[];managed:boolean;batches:Batch[]};
const sample:Band[]=[[90,10],[80,9],[70,8],[60,7],[50,6],[40,4],[0,0]];

export function ResultDesk({url,refresh}:{url:string;refresh:()=>void}){
  const [desk,set]=useState<Desk>();
  const [rows,show]=useState<{id:number;students:Preview['students']}>();
  const [error,fail]=useState('');
  const [busy,lock]=useState(false);
  const [bands,scale]=useState<Band[]>([]);
  const {ask,confirmation}=useConfirmation();
  useEffect(()=>{
    const ctrl=new AbortController();
    apiRequest<Desk>(url+'/desk',{signal:ctrl.signal}).then(r=>{set(r.data);scale(r.data.bands)})
      .catch(e=>{if(!ctrl.signal.aborted)fail(e.message)});
    return ()=>ctrl.abort();
  },[url]);

  async function run(work:()=>Promise<void>){
    lock(true);fail('');
    try{await work()}catch(e){fail(e instanceof Error?e.message:'Request failed.')}
    finally{lock(false)}
  }
  async function decide(b:Batch,action:'approve'|'discard'|'publish'){
    const label={approve:'Approve',discard:'Discard',publish:'Publish'}[action];
    if(!await ask({title:label+' batch #'+b.id+'?',action:label,tone:action==='discard'?'danger':'approve',
      description:action==='publish'?'Release these grades to students, update backlogs and check scheduled promotions.':
      action==='approve'?'Confirm the marks and corrections are ready for publication. Students cannot see them yet.':'Remove this batch from review. Published grades stay unchanged.'}))return;
    await run(async()=>{
      await apiRequest('/semester-results/batches/'+b.id+'/'+action,{method:'POST'});
      toast.success(action==='publish'?'Results published.':action==='approve'?'Approved for publication.':'Batch discarded.');
      refresh();
    });
  }
  return <div className="space-y-3">
    {confirmation}
    {error&&<p role="alert" className="text-red-800">{error}</p>}
    {desk&&<>
      <details className="rounded-xl border border-stone-200 p-4">
        <summary>Grading and promotion · {desk.subjects.length?desk.subjects.length+' required subjects':desk.managed?'Set semester requirements':'Calendar schedule'}</summary>
        <p className="my-3">Saving enables results-based progression for this cohort. Configure each semester before it starts. Students must pass every required code and clear any other failed grades. Graduation still requires registrar approval.</p>
        <form className="space-y-3" onSubmit={event=>{
          event.preventDefault();
          const subjects=String(new FormData(event.currentTarget).get('codes')).split(',').map(s=>s.trim()).filter(Boolean);
          void run(async()=>{
            await apiRequest(url+'/rules',{method:'PUT',body:JSON.stringify({subjects,bands})});
            toast.success('Grading and promotion rules saved.');refresh();
          });
        }}>
          <label className="block">Required subject codes, separated by commas<input className="w-full" name="codes" required defaultValue={desk.subjects.join(', ')} placeholder="CS101, MA101, PH101"/></label>
          <p>Use supplied grade points or set percentage bands. The highest matching minimum applies. A score of 4 points passes. Published results lock the scale.</p>
          {!bands.length?<Button variant="outline" onClick={()=>scale(sample)}>Start with example bands</Button>:<>
            <div className="grid gap-2 sm:grid-cols-2">
              {bands.map((band,i)=><div key={i} className="flex gap-2 items-end">
                {['Minimum %','Points'].map((label,k)=><label key={label} className="min-w-0">{label}
                  <input className="w-full" type="number" step=".01" required min="0" max={k?10:100} value={Number.isNaN(band[k])?"":band[k]}
                    onChange={e=>{const value=e.target.valueAsNumber;scale(bands.map((x,j)=>i===j?(k?[x[0],value]:[value,x[1]]):x))}}/>
                </label>)}
                <Button variant="ghost" aria-label={'Remove band '+(i+1)} onClick={()=>scale(bands.filter((_,j)=>j!==i))}>×</Button>
              </div>)}
            </div>
            <Button variant="outline" onClick={()=>scale([...bands,[0,0]])}>Add band</Button>
          </>}
          <div><Button type="submit" disabled={busy}>Save semester rules</Button></div>
        </form>
      </details>
      {!!desk.batches.length&&<h3>Results awaiting publication</h3>}
      {desk.batches.map(b=><section key={b.id} className="rounded-xl bg-[#f7f6ed] p-4 space-y-3">
        <div className="flex gap-3 flex-wrap items-center justify-between">
          <strong>Batch #{b.id} · {b.state==='DRAFT'?'Draft':'Approved'} · {b.count} results</strong>
          <Button disabled={busy} variant="outline" onClick={()=>run(async()=>{
            const {data}=await apiRequest<Preview['students']>('/semester-results/batches/'+b.id);
            show({id:b.id,students:data});
          })}>Review batch</Button>
        </div>
        {rows?.id===b.id&&<>
          <div className="max-h-80 overflow-auto space-y-3 bg-white p-3 rounded-lg">
            {rows.students.map(s=><div key={s.id}><strong>{s.name} · {s.roll} · SGPA {s.sgpa} · CGPA {s.cgpa}</strong>
              {s.results.map(r=><p key={r.code}>{r.code} · {r.title} · {r.credits} credits · {r.marks}/{r.max_marks} marks · {r.points} points {r.points<4?' · Backlog':''}
                {r.previous&&<strong className="text-orange-900"> · Replaces {r.previous.marks}/{r.previous.max_marks} marks, {r.previous.points} points, {r.previous.credits} credits</strong>}
                {r.unchanged&&' · Unchanged'}</p>)}
            </div>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={()=>decide(b,b.state==='DRAFT'?'approve':'publish')}>{b.state==='DRAFT'?'Approve results':'Publish results'}</Button>
            <Button disabled={busy} variant="danger" onClick={()=>decide(b,'discard')}>Discard</Button>
          </div>
        </>}
      </section>)}
    </>}
  </div>
}
