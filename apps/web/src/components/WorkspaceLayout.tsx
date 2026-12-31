import {
  ArrowUpRight,
  Bell,
  CircleHelp,
  Command,
  CreditCard,
  LayoutDashboard,
  Package2,
  Settings2,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { ApiStatus } from './ApiStatus';
import { BrandMark } from './BrandMark';
import { useAuth } from '../app/auth';

const navigation = [
  { label: 'Overview', icon: LayoutDashboard, to: '/' },
  { label: 'Orders', icon: ShoppingBag, to: '/orders', tag: 'Soon' },
  { label: 'Products', icon: Package2, to: '/products', tag: 'Soon' },
  { label: 'Payments', icon: CreditCard, to: '/payments', tag: 'Soon' },
];

export function WorkspaceLayout() {
  const { user, businesses, signOut } = useAuth();
  const business = businesses[0];
  return (
    <div className="workspace-frame">
      <aside className="sidebar">
        <div className="sidebar__brand"><BrandMark /></div>
        <div className="workspace-switcher">
          <div className="workspace-avatar">S</div>
          <div className="workspace-switcher__copy">
            <span className="eyebrow">WORKSPACE</span>
            <strong>{business?.name ?? 'Your business'}</strong>
          </div>
          <span className="switcher-chevron">⌄</span>
        </div>
        <div className="nav-section-label">WORKSPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {navigation.map(({ label, icon: Icon, to, tag }) => (
            <NavLink key={label} to={to} end={to === '/'} className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}${tag ? ' is-planned' : ''}`} aria-disabled={Boolean(tag)} onClick={tag ? (event) => event.preventDefault() : undefined}>
              <Icon size={17} strokeWidth={1.8} />
              <span>{label}</span>
              {tag && <span className="nav-tag">{tag}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="nav-section-label nav-section-label--lower">PREFERENCES</div>
        <nav className="main-nav" aria-label="Preferences">
          <NavLink className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`} to="/settings"><Settings2 size={17} strokeWidth={1.8} /><span>Business settings</span></NavLink>
        </nav>
        <div className="sidebar__bottom">
          <div className="plan-card">
            <div className="plan-card__icon"><Sparkles size={15} /></div>
            <p>Built for the way<br />you do business.</p>
            <span>Your business, one hub.</span>
            <div className="plan-card__shine" />
          </div>
          <a href="#help" className="help-link" onClick={(event) => event.preventDefault()}><CircleHelp size={16} /> Help centre <ArrowUpRight size={13} /></a>
          <div className="profile-row">
            <div className="profile-avatar">{user?.displayName.slice(0, 1).toUpperCase() ?? 'S'}</div>
            <div className="profile-copy"><strong>{user?.displayName ?? 'SellHub workspace'}</strong><span>{user?.email}</span></div>
            <button className="profile-dots" aria-label="Sign out" onClick={() => void signOut()}>↗</button>
          </div>
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><span className="breadcrumb__slash">/</span><strong>Overview</strong></div>
          <div className="topbar__actions">
            <ApiStatus />
            <button className="search-trigger" type="button" aria-label="Search (not available in foundation stage)"><Command size={13} /><span>Search</span><kbd>⌘ K</kbd></button>
            <button className="icon-button" type="button" aria-label="Notifications"><Bell size={17} /><i /></button>
            <div className="topbar-divider" />
            <button className="topbar-profile" type="button" aria-label="Workspace profile"><span>S</span><b>⌄</b></button>
          </div>
        </header>
        <main className="page-content"><Outlet /></main>
      </div>
    </div>
  );
}
