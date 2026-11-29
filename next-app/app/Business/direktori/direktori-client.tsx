'use client';

import './direktori.css';
import Link from 'next/link';
import { BadgeCheck, ChevronRight, MapPin, Plus, Search } from 'lucide-react';
import { AppLayout } from '@/components/layout/AppLayout';
import { AvatarImage } from '@/components/ui/AvatarImage';
import { BUSINESS_CATEGORIES } from '@/lib/business-categories';
import type { PublicBusiness } from '@/lib/businesses-query';
import { usePreferences } from '@/lib/preferences';
import { getGroupsLabels } from '@/lib/i18n/dict-groups';

function categoryLabel(value: string | null | undefined): string {
  return BUSINESS_CATEGORIES.find((c) => c.value === value)?.label ?? value ?? '';
}

function buildPageHref(base: { q: string; category: string; city: string }, page: number): string {
  const params = new URLSearchParams();
  if (base.q) params.set('q', base.q);
  if (base.category) params.set('category', base.category);
  if (base.city) params.set('city', base.city);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `/Business/direktori?${query}` : '/Business/direktori';
}

/** Warna sampul cadangan per kategori (bila bisnis belum mengunggah foto sampul). */
const COVER_TONES = ['teal', 'gold', 'coral', 'sky', 'plum', 'leaf'] as const;
function coverTone(category: string | null | undefined): string {
  const index = BUSINESS_CATEGORIES.findIndex((c) => c.value === category);
  return COVER_TONES[(index < 0 ? 0 : index) % COVER_TONES.length];
}

/** Kartu bisnis bergaya halaman profil jejaring sosial: sampul, logo, nama, kategori. */
function BusinessCard({ business }: { business: PublicBusiness }) {
  const { language } = usePreferences();
  const b = getGroupsLabels(language);
  const initial = (business.name || '?').trim().charAt(0).toUpperCase();
  const category = categoryLabel(business.category);
  return (
    <li className="dir-card">
      <Link
        href={`/Business/${business.slug}`}
        className="dir-card-link"
        aria-label={b.bDirViewProfile.replace('{name}', business.name)}
      >
        <span className={`dir-card-cover tone-${coverTone(business.category)}`} aria-hidden="true">
          {business.cover_url && <img src={business.cover_url} alt="" loading="lazy" />}
        </span>
        <span className="dir-card-logo" aria-hidden="true">
          <AvatarImage src={business.logo_url} fallback={initial} />
        </span>
        <span className="dir-card-body">
          <strong className="dir-card-name">
            {business.name}
            {business.is_verified && <BadgeCheck size={16} className="dir-card-verified" aria-label={b.bDirVerified} />}
          </strong>
          <span className="dir-card-meta">
            {category && <span>{category}</span>}
            {business.city && <span><MapPin size={13} aria-hidden="true" /> {business.city}</span>}
          </span>
          {business.description && <span className="dir-card-desc">{business.description}</span>}
          <span className="dir-card-action">Lihat profil <ChevronRight size={15} aria-hidden="true" /></span>
        </span>
      </Link>
    </li>
  );
}

function categoryHref(base: { q: string; city: string }, value: string): string {
  const params = new URLSearchParams();
  if (base.q) params.set('q', base.q);
  if (value) params.set('category', value);
  if (base.city) params.set('city', base.city);
  const query = params.toString();
  return query ? `/Business/direktori?${query}` : '/Business/direktori';
}

export default function DirektoriClient({
  items,
  total,
  totalPages,
  q,
  category,
  city,
  page,
}: {
  items: PublicBusiness[];
  total: number;
  totalPages: number;
  q: string;
  category: string;
  city: string;
  page: number;
}) {
  const { language } = usePreferences();
  const b = getGroupsLabels(language);

  const base = { q, category, city };
  const hasFilter = Boolean(q || category || city);

  return (
    <AppLayout>
      <main className="dir-page">
        <div className="dir-wrap">
          <header className="dir-head">
            <div>
              <p className="dir-kicker">{b.bDirKicker}</p>
              <h1>{b.bDirTitle}</h1>
              <p className="dir-lead">{b.bDirDesc}</p>
            </div>
            <Link href="/Business/daftar" className="dir-cta">
              <Plus size={18} aria-hidden="true" /> {b.bDirCta}
            </Link>
          </header>

          <form className="dir-search" method="get" action="/Business/direktori" role="search" aria-label={b.bDirSearchAria}>
            <label className="dir-field dir-field-q">
              <span>{b.bDirFieldName}</span>
              <input type="search" name="q" defaultValue={q} placeholder={b.bDirFieldNamePh} autoComplete="off" />
            </label>
            <label className="dir-field">
              <span>{b.bDirFieldCat}</span>
              <select name="category" defaultValue={category}>
                <option value="">{b.bDirFieldCatAll}</option>
                {BUSINESS_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </label>
            <label className="dir-field">
              <span>{b.bDirFieldCity}</span>
              <input type="text" name="city" defaultValue={city} placeholder={b.bDirFieldCityPh} autoComplete="off" />
            </label>
            <button type="submit" className="dir-submit">
              <Search size={17} aria-hidden="true" /> {b.bDirFieldSearch}
            </button>
          </form>

          <nav className="dir-chips" aria-label={b.bDirFieldCat}>
            <Link href={categoryHref(base, '')} className={!category ? 'is-active' : undefined} aria-current={!category ? 'page' : undefined}>
              {b.bDirFieldCatAll}
            </Link>
            {BUSINESS_CATEGORIES.map((c) => (
              <Link key={c.value} href={categoryHref(base, c.value)} className={category === c.value ? 'is-active' : undefined} aria-current={category === c.value ? 'page' : undefined}>
                {c.label}
              </Link>
            ))}
          </nav>

          {items.length > 0 ? (
            <>
              <p className="dir-count" role="status">
                {hasFilter
                  ? b.bDirCountFiltered.replace('{n}', total.toLocaleString('id-ID'))
                  : b.bDirCount.replace('{n}', total.toLocaleString('id-ID'))}
              </p>
              <ul className="dir-grid">
                {items.map((business) => <BusinessCard key={business.id} business={business} />)}
              </ul>
              {totalPages > 1 && (
                <nav className="dir-pagination" aria-label={b.bDirPagAria}>
                  {page > 1 ? <Link href={buildPageHref(base, page - 1)} rel="prev">{b.bDirPrev}</Link> : <span className="is-disabled" aria-disabled="true">{b.bDirPrev}</span>}
                  <span>{b.bDirPageOf.replace('{p}', String(page)).replace('{t}', String(totalPages))}</span>
                  {page < totalPages ? <Link href={buildPageHref(base, page + 1)} rel="next">{b.bDirNext}</Link> : <span className="is-disabled" aria-disabled="true">{b.bDirNext}</span>}
                </nav>
              )}
            </>
          ) : (
            <div className="dir-empty" role="status">
              <strong>{hasFilter ? b.bDirEmptyFilterT : b.bDirEmptyAllT}</strong>
              <p>{hasFilter ? b.bDirEmptyFilterD : b.bDirEmptyAllD}</p>
              <Link href={hasFilter ? '/Business/direktori' : '/Business/daftar'} className="dir-cta">
                {hasFilter ? b.bDirEmptyShowAll : b.bDirEmptyRegister}
              </Link>
            </div>
          )}

          {items.length > 0 && (
            <aside className="dir-promo">
              <div>
                <strong>Punya usaha di Sultra?</strong>
                <p>Daftarkan usahamu: tampil di direktori, terima pertanyaan pelanggan lewat halaman bisnis, dan bagikan tautan profilmu.</p>
              </div>
              <Link href="/Business/daftar" className="dir-cta is-ghost">{b.bDirCta}</Link>
            </aside>
          )}
        </div>
      </main>
    </AppLayout>
  );
}
