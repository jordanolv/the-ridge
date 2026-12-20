import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Compass,
  Flag,
  Gamepad2,
  Mountain,
  PartyPopper,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Trophy,
  UserCircle2,
  Wrench,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';
import type {
  ChangelogEntry,
  ChangelogSectionType,
  ChangelogSummary,
  DiscoverFeatureId,
  DiscoverGuideItem,
} from '../../../src/features/activity/activity.types';
import { Badge, Card, CardTitle, LoadFailure, PageHeader, Segmented, Skeleton } from '../components/ui';
import { fetchChangelog } from '../lib/api';
import { useBranding } from '../lib/branding';
import { markVersionSeen } from '../lib/changelog-seen';
import { formatDate, plural } from '../lib/format';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';
import { hasView } from '../views/registry';
import type { Navigate } from '../views/view';

type GuideFilter = 'all' | 'discover' | 'active';

const GUIDE_ICONS: Record<DiscoverFeatureId, ReactNode> = {
  'peak-hunters': <Mountain size={18} />,
  'shop-expeditions': <ShoppingBag size={18} />,
  parties: <PartyPopper size={18} />,
  'rocket-league': <Trophy size={18} />,
  challenges: <Flag size={18} />,
  'mini-games': <Gamepad2 size={18} />,
  'profile-payroll': <UserCircle2 size={18} />,
};

const SECTION_META: Record<ChangelogSectionType, { label: string; icon: ReactNode; pill: string }> = {
  new: { label: 'Nouveautés', icon: <Sparkles size={13} />, pill: 'border-emerald-300/25 bg-emerald-300/10 text-emerald-200' },
  update: { label: 'Mises à jour', icon: <RefreshCw size={13} />, pill: 'border-sky-300/25 bg-sky-300/10 text-sky-200' },
  fix: { label: 'Correctifs', icon: <Wrench size={13} />, pill: 'border-amber-300/25 bg-amber-300/10 text-amber-200' },
};

const INLINE_TOKEN = /(\*\*[^*]+\*\*|`[^`]+`)/g;

function renderInlineMarkdown(text: string): ReactNode {
  return text.split(INLINE_TOKEN).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={index} className="rounded bg-white/10 px-1.5 py-0.5 text-xs font-semibold text-glow-cyan">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

function PatchnoteSections({ entry }: { entry: ChangelogEntry }) {
  return (
    <div className="flex flex-col gap-4">
      {entry.sections.map((section, sectionIndex) => {
        const meta = SECTION_META[section.type];
        return (
          <div key={`${entry.version}-${section.type}-${sectionIndex}`} className="flex flex-col gap-3">
            <span className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${meta.pill}`}>
              {meta.icon}
              {meta.label}
            </span>
            <div className="grid gap-3">
              {section.blocks.map((block, blockIndex) => (
                <div key={`${block.title}-${blockIndex}`} className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                  <h4 className="font-bold text-white">{block.title}</h4>
                  <ul className="mt-2 flex flex-col gap-1.5 text-sm leading-relaxed text-white/70">
                    {block.items.map((item, itemIndex) => (
                      <li key={itemIndex} className="flex gap-2">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-glow-cyan/70" />
                        <span className="min-w-0 flex-1 break-words">{renderInlineMarkdown(item)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function HistoryAccordion({ entry }: { entry: ChangelogEntry }) {
  const [open, setOpen] = useState(false);
  const blockCount = entry.sections.reduce((total, section) => total + section.blocks.length, 0);

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.04]"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <Badge className="text-white/90">v{entry.version}</Badge>
          <span className="text-sm font-semibold text-white/80">{formatDate(entry.timestamp * 1000)}</span>
          <span className="text-xs text-white/45">{plural(blockCount, 'changement')}</span>
        </div>
        <ChevronDown size={18} className={`shrink-0 text-white/55 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="border-t border-white/10 p-4">
          <PatchnoteSections entry={entry} />
        </div>
      )}
    </div>
  );
}

function GuideCard({ item, onNavigate }: { item: DiscoverGuideItem; onNavigate: Navigate }) {
  const target = hasView(item.targetView) ? item.targetView : null;
  const active = item.status === 'active';

  return (
    <article className="flex flex-col justify-between gap-3.5 rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-white/20">
      <div className="flex items-start gap-3">
        <span
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
            active ? 'bg-emerald-300/15 text-emerald-200' : 'bg-glow-violet/15 text-glow-violet'
          }`}
        >
          {GUIDE_ICONS[item.id]}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-white">{item.title}</h3>
            <Badge className={active ? 'border-emerald-300/25 bg-emerald-300/10 text-emerald-200' : 'border-glow-cyan/25 bg-glow-cyan/10 text-glow-cyan'}>
              {active && <CheckCircle2 size={12} />}
              {active ? 'Actif' : 'À découvrir'}
            </Badge>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-white/65">{item.summary}</p>
          <p className="mt-1.5 text-xs text-white/45">{item.statusDetail}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {item.discordCommand ? (
          <code className="rounded-lg border border-white/10 bg-night-950/60 px-2.5 py-1 text-xs font-semibold text-glow-cyan">
            {item.discordCommand}
          </code>
        ) : (
          <span />
        )}
        {target && (
          <button
            onClick={() => onNavigate(target)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-glow-violet to-glow-cyan px-3.5 py-2 text-xs font-semibold text-night-950 transition hover:brightness-110"
          >
            {item.actionLabel ?? 'Ouvrir'}
            <ArrowRight size={14} />
          </button>
        )}
      </div>
    </article>
  );
}

function DiscoverContent({ data, onNavigate }: { data: ChangelogSummary; onNavigate: Navigate }) {
  const { brandName } = useBranding();
  const [filter, setFilter] = useState<GuideFilter>('all');
  const [showAllHistory, setShowAllHistory] = useState(false);

  useEffect(() => {
    markVersionSeen(data.latestVersion);
  }, [data.latestVersion]);

  const activeCount = data.guide.filter(item => item.status === 'active').length;
  const visibleGuide = filter === 'all' ? data.guide : data.guide.filter(item => item.status === filter);
  const visibleHistory = showAllHistory ? data.history : data.history.slice(0, 5);

  return (
    <>
      <Card delay={60}>
        <CardTitle
          icon={<Compass size={16} />}
          aside={
            <Badge className="text-white/80">
              {activeCount} / {data.guide.length} actifs
            </Badge>
          }
        >
          Découvrir {brandName}
        </CardTitle>

        {data.guide.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-white/60">Parcours actuellement ouverts sur le serveur, adaptés à ton activité.</p>
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { id: 'all', label: 'Tous' },
                { id: 'discover', label: 'À découvrir' },
                { id: 'active', label: 'Actifs' },
              ]}
            />
          </div>
        )}

        {visibleGuide.length === 0 ? (
          <p className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-white/60">
            {data.guide.length === 0
              ? 'Aucun parcours disponible pour tes permissions actuelles.'
              : 'Aucun parcours dans ce filtre.'}
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {visibleGuide.map(item => (
              <GuideCard key={item.id} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        )}
      </Card>

      {data.latest && (
        <Card delay={120} className="border-glow-violet/25">
          <CardTitle
            icon={<Sparkles size={16} />}
            aside={
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="border-glow-cyan/30 bg-glow-cyan/15 text-glow-cyan">v{data.latest.version}</Badge>
                <span className="text-xs text-white/50">{formatDate(data.latest.timestamp * 1000)}</span>
              </div>
            }
          >
            Dernière mise à jour
          </CardTitle>
          <PatchnoteSections entry={data.latest} />
        </Card>
      )}

      {data.history.length > 0 && (
        <Card delay={180}>
          <CardTitle icon={<RefreshCw size={16} />} aside={<Badge className="text-white/65">{plural(data.history.length, 'version')}</Badge>}>
            Historique des patchnotes
          </CardTitle>
          <div className="flex flex-col gap-2.5">
            {visibleHistory.map(entry => (
              <HistoryAccordion key={`${entry.version}-${entry.timestamp}`} entry={entry} />
            ))}
          </div>
          {data.history.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAllHistory(value => !value)}
              className="mt-4 w-full rounded-xl border border-white/15 py-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/5"
            >
              {showAllHistory ? 'Réduire l’historique' : `Afficher les ${data.history.length - 5} versions plus anciennes`}
            </button>
          )}
        </Card>
      )}
    </>
  );
}

export function Discover({ session, onNavigate }: { session: Session; onNavigate: Navigate }) {
  const load = useCallback(() => fetchChangelog(session), [session]);
  const { resource, reload } = useResource(load);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Nouveautés & Découverte"
        subtitle="Les dernières mises à jour du serveur et tous les parcours actifs en un coup d'œil."
        aside={
          resource.status === 'ready' && resource.data.latestVersion ? (
            <Badge className="border-glow-violet/30 bg-glow-violet/15 text-glow-violet">Version v{resource.data.latestVersion}</Badge>
          ) : undefined
        }
      />

      {resource.status === 'loading' && (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 md:grid-cols-2">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-36" />
            ))}
          </div>
          <Skeleton className="h-64" />
        </div>
      )}

      {resource.status === 'error' && <LoadFailure onRetry={reload} />}
      {resource.status === 'ready' && <DiscoverContent data={resource.data} onNavigate={onNavigate} />}
    </div>
  );
}
