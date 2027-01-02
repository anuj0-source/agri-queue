import {ResultDesk} from './ResultDesk';
import {ResultDraft,type Draft} from './ResultDraft';
import {useState, useRef} from 'react';
import {Download, FileSpreadsheet} from 'lucide-react';
import {apiRequest, downloadFile} from '../api/client';
import type {IntakeSummary} from '../types/api';
import {ActionButton} from './ActionButton';
import {Dropdown} from './Dropdown';
import {PanelSketch} from './PanelSketch';
import {toast} from './toastStore';

type Subject = {
  previous?:Subject; code:string; title:string; credits:number; marks:number; max_marks:number; points:number; unchanged:boolean;
};
export type Preview = {
  token:string; eligible:number; count:number; errors:string[];
  students:{id:number; roll:string; name:string; sgpa:number; cgpa:number; results:Subject[]}[];
};

export function SemesterResults({courses}:{courses:IntakeSummary[]}) {
  const [selected,select] = useState(0);
  const [semester,setSemester] = useState(1);
  const [revision,bump] = useState(0);
  const [subjects,setSubjects] = useState('1');
  const picker = useRef<HTMLInputElement>(null);
  const [file,setFile] = useState<File>();
  const [draft,setDraft] = useState<Draft>();
  const [preview,setPreview] = useState<Preview>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [receipt,setReceipt] = useState('');
  const course = selected || courses[0]?.course_id;
  const url = '/semester-results/'+course+'/'+semester;

  function reset(next?:File) {
    if(!next && picker.current)picker.current.value = "";
    setFile(next);
    setDraft(undefined);
    setPreview(undefined);
    setError('');
    setReceipt('');
  }

  async function run(action:'extract'|'template'|'preview'|'import') {
    setBusy(true);
    setError('');
    try {
      if(action==='template'){
        await downloadFile(url+'/template?subjects='+subjects,'course-'+course+'-semester-'+semester+'.xlsx');
        return;
      }
      if(!file)return;
      const body = new FormData();
      if(action==='extract'){
        body.append('file',file);
        setPreview(undefined);
        setDraft(undefined);
        setDraft((await apiRequest<Draft>(url+'/extract',{method:'POST',body})).data);
        return;
      }
      if(!draft)return;
      const csv = ['student_id,student_name,subject_code,subject_title,credits,marks,max_marks,grade_points,cgpa',
        ...draft.rows.map(row=>row.values.map(v=>'"'+v.replaceAll('"','""')+'"').join(','))].join('\n');
      body.append('file',new Blob([csv],{type:'text/csv'}),'reviewed.csv');
      if(action==='import' && preview){
        body.append('confirm',preview.token);
        const {data} = await apiRequest<{count:number;batch:number}>(url,{method:'POST',body});
        const message = 'Draft #'+data.batch+' saved. Review and approve it before publishing.';
        bump(v=>v+1);
        reset();
        setReceipt(message);
        toast.success(message);
        window.dispatchEvent(new Event('academic-update'));
      } else {
        setPreview((await apiRequest<Preview>(url,{method:'POST',body})).data);
      }
    } catch(e) {
      if(action!=='template')setPreview(undefined);
      setError(e instanceof Error?e.message:'Could not process results.');
    } finally {setBusy(false)}
  }

  if(!course)return <p>Add a course before uploading results.</p>;
  return <section className="vs-card p-5 space-y-5 text-sm min-w-0">
    <div className="flex gap-3 items-center">
      <PanelSketch kind="register"/>
      <div><h2>Semester results</h2><p>Upload a combined marksheet PDF or a results spreadsheet. No template required.</p></div>
    </div>
    <form className="grid gap-4 sm:grid-cols-3 items-end" onSubmit={e=>{e.preventDefault();void run('template')}}>
      <label className="sm:col-span-2 min-w-0 flex flex-col gap-2 font-semibold">Course and admission year
        <Dropdown value={course} disabled={busy} onChange={e=>{select(Number(e.target.value));reset()}}>
          {courses.map(c=><option key={c.course_id} value={c.course_id}>{c.course_name} · {c.branch} · {c.academic_year}</option>)}
        </Dropdown>
      </label>
      <label className="flex flex-col gap-2 font-semibold">Semester<Dropdown value={semester} disabled={busy} onChange={e=>{setSemester(Number(e.target.value));reset()}}>
        {Array.from({length:12},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
      </Dropdown></label>
      <details className="sm:col-span-3">
        <summary>Need a blank Excel roster?</summary>
        <label className="flex items-center gap-3 my-3">Subjects per student<input type="number" min="1" max="30" required value={subjects} disabled={busy} onChange={e=>setSubjects(e.target.value)}/></label>

        <ActionButton type="submit" variant="outline" disabled={busy} icon={<Download size={16}/>}>Download Excel roster</ActionButton>
      </details>
    </form>
    <ResultDesk key={url+'-'+revision} url={url} refresh={()=>{setPreview(undefined);bump(v=>v+1);setReceipt('');window.dispatchEvent(new Event('academic-update'))}}/>
    <div className="rounded-xl bg-[#f3f7f3] p-4 space-y-2">
      <strong>Read marksheets on this server</strong>
      <p>Upload one cohort at a time. The reader checks visible sheets and PDF pages, using English OCR for scans and local AI for unfamiliar layouts. Check extracted values before saving.</p>
      <p>SGPA and CGPA use credits and grade points (0–10). A supplied CGPA is checked against the cumulative record.</p>
    </div>
    <div className="flex flex-wrap gap-3 items-end">
      <label className="grow min-w-0">PDF, Excel or CSV · 20 MB · up to 150 PDF pages or 10,000 results
        <input ref={picker} className="mt-2 block w-full file:mr-3 file:rounded-lg file:bg-[#e5f2ea] file:px-3 file:py-2 file:font-semibold file:cursor-pointer" type="file" accept=".pdf,.xlsx,.xls,.csv" disabled={busy} onChange={e=>reset(e.target.files?.[0])}/>
      </label>
      {!draft&&<ActionButton disabled={busy||!file} icon={<FileSpreadsheet size={16}/>} onClick={()=>void run('extract')}>Extract results</ActionButton>}
    </div>
    {draft&&<>
      <ResultDraft disabled={busy} draft={draft} change={value=>{setDraft(value);setPreview(undefined);setError('')}}/>
      <ActionButton disabled={busy||!draft.rows.length} onClick={()=>void run('preview')}>Preview results</ActionButton>
    </>}
    {busy&&<p role="status">Processing results…</p>}
    {error&&<p role="alert" className="text-red-800">{error}</p>}
    {receipt&&<p role="status" className="font-semibold text-emerald-800">{receipt}</p>}
    {preview&&<div className="space-y-3">
      {preview.errors.length>0&&<div role="alert" className="rounded-xl p-4 bg-orange-50 text-orange-900">
        <strong>Resolve these errors ({preview.errors.length}) in the table and preview again. No records saved.</strong>
        <ul className="max-h-48 overflow-auto">{preview.errors.map((message,i)=><li key={i}>{message}</li>)}</ul>
      </div>}
      <h3>{preview.students.length} of {preview.eligible} eligible students · {preview.count} new results</h3>
      <p>Expand a student to check marks. Identical results are skipped. Students outside this file stay unchanged.</p>
      <div className="max-h-96 overflow-auto">
        {preview.students.map(s=><details key={s.id} className="border-b border-stone-200 p-3">
          <summary>{s.name} · {s.roll} · SGPA {s.sgpa.toFixed(2)} · CGPA {s.cgpa.toFixed(2)}</summary>
          {s.results.map(r=><p key={r.code} className="mt-2">{r.code} · {r.title} · {r.marks}/{r.max_marks} marks · {r.points}/10 points · {r.credits} credits {r.previous?'· Replaces published result':r.unchanged?'· Already recorded':''}</p>)}
        </details>)}
      </div>
      <ActionButton disabled={busy||!!preview.errors.length||!preview.count} onClick={()=>void run('import')}>Save draft · {preview.count} results</ActionButton>
    </div>}
  </section>;
}
