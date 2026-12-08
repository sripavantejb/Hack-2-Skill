import { Suspense, lazy } from 'react';
import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { RepositoryContext } from './hooks/useCases';
import { CaseDesk } from './pages/CaseDesk';
import { CaseFile, MissingCase } from './pages/CaseFile';
import { ReportFound } from './pages/ReportFound';
import { ReportLost } from './pages/ReportLost';
import type { Repository } from './services/repository';

const Recovery = lazy(() => import('./pages/Recovery').then((m) => ({ default: m.Recovery })));
const PrecinctMap = lazy(() => import('./pages/PrecinctMap').then((m) => ({ default: m.PrecinctMap })));
const PrecinctAdmin = lazy(() => import('./pages/PrecinctAdmin').then((m) => ({ default: m.PrecinctAdmin })));
const WebSearch = lazy(() => import('./pages/WebSearch').then((m) => ({ default: m.WebSearch })));
const Alerts = lazy(() => import('./pages/Alerts').then((m) => ({ default: m.Alerts })));

/** Routes the Sherlost interface using the repository injected by its host. */
export function App({ repository }: { repository: Repository }): ReactElement {
  const lazyFallback = <p role="status" className="empty-text">Loading view…</p>;
  return (
    <RepositoryContext.Provider value={repository}>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<CaseDesk />} />
            <Route path="report-lost" element={<ReportLost />} />
            <Route path="report-found" element={<ReportFound />} />
            <Route path="cases/:id" element={<CaseFile />} />
            <Route path="recover/:lostId/:foundId" element={<Suspense fallback={lazyFallback}><Recovery /></Suspense>} />
            <Route path="map" element={<Suspense fallback={lazyFallback}><PrecinctMap /></Suspense>} />
            <Route path="precinct" element={<Suspense fallback={lazyFallback}><PrecinctAdmin /></Suspense>} />
            <Route path="search" element={<Suspense fallback={lazyFallback}><WebSearch /></Suspense>} />
            <Route path="alerts" element={<Suspense fallback={lazyFallback}><Alerts /></Suspense>} />
            <Route path="*" element={<MissingCase />} />
          </Route>
        </Routes>
    </RepositoryContext.Provider>
  );
}
