/**
 * Konten homepage Suki Apps (sukiapps.web.id) — satu sumber kebenaran.
 *
 * Aturan kejujuran (master prompt homepage v2 + prompt Ren v1, 26 Nov 2026):
 * - Harga mulai: Rp99.000 / $290 (keputusan Suki 26 Des 2026, menggantikan
 *   klaim Rp 2,5 jt / $149). Paket lain belum dipetakan ulang ke daftar harga
 *   tercatat; jangan ubah tanpa keputusan Suki.
 * - Fitur tiap paket diterjemahkan dari halaman Studio (public/suki-studio/index.html),
 *   bukan dikarang.
 * - Portofolio: tiga produk yang benar-benar live (sama dengan seksi "Work" di Studio).
 * - Testimoni: BELUM ADA kutipan terverifikasi → placeholder jelas, tidak dikarang.
 * - Cari penanda: [CONTOH], [TESTIMONI …], [NOMOR WA RESMI], [HARGA RUPIAH CARE PLAN …].
 */

export type DoorId = 'marketplace' | 'properti' | 'lowongan' | 'komunitas' | 'bisnis' | 'kendari';

export type Door = {
  id: DoorId;
  name: string;
  href: string;
  /** Satuan angka hidup, mis. "listing aktif". */
  unit: string;
  /** Satu kalimat manfaat spesifik per ruang. */
  benefit: string;
};

export const DOORS: Door[] = [
  {
    id: 'marketplace',
    name: 'Marketplace',
    href: '/marketplace',
    unit: 'listing aktif',
    benefit: 'Jual dan beli barang dari penjual di sekitarmu, langsung dari HP.',
  },
  {
    id: 'properti',
    name: 'Properti',
    href: '/properti',
    unit: 'properti tersedia',
    benefit: 'Rumah, tanah, dan kos di Sultra — lengkap dengan simulasi KPR.',
  },
  {
    id: 'lowongan',
    name: 'Lowongan',
    href: '/jobs',
    unit: 'lowongan dibuka',
    benefit: 'Peluang kerja dari usaha dan perusahaan lokal Sulawesi Tenggara.',
  },
  {
    id: 'komunitas',
    name: 'Komunitas',
    href: '/groups',
    unit: 'grup publik',
    benefit: 'Gabung grup warga, hobi, dan usaha — ngobrol dengan orang sekampung.',
  },
  {
    id: 'bisnis',
    name: 'Bisnis',
    href: '/Business',
    unit: 'usaha terdaftar',
    benefit: 'Daftarkan usahamu di direktori supaya gampang ditemukan pelanggan lokal.',
  },
  {
    id: 'kendari',
    name: 'Kendari Lokal',
    href: '/kendari',
    unit: 'panduan kategori',
    benefit: 'Panduan jual-beli khas Kendari: motor bekas, kos, kuliner, sampai jasa tukang.',
  },
];

/* ------------------------------------------------------------------ */
/* Harga — satu harga, dua mata uang                                   */
/* ------------------------------------------------------------------ */

export type Currency = 'idr' | 'usd';

export type Tier = {
  id: 'website' | 'ai-web-app' | 'saas';
  name: string;
  price: Record<Currency, string>;
  /** Ringkasan durasi & sifat, dari Studio. */
  meta: string;
  features: string[];
};

export const PRICE_SENTENCE =
  'Harga yang sama, dalam rupiah untuk Indonesia dan dolar untuk klien internasional.';

export const TIERS: Tier[] = [
  {
    id: 'website',
    name: 'Website',
    price: { idr: 'Rp99.000', usd: '$290' },
    meta: 'Sekali bayar · 5+ halaman · tayang ±2 hari',
    features: [
      'Website premium 5+ halaman',
      'Desain mobile-first dengan animasi',
      'Integrasi kontak & WhatsApp',
      'Pengaturan SEO dasar',
    ],
  },
  {
    id: 'ai-web-app',
    name: 'AI Web App',
    price: { idr: 'Rp 5 jt', usd: '$299' },
    meta: 'Sekali bayar · terhubung AI · tayang ≤1 minggu',
    features: [
      'Semua yang ada di paket Website',
      'Chat AI & fitur pintar bawaan',
      'Toko online atau sistem booking',
      'Analitik + SEO lanjutan',
      'Dukungan prioritas 30 hari',
    ],
  },
  {
    id: 'saas',
    name: 'SaaS Platform',
    price: { idr: 'Rp 8 jt', usd: '$499' },
    meta: 'Sekali bayar · platform custom · tayang ≤1 minggu',
    features: [
      'Web app atau produk SaaS',
      'Login, database, dan dashboard',
      'Integrasi fitur AI',
      'Dukungan prioritas 90 hari',
    ],
  },
];

export const CARE_PLAN = {
  name: 'Care Plan',
  /** Owner baru menetapkan harga dolar. Rupiah belum ditetapkan — jangan dikarang. */
  price: '$29',
  period: '/bln',
  /* [HARGA RUPIAH CARE PLAN — KONFIRMASI OWNER] — ganti catatan ini bila Kiki menetapkan angka rupiah. */
  idrNote: 'Harga rupiah dikonfirmasi saat konsultasi.',
  features: ['Hosting & cek uptime', 'Backup rutin', 'Update keamanan', 'Perubahan konten kecil'],
  footnote: 'Opsional, bisa berhenti kapan saja.',
};

/** Pengurang risiko — semuanya fakta dari halaman Studio (FAQ & pricing). */
export const RISK_REDUCERS = [
  { title: 'Bayar 50/50', text: 'Separuh di awal, separuh saat website tayang.' },
  { title: 'Kode 100% milik klien', text: 'Domain, kode, dan konten jadi milikmu sepenuhnya.' },
  { title: 'Harga dikunci di awal', text: 'Disepakati tertulis sebelum mulai — tanpa tagihan kejutan.' },
  { title: 'Revisi termasuk', text: 'Setiap paket sudah termasuk putaran revisi desain.' },
];

/** Jangkar harga pasar — angka publikasi penyedia, dikutip dari Studio (dicek Okt 2026). */
export const MARKET_ANCHOR = {
  rows: [
    { label: 'Agensi kreatif premium', value: 'mulai $50.000' },
    { label: 'Rentang pasar desain web (data WebFX)', value: '$1.000 – $30.000' },
    { label: 'Suki Studio — harga tetap', value: '$290 – $499', ours: true },
  ],
  source:
    'Angka pasar adalah rentang yang dipublikasikan penyedia sendiri (dicek Oktober 2026) — untuk menunjukkan selisih, bukan hasil kerja kami.',
};

/* ------------------------------------------------------------------ */
/* Bukti nyata                                                         */
/* ------------------------------------------------------------------ */

/**
 * PORTOFOLIO — cara menambah proyek baru ("spot berikutnya"):
 *   1. Simpan tangkapan layar ASLI ke /public/images/homepage/portfolio-<id>-mobile.jpg
 *      (640×1385, ≤150 KB) dan opsional portfolio-<id>-desktop.jpg (1280×800).
 *   2. Tambahkan satu objek di PORTFOLIO dengan `addedAt` = tanggal masuk portofolio.
 *   3. Selesai. Urutan dihitung otomatis: `LATEST_COUNT` proyek terbaru tampil besar
 *      di baris "Proyek terbaru", sisanya turun ke "Karya sebelumnya".
 * Jangan menulis klaim/angka yang tidak bisa dibuka di situsnya sendiri.
 */
export type PortfolioItem = {
  id: string;
  /** Label jenis proyek, mis. "Company profile", "Proyek klien". */
  kind: string;
  /** 'live' = sudah tayang dengan data asli; 'pratinjau' = draf menunggu data klien. */
  status: 'live' | 'pratinjau';
  /** Tanggal masuk portofolio (YYYY-MM-DD) — hanya untuk urutan, tidak ditampilkan. */
  addedAt: string;
  title: string;
  problem: string;
  outcome: string;
  url: string;
  urlLabel: string;
  mobileShot: string;
  mobileAlt: string;
  desktopShot?: string;
  desktopAlt?: string;
};

/** Jumlah proyek terbaru yang ditampilkan besar di atas. */
export const LATEST_COUNT = 2;

export const PORTFOLIO: PortfolioItem[] = [
  {
    id: 'psi-kendari',
    kind: 'Portal berita & data',
    status: 'live',
    addedAt: '2026-11-29',
    title: 'PSI Kendari — portal berita & data pemilu Kota Kendari',
    problem: 'Kabar partai, berita daerah, dan data pemilu tersebar di banyak kanal.',
    outcome: 'Satu portal: Data Pemilu DPRD Kota Kendari 2024 bersumber KPU, kanal klarifikasi, agregasi berita politik, pencarian, dan mode gelap.',
    url: 'https://psi-kendari-website.vercel.app/',
    urlLabel: 'situs PSI Kendari',
    mobileShot: '/images/homepage/portfolio-psi-mobile.jpg',
    mobileAlt: 'Tampilan HP halaman Data Pemilu Kendari 2024 di situs PSI Kendari',
    desktopShot: '/images/homepage/portfolio-psi-desktop.jpg',
    desktopAlt: 'Tampilan desktop halaman Data Pemilu Kendari 2024 di situs PSI Kendari',
  },
  {
    id: 'cahyo-konstruksi',
    kind: 'Company profile',
    status: 'pratinjau',
    addedAt: '2026-11-29',
    title: 'PT Cahyo Jaya Konstruksi — kontraktor umum, Kendari',
    problem: 'Calon klien sulit menilai kontraktor tanpa profil, layanan, dan alur kerja yang jelas.',
    outcome: 'Company profile: 6 bidang pekerjaan, standar kerja, alur proyek, dan konsultasi WhatsApp. Versi pratinjau — foto & data proyek asli menyusul dari klien.',
    url: 'https://pt-cahyo-jaya-konstruksi.vercel.app/',
    urlLabel: 'pratinjau situs',
    mobileShot: '/images/homepage/portfolio-cahyo-mobile.jpg',
    mobileAlt: 'Tampilan HP bagian Standar Kerja di website PT Cahyo Jaya Konstruksi',
    desktopShot: '/images/homepage/portfolio-cahyo-desktop.jpg',
    desktopAlt: 'Tampilan desktop bagian Bidang Pekerjaan Konstruksi di website PT Cahyo Jaya Konstruksi',
  },
  {
    id: 'senten',
    kind: 'Proyek klien',
    status: 'live',
    addedAt: '2026-11-26',
    title: 'Website personal agen properti — Senten Febrari Kadir Massa, Kendari',
    problem: 'Listing tersebar di brosur dan chat.',
    outcome: 'Personal branding + katalog Bumi Samarkand & Villa Madinah Land, simulasi KPR, tombol WhatsApp. Live dan dikelola klien.',
    url: 'https://senchen.vercel.app/',
    urlLabel: 'senchen.vercel.app',
    mobileShot: '/images/homepage/portfolio-senten-mobile.jpg',
    mobileAlt: 'Tampilan HP website agen properti Senten Febrari Kadir Massa',
    // Screenshot asli lama dipertahankan sebagai tampilan detail desktop.
    desktopShot: '/images/portfolio-senten.jpg',
    desktopAlt: 'Tampilan desktop website agen properti Senten Febrari Kadir Massa',
  },
  {
    id: 'grahaos',
    kind: 'Produk kami',
    status: 'live',
    addedAt: '2026-11-26',
    title: 'GrahaOS — sistem operasi untuk developer properti',
    problem: 'Proyek, keuangan, dan legal dicatat di spreadsheet terpisah.',
    outcome: 'SaaS multi-tenant: proyek, keuangan, inventori, legal, dan CRM dalam satu sistem. Live, database penuh sudah dimigrasi.',
    url: 'https://grahaos.vercel.app/',
    urlLabel: 'grahaos.vercel.app',
    mobileShot: '/images/homepage/portfolio-grahaos-mobile.jpg',
    mobileAlt: 'Tampilan HP layar masuk GrahaOS',
  },
  {
    id: 'sukiapps',
    kind: 'Platform kami',
    status: 'live',
    addedAt: '2026-11-26',
    title: 'Suki Apps — ekosistem digital Sulawesi Tenggara',
    problem: 'Layanan lokal tersebar di banyak aplikasi dan grup chat.',
    outcome: 'Marketplace, properti, lowongan, komunitas, dan direktori bisnis dalam satu ekosistem. Live di produksi — halaman yang sedang kamu baca.',
    url: 'https://suki-apps-five.vercel.app/',
    urlLabel: 'suki-apps-five.vercel.app',
    mobileShot: '/images/homepage/portfolio-sukiapps-mobile.jpg',
    mobileAlt: 'Tampilan HP beranda Suki Apps',
  },
];

/** Portofolio terurut terbaru → terlama (urutan array dipakai sebagai penentu bila tanggal sama). */
export function splitPortfolio(items: PortfolioItem[] = PORTFOLIO) {
  const sorted = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => b.item.addedAt.localeCompare(a.item.addedAt) || a.index - b.index)
    .map(({ item }) => item);
  return { latest: sorted.slice(0, LATEST_COUNT), previous: sorted.slice(LATEST_COUNT) };
}

export const TESTIMONIAL = {
  /** false = belum ada kutipan terverifikasi; JANGAN isi dengan kutipan karangan. */
  verified: false,
  quote: '[TESTIMONI — ISI DENGAN KUTIPAN KLIEN TERVERIFIKASI]',
  /** Isi saat terverifikasi: nama, peran, dan satu metrik nyata (dengan izin klien). */
  name: '',
  role: '',
  metric: '',
  pendingNote:
    'Kami tidak memakai testimoni berbayar atau kutipan karangan. Kutipan klien pertama yang terverifikasi — nama, peran, dan satu metrik nyata — tampil di sini dengan izin.',
};

/* ------------------------------------------------------------------ */
/* Produk Suki                                                         */
/* ------------------------------------------------------------------ */

export const PRODUCTS = [
  {
    id: 'grahaos',
    name: 'GrahaOS',
    tag: 'SaaS properti',
    benefit: 'Proyek, keuangan, inventori, legal, dan CRM developer properti dalam satu sistem.',
    href: 'https://grahaos.vercel.app/',
    external: true,
  },
  {
    id: 'sukiapps',
    name: 'Suki Apps',
    tag: 'Ekosistem lokal',
    benefit: 'Enam ruang digital Sultra — dari jual-beli sampai komunitas — dengan satu akun.',
    href: '/beranda',
    external: false,
  },
  {
    id: 'studio',
    name: 'Suki Studio Web',
    tag: 'Jasa website',
    benefit: 'Website, AI web app, dan SaaS dengan harga tetap yang disepakati di awal.',
    href: '/suki-studio/index.html',
    external: false,
  },
  {
    id: 'hermes',
    name: 'Hermes Agent',
    tag: 'Asisten AI Android',
    benefit: 'Chat AI dengan input suara dan lampiran, dirancang ringan untuk HP kelas pemula.',
    href: null,
    external: false,
  },
] as const;

/* ------------------------------------------------------------------ */
/* WhatsApp                                                            */
/* ------------------------------------------------------------------ */

/**
 * [NOMOR WA RESMI] — homepage TIDAK menulis nomor sendiri. Semua tombol WA memakai
 * helper `sukiWaLink()` (lib/whatsapp.ts) yang membaca NEXT_PUBLIC_SUKI_WA_NUMBER
 * atau nomor default resmi yang ditetapkan owner. Bila helper mengembalikan null,
 * tombol WA disembunyikan.
 */
export const WA_MESSAGES = {
  general: 'Halo Suki, saya mau tanya soal Suki Apps.',
  tier: (tierName: string, price: string) =>
    `Halo Suki, saya tertarik paket ${tierName} (${price}). Boleh konsultasi dulu?`,
  care: 'Halo Suki, saya mau tanya soal Care Plan.',
};

export const SIGNUP_HREF = '/signup';
export const STUDIO_HREF = '/suki-studio/index.html';
