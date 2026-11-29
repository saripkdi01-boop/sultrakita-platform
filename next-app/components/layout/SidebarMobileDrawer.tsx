'use client';

import { ChevronRight, Crown, LogOut, RefreshCw, X, Languages, Moon, Sun, BadgeCheck } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import Link from 'next/link';
import type { MenuItemConfig } from '@/config/navigation';
import { SidebarGuestCard, SidebarMenu } from './SidebarMenu';
import { LANGUAGES, usePreferences } from '@/lib/preferences';
import { getLabels } from '@/lib/i18n';
import { getCoreLabels } from '@/lib/i18n/dictionaries';
import { getNavLabels } from '@/lib/i18n/navigation';
import { useUIStore } from '@/store/ui';
import { getProfileNickname, useSessionProfile } from '@/hooks/useSessionProfile';
import { signOutAndRedirect } from '@/lib/auth/logout';

export function SidebarMobileDrawer({ open }: { open: boolean }) {
  const { toggleMobile } = useUIStore();
  const { user, profile, ready, refresh } = useSessionProfile();
  const { theme, toggleTheme, language, setLanguage } = usePreferences();
  const [languageOpen, setLanguageOpen] = useState(false);
  const triggerRef = useRef<HTMLElement | null>(null);

  // Ingat elemen pemicu saat drawer dibuka, untuk focus return saat ditutup via Escape.
  useEffect(() => {
    if (open) {
      triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
  }, [open ]);

  // Escape menutup drawer + mengembalikan fokus ke pemicu
  // (konsisten dengan perilaku menu mobile di homepage).
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        toggleMobile();
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, toggleMobile]);
  const labels = getLabels(language);
  const t: Record<string, string> = { ...getCoreLabels(language), ...getNavLabels(language) };
  const displayName = getProfileNickname(user, profile);
  const headline = profile?.bio || t.profileIncomplete;
  const initials = displayName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
  const roleLabel = profile?.role === 'seller' ? t.roleSeller : profile?.role === 'creator' ? t.roleCreator : profile?.role === 'admin' ? t.roleAdmin : t.roleCitizen;
  const onItemClick = (item: MenuItemConfig, event: MouseEvent<HTMLAnchorElement>) => {
    if (item.label === 'Mode gelap' || item.label === 'Bahasa') {
      event.preventDefault();
      if (item.label === 'Mode gelap') toggleTheme(); else setLanguageOpen((value) => !value);
      return;
    }
    toggleMobile();
  };
  return <div className={`mobile-drawer-layer ${open ? 'open' : ''}`}><button className="drawer-overlay" onClick={toggleMobile} aria-label={t.closeMenu} /><aside id="suki-sidebar-drawer" className="mobile-drawer" aria-label={t.sukiPlatformsMenu}><div className="drawer-head"><Link className="drawer-brand" href="/" onClick={toggleMobile} aria-label={t.backToHome}><img src="/suki-logo-mark.svg" alt=""/><span><strong>SUKI Apps</strong><small>by SULTRAKITA</small></span></Link><button onClick={toggleMobile} aria-label={t.closeMenu}><X size={21} /></button></div>{!ready ? <div className="drawer-profile profile-mini-skeleton" aria-hidden="true" /> : user ? <><Link className="drawer-profile" href={profile?.username ? `/profile/${profile.username}` : '/settings/account'} onClick={toggleMobile} aria-label={`${t.openProfile} ${displayName}`}><span className="avatar large">{profile?.avatar_url ? <img src={profile.avatar_url} alt={displayName} /> : initials}</span><span><strong>{displayName}</strong><small>{roleLabel}{profile?.district ? ` · ${profile.district}` : ` · ${headline}`}</small></span>{profile?.role === 'admin' && <BadgeCheck className="verified-ready" size={16} aria-label={t.sukiVerified} />}<ChevronRight size={16} aria-hidden="true" /></Link><div className="drawer-tools"><button aria-label={t.refreshProfile} onClick={() => { void refresh(); }}><RefreshCw size={14} /></button><span>{labels.active} {t.inSultra}</span></div></> : <SidebarGuestCard onNavigate={toggleMobile} />}<SidebarMenu isSignedIn={Boolean(user)} onItemClick={onItemClick} /><div className="drawer-preference-card"><button onClick={toggleTheme}><span className="preference-icon">{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</span><span>{theme === 'dark' ? labels.lightMode : labels.darkMode}</span><i className={`theme-switch ${theme}`} /></button><button onClick={() => setLanguageOpen((value) => !value)}><Languages size={16} /><span>{labels.language}</span><b>{language.toUpperCase()}</b></button>{languageOpen && <div className="drawer-language-panel"><span>{labels.chooseLanguage}</span><select value={language} onChange={(event) => setLanguage(event.target.value as typeof language)} aria-label={labels.chooseLanguage}>{LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></div>}</div><div className="sidebar-footer">{user && <><Link className="side-upgrade" href="/dashboard" onClick={toggleMobile}><Crown size={16} /><span><strong>{labels.premium}</strong><small>{t.buildPublicPresence}</small></span></Link><button className="side-logout" onClick={() => { toggleMobile(); void signOutAndRedirect(); }}><LogOut size={16} /><span>{t.signOut}</span></button></>}</div></aside></div>;
}
