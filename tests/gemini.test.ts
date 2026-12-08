// @vitest-environment node
import { Type } from '@google/genai';
import { expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createGemini, GeminiError } from '../src/services/gemini';

const request = {
  prompt: 'Return a score.',
  schema: z.object({ score: z.number().min(0).max(1) }).strict(),
  responseSchema: { type: Type.OBJECT, properties: { score: { type: Type.NUMBER } }, required: ['score'] },
};

it('requests structured JSON and retries one invalid response', async () => {
  const transport = vi.fn().mockResolvedValueOnce('{"score":8}').mockResolvedValueOnce('{"score":0.8}');
  const gemini = createGemini({ transport });
  await expect(gemini.generate(request)).resolves.toEqual({ score: 0.8 });
  expect(transport).toHaveBeenCalledTimes(2);
  expect(transport.mock.calls[0]?.[0].config).toMatchObject({
    responseMimeType: 'application/json', responseSchema: request.responseSchema,
    httpOptions: { retryOptions: { attempts: 1 } },
  });
});

it('raises a typed timeout after two attempts even when the transport ignores abort', async () => {
  const transport = vi.fn(() => new Promise<string>(() => undefined));
  const gemini = createGemini({ transport, timeoutMs: 5 });
  await expect(gemini.generate(request)).rejects.toMatchObject({ code: 'timeout', name: 'GeminiError' });
  expect(transport).toHaveBeenCalledTimes(2);
});

it('keeps vendor errors and credentials out of typed errors', async () => {
  const transport = vi.fn().mockRejectedValue({ status: 403, message: 'Private vendor request details' });
  const result = createGemini({ transport }).generate(request);
  await expect(result).rejects.toBeInstanceOf(GeminiError);
  await expect(result).rejects.not.toThrow('Private vendor request details');
  expect(transport).toHaveBeenCalledOnce();
});
