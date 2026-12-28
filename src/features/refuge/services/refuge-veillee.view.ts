import type { RefugeCampfire } from '../refuge-scene.types';

export const MAX_CAMPFIRE_CHANNELS = 4;

const plural = (count: number, singular: string, pluralForm = `${singular}s`) => `${count} ${count > 1 ? pluralForm : singular}`;

export function veilleeText(campfire: RefugeCampfire): string {
  const heading = '### 🔥 Veillée';
  const channels = campfire.channels.filter(channel => channel.humans > 0);
  const humans = channels.reduce((sum, channel) => sum + channel.humans, 0);
  if (!humans) return [heading, 'Le feu crépite, mais personne n’est en vocal pour l’instant.', '-# Rejoins un salon vocal pour lancer la veillée.'].join('\n');

  const shown = channels.slice(0, MAX_CAMPFIRE_CHANNELS);
  const hidden = channels.length - shown.length;
  const summary = `**${plural(humans, 'membre')}** autour du feu, dans ${plural(channels.length, 'salon vocal', 'salons vocaux')}`;
  const lines = shown.map(channel => `🔊 <#${channel.id}> · ${plural(channel.humans, 'membre')}`);
  const more = hidden > 0 ? [`-# + ${plural(hidden, 'autre salon', 'autres salons')} animé${hidden > 1 ? 's' : ''}.`] : [];
  return [heading, summary, ...lines, ...more].join('\n');
}
