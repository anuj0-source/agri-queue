import { useEffect, useEffectEvent, useRef, useState } from 'react';
import './Notifications.css';
import { Bell, BellOff, Building2, CheckCheck, ChevronDown, FilePenLine, GraduationCap, TriangleAlert, UserMinus, Users, X } from 'lucide-react';
import { apiRequest, getStoredToken } from '../api/client';

type Notice = { id: number; message: string; created_at: string; seen: boolean; kind: string };

const types = {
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

function NoticeItem({ group }: {group: Notice[]}) {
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
        {timestamp(item.created_at)}
        {earlier.length > 0 && <details>
          <summary>{earlier.length} earlier {earlier.length === 1 ? 'alert' : 'alerts'} <ChevronDown size={13}/></summary>
          {earlier.map(n => <div key={n.id}>{timestamp(n.created_at)}</div>)}
        </details>}
      </div>
    </div>
  </li>;
}

export function Notifications({ refresh, logout }: { refresh: () => void; logout: () => void }) {
  const [rows, setRows] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const [live, setLive] = useState(false);
  const [error, setError] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [saving, setSaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function dismiss() {
    setOpen(false);
    trigger.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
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
  }, [open]);

  const update = useEffectEvent(refresh);
  const signOut = useEffectEvent(logout);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    let cursor = '';
    let timer: number;
    async function listen() {
      try {
        const res = await fetch('/api/v1/notifications/stream', {
          headers: { Authorization: 'Bearer ' + getStoredToken() }, signal,
        });
        if ([401, 403].includes(res.status)) return signOut();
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
            if (next === 'signed-out') return signOut();
            const inbox = await apiRequest<Notice[]>('/notifications', { signal });
            if (signal.aborted) return;
            setLive(true);
            setRows(inbox.data);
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
  const unread = rows.filter(row => !row.seen).length;
  async function markRead() {
    setSaving(true);
    const through = rows[0].id;
    try {
      await apiRequest('/notifications/read/' + through, { method: 'POST' });
      setRows(current => current.map(n => n.id <= through ? { ...n, seen: true } : n));
      setError('');
    } catch { setError('Could not mark messages as read. Try again.'); }
    finally { setSaving(false); }
  }
  const groups = new Map<string, Notice[]>();
  for (const row of rows) {
    if (onlyUnread && row.seen) continue;
    const key = row.kind === 'INTAKE' ? row.message : String(row.id);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return <div className="notice-root" ref={root}>
    <button ref={trigger} aria-label="Notifications" aria-expanded={open} className="notice-trigger"
      onClick={() => { setOnlyUnread(false); setOpen(!open); }}>
      <Bell size={18} />
      {unread > 0 && <span>{unread}</span>}
    </button>
    {open && <section className="notice-panel" aria-label="Notification inbox">
      <header>
        <h2>Notifications</h2>
        <span className="notice-connection" data-live={live}>{live ? 'Live' : 'Connecting…'}</span>
        <button aria-label="Close notifications" onClick={dismiss}><X size={18}/></button>
      </header>
      <div className="notice-tools">
        <button aria-pressed={!onlyUnread} onClick={()=>setOnlyUnread(false)}>All</button>
        <button aria-pressed={onlyUnread} onClick={()=>setOnlyUnread(true)}>Unread <span>{unread}</span></button>
        {unread > 0 && <button className="notice-read" disabled={saving} onClick={markRead}>
          <CheckCheck size={15}/>{saving ? 'Saving…' : 'Mark all as read'}
        </button>}
      </div>
      {error && <p role="alert">{error}</p>}
      {groups.size ? <ul key={String(onlyUnread)}>
        {Array.from(groups.values(), group => <NoticeItem key={group[0].id} group={group}/>)}
      </ul> : <div className="notice-empty">
        <BellOff size={22} />
        {onlyUnread ? 'No unread notifications' : live ? 'No notifications yet' : 'Connecting to notifications…'}
      </div>}
    </section>}
  </div>;
}
