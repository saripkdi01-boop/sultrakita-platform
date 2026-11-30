'use client';

import { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase/client';

export type SessionProfile = {
  id: string;
  full_name: string | null;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  role: 'buyer' | 'seller' | 'admin' | 'warga' | 'creator' | 'community' | null;
  bio: string | null;
  city: string | null;
  district: string | null;
  visibility_settings?: Record<string, 'public' | 'followers' | 'private'> | null;
};

function cleanNickname(value: unknown) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/^@+/, '').replace(/\s+/g, ' ').slice(0, 60);
}

/** The only display-name policy: a user's nickname/username, then verified auth metadata. */
export function getProfileNickname(user: User | null, profile: Partial<SessionProfile> | null) {
  const metadata = user?.user_metadata || {};
  const candidate = cleanNickname(profile?.username) || cleanNickname(profile?.display_name) || cleanNickname(metadata.username) || cleanNickname(metadata.nickname);
  if (candidate) return candidate;
  const fullName = cleanNickname(profile?.full_name) || cleanNickname(metadata.full_name) || cleanNickname(metadata.name);
  if (fullName) return fullName.split(' ')[0];
  return cleanNickname(user?.email?.split('@')[0]) || 'Pengguna';
}

export function useSessionProfile() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<SessionProfile | null>(null);
  const [notificationCount, setNotificationCount] = useState(0);
  // `ready` = status login pertama sudah diketahui (cegah kedip kartu tamu untuk pengguna login).
  const [ready, setReady] = useState(!supabase);
  const hydrate = useCallback(async (nextUser: User | null) => {
    setUser(nextUser);
    setReady(true);
    if (!nextUser || !supabase) { setProfile(null); setNotificationCount(0); return; }
    try {
      // Skema production: notifications memakai user_id (bukan profile_id /
      // recipient_id seperti draf lama yang tak pernah teraplikasi).
      const { data: nextProfile, error: profileError } = await supabase.from('profiles').select('id,full_name,display_name,username,avatar_url,role,bio,district,visibility_settings').eq('id', nextUser.id).maybeSingle();
      if (profileError) throw profileError;
      const { count } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', nextUser.id).eq('is_read', false);
      setProfile(nextProfile as SessionProfile | null);
      setNotificationCount(count || 0);
    } catch {
      setProfile(null);
      setNotificationCount(0);
    }
  }, []);
  const refresh = useCallback(async () => {
    if (!supabase) return;
    try { const { data } = await supabase.auth.getSession(); await hydrate(data.session?.user ?? null); } catch { setProfile(null); setNotificationCount(0); }
  }, [hydrate]);
  useEffect(() => {
    if (!supabase) return;
    const client = supabase; let active = true;
    const load = async () => { try { const { data } = await client.auth.getSession(); if (active) await hydrate(data.session?.user ?? null); } catch { if (active) setReady(true); } };
    void load();
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => { void hydrate(session?.user ?? null); });
    const onProfileUpdated = () => { void refresh(); };
    window.addEventListener('sultra-profile-updated', onProfileUpdated);
    return () => { active = false; listener.subscription.unsubscribe(); window.removeEventListener('sultra-profile-updated', onProfileUpdated); };
  }, [hydrate, refresh]);
  return { user, profile, ready, nickname: getProfileNickname(user, profile), notificationCount, refresh };
}
