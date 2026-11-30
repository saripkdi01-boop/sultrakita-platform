'use client';

import { ChevronDown, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type MouseEvent } from 'react';
import { visibleMenuSections, type MenuItemConfig, type MenuSectionConfig } from '@/config/navigation';
import { MenuItem } from '@/components/ui/MenuItem';
import { usePreferences } from '@/lib/preferences';
import { getCoreLabels } from '@/lib/i18n/dictionaries';
import { getNavLabels } from '@/lib/i18n/navigation';
import './sidebar-menu.css';

/**
 * Menu sidebar bersama untuk sidebar desktop dan drawer mobile, supaya keduanya
 * selalu menampilkan menu yang sama (sebelumnya dua salinan logika yang berbeda:
 * desktop tidak menerjemahkan judul section).
 */
export function useNavText() {
  const { language, theme } = usePreferences();
  const t: Record<string, string> = { ...getCoreLabels(language), ...getNavLabels(language) };
  const items: Record<string, string> = {
    'Beranda': t.home, 'SUKI Marketplace': t.sukiMarketplace, 'SUKI Properti': t.sukiProperty,
    'SUKI Chat': t.sukiChat, 'Grup': t.grup, 'Tersimpan': t.saved, 'Ajak Teman': t.inviteFriends,
    'Properti Saya': t.myProperty, 'Pesan Properti': t.propertyMessages, 'Lamaran Saya': t.myApplications,
    'Pusat Perlindungan Penipuan': t.fraudProtectionCenter, 'Dukungan': t.support,
    'Laporkan masalah': t.reportIssue, 'Ketentuan dan Kebijakan': t.termsAndPolicy,
    'Pengaturan': t.settings, 'Pusat Privasi': t.privacy,
    'Mode gelap': theme === 'dark' ? t.lightMode : t.darkMode, 'Bahasa': t.language,
    'SUKI Jobs': t.sukiJobs, 'SUKI Games': t.sukiGames, 'SUKI Campaign Hub': t.sukiCampaignHub,
    'Direktori Bisnis': t.businessDirectory, 'Jelajah Kendari': t.kendariExplore,
  };
  const sections: Record<string, string> = {
    'Jelajah SUKI': t.menuSectionExplore, 'Pintasan Anda': t.menuSectionShortcuts,
    'Bantuan dan Dukungan': t.menuSectionHelp, 'Pengaturan dan Privasi': t.menuSectionSettings,
  };
  return {
    t,
    itemLabel: (label: string) => items[label] || label,
    sectionTitle: (title: string) => sections[title] || title,
  };
}

function routeMatches(pathname: string, route: string) {
  const path = route.split(/[?#]/)[0];
  return Boolean(path) && path !== '/' && pathname.startsWith(path);
}

type SidebarMenuProps = {
  isSignedIn: boolean;
  /** Sidebar desktop dalam mode ikon saja: semua item tampil, tanpa tombol "Lihat selengkapnya". */
  iconOnly?: boolean;
  onItemClick?: (item: MenuItemConfig, event: MouseEvent<HTMLAnchorElement>) => void;
};

export function SidebarMenu({ isSignedIn, iconOnly = false, onItemClick }: SidebarMenuProps) {
  const pathname = usePathname() || '';
  const { t, itemLabel, sectionTitle } = useNavText();
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const [expandedLists, setExpandedLists] = useState<Record<string, boolean>>({});

  const renderSection = (section: MenuSectionConfig) => {
    const isOpen = openSections[section.title] ?? !section.collapsible;
    const limit = section.previewCount ?? section.items.length;
    // Halaman aktif yang berada di luar pratinjau ikut membuka daftar penuh.
    const activeBeyondPreview = section.items.slice(limit).some((item) => routeMatches(pathname, item.route));
    const showAll = iconOnly || expandedLists[section.title] || activeBeyondPreview;
    const items = showAll ? section.items : section.items.slice(0, limit);
    const canToggleList = !iconOnly && !activeBeyondPreview && section.items.length > limit;

    return (
      <div className="menu-section" key={section.title}>
        {section.collapsible ? (
          <button
            type="button"
            className="menu-title menu-title-button"
            aria-expanded={isOpen}
            onClick={() => setOpenSections((current) => ({ ...current, [section.title]: !isOpen }))}
          >
            <span>{sectionTitle(section.title)}</span>
            {!iconOnly && <ChevronDown className={isOpen ? 'rotate-180' : ''} size={14} aria-hidden="true" />}
          </button>
        ) : (
          <span className="menu-title">{sectionTitle(section.title)}</span>
        )}
        {isOpen && items.map((item) => (
          <MenuItem key={item.label} item={item} label={itemLabel(item.label)} onClick={(event) => onItemClick?.(item, event)} />
        ))}
        {isOpen && canToggleList && (
          <button
            type="button"
            className="menu-item menu-item-more"
            aria-expanded={showAll}
            onClick={() => setExpandedLists((current) => ({ ...current, [section.title]: !showAll }))}
          >
            <span className="menu-item-icon"><ChevronDown size={18} className={showAll ? 'rotate-180' : ''} aria-hidden="true" /></span>
            <span>{showAll ? t.seeLess : t.seeMore}</span>
          </button>
        )}
      </div>
    );
  };

  return <>{visibleMenuSections(isSignedIn).map(renderSection)}</>;
}

/** Kartu tamu: ganti kartu profil "Pengguna" palsu dengan ajakan masuk/daftar yang jujur. */
export function SidebarGuestCard({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useNavText();
  return (
    <div className="sidebar-guest-card">
      <span className="sidebar-guest-icon" aria-hidden="true"><UserRound size={18} /></span>
      <strong>{t.guestJoinTitle}</strong>
      <p>{t.guestJoinDesc}</p>
      <div className="sidebar-guest-actions">
        <Link href="/login" className="sidebar-guest-btn is-ghost" onClick={onNavigate}>{t.login || 'Masuk'}</Link>
        <Link href="/signup" className="sidebar-guest-btn is-primary" onClick={onNavigate}>{t.register || 'Daftar'}</Link>
      </div>
    </div>
  );
}
