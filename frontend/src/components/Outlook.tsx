import {Dropdown} from './Dropdown';
import {useEffect,useState} from 'react';
import {apiRequest} from '../api/client';
import {ActionButton as Button} from './ActionButton';

type College={id:number;name:string;code:string;state:string;status:string;score:number;violations:number;
  seats:number;enrolled:number;excess:number;overlaps:number;cases:number;history:Record<string,number>;
  forecast:null|{year:number;estimate:number;slope:number}};

import regions from './indiaPaths.json';
import {IndiaMap} from './IndiaMap';
import {RefreshCw, MapPinned} from 'lucide-react';

const aliases:Record<string,string>={cg:'CT',dn:'DH',uk:'UT',ts:'TG',orissa:'OD',uttaranchal:'UT'};
function region(name:string){
  const key=name.toLowerCase().replaceAll('&','and').replace(/[^a-z]/g,'');
  if(['nctofdelhi','newdelhi','delhinct'].includes(key))return 'Delhi';
  return regions.find(({code,name})=>code===(aliases[key]??key.toUpperCase())||name.toLowerCase().replaceAll(' ','')===key)?.name||name.trim()||'Unspecified';
}
const metrics={enrolled:'Active enrolments',count:'Institutions',score:'Highest risk score'};
type Metric=keyof typeof metrics;
function value(list:College[],metric:Metric){
  if(metric==='count')return list.length;
  return list.reduce((n,c)=>metric==='score'?Math.max(n,c.score):n+c.enrolled,0);
}

export function Outlook(){
  const [data,set]=useState<College[]>();
  const [area,select]=useState('');
  const [metric,choose]=useState<Metric>('enrolled');
  const [error,fail]=useState('');
  const [revision,reload]=useState(0);
  const [page,jump]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    apiRequest<College[]>('/intelligence/outlook',{signal:controller.signal}).then(r=>{
      set(r.data);fail('');
    }).catch(e=>{if(!controller.signal.aborted)fail(e.message)});
    return ()=>controller.abort();
  },[revision]);
  useEffect(()=>{
    const update=()=>reload(n=>n+1);
    window.addEventListener('academic-update',update);
    return ()=>window.removeEventListener('academic-update',update);
  },[]);
  const groups=new Map<string,College[]>(regions.map(({name})=>[name,[]]));
  for(const c of data??[]){
    const name=region(c.state);
    if(!groups.has(name))groups.set(name,[]);
    groups.get(name)!.push(c);
  }
  const shown=[...(area?groups.get(area)??[]:data??[])].sort((a,b)=>b.score-a.score);
  const peak=Math.max(0,...Array.from(groups.values(),g=>value(g,metric)));
  function pick(name:string){select(name);jump(0)}
  const readings=new Map(Array.from(groups,([name,list])=>[name,{count:list.length,value:value(list,metric)}] as const));
  readings.set('',{count:data?.length??0,value:value(data??[],metric)});
  return <section className="space-y-5 text-sm">
    <div className="vs-card atlas">
      <div className="atlas-top">
        <h2><MapPinned size={21}/> India overview</h2>
        <div>
          <Dropdown aria-label="Map measure" value={metric} onChange={e=>choose(e.target.value as Metric)}>
            {Object.entries(metrics).map(([id,name])=><option key={id} value={id}>{name}</option>)}
          </Dropdown>
          <Dropdown aria-label="State or union territory" value={area} onChange={e=>pick(e.target.value)}>
            <option value="">All regions</option>
            {[...groups.keys()].sort().map(name=><option key={name}>{name}</option>)}
          </Dropdown>
          <button type="button" title="Refresh" aria-label="Refresh map" onClick={()=>{reload(n=>n+1);jump(0)}}><RefreshCw size={16}/></button>
        </div>
      </div>
      {error?<p className="p-5" role="alert">{error}</p>:!data?<p className="p-5">Loading institutions…</p>:<>
        <IndiaMap readings={readings} area={area} pick={pick} metric={metrics[metric]} peak={peak}/>
        <div className="atlas-summary" aria-live="polite">
          <strong>{area||'All regions'}</strong>
          <span><b>{shown.length}</b> institutions</span>
          <span><b>{value(shown,'enrolled')}</b> active enrolments</span>
          <span><b>{shown.reduce((n,c)=>n+c.excess,0)}</b> excess seats</span>
          {area&&<Button variant="ghost" size="sm" onClick={()=>pick('')}>Clear selection</Button>}
        </div>
      </>}
    </div>
    <h2 className="font-semibold text-lg">Institution risk & admission forecasts</h2>
    <details><summary className="cursor-pointer">How to interpret these figures</summary>
      <p className="mt-2">The score prioritises review. Each over-capacity course adds 20 points (up to 40), active overlap flag 15 (up to 35), and open case 10 (up to 25). It triggers no sanctions.</p>
      <p>Forecasts extend a linear trend across the last 3–5 recorded admission years, excluding removed, pending and incoming transfer records. Missing years are omitted. Partial cohorts may skew projections.</p>
    </details>
    {data&&!shown.length&&<p>No institutions recorded here.</p>}
    {shown.slice(page*10,page*10+10).map(c=><article key={c.id} className="vs-card p-5 space-y-3">
      <div className="flex flex-wrap gap-3 justify-between">
        <div><h3 className="font-semibold">{c.name}</h3><p>{c.state} · {c.code} · {c.status.toLowerCase()}</p></div>
        <strong className={c.score>=50?'text-amber-800':'text-teal-900'}>Risk {c.score}/100</strong>
      </div>
      <p>{c.enrolled}/{c.seats} seats · {c.violations} courses over capacity · {c.overlaps} overlap flags · {c.cases} open cases</p>
      <div className="border-t border-stone-200 pt-3 flex flex-wrap gap-3 justify-between">
        <div className="flex gap-3 flex-wrap">{Object.entries(c.history).map(([year,n])=><span key={year}>{year} · <b>{n}</b></span>)}</div>
        {c.forecast?<strong>{c.forecast.year} forecast · {c.forecast.estimate} admissions</strong>:<span>Forecast needs three admission years</span>}
      </div>
    </article>)}
    {shown.length>10&&<div className="flex gap-3"><Button variant="outline" disabled={!page} onClick={()=>jump(page-1)}>Previous</Button>
      <Button variant="outline" disabled={(page+1)*10>=shown.length} onClick={()=>jump(page+1)}>Next</Button></div>}
  </section>
}
