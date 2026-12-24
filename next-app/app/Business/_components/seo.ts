const base = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '');

/** URL absolut di bawah /Business; undefined bila env belum diisi. */
export function businessUrl(path = ''): string | undefined {
  return base ? `${base}/Business${path}` : undefined;
}

/** JSON aman untuk disisipkan di dalam tag script. */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

/** Hanya menghasilkan tautan http/https dengan nama domain. */
export function safeWebsiteUrl(value: string | null | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (url.username || url.password || !url.hostname.includes('.')) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}
