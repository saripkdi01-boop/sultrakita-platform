'use client';

import './beranda-wc.css';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowRight, Check, Compass, LoaderCircle, RefreshCw } from 'lucide-react';
import { AppLayout } from '@/components/layout/AppLayout';
import { CreatePostInput } from '@/components/beranda/CreatePostInput';
import { FeedPost, FeedPostSkeleton } from '@/components/beranda/FeedPost';
import { RightSidebar } from '@/components/beranda/RightSidebar';
import { AdSlot } from '@/components/ads/AdSlot';
import { PopupAd } from '@/components/ads/PopupAd';
import { NewsPortal } from '@/components/news/NewsPortal';
import { StoriesSection } from '@/components/beranda/StoriesSection';
import { StudioStrip } from '@/components/beranda/StudioStrip';
import { useInfiniteFeed, type FeedView } from '@/hooks/useInfiniteFeed';
import { supabase } from '@/lib/supabase/client';
import { usePreferences } from '@/lib/preferences';
import { getCoreLabels } from '@/lib/i18n/dictionaries';
import { getBerandaLabels } from '@/lib/i18n/dict-beranda';
import styles from '@/components/beranda/feed.module.css';

const CreatePostModal = dynamic(
  () => import('@/components/beranda/CreatePostModal').then((mod) => mod.CreatePostModal),
  { ssr: false },
);

const VIEWS: Array<{ id: FeedView; label: string }> = [
  { id: 'recommended', label: 'brTabRecommended' },
  { id: 'following', label: 'brTabFollowing' },
  { id: 'saved', label: 'brSavedTitle' },
];

// Jumlah halaman feed yang dimuat otomatis, termasuk halaman pertama.
const MAX_AUTO_PAGES = 3;

export default function BerandaPage() {
  // undefined = belum diketahui, null = anonim.
  const [currentUserId, setCurrentUserId] = useState<string | null | undefined>(undefined);
  const [urlRead, setUrlRead] = useState(false);
  const { view, setView, needsLogin, items, loading, error, hasNextPage, loadMore, retry, reload, savedIds, toggleLike, toggleSave, toggleFollow, bumpComments } = useInfiniteFeed('recommended', 'feed', currentUserId, urlRead);
  const { language } = usePreferences();
  const t = getCoreLabels(language);
  const b = getBerandaLabels(language);
  const isSavedTab = view === 'saved';
  const [notice, setNotice] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerLoaded, setComposerLoaded] = useState(false);
  const [composerType, setComposerType] = useState<'post' | 'reel'>('post');
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Ref dibaca observer secara sinkron; state dipakai untuk render.
  const [pageCount, setPageCount] = useState(0);
  const pageCountRef = useRef(0);
  const wasLoadingRef = useRef(false);
  const autoPaused = pageCount >= MAX_AUTO_PAGES;

  const updatePageCount = useCallback((value: number) => {
    pageCountRef.current = value;
    setPageCount(value);
  }, []);

  // Harus berada di atas efek observer.
  useEffect(() => {
    const finished = wasLoadingRef.current && !loading;
    wasLoadingRef.current = loading;
    if (items.length === 0) {
      updatePageCount(0);
      return;
    }
    if (finished && !error) updatePageCount(pageCountRef.current + 1);
  }, [loading, error, items.length, updatePageCount]);

  const openComposer = useCallback((type: 'post' | 'reel' = 'post') => {
    setComposerType(type);
    setComposerLoaded(true);
    setComposerOpen(true);
  }, []);
  // Harus stabil: composer menerima callback ini.
  const closeComposer = useCallback(() => setComposerOpen(false), []);

  // URL dibaca setelah mount agar render server dan klien sama.
  const urlHandledRef = useRef(false);
  useEffect(() => {
    if (urlHandledRef.current) return;
    urlHandledRef.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'saved') setView('saved');
    const compose = params.get('compose');
    if (compose === 'post' || compose === 'reel') openComposer(compose);
    setUrlRead(true);
  }, [setView, openComposer]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || autoPaused) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && pageCountRef.current < MAX_AUTO_PAGES) loadMore();
    }, { rootMargin: '480px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMore, autoPaused]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!supabase) { setCurrentUserId(null); return; }
        const { data: { user } } = await supabase.auth.getUser();
        if (active) setCurrentUserId(user?.id || null);
      } catch {
        if (active) setCurrentUserId(null);
      }
    })();
    return () => { active = false; };
  }, []);

  function selectView(next: FeedView) {
    setView(next);
    setNotice('');
    const url = new URL(window.location.href);
    if (next === 'saved') url.searchParams.set('tab', 'saved');
    else url.searchParams.delete('tab');
    window.history.replaceState(window.history.state, '', url);
  }

  const actions = { toggleLike, toggleSave, toggleFollow, bumpComments };
  const needsLoginNotice = [b.brLoginLike, b.brLoginSave, b.brLoginFollow, b.brLoginComment].includes(notice);
  const studioAt = Math.min(2, items.length - 1);
  const showLoadMore = !isSavedTab && autoPaused && hasNextPage && !error && items.length > 0;

  const errorBox = error ? (
    <div className={`${styles.feedState} ${styles.feedStateError}`} role="alert">
      <strong>{isSavedTab ? b.brFeedSavedError : b.brFeedError}</strong>
      <span>{error}</span>
      <button type="button" className={styles.btnGhost} onClick={retry}>
        <RefreshCw size={14} aria-hidden="true" /> {b.brRetry}
      </button>
    </div>
  ) : null;

  return <AppLayout active="home" onCreate={openComposer}>
    <main className="beranda-v4-page">
      <div className="beranda-v4-container">
        <div className="beranda-v4-layout">
          <div className="beranda-v4-main">
            {!isSavedTab && <h1 className="sr-only">{b.brHeading}</h1>}
            {!currentUserId && <StudioStrip variant="strip" />}
            <StoriesSection onCreate={() => openComposer('post')} />

            <div className={styles.filterBar} role="group" aria-label={b.brTabsLabel}>
              {VIEWS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`${styles.filterBtn} ${view === item.id ? styles.isActive : ''}`}
                  aria-pressed={view === item.id}
                  onClick={() => selectView(item.id)}
                >
                  {b[item.label]}
                </button>
              ))}
            </div>

            <CreatePostInput onCreate={openComposer} />

            {notice && (
              <div className={`beranda-notice ${styles.noticeBar}`} role="status" aria-live="polite">
                <span>{notice} {needsLoginNotice && <Link href="/login">{b.brLoginCta}</Link>}</span>
                <button type="button" onClick={() => setNotice('')}>{t.close}</button>
              </div>
            )}

            {isSavedTab && (
              <section className={styles.feedHead} aria-labelledby="feed-title">
                <div>
                  <h1 id="feed-title">{b.brSavedTitle}</h1>
                  <p>{b.brSavedDesc}</p>
                </div>
              </section>
            )}

            {needsLogin && (
              <div className={styles.feedState} role="status">
                <strong>{isSavedTab ? b.brLoginSavedTitle : b.brLoginFollowingTitle}</strong>
                <span>{b.brLoginHint}</span>
                <Link href="/login" className={styles.btnPrimary}>{b.brLoginCta}</Link>
              </div>
            )}

            {items.length === 0 && errorBox}

            {!error && loading && items.length === 0 && (
              <div aria-label={b.brLoadingStories} role="status">
                <ul className={styles.feedList} aria-hidden="true">
                  {[0, 1, 2].map((index) => <li key={index}><FeedPostSkeleton /></li>)}
                </ul>
                <span className="sr-only">{b.brLoadingStories}</span>
              </div>
            )}

            {!needsLogin && !error && !loading && items.length === 0 && (
              <div className={styles.feedState} role="status">
                <strong>{isSavedTab ? b.brSavedEmpty : view === 'following' ? b.brFollowingEmpty : b.brFeedEmpty}</strong>
                <span>{isSavedTab ? b.brSavedEmptyHint : view === 'following' ? b.brFollowingEmptyHint : b.brFeedEmptyHint}</span>
              </div>
            )}

            {!isSavedTab && !loading && items.length === 0 && <StudioStrip variant="card" />}

            {items.length > 0 && (
              <ul className={styles.feedList} aria-label={isSavedTab ? b.brSavedListLabel : b.brFeedListLabel}>
                {items.map((post, index) => (
                  <Fragment key={post.id}>
                    <li>
                      <FeedPost
                        post={post}
                        currentUserId={currentUserId}
                        saved={savedIds.has(post.id)}
                        actions={actions}
                        onNotice={setNotice}
                      />
                    </li>
                    {!isSavedTab && index === studioAt && (
                      <li><StudioStrip variant="card" /></li>
                    )}
                    {!isSavedTab && (index + 1) % 8 === 0 && (
                      <li><AdSlot placementId="feed-infeed" eager={index === 7} /></li>
                    )}
                  </Fragment>
                ))}
              </ul>
            )}

            {items.length > 0 && errorBox}

            {loading && items.length > 0 && !showLoadMore && (
              <p className={styles.feedEnd} aria-live="polite">
                <LoaderCircle size={15} className="spin" aria-hidden="true" /> {b.brLoadingNext}
              </p>
            )}

            <div ref={sentinelRef} className="feed-sentinel" aria-hidden="true" />

            {showLoadMore && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '12px 0' }}>
                {/* aria-disabled menjaga fokus; loadMore sudah menolak ketukan ganda. */}
                <button type="button" className={styles.loadMoreBtn} onClick={loadMore} aria-disabled={loading}>
                  {loading && <LoaderCircle size={15} className="spin" aria-hidden="true" />}
                  {loading ? b.brLoadingNext : b.brLoadMore}
                </button>
                <a href="#portal-berita" className={styles.loadMoreBtn} style={{ textDecoration: 'none' }}>
                  {b.brNewsJump}
                </a>
              </div>
            )}

            {!hasNextPage && items.length > 0 && !loading && !error && (
              <p className={styles.feedEnd}>{b.brFeedEnd}</p>
            )}
          </div>

          <aside className="beranda-v4-rail">
            <section className="beranda-v4-opportunity">
              <span className="beranda-v4-opportunity-icon"><Compass size={20} /></span>
              <span className="beranda-v4-eyebrow">{b.brOppEyebrow}</span>
              <h2>{b.brOppTitle}</h2>
              <p>{b.brOppDesc}</p>
              <a href="/jobs">{b.brOppCta} <ArrowRight size={15} /></a>
            </section>
            <section className="beranda-v4-trust">
              <span className="beranda-v4-eyebrow">{b.brTrustEyebrow}</span>
              <h2>{b.brTrustTitle}</h2>
              <p>{b.brTrustDesc}</p>
              <ul>
                <li><Check size={15} /> {b.brTrust1}</li>
                <li><Check size={15} /> {b.brTrust2}</li>
                <li><Check size={15} /> {b.brTrust3}</li>
              </ul>
            </section>
            <RightSidebar />
          </aside>
        </div>

        {!isSavedTab && <NewsPortal />}
      </div>
    </main>
    {composerLoaded && (
      <CreatePostModal
        open={composerOpen}
        initialType={composerType}
        onClose={closeComposer}
        onCreated={(message) => {
          if (view === 'recommended') {
            updatePageCount(0);
            void reload();
          } else {
            selectView('recommended');
          }
          setNotice(message);
        }}
      />
    )}
    <PopupAd />
  </AppLayout>;
}
