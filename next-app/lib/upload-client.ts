export async function putToR2(target: { url: string; headers: Record<string, string> }, file: Blob) {
  const res = await fetch(target.url, { method: 'PUT', headers: target.headers, body: file });
  if (!res.ok) throw new Error('Upload gagal. Silakan coba lagi.');
}
