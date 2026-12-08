import { ExternalLink, Search } from 'lucide-react';
import { useRef, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { googleSearchUrl, webSearchInput, webSearchResult } from '../domain/webSearch';
import type { WebSearchResult } from '../domain/webSearch';
import { getCurrentIdToken } from '../services/firebaseClient';
import { useRepository } from '../hooks/useCases';

/** Searches public information separately from private case evidence. */
export function WebSearch(): ReactElement {
  const { webSearchEnabled } = useRepository();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [result, setResult] = useState<WebSearchResult>();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  async function search(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (submitting.current) return;
    const parsed = webSearchInput.safeParse({ query });
    if (!parsed.success) { setStatus('Enter at least 3 search characters.'); return; }
    setSubmitted(parsed.data.query);
    setResult(undefined);
    if (!webSearchEnabled) {
      setStatus('Open Google to see public web results for this search.');
      return;
    }
    submitting.current = true;
    setBusy(true);
    setStatus('Searching public websites…');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 26_000);
    try {
      const token = await getCurrentIdToken();
      const response = await fetch('/api/web-search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(parsed.data),
        signal: controller.signal,
      });
      if (response.status === 429) {
        setStatus('Search is busy. Try again shortly or open Google.');
        return;
      }
      if (!response.ok) throw new Error('Search failed.');
      const verified = webSearchResult.parse(await response.json());
      setResult(verified);
      setStatus(`Found ${verified.sources.length} public sources.`);
    } catch {
      setStatus('In-app search is unavailable. You can open Google for this query.');
    } finally {
      clearTimeout(timer);
      submitting.current = false;
      setBusy(false);
    }
  }

  return <div className="detail-page">
    <header className="detail-head">
      <span className="object-icon"><Search size={24} aria-hidden="true" /></span>
      <h1>Web search</h1>
      <p>Look up public information such as campus lost-and-found offices and official contact pages.</p>
    </header>
    <form className="map-controls" onSubmit={(event) => { void search(event); }}>
      <label className="grow">Search the public web
        <input value={query} onChange={(event) => setQuery(event.target.value)}
          maxLength={180} placeholder="e.g. campus lost-and-found office hours" aria-describedby="search-hint" />
      </label>
      <button className="button button-primary" type="submit" disabled={busy}><Search size={18} aria-hidden="true" />Search</button>
    </form>
    <p id="search-hint" className="hint">Use public search terms. Keep case numbers, personal details and ownership clues out of the query.</p>
    {status && <p className="web-search-status" role="status">{status}</p>}
    {result && <section className="web-answer" aria-labelledby="web-results-title">
      <h2 id="web-results-title">Search summary</h2>
      <p>{result.answer}</p>
      <h3>Sources</h3>
      <ol>{result.sources.map((source) => <li key={source.url}>
        <a className="outbound-link" href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
      </li>)}</ol>
      {result.suggestionsMarkup && <iframe title="Search suggestions from Google"
        className="search-suggestions" sandbox="allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        srcDoc={`<!doctype html><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">${result.suggestionsMarkup}`} />}
    </section>}
    {submitted && <a className="outbound-link web-search-link" href={googleSearchUrl(submitted)} target="_blank" rel="noreferrer">
      Open results on Google <ExternalLink size={15} aria-hidden="true" />
    </a>}
  </div>;
}
