import { AlertTriangle, Gift, LockKeyhole, ShieldAlert, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { campusDate, caseLabel } from '../components/caseFormat';
import { MapView } from '../components/MapView';
import { useRepository } from '../hooks/useCases';
import type { PrecinctData } from '../services/repository';
import { ReportSubmissionError } from '../services/reportSubmissionError';

/** Displays the public precinct dashboard. Donation actions stay behind the server admin key. */
export function PrecinctAdmin(): ReactElement {
  const { fetchPrecinct } = useRepository();
  const [data, setData] = useState<PrecinctData>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadPrecinct(): Promise<void> {
    if (!fetchPrecinct) return;
    setBusy(true);
    setError('');
    try {
      setData(await fetchPrecinct());
    } catch (failure) {
      setError(failure instanceof ReportSubmissionError ? failure.message : 'Precinct data is unavailable.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void loadPrecinct();
  }, []);

  return (
    <div className="detail-page">
      <header className="detail-head">
        <span className="object-icon"><ShieldAlert size={24} aria-hidden="true" /></span>
        <h1>Precinct admin</h1>
        <p>Campus operations for hotspots, unclaimed items, and claim audits.</p>
      </header>
      {!data ? (
        <section className="recovery-card precinct-auth" aria-busy={busy}>
          <h2><LockKeyhole size={19} aria-hidden="true" />Precinct data</h2>
          <p>The precinct summary is loading from this campus server.</p>
          <div className="hero-buttons">
            <button type="button" className="button button-primary" disabled={busy} onClick={() => { void loadPrecinct(); }}>
              {busy ? 'Loading…' : 'Refresh precinct'}
            </button>
          </div>
          {error && <p className="field-error" role="alert">{error}</p>}
        </section>
      ) : (
        <div className="precinct-grid">
          <section className="precinct-insight" aria-labelledby="insight-heading">
            <h2 id="insight-heading"><Sparkles size={19} aria-hidden="true" />Weekly insight</h2>
            <p>{data.insight}</p>
          </section>
          <section aria-labelledby="heatmap-heading">
            <h2 id="heatmap-heading">Campus hotspot density</h2>
            <MapView pins={data.hotspots.map((spot) => ({ id: spot.name, ...spot }))} density label="Admin campus hotspot heatmap" />
          </section>
          <div className="detail-grid">
            <section aria-labelledby="donation-heading">
              <h2 id="donation-heading"><Gift size={19} aria-hidden="true" />Unclaimed after 30 days ({data.donationQueue.length})</h2>
              {data.donationQueue.length === 0 ? <p className="empty-text">No found items are currently eligible for donation.</p> : (
                <ul className="alert-list">{data.donationQueue.map((item) => <li key={item.id}>
                  <span><strong>{item.title}</strong><small>{caseLabel(item.caseNumber)} · {item.location} · {item.ageDays}d unclaimed</small></span>
                </li>)}</ul>
              )}
            </section>
            <section aria-labelledby="audit-heading">
              <h2 id="audit-heading"><AlertTriangle size={19} aria-hidden="true" />Suspicious claims ({data.suspiciousClaims.length})</h2>
              {data.suspiciousClaims.length === 0 ? <p className="empty-text">No multi-item suspicious claim activity recorded in the last 24 hours.</p> : (
                <ul className="alert-list">{data.suspiciousClaims.map((entry) => <li key={entry.id}>
                  <span><strong>{entry.actorTag} · {entry.action} ({entry.outcome})</strong>
                    <small>Found {entry.foundId.slice(0, 8)} · {campusDate(entry.at)}</small></span>
                </li>)}</ul>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
