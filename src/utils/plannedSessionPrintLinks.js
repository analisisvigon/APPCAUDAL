const safeHttpsUrl = (value) => {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 2048 || /[\s<>"']/.test(raw)) return '';
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? raw : '';
  } catch { return ''; }
};

export function getPlannedSessionPrintLinks(item) {
  const snapshotCandidates = (Array.isArray(item?.snapshot?.media) ? item.snapshot.media : [])
    .filter((media) => media?.source === 'url' && ['video', 'link'].includes(media?.kind))
    .map((media) => ({
        url: safeHttpsUrl(media.original_url || media.originalUrl),
        kind: media.kind,
        title: String(media.title || '').trim(),
      }));
  let candidates;
  if (item?.kind !== 'library_task') {
    const urls = Array.isArray(item?.video_urls) ? item.video_urls : [item?.url];
    candidates = urls.map((url) => ({ url: safeHttpsUrl(url), kind: 'video', title: '' }));
  } else if (Array.isArray(item?.working?.video_urls)) {
    const selected = item.working.video_urls.map(safeHttpsUrl).filter(Boolean);
    const selectedSet = new Set(selected);
    candidates = [...selected.map((url) => ({ url, kind: 'video', title: '' })),
      ...snapshotCandidates.filter((entry) => entry.kind === 'link' && !selectedSet.has(entry.url))];
  } else if (!Object.prototype.hasOwnProperty.call(item?.working || {}, 'video_url')) candidates = snapshotCandidates;
  else {
    const inheritedPrimary = snapshotCandidates.findIndex((entry) => entry.kind === 'video');
    const remaining = snapshotCandidates.filter((entry, index) => index !== inheritedPrimary);
    const local = safeHttpsUrl(item.working.video_url);
    candidates = [...(local ? [{ url: local, kind: 'video', title: '' }] : []), ...remaining];
  }
  const unique = new Map();
  candidates.forEach((entry) => {
    if (entry.url && !unique.has(entry.url)) unique.set(entry.url, entry);
  });
  return [...unique.values()];
}
