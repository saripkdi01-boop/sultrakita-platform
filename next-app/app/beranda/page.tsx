import type { Metadata } from 'next';
import BerandaPageClient from './page-client';
import { NewsJsonLd } from '@/components/news/NewsJsonLd';
import { SukiJsonLd } from '@/components/beranda/SukiJsonLd';

// Tanpa env, canonical dihilangkan daripada menunjuk domain yang mati.
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '');
const pageUrl = siteUrl ? `${siteUrl}/beranda` : undefined;

const title = 'Beranda — Cerita Warga Sulawesi Tenggara | SUKI Apps';
const description = 'SUKI Apps: kabar dan cerita warga Sulawesi Tenggara, berita teknologi dari media Indonesia, serta jasa website dari Kendari mulai Rp99.000.';

// Disamakan dengan cache berita (20 menit); feed berjalan di klien.
export const revalidate = 1200;
export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title: { absolute: title },
  description,
  ...(pageUrl ? { alternates: { canonical: pageUrl } } : {}),
  openGraph: {
    title,
    description,
    type: 'website',
    ...(pageUrl ? { url: pageUrl } : {}),
    siteName: 'SUKI Apps',
    locale: 'id_ID',
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: 'SUKI Apps' }],
  },
  twitter: { card: 'summary_large_image', title, description, images: ['/og-image.png'] },
};

export default function BerandaPage() {
  return (
    <>
      <SukiJsonLd />
      <NewsJsonLd />
      <BerandaPageClient />
    </>
  );
}
