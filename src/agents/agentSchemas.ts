import { Type } from '@google/genai';
import type { Schema } from '@google/genai';
import { z } from 'zod';

export const boundedText = (limit: number): z.ZodString => z.string().trim().max(limit);
export const stringField: Schema = { type: Type.STRING };
export const numberField: Schema = { type: Type.NUMBER, minimum: 0, maximum: 1 };

/** Creates the Gemini wire schema for a required property set. */
export function objectSchema(properties: Record<string, Schema>): Schema {
  return { type: Type.OBJECT, properties, required: Object.keys(properties) };
}

/** Constrains a Gemini array's maximum result size. */
export function arraySchema(items: Schema, maxItems: number): Schema {
  return { type: Type.ARRAY, items, maxItems: String(maxItems) };
}
