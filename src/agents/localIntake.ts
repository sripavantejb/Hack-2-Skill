import { itemAttributesSchema } from '../domain/schemas';
import { descriptionTerms } from '../domain/scoring';
import type { Category, ItemAttributes } from '../domain/types';

/** Creates the cached attributes for a local demo report. */
export function run(input: {
  category: Category; title: string; description: string; imageDescriptor?: number[];
}): ItemAttributes {
  return itemAttributesSchema.parse({
    category: input.category,
    descriptionTerms: descriptionTerms(`${input.title} ${input.description}`),
    imageDescriptor: input.imageDescriptor,
  });
}
