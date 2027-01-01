import {Transfers} from './Transfers';
import {ArrowLeftRight} from 'lucide-react';
import '../styles/edition.css';
import { PageHeading } from './PageHeading';
import { Security, Cases } from './Workflows';
import { KeyRound, MessagesSquare } from 'lucide-react';
import { Notifications } from './Notifications';
import {
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { UserProfile } from '../types/api';
import { VidyaSetuLogo } from './BrandLogo';


export interface NavItem {
  id: string;
  label: string;
  icon: ReactNode;
  badge?: number | string;
  section?: string;
}

interface AppShellProps {
  user: UserProfile;
  title: string;
  subtitle?: string;
  navItems: NavItem[];
  activeNav: string;
  onSelectNav: (id: string, target?:string) => void;
  onLogout: () => void;
  onRefresh: () => void;
  children: ReactNode;
}

export function AppShell({
  user,
  title,
  subtitle,
  navItems,
  activeNav,
  onSelectNav,
  onLogout,
  onRefresh,
  children,
}: AppShellProps) {
  const [extra,setExtra]=useState('');
  const [focus,setFocus]=useState<number>();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeNav]);

  const initials = user.full_name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const links=[...navItems];
  links.push({id:'transfers',label:'Transfers',section:'Account',icon:<ArrowLeftRight size={16}/>});
  if(user.role!=='STUDENT')links.push({id:'cases',label:'Review cases',section:'Account',icon:<MessagesSquare size={16}/>});
  links.push({id:'security',label:'Account security',section:'Account',icon:<KeyRound size={16}/>});
  const page=links.find(item=>item.id===(extra||activeNav));
  function go(id:string,caseId?:number,target?:string){
    setFocus(caseId);
    if(id==='transfers'||id==='cases'||id==='security')setExtra(id);
    else {setExtra('');onSelectNav(id,target);}
    close();
    window.scrollTo(0,0);
  }
  const role = user.role === 'AICTE_ADMIN' ? 'AICTE' : user.role === 'STUDENT' ? 'Student' : 'Institution';
  const close = () => setMobileOpen(false);
  return <div className={'workspace' + (collapsed ? ' compact' : '') + (mobileOpen ? ' mobile-open' : '')}
    onKeyDown={e => { if (e.key === 'Escape') close(); }}>
    {mobileOpen && <button className="scrim" aria-label="Close menu" onClick={close} />}
    <aside className="rail">
      <div className="rail-top"><VidyaSetuLogo />
        <button aria-label="Close navigation menu" onClick={close} className="mobile-toggle"><X size={20}/></button>
      </div>
      <nav aria-label="Main navigation">
        {links.map((item,i)=><div key={item.id}>
          {item.section && (i === 0 || links[i-1].section !== item.section) && <p className="rail-section">{item.section}</p>}
          <button aria-current={page?.id === item.id ? 'page' : undefined} aria-label={item.label} title={item.label}
            onClick={()=>{go(item.id);}}>
            {item.icon}<span>{item.label}</span>
            {!!item.badge && <b>{item.badge}</b>}
          </button>
        </div>)}
      </nav>
      <button className="rail-collapse" onClick={()=>setCollapsed(!collapsed)} aria-label={collapsed?'Expand sidebar':'Collapse sidebar'}>
        {collapsed ? <PanelLeftOpen size={17}/> : <><PanelLeftClose size={17}/>Collapse sidebar</>}
      </button>
      <div className="account">
        <b>{initials}<i aria-hidden="true"/></b>
        <div><strong>{user.full_name}</strong><span>{user.role === 'STUDENT' ? 'Student' : role + ' admin'}</span></div>
        <button title="Sign out" aria-label="Sign out" onClick={onLogout}><LogOut size={17}/></button>
      </div>
    </aside>
    <div className="workpage">
      <header className="mast">
        <button className="mobile-toggle" onClick={()=>setMobileOpen(true)} aria-label="Open navigation menu"><Menu size={21}/></button>
        <span title={subtitle}>{role === 'Institution' ? title : role === 'AICTE' ? 'AICTE administration' : 'Student portal'}</span>
        <div className="relative"><Notifications role={user.role} go={go} refresh={onRefresh} logout={onLogout}/></div>
      </header>
      <main className="content" data-page={page?.id}>
        {page && page.id !== 'dashboard' && <PageHeading page={page.id} student={user.role==='STUDENT'}/>}
        {extra==='transfers'?<Transfers role={user.role}/>:extra==='security'?<Security admin={user.role==='AICTE_ADMIN'} studentEmail={user.role==='STUDENT'?user.email:undefined}/>:extra==='cases'?<Cases key={focus} admin={user.role==='AICTE_ADMIN'} focus={focus}/>:children}
      </main>
    </div>
  </div>;
}
