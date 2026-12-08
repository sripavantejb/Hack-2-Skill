import { Recovery } from './pages/Recovery';
import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { RepositoryContext } from './hooks/useCases';
import { PrecinctMap } from './pages/PrecinctMap';
import { WebSearch } from './pages/WebSearch';
import { Alerts } from './pages/Alerts';
import { CaseDesk } from './pages/CaseDesk';
import { CaseFile, MissingCase } from './pages/CaseFile';
import { ReportFound } from './pages/ReportFound';
import { ReportLost } from './pages/ReportLost';
import type { Repository } from './services/repository';

/** Routes the Sherlost interface using the repository injected by its host. */
export function App({ repository }: { repository: Repository }): ReactElement {
  return (
    <RepositoryContext.Provider value={repository}>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<CaseDesk />} />
          <Route path="report-lost" element={<ReportLost />} />
          <Route path="report-found" element={<ReportFound />} />
          <Route path="cases/:id" element={<CaseFile />} />
          <Route path="recover/:lostId/:foundId" element={<Recovery />} />
          <Route path="map" element={<PrecinctMap />} />
          <Route path="search" element={<WebSearch />} />
          <Route path="alerts" element={<Alerts />} />
          <Route path="*" element={<MissingCase />} />
        </Route>
      </Routes>
    </RepositoryContext.Provider>
  );
}
