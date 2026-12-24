'use client';

import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, Newspaper, RefreshCw } from 'lucide-react';
import { AdSlot } from '@/components/ads/AdSlot';
import { NEWS_CATEGORIES, type NewsCategory } from '@/lib/news/sources';
import { usePreferences } from '@/lib/preferences';
import { dictChatNews, timeLocale } from '@/lib/i18n/dict-chatnews';
import styles from './news.module.css';

interface ApiNewsItem {
  id: string;
  title: string;
  link: string;
  excerpt: string;
  sourceId: string;
  sourceName: string;
  publishedAt: string | null;
  image: string | null;
  category: Exclude<NewsCategory, 'semua' | 'komunitas'>;
}

interface ApiNewsSource {
  id: string;
  name: string;
  siteUrl: string;
}

interface ApiResponse {
  ok: boolean;
  category: NewsCategory;
  categoryLabel: string;
  items: ApiNewsItem[];
  sources: ApiNewsSource[];
  stale: boolean;
  fetchedAt: string;
  comingSoon?: boolean;
  message?: string;
}

type Status = 'loading' | 'ready' | 'error';

const CACHE_MS = 10 * 60 * 1000;
const newsCache = new Map<NewsCategory, { at: number; data: ApiResponse }>();

function formatTime(iso: string | null, locale: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function NewsSkeleton() {
  return (
    <div className={styles.newsSkeleton} aria-hidden="true">
      <div className={styles.newsShimmer} style={{ width: '40%', height: 14 }} />
      <div className={styles.newsShimmer} style={{ height: 18 }} />
      <div className={styles.newsShimmer} style={{ height: 18, width: '85%' }} />
      <div className={styles.newsShimmer} style={{ height: 12, width: '60%' }} />
    </div>
  );
}

const NEWS_CAT_KEYS: Record<NewsCategory, string> = {
  semua: 'newsCatSemua',
  teknologi: 'newsCatTeknologi',
  umum: 'newsCatUmum',
  politik: 'newsCatPolitik',
  global: 'newsCatGlobal',
  riset: 'newsCatRiset',
  komunitas: 'newsCatKomunitas',
};

function CategoryBadge({ category, t }: { category: NewsCategory; t: Record<string, string> }) {
  const label = t[NEWS_CAT_KEYS[category]] ?? category;
  return (
    <span className={styles.newsCategoryBadge} aria-label={`${t.newsChannel} ${label}`}>
      {label}
    </span>
  );
}

function NewsThumb({ src, alt, category, t }: { src: string; alt: string; category: NewsCategory; t: Record<string, string> }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className={`${styles.newsThumb} ${styles.newsThumbFallback}`}>
        <CategoryBadge category={category} t={t} />
      </div>
    );
  }
  return (
    <div className={styles.newsThumb}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      <CategoryBadge category={category} t={t} />
    </div>
  );
}

export function NewsPortal() {
  const { language } = usePreferences();
  const t = dictChatNews[language] ?? dictChatNews.id;
  const locale = timeLocale(language);
  const baseId = useId();
  const panelId = `${baseId}-panel`;
  const [category, setCategory] = useState<NewsCategory>('semua');
  const [status, setStatus] = useState<Status>('loading');
  const [data, setData] = useState<ApiResponse | null>(null);
  const [near, setNear] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const load = useCallback(async (cat: NewsCategory) => {
    requestRef.current?.abort();
    const cached = newsCache.get(cat);
    if (cached && Date.now() - cached.at < CACHE_MS) {
      setData(cached.data);
      setStatus('ready');
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    setStatus('loading');
    try {
      const res = await fetch(`/api/news?category=${encodeURIComponent(cat)}`, { credentials: 'same-origin', signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as ApiResponse;
      if (!json?.ok) throw new Error('invalid');
      if (controller.signal.aborted) return;
      newsCache.set(cat, { at: Date.now(), data: json });
      setData(json);
      setStatus('ready');
    } catch {
      if (!controller.signal.aborted) setStatus('error');
    }
  }, []);

  useEffect(() => {
    if (near) void load(category);
    return () => requestRef.current?.abort();
  }, [near, category, load]);

  // Panah memindahkan fokus saja; Enter/Spasi memilih.
  function onTabKey(event: React.KeyboardEvent, index: number) {
    const last = NEWS_CATEGORIES.length - 1;
    let next: number;
    if (event.key === 'ArrowRight') next = index === last ? 0 : index + 1;
    else if (event.key === 'ArrowLeft') next = index === 0 ? last : index - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    else return;
    event.preventDefault();
    tabRefs.current[next]?.focus();
  }

  const items = data?.items ?? [];
  const comingSoon = data?.comingSoon === true;
  const catLabel = (cat: NewsCategory) => t[NEWS_CAT_KEYS[cat]] ?? cat;

  return (
    <section ref={sectionRef} id="portal-berita" className={styles.newsSection} aria-labelledby="news-portal-title">
      <div className={styles.newsHead}>
        <div>
          <span className={styles.newsEyebrow}>
            <Newspaper size={13} aria-hidden="true" /> {t.newsPortal}
          </span>
          <h2 id="news-portal-title">{t.newsLatestFromMedia}</h2>
          <p>{t.newsPortalDesc}</p>
        </div>
        {status === 'ready' && data && !comingSoon && (
          <span className={styles.newsLive} title={`${t.newsUpdated} ${formatTime(data.fetchedAt, locale)}${data.stale ? ' (cache)' : ''}`}>
            <span className={styles.newsLiveDot} aria-hidden="true" />
            {data.stale ? t.newsCache : t.newsLive}
          </span>
        )}
      </div>

      <div className={styles.newsTabs} role="tablist" aria-label={t.newsCategoryAria}>
        {NEWS_CATEGORIES.map((cat, index) => (
          <button
            key={cat}
            ref={(node) => { tabRefs.current[index] = node; }}
            id={`${baseId}-${cat}`}
            type="button"
            role="tab"
            aria-selected={category === cat}
            aria-controls={panelId}
            tabIndex={category === cat ? 0 : -1}
            className={styles.newsTab}
            onClick={() => setCategory(cat)}
            onKeyDown={(event) => onTabKey(event, index)}
          >
            {catLabel(cat)}
          </button>
        ))}
      </div>

      <div id={panelId} role="tabpanel" aria-labelledby={`${baseId}-${category}`} tabIndex={0}>
        {status === 'loading' && (
          <div role="status" aria-label={t.newsLoadingNews}>
            <div className={styles.newsGrid} aria-hidden="true">
              {[0, 1, 2].map((i) => <NewsSkeleton key={i} />)}
            </div>
            <span className="sr-only">{t.newsLoadingLatest}</span>
          </div>
        )}

        {status === 'error' && (
          <div className={styles.newsState} role="alert">
            <strong>{t.newsErrorTitle}</strong>
            <p>{t.newsLoadError}</p>
            <button type="button" className={styles.newsRetry} onClick={() => void load(category)}>
              <RefreshCw size={14} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 6 }} />
              {t.uiTryAgain}
            </button>
          </div>
        )}

        {status === 'ready' && comingSoon && (
          <div className={styles.newsState} role="status">
            <strong>{t.newsChannelComingSoon.replace('{category}', catLabel(category))}</strong>
            <p>{data?.message || t.newsComingSoonDefault}</p>
          </div>
        )}

        {status === 'ready' && !comingSoon && items.length === 0 && (
          <div className={styles.newsState} role="status">
            <strong>{t.newsEmpty}</strong>
            <p>{t.newsEmptyDesc}</p>
          </div>
        )}

        {status === 'ready' && !comingSoon && items.length > 0 && (
          <>
            <ul className={styles.newsGrid} aria-label={`${t.newsPortal} ${catLabel(category)}`}>
              {items.map((item, index) => (
                <Fragment key={item.id}>
                  <li>
                    <article className={styles.newsCard} data-category={item.category}>
                      {item.image ? (
                        <NewsThumb src={item.image} alt={item.title} category={item.category} t={t} />
                      ) : (
                        <div className={`${styles.newsThumb} ${styles.newsThumbFallback} ${styles.newsThumbTextOnly}`}>
                          <CategoryBadge category={item.category} t={t} />
                        </div>
                      )}
                      <h3>
                        <a href={item.link} target="_blank" rel="noopener noreferrer" title={t.newsReadOn.replace('{source}', item.sourceName)}>
                          {item.title}
                        </a>
                      </h3>
                      {item.excerpt && <p className={styles.newsExcerpt}>{item.excerpt}</p>}
                      <div className={styles.newsMeta}>
                        <span className={styles.newsSource}>{item.sourceName}</span>
                        {item.publishedAt && <time dateTime={item.publishedAt}>{formatTime(item.publishedAt, locale)}</time>}
                      </div>
                      <a className={styles.newsReadMore} href={item.link} target="_blank" rel="noopener noreferrer">
                        {t.newsReadMore} <ArrowUpRight size={13} aria-hidden="true" />
                      </a>
                    </article>
                  </li>
                  {(index + 1) % 6 === 0 && (
                    <li className={styles.newsAdSlot}>
                      <AdSlot placementId="news-infeed" />
                    </li>
                  )}
                </Fragment>
              ))}
            </ul>
            <p className={styles.newsFoot}>
              {t.newsFootPrefix}
              {data?.sources.map((s, i) => (
                <span key={s.id}>
                  {i === 0 ? ': ' : ', '}
                  <a href={s.siteUrl} target="_blank" rel="noopener noreferrer">{s.name}</a>
                </span>
              ))}
              . {t.newsFootSuffix}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
