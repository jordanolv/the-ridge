import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ActivityUser } from '../../../../src/features/activity/activity.types';
import type { AscensionMenu } from '../../../../src/features/ascension/ascension.types';
import { characterById, CHARACTERS } from '../../../../src/features/ascension/characters';
import { courseById, DEFAULT_COURSE } from '../../../../src/features/ascension/game/courses';
import { levelFor } from '../../../../src/features/ascension/game/level';
import { avatarUrl } from '../../lib/api';
import { fetchAscensionMenu, saveAscensionCharacter } from '../../lib/ascension-api';
import type { GuardLeave } from '../../lib/leave-guard';
import { useLive } from '../../lib/live';
import type { Session } from '../../lib/session';
import { gameAudio } from './audio';
import { MenuBackdrop } from './render/MenuBackdrop';
import { autoplayAvailable } from './run/autoplay';
import { RunView, type Autoplay } from './run/RunView';
import { CharacterScreen } from './screens/CharacterScreen';
import { LeaderboardScreen } from './screens/LeaderboardScreen';
import { OptionsScreen } from './screens/OptionsScreen';
import { SoloScreen } from './screens/SoloScreen';
import { TitleScreen } from './screens/TitleScreen';
import { useOptions } from './settings';

type Screen = { kind: 'title' } | { kind: 'solo' } | { kind: 'leaderboard'; courseId: string } | { kind: 'character' } | { kind: 'options' } | { kind: 'run'; courseId: string; attempt: number };

interface AscensionAppProps {
  session: Session;
  me: ActivityUser;
  params: Record<string, string>;
  guardLeave: GuardLeave;
  onShop: () => void;
  onQuit: () => void;
}

function loadAvatar(url: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const image = new Image();
    const timeout = window.setTimeout(() => resolve(null), 3000);
    image.onload = () => {
      window.clearTimeout(timeout);
      resolve(image);
    };
    image.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    image.src = url;
  });
}

/** En aperçu de dev seulement, `?view=ascension&autoplay=8&course=meleze` fait grimper le pilote automatique : sert aux captures de la CI. */
function previewAutoplay(session: Session, params: Record<string, string>): Autoplay | null {
  const speed = Number(params.autoplay);
  if (!autoplayAvailable || session.mode !== 'preview' || !speed) return null;
  return { speed: Math.min(16, Math.max(1, speed)) };
}

function initialScreen(params: Record<string, string>, demo: Autoplay | null): Screen {
  const course = courseById(params.course);
  if (course) return { kind: 'run', courseId: course.id, attempt: 0 };
  return demo ? { kind: 'run', courseId: DEFAULT_COURSE.id, attempt: 0 } : { kind: 'title' };
}

export default function AscensionApp({ session, me, params, guardLeave, onShop, onQuit }: AscensionAppProps) {
  const demo = useMemo(() => previewAutoplay(session, params), [session, params]);
  const [screen, setScreen] = useState<Screen>(() => initialScreen(params, demo));
  const latestPackShow = useLive().shows.filter(show => show.opener.id === me.id).at(-1)?.id ?? null;
  const [menu, setMenu] = useState<AscensionMenu | null>(null);
  const [menuFailed, setMenuFailed] = useState(false);
  const [characterId, setCharacterId] = useState(CHARACTERS[0].id);
  const [saving, setSaving] = useState(false);
  const [avatar, setAvatar] = useState<HTMLImageElement | null>(null);
  const [options, setOptions] = useOptions();

  const refreshMenu = useCallback(() => {
    setMenuFailed(false);
    fetchAscensionMenu(session).then(
      next => {
        setMenu(next);
        setCharacterId(next.characterId);
      },
      () => setMenuFailed(true),
    );
  }, [session]);

  useEffect(refreshMenu, [refreshMenu]);
  useEffect(() => {
    if (!menu?.activeSkin) return;
    const remaining = menu.activeSkin.expiresAt - Date.now();
    const timer = window.setTimeout(refreshMenu, remaining <= 0 ? 60_000 : Math.min(remaining, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [menu, refreshMenu]);

  useEffect(() => {
    let cancelled = false;
    void loadAvatar(avatarUrl(me.id)).then(image => !cancelled && setAvatar(image));
    return () => {
      cancelled = true;
    };
  }, [me.id]);

  useEffect(() => gameAudio.configure(options), [options]);
  useEffect(() => () => gameAudio.close(), []);

  const pickCharacter = (id: string) => {
    const previous = characterId;
    setCharacterId(id);
    setSaving(true);
    saveAscensionCharacter(session, id)
      .catch(() => { setCharacterId(previous); refreshMenu(); })
      .finally(() => setSaving(false));
  };

  const character = characterById(characterId) ?? CHARACTERS[0];
  const backdropCourse = screen.kind === 'leaderboard' ? courseById(screen.courseId) ?? DEFAULT_COURSE : DEFAULT_COURSE;
  const backdropLevel = useMemo(() => levelFor(backdropCourse), [backdropCourse]);
  const title = () => setScreen({ kind: 'title' });

  if (screen.kind === 'run') {
    const course = courseById(screen.courseId) ?? DEFAULT_COURSE;
    return (
      <RunView
        key={`${course.id}-${screen.attempt}`}
        session={session}
        course={course}
        character={character}
        avatar={avatar}
        options={options}
        onOptions={setOptions}
        autoplay={demo}
        packShow={latestPackShow}
        guardLeave={guardLeave}
        onMenu={title}
        onLeaderboard={() => setScreen({ kind: 'leaderboard', courseId: course.id })}
        onRecorded={refreshMenu}
      />
    );
  }

  return (
    <div data-testid="ascension-app" className="fixed inset-0 select-none overflow-hidden bg-night-950 text-white">
      <MenuBackdrop level={backdropLevel} />
      {screen.kind !== 'title' && <div className="absolute inset-0 bg-night-950/55" />}
      {screen.kind === 'title' && (
        <TitleScreen
          character={character}
          avatar={avatar}
          playerName={me.displayName}
          onSolo={() => setScreen({ kind: 'solo' })}
          onLeaderboard={() => setScreen({ kind: 'leaderboard', courseId: DEFAULT_COURSE.id })}
          onCharacter={() => setScreen({ kind: 'character' })}
          onOptions={() => setScreen({ kind: 'options' })}
          onQuit={onQuit}
        />
      )}
      {screen.kind === 'solo' && <SoloScreen courses={menu?.courses ?? null} failed={menuFailed} onRetry={refreshMenu} onPick={courseId => setScreen({ kind: 'run', courseId, attempt: Date.now() })} onBack={title} />}
      {screen.kind === 'leaderboard' && <LeaderboardScreen session={session} initialCourse={screen.courseId} onBack={title} />}
      {screen.kind === 'character' && <CharacterScreen selected={characterId} activeSkin={menu?.activeSkin ?? null} onShop={onShop} avatar={avatar} playerName={me.displayName} saving={saving} onPick={pickCharacter} onBack={title} />}
      {screen.kind === 'options' && <OptionsScreen options={options} onChange={setOptions} onBack={title} />}
    </div>
  );
}
