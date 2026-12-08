import type { ReactElement } from 'react';
import { ReportForm } from './ReportForm';

/** Opens the lost-item intake form. */
export function ReportLost(): ReactElement {
  return <ReportForm key="lost" kind="lost" />;
}
