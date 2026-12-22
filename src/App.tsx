import { Suspense, lazy, useCallback, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { ScrollManager } from './components/ScrollManager';
import { Home } from './pages/Home';
import { NotFound } from './pages/NotFound';
import { StateRedirect } from './pages/StateRedirect';
import { fetchJson } from './lib/fetchJson';
import { PageLoading } from './lib/pageStatus';
import type { ProjectionMeta, ProjectionPayload } from './lib/types';

// Home stays eagerly imported — it's the landing page for nearly every visit,
// so splitting it would only add a round-trip. Everything else is lazy: without
// this the initial bundle carried Methodology (and its static polling_error.json
// import), About's full FAQ, all three companion map pages, and both embed
// pages, none of which a first-time homepage visitor touches.
//
// These are default-exported via the `.then` shim because the pages use named
// exports, matching the existing lazy() usage in pages/Home.tsx.
const About = lazy(() => import('./pages/About').then((m) => ({ default: m.About })));
const Methodology = lazy(() =>
  import('./pages/Methodology').then((m) => ({ default: m.Methodology })),
);
const Rankings = lazy(() => import('./pages/Rankings').then((m) => ({ default: m.Rankings })));
const ElectoralCollege = lazy(() =>
  import('./pages/ElectoralCollege').then((m) => ({ default: m.ElectoralCollege })),
);
const Senate = lazy(() => import('./pages/Senate').then((m) => ({ default: m.Senate })));
const Circuits = lazy(() => import('./pages/Circuits').then((m) => ({ default: m.Circuits })));
const EmbedNational = () => usePage(loadEmbedNational);
const EmbedState = () => usePage(loadEmbedState);
const loadEmbedNational = () => import('./pages/EmbedNational').then((m) => m.EmbedNational);
const loadEmbedState = () => import('./pages/EmbedState').then((m) => m.EmbedState);

/**
 * lazy() without Suspense, for the embeds: React keeps a Suspense placeholder up
 * for at least 0.3 seconds, most of the time an embed takes to appear.
 */
function usePage(load: () => Promise<ComponentType>): ReactNode {
  const [page, setPage] = useState<{ Page?: ComponentType; error?: unknown }>({});
  useEffect(() => {
    load().then(
      (Page) => setPage({ Page }),
      (error) => setPage({ error }),
    );
  }, [load]);
  if (page.error) throw page.error; // to the route's ErrorBoundary
  return page.Page ? <page.Page /> : null;
}

/** Routes rendered by Home, which loads the projection itself. */
const HOME_ENTRY_PATHS = new Set(['/', '/retrospective', '/sandbox']);

export default function App() {
  const [meta, setMeta] = useState<ProjectionMeta | undefined>();

  const handleMetaChange = useCallback((payload: ProjectionPayload) => {
    setMeta(payload.meta);
  }, []);

  // Home reports the projection's meta once it loads. A visit that lands on any
  // other page (Rankings, About, Methodology…) never mounts Home, which left the
  // layout without the footer's data line. Fetch it here
  // for those entry points; Home's own report still wins when it arrives.
  useEffect(() => {
    const path = window.location.pathname.replace(/\/+$/, '') || '/';
    if (HOME_ENTRY_PATHS.has(path) || path.startsWith('/embed/')) return; // embeds have no footer
    let alive = true;
    fetchJson<ProjectionPayload>('/data/projection.json')
      .then((p) => {
        if (alive) setMeta((cur) => cur ?? p.meta);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  return (
    <BrowserRouter>
      <ScrollManager />
      <Routes>
        {/* Embed routes sit OUTSIDE the Layout — no nav, no footer, no
            stale-data banner. They're chrome-less by design for iframe use.
            They still need their own ErrorBoundary: the Layout's boundary only
            wraps its <Outlet/>, so without this a render throw white-screens
            the widget inside someone else's page — the worst place to fail
            silently. */}
        <Route
          path="/embed/national"
          element={
            <ErrorBoundary>
              <EmbedNational />
            </ErrorBoundary>
          }
        />
        <Route
          path="/embed/state/:code"
          element={
            <ErrorBoundary>
              <EmbedState />
            </ErrorBoundary>
          }
        />
        <Route element={<Layout meta={meta} />}>
          <Route path="/" element={<Home onMetaChange={handleMetaChange} />} />
          {/* Clean, shareable URLs for the two non-default views. All three
              render the same Home; the active view is derived from the path. */}
          <Route path="/retrospective" element={<Home onMetaChange={handleMetaChange} />} />
          <Route path="/sandbox" element={<Home onMetaChange={handleMetaChange} />} />
          <Route
            path="/rankings"
            element={
              <Suspense fallback={<PageLoading />}>
                <Rankings />
              </Suspense>
            }
          />
          <Route
            path="/methodology"
            element={
              <Suspense fallback={<PageLoading />}>
                <Methodology meta={meta} />
              </Suspense>
            }
          />
          {/* Quieter companion pages — linked from the About FAQ, not the nav. */}
          <Route
            path="/electoral-college"
            element={
              <Suspense fallback={<PageLoading />}>
                <ElectoralCollege />
              </Suspense>
            }
          />
          <Route
            path="/senate"
            element={
              <Suspense fallback={<PageLoading />}>
                <Senate />
              </Suspense>
            }
          />
          <Route
            path="/circuits"
            element={
              <Suspense fallback={<PageLoading />}>
                <Circuits />
              </Suspense>
            }
          />
          <Route
            path="/about"
            element={
              <Suspense fallback={<PageLoading />}>
                <About />
              </Suspense>
            }
          />
          <Route path="/state/:code" element={<StateRedirect />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
