import request from 'supertest';
import type { Test } from 'supertest';
import type { Express } from 'express';

/** Keeps one anonymous session cookie per name so tests can act as different people. */
export function sessionClients(app: Express, origin: string): {
  post: (name: string, path: string, body: object, site?: string) => Test;
  get: (name: string, path?: string) => Test;
} {
  const jars = new Map<string, ReturnType<typeof request.agent>>();
  const jar = (name: string) => {
    const existing = jars.get(name);
    if (existing) return existing;
    const created = request.agent(app);
    jars.set(name, created);
    return created;
  };
  return {
    post: (name: string, path: string, body: object, site = origin) =>
      jar(name).post(`/api/${path}`).set('Origin', site).send(body),
    get: (name: string, path = 'cases') => jar(name).get(`/api/${path}`),
  };
}
