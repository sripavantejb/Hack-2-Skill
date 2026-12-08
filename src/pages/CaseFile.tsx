import { ArrowLeft, ArrowUpRight, CheckCircle2, Crosshair, MapPin } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { campusDate, caseLabel } from '../components/caseFormat';
import { Notebook } from '../components/Notebook';
import { MATCH_POLICY } from '../domain/scoring';
import type { CaseMatch } from '../services/repository';
import { campusLocations } from '../config';
import { osmDirectionsUrl } from '../services/openStreetMap';
import { useCases } from '../hooks/useCases';

/** Displays the public case summary and, for the reporting participant, ranked suspects. */
export function CaseFile(): ReactElement {
  const { id } = useParams();
  const { state } = useLocation();
  const { cases, matches, events } = useCases();
  const item = cases.find((entry) => entry.id === id);
  if (!item) return <MissingCase />;
  const suspects = matches[item.id] ?? [];
  const recoveryKey = (related: typeof item): string => item.kind === 'lost'
    ? `${item.id}/${related.id}` : `${related.id}/${item.id}`;
  const landmark = Object.values(campusLocations).find(({ name }) => name === item.location);
  return (
    <div className="detail-page">
      <Link className="back-link" to="/"><ArrowLeft size={17} aria-hidden="true" />Case desk</Link>
      {state?.filed === true && <div className="success case-receipt">
        <CheckCircle2 size={23} aria-hidden="true" />
        <div><strong role="status">Your report was filed.</strong><p>Check this case for possible matches or open your alerts.</p></div>
        <Link to="/alerts" className="button button-neutral">View alerts</Link>
      </div>}
      <header className="detail-head">
        <div className="flex flex-wrap items-center gap-3">
          <span className="case-number">{caseLabel(item.caseNumber)}</span><span className={`status status-${item.recovered ? 'recovered' : item.kind}`}><span />{item.recovered ? 'Recovered' : item.kind}</span>
        </div>
        <h1>{item.title}</h1>
        <p><MapPin size={17} aria-hidden="true" />{item.location} · {campusDate(item.occurredAt)}</p>
        {landmark && <a className="outbound-link case-map-link" href={osmDirectionsUrl(landmark)}
          target="_blank" rel="noreferrer">Open this campus area on OpenStreetMap</a>}
      </header>
      {item.phase === 'processing' && <p className="investigation-status" role="status">Investigation in progress. Agent updates appear below.</p>}
      {item.phase === 'failed' && <p className="investigation-status" role="status">Investigation paused. See the notebook for the last step.</p>}
      {item.evidence && <figure className="redacted-evidence">
        <img src={item.evidence.url} alt={item.evidence.alt} loading="lazy" />
        <figcaption>Redacted evidence</figcaption>
      </figure>}
      <div className="detail-grid">
        <section className="suspects" aria-labelledby="suspect-title">
          <h2 id="suspect-title"><Crosshair size={21} aria-hidden="true" />Possible matches</h2>
          {suspects.length ? (
            <ol>
              {suspects.map(({ relatedCase, score, reasons, factors }) => {
                const percent = Math.round(100 * score);
                return (
                  <li key={relatedCase.id} className="suspect">
                    <Link to={`/cases/${relatedCase.id}`}><strong>{relatedCase.title}</strong><ArrowUpRight size={16} aria-hidden="true" /></Link>
                    <div className="confidence">
                      <label htmlFor={`match-${relatedCase.id}`}>Match confidence <strong>{percent}%</strong></label>
                      <meter id={`match-${relatedCase.id}`} min={0} max={100} value={percent}>{percent}%</meter>
                    </div>
                    <ul>{reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
                    {factors && <MatchFactors factors={factors} />}
                    <Link to={`/recover/${recoveryKey(relatedCase)}`} className="button button-primary recovery-link">
                      {item.recovered || relatedCase.recovered ? 'View pickup' : item.kind === 'lost' ? 'Verify ownership' : 'Manage pickup'}
                    </Link>
                  </li>
                );
              })}
            </ol>
          ) : <p className="empty-text">{item.phase === 'processing' ? 'Waiting for the match scan.' : 'There are no possible matches to display for this case.'}</p>}
        </section>
        <Notebook events={events.filter((event) => event.caseId === item.id)} />
      </div>
    </div>
  );
}

/** Provides an accessible return path for a missing case or unknown route. */
export function MissingCase(): ReactElement {
  return <div className="detail-head"><h1>Case file unavailable</h1><Link className="back-link" to="/">Return to the case desk</Link></div>;
}

function MatchFactors({ factors }: { factors: NonNullable<CaseMatch['factors']> }): ReactElement {
  const labels = { visual: 'Photo', description: 'Description', location: 'Location', time: 'Timing' } as const;
  const dimensions = ['visual', 'description', 'location', 'time'] as const;
  return <details className="match-factors">
    <summary>How this match scored</summary>
    <dl>{dimensions.map((dimension) => <div key={dimension}>
      <dt>{labels[dimension]} <small>· {Math.round(MATCH_POLICY.weights[dimension] * 100)}% weight</small></dt>
      <dd>{Math.round(factors[dimension] * 100)}% similarity</dd>
    </div>)}</dl>
  </details>;
}
