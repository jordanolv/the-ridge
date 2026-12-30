import { Check, ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { StatsMember } from '../../../../src/features/activity/activity.types';
import { Avatar } from '../Avatar';

interface MemberPickerProps {
  members: StatsMember[] | null;
  selected: { id: string; displayName: string };
  myId: string;
  onSelect: (userId: string) => void;
  /** Posé dans une barre qui porte déjà le cadre : le bouton se règle comme un onglet. */
  bare?: boolean;
}

const searchable = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function MeTag() {
  return <span className="shrink-0 text-xs font-semibold text-glow-violet">toi</span>;
}

export function MemberPicker({ members, selected, myId, onSelect, bare = false }: MemberPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const listId = useId();

  const ordered = useMemo(() => {
    const all = members ?? [];
    const me = all.find(member => member.id === myId);
    return me ? [me, ...all.filter(member => member.id !== myId)] : all;
  }, [members, myId]);

  const options = useMemo(() => {
    const needle = searchable(query.trim());
    return needle ? ordered.filter(member => searchable(member.displayName).includes(needle)) : ordered;
  }, [ordered, query]);

  const optionId = (index: number) => `${listId}-${index}`;

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const show = () => {
    setQuery('');
    setActive(Math.max(0, ordered.findIndex(member => member.id === selected.id)));
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  const choose = (userId: string) => {
    close();
    if (userId !== selected.id) onSelect(userId);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(current => (options.length ? (current + step + options.length) % options.length : 0));
    } else if (event.key === 'Enter' && options[active]) {
      event.preventDefault();
      choose(options[active].id);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={root} className="relative min-w-0 flex-1">
      <button
        ref={trigger}
        type="button"
        onClick={() => (open ? setOpen(false) : show())}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Membre affiché : ${selected.displayName}`}
        className={`flex w-full min-w-0 items-center gap-2.5 rounded-xl text-left text-sm transition-colors ${
          bare ? `py-1 pl-1 pr-3 font-semibold hover:bg-white/5 ${open ? 'bg-white/5' : ''}` : 'border border-white/10 bg-white/[0.04] py-1.5 pl-1.5 pr-3 font-medium hover:bg-white/[0.08]'
        }`}
      >
        <Avatar key={selected.id} userId={selected.id} name={selected.displayName} size={28} />
        <span className="min-w-0 flex-1 truncate">{selected.displayName}</span>
        {selected.id === myId && <MeTag />}
        <ChevronDown size={16} className={`shrink-0 text-white/50 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="glass-solid absolute inset-x-0 top-full z-30 mt-2 overflow-hidden shadow-[0_16px_48px_rgba(0,0,0,0.55)] sm:right-auto sm:w-80">
          <label className="flex items-center gap-2 border-b border-white/10 px-3">
            <Search size={15} className="shrink-0 text-white/40" />
            <input
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={options[active] ? optionId(active) : undefined}
              aria-label="Rechercher un membre"
              placeholder="Rechercher un membre"
              value={query}
              onChange={event => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              className="min-w-0 flex-1 bg-transparent py-2.5 text-base outline-none placeholder:text-white/35 sm:text-sm"
            />
          </label>
          <ul id={listId} role="listbox" aria-label="Membres du serveur" className="max-h-72 overflow-y-auto overscroll-contain p-1.5">
            {members === null && <li className="px-3 py-4 text-center text-sm text-white/45">Chargement des membres…</li>}
            {members !== null && options.length === 0 && <li className="px-3 py-4 text-center text-sm text-white/45">Aucun membre trouvé</li>}
            {options.map((member, index) => (
              <li
                key={member.id}
                id={optionId(index)}
                role="option"
                aria-selected={member.id === selected.id}
                onPointerMove={() => setActive(index)}
                onClick={() => choose(member.id)}
                className={`flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 text-sm ${index === active ? 'bg-white/10' : ''}`}
              >
                <Avatar userId={member.id} name={member.displayName} size={26} />
                <span className="min-w-0 flex-1 truncate">{member.displayName}</span>
                {member.id === myId && <MeTag />}
                {member.id === selected.id && <Check size={15} className="shrink-0 text-glow-cyan" />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
