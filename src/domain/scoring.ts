import { pathProximity } from './geo';
import { DAY_MS, elapsedAfterLoss, elapsedLabel } from './time';
import type { FoundReport, LostReport, Match } from './types';

export const MATCH_POLICY = {
  weights: { visual: 0.35, description: 0.25, location: 0.20, time: 0.20 },
  minimum: 0.60,
  locationDecayMetres: 450,
  timeDecayMs: 2 * DAY_MS,
} as const;

const ignoredTerms = new Set(['the', 'and', 'was', 'with', 'near', 'this', 'that', 'from', 'for', 'it', 'my', 'a', 'an']);

/** Normalizes and deduplicates description terms for caching at intake. */
export function descriptionTerms(value: string): string[] {
  return [...new Set(
    (value.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
      .filter((word) => word.length > 1 && word.length <= 50 && !ignoredTerms.has(word)),
  )].slice(0, 160);
}

function dice(left: readonly string[], right: readonly string[]): number {
  if (!left.length || !right.length) return 0;
  const terms = new Set(right);
  return 2 * left.filter((term) => terms.has(term)).length / (left.length + right.length);
}

function imageSimilarity(left: number[] | undefined, right: number[] | undefined): number {
  if (!left || !right) return 0;
  return Math.min(1, left.reduce((sum, bin, index) => sum + Math.min(bin, right[index] ?? 0), 0));
}

/** Computes clamped cosine similarity [0, 1] between two stored embedding vectors. */
export function cosineSimilarity(left: readonly number[] | undefined, right: readonly number[] | undefined): number {
  if (!left || !right || left.length === 0 || left.length !== right.length) return 0;
  let dot = 0;
  let magLeft = 0;
  let magRight = 0;
  for (let i = 0; i < left.length; i += 1) {
    const a = left[i] ?? 0;
    const b = right[i] ?? 0;
    dot += a * b;
    magLeft += a * a;
    magRight += b * b;
  }
  const denom = Math.sqrt(magLeft) * Math.sqrt(magRight);
  return denom > 0 ? Math.max(0, Math.min(1, dot / denom)) : 0;
}

/** Scores cached report attributes and explains the supporting evidence. */
export function scoreMatch(lost: LostReport, found: FoundReport, semantic?: number): Match {
  const ids = { lostId: lost.id, foundId: found.id };
  const zero = { ...ids, score: 0, components: { visual: 0, description: 0, location: 0, time: 0 } };
  if (lost.attributes.category !== found.attributes.category) {
    return { ...zero, reasons: ['The item categories differ.'] };
  }
  const elapsed = elapsedAfterLoss(lost.lossWindow, found.foundAt);
  if (elapsed === null) return { ...zero, reasons: ['Found time must be after the loss window.'] };

  const closest = pathProximity(found.location, [lost.location, ...lost.route]);
  const metres = Math.round(closest.metres);
  const near = closest.kind === 'stop'
    ? closest.stop.name
    : `the route from ${closest.from.name} to ${closest.to.name}`;
  const colorScore = imageSimilarity(lost.attributes.imageDescriptor, found.attributes.imageDescriptor);
  const vectorScore = cosineSimilarity(lost.attributes.embedding, found.attributes.embedding);
  const visual = vectorScore > 0 ? Math.max(colorScore, vectorScore) : colorScore;
  const components = {
    visual,
    description: semantic ?? dice(lost.attributes.descriptionTerms, found.attributes.descriptionTerms),
    location: Math.exp(-closest.metres / MATCH_POLICY.locationDecayMetres),
    time: Math.exp(-elapsed / MATCH_POLICY.timeDecayMs),
  };
  const reasons = [
    `Found ${metres} m from ${near}`,
    `Found ${elapsedLabel(elapsed)} after the loss window`,
  ];
  if (components.description > 0) reasons.unshift(`Descriptions share ${Math.round(components.description * 100)}% ${semantic === undefined ? "similarity" : "semantic similarity"}`);
  if (components.visual > 0) reasons.unshift(`Photo colour profiles share ${Math.round(components.visual * 100)}% similarity`);

  const { weights } = MATCH_POLICY;
  const score = components.visual * weights.visual + components.description * weights.description
    + components.location * weights.location + components.time * weights.time;
  return { ...ids, score: Math.min(1, score), components, reasons };
}
