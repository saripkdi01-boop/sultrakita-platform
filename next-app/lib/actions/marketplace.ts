'use server';

import { z } from 'zod';
import { requireServerUser } from '@/lib/supabase/server';
import { getServerSupabase } from '@/lib/supabase/server';
import { getInquiryWriter } from '@/lib/supabase/inquiry-writer'; // client service role, server-only

const listingInputSchema = z.object({
  title: z.string().trim().min(3, 'Judul minimal 3 karakter.').max(140),
  description: z.string().trim().max(5000).optional(),
  price: z.number().int('Harga harus bilangan bulat.').min(0, 'Harga tidak boleh negatif.').max(999_999_999_999),
  district: z.string().trim().min(2, 'Distrik wajib diisi.').max(80),
  city: z.string().trim().max(80).optional(),
  categoryId: z.string().uuid('Kategori tidak valid.').nullable().optional(),
  images: z.array(z.string().url().max(500)).max(10).optional(),
  videoUrl: z.string().url().max(500).nullable().optional(),
  condition: z.enum(['new', 'like_new', 'good', 'fair']).optional(),
  stockQuantity: z.number().int().min(1).max(10000).optional(),
  aiGenerated: z.boolean().optional(),
  aiMetadata: z.record(z.unknown()).optional(),
});
type ListingInput = z.infer<typeof listingInputSchema>;
function friendly(error: unknown) { return error instanceof Error ? error.message : 'Marketplace belum dapat diproses.'; }

export async function searchListings(filters: { query?: string; district?: string; categoryId?: string; minPrice?: number; maxPrice?: number; limit?: number } = {}) {
  try {
    const client = await getServerSupabase();
    let query = client.from('listings')
      .select('id,title,description,price,original_price,images,thumbnail_url,district,city,condition,stock_quantity,is_featured,is_promoted,seller_id,owner_id,category_id,created_at')
      .in('status', ['published', 'active'])
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(Math.max(1, Math.min(filters.limit || 30, 50)));
    // Nilai dikutip agar koma dan kurung tidak dibaca sebagai filter.
    const term = filters.query?.replace(/["\%*]/g, ' ').trim().slice(0, 80);
    if (term) query = query.or(`title.ilike."%${term}%",description.ilike."%${term}%"`);
    if (filters.district) query = query.eq('district', filters.district);
    if (filters.categoryId) query = query.eq('category_id', filters.categoryId);
    if (filters.minPrice !== undefined) query = query.gte('price', filters.minPrice);
    if (filters.maxPrice !== undefined) query = query.lte('price', filters.maxPrice);
    const { data, error } = await query;
    if (error) throw error;
    return { ok: true as const, data: data || [] };
  } catch (error) {
    return { ok: false as const, error: friendly(error), data: [] };
  }
}

export async function createMarketplaceListing(input: ListingInput) {
  try {
    const { supabase, user } = await requireServerUser();
    // Fase 1.3: validasi Zod via safeParse — jangan percaya input client.
    const parsed = listingInputSchema.safeParse(input);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return { ok: false as const, error: first?.message || 'Data listing tidak valid. Periksa kembali isian Anda.' };
    }
    const clean = parsed.data;
    const row = { owner_id: user.id, seller_id: user.id, title: clean.title.slice(0, 140), description: clean.description?.trim() || null, price: clean.price, location: clean.district.trim(), district: clean.district.trim(), city: clean.city || 'Kendari', category_id: clean.categoryId || null, images: (clean.images || []).slice(0, 10), video_url: clean.videoUrl || null, condition: clean.condition || 'good', stock_quantity: Math.max(1, clean.stockQuantity || 1), ai_generated: Boolean(clean.aiGenerated), ai_metadata: clean.aiMetadata || {}, status: 'published', published_at: new Date().toISOString() };
    const { data, error } = await supabase.from('listings').insert(row).select('id,title,price,district,status').single();
    if (error) throw error;
    return { ok: true as const, data };
  } catch (error) { return { ok: false as const, error: friendly(error) }; }
}

export async function toggleWishlist(listingId: string) {
  try {
    // Fase 2.4: validasi dulu; kembalikan kode LOGIN_REQUIRED agar client bisa
    // menampilkan login sheet (bukan sekadar pesan error generik).
    const parsedId = z.string().uuid('Listing tidak valid.').safeParse(listingId);
    if (!parsedId.success) return { ok: false as const, error: 'Listing tidak valid.' };
    const supabase = await getServerSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: false as const, code: 'LOGIN_REQUIRED' as const, error: 'Masuk dulu untuk menyimpan listing.' };
    const { data: existing } = await supabase.from('wishlists').select('id').eq('user_id', user.id).eq('listing_id', parsedId.data).maybeSingle();
    const result = existing ? await supabase.from('wishlists').delete().eq('id', existing.id) : await supabase.from('wishlists').insert({ user_id: user.id, listing_id: parsedId.data });
    if (result.error) throw result.error;
    return { ok: true as const, saved: !existing };
  } catch (error) { return { ok: false as const, error: friendly(error) }; }
}

/** Daftar id listing di wishlist user saat ini. Tidak login -> array kosong (bukan error). */
export async function getWishlistIds() {
  try {
    const supabase = await getServerSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: true as const, ids: [] as string[] };
    const { data, error } = await supabase.from('wishlists').select('listing_id').eq('user_id', user.id);
    if (error) throw error;
    return { ok: true as const, ids: (data || []).map((row) => String(row.listing_id)) };
  } catch (error) { return { ok: false as const, error: friendly(error), ids: [] as string[] }; }
}

// ---- Galeri multi-foto: upload langsung ke Supabase Storage ----
//
// R2 adalah backend tunggal untuk semua upload media listing (migrasi dari
// Supabase Storage bucket `listing-photos` pada 2026-10-10).
// Alur: server memvalidasi + membuat presigned PUT, browser mengunggah
// bytes-nya langsung ke R2 (tanpa melewatkan file lewat server).

import { createR2PresignedUpload } from '@/lib/r2';

const mediaUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(160),
  contentType: z.string().regex(/^image\/(jpeg|png|webp|gif)$/, 'Format gambar harus JPG, PNG, WebP, atau GIF.'),
  size: z.number().int().min(1).max(20 * 1024 * 1024, 'Ukuran file maksimal 20 MB.'),
});

export type ListingMediaUploadOk = {
  ok: true;
  key: string;
  publicUrl: string;
  contentType: string;
  /** URL presigned PUT untuk upload langsung dari browser */
  uploadUrl: string;
  uploadHeaders: Record<string, string>;
};

/**
 * Siapkan upload foto: validasi di server, kembalikan presigned PUT R2 + URL publik.
 * Browser kemudian mengunggah file-nya sendiri langsung ke R2.
 */
export async function createListingMediaUpload(input: { fileName: string; contentType: string; size: number }): Promise<ListingMediaUploadOk | { ok: false; error: string }> {
  try {
    const { user } = await requireServerUser();
    const parsed = mediaUploadSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message || 'File tidak valid.' };
    const presigned = await createR2PresignedUpload({
      prefix: `marketplace/${user.id}`,
      fileName: parsed.data.fileName,
      contentType: parsed.data.contentType,
      size: parsed.data.size,
      maxBytes: 20 * 1024 * 1024,
      allowedTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
      needsPublicUrl: true,
    });
    return {
      ok: true as const,
      key: presigned.key,
      publicUrl: presigned.publicUrl!,
      contentType: parsed.data.contentType,
      uploadUrl: presigned.url,
      uploadHeaders: presigned.headers,
    };
  } catch (error) { return { ok: false as const, error: friendly(error) }; }
}

const confirmMediaSchema = z.object({
  listingId: z.union([z.string().uuid(), z.string().regex(/^\d{1,18}$/)], { errorMap: () => ({ message: 'Listing tidak valid.' }) }),
  objectKey: z.string().trim().min(1).max(500).regex(/^marketplace\//, 'Object key tidak valid.'),
  contentType: z.string().regex(/^image\/(jpeg|png|webp|gif)$/),
  byteSize: z.number().int().min(1).max(20 * 1024 * 1024),
});

/** Daftarkan file yang sudah ter-upload ke R2 sebagai media listing ( Fase 2.3 ). */
export async function confirmListingMedia(input: { listingId: string; objectKey: string; contentType: string; byteSize: number }) {
  try {
    const { supabase, user } = await requireServerUser();
    const parsed = confirmMediaSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message || 'Data media tidak valid.' };
    if (!parsed.data.objectKey.startsWith(`marketplace/${user.id}/`)) {
      return { ok: false as const, error: 'Object key tidak valid.' };
    }
    const { data: listing, error: listingError } = await supabase.from('listings').select('id,seller_id,owner_id').eq('id', parsed.data.listingId).maybeSingle();
    if (listingError) throw listingError;
    if (!listing) return { ok: false as const, error: 'Listing tidak ditemukan.' };
    const { getUserRoles, canEditListing } = await import('@/lib/dal');
    const roles = await getUserRoles(user.id);
    if (!canEditListing(user.id, listing as { seller_id?: string | number | null; owner_id?: string | number | null }, roles)) {
      return { ok: false as const, error: 'Hanya pemilik listing yang dapat menambah foto.' };
    }
    const { data, error } = await supabase.from('listing_media').insert({
      listing_uuid: parsed.data.listingId,
      owner_user_id: user.id,
      object_key: parsed.data.objectKey,
      content_type: parsed.data.contentType,
      byte_size: parsed.data.byteSize,
      processing_status: 'UPLOADED',
    }).select('id').single();
    if (error) throw error;
    return { ok: true as const, data };
  } catch (error) { return { ok: false as const, error: friendly(error) }; }
}

// ---- Fase 2.6: simpan pencarian & alert listing baru ----

const savedSearchFiltersSchema = z.object({
  q: z.string().trim().max(120).optional(),
  district: z.string().trim().max(80).optional(),
  category: z.string().trim().max(120).optional(),
  condition: z.enum(['new', 'like_new', 'good', 'fair']).optional(),
  minPrice: z.number().int().min(0).max(999_999_999_999).optional(),
  maxPrice: z.number().int().min(0).max(999_999_999_999).optional(),
}).refine((v) => v.minPrice === undefined || v.maxPrice === undefined || v.minPrice <= v.maxPrice, { message: 'Harga minimum tidak boleh lebih besar dari maksimum.' });

const saveSearchSchema = z.object({
  name: z.string().trim().min(1, 'Nama pencarian wajib diisi.').max(120),
  filters: savedSearchFiltersSchema,
  alertEnabled: z.boolean().optional(),
});

export async function saveSearchAlert(input: { name: string; filters: Record<string, unknown>; alertEnabled?: boolean }) {
  try {
    const { supabase, user } = await requireServerUser();
    const parsed = saveSearchSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message || 'Data pencarian tidak valid.' };
    const { data, error } = await supabase.from('saved_searches').insert({
      user_id: user.id,
      name: parsed.data.name,
      filters: parsed.data.filters,
      alert_enabled: parsed.data.alertEnabled ?? true,
    }).select('id,name,alert_enabled,created_at').single();
    if (error) throw error;
    return { ok: true as const, data };
  } catch (error) { return { ok: false as const, error: friendly(error) }; }
}

export async function listSavedSearches() {
  try {
    const { supabase, user } = await requireServerUser();
    const { data, error } = await supabase.from('saved_searches').select('id,name,filters,alert_enabled,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(20);
    if (error) throw error;
    return { ok: true as const, searches: (data || []) as Array<{ id: string; name: string; filters: Record<string, unknown>; alert_enabled: boolean; created_at: string }> };
  } catch (error) { return { ok: false as const, error: friendly(error), searches: [] as Array<{ id: string; name: string; filters: Record<string, unknown>; alert_enabled: boolean; created_at: string }> }; }
}

export async function deleteSavedSearch(id: string) {
  try {
    const { supabase, user } = await requireServerUser();
    const parsed = z.string().uuid('Pencarian tidak valid.').safeParse(id);
    if (!parsed.success) return { ok: false as const, error: 'Pencarian tidak valid.' };
    const { error } = await supabase.from('saved_searches').delete().eq('id', parsed.data).eq('user_id', user.id);
    if (error) throw error;
    return { ok: true as const };
  } catch (error) { return { ok: false as const, error: friendly(error) }; }
}

export async function setSearchAlertEnabled(input: { id: string; enabled: boolean }) {
  try {
    const { supabase, user } = await requireServerUser();
    const parsed = z.object({ id: z.string().uuid(), enabled: z.boolean() }).safeParse(input);
    if (!parsed.success) return { ok: false as const, error: 'Data tidak valid.' };
    const { error } = await supabase.from('saved_searches').update({ alert_enabled: parsed.data.enabled }).eq('id', parsed.data.id).eq('user_id', user.id);
    if (error) throw error;
    return { ok: true as const };
  } catch (error) { return { ok: false as const, error: friendly(error) }; }
}

const orderSchema = z.object({
  listingId: z.string().uuid(),
  quantity: z.number().int().min(1).max(10000),
  paymentMethod: z.enum(['transfer', 'qris', 'ewallet', 'cod']),
  shippingAddress: z.record(z.unknown()),
});

export async function createEscrowOrder(input: z.infer<typeof orderSchema>) {
  try {
    const { supabase, user } = await requireServerUser();
    const parsed = orderSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, error: 'Data pesanan tidak valid.' };
    const { listingId, quantity, paymentMethod, shippingAddress } = parsed.data;
    const { data: listing, error: listingError } = await supabase.from('listings')
      .select('price,seller_id,owner_id,status,stock_quantity').eq('id', listingId).maybeSingle();
    if (listingError) throw listingError;
    if (!listing || !['published', 'active'].includes(listing.status)) return { ok: false as const, error: 'Listing tidak tersedia.' };
    const sellerId = listing.seller_id || listing.owner_id;
    if (!sellerId || sellerId === user.id) return { ok: false as const, error: 'Listing ini tidak dapat dibeli.' };
    if (quantity > (listing.stock_quantity ?? 0)) return { ok: false as const, error: 'Stok tidak mencukupi.' };
    const writer = getInquiryWriter();
    if (!writer) return { ok: false as const, error: 'Pemesanan belum tersedia.' };
    const subtotal = Number(listing.price) * quantity;
    const { data, error } = await writer.from('orders').insert({
      buyer_id: user.id, seller_id: sellerId, listing_id: listingId, quantity,
      subtotal, shipping_cost: 0, total: subtotal,
      payment_method: paymentMethod, shipping_address: shippingAddress,
      payment_status: 'pending', escrow_status: 'held', status: 'pending',
    }).select('id,order_number,total,payment_status,escrow_status,status').single();
    if (error) throw error;
    return { ok: true as const, data };
  } catch (error) {
    return { ok: false as const, error: friendly(error) };
  }
}


const reviewSchema = z.object({
  orderId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).optional(),
});

export async function createReview(input: z.infer<typeof reviewSchema>) {
  try {
    const { supabase, user } = await requireServerUser();
    const parsed = reviewSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, error: 'Data ulasan tidak valid.' };
    const { orderId, rating, comment } = parsed.data;
    const { data: order, error: orderError } = await supabase.from('orders')
      .select('seller_id,listing_id,status').eq('id', orderId).eq('buyer_id', user.id).maybeSingle();
    if (orderError) throw orderError;
    if (!order || order.status !== 'delivered') return { ok: false as const, error: 'Ulasan hanya untuk pesanan Anda yang sudah diterima.' };
    const writer = getInquiryWriter();
    if (!writer) return { ok: false as const, error: 'Ulasan belum tersedia.' };
    const { data, error } = await writer.from('reviews').insert({
      order_id: orderId, reviewer_id: user.id, reviewee_id: order.seller_id,
      listing_id: order.listing_id, rating, comment: comment || null,
    }).select('id,rating,comment,created_at').single();
    if (error) throw error;
    return { ok: true as const, data };
  } catch (error) {
    return { ok: false as const, error: friendly(error) };
  }
}

