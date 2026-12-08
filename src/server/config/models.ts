import { z } from 'zod';

const modelId = z.string().trim().regex(/^gemini-[\w.-]+$/);

export interface ModelConfig {
  readonly REASONING_MODEL: string;
  readonly LIGHT_MODEL: string;
  readonly EMBEDDING_MODEL: string;
  readonly EMBEDDING_FALLBACK_MODEL: string;
}

/** Centralizes Gemini model selection with validated environment overrides. */
export function resolveModels(env: NodeJS.ProcessEnv = process.env): ModelConfig {
  return {
    REASONING_MODEL: modelId.catch('gemini-3.7-flash').parse(env.REASONING_MODEL ?? env.GEMINI_MODEL),
    LIGHT_MODEL: modelId.catch('gemini-3.5-flash-lite').parse(env.LIGHT_MODEL),
    EMBEDDING_MODEL: modelId.catch('gemini-embedding-2-preview').parse(env.EMBEDDING_MODEL),
    EMBEDDING_FALLBACK_MODEL: modelId.catch('gemini-embedding-001').parse(env.EMBEDDING_FALLBACK_MODEL),
  };
}

