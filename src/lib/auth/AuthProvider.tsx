'use client';

import {
  allowDraftBackups,
  blockDraftBackups,
  isDraftBackupKey,
} from '@/lib/course-page/draft-backup';
import { createClient } from '@/lib/supabase/client';
import { getSupabasePublicEnv } from '@/lib/supabase/env';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { Database } from '../../../supabase/database.types';

export interface AuthProfile {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  role: string;
  locale: string;
}

interface AuthContextValue {
  user: User | null;
  profile: AuthProfile | null;
  isLoggedIn: boolean;
  isAdmin: boolean;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * 로그아웃하면 상세페이지 초안 백업(미게시 초안 전체)을 이 브라우저에서 지운다 — 공용 브라우저에서
 * 세션이 끝난 뒤에도 읽히지 않게. 다른 탭의 로그아웃(SIGNED_OUT 이벤트)에도 지운다.
 */
function clearDraftBackups(): void {
  // 먼저 쓰기를 막는다 — 지운 뒤 편집기의 언마운트·늦은 업로드가 다시 써 넣지 못하게.
  blockDraftBackups();
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && isDraftBackupKey(key)) keys.push(key);
    }
    for (const key of keys) window.localStorage.removeItem(key);
  } catch {
    // 저장소가 막혀 있다 — 지울 것도 없다.
  }
}

export function AuthProvider({
  initialUser,
  children,
}: {
  initialUser: User | null;
  children: React.ReactNode;
}) {
  // Vercel env 미설정 시 createClient() throw로 전체 레이아웃이 깨지지 않게 한다.
  const supabase = useMemo<SupabaseClient<Database> | null>(() => {
    if (!getSupabasePublicEnv()) return null;
    return createClient();
  }, []);
  const [user, setUser] = useState<User | null>(initialUser);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [loading, setLoading] = useState(true);

  // 세션 변화 구독(로그인/로그아웃/토큰 갱신)
  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') clearDraftBackups();
      else if (event === 'SIGNED_IN') allowDraftBackups();
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, [supabase]);

  // user 변화 시 profile(role 포함) 로드
  useEffect(() => {
    let active = true;
    if (!supabase || !user) {
      setProfile(null);
      setLoading(false);
      return;
    }
    supabase
      .from('profiles')
      .select('id, display_name, avatar_url, role, locale')
      .eq('id', user.id)
      .single()
      .then(({ data }) => {
        if (!active) return;
        setProfile(data);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, supabase]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      isLoggedIn: !!user,
      isAdmin: profile?.role === 'admin',
      loading,
      signOut: async () => {
        clearDraftBackups();
        if (supabase) await supabase.auth.signOut();
        setUser(null);
        setProfile(null);
      },
    }),
    [user, profile, loading, supabase],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (ctx === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
