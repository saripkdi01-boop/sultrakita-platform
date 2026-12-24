'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { BerandaPostData } from '@/components/beranda/FeedPost';
import { apiErrorMessage } from '@/lib/api-client';
import { relativeTime } from '@/lib/format-time';
import { ApiRequestError, setPostLike, setPostSave, toggleFollowUser } from '@/lib/feed-interactions';

export type FeedFilter = 'recommended' | 'following' | 'latest' | 'property' | 'video';
type ApiPost = { id: string; content: string; media_urls?: string[]; type: string; privacy?: 'public' | 'followers'; location?: string; mood?: string | null; tagged_user_ids?: string[]; created_at: string; user_id: string; likes_count?: number; comments_count?: number; liked?: boolean; following_author?: boolean; profiles?: { display_name?: string; username?: string; name?: string; avatar_url?: string | null; visibility_settings?: { avatar?: 'public' | 'followers' | 'private' } } | null };
type FeedResponse = { data?: ApiPost[]; pageInfo?: { endCursor: string | null; hasNextPage: boolean }; error?: string };

export type MutationResult = { ok: boolean; code?: string };

const mapPost = (post: ApiPost): BerandaPostData => {
  const name = post.profiles?.username || post.profiles?.display_name || post.profiles?.name || 'Pengguna';
  return {
    id: post.id,
    userId: post.user_id,
    author: name,
    authorUsername: post.profiles?.username,
    initials: name.split(' ').map((word) => word[0]).join('').slice(0, 2).toUpperCase(),
    avatarUrl: post.profiles?.avatar_url,
    createdAt: post.created_at,
    time: relativeTime(post.created_at),
    location: post.location,
    mood: post.mood,
    taggedCount: post.tagged_user_ids?.length || 0,
    privacy: post.privacy,
    content: post.content,
    mediaUrl: post.media_urls?.[0],
    mediaUrls: post.media_urls || [],
    mediaType: post.type === 'reel' ? 'video' : 'image',
    likes: Number(post.likes_count || 0),
    comments: Number(post.comments_count || 0),
    liked: Boolean(post.liked),
    followingAuthor: Boolean(post.following_author),
  };
};

function mutationError(caught: unknown): MutationResult {
  return { ok: false, code: caught instanceof ApiRequestError ? caught.code : undefined };
}

export type FeedTab = 'feed' | 'saved';
export type FeedView = 'recommended' | 'following' | 'saved';

/**
 * userId: undefined = status login belum diketahui, null = anonim.
 * enabled: false menahan request pertama sampai URL selesai dibaca.
 */
export function useInfiniteFeed(
  initialFilter: FeedFilter = 'recommended',
  initialTab: FeedTab = 'feed',
  userId?: string | null,
  enabled = true,
) {
  const [filter, setFilterState] = useState<FeedFilter>(initialFilter);
  const [tab, setTabState] = useState<FeedTab>(initialTab);
  const tabRef = useRef<FeedTab>(initialTab);
  useEffect(() => { tabRef.current = tab; }, [tab]);
  const [items, setItems] = useState<BerandaPostData[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasNextPage, setHasNextPage] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const requestRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);
  const lastRequestRef = useRef<{ cursor: string | null; replace: boolean }>({ cursor: null, replace: true });
  const itemsRef = useRef<BerandaPostData[]>([]);
  const savedIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => { itemsRef.current = items; }, [items]);
  useEffect(() => { savedIdsRef.current = savedIds; }, [savedIds]);

  const needsAuth = tab === 'saved' || filter === 'following';
  const gate: 'wait' | 'anon' | 'ok' = !enabled || (needsAuth && userId === undefined)
    ? 'wait'
    : needsAuth && !userId ? 'anon' : 'ok';

  const load = useCallback(async (nextCursor: string | null, replace: boolean) => {
    requestRef.current?.abort();
    inFlightRef.current = false;
    if (gate !== 'ok') {
      setError(null);
      setLoading(gate === 'wait');
      if (gate === 'anon') { setItems([]); setCursor(null); setHasNextPage(false); }
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    inFlightRef.current = true;
    lastRequestRef.current = { cursor: nextCursor, replace };
    setLoading(true); setError(null);
    const fallback = tab === 'saved' ? 'Daftar simpanan tidak dapat dimuat.' : 'Feed tidak dapat dimuat.';
    const options: RequestInit = { signal: controller.signal, credentials: 'include', headers: { Accept: 'application/json' } };
    try {
      if (tab === 'saved') {
        const response = await fetch('/api/saved?limit=100', options);
        const payload = (await response.json().catch(() => ({}))) as FeedResponse;
        if (controller.signal.aborted) return;
        if (!response.ok || !payload.data) throw new Error(apiErrorMessage(payload, fallback));
        const mapped = payload.data.map(mapPost);
        setItems(mapped);
        setSavedIds(new Set(mapped.map((item) => item.id)));
        setCursor(null); setHasNextPage(false);
        return;
      }
      const params = new URLSearchParams({ filter, limit: '10' });
      if (nextCursor) params.set('cursor', nextCursor);
      const response = await fetch(`/api/feed?${params}`, options);
      const payload = (await response.json().catch(() => ({}))) as FeedResponse;
      if (controller.signal.aborted) return;
      if (!response.ok || !payload.data || !payload.pageInfo) throw new Error(apiErrorMessage(payload, fallback));
      const incoming = payload.data.map(mapPost);
      setItems((current) => {
        const source = replace ? incoming : [...current, ...incoming];
        return Array.from(new Map(source.map((item) => [item.id, item])).values());
      });
      setCursor(payload.pageInfo.endCursor); setHasNextPage(payload.pageInfo.hasNextPage);
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(caught instanceof Error ? caught.message : fallback);
    } finally {
      if (requestRef.current === controller && !controller.signal.aborted) {
        inFlightRef.current = false;
        setLoading(false);
      }
    }
  }, [filter, tab, gate]);

  useEffect(() => { void load(null, true); return () => requestRef.current?.abort(); }, [load]);

  // Id simpanan hanya diminta untuk pengguna login.
  useEffect(() => {
    if (!userId) { setSavedIds(new Set()); return; }
    let active = true;
    fetch('/api/saved?limit=100', { credentials: 'include', headers: { Accept: 'application/json' } })
      .then(async (response) => {
        if (!response.ok || !active) return;
        const payload = await response.json() as { data?: Array<{ id: string }> };
        if (active && Array.isArray(payload.data)) setSavedIds(new Set(payload.data.map((row) => row.id)));
      })
      .catch(() => { /* simpanan opsional, feed tetap jalan */ });
    return () => { active = false; };
  }, [userId]);

  const reset = useCallback(() => {
    requestRef.current?.abort();
    inFlightRef.current = false;
    setItems([]); setCursor(null); setHasNextPage(true); setError(null); setLoading(true);
  }, []);

  const setFilter = useCallback((next: FeedFilter) => {
    if (next === filter) return;
    reset(); setFilterState(next);
  }, [filter, reset]);

  const setTab = useCallback((next: FeedTab) => {
    if (next === tab) return;
    reset(); setTabState(next);
  }, [tab, reset]);

  const view: FeedView = tab === 'saved' ? 'saved' : filter === 'following' ? 'following' : 'recommended';

  const setView = useCallback((next: FeedView) => {
    const nextTab: FeedTab = next === 'saved' ? 'saved' : 'feed';
    const nextFilter: FeedFilter = next === 'following' ? 'following' : 'recommended';
    if (nextTab === tab && nextFilter === filter) return;
    reset(); setTabState(nextTab); setFilterState(nextFilter);
  }, [tab, filter, reset]);

  // Berhenti saat error: hanya retry() yang boleh mencoba lagi.
  const loadMore = useCallback(() => {
    if (tab === 'saved' || error || loading || inFlightRef.current || !hasNextPage || !cursor) return;
    void load(cursor, false);
  }, [tab, error, loading, hasNextPage, cursor, load]);

  const retry = useCallback(() => {
    if (inFlightRef.current) return;
    const last = lastRequestRef.current;
    void load(last.cursor, last.replace);
  }, [load]);

  const reload = useCallback(() => load(null, true), [load]);

  const toggleLike = useCallback(async (postId: string): Promise<MutationResult> => {
    const current = itemsRef.current.find((item) => item.id === postId);
    if (!current) return { ok: false };
    const prev = { liked: !!current.liked, likes: current.likes };
    const next = !prev.liked;
    setItems((items) => items.map((item) => (item.id === postId ? { ...item, liked: next, likes: Math.max(0, item.likes + (next ? 1 : -1)) } : item)));
    try {
      await setPostLike(postId, next);
      return { ok: true };
    } catch (caught) {
      setItems((items) => items.map((item) => (item.id === postId ? { ...item, liked: prev.liked, likes: prev.likes } : item)));
      return mutationError(caught);
    }
  }, []);

  const toggleSave = useCallback(async (postId: string): Promise<MutationResult & { saved?: boolean }> => {
    const wasSaved = savedIdsRef.current.has(postId);
    const next = !wasSaved;
    setSavedIds((current) => {
      const updated = new Set(current);
      if (next) updated.add(postId); else updated.delete(postId);
      return updated;
    });
    try {
      await setPostSave(postId, next);
      if (tabRef.current === 'saved' && !next) {
        setItems((items) => items.filter((item) => item.id !== postId));
      }
      return { ok: true, saved: next };
    } catch (caught) {
      setSavedIds((current) => {
        const reverted = new Set(current);
        if (wasSaved) reverted.add(postId); else reverted.delete(postId);
        return reverted;
      });
      return { ...mutationError(caught), saved: wasSaved };
    }
  }, []);

  const toggleFollow = useCallback(async (authorId: string): Promise<MutationResult & { following?: boolean }> => {
    const known = itemsRef.current.find((item) => item.userId === authorId);
    if (!known) return { ok: false };
    const wasFollowing = !!known.followingAuthor;
    const next = !wasFollowing;
    setItems((items) => items.map((item) => (item.userId === authorId ? { ...item, followingAuthor: next } : item)));
    try {
      await toggleFollowUser(authorId, next);
      return { ok: true, following: next };
    } catch (caught) {
      setItems((items) => items.map((item) => (item.userId === authorId ? { ...item, followingAuthor: wasFollowing } : item)));
      return { ...mutationError(caught), following: wasFollowing };
    }
  }, []);

  const bumpComments = useCallback((postId: string, delta: 1) => {
    setItems((current) => current.map((item) => (item.id === postId ? { ...item, comments: Math.max(0, item.comments + delta) } : item)));
  }, []);

  return { filter, setFilter, tab, setTab, view, setView, needsLogin: gate === 'anon', items, loading, error, hasNextPage, loadMore, retry, reload, savedIds, toggleLike, toggleSave, toggleFollow, bumpComments };
}
