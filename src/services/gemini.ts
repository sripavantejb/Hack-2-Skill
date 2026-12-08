import { GoogleGenAI } from '@google/genai';
import type { GenerateContentParameters, Schema } from '@google/genai';
import type { z } from 'zod';

export interface EvidenceImage { mimeType: 'image/png'; data: string }
export interface GeminiRequest<T> {
  prompt: string;
  image?: EvidenceImage;
  schema: z.ZodType<T>;
  responseSchema: Schema;
}
export interface Gemini {
  generate<T>(request: GeminiRequest<T>): Promise<T>;
}
interface GeminiPayload { text?: string; grounding?: unknown }
interface SearchGemini extends Gemini {
  grounded<T, R>(request: GeminiRequest<T>, validate: (value: T, grounding: unknown) => R): Promise<R>;
}
type Transport = (request: GenerateContentParameters) => Promise<string | GeminiPayload | undefined>;
type ErrorCode = 'invalid-response' | 'timeout' | 'unavailable' | 'rejected';

const messages: Record<ErrorCode, string> = {
  'invalid-response': 'The analysis service returned an invalid result.',
  timeout: 'The analysis service timed out.',
  unavailable: 'The analysis service is temporarily unavailable.',
  rejected: 'The analysis service could not process this request.',
};

export class GeminiError extends Error {
  constructor(readonly code: ErrorCode) {
    super(messages[code]);
    this.name = 'GeminiError';
  }
}

/** Creates the server-only Gemini adapter with one bounded retry and validated output. */
export function createGemini(options: {
  apiKey?: string; model?: string; timeoutMs?: number; transport?: Transport;
}): SearchGemini {
  const { apiKey, model = 'gemini-3.8-flash', timeoutMs = 12_000 } = options;
  const sdk = !options.transport && apiKey ? new GoogleGenAI({ apiKey }) : undefined;
  const transport: Transport = options.transport ?? (async (request) => {
    if (!sdk) throw new GeminiError('rejected');
    const response = await sdk.models.generateContent(request);
    return { text: response.text, grounding: response.candidates?.[0]?.groundingMetadata };
  });

  async function request<T, R>({ prompt, image, schema, responseSchema }: GeminiRequest<T>,
    validate: (value: T, grounding: unknown) => R, ground = false,
  ): Promise<R> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const deadline = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new GeminiError('timeout'));
            controller.abort();
          }, timeoutMs);
        });
        const parts = image ? [{ text: prompt }, { inlineData: image }] : [{ text: prompt }];
        const output = await Promise.race([deadline, transport({
          model, contents: [{ role: 'user', parts }],
          config: {
            responseMimeType: 'application/json', responseSchema, abortSignal: controller.signal,
            automaticContinuation: false, automaticFunctionCalling: { disable: true },
            httpOptions: { retryOptions: { attempts: 1 } },
            maxOutputTokens: ground ? 2048 : 4096,
            ...(ground ? { tools: [{ googleSearch: {} }] } : {}),
          },
        })]);
        let value: unknown;
        try {
          value = JSON.parse(typeof output === 'string' ? output : output?.text ?? '');
        } catch {
          throw new GeminiError('invalid-response');
        }
        const validated = schema.safeParse(value);
        if (!validated.success) throw new GeminiError('invalid-response');
        return validate(validated.data, typeof output === 'object' ? output.grounding : undefined);
      } catch (failure) {
        const error = normalizeError(failure);
        if (attempt === 1 || error.code === 'rejected') throw error;
      } finally {
        clearTimeout(timer);
      }
    }
    throw new GeminiError('unavailable');
  }

  return {
    generate: (input) => request(input, (value) => value),
    grounded: (input, validate) => request(input, validate, true),
  };
}

function normalizeError(error: unknown): GeminiError {
  if (error instanceof GeminiError) return error;
  const status: unknown = typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;
  return new GeminiError(typeof status === 'number' && status >= 400 && status < 500 && status !== 429 && status !== 408
    ? 'rejected' : 'unavailable');
}
