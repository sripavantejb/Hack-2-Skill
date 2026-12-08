import { ArrowRight, Crosshair, FilePlus2, Fingerprint, FolderOpen, Headphones, MapPin, PackageCheck, PackagePlus, Search } from 'lucide-react';
import { useState } from 'react';
import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { CaseCard } from '../components/CaseCard';
import { useCases, useRepository } from '../hooks/useCases';

const filters = [
  { id: 'all', label: 'All cases' }, { id: 'lost', label: 'Lost' }, { id: 'found', label: 'Found' },
] as const;
type Filter = typeof filters[number]['id'];

/** Shows the case desk, counts, and a filterable report index. */
export function CaseDesk(): ReactElement {
  const { cases, matchCount } = useCases();
  const { mode } = useRepository();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const lost = cases.filter((item) => item.kind === 'lost').length;
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const visible = cases.filter((item) => {
    const searchable = `${item.title} ${item.category} ${item.location} ${String(item.caseNumber).padStart(4, '0')}`.toLocaleLowerCase();
    return (filter === 'all' || item.kind === filter) && terms.every((term) => searchable.includes(term));
  });
  const sample = cases.find(({ id }) => id === 'demo-33');
  const stats = [
    { label: 'Lost reports', value: lost, icon: Search },
    { label: 'Found items', value: cases.length - lost, icon: PackageCheck },
    { label: 'Possible matches', value: matchCount, icon: Crosshair },
  ];
  return (
    <>
      <section className="hero" aria-labelledby="desk-title">
        <div className="hero-copy">
          <div className="hero-context"><MapPin size={15} aria-hidden="true" />Westbridge Campus</div>
          <h1 id="desk-title">Find what<br />went missing<span>.</span></h1>
          <p>Report a lost item or log something you found. Sherlost compares the evidence and helps the right person arrange pickup.</p>
          <div className="hero-buttons">
            <Link className="button button-primary" to="/report-lost"><FilePlus2 size={18} aria-hidden="true" />Report lost</Link>
            <Link className="button button-neutral" to="/report-found"><PackagePlus size={18} aria-hidden="true" />Report found</Link>
          </div>
        </div>
        <div className="hero-feature">
          <div className="evidence-preview">
            <span className="evidence-symbol"><Headphones size={34} aria-hidden="true" /></span>
            {!mode && sample ? <>
              <div className="evidence-label">Guided demo</div>
              <h2>Find the owner</h2>
              <p>Open a matched case, prove ownership, and confirm pickup.</p>
              <Link to={`/cases/${sample.id}`}>Try the sample case <ArrowRight size={16} aria-hidden="true" /></Link>
            </> : <>
              <div className="evidence-label">Ownership protection</div>
              <h2>Private by design</h2>
              <p>Keep identifying details private and verify the owner before handing over an item.</p>
              <Link to="/map">Explore campus locations <ArrowRight size={16} aria-hidden="true" /></Link>
            </>}
          </div>
        </div>
      </section>
      <dl className="stat-grid">
        {stats.map(({ label, value, icon: Icon }) => (
          <div key={label} className="stat">
            <span className="stat-icon"><Icon size={21} aria-hidden="true" /></span>
            <div><dt>{label}</dt><dd>{value}</dd></div>
          </div>
        ))}
      </dl>
      <div className="workflow-line" aria-label="Recovery workflow">
        <span><FilePlus2 size={16} aria-hidden="true" />File a report</span>
        <ArrowRight size={16} aria-hidden="true" />
        <span><Crosshair size={16} aria-hidden="true" />Review matches</span>
        <ArrowRight size={16} aria-hidden="true" />
        <span><Fingerprint size={16} aria-hidden="true" />Verify and recover</span>
      </div>
      <section className="case-section" aria-labelledby="cases-title">
        <div className="section-header">
          <div><h2 id="cases-title">Campus case files</h2><p>Browse lost and found reports from across campus.</p></div>
          <div className="filter-group" role="group" aria-label="Filter cases">
            {filters.map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
            ))}
          </div>
        </div>
        <label className="case-search"><Search size={18} aria-hidden="true" />
          <span className="sr-only">Find a case</span><input type="search" placeholder="Search item, campus location, or case number"
            value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <p className="case-results" role="status">{visible.length} {visible.length === 1 ? 'case' : 'cases'}</p>
        {visible.length > 0 ? (
          <div className="case-grid">{visible.map((item) => <CaseCard key={item.id} item={item} />)}</div>
        ) : (
          <p className="empty-text"><FolderOpen size={18} aria-hidden="true" />No cases match this view. Try a different search or filter.</p>
        )}
      </section>
    </>
  );
}
