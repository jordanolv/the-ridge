import { Save, Send, ShoppingBag } from 'lucide-react';
import type { GuildMeta, RocketLeagueOverview, RocketLeagueSettingsView } from '../../../../../src/web/admin/admin-sections.types';
import type { AdminApi } from '../../../lib/admin-sections-api';
import { Card, CardTitle } from '../../ui';
import { ActionButton, CheckRow, Field, Input } from '../shared/AdminControls';
import type { PromptState } from '../shared/AdminDialogs';
import { RlChannelPicker } from './RlChannelPicker';

interface RlShopCardProps {
  overview: RocketLeagueOverview;
  draft: RocketLeagueSettingsView;
  meta: GuildMeta;
  api: AdminApi;
  busy: string | null;
  onChange: (updater: (current: RocketLeagueSettingsView) => RocketLeagueSettingsView) => void;
  onChannelCreated: (channel: { id: string; name: string }) => void;
  onPrompt: (prompt: PromptState) => void;
  onNotice: (tone: 'success' | 'error' | 'info', text: string) => void;
  onSave: () => void;
  onPublishShop: () => void;
}

export function RlShopCard({ overview, draft, meta, api, busy, onChange, onChannelCreated, onPrompt, onNotice, onSave, onPublishShop }: RlShopCardProps) {
  return (
    <Card delay={90}>
      <CardTitle
        icon={<ShoppingBag size={16} />}
        aside={
          <div className="flex flex-wrap gap-1.5">
            <ActionButton size="sm" variant="ghost" busy={busy === 'publish-shop'} disabled={busy !== null} icon={<Send size={13} />} onClick={onPublishShop}>
              Publier maintenant
            </ActionButton>
            <ActionButton size="sm" variant="primary" busy={busy === 'save'} disabled={busy !== null} icon={<Save size={13} />} onClick={onSave}>
              Enregistrer
            </ActionButton>
          </div>
        }
      >
        Boutique du jour
      </CardTitle>

      <CheckRow checked={draft.shopEnabled} onChange={shopEnabled => onChange(current => ({ ...current, shopEnabled }))}>
        Publier la boutique chaque jour
      </CheckRow>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <RlChannelPicker
          label="Salon de la boutique (salon ou forum)"
          value={draft.shopChannelId}
          report={overview.channels.shop}
          meta={meta}
          api={api}
          onChange={shopChannelId => onChange(current => ({ ...current, shopChannelId }))}
          onChannelCreated={onChannelCreated}
          onPrompt={onPrompt}
          onNotice={onNotice}
        />

        <Field label="Heure de publication (Paris)" hint="La boutique du jeu tourne à 20 h UTC : 21 h à Paris l’hiver, 22 h l’été.">
          <Input
            type="time"
            step={60}
            value={draft.shopPostTime}
            onChange={event => onChange(current => ({ ...current, shopPostTime: event.target.value }))}
          />
        </Field>
      </div>
    </Card>
  );
}
