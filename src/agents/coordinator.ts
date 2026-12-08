import { caseEventSchema } from '../domain/schemas';
import type { CaseEvent, Match, Notification, Report, SecretClue } from '../domain/types';
import type { Gemini } from '../services/gemini';
import type { decodeEvidence } from '../services/imageRedaction';
import { run as intake } from './intakeAgent';
import { run as redact } from './redactorAgent';
import { run as match } from './matcherAgent';
import { run as notify } from './notifierAgent';

export interface CompletedInvestigation {
  report: Report;
  matches: Match[];
  notifications: Notification[];
  redacted?: Buffer;
  clues: SecretClue[];
}
interface WorkflowOptions {
  gemini: Gemini;
  report: Report;
  opposite: readonly Report[];
  photo?: ReturnType<typeof decodeEvidence>;
  emit: (event: CaseEvent) => void;
  now?: () => number;
}

const messages = {
  intake: ['Intake is analyzing item evidence.', 'Item attributes recorded.'],
  redactor: ['Redactor is checking the photo for identifying details.', 'The evidence privacy check is complete.'],
  matcher: ['Matcher is comparing stored item attributes.', 'The match scan is complete.'],
  notifier: ['Notifier is preparing participant alerts.', 'The notification step is complete.'],
} as const;

type Step = keyof typeof messages;

/** Runs the report's agent sequence and emits sanitized progress as each step changes status. */
export async function coordinate(options: WorkflowOptions): Promise<CompletedInvestigation> {
  const { gemini, report, opposite, photo, emit, now = Date.now } = options;
  function log(agent: Step, type: CaseEvent['type'], message: string): void {
    emit(caseEventSchema.parse({
      id: crypto.randomUUID(), caseId: report.id, agent, type, message, at: now(),
    }));
  }
  async function step<T>(name: Step, work: () => T | Promise<T>): Promise<T> {
    log(name, 'step_started', messages[name][0]);
    try {
      const result = await work();
      log(name, 'step_completed', messages[name][1]);
      return result;
    } catch (error) {
      log(name, 'step_failed', 'This step could not finish. Evidence has not been published.');
      throw error;
    }
  }

  const attributes = await step('intake', () => intake(gemini, report, photo?.image, photo?.histogram));
  const analyzed = { ...report, category: attributes.category, attributes };
  const evidence = report.kind === 'found'
    ? await step('redactor', () => photo ? redact(gemini, report.id, photo.image, photo.pixels) : undefined)
    : undefined;
  const matches = await step('matcher', () => match(gemini, analyzed, opposite));
  const byId = new Map(opposite.map((candidate) => [candidate.id, candidate]));
  const notifications = await step('notifier', () => matches.flatMap(({ lostId, foundId }) => {
    const other = byId.get(analyzed.kind === 'lost' ? foundId : lostId);
    if (analyzed.kind === 'lost' && other?.kind === 'found') return notify(analyzed, other, now());
    if (analyzed.kind === 'found' && other?.kind === 'lost') return notify(other, analyzed, now());
    throw new Error('Candidate unavailable.');
  }));
  return { report: analyzed, matches, notifications, redacted: evidence?.redacted, clues: evidence?.clues ?? [] };
}
