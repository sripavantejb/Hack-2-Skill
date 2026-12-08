import { LockKeyhole } from 'lucide-react';
import { useState } from 'react';
import type { ReactElement } from 'react';
import { publicCampusZone } from '../domain/campus';
import type { ReportDraft } from '../pages/reportFields';
import type { ReportPlace } from './ReportPlaceField';
import { campusDate } from './caseFormat';
import { FormField } from './FormField';

/** Reviews the exact report selection and lets finders optionally add private verification clues. */
export function ReportReviewStep({ draft, selected, onEdit }: {
  draft?: ReportDraft; selected?: ReportPlace; onEdit: (step: 0 | 1) => void;
}): ReactElement {
  const [clues, setClues] = useState(false);
  if (!draft) return <p>Complete the item and location details first.</p>;
  const item = draft.input;
  const time = draft.kind === 'found' ? campusDate(draft.input.foundAt)
    : draft.input.lossWindow.start === draft.input.lossWindow.end ? campusDate(draft.input.lossWindow.start)
    : `${campusDate(draft.input.lossWindow.start)} to ${campusDate(draft.input.lossWindow.end)}`;
  return <>
    <div className="intake-review">
      <section><header><h3>Item details</h3><button type="button" onClick={() => onEdit(0)}>Edit item</button></header>
        <strong>{item.title}</strong><p>{item.category} · {draft.photo ? 'Photo attached' : 'No photo attached'}</p>
        <p className="review-description">{item.description}</p>
      </section>
      <section><header><h3>Location and time</h3><button type="button" onClick={() => onEdit(1)}>Edit location</button></header>
        <strong>{selected?.source === 'gps' ? `Near ${publicCampusZone(item.location).name}` : item.location.name}</strong>
        <p>{time} IST</p>
        {draft.kind === 'lost' && draft.input.route?.length ? <p>Route: {draft.input.route.map(({ name }) => name).join(' → ')}</p> : null}
      </section>
    </div>
    {draft.kind === 'found' && <div className="intake-clues">
      <label className="intake-toggle"><input id="includeClues" name="includeClues" type="checkbox"
        checked={clues} onChange={(event) => setClues(event.target.checked)} />
        <LockKeyhole size={16} aria-hidden="true" />Add private ownership clues <small>Optional</small></label>
      {clues && <>
        <p className="hint">If the item has no campus inventory label, add two details the owner should know.</p>
        <div className="intake-fields">
          <FormField name="privateMark" label="Distinctive mark">{(props) => <input {...props} maxLength={160} />}</FormField>
          <FormField name="privateDetail" label="Another identifying detail">{(props) => <input {...props} maxLength={160} />}</FormField>
        </div>
        <label className="intake-toggle"><input type="checkbox" name="noInventoryLabel" />I checked and the item has no campus inventory label.</label>
      </>}
    </div>}
  </>;
}
