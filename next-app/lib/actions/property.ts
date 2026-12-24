'use server';

import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';
import { getServerSupabase, requireServerUser } from '@/lib/supabase/server';
import { geocodeAddressNominatim } from '@/lib/geocode';
import { revalidatePath } from 'next/cache';
import { canEditListing, getUserRoles } from '@/lib/dal';
import { NextRequest } from 'next/server';
import { checkRateLimit } from '@/lib/rate-limit';
import { getInquiryWriter } from '@/lib/supabase/inquiry-writer';
import { withDocuments } from '@/lib/property-documents';

const PUBLIC_STATUSES = ['available', 'rented', 'sold'];
const PUBLIC_COLUMNS = 'id,seller_id,category,property_type,condition,furnishing,can_kpr,is_lelang,lelang_type,takeover_status,title,description,slug,price,price_type,is_negotiable,land_area_sqm,building_area_sqm,bedrooms,bathrooms,floors,furnished,ac_available,parking_slots,amenities,district,city,province,address_detail,maps_link,latitude,longitude,nearby_places,certificate_type,shm_status,is_bank_verified,is_admin_verified,images,video_url,virtual_tour_url,status,is_featured,views_count,favorites_count,inquiries_count,created_at';

// Tanpa cookies, agar daftar publik bisa di-cache.
function getPublicSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Supabase belum dikonfigurasi.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function isAdmin(supabase: Awaited<ReturnType<typeof getServerSupabase>>, userId: string) {
  const { data, error } = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle();
  if (error) throw error;
  return ['admin', 'super_admin'].includes(data?.role ?? '');
}

const propertySchema = z.object({ category: z.enum(['rumah_second','rumah_mewah','rumah_subsidi','kos_kosan','kontrakan','tanah_kavling','tanah_kosong','ruko','gudang','kantor','ruang_usaha','properti_lelang','takeover_kpr','properti_developer','apartemen','villa_resort']), title: z.string().trim().min(5).max(140), description: z.string().trim().max(4000).optional(), price: z.coerce.number().min(0), priceType: z.enum(['per_bulan','per_tahun','total','mulai_dari','nego']), isNegotiable: z.boolean().default(true), landAreaSqm: z.coerce.number().nonnegative().optional(), buildingAreaSqm: z.coerce.number().nonnegative().optional(), bedrooms: z.coerce.number().int().nonnegative().default(0), bathrooms: z.coerce.number().int().nonnegative().default(0), floors: z.coerce.number().int().positive().default(1), furnished: z.boolean().default(false), acAvailable: z.boolean().default(false), parkingSlots: z.coerce.number().int().nonnegative().default(0), amenities: z.array(z.string()).max(20).default([]), district: z.string().trim().min(2).max(80), city: z.string().trim().default('Kendari'), province: z.string().trim().default('Sulawesi Tenggara'), addressDetail: z.string().trim().max(400).optional(), postalCode: z.string().trim().max(12).optional(), mapsLink: z.string().url().optional().or(z.literal('')), latitude: z.coerce.number().min(-90).max(90).optional(), longitude: z.coerce.number().min(-180).max(180).optional(), nearbyPlaces: z.array(z.record(z.unknown())).max(20).default([]), certificateType: z.enum(['SHM','SHGB','Girik','Letter C','Adat']).optional(), condition: z.enum(['new','second','need_renovation']).default('second'), furnishing: z.enum(['unfurnished','semi_furnished','furnished']).optional(), canKpr: z.boolean().default(false), isLelang: z.boolean().default(false), lelangType: z.enum(['bank_lelang','lelang_ecommerce','lelang_kpkn']).optional(), takeoverStatus: z.enum(['available','in_progress','sold']).optional(), shmStatus: z.string().trim().max(40).optional(), isBankVerified: z.boolean().default(false), verificationDocuments: z.array(z.string().trim().min(1).max(1024)).max(10).default([]), images: z.array(z.string().url()).max(12).default([]), videoUrl: z.string().url().optional().or(z.literal('')), virtualTourUrl: z.string().url().optional().or(z.literal('')), subsidyProgram: z.string().trim().max(80).optional(), incomeRequirement: z.coerce.number().nonnegative().optional(), auctionStartDate: z.string().optional(), auctionEndDate: z.string().optional(), startingBid: z.coerce.number().nonnegative().optional(), status: z.enum(['draft','pending_review','available','rented','sold','archived','rejected']).optional() });
type PropertyInput = z.infer<typeof propertySchema>;
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Properti belum dapat diproses.';
const slugify = (value: string) => `${value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${crypto.randomUUID().slice(0, 8)}`;

export async function getProperties(filters: { category?: PropertyInput['category']; regency?: string; district?: string; subdistrict?: string; minPrice?: number; maxPrice?: number; certificateTypes?: string[]; canKpr?: boolean; isLelang?: boolean; takeover?: boolean; featured?: boolean; page?: number; pageSize?: number; search?: string } = {}) {
  try {
    let query = getPublicSupabase().from('properties').select(PUBLIC_COLUMNS)
      .in('status', PUBLIC_STATUSES)
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false });
    if (filters.category) query = query.eq('category', filters.category);
    if (filters.regency) query = query.eq('regency_name', filters.regency);
    if (filters.district) query = query.ilike('district', `%${filters.district}%`);
    if (filters.subdistrict) query = query.eq('subdistrict_name', filters.subdistrict);
    if (filters.certificateTypes?.length) query = query.in('certificate_type', filters.certificateTypes);
    if (filters.canKpr) query = query.eq('can_kpr', true);
    if (filters.isLelang) query = query.eq('is_lelang', true);
    if (filters.takeover) query = query.eq('category', 'takeover_kpr');
    if (filters.minPrice !== undefined) query = query.gte('price', filters.minPrice);
    if (filters.maxPrice !== undefined) query = query.lte('price', filters.maxPrice);
    if (filters.featured) query = query.eq('is_featured', true);
    if (filters.search) { const term = filters.search.replace(/[%_,()]/g, ' ').trim().slice(0, 80); if (term) query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%`); }
    const pageSize = Math.min(Math.max(filters.pageSize ?? 60, 1), 100);
    const page = Math.max(filters.page ?? 1, 1);
    query = query.range((page - 1) * pageSize, page * pageSize);
    const { data, error } = await query;
    if (error) throw error;
    const rows = data || [];
    return { ok: true as const, data: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
  } catch (error) {
    return { ok: false as const, error: errorMessage(error), data: [] };
  }
}
export async function getPropertyById(id: string) {
  try {
    const supabase = await getServerSupabase();
    const columns = `${PUBLIC_COLUMNS},postal_code,published_at,auction_start_date,auction_end_date,starting_bid,current_bid,total_bids,subsidy_program,income_requirement`;
    const { data, error } = await supabase.from('properties').select(columns as '*').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data || PUBLIC_STATUSES.includes(data.status)) return { ok: true as const, data };
    const { data: { user } } = await supabase.auth.getUser();
    const allowed = !!user && (user.id === data.seller_id || await isAdmin(supabase, user.id));
    return { ok: true as const, data: allowed ? data : null };
  } catch (error) {
    return { ok: false as const, error: errorMessage(error) };
  }
}
export async function createProperty(input: unknown) { try { const parsed = propertySchema.parse(input); const { supabase, user } = await requireServerUser();
    // Fase 3.3: geocode saat simpan bila koordinat belum diisi. Kegagalan geocode TIDAK menggagalkan insert.
    let geoLat: number | null = parsed.latitude ?? null;
    let geoLng: number | null = parsed.longitude ?? null;
    if (geoLat == null || geoLng == null) {
      const geo = await geocodeAddressNominatim({ addressDetail: parsed.addressDetail, district: parsed.district, city: parsed.city, province: parsed.province }).catch(() => null);
      if (geo) { geoLat = geo.lat; geoLng = geo.lng; }
    }
    const { data, error } = await supabase.from('properties').insert({ seller_id: user.id, category: parsed.category, title: parsed.title, slug: slugify(parsed.title), description: parsed.description || null, price: parsed.price, price_type: parsed.priceType, is_negotiable: parsed.isNegotiable, land_area_sqm: parsed.landAreaSqm ?? null, building_area_sqm: parsed.buildingAreaSqm ?? null, bedrooms: parsed.bedrooms, bathrooms: parsed.bathrooms, floors: parsed.floors, furnished: parsed.furnishing ? parsed.furnishing !== 'unfurnished' : parsed.furnished, ac_available: parsed.acAvailable, parking_slots: parsed.parkingSlots, amenities: parsed.amenities, district: parsed.district, city: parsed.city, province: parsed.province, address_detail: parsed.addressDetail || null, postal_code: parsed.postalCode || null, maps_link: parsed.mapsLink || null, latitude: geoLat, longitude: geoLng, nearby_places: parsed.nearbyPlaces, certificate_type: parsed.certificateType || null, property_type: parsed.category, condition: parsed.condition, furnishing: parsed.furnishing || null, can_kpr: parsed.canKpr, is_lelang: parsed.isLelang || parsed.category === 'properti_lelang', lelang_type: parsed.lelangType || null, takeover_status: parsed.takeoverStatus || null, shm_status: parsed.shmStatus || null, is_bank_verified: false, verification_documents: parsed.verificationDocuments, images: parsed.images, video_url: parsed.videoUrl || null, virtual_tour_url: parsed.virtualTourUrl || null, subsidy_program: parsed.subsidyProgram || null, income_requirement: parsed.incomeRequirement ?? null, auction_start_date: parsed.auctionStartDate || null, auction_end_date: parsed.auctionEndDate || null, starting_bid: parsed.startingBid ?? null, status: 'pending_review', published_at: null }).select('id,title,slug,category,status').single(); if (error) throw error; revalidatePath('/properti'); return { ok: true as const, data }; } catch (error) { return { ok: false as const, error: errorMessage(error) }; } }
export async function updateProperty(id: string, input: Partial<PropertyInput>) { try { const { supabase, user } = await requireServerUser(); const roles = await getUserRoles(user.id); const { data: existing, error: ownerError } = await supabase.from('properties').select('seller_id,status').eq('id', id).maybeSingle(); if (ownerError) throw ownerError; if (!canEditListing(user.id, existing ? { seller_id: existing.seller_id } : null, roles)) return { ok: false as const, error: 'Akses ditolak: hanya pemilik atau admin yang dapat mengubah properti ini.' }; const parsedResult = propertySchema.partial().safeParse(input); if (!parsedResult.success) return { ok: false as const, error: 'Data properti tidak valid. Periksa kembali isian Anda.' }; const parsed = parsedResult.data;
if (!(await isAdmin(supabase, user.id))) {
  delete parsed.isBankVerified;
  if (parsed.status === existing?.status) delete parsed.status;
  if (parsed.status === 'available' || parsed.status === 'rejected') {
    return { ok: false as const, error: 'Status ini hanya dapat diubah oleh admin.' };
  }
  if ((parsed.status === 'sold' || parsed.status === 'rented') && !PUBLIC_STATUSES.includes(existing?.status ?? '')) {
    return { ok: false as const, error: 'Listing harus disetujui admin terlebih dahulu.' };
  }
}
const row: Record<string, unknown> = {}; for (const [key, value] of Object.entries(parsed)) { const map: Record<string,string> = { priceType:'price_type',isNegotiable:'is_negotiable',landAreaSqm:'land_area_sqm',buildingAreaSqm:'building_area_sqm',acAvailable:'ac_available',parkingSlots:'parking_slots',nearbyPlaces:'nearby_places',certificateType:'certificate_type',isBankVerified:'is_bank_verified',verificationDocuments:'verification_documents',videoUrl:'video_url',virtualTourUrl:'virtual_tour_url',subsidyProgram:'subsidy_program',incomeRequirement:'income_requirement',auctionStartDate:'auction_start_date',auctionEndDate:'auction_end_date',startingBid:'starting_bid',propertyType:'property_type',condition:'condition',furnishing:'furnishing',canKpr:'can_kpr',isLelang:'is_lelang',lelangType:'lelang_type',takeoverStatus:'takeover_status',addressDetail:'address_detail',postalCode:'postal_code',mapsLink:'maps_link',shmStatus:'shm_status' }; row[map[key] || key] = value; } const { data, error } = await supabase.from('properties').update(row).eq('id', id).select('id,title,status,updated_at').single(); if (error) throw error; revalidatePath('/properti'); revalidatePath(`/properti/${id}`); return { ok: true as const, data }; } catch (error) { return { ok: false as const, error: errorMessage(error) }; } }
export async function deleteProperty(id: string) { try { const { supabase, user } = await requireServerUser(); const roles = await getUserRoles(user.id); const { data: existing, error: ownerError } = await supabase.from('properties').select('seller_id').eq('id', id).maybeSingle(); if (ownerError) throw ownerError; if (!canEditListing(user.id, existing ? { seller_id: existing.seller_id } : null, roles)) return { ok: false as const, error: 'Akses ditolak: hanya pemilik atau admin yang dapat menghapus properti ini.' }; const { error } = await supabase.from('properties').delete().eq('id', id); if (error) throw error; revalidatePath('/properti'); revalidatePath(`/properti/${id}`); return { ok: true as const }; } catch (error) { return { ok: false as const, error: errorMessage(error) }; } }
export async function updatePropertyStatus(id: string, status: 'draft'|'pending_review'|'available'|'rented'|'sold'|'archived'|'rejected') { if (status === 'available' || status === 'rejected') return { ok: false as const, error: 'Status available/rejected hanya dapat diubah oleh admin.' }; return updateProperty(id, { status } as Partial<PropertyInput>); }
export async function togglePropertyFavorite(propertyId: string) { try { const { supabase, user } = await requireServerUser(); const { data: existing } = await supabase.from('property_favorites').select('id').eq('user_id', user.id).eq('property_id', propertyId).maybeSingle(); const result = existing ? await supabase.from('property_favorites').delete().eq('id', existing.id) : await supabase.from('property_favorites').insert({ user_id: user.id, property_id: propertyId }); if (result.error) throw result.error; return { ok: true as const, isFavorite: !existing }; } catch (error) { return { ok: false as const, error: errorMessage(error) }; } }
export async function getUserFavoriteProperties() { try { const { supabase, user } = await requireServerUser(); const { data, error } = await supabase.from('property_favorites').select('property_id').eq('user_id', user.id); if (error) throw error; return { ok: true as const, data: (data || []).map(row => row.property_id) }; } catch (error) { return { ok: false as const, error: errorMessage(error), data: [] }; } }
export async function createPropertyInquiry(propertyId: string, message: string, contactMethod: 'chat'|'whatsapp'|'email'|'phone' = 'chat') { try { const { supabase, user } = await requireServerUser(); const parsed = z.string().trim().min(2).max(2000).parse(message);
if (await checkRateLimit(new NextRequest('http://localhost'), 'inquiry', `property:${user.id}`)) {
  return { ok: false as const, error: 'Terlalu banyak pesan. Coba lagi sebentar.' };
}
const { data: target } = await supabase.from('properties').select('id').eq('id', propertyId).in('status', PUBLIC_STATUSES).maybeSingle();
if (!target) return { ok: false as const, error: 'Properti tidak tersedia.' };
const writer = getInquiryWriter();
if (!writer) return { ok: false as const, error: 'Pengiriman pesan belum tersedia.' };
const { data, error } = await writer.from('property_inquiries').insert({ property_id: propertyId, inquirer_id: user.id, message: parsed, contact_method: contactMethod }).select('id,status,created_at').single(); if (error) throw error; if (data?.id) await notifySellerOfInquiry(propertyId, data.id, parsed); return { ok: true as const, data }; } catch (error) { return { ok: false as const, error: errorMessage(error) }; } }
export async function getPropertyInquiries(propertyId: string) { try { const { supabase, user } = await requireServerUser(); const { data, error } = await supabase.from('property_inquiries').select('id,property_id,inquirer_id,message,contact_method,status,scheduled_viewing_at,created_at').eq('property_id', propertyId); if (error) throw error; return { ok: true as const, data: data || [] }; } catch (error) { return { ok: false as const, error: errorMessage(error), data: [] }; } }
export async function placePropertyBid(propertyId: string, bidAmount: number) { try { const { supabase, user } = await requireServerUser(); const parsed = z.number().positive().parse(bidAmount); const { data, error } = await supabase.from('property_bids').insert({ property_id: propertyId, bidder_id: user.id, bid_amount: parsed }).select('id,bid_amount,created_at').single(); if (error) throw error; return { ok: true as const, data }; } catch (error) { return { ok: false as const, error: errorMessage(error) }; } }


export async function getMyProperties() {
  try {
    const { supabase, user } = await requireServerUser();
    const { data, error } = await supabase.from('properties').select('id,title,category,price,price_type,status,is_admin_verified,images,created_at,updated_at').eq('seller_id', user.id).order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    return { ok: true as const, data: await withDocuments(supabase, data || []) };
  } catch (error) {
    return { ok: false as const, error: errorMessage(error), data: [] };
  }
}

export async function getMyProperty(id: string) {
  try {
    const { supabase, user } = await requireServerUser();
    const { data, error } = await supabase.from('properties').select('id,title,description,category,price,price_type,is_negotiable,status,is_admin_verified,images,bedrooms,bathrooms,floors,land_area_sqm,building_area_sqm,certificate_type,condition,furnishing,can_kpr,parking_slots,ac_available,furnished,amenities,created_at,updated_at').eq('id', id).eq('seller_id', user.id).maybeSingle();
    if (error) throw error;
    return { ok: true as const, data: data ? (await withDocuments(supabase, [data]))[0] : null };
  } catch (error) {
    return { ok: false as const, error: errorMessage(error), data: null };
  }
}


export async function getMyPropertyInquiries() {
  try {
    const { supabase, user } = await requireServerUser();
    const { data: properties, error: propertyError } = await supabase.from('properties').select('id,title').eq('seller_id', user.id).limit(100);
    if (propertyError) throw propertyError;
    const propertyRows = properties || [];
    const propertyIds = propertyRows.map(row => row.id);
    if (!propertyIds.length) return { ok: true as const, data: [] };
    const { data: inquiries, error } = await supabase.from('property_inquiries').select('id,property_id,inquirer_id,message,contact_method,status,scheduled_viewing_at,created_at').in('property_id', propertyIds).order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    const titles = new Map(propertyRows.map(row => [row.id, row.title]));
    return { ok: true as const, data: (inquiries || []).map(row => ({ ...row, property_title: titles.get(row.property_id) || 'Properti' })) };
  } catch (error) {
    return { ok: false as const, error: errorMessage(error), data: [] };
  }
}

export async function updateMyPropertyInquiryStatus(id: string, status: 'new' | 'contacted' | 'scheduled' | 'closed') {
  try {
    const { supabase, user } = await requireServerUser();
    const { data: owned } = await supabase.from('properties').select('id').eq('seller_id', user.id).limit(100);
    const propertyIds = (owned || []).map(row => row.id);
    const { data, error } = await supabase.from('property_inquiries').update({ status }).eq('id', id).in('property_id', propertyIds).select('id,status').single();
    if (error) throw error;
    return { ok: true as const, data };
  } catch (error) {
    return { ok: false as const, error: errorMessage(error) };
  }
}


async function notifySellerOfInquiry(propertyId: string, inquiryId: string, message: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL || process.env.EMAIL_FROM;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!apiKey || !from || !supabaseUrl || !serviceRoleKey) return;
  try {
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: property } = await admin.from('properties').select('seller_id,title').eq('id', propertyId).maybeSingle();
    if (!property?.seller_id) return;
    const { data: contact } = await admin.from('profile_contacts').select('email').eq('profile_id', property.seller_id).maybeSingle();
    if (!contact?.email) return;
    const replyTo = process.env.EMAIL_REPLY_TO;
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [contact.email], ...(replyTo ? { reply_to: replyTo } : {}), subject: `Inquiry baru untuk ${property.title}`, text: `Ada inquiry baru untuk property ${property.title}.\n\nPesan:\n${message}\n\nBuka dashboard seller untuk menindaklanjuti: /dashboard/inquiries\nID inquiry: ${inquiryId}` }),
    });
    if (!response.ok) console.error('Resend inquiry notification failed', response.status);
  } catch (error) {
    console.error('Resend inquiry notification unavailable', error);
  }
}

export async function getSimilarProperties(property: { id: string; category?: PropertyInput['category']; district?: string; price?: number; regency_name?: string; regencyName?: string }) {
  try {
    const result = await getProperties({ category: property.category });
    if (!result.ok || !Array.isArray(result.data)) return { ok: true as const, data: [] as any[] };
    const price = Number(property.price) || 0;
    return { ok: true as const, data: (result.data as any[])
      .filter(item => String(item.id) !== String(property.id))
      .map(item => {
        let score = 0;
        if (item.district && property.district && item.district === property.district) score += 2;
        const itemPrice = Number(item.price) || 0;
        if (price > 0 && itemPrice > 0 && Math.abs(itemPrice - price) / price <= 0.35) score += 2;
        const regency = property.regency_name ?? property.regencyName;
        if (item.regency_name && regency && item.regency_name === regency) score += 1;
        if (Array.isArray(item.images) && item.images.length > 0) score += 0.5;
        return { item, score };
      })
      .filter(entry => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map(entry => entry.item) };
  } catch {
    return { ok: false as const, data: [] as any[] };
  }
}

export async function getPropertySearchSuggestions(query: string) {
  try {
    const term = String(query ?? '').replace(/[%_,()]/g, ' ').trim().slice(0, 80);
    if (term.length < 2) return { ok: true as const, data: [] as { type: 'district' | 'title'; label: string; sub?: string }[] };
    const { data, error } = await getPublicSupabase().from('properties')
      .select('title,district,city')
      .in('status', PUBLIC_STATUSES)
      .or(`title.ilike.%${term}%,district.ilike.%${term}%,city.ilike.%${term}%`)
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(30);
    if (error) throw error;
    const rows = (data || []) as { title?: string | null; district?: string | null; city?: string | null }[];
    const lower = term.toLowerCase();
    const suggestions: { type: 'district' | 'title'; label: string; sub?: string }[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      const district = row.district?.trim();
      if (district && district.toLowerCase().includes(lower) && !seen.has(`district:${district.toLowerCase()}`)) {
        seen.add(`district:${district.toLowerCase()}`);
        suggestions.push({ type: 'district', label: district, sub: row.city?.trim() || undefined });
      }
    }
    for (const row of rows) {
      const title = row.title?.trim();
      if (title && title.toLowerCase().includes(lower) && !seen.has(`title:${title.toLowerCase()}`)) {
        seen.add(`title:${title.toLowerCase()}`);
        const sub = [row.district?.trim(), row.city?.trim()].filter(Boolean).join(', ');
        suggestions.push({ type: 'title', label: title, sub: sub || undefined });
      }
    }
    return { ok: true as const, data: suggestions.slice(0, 8) };
  } catch {
    return { ok: false as const, data: [] as { type: 'district' | 'title'; label: string; sub?: string }[] };
  }
}
