import { Award, Flame, Link2, Lock, Medal, ShieldAlert, Trophy, Users } from 'lucide-react';
import { useState } from 'react';
import type {
  RlPlaylistRankInfo,
  RlPlaylistStanding,
  RlRankedPlaylist,
  RlStandingRow,
  RlWeeklyPodiumInfo,
  RocketLeagueSummary,
} from '../../../../src/features/activity/rocket-league.types';
import { formatDate, formatNumber, plural } from '../../lib/format';
import { useBranding } from '../../lib/branding';
import { Avatar } from '../Avatar';
import { Badge, Card, CardTitle, Segmented } from '../ui';
import { RankBadge } from './RankBadge';

const PLAYLIST_META: { id: RlRankedPlaylist; label: string; format: string }[] = [
  { id: 'duel', label: 'Duel', format: '1v1' },
  { id: 'doubles', label: 'Doubles', format: '2v2' },
  { id: 'standard', label: 'Standard', format: '3v3' },
];

const PLACE_COLORS = [
  'bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/35',
  'bg-slate-300/15 text-slate-200 ring-1 ring-slate-300/30',
  'bg-orange-400/15 text-orange-200 ring-1 ring-orange-300/30',
];

function PlaceBadge({ rank }: { rank: number }) {
  const style = PLACE_COLORS[rank - 1];
  if (style) {
    return (
      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-black tabular-nums ${style}`}>
        {rank}
      </span>
    );
  }
  return <span className="w-6 shrink-0 text-center text-xs font-bold tabular-nums text-white/55">#{rank}</span>;
}

function PlaylistRankTile({ meta, rank }: { meta: { id: RlRankedPlaylist; label: string; format: string }; rank?: RlPlaylistRankInfo }) {
  const tier = rank?.tier ?? 0;
  const color = rank?.color ?? '#8a94a3';

  return (
    <div
      className="flex items-center gap-3.5 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
      style={{ boxShadow: rank?.groupId ? `inset 3px 0 0 ${color}` : undefined }}
    >
      <RankBadge tier={tier} size={46} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/55">{meta.label}</p>
          <span className="rounded-md bg-white/8 px-1.5 py-0.5 text-[11px] font-semibold text-white/65">{meta.format}</span>
        </div>
        <p className="mt-0.5 truncate text-base font-bold text-white">{rank?.tierLabel ?? 'Non classé'}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/55">
          {rank?.divisionLabel && <span>{rank.divisionLabel}</span>}
          {rank && <span className="font-semibold tabular-nums text-white/80">{formatNumber(rank.mmr)} MMR</span>}
          {rank?.matches && <span>· {plural(rank.matches, 'match')}</span>}
        </div>
        {rank && rank.winStreak > 1 && (
          <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
            <Flame size={11} /> {rank.winStreak} victoires de suite
          </p>
        )}
      </div>
    </div>
  );
}

function MyRanksCard({ data }: { data: RocketLeagueSummary }) {
  const { me, ranksStatus } = data;

  if (!me.linked) {
    return (
      <Card delay={60} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-glow-cyan/15 text-glow-cyan">
            <Link2 size={20} />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold">Compte Epic non lié</h2>
            <p className="mt-1 text-sm text-white/60">
              Utilise la commande Discord <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-glow-cyan">/rl lier</code> avec ton pseudo Epic pour afficher tes rangs, entrer dans le classement serveur et participer au podium du lundi.
            </p>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card delay={60} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/50">Mes rangs · Compte Epic</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h2 className="truncate text-xl font-black tracking-tight">{me.epicName}</h2>
            {me.bestRank && (
              <Badge className="border-white/15 bg-white/8 text-white">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: me.bestRank.color }} />
                Meilleur : {me.bestRank.tierLabel}
              </Badge>
            )}
          </div>
        </div>
        {me.totals && (me.totals.wins !== null || me.totals.mvps !== null) && (
          <div className="flex flex-wrap items-center gap-2">
            {me.totals.wins !== null && (
              <Badge className="text-glow-cyan">{formatNumber(me.totals.wins)} victoires</Badge>
            )}
            {me.totals.mvps !== null && (
              <Badge className="text-glow-violet">{formatNumber(me.totals.mvps)} MVP</Badge>
            )}
          </div>
        )}
      </div>

      {ranksStatus !== 'ok' ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/25 bg-amber-400/10 p-3.5 text-sm text-amber-100">
          <ShieldAlert size={18} className="mt-0.5 shrink-0 text-amber-300" />
          <p>
            {ranksStatus === 'disabled'
              ? "L'accès Prime n'est pas configuré : les rangs en direct sont temporairement indisponibles."
              : 'Prime ne répond pas pour le moment. Les rangs reviendront automatiquement dès que le relais répondra.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          {PLAYLIST_META.map((meta) => (
            <PlaylistRankTile key={meta.id} meta={meta} rank={me.ranks.find((r) => r.playlist === meta.id)} />
          ))}
        </div>
      )}
    </Card>
  );
}

function StandingListRow({ row, mine }: { row: RlStandingRow; mine: boolean }) {
  return (
    <li
      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 ${
        mine ? 'bg-glow-violet/15 shadow-[inset_0_0_0_1px_rgba(167,139,250,0.4)]' : 'bg-white/[0.03]'
      }`}
    >
      <PlaceBadge rank={row.rank} />
      <Avatar userId={row.discordId} name={row.displayName} size={30} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">
          {row.displayName}
          {mine && <span className="ml-1.5 text-xs font-semibold text-glow-violet">toi</span>}
        </p>
        <p className="truncate text-xs text-white/45">{row.epicName}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2 text-right">
        <div className="hidden sm:block">
          <p className="text-xs font-semibold text-white/90">{row.tierLabel}</p>
          <p className="text-[11px] tabular-nums text-white/50">{formatNumber(row.mmr)} MMR</p>
        </div>
        <div className="sm:hidden">
          <p className="text-xs font-semibold tabular-nums text-white/90">{formatNumber(row.mmr)}</p>
          <p className="text-[10px] text-white/50">MMR</p>
        </div>
        <RankBadge tier={row.tier} size={28} />
      </div>
    </li>
  );
}

function StandingsCard({
  standings,
  ranksStatus,
  linkedCount,
  defaultPlaylist,
  myId,
}: {
  standings: RlPlaylistStanding[];
  ranksStatus: RocketLeagueSummary['ranksStatus'];
  linkedCount: number;
  defaultPlaylist: RlRankedPlaylist;
  myId: string;
}) {
  const [playlist, setPlaylist] = useState<RlRankedPlaylist>(defaultPlaylist);
  const current = standings.find((s) => s.playlist === playlist) ?? standings[0];
  const meOutside = current?.me && !current.rows.some((r) => r.discordId === myId) ? current.me : null;

  return (
    <Card delay={120} className="min-w-0 flex flex-col">
      <CardTitle
        icon={<Trophy size={16} />}
        aside={
          linkedCount > 0 && (
            <span className="flex items-center gap-1 text-xs font-medium text-white/50">
              <Users size={13} /> {formatNumber(linkedCount)} membre{linkedCount > 1 ? 's' : ''} lié{linkedCount > 1 ? 's' : ''}
            </span>
          )
        }
      >
        Classement serveur
      </CardTitle>

      <div className="mb-3 max-w-full overflow-x-auto pb-1">
        <Segmented<RlRankedPlaylist>
          value={playlist}
          onChange={setPlaylist}
          options={PLAYLIST_META.map((p) => ({ id: p.id, label: <span className="whitespace-nowrap">{p.label} {p.format}</span> }))}
        />
      </div>

      {ranksStatus !== 'ok' ? (
        <p className="py-6 text-center text-sm text-white/55">
          {ranksStatus === 'disabled'
            ? 'Le classement serveur nécessite un accès Prime actif.'
            : 'Classement momentanément indisponible (relais Prime injoignable).'}
        </p>
      ) : linkedCount === 0 ? (
        <p className="py-6 text-center text-sm text-white/55">Aucun membre n'a encore lié son compte Epic.</p>
      ) : !current || current.rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-white/55">Aucun membre classé en {current?.label ?? playlist} pour le moment.</p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {current.rows.map((row) => (
            <StandingListRow key={row.discordId} row={row} mine={row.discordId === myId} />
          ))}
          {meOutside && (
            <>
              <li aria-hidden className="text-center text-white/30">⋯</li>
              <StandingListRow row={meOutside} mine />
            </>
          )}
        </ol>
      )}
    </Card>
  );
}

function PodiumCard({ podium, restricted, myId }: { podium: RlWeeklyPodiumInfo | null; restricted: boolean; myId: string }) {
  const { currencySymbol } = useBranding();
  return (
    <Card delay={180} className="min-w-0 flex flex-col">
      <CardTitle
        icon={<Award size={16} />}
        aside={
          podium && (
            <span className="text-xs font-medium text-white/50">
              Semaine {podium.week} · {plural(podium.participants, 'joueur')}
            </span>
          )
        }
      >
        Dernier podium hebdomadaire
      </CardTitle>

      {restricted ? (
        <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.03] p-4 text-sm text-white/60">
          <Lock size={16} className="shrink-0 text-white/45" />
          <p>Le podium hebdomadaire est réservé aux membres ayant accès au salon dédié.</p>
        </div>
      ) : !podium ? (
        <p className="py-6 text-center text-sm text-white/55">Aucun podium hebdomadaire n'a encore été enregistré.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-white/50">
            Relevé du {formatDate(podium.fromAt)} au {formatDate(podium.toAt)} · une récompense maximale par membre.
          </p>
          <div className="grid gap-3 lg:grid-cols-3">
            {podium.categories.map((category) => (
              <div key={category.category} className="flex min-w-0 flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-white/70">
                  <Medal size={14} className="text-glow-cyan" /> {category.title}
                </h3>
                {category.entries.length === 0 ? (
                  <p className="py-3 text-xs text-white/45">Personne cette semaine.</p>
                ) : (
                  <ol className="flex flex-col gap-2">
                    {category.entries.map((entry) => {
                      const mine = entry.discordId === myId;
                      return (
                        <li
                          key={`${category.category}-${entry.discordId}`}
                          className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 ${
                            mine ? 'bg-glow-violet/15 ring-1 ring-glow-violet/40' : 'bg-white/[0.03]'
                          }`}
                        >
                          <PlaceBadge rank={entry.place} />
                          <Avatar userId={entry.discordId} name={entry.displayName} size={26} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">
                              {entry.displayName}
                              {mine && <span className="ml-1.5 text-[11px] text-glow-violet">toi</span>}
                            </p>
                            <p className="truncate text-xs text-white/60">
                              {entry.valueLabel}
                              {entry.detail ? ` · ${entry.detail}` : ''}
                            </p>
                          </div>
                          {entry.reward > 0 ? (
                            <span className="shrink-0 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
                              +{entry.reward} {currencySymbol}
                            </span>
                          ) : entry.alreadyRewarded ? (
                            <span className="shrink-0 text-[11px] text-white/45">Déjà primé</span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

export function RanksSection({ data, myId }: { data: RocketLeagueSummary; myId: string }) {
  const defaultPlaylist = data.me.bestRank?.playlist ?? 'doubles';
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <MyRanksCard data={data} />
      <StandingsCard
        standings={data.standings}
        ranksStatus={data.ranksStatus}
        linkedCount={data.linkedCount}
        defaultPlaylist={defaultPlaylist}
        myId={myId}
      />
      <PodiumCard podium={data.podium} restricted={data.podiumRestricted} myId={myId} />
    </div>
  );
}
