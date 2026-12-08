import { MATCH_POLICY, scoreMatch } from '../domain/scoring';
import type { FoundReport, LostReport, Match, Report } from '../domain/types';

type Candidates = { lost: readonly LostReport[]; found: readonly FoundReport[] };

/** Evaluates a new report against opposite-side candidates and ranks possible matches. */
export function run(report: Report, candidates: Candidates): Match[] {
  const matches = report.kind === 'lost'
    ? candidates.found.map((candidate) => scoreMatch(report, candidate))
    : candidates.lost.map((candidate) => scoreMatch(candidate, report));
  return matches.filter(({ score }) => score >= MATCH_POLICY.minimum).sort((a, b) => b.score - a.score);
}
