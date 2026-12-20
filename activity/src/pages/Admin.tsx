import { ShieldCheck } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { adminSectionOf, adminSectionsFor } from '../components/admin/registry';
import type { AdminSectionContext } from '../components/admin/section';
import { PageHeader } from '../components/ui';
import { useBranding, useInstanceFeatures } from '../lib/branding';

export function Admin({ section, ...context }: AdminSectionContext & { section?: string }) {
  const branding = useBranding();
  const features = useInstanceFeatures();
  const sections = adminSectionsFor(features);
  const active = adminSectionOf(section, features);
  const select = (id: string) => context.navigate('admin', { section: id });
  const activeTabRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [active.id]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Admin"
        subtitle={active.description}
        aside={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-glow-violet/30 bg-glow-violet/10 px-3 py-1 text-xs font-semibold text-white/80">
            <ShieldCheck size={14} />
            Réservé aux admins
          </span>
        }
      />
      <nav className="-mx-4 overflow-x-auto px-4 md:mx-0 md:overflow-visible md:px-0" aria-label="Sections admin">
        <div className="inline-flex gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1 md:flex md:flex-wrap">
          {sections.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              ref={id === active.id ? activeTabRef : undefined}
              onClick={() => select(id)}
              aria-current={id === active.id ? 'page' : undefined}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                id === active.id ? 'bg-white/12 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]' : 'text-white/55 hover:text-white'
              }`}
            >
              <Icon size={15} />
              {id === 'refuge' ? branding.refugeDefaultName : label}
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
