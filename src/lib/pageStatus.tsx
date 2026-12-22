/**
 * Loading and error states shared by the data-driven pages. Loading reserves a
 * screen of height, so the footer starts below the fold and doesn't jump when
 * the content arrives.
 */
export function PageLoading() {
  return (
    <div className="max-w-5xl mx-auto px-4 py-12 min-h-screen text-stone-600" role="status">
      Loading…
    </div>
  );
}

export function PageLoadError() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-12" role="alert">
      <p className="text-stone-700">Couldn’t load this page’s data. Try refreshing.</p>
    </div>
  );
}
