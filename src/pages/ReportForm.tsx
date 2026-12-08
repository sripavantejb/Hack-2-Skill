import { ArrowLeft, ArrowRight, Check, ClipboardCheck, FilePlus2, MapPin, PackagePlus, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { privateEvidenceSchema } from '../domain/recovery';
import type { CampusLocation } from '../domain/types';
import { ReportDetailsStep } from '../components/ReportDetailsStep';
import { ReportIncidentStep } from '../components/ReportIncidentStep';
import type { ReportPlace } from '../components/ReportPlaceField';
import { ReportReviewStep } from '../components/ReportReviewStep';
import { useRepository } from '../hooks/useCases';
import { parseReportDetails, parseReportForm } from './reportFields';
import type { FieldErrors, ReportDraft } from './reportFields';
import { ReportSubmissionError } from '../services/reportSubmissionError';

const steps = [
  { label: 'Item details', prompt: 'Describe the item', icon: FilePlus2 },
  { label: 'Location & time', prompt: 'Where and when?', icon: MapPin },
  { label: 'Review & submit', prompt: 'Review your report', icon: ClipboardCheck },
] as const;
type Step = 0 | 1 | 2;

/** Guides a reporter from item details through location, review, and the filed case. */
export function ReportForm({ kind }: { kind: 'lost' | 'found' }): ReactElement {
  const repository = useRepository();
  const navigate = useNavigate();
  const heading = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const pending = useRef(false);
  const [step, setStep] = useState<Step>(0);
  const [selected, setSelected] = useState<ReportPlace>();
  const [route, setRoute] = useState<CampusLocation[]>([]);
  const [useRange, setUseRange] = useState(false);
  const [review, setReview] = useState<ReportDraft>();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const isLost = kind === 'lost';

  useEffect(() => { if (step > 0) heading.current?.focus(); }, [step]);

  function move(next: Step): void {
    setErrors({});
    setMessage('');
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }

  function invalid(fields: FieldErrors, next = step): void {
    setStep(next);
    setErrors(fields);
    setMessage('Check the highlighted fields and try again.');
    const id = Object.keys(fields)[0];
    if (id) requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`#${id}`)?.focus());
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (pending.current) return;
    const data = new FormData(event.currentTarget);
    if (step === 0) {
      const result = parseReportDetails(data);
      if (!result.success) invalid(result.errors);
      else move(1);
      return;
    }
    const result = parseReportForm(data, kind, Date.now(), { location: selected?.point, route, useRange });
    if (!result.success) {
      const itemIssue = ['title', 'photo', 'description', 'category'].some((key) => Object.hasOwn(result.errors, key));
      invalid(result.errors, itemIssue ? 0 : 1);
      return;
    }
    const draft = result.value;
    if (step === 1) {
      setReview(draft);
      move(2);
      return;
    }
    const clues = draft.kind === 'found' && data.has('includeClues') ? privateEvidenceSchema.safeParse({
      mark: data.get('privateMark'), detail: data.get('privateDetail'), noInventoryLabel: data.has('noInventoryLabel'),
    }) : undefined;
    if (clues && !clues.success) {
      setMessage('Enter both clues and confirm the item has no campus inventory label, or switch off private clues.');
      const field = clues.error.issues[0]?.path[0];
      if (field === 'mark' || field === 'detail' || field === 'noInventoryLabel') {
        const name = { mark: 'privateMark', detail: 'privateDetail', noInventoryLabel: 'noInventoryLabel' }[field];
        const control = formRef.current?.elements.namedItem(name);
        if (control instanceof HTMLElement) control.focus();
      }
      return;
    }
    pending.current = true;
    setBusy(true);
    setMessage('');
    try {
      const report = draft.kind === 'lost' ? await repository.submitLost(draft.input, draft.photo)
        : await (clues?.success ? repository.submitFound(draft.input, draft.photo, clues.data)
          : repository.submitFound(draft.input, draft.photo));
      void navigate(`/cases/${report.id}`, { state: { filed: true } });
    } catch (error) {
      setMessage(error instanceof ReportSubmissionError ? error.message : 'We couldn’t file the report. Try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const Icon = isLost ? FilePlus2 : PackagePlus;
  return <div className="intake-page">
    <Link to="/" className="back-link"><ArrowLeft size={17} aria-hidden="true" />Case desk</Link>
    <header className="intake-header">
      <span className="intake-icon intake-hero-icon"><Icon size={27} aria-hidden="true" /></span>
      <div><h1>{isLost ? 'Report a lost item' : 'Report a found item'}</h1>
        <p>{isLost ? 'Tell us what’s missing so we can look for a match.' : 'Help the right person recover what you found.'}</p></div>
    </header>
    <div className="intake-layout">
      <aside className="intake-sidebar">
        <ol className="intake-progress" aria-label="Report progress">
          {steps.map(({ label, icon: StepIcon }, index) => <li key={label} aria-current={index === step ? 'step' : undefined}>
            <span className="intake-progress-icon">{index < step ? <Check size={16} /> : <StepIcon size={16} />}</span>
            <span>{label}{index < step && <span className="sr-only"> complete</span>}</span>
          </li>)}
        </ol>
        <div className="intake-privacy"><ShieldCheck size={19} aria-hidden="true" />
          <div><strong>Your location stays private</strong><p>Public cases show a nearby campus landmark. Exact coordinates are used to match reports.</p></div>
        </div>
      </aside>
      <form ref={formRef} noValidate aria-busy={busy} className="report-form intake-card" onSubmit={(event) => { void submit(event); }}>
        <div className="intake-card-heading">
          <span>Step {step + 1} of {steps.length}</span>
          <h2 tabIndex={-1} ref={heading}>{steps[step].prompt}</h2>
        </div>
        <fieldset hidden={step !== 0} disabled={busy} aria-label="Item details">
          <ReportDetailsStep errors={errors} isLost={isLost} />
        </fieldset>
        <fieldset hidden={step !== 1} disabled={busy} aria-label="Location and time">
          <ReportIncidentStep active={step === 1} isLost={isLost} selected={selected} onSelect={(place) => {
            setSelected(place);
            setRoute((stops) => stops.filter((stop) => stop !== place.point));
            setErrors((current) => ({ ...current, location: undefined }));
            setMessage('');
          }} route={route} onRoute={setRoute} useRange={useRange} onRange={setUseRange} errors={errors} />
        </fieldset>
        <fieldset hidden={step !== 2} disabled={busy} aria-label="Review your report">
          <ReportReviewStep draft={review} selected={selected} onEdit={move} />
        </fieldset>
        {message && <p className="intake-error" role="alert">{message}</p>}
        <div className="intake-footer">
          {step === 0 ? <Link className="button button-neutral" to="/">Cancel</Link>
            : <button className="button button-neutral" type="button" disabled={busy} onClick={() => move(step === 2 ? 1 : 0)}>
              <ArrowLeft size={16} aria-hidden="true" />Back</button>}
          <button type="submit" className="button button-primary" disabled={busy}>
            {busy ? 'Filing report…' : step === 0 ? 'Continue to location' : step === 1 ? 'Review report' : 'File report'}
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  </div>;
}
