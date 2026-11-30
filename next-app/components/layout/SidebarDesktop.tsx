'use client';

import { ChevronLeft, ChevronRight, Crown, LogOut, RefreshCw, Languages, Moon, Sun, BadgeCheck } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import Link from 'next/link';
import type { MenuItemConfig } from '@/config/navigation';
import { SidebarGuestCard, SidebarMenu } from './SidebarMenu';
import { AdSlot } from '@/components/ads/AdSlot';
import { LANGUAGES, usePreferences } from '@/lib/preferences';
import { getLabels } from '@/lib/i18n';
import { useUIStore } from '@/store/ui';
import { getProfileNickname, useSessionProfile } from '@/hooks/useSessionProfile';
import { signOutAndRedirect } from '@/lib/auth/logout';

export function SidebarDesktop() {
  const { collapsed, toggleCollapsed } = useUIStore();
  const { user, profile, ready, refresh } = useSessionProfile();
  const { theme, toggleTheme, language, setLanguage } = usePreferences();
  const [languageOpen, setLanguageOpen] = useState(false);
  const labels = getLabels(language);
  const displayName = getProfileNickname(user, profile);
  const headline = profile?.bio || 'Profil belum dilengkapi';
  const initials = displayName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
  const roleLabel = profile?.role === 'seller' ? 'Seller' : profile?.role === 'creator' ? 'Kreator' : profile?.role === 'admin' ? 'Admin' : 'Warga';
  const preferenceClick = (item: MenuItemConfig, event: MouseEvent<HTMLAnchorElement>) => { if (item.label === 'Mode gelap' || item.label === 'Bahasa') { event.preventDefault(); if (item.label === 'Mode gelap') toggleTheme(); else setLanguageOpen((open) => !open); } };
  return <aside className={`desktop-sidebar ${collapsed ? 'collapsed' : ''}`} aria-label="Sidebar SUKI Platforms">
    <div className="sidebar-inner">
      {/* Logo sidebar dihapus: sudah ada di header atas */}
      {!ready ? <div className="profile-mini profile-mini-skeleton" aria-hidden="true" /> : user ? <>
        <Link className="profile-mini profile-mini-link" href={profile?.username ? `/profile/${profile.username}` : '/settings/account'} aria-label={`Buka profil ${displayName}`}><span className="avatar large">{profile?.avatar_url ? <img src={profile.avatar_url} alt={displayName} /> : initials}</span><span><strong>{displayName}</strong><small>{roleLabel}{profile?.district ? ` · ${profile.district}` : ` · ${headline}`}</small></span>{!collapsed && <ChevronRight size={15} aria-hidden="true" />}</Link>
        {!collapsed && <div className="profile-actions"><button aria-label="Segarkan profil" onClick={() => { void refresh(); }}><RefreshCw size={14} /></button><span>{labels.active} di Sultra</span>{profile?.role === 'admin' && <BadgeCheck className="verified-ready" size={15} aria-label="SUKI Verified" />}</div>}
      </> : !collapsed && <SidebarGuestCard />}
      <SidebarMenu isSignedIn={Boolean(user)} iconOnly={collapsed} onItemClick={preferenceClick} />
      {!collapsed && languageOpen && <div className="sidebar-language-panel"><label><Languages size={14} /> {labels.chooseLanguage}</label><select value={language} onChange={(event) => setLanguage(event.target.value as typeof language)} aria-label={labels.chooseLanguage}>{LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></div>}
      {!collapsed && <div className="sidebar-preference-row"><button onClick={toggleTheme} aria-label={theme === 'dark' ? labels.lightMode : labels.darkMode}><span className="preference-icon">{theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}</span><span>{theme === 'dark' ? labels.lightMode : labels.darkMode}</span><i className={`theme-switch ${theme}`} /></button><button onClick={() => setLanguageOpen((open) => !open)} aria-label={labels.language}><Languages size={14} /><span>{labels.language}</span><b>{language.toUpperCase()}</b></button></div>}
      {/* T-ADS: slot iklan sidebar desktop (AdSlot me-return null di /admin|/billing|/checkout) */}
      {!collapsed && <div style={{ margin: '12px 0', padding: '0 12px' }}><AdSlot placementId="sidebar-desktop" /></div>}
      {!collapsed && <div className="sidebar-footer">{user && <><Link className="side-upgrade" href="/dashboard"><Crown size={16} /><span><strong>{labels.premium}</strong><small>Bangun eksistensi publik</small></span></Link><button className="side-logout" onClick={() => void signOutAndRedirect()}><LogOut size={16} /><span>Keluar dari akun</span></button></>}<nav className="sidebar-legal" aria-label="Tautan informasi"><Link href="/security-center">Privasi</Link><Link href="/help-center">Ketentuan</Link><Link href="/support">Bantuan</Link><Link href="/web-studio">Web Studio</Link></nav><small>© 2026 SUKI Platforms · SultraKita</small></div>}
    </div><button className="collapse-toggle" onClick={toggleCollapsed} aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}>{collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}</button>
  </aside>;
}
