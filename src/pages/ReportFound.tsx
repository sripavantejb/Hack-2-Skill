import type { ReactElement } from 'react';
import { ReportForm } from './ReportForm';

/** Opens the found-item intake form. */
export function ReportFound(): ReactElement {
  return <ReportForm key="found" kind="found" />;
}
