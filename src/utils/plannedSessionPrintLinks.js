const safeHttpsUrl = (value) => {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 2048 || /[\s<>"']/.test(raw)) return '';
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? raw : '';
  } catch { return ''; }
};

export function getPlannedSessionPrintLinks(item) {
  const candidates = item?.kind === 'library_task'
    ? (Array.isArray(item?.snapshot?.media) ? item.snapshot.media : [])
      .filter((media) => media?.source === 'url' && ['video', 'link'].includes(media?.kind))
      .map((media) => ({
        url: safeHttpsUrl(media.original_url || media.originalUrl),
        kind: media.kind,
        title: String(media.title || '').trim(),
      }))
    : [{ url: safeHttpsUrl(item?.url), kind: 'video', title: '' }];
  const unique = new Map();
  candidates.forEach((entry) => {
    if (entry.url && !unique.has(entry.url)) unique.set(entry.url, entry);
  });
  return [...unique.values()];
}
