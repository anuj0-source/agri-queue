import { useEffect, useEffectEvent, useRef, useState } from 'react';
import './Notifications.css';
import { GoldenBell } from './MastArt';
import { InboxArt } from './InboxArt';
import { useConfirmation } from './useConfirmation';
import { ArrowUpRight, Bell, Trash2, Building2, CheckCheck, ChevronDown, FilePenLine, GraduationCap, TriangleAlert, UserMinus, Users, X } from 'lucide-react';
import { apiRequest, expireSession, getStoredToken } from '../api/client';

type Notice = { target?:string; id: number; message: string; created_at: string; seen: boolean; kind: string };

const types = {
  TRANSFER: ['Student transfer', GraduationCap],
  ACTIVATION_FAILED: ['Activation email failed', Bell],
  CASE: ['Review case update', FilePenLine],
  PROGRESSION: ['Semester advanced', GraduationCap],
  CLARIFICATION: ['AICTE requests clarification', FilePenLine],
  FLAG_DECISION: ['AICTE investigation update', Users],
  REFERRAL: ['Review requested', Users],
  INTAKE: ['Intake exceeded', TriangleAlert],
  MULTIPLE_COURSES: ['Additional enrolment requested', Users],
  MULTIPLE_ALLOWED: ['Additional enrolment approved', Users],
  STUDENT_REMOVED: ['Student removed', UserMinus],
  STUDENT_UPDATE: ['Enrolment updated', GraduationCap],
  CORRECTION: ['Record correction', FilePenLine],
  INSTITUTION_STATUS: ['Institution status changed', Building2],
  INSTITUTION_REMOVED: ['Institution removed', Building2],
} as const;

function timestamp(raw: string) {
  // SQLite returns UTC timestamps without an offset.
  const date = new Date(/(Z|[+-]\d\d:\d\d)$/i.test(raw) ? raw : raw + 'Z');
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  const day = sameDay ? 'Today' : date.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
  return <time dateTime={date.toISOString()} title={date.toLocaleString()}>
    {day} · {date.toLocaleTimeString('en-US', {hour:'numeric', minute:'2-digit'})}
  </time>;
}

function NoticeItem({ group,open }: {group: Notice[];open:(item:Notice)=>void}) {
  const [item, ...earlier] = group;
  const [title, Icon] = types[item.kind as keyof typeof types] ?? ['Update', Bell];
  const unread = group.some(n => !n.seen);
  // Older notifications only store a message. Fall back to that text for other formats.
  const intake = item.kind === 'INTAKE' && item.message.match(
    /^(.+?) · (.+) \(([^()]+)\) exceeds intake by (\d+)\. (\d+) active, (\d+) regular seats and (\d+) additional seats\.$/
  );
  return <li className={unread ? 'is-unread' : ''}>
    <span className="notice-icon" data-kind={item.kind}><Icon size={17} /></span>
    <div className="notice-copy">
      <div className="notice-title">
        <strong>{intake ? 'Intake exceeded by ' + intake[4] : title}</strong>
        {unread && <span className="notice-unread" aria-label="Unread" role="img" />}
      </div>
      {intake ? <>
        <p>{intake[1]}</p>
        <p>{intake[2]} <span className="notice-year">({intake[3]})</span></p>
        <div className="notice-stats"><b>{intake[5]} enrolled</b><span>{intake[6]} regular + {intake[7]} additional {intake[7] === '1' ? 'seat' : 'seats'}</span></div>
      </> : <p>{item.message}</p>}
      <div className="notice-meta">
        <button className="notice-link" onClick={()=>open(item)}>Open {item.message.startsWith('Case #')?'case':'details'} <ArrowUpRight size={14}/></button>
        {timestamp(item.created_at)}
      </div>
        {earlier.length > 0 && <details>
          <summary>{earlier.length} earlier {earlier.length === 1 ? 'alert' : 'alerts'} <ChevronDown size={13}/></summary>
          {earlier.map(n => <div key={n.id}>{timestamp(n.created_at)}</div>)}
        </details>}
    </div>
  </li>;
}

export function Notifications({ refresh, role,go }: { role:string;go:(id:string,focus?:number,target?:string)=>void;refresh: () => void }) {
  const [more,setMore]=useState(false);
  const [unread,setUnread]=useState(0);
  const [paging,setPaging]=useState(false);
  const [rows, setRows] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const [live, setLive] = useState(false);
  const [error, setError] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [saving, setSaving] = useState(false);
  const { ask, confirmation } = useConfirmation();
  const [clearing, setClearing] = useState(false);
  const revision = useRef(0);
  const closeButton = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function dismiss() {
    setOpen(false);
    trigger.current?.focus();
  }

  useEffect(() => {
    if (!open || clearing) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') dismiss();
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open, clearing]);

  const update = useEffectEvent(refresh);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    let cursor = '';
    let timer: number;
    async function listen() {
      try {
        const token = getStoredToken();
        if (!token || signal.aborted) return;
        const res = await fetch('/api/v1/notifications/stream', {
          headers: { Authorization: 'Bearer ' + token }, signal,
        });
        if ([401, 403].includes(res.status)) return expireSession(token);
        if (!res.ok || !res.body) throw new Error();
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        while (!signal.aborted) {
          const part = await reader.read();
          if (part.done) break;
          buffer += part.value;
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            if (!frame.startsWith('data: ')) continue;
            const next = frame.slice(6);
            if (next === 'signed-out') return expireSession(token);
            const started = revision.current;
            const inbox = await apiRequest<Notice[]>('/notifications', { signal });
            if (signal.aborted) return;
            setLive(true);
            if (started === revision.current) {
              const hasMore = Boolean(inbox.meta.has_more);
              const oldest = inbox.data.at(-1)?.id ?? 0;
              setRows(current => hasMore
                ? [...inbox.data, ...current.filter(row => row.id < oldest)]
                : inbox.data);
              setUnread(Number(inbox.meta.unread));
              setMore(hasMore);
            }
            if (cursor && next !== cursor) {
              update();
              window.dispatchEvent(new Event('academic-update'));
            }
            cursor = next;
          }
        }
      } catch {
        // Reconnect and replay the current inbox after a network interruption.
      }
      if (!signal.aborted) {
        setLive(false);
        timer = window.setTimeout(listen, 2000);
      }
    }
    void listen();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, []);
  async function older(){
    if(!rows.length||paging)return;
    const started = revision.current;
    setPaging(true);
    try{
      const page=await apiRequest<Notice[]>('/notifications?before='+rows.at(-1)!.id);
      if (started !== revision.current) return;
      setRows(prev=>[...prev,...page.data]);
      setMore(Boolean(page.meta.has_more));
      setError('');
    }catch{setError('Could not load older messages.');}
    finally{setPaging(false);}
  }
  function navigate(item:Notice){
    dismiss();
    if(item.kind==='TRANSFER')return go('transfers');
    const id=item.message.match(/^Case #(\d+)/)?.[1];
    if(id)return go('cases',Number(id));
    if(role==='STUDENT')return go(item.kind==='CORRECTION'?'profile':'dashboard',undefined,item.target);
    if(item.target){
      if(role==='AICTE_ADMIN')return go(item.target.startsWith('record:')?'students':'anomalies',undefined,item.target);
      return go('warnings',undefined,item.target);
    }
    if(role==='AICTE_ADMIN')return go(['STUDENT_REMOVED','STUDENT_UPDATE'].includes(item.kind)?'students':
      item.kind.startsWith('INSTITUTION')?'institutions':'anomalies');
    go(['PROGRESSION','STUDENT_UPDATE','ACTIVATION_FAILED'].includes(item.kind)?'students':'warnings');
  }
  async function clearAll() {
    const through = rows[0].id;
    setClearing(true);
    try {
      const accepted = await ask({
        title: 'Clear all notifications?',
        description: 'This removes read and unread notifications from your inbox, including older ones. Your records and review cases stay unchanged.',
        action: 'Clear all',
        tone: 'danger',
      });
      if (!accepted) return;
      const inbox = await apiRequest<Notice[]>('/notifications/clear/' + through, { method: 'POST' });
      revision.current++;
      setRows(inbox.data);
      setUnread(Number(inbox.meta.unread));
      setMore(Boolean(inbox.meta.has_more));
      setOnlyUnread(false);
      setError('');
      closeButton.current?.focus();
    } catch {
      setError('Could not clear notifications. Try again.');
    } finally {
      setClearing(false);
    }
  }
  async function markRead() {
    setSaving(true);
    const through = rows[0].id;
    try {
      await apiRequest('/notifications/read/' + through, { method: 'POST' });
      setUnread(0);
      setRows(current => current.map(n => n.id <= through ? { ...n, seen: true } : n));
      setError('');
    } catch { setError('Could not mark messages as read. Try again.'); }
    finally { setSaving(false); }
  }
  const groups = new Map<string, Notice[]>();
  for (const row of rows) {
    if (onlyUnread && row.seen) continue;
    const key = row.kind === 'INTAKE' ? 'intake:'+row.message : String(row.id);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return <div className="notice-root" ref={root}>
    {confirmation}
    <button ref={trigger} aria-label="Notifications" aria-description={unread?unread+' unread':undefined} aria-expanded={open} className="notice-trigger"
      onClick={() => { setOnlyUnread(false); setOpen(!open); }}>
      <GoldenBell/>
      {unread > 0 && <span>{unread}</span>}
    </button>
    {open && <section className="notice-panel" aria-label="Notification inbox">
      <header>
        <div>
          <h2>Notifications</h2>
          <span className="notice-connection" data-live={live} role="status">{live ? 'Live' : 'Connecting…'}</span>
        </div>
        <InboxArt/>
        <button ref={closeButton} aria-label="Close notifications" onClick={dismiss}><X size={18}/></button>
      </header>
      <div className="notice-tools">
        <div className="notice-switch" role="group" aria-label="Filter notifications">
          <button aria-pressed={!onlyUnread} onClick={()=>setOnlyUnread(false)}>All</button>
          <button aria-pressed={onlyUnread} onClick={()=>setOnlyUnread(true)}>Unread <span>{unread}</span></button>
        </div>
        {unread > 0 && <button className="notice-read" disabled={saving || clearing || paging} onClick={markRead}>
          <CheckCheck size={15}/>{saving ? 'Saving…' : 'Mark all read'}
        </button>}
      </div>
      {error && <p role="alert">{error}</p>}
      {groups.size ? <ul key={String(onlyUnread)}>
        {Array.from(groups.values(), group => <NoticeItem key={group[0].id} group={group} open={navigate}/>)}
      </ul> : <div className="notice-empty">
        <InboxArt quiet/>
        <strong role="status">{onlyUnread ? unread ? 'Older unread notifications' : 'No unread notifications' : live ? 'Your inbox is clear' : 'Connecting…'}</strong>
        {onlyUnread && unread ? 'Load earlier notifications to see unread items.' : 'New updates will appear here.'}
      </div>}
      {rows.length > 0 && <footer>
        {more && <button className="notice-more" disabled={paging || clearing || saving} onClick={older}>
          <ChevronDown size={15}/>{paging ? 'Loading…' : 'Load earlier'}
        </button>}
        <button className="notice-clear" disabled={saving || clearing || paging} onClick={clearAll}>
          <Trash2 size={15}/>{clearing ? 'Clearing…' : 'Clear all'}
        </button>
      </footer>}
    </section>}
  </div>;
}
