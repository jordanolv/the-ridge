import { RotateCcw, X } from 'lucide-react';
import { Component, type ReactNode } from 'react';

interface GameBoundaryProps {
  onExit: () => void;
  children: ReactNode;
}

/** Un déploiement renomme les fichiers du jeu chargé à la demande : seul un rechargement récupère le nouveau. */
export class GameBoundary extends Component<GameBoundaryProps, { failed: boolean }> {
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
      <div className="fixed inset-0 z-50 grid place-items-center bg-night-950 p-6">
        <div className="glass-blur flex flex-col items-center gap-3 px-8 py-6 text-center">
          <p className="font-semibold">Le jeu n'a pas pu se charger.</p>
          <p className="max-w-xs text-sm text-white/60">Une nouvelle version vient peut-être d'être publiée.</p>
          <button
            autoFocus
            onClick={() => window.location.reload()}
            className="flex min-w-48 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-glow-cyan to-glow-violet px-5 py-2.5 font-bold text-night-950 transition hover:brightness-110"
          >
            <RotateCcw size={16} />
            Recharger
          </button>
          <button
            onClick={this.props.onExit}
            className="flex min-w-48 items-center justify-center gap-2 rounded-xl border border-white/15 px-5 py-2.5 font-semibold text-white/80 transition hover:bg-white/5"
          >
            <X size={16} />
            Fermer
          </button>
        </div>
      </div>
    );
  }
}
