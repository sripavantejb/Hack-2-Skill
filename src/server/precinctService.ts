import { generatePrecinctInsight } from '../agents/precinctAgent';
import { publicCampusZone } from '../domain/campus';
import { CAMPUS_LOCATIONS } from '../domain/campusData';
import { DAY_MS } from '../domain/time';
import type { AuditEntry, CaseSummary, Report } from '../domain/types';
import type { Gemini } from '../services/gemini';
import type { PrecinctData } from '../services/repository';

/** Builds aggregated campus hotspot counts, 30-day donation backlog, and suspicious claim audit rows. */
export async function buildPrecinctData(input: {
  records: ReadonlyMap<string, Report>;
  summaries: ReadonlyMap<string, CaseSummary>;
  auditLogs: readonly AuditEntry[];
  now: number;
  gemini?: Gemini;
  cachedInsight?: { count: number; text: string };
}): Promise<{ data: PrecinctData; insightCache: { count: number; text: string } }> {
  const zoneCounts = new Map<string, number>();
  const catCounts = new Map<string, number>();
  const donationQueue: PrecinctData['donationQueue'][number][] = [];
  for (const report of input.records.values()) {
    const zone = publicCampusZone(report.location).name;
    zoneCounts.set(zone, (zoneCounts.get(zone) ?? 0) + 1);
    catCounts.set(report.category, (catCounts.get(report.category) ?? 0) + 1);
    const summary = input.summaries.get(report.id);
    if (report.kind === 'found' && !summary?.recovered && input.now - report.createdAt >= 30 * DAY_MS) {
      donationQueue.push({
        id: report.id, caseNumber: report.caseNumber, title: report.title,
        category: report.category, location: zone, ageDays: Math.floor((input.now - report.createdAt) / DAY_MS),
      });
    }
  }
  const hotspots = Object.values(CAMPUS_LOCATIONS).map((loc) => ({
    name: loc.name, count: zoneCounts.get(loc.name) ?? 0, lat: loc.lat, lng: loc.lng,
  }));
  const topZone = hotspots.reduce((a, b) => (b.count > a.count ? b : a), hotspots[0] ?? { name: 'Central Library', count: 0 });
  const topCategory = [...catCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Electronics';
  const suspiciousClaims = input.auditLogs.filter((entry) => entry.suspicious || entry.outcome === 'failed' || entry.outcome === 'locked').slice(-30).reverse().map((entry, index) => ({
    id: entry.id, actorTag: `audit-${index + 1}`, lostId: entry.lostId, foundId: entry.foundId,
    action: entry.action, outcome: entry.outcome, at: entry.at,
  }));
  const insightCache = input.cachedInsight && input.cachedInsight.count === input.records.size
    ? input.cachedInsight
    : {
      count: input.records.size,
      text: await generatePrecinctInsight({
        topZone: topZone.name, topZoneCount: topZone.count, topCategory,
        unclaimedDonationCount: donationQueue.length, suspiciousCount: suspiciousClaims.length,
      }, input.gemini),
    };
  return { data: { insight: insightCache.text, hotspots, donationQueue, suspiciousClaims }, insightCache };
}

