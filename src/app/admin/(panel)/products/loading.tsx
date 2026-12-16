/**
 * Products: shown the moment the link is clicked - the search bar and a grid
 * of card outlines in the page's own shape, while the list is read.
 */
export default function ProductsLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <span className="sr-only">Loading products…</span>
      <div className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-brand/15">
        <div className="h-full w-1/3 animate-[admin-load_1s_ease-in-out_infinite] bg-brand" />
      </div>
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <div className="h-7 w-40 animate-pulse rounded-lg bg-white" />
          <div className="h-4 w-56 animate-pulse rounded bg-white" />
        </div>
        <div className="h-7 w-28 animate-pulse rounded-full bg-white" />
      </div>
      <div className="card h-[7.5rem] animate-pulse" />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8">
        {Array.from({ length: 12 }, (_, i) => (
          <li key={i} className="card overflow-hidden">
            <div className="aspect-square animate-pulse bg-soft" />
            <div className="space-y-2 p-2.5">
              <div className="h-3.5 w-4/5 animate-pulse rounded bg-soft" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-soft" />
              <div className="h-4 w-1/3 animate-pulse rounded bg-soft" />
            </div>
          </li>
        ))}
      </ul>
      <style>{'@keyframes admin-load{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}'}</style>
    </div>
  );
}
