import { ShieldCheck } from 'lucide-react';
import { useEffect, useRef } from 'react';
import summitSticker from '../../../assets/visual-identity/summit-sticker.webp';
import '../components/admin/admin-thieves.css';
import { adminSectionOf, adminSectionsFor } from '../components/admin/registry';
import type { AdminSectionContext } from '../components/admin/section';
import { useBranding, useInstanceFeatures } from '../lib/branding';

export function Admin({ section, ...context }: AdminSectionContext & { section?: string }) {
  const branding = useBranding();
  const features = useInstanceFeatures();
  const sections = adminSectionsFor(features);
  const active = adminSectionOf(section, features);
  const select = (id: string) => context.navigate('admin', { section: id });
  const activeTabRef = useRef<HTMLButtonElement>(null);
  const labelOf = (id: string, label: string) => (id === 'refuge' ? branding.refugeDefaultName : label);

  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [active.id]);

  return (
    <div className="admin-thieves flex flex-col gap-5">
      <header className="admin-hero animate-rise">
        <div className="admin-hero__meta">
          <span className="admin-kicker">Admin</span>
          <span className="admin-badge">
            <ShieldCheck size={12} />
            Réservé aux admins
          </span>
        </div>
        <h1 className="admin-hero__title">{labelOf(active.id, active.label)}</h1>
        <p className="admin-hero__subtitle">{active.description}</p>
        <img src={summitSticker} alt="" aria-hidden className="admin-hero__summit" />
      </header>
      <nav className="-mx-4 overflow-x-auto px-4 md:mx-0 md:overflow-visible md:px-0" aria-label="Sections admin">
        <div className="admin-tabs">
          {sections.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              ref={id === active.id ? activeTabRef : undefined}
              onClick={() => select(id)}
              aria-current={id === active.id ? 'page' : undefined}
              className="admin-tab"
            >
              <Icon size={15} />
              {labelOf(id, label)}
            </button>
          ))}
        </div>
      </nav>
      <div key={active.id} className="animate-fade-in">
        {active.render(context)}
      </div>
    </div>
  );
}
