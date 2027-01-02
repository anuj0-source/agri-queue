import {Transfers} from './Transfers';
import {SidebarIcon,SidebarScene,type Destination} from './SidebarArt';
import {StudentPortrait} from './StudentPortrait';
import '../styles/edition.css';
import { PageHeading } from './PageHeading';
import { Security, Cases } from './Workflows';
import '../styles/sidebar.css';
import {MailBird} from './MastArt';
import {MetricArt} from './MetricArt';
import '../styles/mast.css';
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
  id: Destination;
  label: string;
  badge?: number | string;
  section?: string;
}

interface AppShellProps {
  user: UserProfile;
  studentGender?: string | null;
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
  studentGender,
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

  const links=[...navItems];
  links.push({id:'transfers',label:'Transfers',section:'Account'});
  if(user.role!=='STUDENT')links.push({id:'cases',label:'Review cases',section:'Account'});
  links.push({id:'security',label:'Account security',section:'Account'});
  const page=links.find(item=>item.id===(extra||activeNav));
  function go(id:string,caseId?:number,target?:string){
    setFocus(caseId);
    if(id==='transfers'||id==='cases'||id==='security')setExtra(id);
    else {setExtra('');onSelectNav(id,target);}
    close();
    window.scrollTo(0,0);
  }
  const role = user.role === 'AICTE_ADMIN' ? 'AICTE' : user.role === 'STUDENT' ? 'Student' : 'Institution';
  const heading = role === 'Institution' ? title : role === 'AICTE' ? 'AICTE administration' : 'Student portal';
  const symbol = role === 'Student' ? 'Users' : role === 'AICTE' ? 'BookOpen' : 'Building2';
  const close = () => setMobileOpen(false);
  return <div className={'workspace' + (collapsed ? ' compact' : '') + (mobileOpen ? ' mobile-open' : '')}
    onKeyDown={e => { if (e.key === 'Escape') close(); }}>
    {mobileOpen && <button className="scrim" aria-label="Close menu" onClick={close} />}
    <aside className="rail" id="workspace-sidebar">
      <div className="rail-top"><VidyaSetuLogo />
        <button aria-label="Close navigation menu" onClick={close} className="mobile-toggle"><X size={20}/></button>
      </div>
      <nav aria-label="Main navigation">
        {links.map((item,i)=><div key={item.id}>
          {item.section && (i === 0 || links[i-1].section !== item.section) && <p className="rail-section">{item.section}</p>}
          <button aria-current={page?.id === item.id ? 'page' : undefined} aria-label={item.label} aria-description={item.badge?String(item.badge)+' pending':undefined} title={item.badge?item.label+' ('+item.badge+')':item.label}
            onClick={()=>{go(item.id);}}>
            <SidebarIcon id={item.id}/><span>{item.label}</span>
            {!!item.badge && <b>{item.badge}</b>}
          </button>
        </div>)}
      </nav>
      <SidebarScene/>
      <button className="rail-collapse" onClick={()=>setCollapsed(!collapsed)} aria-label={collapsed?'Expand sidebar':'Collapse sidebar'}>
        {collapsed ? <PanelLeftOpen size={17}/> : <><PanelLeftClose size={17}/>Collapse sidebar</>}
      </button>
      <div className="account">
        <b aria-hidden="true"><StudentPortrait index={user.student_identity_id??user.id} gender={studentGender}/><i/></b>
        <div><strong title={user.full_name}>{user.full_name}</strong><span>{user.role === 'STUDENT' ? 'Student' : role + ' admin'}</span></div>
        <button title="Sign out" aria-label="Sign out" onClick={onLogout}><LogOut size={17}/></button>
      </div>
    </aside>
    <div className="workpage">
      <header className="mast">
        <button className="mobile-toggle" onClick={()=>setMobileOpen(true)} aria-label="Open navigation menu" aria-controls="workspace-sidebar" aria-expanded={mobileOpen}><Menu size={21}/></button>
        <div className="mast-identity" title={[heading,subtitle].filter(Boolean).join(' · ')}>
          <MetricArt kind={symbol} utilisation={0}/>
          <div>
            <strong>{heading}</strong>
            {page&&<small>{page.section} <i aria-hidden="true"/> {page.label}</small>}
          </div>
        </div>
        <MailBird/>
        <div className="relative"><Notifications role={user.role} go={go} refresh={onRefresh}/></div>
      </header>
      <main className="content" data-page={page?.id}>
        {page && page.id !== 'dashboard' && <PageHeading page={page.id} student={user.role==='STUDENT'}/>}
        {extra==='transfers'?<Transfers role={user.role}/>:extra==='security'?<Security admin={user.role==='AICTE_ADMIN'} studentEmail={user.role==='STUDENT'?user.email:undefined}/>:extra==='cases'?<Cases key={focus} admin={user.role==='AICTE_ADMIN'} focus={focus}/>:children}
      </main>
    </div>
  </div>;
}
