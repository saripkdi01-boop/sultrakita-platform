import type { Metadata } from 'next';
import { getProperties } from '@/lib/actions/property';
import PropertiPageClient from './page-client';

// Tanpa env, canonical dihilangkan daripada menunjuk domain yang mati.
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '');
const pageUrl = siteUrl ? `${siteUrl}/properti` : undefined;

const title = 'SUKI Properti — Jual Beli & Sewa Properti Sulawesi Tenggara';
// Anti-fabrikasi: deskripsi meta tidak mengklaim "data terverifikasi" secara
// menyeluruh — status verifikasi bersifat per-listing (badge Terverifikasi).
const description = 'Cari rumah, tanah, ruko, dan properti lelang di Sulawesi Tenggara — dengan peta interaktif, foto, dan simulasi KPR.';

// Data awal di-render di server, diperbarui paling cepat tiap 10 menit.
export const revalidate = 600;
export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title,
  description,
  ...(pageUrl ? { alternates: { canonical: pageUrl } } : {}),
  openGraph: {
    title,
    description,
    type: 'website',
    ...(pageUrl ? { url: pageUrl } : {}),
    siteName: 'SUKI Apps',
    locale: 'id_ID',
    images: [{ url: '/og-image.png', alt: 'SUKI Apps' }],
  },
  twitter: { card: 'summary_large_image', title, description, images: ['/og-image.png'] },
};

export default async function PropertiPage() {
  const result = await getProperties();
  // Saat regenerasi gagal, lempar error agar halaman lama tetap dipakai.
  if (!result.ok && process.env.NEXT_PHASE !== 'phase-production-build') {
    throw new Error('Daftar properti belum dapat dimuat.');
  }
  return <PropertiPageClient initialProperties={result.data} />;
}
