// KCBS review site: the rules that turn a page's status entries into its status.
// Pure function, no DOM: used by review/review.js and unit-tested in tests/unit/status.test.mjs.
// Rule (Jimmy, 2026-12-18): an approval stands until the page itself changes. A later
// "changes" request shows as a flag on it; a later "ready" is history only.

/**
 * @param {Array<{action:string, version?:string, createdAt:string}>} entries newest first
 * @param {string|null} version the page's current version (null: the page has none)
 * @returns {{state:'draft'|'ready'|'changes'|'approved'|'changed', approval?:object, latest?:object, flags:object[], earlierApproval?:object}}
 */
export function pageStatus(entries, version) {
  const list = Array.isArray(entries) ? entries : [];
  const iApproval = list.findIndex((x) => x.action === 'approve');
  const approval = iApproval >= 0 ? list[iApproval] : undefined;
  const newer = iApproval >= 0 ? list.slice(0, iApproval) : list;

  if (approval && version && approval.version === version) {
    return { state: 'approved', approval, flags: newer.filter((x) => x.action === 'changes') };
  }
  // No current approval: the newest approval is the one that counts, and it doesn't match.
  const latest = newer.find((x) => x.action === 'ready' || x.action === 'changes');
  if (approval) {
    if (latest) return { state: latest.action, latest, flags: [], earlierApproval: approval };
    return { state: 'changed', flags: [], earlierApproval: approval };
  }
  if (latest) return { state: latest.action, latest, flags: [] };
  return { state: 'draft', flags: [] };
}
