'use server';

import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { requireServerUser } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/dal';
import { bucketForKey, createR2Client } from '@/lib/r2';
import { withDocuments } from '@/lib/property-documents';

export async function createPropertyDocumentDownload(propertyId: string, objectKey: string) {
  const { supabase, user } = await requireServerUser();
  const { data: property, error } = await supabase.from('properties').select('id,seller_id').eq('id', propertyId).maybeSingle();
  if (error) throw new Error('Properti tidak dapat diverifikasi.');
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  const isAdmin = ['admin', 'super_admin'].includes(profile?.role ?? '');
  if (!property || (!isAdmin && property.seller_id !== user.id)) throw new Error('Akses dokumen ditolak.');
  const [withKeys] = await withDocuments(supabase, [property]);
  if (!withKeys.verification_documents.includes(objectKey)) throw new Error('Akses dokumen ditolak.');
  if (!objectKey.startsWith(`properties/${property.seller_id}/document/`)) throw new Error('Object key dokumen tidak valid.');
  const { client } = createR2Client();
  const url = await getSignedUrl(client, new GetObjectCommand({ Bucket: bucketForKey(objectKey), Key: objectKey }), { expiresIn: 300 });
  return { ok: true as const, url, expiresIn: 300 };
}


async function requireAdmin() {
  // Fase 1.3: otorisasi admin terpusat via DAL.
  return requireRole('admin');
}

export async function listAdminPropertyVerifications(filter: 'all' | 'pending' | 'verified' = 'pending') {
  try {
    const { supabase } = await requireAdmin();
    let request = supabase.from('properties').select('id,seller_id,title,category,status,is_admin_verified,created_at').eq('has_documents', true).order('created_at', { ascending: false }).limit(100);
    if (filter === 'verified') request = request.eq('is_admin_verified', true);
    if (filter === 'pending') request = request.eq('is_admin_verified', false);
    const { data, error } = await request;
    if (error) throw error;
    return { ok: true as const, data: await withDocuments(supabase, data || []) };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'Data verifikasi belum dapat dimuat.', data: [] };
  }
}

export async function reviewPropertyVerification(propertyId: string, verified: boolean) {
  try {
    const { supabase, user } = await requireAdmin();
    const { data, error } = await supabase.from('properties').update({ is_admin_verified: verified, status: verified ? 'available' : 'rejected', published_at: verified ? new Date().toISOString() : null }).eq('id', propertyId).select('id,is_admin_verified,status,published_at,updated_at').single();
    if (error) throw error;
    revalidatePath('/properti');
    revalidatePath(`/properti/${propertyId}`);
    return { ok: true as const, data, reviewerId: user.id };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'Status verifikasi belum dapat diperbarui.' };
  }
}
