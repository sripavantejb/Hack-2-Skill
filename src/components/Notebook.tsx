import { memo } from 'react';
import type { ReactElement } from 'react';
import { Bell, BookOpen, Crosshair, FileText, Fingerprint, ShieldCheck } from 'lucide-react';
import type { CaseEvent } from '../domain/types';
import { campusDate } from './caseFormat';

const agentIcon: Record<CaseEvent['agent'], typeof FileText> = {
  intake: FileText, redactor: ShieldCheck, matcher: Crosshair, notifier: Bell,
  interrogator: Fingerprint, handover: ShieldCheck, coordinator: BookOpen,
};

/** Streams the latest agent update to assistive technology and renders the full case timeline. */
export const Notebook = memo(function Notebook({ events }: { events: readonly CaseEvent[] }): ReactElement {
  const latest = events[0];
  return (
    <section className="notebook" aria-labelledby="notebook-title">
      <h2 id="notebook-title"><BookOpen size={19} aria-hidden="true" />Detective’s Notebook</h2>
      <div className="sr-only" role="status" aria-atomic="true">
        {latest ? `${latest.agent}. ${latest.message}` : ''}
      </div>
      {events.length === 0 ? <p className="empty-text">Case activity will appear here.</p> : (
        <ol>
          {events.map((event) => {
            const Icon = agentIcon[event.agent];
            return (
              <li key={event.id}>
                <span className="log-icon"><Icon size={16} aria-hidden="true" /></span>
                <div>
                  <strong className="capitalize">{event.agent}</strong>
                  <p>{event.message}</p>
                  <time dateTime={new Date(event.at).toISOString()}>{campusDate(event.at)}</time>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
});
