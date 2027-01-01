import { useEffect, useState } from 'react';
import { Mail, RefreshCw } from 'lucide-react';
import { apiRequest } from '../api/client';
import { ActionButton as Button } from './ActionButton';
import { useConfirmation } from './useConfirmation';

type Invitation = {id:number; email:string; name:string; roll:string; status:string};

export function Invitations(){
  const [open,setOpen] = useState(false);
  return <details className="workflow vs-card" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Student activation emails</summary>
    {open && <Inbox/>}
  </details>;
}

function Inbox(){
  const [rows,setRows]=useState<Invitation[]>([]);
  const [counts,setCounts]=useState<Record<string,number>>({});
  const [configured,setConfigured]=useState(true);
  const [search,setSearch]=useState('');
  const [state,setState]=useState('');
  const [page,setPage]=useState(1);
  const [revision,refresh]=useState(0);
  const [error,fail]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const {ask,confirmation}=useConfirmation();
  const total=Object.values(counts).reduce((a,b)=>a+b,0);
  useEffect(()=>{
    const controller=new AbortController();
    const load=()=>{
      const params=new URLSearchParams({state,search,page:String(page)});
      apiRequest<Invitation[]>('/accounts/invitations?'+params,{signal:controller.signal}).then(r=>{
        if(controller.signal.aborted)return;
        setRows(r.data);
        setCounts(r.meta.counts as Record<string,number>);
        setConfigured(Boolean(r.meta.configured));
        if(!r.data.length && page>1)setPage(1);
      }).catch(e=>{if(!controller.signal.aborted)fail(e.message)});
    };
    const timer=setTimeout(load,200);
    const poll=setInterval(load,15000);
    return ()=>{clearTimeout(timer);clearInterval(poll);controller.abort()};
  },[page,state,search,revision]);
  async function invite(row:Invitation,email:string){
    if(!await ask({title:'Send activation email?',description:'Confirm the address for '+row.name+' ('+row.roll+'). A new code will go to '+email+' and the previous code will expire.',action:'Queue email',tone:'send'}))return;
    setBusy(true);fail('');setMessage('');
    try{
      await apiRequest('/accounts/invitations/'+row.id,{method:'POST',body:JSON.stringify({email})});
      setMessage('Invitation queued for '+row.name+'.');
      refresh(r=>r+1);
    }catch(e){fail(e instanceof Error?e.message:'Unable to queue invitation.')}
    finally{setBusy(false)}
  }
  return <>
    {confirmation}
    <p>First admissions at this institution. Sent means the mail server accepted the message. Confirm the student’s identity before correcting an address.</p>
    {!configured && <p role="alert">Outgoing mail is not configured. Queued emails will wait.</p>}
    <div className="flex flex-wrap gap-2">
      {['',...Object.keys(counts).sort()].map(s=><Button size="sm" key={s} variant={state===s?'primary':'outline'}
        aria-pressed={state===s} onClick={()=>{setState(s);setPage(1)}}>{s||'All'} · {s?counts[s]||0:total}</Button>)}
      {state && !counts[state] && <Button size="sm" onClick={()=>setState('')}>Clear filter</Button>}
    </div>
    <div className="flex gap-3 items-center">
      <input type="search" aria-label="Search invitations" placeholder="Name or student ID" value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}}/>
      <Button variant="outline" aria-label="Refresh invitations" onClick={()=>{fail('');refresh(r=>r+1)}}><RefreshCw size={16}/></Button>
    </div>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!rows.length && <p>No matching invitations.</p>}
    {rows.map(r=><div key={r.id+':'+r.email} className="border-t border-stone-200 pt-3 flex flex-wrap items-center gap-3">
      <div className="mr-auto"><strong>{r.name}</strong><p>{r.roll} · {r.status}</p></div>
      {r.status!=='Activated' && <form className="invitation-form" onSubmit={e=>{
        e.preventDefault();void invite(r,String(new FormData(e.currentTarget).get('email')).trim())
      }}>
        <input required name="email" type="email" aria-label={'Activation email for '+r.name} placeholder="Student email" defaultValue={r.email}/>
        <Button type="submit" disabled={busy} size="sm" variant="outline" icon={<Mail size={14}/>}>{r.email?'Resend':'Send'}</Button>
      </form>}
    </div>)}
    <div className="flex items-center gap-3">
      <Button size="sm" variant="outline" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</Button>
      Page {page}
      <Button size="sm" variant="outline" disabled={page*15>=(state?counts[state]||0:total)} onClick={()=>setPage(page+1)}>Next</Button>
    </div>
  </>;
}
