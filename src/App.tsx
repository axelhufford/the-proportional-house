import { useCallback, useEffect, useState, type ComponentType } from 'react';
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
// so splitting it would only add a round-trip. Everything else loads on demand:
// without this the initial bundle carried Methodology (and its static polling_error.json
// import), About's full FAQ, all three companion map pages, and both embed
// pages, none of which a first-time homepage visitor touches.
const About = page(() => import('./pages/About').then((m) => m.About), true);
const Methodology = page(() => import('./pages/Methodology').then((m) => m.Methodology), true);
const Rankings = page(() => import('./pages/Rankings').then((m) => m.Rankings), true);
const ElectoralCollege = page(() => import('./pages/ElectoralCollege').then((m) => m.ElectoralCollege), true);
const Senate = page(() => import('./pages/Senate').then((m) => m.Senate), true);
const Circuits = page(() => import('./pages/Circuits').then((m) => m.Circuits), true);
const EmbedNational = page(() => import('./pages/EmbedNational').then((m) => m.EmbedNational), false);
const EmbedState = page(() => import('./pages/EmbedState').then((m) => m.EmbedState), false);

/**
 * A page in its own chunk. This is lazy() without Suspense, because React keeps
 * a Suspense placeholder up for at least 0.3 seconds, often longer than the
 * chunk takes. `placeholder` holds the page's place inside the layout; an embed
 * has no layout, so it shows nothing until it is ready.
 */
function page<P extends object>(load: () => Promise<ComponentType<P>>, placeholder: boolean) {
  let Loaded: ComponentType<P> | undefined; // a second visit renders at once
  return function Page(props: P) {
    const [state, setState] = useState<{ Page?: ComponentType<P>; error?: unknown }>({ Page: Loaded });
    useEffect(() => {
      if (Loaded) return;
      load().then(
        (Page) => setState({ Page: (Loaded = Page) }),
        (error: unknown) => setState({ error }),
      );
    }, []);
    if (state.error) throw state.error; // to the nearest ErrorBoundary
    if (state.Page) return <state.Page {...props} />;
    return placeholder ? <PageLoading /> : null;
  };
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
            element={<Rankings />}
          />
          <Route
            path="/methodology"
            element={<Methodology meta={meta} />}
          />
          {/* Quieter companion pages — linked from the About FAQ, not the nav. */}
          <Route
            path="/electoral-college"
            element={<ElectoralCollege />}
          />
          <Route
            path="/senate"
            element={<Senate />}
          />
          <Route
            path="/circuits"
            element={<Circuits />}
          />
          <Route
            path="/about"
            element={<About />}
          />
          <Route path="/state/:code" element={<StateRedirect />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
