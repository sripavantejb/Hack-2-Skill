import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Repository, RepositorySnapshot } from '../services/repository';

export const RepositoryContext = createContext<Repository | null>(null);

/** Returns the repository selected at the application composition root. */
export function useRepository(): Repository {
  const repository = useContext(RepositoryContext);
  if (!repository) throw new Error('The case repository is unavailable.');
  return repository;
}

/** Subscribes to the latest snapshot of cases visible to this session. */
export function useCases(): RepositorySnapshot {
  const { getSnapshot, subscribe } = useRepository();
  return useSyncExternalStore(subscribe, getSnapshot);
}
