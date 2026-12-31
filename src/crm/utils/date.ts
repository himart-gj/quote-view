const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function getKstTodayStr(nowMs: number = Date.now()): string {
  const kst = new Date(nowMs + KST_OFFSET_MS);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getKstTodayDotStr(nowMs: number = Date.now()): string {
  return getKstTodayStr(nowMs).replace(/-/g, '.');
}
