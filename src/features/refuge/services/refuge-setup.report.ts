import type { PermissionsString } from 'discord.js';
import type { PanelOutcome } from './refuge-panel.service';
import type { RefugeSetupReport } from './refuge-setup.executor';
import { isPlanned, permissionLabel, type ChannelRef, type ConfigDecision, type PanelPlan, type RefugeSetupPlan, type SetupStep } from './refuge-setup.planner';

const FIELD_LABELS: Record<ConfigDecision['field'], string> = {
  panelChannelId: 'Salon du panneau',
  activityChannelId: 'Salon d’activité',
  rocketLeagueChannelId: 'Salon Rocket League',
  collectionChannelId: 'Salon Collection',
  challengesChannelId: 'Salon Challenges',
};

const channel = (ref: ChannelRef) => (isPlanned(ref) ? `#${ref.name} (à créer)` : `#${ref.name} (${ref.id})`);
const permissions = (list: PermissionsString[]) => list.map(permissionLabel).join(', ');

function describeStep(step: SetupStep): string {
  switch (step.kind) {
    case 'create-category':
      return `Créer la catégorie « ${step.name} »`;
    case 'create-text-channel':
      return `Créer le salon #${step.name}${step.parent ? ` dans « ${step.parent.name} »` : ''}`;
    case 'rename-channel':
      return `Renommer #${step.channel.name} en #${step.name}`;
    case 'edit-overwrites': {
      const lines = step.overwrites.map(overwrite =>
        [
          `      ${overwrite.label} :`,
          overwrite.allow.length ? ` autoriser ${permissions(overwrite.allow)}` : '',
          overwrite.allow.length && overwrite.deny.length ? ' ;' : '',
          overwrite.deny.length ? ` refuser ${permissions(overwrite.deny)}` : '',
        ].join(''),
      );
      return [`Régler les permissions de ${channel(step.channel)}`, ...lines].join('\n');
    }
  }
}

function describeDecision(decision: ConfigDecision): string {
  const label = FIELD_LABELS[decision.field].padEnd(20);
  const current = decision.current ? `<#${decision.current}>` : 'vide';
  switch (decision.reason) {
    case 'kept':
      return `${label} conservé : ${current}`;
    case 'unchanged':
      return `${label} déjà à jour : ${current}`;
    case 'not-found':
      return `${label} aucun salon trouvé, laissé vide (le Refuge utilise son repli)`;
    case 'stale':
      return `${label} ${current} introuvable sur le serveur, aucun salon de remplacement détecté`;
    case 'filled':
      return `${label} vide → ${channel(decision.next!)} (${decision.source})`;
    case 'replaced-stale':
      return `${label} ${current} introuvable → ${channel(decision.next!)} (${decision.source})`;
    case 'forced':
      return `${label} ${current} → ${channel(decision.next!)} (${decision.source})`;
  }
}

const PANEL_ACTIONS: Record<PanelPlan['action'], string> = {
  create: 'publier le panneau',
  update: 'mettre à jour le panneau en place',
  move: 'déplacer le panneau',
};

export function formatSetupPlan(plan: RefugeSetupPlan, apply: boolean): string {
  const steps = plan.steps.length ? plan.steps.map((step, index) => `  ${index + 1}. ${describeStep(step)}`) : ['  Aucun changement de salon : tout est déjà en place.'];
  return [
    `Serveur : ${plan.guild.name} (${plan.guild.id})`,
    `Mode    : ${apply ? 'APPLICATION' : 'simulation (--dry-run), rien ne sera modifié'}`,
    '',
    'Salons Discord',
    ...steps,
    '',
    'Configuration du Refuge',
    ...plan.config.map(decision => `  ${describeDecision(decision)}`),
    '',
    `Panneau : ${PANEL_ACTIONS[plan.panel.action]} dans ${channel(plan.panel.channel)}`,
    ...(plan.notes.length ? ['', 'Remarques', ...plan.notes.map(note => `  • ${note}`)] : []),
    '',
    'Aucun salon, aucune catégorie ni aucun message ne sera supprimé.',
  ].join('\n');
}

const PANEL_OUTCOMES: Record<PanelOutcome, string> = {
  created: 'publié',
  updated: 'mis à jour en place',
  moved: 'déplacé',
};

export function formatSetupReport(report: RefugeSetupReport): string {
  const steps = report.steps.map(({ step, channelId }) => `  ✓ ${describeStep(step).split('\n')[0]} → ${channelId}`);
  const config = Object.entries(report.configWritten).map(([field, id]) => `  ✓ ${FIELD_LABELS[field as ConfigDecision['field']]} = ${id}`);
  return [
    'Récapitulatif',
    ...(steps.length ? steps : ['  Aucun salon modifié.']),
    ...(config.length ? config : ['  Configuration du Refuge inchangée.']),
    report.panel ? `  ✓ Panneau ${PANEL_OUTCOMES[report.panel]} dans ${report.panelChannelId}` : '  ✗ Panneau non publié',
  ].join('\n');
}
