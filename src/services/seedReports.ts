import { campusLocations as campus } from '../config';
import { run as intake } from '../agents/localIntake';
import { foundReportSchema, lostReportSchema } from '../domain/schemas';
import { HOUR_MS, MINUTE_MS } from '../domain/time';
import type { CampusLocation, Category, Report } from '../domain/types';

export const demoActor = 'demo-investigator';

type Seed = readonly [string, Category, string, CampusLocation, number, number?];

const lost: readonly Seed[] = [
  ['Wireless headphones', 'Electronics', 'Black Sony wireless over-ear headphones with a matte black folding shell', campus.library, 5, 0],
  ['Canvas tote bag', 'Bags', 'Cream canvas tote bag with long straps and a blue zip pouch inside', campus.cafeteria, 10, 63],
  ['Laptop charger', 'Electronics', 'White USB-C laptop charger and braided two metre cable by an outlet', campus.lab, 28, 63],
  ['Room keys', 'Keys', 'Two brass room keys with a plain metal ring and a red fabric loop', campus.commons, 31],
];
const found: readonly Seed[] = [
  ['Black over-ear headphones', 'Electronics', 'Black Sony wireless headphones with a matte folding shell over-ear', campus.library, 3, 0],
  ['Canvas tote bag', 'Bags', 'Cream canvas tote bag with long straps and a blue zip pouch inside', campus.cafeteria, 8, 63],
  ['Stainless steel water bottle', 'Accessories', 'Insulated pale lavender bottle with a screw top and a carry handle', campus.sports, 12],
  ['Set of metal keys', 'Keys', 'Three silver keys on a circular ring with a green gym locker fob', campus.sports, 16],
  ['Spiral notebook', 'Books & stationery', 'A5 graph-paper notebook with a green cover and silver spiral binding', campus.engineering, 21],
  ['Black umbrella', 'Accessories', 'Compact folding black umbrella with a plain wrist strap', campus.gate, 41],
];

/** Produces ten reproducible campus reports relative to the starting clock. */
export function seedReports(now: number, reporterId: string): Report[] {
  return [
    ...lost.map((seed, index) => createSeed(seed, 33 + index, 'lost', now, reporterId)),
    ...found.map((seed, index) => createSeed(seed, 37 + index, 'found', now, 'seed-finder')),
  ].sort((left, right) => left.createdAt - right.createdAt || left.caseNumber - right.caseNumber);
}

function createSeed(seed: Seed, caseNumber: number, kind: Report['kind'], now: number, reporterId: string): Report {
  const [title, category, description, location, hours, sampleBin] = seed;
  const occurredAt = now - hours * HOUR_MS;
  const imageDescriptor = sampleBin === undefined ? undefined
    : Array.from({ length: 64 }, (_, bin) => bin === sampleBin ? 1 : 0);
  const attributes = intake({ title, category, description, imageDescriptor });
  const record = {
    id: `demo-${caseNumber}`, caseNumber, kind, reporterId, title, category, description, location, attributes,
    createdAt: occurredAt + 15 * MINUTE_MS,
  };
  return kind === 'lost'
    ? lostReportSchema.parse({ ...record, lossWindow: { start: occurredAt - HOUR_MS, end: occurredAt }, route: [] })
    : foundReportSchema.parse({ ...record, foundAt: occurredAt });
}
