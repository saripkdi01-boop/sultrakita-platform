import { createClient } from '@supabase/supabase-js';

// Khusus server: service role melewati RLS. Jangan impor dari komponen klien.
export function getInquiryWriter() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
