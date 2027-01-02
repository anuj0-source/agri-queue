import {Dropdown} from './Dropdown';
import {useEffect, useRef, useState, type FormEvent} from 'react';
import {PromotionReview} from './PromotionReview';
import {toast} from './toastStore';
import {AlertCircle, Check, CheckCircle2, Copy, Mail, Pencil, Send} from 'lucide-react';
import {apiRequest, downloadFile} from '../api/client';
import type {EnrolmentRecord, IntakeSummary, StudentWalletData} from '../types/api';
import {ActionButton as Button} from './ActionButton';
import {useConfirmation} from './useConfirmation';
import './workflows.css';

const errorText = (e:unknown) => e instanceof Error ? e.message : 'Could not complete request.';
const post = async <T,>(url:string,body:unknown,method='POST') =>
  (await apiRequest<T>(url,{method,body:JSON.stringify(body)})).data;

function useRows<T>(path:string) {
  const [rows,setRows]=useState<T[]>([]);
  const [error,fail]=useState('');
  const [revision,set]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const refresh=()=>set(n=>n+1);
    window.addEventListener('academic-update',refresh);
    apiRequest<T[]>(path,{signal:controller.signal}).then(r=>setRows(r.data)).catch(e=>{
      if(!controller.signal.aborted) fail(errorText(e));
    });
    return ()=>{controller.abort();window.removeEventListener('academic-update',refresh);};
  },[path,revision]);
  async function save(fn:()=>Promise<unknown>){
    fail('');
    try{await fn();set(n=>n+1);}catch(e){fail(errorText(e));}
  }
  return {rows,save,error:error && <p role="alert">{error}</p>};
}

export function Redeem({back,forgot,institution}:{back:()=>void;forgot:boolean;institution:boolean}) {
  const [code,setCode]=useState('');
  const [email,setEmail]=useState('');
  const [mail,setMail]=useState(forgot);
  const [requested,setRequested]=useState(false);
  const [error,fail]=useState('');
  const [busy,setBusy]=useState(false);
  const request = mail && !requested;
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    setBusy(true);
    fail('');
    try{
      if(request){
        await post('/accounts/forgot',{email});
        setRequested(true);
      } else {
        const fields=Object.fromEntries(new FormData(e.currentTarget));
        setCode(await post<string>(mail?'/accounts/reset-by-email':'/accounts/redeem',fields));
      }
    } catch(err){fail(errorText(err));}
    finally {setBusy(false);}
  }
  return <form onSubmit={submit}>
    <h2>{code?'Account ready':mail?'Reset password':forgot?'Recover account':institution?'Activate institution account':'Activate student account'}</h2>
    {code?<Recovery code={code}/>:<>
      <p>{request?'Enter your sign-in address to request a reset code.':mail?
        'If this account is active, check your inbox for a code valid for 15 minutes.':
        forgot ? 'Use a saved recovery code or an administrator reset code. Recovery resets your authenticator.' :
        institution ? 'Enter the institution email registered by AICTE and the code sent to that inbox. Codes expire after 30 minutes.' :
        'Use your admission email and the activation code sent to your inbox.'}</p>
      <label>Email address<input name="email" required type="email" value={email} readOnly={mail && requested} onChange={e=>setEmail(e.target.value)}/></label>
      {!request && <>
        <label>One-time code<input required name="code" minLength={16} autoComplete="off"/></label>
        {mail && <label>Authenticator code if enabled<input name="otp" inputMode="numeric" maxLength={6}/></label>}
        <label>New password<input required type="password" name="next_password" minLength={6} autoComplete="new-password" placeholder="6 or more characters"/></label>
      </>}
      {error && <p role="alert">{error}</p>}
      <button className="submit" disabled={busy}>{request?'Email reset code':'Set password'}</button>
      {forgot && <Button variant="ghost" onClick={()=>{setMail(!mail);setRequested(false);fail('')}}>
        {mail?'Use a recovery or administrator code':'Request an email code'}
      </Button>}
    </>}
    <Button variant="ghost" onClick={back}>Back to sign in</Button>
  </form>;
}

export function Recovery({code}:{code:string}){
  return <div className="secret-box">Store this single-use recovery code privately before leaving.
    <code>{code}</code>Previous recovery codes are invalid.</div>;
}

function IssuedCode({code, hide}: {code: string; hide: () => void}) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'blocked'>('idle');
  useEffect(() => {
    if (status !== 'copied') return;
    const timer = window.setTimeout(() => setStatus('idle'), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus('copied');
    } catch {
      setStatus('blocked');
    }
  }

  return <div className="secret-box">
    <code>{code}</code>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" onClick={copy} icon={status === 'copied' ? <Check size={15}/> : <Copy size={15}/>}>
        <span aria-live="polite">{status === 'copied' ? 'Copied!' : 'Copy code'}</span>
      </Button>
      <Button size="sm" variant="outline" onClick={hide}>Hide code</Button>
    </div>
    {status === 'blocked' && <p role="alert">Clipboard unavailable. Select the code above and copy it manually.</p>}
  </div>;
}

type InvitationSnapshot = {
  id: number;
  email: string;
  has_email: boolean;
  status: 'Activated' | 'External' | 'Queued' | 'Sent' | 'Failed' | 'Expired' | 'Manual' | 'Unsent';
  eligible: boolean;
  configured: boolean;
};

const ACTIVATION_BADGE: Record<InvitationSnapshot['status'], { label: string; cls: string }> = {
  Activated: { label: 'Activated', cls: 'status status-good' },
  Sent: { label: 'Code sent', cls: 'status status-good' },
  Queued: { label: 'Queued for delivery', cls: 'status status-review' },
  Failed: { label: 'Delivery failed', cls: 'status status-risk' },
  Expired: { label: 'Previous code expired', cls: 'status status-review' },
  Manual: { label: 'Ready to send', cls: 'status' },
  Unsent: { label: 'Ready to send', cls: 'status' },
  External: { label: 'External admission', cls: 'status' },
};

function StudentActivation({ eid, expanded }: { eid: number; expanded?: boolean }) {
  const [info, setInfo] = useState<InvitationSnapshot | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [editingEmail, setEditingEmail] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [promptMissing, setPromptMissing] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const { ask, confirmation } = useConfirmation();
  const loading = !loaded;

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<InvitationSnapshot>(`/accounts/invitations/${eid}`, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        setInfo(res.data);
        setEmailInput(res.data.email);
        setEditingEmail(false);
        setPromptMissing(false);
      })
      .catch((err) => {
        if (!controller.signal.aborted) fail(errorText(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoaded(true);
      });
    return () => controller.abort();
  }, [eid]);

  // Refresh status shortly after queuing so "Queued" flips to "Code sent" when the mail worker finishes.
  useEffect(() => {
    if (info?.status !== 'Queued') return;
    const controller = new AbortController();
    const t1 = window.setTimeout(() => {
      apiRequest<InvitationSnapshot>(`/accounts/invitations/${eid}`, { signal: controller.signal })
        .then((res) => { if (!controller.signal.aborted) setInfo(res.data); })
        .catch(() => {});
    }, 2200);
    const t2 = window.setTimeout(() => {
      apiRequest<InvitationSnapshot>(`/accounts/invitations/${eid}`, { signal: controller.signal })
        .then((res) => { if (!controller.signal.aborted) setInfo(res.data); })
        .catch(() => {});
    }, 5200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      controller.abort();
    };
  }, [eid, info?.status]);

  async function handleSaveEmail(e: FormEvent) {
    e.preventDefault();
    const next = emailInput.trim();
    if (!next) return;
    setBusy(true);
    fail('');
    try {
      const res = await post<InvitationSnapshot>(`/accounts/invitations/${eid}`, { email: next }, 'PATCH');
      setInfo(res);
      setEmailInput(res.email);
      setEditingEmail(false);
      setPromptMissing(false);
      toast.success(`Student email saved (${res.email}).`);
    } catch (err) {
      fail(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSendCode() {
    if (!info) return;
    if (!info.has_email || !info.email) {
      setPromptMissing(true);
      setEditingEmail(true);
      toast.warning('Add email first before sending an activation code.', { title: 'Add email first' });
      window.requestAnimationFrame(() => emailRef.current?.focus());
      return;
    }
    const resend = info.status === 'Sent' || info.status === 'Queued' || info.status === 'Expired' || info.status === 'Failed';
    if (
      !(await ask({
        title: resend ? 'Resend activation code?' : 'Send activation code?',
        description: `A new one-time activation code valid for 30 minutes will be emailed to ${info.email}. Any earlier code will expire.`,
        action: resend ? 'Resend code' : 'Send code',
        tone: 'send',
      }))
    ) {
      return;
    }
    setBusy(true);
    fail('');
    try {
      await post(`/accounts/invitations/${eid}`, {});
      setInfo({ ...info, status: 'Queued' });
      toast.success(info.email, {title:'Activation code queued', artwork:'mail'});
    } catch (err) {
      fail(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const canResend = info && ['Sent', 'Queued', 'Expired', 'Failed'].includes(info.status);

  return (
    <details open={expanded} className="workflow">
      <summary>Student activation</summary>
      <p>
        Send a one-time activation code directly to the student’s registered email address. The code remains valid for 30 minutes and is never shown on screen.
      </p>

      {loading && <p className="activation-loading">Checking student activation status…</p>}

      {!loading && info && info.status === 'Activated' && (
        <div className="activation-box activation-box-good" role="status">
          <span className="activation-icon"><CheckCircle2 size={18} /></span>
          <div className="activation-copy">
            <div className="activation-head">
              <strong>Student account is active</strong>
              <span className={ACTIVATION_BADGE.Activated.cls}>{ACTIVATION_BADGE.Activated.label}</span>
            </div>
            <p>This student has already completed account activation and can manage sign-in or password recovery from the portal.</p>
          </div>
        </div>
      )}

      {!loading && info && info.status !== 'Activated' && !info.eligible && (
        <div className="activation-box" role="status">
          <span className="activation-icon"><Mail size={18} /></span>
          <div className="activation-copy">
            <strong>Managed by original admitting institution</strong>
            <p>Only the institution that recorded the student’s first active admission can send initial activation emails.</p>
          </div>
        </div>
      )}

      {!loading && info && info.status !== 'Activated' && info.eligible && (
        <div className="activation-panel">
          {info.has_email ? (
            <div className="activation-box">
              <span className="activation-icon"><Mail size={18} /></span>
              <div className="activation-copy">
                <div className="activation-head">
                  <span className="activation-eyebrow">Registered student email</span>
                  <span className={ACTIVATION_BADGE[info.status].cls}>{ACTIVATION_BADGE[info.status].label}</span>
                </div>
                <strong className="activation-address">{info.email}</strong>
              </div>
              {!editingEmail && (
                <Button
                  size="xs"
                  variant="outline"
                  icon={<Pencil size={13} />}
                  disabled={busy}
                  onClick={() => {
                    setEmailInput(info.email);
                    setEditingEmail(true);
                    window.requestAnimationFrame(() => emailRef.current?.focus());
                  }}
                >
                  Change email
                </Button>
              )}
            </div>
          ) : (
            <div className={'activation-box activation-box-warn' + (promptMissing ? ' activation-box-pulse' : '')} role="status">
              <span className="activation-icon"><AlertCircle size={18} /></span>
              <div className="activation-copy">
                <div className="activation-head">
                  <strong>Add email first</strong>
                  <span className="status status-review">Email not added</span>
                </div>
                <p>No email address is added for this student yet. Add a student email address first to send their activation code.</p>
              </div>
              {!editingEmail && (
                <Button
                  size="xs"
                  variant="outline"
                  icon={<Mail size={13} />}
                  onClick={() => {
                    setEditingEmail(true);
                    window.requestAnimationFrame(() => emailRef.current?.focus());
                  }}
                >
                  Add email
                </Button>
              )}
            </div>
          )}

          {editingEmail && (
            <form className="activation-email-form" onSubmit={handleSaveEmail}>
              <label htmlFor={`act-email-${eid}`}>
                {info.has_email ? 'Update student email address' : 'Student email address'}
              </label>
              <div className="activation-email-row">
                <input
                  ref={emailRef}
                  id={`act-email-${eid}`}
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="student@example.edu"
                />
                <Button type="submit" size="sm" disabled={busy}>
                  {busy ? 'Saving…' : 'Save email'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setEditingEmail(false);
                    setEmailInput(info.email);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {!info.configured && (
            <p className="activation-note" role="status">
              Outgoing mail is not configured yet. Queued activation codes will be delivered automatically once SMTP settings are active.
            </p>
          )}

          <div className="activation-actions">
            <Button
              size="sm"
              variant="primary"
              disabled={busy}
              icon={<Send size={14} />}
              onClick={() => void handleSendCode()}
            >
              {busy && !editingEmail
                ? 'Sending…'
                : canResend
                ? 'Resend activation code'
                : 'Send activation code'}
            </Button>
          </div>
        </div>
      )}

      {error && <p role="alert">{error}</p>}
      {confirmation}
    </details>
  );
}

export function IssueCode({eid,expanded}:{eid?:number;expanded?:boolean}){
  const [code,set]=useState('');
  const [error,fail]=useState('');
  const {ask,confirmation}=useConfirmation();
  if (eid !== undefined) {
    return <StudentActivation key={eid} eid={eid} expanded={expanded} />;
  }
  return <details open={expanded} className="workflow">
    <summary>Issue an account reset</summary>
    <p>Verify the recipient’s identity first. Give the code to them privately. It expires after 30 minutes.</p>
    <form onSubmit={async e=>{
      e.preventDefault();
      const email=new FormData(e.currentTarget).get('email');
      if(!await ask({title:'Issue a one-time code?',description:'This replaces any outstanding code and cancels queued email delivery. Share it only with the verified account owner.',action:'Issue code',tone:'send'}))return;
      try{set(await post<string>('/accounts/issue',{email}));fail('');}
      catch(err){set('');fail(errorText(err));}
    }}>
      <input type="email" name="email" required placeholder="Student or institution login email"/>
      <Button size="sm" type="submit">Get reset code</Button>
    </form>
    {code && <IssuedCode key={code} code={code} hide={()=>set('')}/>}
    {error && <p role="alert">{error}</p>}{confirmation}
  </details>;
}

export function Security({admin,studentEmail}:{admin:boolean;studentEmail?:string}){
  const [mfa,setMfa]=useState(false);
  const [key,setKey]=useState('');

  const [error,fail]=useState('');
  useEffect(()=>{apiRequest<{mfa:boolean}>('/accounts/security').then(r=>setMfa(r.data.mfa)).catch(e=>fail(errorText(e)));},[]);
  return <section className="vs-card workflow">
    <h2>Sign-in settings</h2>

      <p>Authenticator verification is {mfa?'enabled':'off'}. Changing your security settings signs out existing sessions.</p>
      <form onSubmit={async e=>{
        e.preventDefault();
        const data=Object.fromEntries(new FormData(e.currentTarget));
        const action=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
        if(!action)return;
        try{
          const result=await post<string>('/accounts/security/'+action,data);
          if(action==='setup')setKey(result);else window.dispatchEvent(new CustomEvent('recovery-issued',{detail:result}));
          fail('');
        }catch(err){fail(errorText(err));}
      }}>
        <label>Current password<input type="password" name="password" required autoComplete="current-password"/></label>
        {key && <div className="secret-box">Add this setup key to your authenticator as a time-based account.<code>{key}</code></div>}
        {(key||mfa) && <label>Authenticator code<input name="otp" inputMode="numeric" pattern="[0-9]{6}" required/></label>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" value={mfa?'disable':key?'enable':'setup'}>{mfa?'Disable authenticator':key?'Verify and enable':'Set up authenticator'}</Button>
          <Button type="submit" variant="outline" value="recovery">Replace recovery code</Button>
        </div>
        <label>New password<input name="next_password" type="password" minLength={6} placeholder="Only for password changes (6+ characters)" autoComplete="new-password"/></label>
        <Button type="submit" variant="outline" value="password">Change password</Button>
      </form>
      {error && <p role="alert">{error}</p>}
      {studentEmail && <EmailChange current={studentEmail} mfa={mfa}/>}
      {admin && <IssueCode/>}
  </section>;
}

type Thread={id:number;state:string;title:string;institution:string;messages:{sender:string;state:string;body:string;date:string}[]};
export function Cases({admin,focus}:{admin:boolean;focus?:number}){
  const {rows,save,error}=useRows<Thread>('/cases');
  const {ask,confirmation}=useConfirmation();
  return <div className="space-y-3">{confirmation}{error}
    {!rows.length && <section className="vs-card empty-cases"><h2>No review requests yet</h2><p>{admin?'Requests you send from Anomalies will appear here with each institution’s response.':'Requests from AICTE will appear here. Open a case to reply and track the decision.'}</p></section>}
    {[...rows].sort((a,b)=>Number(b.id===focus)-Number(a.id===focus)).map(t=><details key={t.id} open={t.id===focus} className="vs-card workflow">
      <summary>#{t.id} · {t.institution} · {t.title} <small>{t.state.toLowerCase()}</small></summary>
      {t.messages.map((m,i)=><div key={i} className="thread-entry">
        <strong>{m.sender}</strong> · {m.state.toLowerCase()} · {new Date(m.date).toLocaleString()}<p>{m.body}</p>
      </div>)}
      {t.state!=='CLOSED' && (admin||t.state==='REQUESTED') && <form onSubmit={async e=>{
        e.preventDefault();
        const form=e.currentTarget;
        const state=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
        if(!state)return;
        if(state==='CLOSED'&&!await ask({title:'Close this case?',description:'The institution will receive your final response. Enrolments will stay unchanged.',action:'Close case',tone:'approve'}))return;
        await save(async()=>{await post('/cases/'+t.id,{body:new FormData(form).get('body'),state,revision:t.messages.length});form.reset();});
      }}>
        <textarea required name="body" minLength={3} maxLength={1000} placeholder={admin?'Follow-up or final decision':'Explain what you checked or corrected'}/>
        <div className="flex flex-wrap gap-2">{admin?<><Button type="submit" value="REQUESTED">Request changes</Button>
          <Button type="submit" value="CLOSED" variant="outline">Close case</Button></>:<Button type="submit" value="RESPONDED">Send response</Button>}</div>
      </form>}
    </details>)}
  </div>;
}

type Plan={course_id:number;first:string;maximum:number;months:number;enabled:boolean};
export function Progression({courses}:{courses:IntakeSummary[]}){
  const {rows,save,error}=useRows<Plan>('/schedules');
  const panel=useRef<HTMLDetailsElement>(null);
  const [saving,setSaving]=useState(false);
  const [cid,set]=useState(0);
  const plan=rows.find(p=>p.course_id===cid);
  const {ask,confirmation}=useConfirmation();
  return <details ref={panel} className="vs-card workflow">
    <summary>Semester progression</summary>
    <p>Save a course calendar for graduation checks. Enable automation for scheduled advancement or leave it off for batch promotion. Set required subjects in Bulk upload → Semester results to require passing grades before promotion.</p>
    <Dropdown aria-label="Course for progression" disabled={saving} value={cid} onChange={e=>set(+e.target.value)}>
      <option value={0}>Choose a course</option>{courses.map(c=><option key={c.course_id} value={c.course_id}>{c.course_name} · {c.branch} · {c.academic_year}</option>)}
    </Dropdown>
    {!!cid && <form key={cid+JSON.stringify(plan)} onSubmit={async e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget);
      if(!await ask({title:'Save semester plan?',description:data.has('enabled')?'Any overdue advances will apply immediately. Earlier semesters will not be restored.':'Automatic promotion will be off. Review and promote eligible students manually.',action:'Save plan',tone:'approve'}))return;
      setSaving(true);
      await save(async()=>{
        await post('/schedules/'+cid,{
          first:data.get('first'), months:Number(data.get('months')),
          maximum:Number(data.get('maximum')), enabled:data.has('enabled')
        },'PUT');
        if(panel.current){
          panel.current.open=false;
          panel.current.querySelector('summary')?.focus();
        }
        toast.success('Semester schedule saved.');
      });
      setSaving(false);
    }}>
      <label>Semester 2 begins<input name="first" type="date" required defaultValue={plan?.first}/></label>
      <label>Months per semester<input name="months" type="number" min={1} max={12} required defaultValue={plan?.months??6}/></label>
      <label>Final semester<input name="maximum" type="number" required min={2} max={12} defaultValue={plan?.maximum??8}/></label>
      <label><input name="enabled" type="checkbox" defaultChecked={plan?.enabled??false}/> Enable automatic promotion</label>
      <Button type="submit" disabled={saving}>{saving?'Saving…':'Save schedule'}</Button>
    </form>}
    {plan && !plan.enabled && <PromotionReview key={cid} courseId={cid} maximum={plan.maximum}/>}
    {error}{confirmation}
  </details>;
}

type Award={id:number;institution:string;course:string;title:string;attached:boolean;kind:string;editable:boolean;awarded:string;semester:number};
export function Records({sid,student,expanded}:{sid:number;student?:EnrolmentRecord;expanded?:boolean}){
  const {rows,save,error}=useRows<Award>('/achievements/'+sid);
  const {ask,confirmation}=useConfirmation();
  const edit=student && ['ACTIVE','COMPLETED'].includes(student.enrolment_status);
  return <details open={expanded} className="vs-card workflow">
    <summary>Results, qualifications and graduation documents ({rows.length})</summary>
    {expanded&&!rows.length&&!edit&&<p>No documents recorded yet.</p>}
    {rows.map(a=><div className="thread-entry"  key={a.id}>
      <strong>{a.kind} · {a.title}</strong>
      <p>{a.institution} · {a.course} · Semester {a.semester} · {a.awarded}</p>
      {a.attached && <Button size="sm" variant="outline" onClick={()=>save(()=>downloadFile('/achievements/'+sid+'/'+a.id+'/file','academic-record.pdf'))}>Download PDF</Button>}
      {a.editable && <Button variant="danger" size="sm" onClick={async()=>{
        if(await ask({title:'Withdraw academic entry?',description:a.title,action:'Withdraw',tone:'danger'}))await save(()=>apiRequest('/achievements/'+a.id,{method:'DELETE'}));
      }}>Withdraw entry</Button>}
    </div>)}
    {edit && <form onSubmit={e=>{
      e.preventDefault();
      const form=e.currentTarget;
      void save(async()=>{await apiRequest('/achievements/'+student.id,{method:'POST',body:new FormData(form)});form.reset();});
    }}>
      <strong>New entry · {student.branch}</strong>
      <Dropdown name="kind"><option>Result</option><option>Qualification</option><option>Graduation</option></Dropdown>
      <input required name="title" placeholder="Result or qualification" maxLength={300}/>
      <label>Semester<input type="number" name="semester" defaultValue={student.current_semester} min={1} max={12} required/></label>
      <label>Award date<input name="awarded" type="date" required min={student.admission_date}/></label>
      <label>Optional PDF · 3 MB maximum<input name="document" type="file" accept="application/pdf"/></label>
      <Button type="submit">Add entry</Button>
    </form>}
    {error}{confirmation}
  </details>;
}

type Consent={institution_id:number;name:string;created:string;granted:boolean};
export function ConsentSettings({wallet}:{wallet:StudentWalletData}){
  const {rows,save,error}=useRows<Consent>('/consents');
  const {ask,confirmation}=useConfirmation();
  const names=new Map(wallet.enrolments.map(e=>[e.institution_id,e.institution_name]));
  return <details className="vs-card workflow">
    <summary>Academic record sharing</summary>
    <p>Allow an institution to see results and documents from your other institutions for academic review. Turning this off stops future access. Its own records and AICTE monitoring are unaffected.</p>
    {[...names].map(([id,name])=>{
      const enabled=rows.find(r=>r.institution_id===id)?.granted;
      return <div key={id} className="flex flex-wrap gap-2 items-center justify-between">{name}
        <Button variant="outline" size="sm" onClick={async()=>{
          if(await ask({title:enabled?'Stop sharing?':'Share academic records?',description:name,action:enabled?'Stop sharing':'Allow access',tone:enabled?'danger':'approve'}))
            await save(()=>post('/consents/'+id+'?granted='+!enabled,{}));
        }}>{enabled?'Stop sharing':'Allow access'}</Button></div>;
    })}
    {rows.map((r,i)=><p key={i}>{r.name} · {r.granted?'Granted':'Revoked'} · {new Date(r.created).toLocaleString()}</p>)}
    {error}{confirmation}
  </details>;
}


function EmailChange({current,mfa}:{current:string;mfa:boolean}){
  const [address,setAddress]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,fail]=useState('');
  return <details>
    <summary>Change sign-in email</summary>
    <p>Current email · {current}</p>
    <form key={address} onSubmit={async e=>{
      e.preventDefault();
      const fields=Object.fromEntries(new FormData(e.currentTarget));
      setBusy(true);fail('');
      try {
        if(address){
          const recovery=await post<string>('/accounts/email/confirm',{email:address,code:fields.code});
          window.dispatchEvent(new CustomEvent('recovery-issued',{detail:recovery}));
        }else{
          await post('/accounts/email/request',fields);
          setAddress(String(fields.email).trim());
        }
      }catch(err){fail(errorText(err))}
      finally{setBusy(false)}
    }}>
      {address?<>
        <p role="status">Enter the code sent to {address} within 15 minutes. Confirming signs you out of all sessions and replaces your recovery code.</p>
        <label>Verification code<input name="code" required minLength={16} autoComplete="one-time-code"/></label>
      </>:<>
        <label>New email address<input name="email" type="email" required/></label>
        <label>Current password<input name="password" type="password" autoComplete="current-password" required/></label>
        {mfa && <label>Authenticator code<input name="otp" inputMode="numeric" required pattern="[0-9]{6}"/></label>}
      </>}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>{address?'Verify and change email':'Send verification code'}</Button>
        {address && <Button variant="outline" disabled={busy} onClick={()=>{setAddress('');fail('')}}>Request another code</Button>}
      </div>
    </form>
  </details>;
}
