import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import { App } from './App';
import { publicClientConfigSchema } from './domain/clientConfig';
import { discoverServerRepository } from './services/httpRepository';
import { createMemoryRepository } from './services/memoryRepository';
import { applyPublicClientConfig } from './services/publicRuntime';
import './styles.css';
import './forms.css';
import './maps.css';
import './responsive.css';
import './polish.css';
import './intake.css';

const root = document.getElementById('root');
if (!root) throw new Error('The app root is missing.');
const view = createRoot(root);
const staticHost = import.meta.env.VITE_STATIC_HOST === '1';

async function loadPublicConfig(): Promise<void> {
  if (staticHost) return;
  try {
    const response = await fetch('/api/client-config');
    if (!response.ok) return;
    const parsed = publicClientConfigSchema.safeParse(await response.json());
    if (parsed.success) applyPublicClientConfig(parsed.data);
  } catch {
    // A static or offline demo keeps OpenStreetMap and stays signed out.
  }
}

const backend = staticHost ? Promise.resolve(null) : loadPublicConfig().then(() =>
  discoverServerRepository(document.querySelector('meta[name="sherlost-server"]') !== null));
void backend.then((server) => {
  const repository = server ?? createMemoryRepository();
  const Router = staticHost ? HashRouter : BrowserRouter;
  view.render(<StrictMode><Router><App repository={repository} /></Router></StrictMode>);
}).catch(() => {
  view.render(<main className="main-content"><h1>Case service unavailable</h1><p>Refresh the page to reconnect.</p></main>);
});
