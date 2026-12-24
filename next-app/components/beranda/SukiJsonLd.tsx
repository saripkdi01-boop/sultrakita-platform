const profileUrl = 'https://syarief-hidayatulloh.vercel.app/';
const studioUrl = 'https://suki-studio-web.vercel.app/';

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Person',
      '@id': `${profileUrl}#suki`,
      name: 'Syarief Hidayatulloh',
      alternateName: 'Suki',
      url: profileUrl,
      jobTitle: ['Founder', 'Web Development Specialist'],
      worksFor: { '@type': 'Organization', name: 'PT. Swarna Dwipa Property' },
      homeLocation: { '@type': 'Place', name: 'Kendari, Sulawesi Tenggara' },
    },
    {
      '@type': 'ProfessionalService',
      '@id': `${profileUrl}#suki-studio`,
      name: 'Suki Studio Web',
      url: studioUrl,
      telephone: '+6283168321064',
      founder: { '@id': `${profileUrl}#suki` },
      parentOrganization: { '@type': 'Organization', name: 'Suki Apps' },
      address: {
        '@type': 'PostalAddress',
        addressLocality: 'Kendari',
        addressRegion: 'Sulawesi Tenggara',
        addressCountry: 'ID',
      },
    },
  ],
};

const safeJson = JSON.stringify(jsonLd)
  .replace(/</g, '\\u003c')
  .replace(/>/g, '\\u003e')
  .replace(/&/g, '\\u0026');

export function SukiJsonLd() {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJson }} />;
}
