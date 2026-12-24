import type { getServerSupabase } from '@/lib/supabase/server';

type Client = Awaited<ReturnType<typeof getServerSupabase>>;

export async function withDocuments<T extends { id: string }>(supabase: Client, rows: T[]) {
  if (!rows.length) return [] as (T & { verification_documents: string[] })[];
  const { data, error } = await supabase.rpc('get_property_documents', { p_ids: rows.map((row) => row.id) });
  if (error) throw error;
  const found = new Map(((data ?? []) as { property_id: string; documents: string[] }[]).map((d) => [d.property_id, d.documents]));
  return rows.map((row) => ({ ...row, verification_documents: found.get(row.id) ?? [] }));
}
