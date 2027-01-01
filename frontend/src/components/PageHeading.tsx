const headings: Record<string, [string,string]> = {
  students: ['Student directory','register'],
  institutions: ['Institution directory','college'],
  uploads: ['Bulk upload','file'],
  courses: ['Courses & intake','books'],
  warnings: ['Pending issues','review'],
  profile: ['Institution profile','college'],
  reports: ['Reports','file'],
  analytics: ['Analytics','chart'],
  anomalies: ['Anomalies','review'],
  settings: ['Audit trail','register'],
  transfers: ['Student transfers','file'],
  cases: ['Review cases','mail'],
  security: ['Account security','key'],
  student: ['Student profile','books'],
};

// Small, two-colour illustrations based on a registrar's desk.
export function DeskPrint({subject}:{subject:string}) {
  const pine='#194f43', paper='#fff9e9', ochre='#e6aa60', sage='#a9c7b3';
  return <svg className="desk-print" viewBox="0 0 180 88" fill="none" stroke={pine} strokeWidth="1.6"
    strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    <ellipse cx="92" cy="77" rx="76" ry="4" fill="#e4e5d9" stroke="none"/>
    <circle cx="115" cy="40" r="34" fill="#f5e8ce" stroke="none"/>
    <path d="M9 76h160m-144 5h41m63 0h19" stroke="#719587" strokeWidth="1"/>
    {subject==='college'?<>
      <path d="M31 43h118v32H31Z" fill={sage}/>
      <path d="M25 44l65-31 65 31Z" fill={paper}/><path d="M44 39l46-21 46 21Z" fill={ochre}/>
      <circle cx="90" cy="31" r="5" fill={paper}/>
      {[38,57,76,95,114,133].map(x=><path key={x} d={`M${x} 72V54a5 5 0 0 1 10 0v18Z`} fill={pine}/>)}
      <path d="M26 72h128v4H26Z" fill={paper}/>
    </>:subject==='books'||subject==='key'?<>
      {[[35,60,95,pine],[45,45,102,ochre],[30,29,95,sage]].map(([x,y,w,color],i)=>
        <g key={i} transform={`translate(${x} ${y})`}>
          <path d={`M${w} 0H8a8 8 0 0 0 0 16H${w}Z`} fill={String(color)}/>
          <path d={`M${w} 3H28v10H${w}q-4-5 0-10`} fill={paper}/>
          <path d="M10 3v10m5-10v10" stroke={paper}/>
        </g>)}
      {subject==='key'?<g transform="translate(64 14) rotate(25)">
        <path fill={ochre} fillRule="evenodd" d="M14 0a14 14 0 1 0 0 8h25v6h8V8h6V0Zm-9 4a5 5 0 1 1-10 0 5 5 0 0 1 10 0"/>
      </g>:<path d="M92 32v22l6-5 6 5V32Z" fill="#ba6347"/>}
    </>:<>
      <g transform="rotate(-8 89 46)">
        <path d="M52 15h75v56H52Z" fill={sage}/>
        <path d="M58 10h63v57H58Z" fill={paper}/>
        <path d="M68 20h19m-19 6h41" />
        {subject==='chart'?<path d="M68 57V45h9v12Zm15 0V37h9v20Zm15 0V31h9v26Z" fill={sage}/>:<>
          <path d="M68 34h42M68 42h42M68 50h42M68 58h34" stroke="#7fa395"/>
          {subject==='register'&&<path d="M75 32v27m19-27v27" stroke="#7fa395"/>}
        </>}
      </g>
      {subject==='mail'||subject==='file'?<g>
        <path d="M38 33h30l8 7h64l-6 36H42Z" fill={pine}/>
        <path d="M32 43h108l-6 33H42Z" fill={ochre}/>
        {subject==='mail'?<path d="M33 43l53 24 53-24M42 76l29-16m63 16-33-16"/>:<path d="M49 50h32v8H49Z" fill={paper}/>}
      </g>:subject==='review'?<>
        <path d="M123 56l23 16" stroke={pine} strokeWidth="9"/>
        <circle cx="110" cy="46" r="21" fill={ochre}/><circle cx="110" cy="46" r="16" fill="#edf5ed"/>
        <path d="M102 46l6 5 10-11" strokeWidth="2.5"/>
      </>:<path d="M114 72l3-11 27-37 7 5-27 37Z M117 61l7 5m15-35 7 5" fill={ochre}/>}
    </>}
    <path d="M20 75q1-19 12-27m-10 20Q5 65 9 51q10 4 13 17m-2 7q4-16 16-14-3 11-16 14" fill={sage}/>
  </svg>;
}

export function PageHeading({page,student}:{page:string;student:boolean}){
  const [title,subject]=headings[student&&page==='profile'?'student':page];
  return <div className="page-heading">
    <div><time>{new Intl.DateTimeFormat('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format()}</time>
    <h1>{title}</h1></div><DeskPrint subject={subject}/>
  </div>;
}
