import {useState} from 'react';
import {Trash2} from 'lucide-react';
import {ActionButton} from './ActionButton';

export type Draft = {rows:{source:string;values:string[]}[];warnings:string[]};
const labels = ['Student ID','Student name','Code','Subject','Credits','Marks','Max marks','Grade points','CGPA (optional)'];
const widths = [144,185,100,185,86,86,94,108,124];

export function ResultDraft({draft,change,disabled}:{draft:Draft;change:(value:Draft)=>void;disabled:boolean}) {
  const [page,go] = useState(0);
  const start = page*20;
  function edit(row:number,column:number,value:string) {
    const rows = draft.rows.slice();
    const values = rows[row].values.slice();
    values[column] = value;
    rows[row] = {...rows[row],values};
    change({...draft,rows});
  }
  function fill() {
    const defaults = new Map<string,Set<string>>();
    function key(values:string[],i:number) {return values[2].trim().toUpperCase()+'-'+i}
    for (const {values} of draft.rows) {
      if (!values[2].trim())continue;
      for (const i of [3,4,6]) {
        const k=key(values,i);
        if(!defaults.has(k))defaults.set(k,new Set());
        if(values[i].trim())defaults.get(k)!.add(values[i].trim());
      }
    }
    change({...draft,rows:draft.rows.map(row=>({...row,values:row.values.map((v,i)=>{
      const options=defaults.get(key(row.values,i));
      return !v.trim()&&options?.size===1?[...options][0]:v;
    })}))});
  }
  const incomplete=draft.rows.filter(r=>r.values.slice(0,7).some(v=>!v.trim())).length;
  return <div className="space-y-3 min-w-0">
    <h3>Check extracted results · {draft.rows.length} rows</h3>
    <p>Compare each row with the original file. AI and scan recognition can make mistakes. Leave points blank to calculate from configured bands, or supply them manually.</p>
    {!!draft.warnings.length&&<div role="alert" className="bg-orange-50 text-orange-900 rounded-xl p-3 max-h-40 overflow-auto">
      {draft.warnings.map((w,i)=><p key={i}>{w}</p>)}
    </div>}
    <div className="flex gap-2 flex-wrap items-center">
      <ActionButton variant="outline" disabled={disabled} onClick={fill}>Fill missing titles, credits and maximums by subject code</ActionButton>
      {incomplete>0&&<span className="text-orange-900">{incomplete} incomplete</span>}
    </div>
    <div className="overflow-auto max-h-96 border border-stone-200 rounded-xl">
      <table className="text-left text-xs" style={{width:'max-content'}}>
        <thead className="sticky top-0 z-10 bg-[#edf5ef]"><tr><th>Source</th>{labels.map(label=><th key={label}>{label}</th>)}<th>Remove</th></tr></thead>
        <tbody>{draft.rows.slice(start,start+20).map(({values,source},offset)=>{
          const index=start+offset;
          return <tr key={index}>
            <td className="max-w-40 break-words">{index+2} · {source}</td>
            {values.map((v,col)=><td key={col} style={{padding:'5px 3px'}}>
              <input value={v} disabled={disabled} aria-label={labels[col]+' row '+(index+2)}
                style={{width:widths[col],padding:'7px',backgroundColor:!v.trim()&&col<7?'#fff0d5':'white'}}
                onChange={e=>edit(index,col,e.target.value)}/>
            </td>)}
            <td><button type="button" disabled={disabled} aria-label={'Remove row '+(index+2)} onClick={()=>{
              if(start>0&&start===draft.rows.length-1)go(page-1);
              change({...draft,rows:draft.rows.filter((_,i)=>i!==index)});
            }}><Trash2 size={17}/></button></td>
          </tr>
        })}</tbody>
      </table>
    </div>
    <div className="flex gap-2 items-center flex-wrap">
      <ActionButton variant="outline" disabled={disabled} onClick={()=>{
        go(Math.floor(draft.rows.length/20));
        change({...draft,rows:[...draft.rows,{source:'Manual',values:labels.map(()=>'')}]});
      }}>Add missing result</ActionButton>
      {draft.rows.length>20&&<>
        <ActionButton variant="outline" disabled={!start} onClick={()=>go(page-1)}>Previous</ActionButton>
        {page+1} / {Math.ceil(draft.rows.length/20)}
        <ActionButton variant="outline" disabled={start+20>=draft.rows.length} onClick={()=>go(page+1)}>Next</ActionButton>
      </>}
    </div>
  </div>;
}
