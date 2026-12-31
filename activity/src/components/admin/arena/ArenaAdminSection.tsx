import { Ban, FastForward, RotateCcw, Rocket, Save, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CHANNEL_DELETE_DAYS, MAX_MATCH_HOURS, REWARD_BUDGET_PER_EDITION, REWARD_CAP_PER_PLACE, rewardsTotal } from '../../../../../src/features/arena/arena.rules';
import type {
  ArenaAdminCatalog,
  ArenaAdminChannel,
  ArenaAdminView,
  ArenaChannelCleanup,
  ArenaChannelSettings,
  ArenaLaunchInput,
  ArenaLifecycleStep,
  ArenaRewards,
  ArenaSettingField,
} from '../../../../../src/features/arena/arena.types';
import { fitFormat, MAX_ENTRANTS, MIN_ENTRANTS, validateFormat } from '../../../../../src/features/arena/formats/format.rules';
import { podiumSize } from '../../../../../src/features/arena/formats/phases';
import type { GuildMeta } from '../../../../../src/web/admin/admin-sections.types';
import { adminApi, errorText } from '../../../lib/admin-sections-api';
import { arenaAdminApi } from '../../../lib/arena-admin-api';
import type { Session } from '../../../lib/session';
import { Card, CardTitle, LoadFailure, Skeleton } from '../../ui';
import { ActionButton, CheckRow, Field, Input, NoticeBanner, Select, StatusPill, useNotice } from '../shared/AdminControls';
import { ConfirmDialog, type ConfirmState } from '../shared/AdminDialogs';
import { FormatBuilder } from './FormatBuilder';

const DAY = 24 * 3600_000;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const REGISTRATION_DAYS = [1, 2, 3, 4, 5, 6, 7];

const STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'off' | 'info' }> = {
  registration: { label: 'Inscriptions ouvertes', tone: 'ok' },
  running: { label: 'En cours', tone: 'info' },
  awards: { label: 'Finale jouée, remise des prix à venir', tone: 'warn' },
  finished: { label: 'Terminée', tone: 'off' },
  cancelled: { label: 'Annulée', tone: 'off' },
};

const STEP_NOTICES: Record<ArenaLifecycleStep, string> = {
  draw: 'Tirage fait, inscriptions closes.',
  round: 'Passage joué.',
  awards: 'Remise des prix faite, récompenses versées.',
  cancelled: 'Édition annulée faute d’inscrits.',
  recurrence: 'Nouvelle édition lancée par la récurrence.',
  idle: 'Rien à faire pour l’instant.',
};

function channelLine(channel: ArenaAdminChannel | null, meta: GuildMeta): string {
  if (!channel) return 'Pas de salon dédié : les annonces partent dans le salon des annonces.';
  const name = meta.channels.find(candidate => candidate.id === channel.channelId)?.name;
  const label = name ? `#${name}` : 'le salon du tournoi';
  switch (channel.status) {
    case 'creating':
      return 'Création du salon du tournoi en cours.';
    case 'dedicated':
      return `Tout le tournoi se suit dans ${label}.`;
    case 'fallback':
      return `Le salon dédié n’a pas pu être créé${channel.reason ? ` (${channel.reason})` : ''} : repli sur le salon des annonces.`;
    case 'lost':
      return 'Le salon du tournoi a été supprimé : la suite part dans le salon des annonces.';
    case 'archived':
      return `${label} est archivé, en lecture seule.`;
    case 'deleted':
      return 'Le salon du tournoi a été supprimé.';
  }
}

const DELETE_WARNING =
  'Elle disparaît de l’Activity et de cet écran. Sur Discord, ses salons dédiés (📢・infos, 💬・discussion ou l’ancien salon 🏆・…) sont supprimés, puis sa catégorie si elle est vide ; le salon des annonces, la catégorie d’archive et les autres éditions ne sont pas touchés. Les récompenses versées restent acquises, les données restent en base et le numéro n’est jamais réutilisé. Irréversible depuis l’admin.';

function cleanupNotice(number: number, { alreadyDeleted, channels }: { alreadyDeleted: boolean; channels: ArenaChannelCleanup }): string {
  const head = alreadyDeleted ? `Édition #${number} déjà supprimée.` : `Édition #${number} supprimée.`;
  switch (channels.status) {
    case 'none':
      return `${head} Aucun salon dédié à effacer.`;
    case 'done':
      return `${head} Salons dédiés effacés${channels.keptCategory ? ', catégorie gardée car elle contient d’autres salons' : ''}.`;
    case 'pending':
      return `${head} Salons pas encore effacés (${channels.reason}) : nouvel essai automatique dans 5 minutes, ou « Réessayer » ci-dessous.`;
  }
}

const deleteLabel = (days: number) => (days === 0 ? 'Jamais' : `${days} jour${days > 1 ? 's' : ''} après la fin`);

const pad = (value: number) => String(value).padStart(2, '0');
const toLocalInput = (iso: string) => {
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const dateLabel = (iso: string) => new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const hoursLabel = (hours: readonly number[]) => hours.map(hour => `${hour} h`).join(', ');

function HourPicker({ hours, onChange }: { hours: number[]; onChange: (hours: number[]) => void }) {
  const toggle = (hour: number) => {
    const next = hours.includes(hour) ? hours.filter(other => other !== hour) : [...hours, hour].sort((left, right) => left - right);
    if (next.length > 0 && next.length <= MAX_MATCH_HOURS) onChange(next);
  };
  return (
    <div className="flex flex-wrap gap-1" data-testid="arena-admin-hours">
      {HOURS.map(hour => (
        <button
          key={hour}
          type="button"
          aria-pressed={hours.includes(hour)}
          aria-label={`${hour} h`}
          onClick={() => toggle(hour)}
          className={`w-9 rounded-md py-1 text-xs font-semibold transition ${hours.includes(hour) ? 'bg-glow-cyan/20 text-glow-cyan' : 'bg-white/[0.04] text-white/50 hover:bg-white/10'}`}
        >
          {hour}h
        </button>
      ))}
    </div>
  );
}


type Draft = ArenaLaunchInput<Record<string, unknown>>;

function launchDraft(view: ArenaAdminView): Draft {
  const defaults = view.settings.defaults as Draft;
  const startsAt = new Date(defaults.startsAt).getTime() > Date.now() + 3600_000 ? defaults.startsAt : new Date(Date.now() + 3 * DAY).toISOString();
  return { ...defaults, startsAt };
}

function SettingSelect({ field, value, onChange }: { field: ArenaSettingField; value: unknown; onChange: (value: ArenaSettingField['options'][number]['value']) => void }) {
  const index = field.options.findIndex(option => option.value === value);
  return (
    <Field label={field.label}>
      <Select value={index} onChange={event => onChange(field.options[Number(event.target.value)].value)} data-testid={`arena-admin-setting-${field.key}`}>
        {field.options.map((option, position) => (
          <option key={String(option.value)} value={position}>
            {option.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function DisciplinePicker({ catalog, selected, onSelect }: { catalog: ArenaAdminCatalog; selected: string; onSelect: (id: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" data-testid="arena-admin-disciplines" role="tablist">
      {catalog.disciplines.map(discipline => (
        <button
          key={discipline.id}
          type="button"
          role="tab"
          aria-selected={discipline.id === selected}
          onClick={() => onSelect(discipline.id)}
          data-testid={`arena-admin-discipline-${discipline.id}`}
          className={`rounded-xl px-3 py-1.5 text-sm font-semibold transition ${discipline.id === selected ? 'bg-glow-cyan/20 text-glow-cyan' : 'bg-white/[0.04] text-white/60 hover:bg-white/10'}`}
        >
          {discipline.emoji} {discipline.name}
          {!discipline.enabled && <span className="ml-1.5 text-xs font-normal text-white/40">désactivée</span>}
        </button>
      ))}
    </div>
  );
}

export function ArenaAdminSection({ session }: { session: Session }) {
  const api = useMemo(() => arenaAdminApi(session), [session]);
  const sharedApi = useMemo(() => adminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [catalog, setCatalog] = useState<ArenaAdminCatalog | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<ArenaAdminView | null>(null);
  const [meta, setMeta] = useState<GuildMeta | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const shown = useRef<string | null>(null);

  const load = useCallback(async (requested: string | null = shown.current) => {
    setFailed(false);
    try {
      const [freshCatalog, guild] = await Promise.all([api.catalog(), sharedApi.guildMeta()]);
      if (shown.current !== requested) return;
      const discipline = requested ?? (freshCatalog.disciplines.find(candidate => candidate.enabled) ?? freshCatalog.disciplines[0])?.id ?? null;
      shown.current = discipline;
      setCatalog(freshCatalog);
      setMeta(guild);
      setSelected(discipline);
      if (!discipline) return;
      const fresh = await api.view(discipline);
      if (shown.current !== discipline) return;
      setView(fresh);
      setDraft(current => current ?? launchDraft(fresh));
    } catch (error) {
      setFailed(true);
      notify('error', errorText(error));
    }
  }, [api, sharedApi, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectDiscipline = (id: string) => {
    if (id === selected) return;
    shown.current = id;
    setView(null);
    setDraft(null);
    setSelected(id);
    void load(id);
  };

  const act = async (key: string, action: () => Promise<string>) => {
    setBusy(key);
    try {
      notify('success', await action());
      await load();
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  if (failed && !view) return <LoadFailure onRetry={() => void load()} />;
  if (catalog && catalog.disciplines.length === 0) return <Card>Aucune discipline n’est disponible.</Card>;
  if (!catalog || !selected || !view || !draft || !meta) return <Skeleton className="h-96" />;

  const { current, settings, discipline } = view;
  const total = rewardsTotal(draft.rewards);
  const check = validateFormat(draft.format, draft.size);
  const participants = discipline.participant.many;
  const setChannel = (patch: Partial<ArenaChannelSettings>) => setView({ ...view, settings: { ...settings, channel: { ...settings.channel, ...patch } } });
  const setReward = (key: keyof ArenaRewards, value: number) =>
    setDraft({ ...draft, rewards: { ...draft.rewards, [key]: Math.max(0, Math.min(REWARD_CAP_PER_PLACE, Math.round(value) || 0)) } });
  const setSize = (value: number) => {
    const size = Math.max(MIN_ENTRANTS, Math.min(MAX_ENTRANTS, Math.round(value) || MIN_ENTRANTS));
    setDraft({ ...draft, size, format: fitFormat(draft.format, size) });
  };

  return (
    <div className="flex flex-col gap-4" data-testid="arena-admin">
      <NoticeBanner notice={notice} onClose={clear} />
      <DisciplinePicker catalog={catalog} selected={selected} onSelect={selectDiscipline} />

      {current ? (
        <Card>
          <CardTitle aside={<StatusPill tone={STATUS[current.status].tone}>{STATUS[current.status].label}</StatusPill>}>
            {discipline.emoji} {discipline.name} · Édition #{current.number}
          </CardTitle>
          <div className="grid gap-2 text-sm text-white/75 sm:grid-cols-2">
            <p>
              <b>{current.size}</b> {participants} · {current.fillBots ? 'remplissage par bots activé' : 'sans bots'}, passages à <b>{hoursLabel(current.matchHours)}</b>
            </p>
            <p>
              Récompenses : <b>{current.rewards.champion}</b> / <b>{current.rewards.finalist}</b>{podiumSize(current) >= 3 && <> / <b>{current.rewards.semifinalist}</b></>}
            </p>
            <p>Clôture des inscriptions : {dateLabel(current.startsAt)}</p>
            {current.nextEventAt && <p>Prochaine étape : {dateLabel(current.nextEventAt)}</p>}
          </div>
          <p className="mt-3 text-sm text-white/60">
            {current.humans.length} inscrit{current.humans.length > 1 ? 's' : ''} : {current.humans.map(human => human.name).join(', ') || 'personne pour l’instant'}
          </p>
          <p className="mt-1 text-xs text-white/50" data-testid="arena-admin-current-format">
            {[current.formatSummary, ...current.settingsSummary].join(' · ')}
          </p>
          <p className="mt-1 text-xs text-white/50" data-testid="arena-admin-channel">
            📺 {channelLine(current.channel, meta)}
          </p>
          {current.schedule.length > 0 && (
            <ol className="mt-3 flex flex-wrap gap-1.5" data-testid="arena-admin-schedule">
              {current.schedule.map(step => (
                <li key={step.index} className={`rounded-lg px-2 py-1 text-xs ${step.resolved ? 'bg-emerald-400/15 text-emerald-200' : 'bg-white/5 text-white/60'}`}>
                  {step.name} · {step.resolved ? 'joué' : dateLabel(step.resolvesAt)}
                </li>
              ))}
            </ol>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <ActionButton
              icon={<FastForward size={15} />}
              busy={busy === 'force'}
              data-testid="arena-admin-force"
              onClick={() =>
                setConfirm({
                  title: 'Forcer l’étape suivante ?',
                  message: 'Clôture les inscriptions, joue le passage suivant ou remet les prix tout de suite, sans attendre l’horaire prévu.',
                  confirmLabel: 'Forcer',
                  onConfirm: () => act('force', async () => STEP_NOTICES[(await api.force(selected)).step]),
                })
              }
            >
              Forcer l’étape suivante
            </ActionButton>
            <ActionButton
              variant="danger"
              icon={<Ban size={15} />}
              busy={busy === 'cancel'}
              onClick={() =>
                setConfirm({
                  title: 'Annuler cette édition ?',
                  message: 'L’édition est fermée sans récompense. Une annonce part sur Discord si un salon est réglé.',
                  confirmLabel: 'Annuler l’édition',
                  tone: 'danger',
                  onConfirm: () => act('cancel', async () => ((await api.cancel(selected)).cancelled ? 'Édition annulée.' : 'Aucune édition à annuler.')),
                })
              }
            >
              Annuler l’édition
            </ActionButton>
          </div>
        </Card>
      ) : (
        <Card>
          <CardTitle>🚀 Lancer une édition {discipline.emoji} {discipline.name}</CardTitle>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Clôture des inscriptions" hint="Le premier passage se joue le lendemain.">
              <Input type="datetime-local" value={toLocalInput(draft.startsAt)} onChange={event => event.target.value && setDraft({ ...draft, startsAt: new Date(event.target.value).toISOString() })} data-testid="arena-admin-starts" />
            </Field>
            <Field label="Places disponibles" hint={`Entre ${MIN_ENTRANTS} et ${MAX_ENTRANTS} ${participants}.`}>
              <Input type="number" min={MIN_ENTRANTS} max={MAX_ENTRANTS} value={draft.size} onChange={event => setSize(Number(event.target.value))} data-testid="arena-admin-size" />
            </Field>
            {discipline.settingFields.map(field => (
              <SettingSelect key={field.key} field={field} value={draft.settings[field.key]} onChange={value => setDraft({ ...draft, settings: { ...draft.settings, [field.key]: value } })} />
            ))}
          </div>
          <div className="mt-3">
            <CheckRow checked={draft.fillBots} onChange={fillBots => setDraft({ ...draft, fillBots })}>
              Compléter avec des bots
            </CheckRow>
            {!draft.fillBots && <p className="mt-1 text-xs text-white/60">Le format s’adapte au tirage. Avec moins de 2 inscrits, l’édition est annulée sans récompense.</p>}
          </div>
          <div className="mt-3">
            <Field label="Heures des passages" hint={`Heure de Paris, ${MAX_MATCH_HOURS} par jour au plus : chaque passage joue un tour.`}>
              <HourPicker hours={draft.matchHours} onChange={matchHours => setDraft({ ...draft, matchHours })} />
            </Field>
          </div>
          <div className="mt-4">
            <FormatBuilder format={draft.format} size={draft.size} matchesPerDay={draft.matchHours.length} presets={catalog.presets} check={check} onChange={format => setDraft({ ...draft, format })} />
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {(
              [
                ['champion', '🏆 Champion'],
                ['finalist', '🥈 Finaliste'],
                ['semifinalist', '🥉 3e et 4e (chacun)'],
              ] as const
            ).map(([key, label]) => (
              <Field key={key} label={label}>
                <Input type="number" min={0} max={REWARD_CAP_PER_PLACE} value={draft.rewards[key]} onChange={event => setReward(key, Number(event.target.value))} />
              </Field>
            ))}
          </div>
          <p className={`mt-2 text-xs ${total > REWARD_BUDGET_PER_EDITION ? 'text-rose-300' : 'text-white/45'}`}>
            Total versé : {total} / {REWARD_BUDGET_PER_EDITION} au plus par édition ({REWARD_CAP_PER_PLACE} par place). Les bots ne touchent rien.
          </p>
          <div className="mt-4">
            <ActionButton
              variant="success"
              icon={<Rocket size={15} />}
              busy={busy === 'launch'}
              disabled={total > REWARD_BUDGET_PER_EDITION || !check.ok}
              data-testid="arena-admin-launch"
              onClick={() =>
                setConfirm({
                  title: 'Lancer l’édition ?',
                  message: settings.channel.enabled
                    ? 'Les inscriptions s’ouvrent et un salon dédié au tournoi est créé sur Discord.'
                    : settings.announceChannelId
                      ? 'Les inscriptions s’ouvrent et l’annonce part sur Discord.'
                      : 'Les inscriptions s’ouvrent. Aucun salon d’annonce n’est réglé : rien ne sera publié sur Discord.',
                  confirmLabel: 'Lancer',
                  tone: 'success',
                  onConfirm: () => act('launch', async () => `Édition #${(await api.launch(selected, draft)).number} lancée.`),
                })
              }
            >
              Lancer l’édition
            </ActionButton>
          </div>
        </Card>
      )}

      <Card>
        <CardTitle>⚙️ Réglages</CardTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Salon des annonces"
            hint={settings.channel.enabled ? 'Annonce l’ouverture avec un lien vers le salon du tournoi ; reçoit tout le tournoi si le salon ne peut pas être créé.' : 'Ouverture, tirage, tours joués (sans score) et champion.'}
          >
            <Select value={settings.announceChannelId ?? ''} onChange={event => setView({ ...view, settings: { ...settings, announceChannelId: event.target.value || null } })}>
              <option value="">Aucune annonce</option>
              {meta.channels.map(channel => (
                <option key={channel.id} value={channel.id}>
                  #{channel.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Catégorie du tournoi"
            hint="Une catégorie par édition : 📢・infos en lecture seule (suivi, programme avant chaque journée, une carte par rencontre en fin de journée, score public 24 h après, palmarès) et 💬・discussion ouverte aux membres. Le bot a besoin de Gérer les salons."
          >
            <CheckRow checked={settings.channel.enabled} onChange={enabled => setChannel({ enabled })}>
              Créer une catégorie par édition
            </CheckRow>
          </Field>
          <Field label="Emplacement" hint="La catégorie de l’édition se place juste sous celle-ci. Vide : sous la catégorie du salon des jeux.">
            <Select value={settings.channel.categoryId ?? ''} disabled={!settings.channel.enabled} onChange={event => setChannel({ categoryId: event.target.value || null })}>
              <option value="">Sous la catégorie du salon des jeux</option>
              {meta.categories.map(category => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="À la fin du tournoi"
            hint="Les deux salons sont verrouillés, puis supprimés avec leur catégorie (30 jours par défaut). La catégorie d’archive ne sert qu’aux éditions lancées avant, sur un salon unique : une catégorie Discord tient 50 salons, les plus vieux salons archivés de l’Arène y font place aux nouveaux.">
            <div className="flex flex-wrap items-center gap-3">
              <Select value={settings.channel.archiveCategoryId ?? ''} disabled={!settings.channel.enabled} onChange={event => setChannel({ archiveCategoryId: event.target.value || null })}>
                <option value="">Rester dans sa catégorie</option>
                {meta.categories.map(category => (
                  <option key={category.id} value={category.id}>
                    Archiver dans {category.name}
                  </option>
                ))}
              </Select>
              <Select value={settings.channel.deleteAfterDays} disabled={!settings.channel.enabled} onChange={event => setChannel({ deleteAfterDays: Number(event.target.value) })}>
                {CHANNEL_DELETE_DAYS.map(days => (
                  <option key={days} value={days}>
                    Suppression : {deleteLabel(days)}
                  </option>
                ))}
              </Select>
            </div>
          </Field>
          <Field label="Récurrence automatique" hint="Relance une édition 7 jours après le lancement de la précédente (même annulée), dès qu’aucune n’est en cours, avec les derniers réglages.">
            <div className="flex flex-wrap items-center gap-3">
              <CheckRow checked={settings.recurrence.enabled} onChange={enabled => setView({ ...view, settings: { ...settings, recurrence: { ...settings.recurrence, enabled } } })}>
                Activée
              </CheckRow>
              <Select
                value={settings.recurrence.registrationDays}
                disabled={!settings.recurrence.enabled}
                onChange={event => setView({ ...view, settings: { ...settings, recurrence: { ...settings.recurrence, registrationDays: Number(event.target.value) } } })}
              >
                {REGISTRATION_DAYS.map(days => (
                  <option key={days} value={days}>
                    {days} jour{days > 1 ? 's' : ''} d’inscription
                  </option>
                ))}
              </Select>
            </div>
            {view.nextRecurrenceAt && <p className="mt-2 text-xs text-white/55">Prochaine relance : {dateLabel(view.nextRecurrenceAt)}</p>}
          </Field>
        </div>
        <div className="mt-4">
          <ActionButton
            icon={<Save size={15} />}
            busy={busy === 'settings'}
            onClick={() =>
              act('settings', async () => {
                await api.saveSettings(selected, { announceChannelId: settings.announceChannelId, channel: settings.channel, recurrence: settings.recurrence });
                return 'Réglages enregistrés.';
              })
            }
          >
            Enregistrer les réglages
          </ActionButton>
        </div>
      </Card>

      {view.pendingCleanup.length > 0 && (
        <Card>
          <CardTitle>🧹 Salons à effacer</CardTitle>
          <p className="mb-2 text-xs text-white/50">Éditions supprimées dont les salons n’ont pas encore pu être effacés. Le bot réessaie toutes les 5 minutes.</p>
          <ul className="flex flex-col gap-1.5 text-sm" data-testid="arena-admin-pending-cleanup">
            {view.pendingCleanup.map(edition => (
              <li key={edition.id} className="flex items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-1.5">
                <span className="flex-1 text-xs font-bold text-white/45">Édition #{edition.number}</span>
                <ActionButton
                  size="sm"
                  variant="ghost"
                  icon={<RotateCcw size={13} />}
                  busy={busy === `delete:${edition.id}`}
                  onClick={() => act(`delete:${edition.id}`, async () => cleanupNotice(edition.number, await api.deleteEdition(selected, edition.id)))}
                >
                  Réessayer
                </ActionButton>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {view.history.length > 0 && (
        <Card>
          <CardTitle>📜 Éditions passées</CardTitle>
          <ul className="flex flex-col gap-1.5 text-sm" data-testid="arena-admin-history">
            {view.history.map(edition => (
              <li key={edition.id} className="flex items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-1.5">
                <span className="text-xs font-bold text-white/45">#{edition.number}</span>
                <span className="flex-1 truncate">{edition.status === 'cancelled' ? '❌ Annulée' : `🏆 ${edition.champion ?? '—'}`}</span>
                {edition.finishedAt && <span className="text-xs text-white/40">{dateLabel(edition.finishedAt)}</span>}
                <ActionButton
                  size="sm"
                  variant="danger"
                  icon={<Trash2 size={13} />}
                  busy={busy === `delete:${edition.id}`}
                  data-testid="arena-admin-delete"
                  onClick={() =>
                    setConfirm({
                      title: `Supprimer l’édition #${edition.number} ?`,
                      message: DELETE_WARNING,
                      confirmLabel: 'Supprimer l’édition',
                      tone: 'danger',
                      onConfirm: () => act(`delete:${edition.id}`, async () => cleanupNotice(edition.number, await api.deleteEdition(selected, edition.id))),
                    })
                  }
                >
                  Supprimer
                </ActionButton>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
