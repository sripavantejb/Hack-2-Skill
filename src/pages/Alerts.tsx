import { ArrowLeft, ArrowUpRight, Bell } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { campusDate, caseLabel } from '../components/caseFormat';
import { useCases } from '../hooks/useCases';

/** Lists possible-match notifications for the current demo session. */
export function Alerts(): ReactElement {
  const { alerts, cases } = useCases();
  const reports = new Map(cases.map((report) => [report.id, report]));
  return (
    <div className="detail-page">
      <Link className="back-link" to="/"><ArrowLeft size={17} aria-hidden="true" />Case desk</Link>
      <header className="detail-head"><h1>Match alerts</h1><p>Possible matches for your reports.</p></header>
      <ul className="alert-list">
        {alerts.map((alert) => {
          const item = reports.get(alert.caseId);
          if (!item) return null;
          return <li key={alert.id}><Link to={`/cases/${alert.caseId}`}>
            <Bell size={19} aria-hidden="true" />
            <span><strong>{item.title}</strong><small>{caseLabel(item.caseNumber)} · {campusDate(alert.createdAt)}</small></span>
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link></li>;
        })}
      </ul>
      {!alerts.length && <p className="empty-text">When a report matches yours, you’ll see it here.</p>}
    </div>
  );
}
