import { Backpack, CalendarDays, Gamepad2, Palette, PenLine, Save, Sparkles, UserRound } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { HomeSummary } from '../../../src/features/activity/activity.types';
import type { InventorySummary } from '../../../src/features/activity/inventory.types';
import type { MyProfileSummary } from '../../../src/features/activity/my-profile.types';
import meta, { type MyProfileSection } from '../../../src/features/activity/views/me.view';
import type { MemberPhotosView } from '../../../src/features/member-photos/member-photos.types';
import { Avatar } from '../components/Avatar';
import { ThemePreview } from '../components/inventory/ThemePreview';
import { MyPhotosPanel } from '../components/photos/MyPhotosPanel';
import { PhotoReview } from '../components/photos/PhotoReview';
import { SectionTabs, type SectionTab } from '../components/SectionTabs';
import { Card, CardTitle, LoadFailure, Skeleton } from '../components/ui';
import { useBranding } from '../lib/branding';
import { fetchInventory } from '../lib/inventory-api';
import { memberPhotosApi } from '../lib/member-photos-api';
import { fetchMyProfile, saveMyBio } from '../lib/my-profile-api';
import type { Session } from '../lib/session';
import { useResource, type Resource } from '../lib/use-resource';
import type { Navigate } from '../views/view';

const TABS: readonly SectionTab<MyProfileSection>[] = [
  { id: 'bio', emoji: '✍️', label: 'Ma bio' },
  { id: 'photos', emoji: '📸', label: 'Mes photos' },
  { id: 'accounts', emoji: '🎮', label: 'Comptes & perso' },
];

const REVIEW_TAB: SectionTab<MyProfileSection> = { id: 'review', emoji: '🛡️', label: 'Validation' };

const BIO_ERRORS = {
  'too-long': 'Ta bio est trop longue.',
  invalid: 'Cette bio n’a pas pu être lue.',
  'no-account': 'Ton profil n’existe pas encore : écris un message sur le serveur puis réessaie.',
} as const;

const dateLabel = (value: string | number) => new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });

function section(value: string | undefined, reviewer: boolean): MyProfileSection {
  if (value === 'review') return reviewer ? 'review' : 'photos';
  return TABS.find(tab => tab.id === value)?.id ?? 'bio';
}

const ready = <T,>(resource: Resource<T>): T | null => (resource.status === 'ready' ? resource.data : null);

function equippedTheme(inventory: InventorySummary | null) {
  return inventory?.themes.items.find(theme => theme.id === inventory.themes.activeId) ?? null;
}

function ProfileHeader({ home }: { home: HomeSummary }) {
  return (
    <header className="animate-rise flex items-center gap-4">
      <Avatar userId={home.user.id} name={home.user.displayName} size={64} />
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-glow-cyan">Mon profil</p>
        <h1 className="truncate text-3xl font-black tracking-tight md:text-4xl">{home.user.displayName}</h1>
        <p className="truncate font-mono text-sm text-white/50">@{home.user.username}</p>
      </div>
    </header>
  );
}

function BioEditor({ session, profile, onSaved }: { session: Session; profile: MyProfileSummary; onSaved: (bio: string | null) => void }) {
  const [draft, setDraft] = useState(profile.bio ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const tooLong = draft.trim().length > profile.bioMaxLength;
  const unchanged = draft.trim() === (profile.bio ?? '');

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const result = await saveMyBio(session, draft);
      if (result.ok) {
        setDraft(result.bio ?? '');
        onSaved(result.bio);
        setMessage({ tone: 'success', text: result.bio ? 'Bio enregistrée : elle apparaît déjà sur ta carte /me.' : 'Bio retirée de ta carte /me.' });
      } else {
        setMessage({ tone: 'error', text: BIO_ERRORS[result.reason] });
      }
    } catch {
      setMessage({ tone: 'error', text: 'Le serveur n’a pas répondu. Réessaie dans un instant.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <CardTitle icon={<PenLine size={16} />}>Ma bio /me</CardTitle>
      <label htmlFor="my-bio" className="text-sm text-white/60">
        Quelques mots affichés sur ta carte /me, visibles par tout le serveur.
      </label>
      <textarea
        id="my-bio"
        value={draft}
        onChange={event => setDraft(event.target.value)}
        rows={4}
        maxLength={profile.bioMaxLength}
        placeholder="Grimpeur du dimanche, vocal tous les soirs…"
        className="w-full resize-y rounded-xl border border-white/15 bg-black/20 px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-glow-cyan focus:outline-none"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className={`text-xs ${tooLong ? 'text-rose-300' : 'text-white/45'}`}>
          {draft.trim().length} / {profile.bioMaxLength}
        </span>
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy || unchanged || tooLong}
          className={`inline-flex items-center gap-2 rounded-xl bg-glow-cyan px-4 py-2 text-sm font-bold text-night-950 transition hover:brightness-110 disabled:opacity-40 ${busy ? 'cursor-wait' : ''}`}
        >
          <Save size={16} /> Enregistrer
        </button>
      </div>
      {message && (
        <p role={message.tone === 'error' ? 'alert' : 'status'} className={`rounded-xl px-4 py-2 text-sm ${message.tone === 'error' ? 'bg-rose-500/15 text-rose-100' : 'bg-emerald-500/15 text-emerald-100'}`}>
          {message.text}
        </p>
      )}
    </Card>
  );
}

function BioSection({
  session,
  home,
  profile,
  inventory,
  onSaved,
}: {
  session: Session;
  home: HomeSummary;
  profile: Resource<MyProfileSummary>;
  inventory: InventorySummary | null;
  onSaved: () => void;
}) {
  const [revision, setRevision] = useState(0);
  const theme = equippedTheme(inventory);
  const data = ready(profile);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {data ? (
        <BioEditor
          session={session}
          profile={data}
          onSaved={() => {
            onSaved();
            setRevision(value => value + 1);
          }}
        />
      ) : (
        <Skeleton className="h-64" />
      )}
      <Card className="flex flex-col gap-3">
        <CardTitle icon={<Sparkles size={16} />}>Aperçu de ta carte /me</CardTitle>
        {theme ? <ThemePreview session={session} theme={theme} user={home.user} revision={revision} /> : <Skeleton className="aspect-[5/3]" />}
        <p className="text-xs text-white/45">Rendue avec ton design équipé{theme ? ` (${theme.label})` : ''}, telle que la commande /me l’affiche.</p>
      </Card>
    </div>
  );
}

function InfoRow({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-t border-white/10 py-3 first:border-t-0 first:pt-0 last:pb-0">
      <span className="mt-0.5 text-glow-cyan">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-white/45">{label}</p>
        <div className="mt-0.5 text-sm text-white/85">{children}</div>
      </div>
    </div>
  );
}

function ColorRoleValue({ inventory }: { inventory: InventorySummary }) {
  const { colorRole } = inventory;
  if (!colorRole.active) return <span className="text-white/55">Aucun rôle coloré loué pour le moment.</span>;
  const swatches = [colorRole.primaryHex, colorRole.secondaryHex].filter((hex): hex is string => Boolean(hex));
  return (
    <span className="inline-flex items-center gap-2">
      {swatches.map(hex => (
        <span key={hex} aria-hidden className="h-3.5 w-3.5 rounded-full ring-1 ring-white/30" style={{ backgroundColor: hex }} />
      ))}
      <span className="font-semibold">{colorRole.label ?? 'Couleur personnalisée'}</span>
      {colorRole.expiresAt && <span className="text-white/45">· jusqu’au {dateLabel(colorRole.expiresAt)}</span>}
    </span>
  );
}

function AccountsSection({
  home,
  profile,
  inventory,
  navigate,
}: {
  home: HomeSummary;
  profile: Resource<MyProfileSummary>;
  inventory: Resource<InventorySummary>;
  navigate: Navigate;
}) {
  const data = ready(profile);
  const bag = ready(inventory);
  const theme = equippedTheme(bag);
  const { currencyName } = useBranding();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="flex flex-col">
        <CardTitle icon={<UserRound size={16} />}>Infos de base</CardTitle>
        <InfoRow icon={<UserRound size={16} />} label="Pseudo">
          {home.user.displayName} <span className="font-mono text-white/45">@{home.user.username}</span>
        </InfoRow>
        {home.profile && (
          <InfoRow icon={<Sparkles size={16} />} label="Niveau">
            Niveau {home.profile.level} · {home.profile.money.toLocaleString('fr-FR')} {currencyName} · série de {home.profile.streak} jour{home.profile.streak > 1 ? 's' : ''}
          </InfoRow>
        )}
        {data?.memberSince && (
          <InfoRow icon={<CalendarDays size={16} />} label="Sur le serveur depuis">
            {dateLabel(data.memberSince)}
          </InfoRow>
        )}
        {data?.rocketLeague && (
          <InfoRow icon={<Gamepad2 size={16} />} label="Compte Epic · Rocket League">
            {data.rocketLeague.epicName ? (
              <span className="font-semibold" data-testid="epic-account">
                {data.rocketLeague.epicName}
              </span>
            ) : (
              <span className="text-white/55">
                Pas encore lié : tape <code className="rounded bg-white/10 px-1.5 py-0.5 text-white/85">/rl lier</code> sur Discord avec ton pseudo Epic.
              </span>
            )}
          </InfoRow>
        )}
        {profile.status === 'loading' && <Skeleton className="mt-3 h-12" />}
      </Card>
      <Card className="flex flex-col">
        <CardTitle icon={<Palette size={16} />}>Ma perso</CardTitle>
        {bag ? (
          <>
            <InfoRow icon={<Sparkles size={16} />} label="Design /me équipé">
              <span className="font-semibold">{theme?.label ?? 'Design standard'}</span>
            </InfoRow>
            <InfoRow icon={<Palette size={16} />} label="Rôle coloré">
              <ColorRoleValue inventory={bag} />
            </InfoRow>
          </>
        ) : inventory.status === 'error' ? (
          <p className="text-sm text-white/55">Ton inventaire n’a pas pu être chargé.</p>
        ) : (
          <Skeleton className="h-24" />
        )}
        <button
          type="button"
          onClick={() => navigate('inventory')}
          className="mt-4 inline-flex items-center justify-center gap-2 self-start rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-white/85 transition hover:bg-white/5"
        >
          <Backpack size={16} /> Changer dans l’inventaire
        </button>
      </Card>
    </div>
  );
}

export function MyProfile({ session, home, params, navigate }: { session: Session; home: HomeSummary; params: Record<string, string>; navigate: Navigate }) {
  const photosApi = useMemo(() => memberPhotosApi(session), [session]);
  const loadPhotos = useCallback(() => photosApi.view(), [photosApi]);
  const loadProfile = useCallback(() => fetchMyProfile(session), [session]);
  const loadInventory = useCallback(() => fetchInventory(session), [session]);
  const photos = useResource(loadPhotos);
  const profile = useResource(loadProfile);
  const inventory = useResource(loadInventory);
  const [photosOverride, setPhotosOverride] = useState<MemberPhotosView | null>(null);

  const photosView = photosOverride ?? ready(photos.resource);
  const reviewer = photosView?.reviewer ?? false;
  const active = section(params.section, reviewer);
  const tabs = reviewer ? [...TABS, REVIEW_TAB] : TABS;

  return (
    <div className="flex flex-col gap-5">
      <ProfileHeader home={home} />
      <SectionTabs label="Mon profil" tabs={tabs} active={active} onSelect={next => navigate(meta.id, next === 'bio' ? {} : { section: next })} />
      <div key={active} className="animate-fade-in">
        {active === 'bio' && (
          <BioSection session={session} home={home} profile={profile.resource} inventory={ready(inventory.resource)} onSaved={profile.reload} />
        )}
        {active === 'photos' && (
          <div className="flex flex-col gap-4">
            {photosView ? (
              <>
                <div>
                  <h2 className="text-xl font-black tracking-tight">Mes photos</h2>
                  <p className="text-sm text-white/55">Deux ou trois photos de toi, pour de futures cartes à ton image.</p>
                </div>
                <MyPhotosPanel session={session} view={photosView} onChange={setPhotosOverride} />
              </>
            ) : photos.resource.status === 'error' ? (
              <LoadFailure onRetry={photos.reload} />
            ) : (
              <div className="grid gap-4 md:grid-cols-3">
                {[0, 1, 2].map(index => (
                  <Skeleton key={index} className="aspect-[4/5]" />
                ))}
              </div>
            )}
          </div>
        )}
        {active === 'accounts' && <AccountsSection home={home} profile={profile.resource} inventory={inventory.resource} navigate={navigate} />}
        {active === 'review' && <PhotoReview session={session} />}
      </div>
    </div>
  );
}
