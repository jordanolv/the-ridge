import {
  ArrowUpRight,
  Award,
  Cake,
  Gamepad,
  HelpCircle,
  Joystick,
  LayoutGrid,
  Lightbulb,
  Mountain,
  PartyPopper,
  Rocket,
  TrendingUp,
  Volume2,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import type {
  ActivityRolesView,
  AdminArcadeView,
  AdminFeatureKey,
  AdminFeaturesConfigView,
  AdminVoiceView,
  PayrollConfigView,
} from '../../../../../src/web/admin/admin-parity.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { Card, CardTitle } from '../../ui';
import type { NoticeTone } from '../shared/AdminControls';

interface ModuleItem {
  key: string;
  label: string;
  icon: LucideIcon;
  enabled: boolean;
  section?: string;
  toggle: (next: boolean) => Promise<unknown>;
}

export function FeatureModulesCard({
  api,
  config,
  arcade,
  roles,
  voice,
  payroll,
  onReload,
  onNavigateSection,
  notify,
}: {
  api: AdminApi;
  config: AdminFeaturesConfigView;
  arcade: AdminArcadeView;
  roles: ActivityRolesView;
  voice: AdminVoiceView;
  payroll: PayrollConfigView;
  onReload: () => Promise<void>;
  onNavigateSection: (section: string) => void;
  notify: (tone: NoticeTone, text: string) => void;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const toggleConfig = (feature: AdminFeatureKey) => (enabled: boolean) => api.saveFeatureConfig(feature, { enabled });

  const modules: ModuleItem[] = [
    { key: 'quiz', label: 'Quiz', icon: HelpCircle, enabled: config.quiz.enabled, section: 'daily-games', toggle: toggleConfig('quiz') },
    { key: 'arcade', label: 'Arcade', icon: Joystick, enabled: arcade.enabled, section: 'daily-games', toggle: (next) => api.toggleAllArcade(next) },
    { key: 'peak-hunters', label: 'Peak Hunters', icon: Mountain, enabled: config['peak-hunters'].enabled, section: 'peak-hunters', toggle: toggleConfig('peak-hunters') },
    { key: 'chat-gaming', label: 'Chat Gaming', icon: Gamepad, enabled: config['chat-gaming'].enabled, section: 'community', toggle: toggleConfig('chat-gaming') },
    { key: 'party', label: 'Soirées', icon: PartyPopper, enabled: config.party.enabled, section: 'community', toggle: toggleConfig('party') },
    { key: 'birthday', label: 'Anniversaires', icon: Cake, enabled: config.birthday.enabled, toggle: toggleConfig('birthday') },
    { key: 'suggestion', label: 'Suggestions', icon: Lightbulb, enabled: config.suggestion.enabled, toggle: toggleConfig('suggestion') },
    { key: 'leveling', label: 'Leveling', icon: TrendingUp, enabled: config.leveling.enabled, toggle: toggleConfig('leveling') },
    { key: 'voice', label: 'Vocaux', icon: Volume2, enabled: voice.enabled, toggle: (next) => api.saveVoice({ enabled: next }) },
    { key: 'activity-roles', label: 'Rôles activité', icon: Award, enabled: roles.enabled, section: 'members-economy', toggle: (next) => api.saveActivityRoles({ enabled: next }) },
    { key: 'payroll', label: 'Paie hebdo', icon: Wallet, enabled: payroll.enabled, section: 'members-economy', toggle: (next) => api.savePayroll({ enabled: next }) },
    { key: 'rocket-league', label: 'Rocket League', icon: Rocket, enabled: config['rocket-league'].enabled, section: 'rocket-league', toggle: toggleConfig('rocket-league') },
  ];

  const handleToggle = async (mod: ModuleItem) => {
    setBusyKey(mod.key);
    try {
      await mod.toggle(!mod.enabled);
      await onReload();
      notify('success', `${mod.label} ${!mod.enabled ? 'activé' : 'désactivé'}.`);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <Card delay={40}>
      <CardTitle icon={<LayoutGrid size={16} />}>Modules du bot (activation rapide)</CardTitle>
      <p className="text-sm text-white/60">Un clic bascule l’état du module. La flèche ouvre directement son onglet dédié.</p>
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {modules.map((mod) => {
          const Icon = mod.icon;
          return (
            <div
              key={mod.key}
              className={`relative flex flex-col items-center rounded-xl border p-3 text-center transition ${
                mod.enabled ? 'border-glow-violet/50 bg-glow-violet/10' : 'border-white/10 bg-white/[0.02]'
              }`}
            >
              {mod.section && (
                <button
                  type="button"
                  onClick={() => onNavigateSection(mod.section!)}
                  aria-label={`Ouvrir ${mod.label}`}
                  className="absolute right-2 top-2 rounded-lg p-1 text-white/45 transition hover:bg-white/10 hover:text-white"
                >
                  <ArrowUpRight size={14} />
                </button>
              )}
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleToggle(mod)}
                className="flex w-full flex-col items-center pt-1 disabled:opacity-50"
              >
                <span className={`rounded-xl p-2 transition ${mod.enabled ? 'bg-glow-violet/20 text-white' : 'bg-white/[0.05] text-white/40'}`}>
                  <Icon size={20} />
                </span>
                <span className={`mt-2 text-xs font-semibold ${mod.enabled ? 'text-white' : 'text-white/55'}`}>{mod.label}</span>
                <span className={`mt-0.5 text-[11px] font-medium ${mod.enabled ? 'text-emerald-300' : 'text-white/40'}`}>
                  {busyKey === mod.key ? '…' : mod.enabled ? 'Activé' : 'Désactivé'}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
