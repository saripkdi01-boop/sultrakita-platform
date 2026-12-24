import type { Metadata } from 'next';
import type { ReactNode } from 'react';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '');
const pageUrl = siteUrl ? `${siteUrl}/web-studio` : undefined;
const title = 'Jasa Website Kendari Mulai Rp99.000 | SUKI Web Studio';
const description = 'Jasa pembuatan website di Kendari: landing page Rp99.000, company profile Rp299.000, toko online Rp499.000. Garansi bug 30 hari.';

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title: { absolute: title },
  description,
  ...(pageUrl ? { alternates: { canonical: pageUrl } } : {}),
  openGraph: {
    title,
    description,
    type: 'website',
    locale: 'id_ID',
    siteName: 'SUKI Apps',
    ...(pageUrl ? { url: pageUrl } : {}),
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: 'SUKI Apps' }],
  },
  twitter: { card: 'summary_large_image', title, description, images: ['/og-image.png'] },
};

export default function WebStudioLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
