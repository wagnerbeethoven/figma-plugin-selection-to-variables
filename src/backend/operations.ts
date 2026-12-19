/** An explicit empty review means that no candidates are selected. */
export function selectReviewedCandidates<T extends { key: string }>(
  candidates: T[], review?: Array<{ key: string; name: string }>
): T[] {
  if (review === undefined) return candidates;
  const keys = new Set(review.map(item => item.key));
  return candidates.filter(item => keys.has(item.key));
}
