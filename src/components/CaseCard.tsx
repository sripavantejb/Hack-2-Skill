import { memo } from 'react';
import type { ReactElement } from 'react';
import { ArrowUpRight, Backpack, BookOpen, Clock3, Headphones, KeyRound, MapPin, Package, Umbrella } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { CaseSummary, Category } from '../domain/types';
import { campusDate, caseLabel } from './caseFormat';

const categoryIcons: Record<Category, typeof Package> = {
  Electronics: Headphones, Bags: Backpack, Accessories: Umbrella,
  'Books & stationery': BookOpen, Keys: KeyRound, Other: Package,
};

/** Displays the campus-visible fields of a case and links to its detail view. */
export const CaseCard = memo(function CaseCard({ item }: { item: CaseSummary }): ReactElement {
  const Icon = categoryIcons[item.category];
  return (
    <Link to={`/cases/${item.id}`} className="case-card" aria-label={`${caseLabel(item.caseNumber)}, ${item.title}, ${item.recovered ? 'recovered' : item.kind}`}>
      <div className="flex items-start justify-between gap-3">
        <span className="object-icon"><Icon size={23} aria-hidden="true" /></span>
        <span className={`status status-${item.recovered ? 'recovered' : item.kind}`}><span />{item.recovered ? 'Recovered' : item.kind}</span>
      </div>
      <div className="case-copy">
        <div className="case-number">{caseLabel(item.caseNumber)}</div>
        <h3>{item.title}</h3>
      </div>
      <div className="case-meta"><MapPin size={14} aria-hidden="true" />{item.location}</div>
      <div className="case-meta"><Clock3 size={14} aria-hidden="true" />{campusDate(item.occurredAt)}<ArrowUpRight className="ml-auto" size={16} aria-hidden="true" /></div>
    </Link>
  );
});
