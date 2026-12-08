import type { Gemini, GeminiRequest } from '../services/gemini';

function lastJson(prompt: string): unknown {
  try {
    return JSON.parse(prompt.split('\n').at(-1) ?? '{}');
  } catch {
    return {};
  }
}

function answer(request: GeminiRequest<unknown>): unknown {
  const prompt = request.prompt;
  if (prompt.startsWith('Write a concise visual alt')) return { altText: 'Folded black item on a plain background' };
  if (prompt.startsWith('Locate all')) return {
    clues: [
      { kind: 'sticker', box: [100, 100, 400, 400], description: 'zxq-comet-77' },
      { kind: 'scratch', box: [500, 500, 800, 800], description: 'plinth-mark-42' },
    ],
  };
  if (prompt.startsWith('Compare')) {
    const data = lastJson(prompt);
    const record = typeof data === 'object' && data !== null && !Array.isArray(data)
      ? data as { candidates?: unknown; reference?: unknown } : {};
    const candidates = Array.isArray(record.candidates) ? record.candidates : [];
    const reference = JSON.stringify('reference' in record ? record.reference : '').toLowerCase();
    const token = reference.match(/[a-z0-9]*z[0-9]+/)?.[0] ?? '';
    return {
      scores: candidates.map((candidate) => {
        const row = typeof candidate === 'object' && candidate !== null ? candidate as { id?: string; attributes?: unknown } : {};
        const text = JSON.stringify(row.attributes ?? '').toLowerCase();
        return { id: row.id ?? '', similarity: token !== '' && text.includes(token) ? 1 : 0 };
      }),
    };
  }
  if (prompt.startsWith('Draft two neutral')) return {
    clueQuestions: ['Describe the sticker or decal on the item.', 'Describe the scratch or scuff on the item.'],
    decoyQuestion: 'What text is on the campus inventory label?',
  };
  if (prompt.startsWith('Grade three ownership-verification')) {
    const data = lastJson(prompt);
    const items = Array.isArray(data) ? data : [];
    return {
      verdicts: items.map((item) => {
        const row = typeof item === 'object' && item !== null ? item as { type?: string; question?: string; claimantAnswer?: string } : {};
        const reply = row.claimantAnswer ?? '';
        if (row.type === 'decoy') return /none|no label|does not|isn.t|no such/i.test(reply);
        if (/sticker/i.test(row.question ?? '')) return /zxq-comet-77/i.test(reply);
        if (/scratch|scuff/i.test(row.question ?? '')) return /plinth-mark-42/i.test(reply);
        return false;
      }),
    };
  }
  if (prompt.startsWith('Convert this student route')) return {
    stops: [
      { landmarkKey: 'library', approxTime: '10:00' },
      { landmarkKey: 'cafeteria', approxTime: '1:00 PM' },
      { landmarkKey: 'gate', approxTime: '4:00 PM' },
    ],
  };
  if (prompt.startsWith('Write one concise, practical')) {
    return { summary: 'Central Library leads recent losses; staff the front desk drop-box this week.' };
  }
  const filed = lastJson(prompt);
  const record = typeof filed === 'object' && filed !== null && !Array.isArray(filed) ? filed as { category?: unknown } : {};
  const category = typeof record.category === 'string' ? record.category : 'Other';
  return {
    category, brand: '', colour: 'black', distinguishingFeatures: [],
    visibleText: '', condition: 'Used',
  };
}

/** Scripted Gemini used only when E2E_FAKE_GEMINI=true so browser tests need no API key. */
export function createFakeGemini(): Gemini {
  return {
    generate: (request) => Promise.resolve(request.schema.parse(answer(request))),
    embed: () => Promise.resolve([0.4, 0.4, 0.2]),
  };
}
