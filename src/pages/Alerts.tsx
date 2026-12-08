import { ArrowLeft, ArrowUpRight, Bell } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { campusDate, caseLabel } from '../components/caseFormat';
import { useCases } from '../hooks/useCases';

const typeLabel: Record<'possible_match' | 'claim_verified' | 'handover_ready', string> = {
  possible_match: 'Possible match found',
  claim_verified: 'Claim verified',
  handover_ready: 'Handover ready',
};

/** Lists participant-scoped notifications (match found, claim verified, handover ready). */
export function Alerts(): ReactElement {
  const { alerts, cases } = useCases();
  const reports = new Map(cases.map((report) => [report.id, report]));
  return (
    <div className="detail-page">
      <Link className="back-link" to="/"><ArrowLeft size={17} aria-hidden="true" />Case desk</Link>
      <header className="detail-head"><h1>Match alerts</h1><p>Live updates on possible matches, verified claims, and ready pickups.</p></header>
      <ul className="alert-list" role="status" aria-live="polite">
        {alerts.map((alert) => {
          const item = reports.get(alert.caseId);
          if (!item) return null;
          const label = alert.type ? typeLabel[alert.type] : 'Possible match found';
          return <li key={alert.id}><Link to={`/cases/${alert.caseId}`}>
            <Bell size={19} aria-hidden="true" />
            <span>
              <strong>{item.title} · {label}</strong>
              <small>{caseLabel(item.caseNumber)} · {alert.message ?? label} · {campusDate(alert.createdAt)}</small>
            </span>
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link></li>;
        })}
      </ul>
      {!alerts.length && <p className="empty-text">When a report matches yours or reaches verification, you’ll see it here.</p>}
    </div>
  );
}
