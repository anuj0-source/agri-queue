import { useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { downloadFile } from '../api/client';
import { ActionButton } from './ActionButton';

const reports = [
  ['enrolment','Student enrolment','Student records by course, with masked APAAR IDs'],
  ['compliance','Intake compliance','Approved seats, additional seats and actual enrolment'],
  ['progress','Progression and alumni','Academic holds, graduation dates, alumni destinations and certificate serials'],
  ['institution','Institutions','Institution registry, location and approval status'],
  ['anomalies','Anomaly findings','Detected issues and investigation status'],
  ['quality_scores','Data quality','Institution scores and recommendations'],
];

export function ReportLibrary({national=false}:{national?:boolean}){
  const [pending,setPending]=useState('');
  const [error,setError]=useState('');
  async function exportReport(type:string,format:string){
    setPending(type+format);
    setError('');
    try{
      await downloadFile('/analytics/reports/export?report_type='+type+'&format='+format,
        (national?'vidya_setu_':'institution_')+(type==='enrolment'&&!national?'enrolments':type)+'.'+format);
    }catch{setError('Download failed. Please try again.');}
    finally{setPending('');}
  }
  return <section className="vs-card library">
    <header>
      <h2>{national?'National reports':'Institution reports'}</h2>
      {national && <ActionButton icon={<FileSpreadsheet size={16}/>} disabled={!!pending}
        onClick={()=>exportReport('executive_bundle','xlsx')}>Download workbook (.xlsx)</ActionButton>}
    </header>
    {error&&<p role="alert">{error}</p>}
    {reports.slice(0,national?reports.length:3).map(([type,title,description],index)=>
      <article key={type}>
        <span aria-hidden="true">{String(index+1).padStart(2,'0')}</span>
        <div><h3>{title}</h3><p>{description}</p></div>
        <div className="flex gap-2">{['csv','xlsx'].map(format=>{
          const label=format==='csv'?'CSV':'Excel';
          return <ActionButton key={format} size="sm" variant="outline" disabled={!!pending}
            aria-label={'Download '+title+' as '+label} onClick={()=>exportReport(type,format)}
            icon={<Download size={14}/>}>{pending===type+format?'Saving…':label}</ActionButton>;
        })}</div>
      </article>)}
  </section>;
}
