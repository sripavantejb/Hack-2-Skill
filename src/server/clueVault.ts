import { secretClueSchema } from '../domain/schemas';
import type { SecretClue } from '../domain/types';
import type { ClaimClueReader } from '../agents/interrogatorAgent';

/** Creates a private, process-local evidence vault with separate write and interrogation capabilities. */
export function createClueVault(): {
  store: (id: string, clues: readonly SecretClue[]) => void;
  forInterrogator: ClaimClueReader;
} {
  const records = new Map<string, SecretClue[]>();
  return {
    store: (id, clues) => {
      if (clues.some((clue) => clue.foundId !== id)) throw new Error('Clue case mismatch.');
      records.set(id, clues.map((clue) => secretClueSchema.parse(clue)));
    },
    forInterrogator: { readSecretClues: (id) => structuredClone(records.get(id) ?? []) },
  };
}
