import { ArrowLeft, Award, CheckCircle2, Clipboard, KeyRound, LockKeyhole, MapPin, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { Link, useParams } from 'react-router-dom';
import { campusDate, caseLabel } from '../components/caseFormat';
import { QrCode } from '../components/QrCode';
import { recoveryAction } from '../domain/recovery';
import type { RecoveryAction, RecoveryView } from '../domain/recovery';
import { useCases, useRepository } from '../hooks/useCases';
import { osmDirectionsUrl } from '../services/openStreetMap';
import { ReportSubmissionError } from '../services/reportSubmissionError';

/** Guides each participant through the actions permitted for a matched case. */
export function Recovery(): ReactElement {
  const { lostId = '', foundId = '' } = useParams();
  const { recover } = useRepository();
  const { cases } = useCases();
  const lost = cases.find(({ id }) => id === lostId);
  const found = cases.find(({ id }) => id === foundId);
  const [view, setView] = useState<RecoveryView>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const backId = view?.role === 'finder' ? foundId : lostId;

  useEffect(() => {
    let alive = true;
    async function load(): Promise<void> {
      if (!recover) return;
      try {
        const latest = await recover({ action: 'status', lostId, foundId });
        if (alive) setView(latest);
      } catch {
        if (alive) setError('This recovery could not load. Check that you opened it from your own case.');
      }
    }
    void load();
    return () => { alive = false; };
  }, [recover, lostId, foundId]);

  async function submit(payload: RecoveryAction): Promise<void> {
    if (!recover || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await recover(payload);
      setView(result);
      if (payload.action === 'verify' && result.status === 'questions') setError('The answers didn’t verify ownership. Review your details and try again.');
    } catch (failure) {
      setError(failure instanceof ReportSubmissionError ? failure.message : 'Could not update recovery. Try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function onSubmit(action: 'verify' | 'confirm', event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fields = action === 'verify'
      ? { answers: [data.get('question0'), data.get('question1'), data.get('question2')] }
      : { code: String(data.get('code') ?? '').trim().toLowerCase() };
    const parsed = recoveryAction.safeParse({ action, lostId, foundId, ...fields });
    if (parsed.success) void submit(parsed.data);
    else setError(action === 'confirm' ? 'Enter the complete pickup code.' : 'Answer all three questions.');
  }

  return <div className="detail-page recovery-page">
    <Link to={backId ? `/cases/${backId}` : '/'} className="back-link"><ArrowLeft size={17} aria-hidden="true" />Back to case</Link>
    <header className="detail-head">
      <span className="object-icon"><ShieldCheck size={23} aria-hidden="true" /></span>
      <h1>{view?.status === 'complete' ? 'Item recovered' : 'Verify and recover'}</h1>
      {lost && found && <p>{lost.title} · {caseLabel(lost.caseNumber)} and {caseLabel(found.caseNumber)}</p>}
    </header>
    {view ? <div className="recovery-card">
      {view.role === 'demo' && <details className="demo-answer"><summary>Sample answers for the demo</summary>
        <p>Enter “Blue star sticker”, “Small white scratch”, and “No label” in that order. In this sample case you can try both sides of pickup.</p>
      </details>}
      {view.status === 'questions' && <form onSubmit={(event) => onSubmit('verify', event)}>
        <h2>Confirm ownership</h2><p>Answer all three questions. {view.attemptsRemaining} attempts remaining.</p>
        {view.questions?.map((question, index) => <label key={question}>
          {question}<input name={`question${index}`} required maxLength={160} autoComplete="off" />
        </label>)}
        <button type="submit" className="button button-primary" disabled={busy}>Verify ownership</button>
      </form>}
      {view.status === 'unavailable' && <><h2>Verification isn’t available</h2><p>This match has no private ownership challenge available to your session.</p></>}
      {view.status === 'locked' && <><h2><LockKeyhole size={19} aria-hidden="true" />Verification paused</h2>
        <p>Try again {view.retryAt ? `after ${campusDate(view.retryAt)}` : 'when the lockout ends'}.</p>
        <button type="button" className="button button-neutral" disabled={busy}
          onClick={() => void submit({ action: 'status', lostId, foundId })}>Check again</button></>}
      {view.role === 'finder' && view.status === 'waiting' && <><h2>Waiting for the owner</h2><p>The owner must verify the item before a pickup code can be used.</p>
        <button type="button" className="button button-neutral" disabled={busy}
          onClick={() => void submit({ action: 'status', lostId, foundId })}>Check verification</button></>}
      {view.status === 'verified' && <>
        <h2><CheckCircle2 size={20} aria-hidden="true" />Ownership verified</h2>
        <p>Meet at the public pickup location. The finder confirms the return using the owner’s code.</p>
        {view.meeting && <a className="outbound-link" href={osmDirectionsUrl(view.meeting)} target="_blank" rel="noreferrer">
          <MapPin size={17} aria-hidden="true" />{view.meeting.name}
        </a>}
        {view.role !== 'finder' && <div className="pickup-code">
          <button type="button" className="button button-primary" disabled={busy}
            onClick={() => void submit({ action: 'issue', lostId, foundId })}><KeyRound size={16} aria-hidden="true" />{view.code ? 'Issue a fresh code' : 'Get pickup code'}</button>
          {view.code && <>
            <QrCode value={view.code} />
            <output aria-label={`Pickup code ${view.code}`}>{view.code}</output>
            {view.expiresAt && <small>Expires {campusDate(view.expiresAt)}</small>}
            <button className="button button-neutral" type="button" onClick={() => {
              if (!navigator.clipboard) { setMessage('Select the code above to copy it.'); return; }
              void navigator.clipboard.writeText(view.code ?? '').then(() => setMessage('Pickup code copied.'))
                .catch(() => setMessage('Select the code above to copy it.'));
            }}><Clipboard size={16} aria-hidden="true" />Copy code</button>
          </>}
        </div>}
        {view.role !== 'claimant' && <form onSubmit={(event) => onSubmit('confirm', event)}>
          <label>Owner’s pickup code<input name="code" required maxLength={64} autoComplete="off" spellCheck={false} /></label>
          <button type="submit" className="button button-primary" disabled={busy}>Confirm pickup</button>
        </form>}
      </>}
      {view.status === 'complete' && <><h2><CheckCircle2 size={20} aria-hidden="true" />Pickup confirmed</h2>
        {view.badge && <p className="badge-samaritan" role="status"><Award size={18} aria-hidden="true" />{view.badge} badge awarded for completing this return!</p>}
        <p>Both case files are marked recovered.</p>
        {view.role !== 'claimant' && <form onSubmit={(event) => onSubmit('confirm', event)}>
          <label>Owner’s pickup code<input name="code" required maxLength={64} autoComplete="off" spellCheck={false} /></label>
          <button type="submit" className="button button-neutral" disabled={busy}>Confirm pickup</button>
        </form>}
        <Link className="button button-primary" to={`/cases/${backId}`}>View recovered case</Link></>}
    </div> : !error && <p role="status">Loading recovery…</p>}
    {message && <p className="recovery-message" role="status">{message}</p>}
    {error && <p className="recovery-message form-error" role="alert">{error}</p>}
  </div>;
}
