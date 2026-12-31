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
  onSelectNav: (id: string) => void;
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

  const page = navItems.find(item => item.id === activeNav);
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
        {navItems.map((item,i)=><div key={item.id}>
          {i > 0 && navItems[i-1].section !== item.section && <hr/>}
          <button aria-current={activeNav === item.id ? 'page' : undefined} aria-label={item.label} title={item.label}
            onClick={()=>{onSelectNav(item.id); close(); window.scrollTo(0,0);}}>
            {item.icon}<span>{item.label}</span>
            {!!item.badge && <b>{item.badge}</b>}
          </button>
        </div>)}
      </nav>
      <button className="rail-collapse" onClick={()=>setCollapsed(!collapsed)} aria-label={collapsed?'Expand sidebar':'Collapse sidebar'}>
        {collapsed ? <PanelLeftOpen size={17}/> : <><PanelLeftClose size={17}/>Collapse sidebar</>}
      </button>
      <div className="account">
        <b>{initials}</b>
        <div><strong>{user.full_name}</strong><span>{user.role === 'STUDENT' ? 'Student' : role + ' admin'}</span></div>
        <button title="Sign out" aria-label="Sign out" onClick={onLogout}><LogOut size={17}/></button>
      </div>
    </aside>
    <div className="workpage">
      <header className="mast">
        <button className="mobile-toggle" onClick={()=>setMobileOpen(true)} aria-label="Open navigation menu"><Menu size={21}/></button>
        <span title={subtitle}>{role === 'Institution' ? title : role === 'AICTE' ? 'AICTE administration' : 'Student portal'}</span>
        <div className="relative"><Notifications refresh={onRefresh} logout={onLogout}/></div>
      </header>
      <main className="content">
        <div className="page-heading">
          <h1>{page?.label}</h1>
          <time>{new Intl.DateTimeFormat('en-IN',{weekday:'short',day:'numeric',month:'short',year:'numeric'}).format()}</time>
        </div>
        {children}
      </main>
    </div>
  </div>;
}
