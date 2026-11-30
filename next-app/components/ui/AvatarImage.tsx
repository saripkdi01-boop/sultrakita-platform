'use client';

import { useEffect, useState } from 'react';

/**
 * Foto profil dengan cadangan inisial: bila URL kosong atau gambar gagal dimuat
 * (file R2 terhapus, jaringan diblokir), tampilkan inisial — bukan ikon gambar pecah.
 */
export function AvatarImage({ src, fallback, alt = '' }: { src?: string | null; fallback: string; alt?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  if (!src || failed) return <>{fallback}</>;
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />;
}
