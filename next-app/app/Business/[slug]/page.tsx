import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fetchBusinessBySlug } from '@/lib/businesses-query';
import { businessUrl } from '../_components/seo';
import BusinessProfileClient from './profile-client';

type Params = { params: Promise<{ slug: string }> };

// Metadata dan halaman berbagi satu pengambilan data per render.
const getBusiness = cache((slug: string) => fetchBusinessBySlug(slug));

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const business = await getBusiness(slug);
  if (!business) {
    return { title: 'Bisnis tidak ditemukan — SUKI Business' };
  }
  const description =
    (business.description || '').replace(/\s+/g, ' ').trim().slice(0, 155) ||
    `Profil ${business.name} di direktori SUKI Business.`;
  const url = businessUrl(`/${encodeURIComponent(business.slug)}`);
  const image = business.logo_url || business.cover_url;
  return {
    title: `${business.name} — SUKI Business`,
    description,
    ...(url ? { alternates: { canonical: url } } : {}),
    openGraph: {
      title: `${business.name} — SUKI Business`,
      description,
      ...(url ? { url } : {}),
      type: 'website',
      locale: 'id_ID',
      siteName: 'SUKI Apps',
      images: image ? [{ url: image }] : undefined,
    },
  };
}

export default async function BusinessProfilePage({ params }: Params) {
  const { slug } = await params;
  const business = await getBusiness(slug);
  if (!business) notFound();

  return <BusinessProfileClient business={business} />;
}
