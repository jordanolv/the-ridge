import { RotateCcw } from 'lucide-react';
import { Component, lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { Card, Skeleton } from './ui';

/** Un déploiement renomme les fichiers chargés à la demande : seul un rechargement récupère les nouveaux. */
class PageChunkBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Card className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="font-semibold">Cette page n’a pas pu se charger.</p>
        <p className="max-w-xs text-sm text-white/60">Une nouvelle version vient peut-être d’être publiée.</p>
        <button
          onClick={() => window.location.reload()}
          className="flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/5"
        >
          <RotateCcw size={15} />
          Recharger
        </button>
      </Card>
    );
  }
}

function PageLoading() {
  return (
    <div data-testid="page-loading" className="flex flex-col gap-5">
      <Skeleton className="h-20" />
      <Skeleton className="h-64" />
    </div>
  );
}

export function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  const Page = lazy(() => load().then(page => ({ default: page })));
  return function LazyPage(props: P) {
    return (
      <PageChunkBoundary>
        <Suspense fallback={<PageLoading />}>
          <Page {...props} />
        </Suspense>
      </PageChunkBoundary>
    );
  };
}
