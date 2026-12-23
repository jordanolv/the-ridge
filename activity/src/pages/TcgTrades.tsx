import { ArrowLeftRight, History, Inbox, Send } from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';
import type { TcgDisplayCard as TcgDisplayCardView, TcgTradeResult, TcgTradeView } from '../../../src/features/tcg/tcg.types';
import { Avatar } from '../components/Avatar';
import { TcgDisplayCard } from '../components/tcg/TcgDisplayCard';
import { TradeComposer } from '../components/tcg/TradeComposer';
import { Badge, Card, CardTitle, LoadFailure, Skeleton } from '../components/ui';
import { plural } from '../lib/format';
import type { Session } from '../lib/session';
import { counterTcgTrade, fetchTcgTrades, respondTcgTrade, type TcgTradeAction } from '../lib/tcg-api';
import { cardLabel, TRADE_STATUS_LABELS, tradeErrorText } from '../lib/tcg-trade-text';
import { useResource } from '../lib/use-resource';

const remaining = (expiresAt: string) => {
  const hours = Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 3_600_000));
  return hours > 0 ? `expire dans ${plural(hours, 'heure')}` : 'expire bientôt';
};

function CardRow({ title, cards }: { title: string; cards: TcgDisplayCardView[] }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-white/50">{title}</p>
      <ul className="flex flex-wrap gap-2">
        {cards.map((entry, index) => (
          <li key={`${entry.card.id}:${index}`} title={cardLabel(entry.card)}>
            <TcgDisplayCard entry={entry} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function TradeCard({ trade, myId, children }: { trade: TcgTradeView; myId: string; children?: ReactNode }) {
  const incoming = trade.to.id === myId;
  const partner = incoming ? trade.from : trade.to;
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Avatar userId={partner.id} name={partner.displayName} size={24} />
          {incoming ? `${partner.displayName} te propose` : `Ta proposition à ${partner.displayName}`}
          {trade.parentTradeId && <Badge className="text-cyan-200">contre-offre</Badge>}
        </div>
        <span className="text-xs text-white/50">{trade.status === 'pending' ? remaining(trade.expiresAt) : TRADE_STATUS_LABELS[trade.status]}</span>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <CardRow title={incoming ? 'Tu reçois' : 'Tu donnes'} cards={trade.offered} />
        <CardRow title={incoming ? 'Tu donnes' : 'Tu reçois'} cards={trade.requested} />
      </div>
      {children}
    </Card>
  );
}

const ACTION_BUTTON = 'rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-40';

export function TcgTrades({ session, myId, onNotice }: { session: Session; myId: string; onNotice: (tone: 'success' | 'error', text: string) => void }) {
  const load = useCallback(() => fetchTcgTrades(session), [session]);
  const { resource, reload } = useResource(load);
  const [busy, setBusy] = useState<string | null>(null);
  const [countering, setCountering] = useState<TcgTradeView | null>(null);

  if (resource.status === 'error') return <LoadFailure onRetry={reload} />;
  if (resource.status !== 'ready') return <Skeleton className="h-72" />;
  const trades = resource.data;

  const done = (result: TcgTradeResult, success: string) => {
    if ('reason' in result) onNotice('error', tradeErrorText(result));
    else onNotice('success', success);
    reload();
  };

  const respond = async (trade: TcgTradeView, action: TcgTradeAction) => {
    setBusy(`${action}:${trade.id}`);
    try {
      const messages: Record<TcgTradeAction, string> = {
        accept: `Échange conclu avec ${trade.from.displayName} : les cartes sont dans ton album.`,
        refuse: `Offre de ${trade.from.displayName} refusée.`,
        cancel: 'Offre annulée, tes cartes sont de nouveau libres.',
      };
      done(await respondTcgTrade(session, trade.id, action), messages[action]);
    } catch {
      onNotice('error', tradeErrorText({ reason: 'busy' }));
    } finally {
      setBusy(null);
    }
  };

  const { rules } = trades;
  const pendingIncoming = trades.incoming.filter(trade => trade.status === 'pending' && Date.parse(trade.expiresAt) > Date.now()).length;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-white/55">
        Cartes contre cartes, {rules.tolerance === 0 ? 'de même rareté' : `à ${plural(rules.tolerance, 'rareté')} d’écart au plus`}, jusqu’à {rules.maxCards} de chaque côté. Une offre
        tient 72 h.
        {rules.weeklyLimit > 0 && ` ${rules.completedThisWeek}/${rules.weeklyLimit} échange${rules.weeklyLimit > 1 ? 's' : ''} conclu${rules.weeklyLimit > 1 ? 's' : ''} cette semaine.`}
        {' '}Pour proposer : dans ton album, touche une carte ou sélectionne-en plusieurs, ou ouvre l’album d’un membre.
      </p>

      {countering && (
        <TradeComposer
          session={session}
          partner={countering.from}
          counterTradeId={countering.id}
          submitLabel="Envoyer la contre-offre"
          onSubmit={(_, cards) => counterTcgTrade(session, countering.id, cards)}
          onDone={message => {
            setCountering(null);
            onNotice('success', message);
            reload();
          }}
          onCancel={() => setCountering(null)}
        />
      )}

      <section className="flex flex-col gap-3">
        <CardTitle icon={<Inbox size={16} />} aside={pendingIncoming > 0 ? <Badge className="text-rose-200">{plural(pendingIncoming, 'offre')} à traiter</Badge> : undefined}>
          Offres reçues
        </CardTitle>
        {trades.incoming.length === 0 && <p className="text-sm text-white/45">Aucune offre en attente.</p>}
        {trades.incoming.map(trade => (
          <TradeCard key={trade.id} trade={trade} myId={myId}>
            {trade.status === 'pending' && (
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy !== null} onClick={() => void respond(trade, 'accept')} className={`${ACTION_BUTTON} bg-white text-night-950 enabled:hover:brightness-110`}>
                  {busy === `accept:${trade.id}` ? 'Échange…' : 'Accepter'}
                </button>
                <button type="button" disabled={busy !== null} onClick={() => setCountering(trade)} className={`${ACTION_BUTTON} border border-white/15 text-white/85 enabled:hover:bg-white/5`}>
                  <ArrowLeftRight size={14} className="mr-1 inline" /> Contre-proposer
                </button>
                <button type="button" disabled={busy !== null} onClick={() => void respond(trade, 'refuse')} className={`${ACTION_BUTTON} text-rose-200 enabled:hover:bg-rose-500/10`}>
                  Refuser
                </button>
              </div>
            )}
          </TradeCard>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <CardTitle icon={<Send size={16} />}>Mes offres</CardTitle>
        {trades.outgoing.length === 0 && <p className="text-sm text-white/45">Aucune offre envoyée en attente.</p>}
        {trades.outgoing.map(trade => (
          <TradeCard key={trade.id} trade={trade} myId={myId}>
            {trade.status === 'pending' && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void respond(trade, 'cancel')}
                className={`${ACTION_BUTTON} self-start border border-white/15 text-white/85 enabled:hover:bg-white/5`}
              >
                Annuler l’offre
              </button>
            )}
          </TradeCard>
        ))}
      </section>

      {trades.history.length > 0 && (
        <section className="flex flex-col gap-2">
          <CardTitle icon={<History size={16} />}>Historique</CardTitle>
          <ul className="flex flex-col gap-1 text-sm">
            {trades.history.map(trade => {
              const incoming = trade.to.id === myId;
              const partner = incoming ? trade.from : trade.to;
              const given = (incoming ? trade.requested : trade.offered).map(entry => cardLabel(entry.card)).join(', ');
              const received = (incoming ? trade.offered : trade.requested).map(entry => cardLabel(entry.card)).join(', ');
              return (
                <li key={trade.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 px-3 py-2">
                  <span className="min-w-0 text-white/75">
                    {partner.displayName} · {given} → {received}
                  </span>
                  <span className="text-xs text-white/45">{TRADE_STATUS_LABELS[trade.status]}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
