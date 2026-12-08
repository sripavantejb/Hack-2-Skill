import { Camera } from 'lucide-react';
import { useState } from 'react';
import type { ReactElement } from 'react';
import { categories, imageMimeTypes } from '../domain/schemas';
import type { FieldErrors } from '../pages/reportFields';
import { FormField } from './FormField';

/** Renders the three item fields and a compact, optional photo control. */
export function ReportDetailsStep({ errors, isLost }: { errors: FieldErrors; isLost: boolean }): ReactElement {
  const [photoName, setPhotoName] = useState('');
  return <>
    <div className="intake-fields">
      <FormField name="title" label="Item name" error={errors.title}>
        {(props) => <input {...props} required maxLength={70} placeholder={isLost ? 'e.g. Wireless headphones' : 'e.g. Blue water bottle'} />}
      </FormField>
      <FormField name="category" label="Category" error={errors.category}>
        {(props) => <select {...props} required defaultValue="">
          <option value="" disabled>Choose a category</option>
          {categories.map((category) => <option key={category}>{category}</option>)}
        </select>}
      </FormField>
    </div>
    <FormField name="description" label="Description" error={errors.description}
      hint="Add the colour, brand, or condition. Keep serial numbers and private ownership clues out of the description.">
      {(props) => <textarea {...props} required rows={3} maxLength={1200} placeholder="What does the item look like?" />}
    </FormField>
    <div className="intake-upload">
      <span className="intake-icon"><Camera size={22} aria-hidden="true" /></span>
      <FormField name="photo" label="Item photo" optional error={errors.photo}
        hint={photoName || 'JPEG, PNG or WebP · up to 5 MB'}>
        {(props) => <input {...props} type="file" accept={imageMimeTypes.join(',')}
          onChange={(event) => setPhotoName(event.currentTarget.files?.[0]?.name ?? '')} />}
      </FormField>
    </div>
  </>;
}
