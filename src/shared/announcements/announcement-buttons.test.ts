import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allActivityViews } from '../../features/activity/activity-view-catalog';
import { parseLaunchButtonId } from '../../features/activity/activity-views';
import { parseRefugeActionId } from '../../features/refuge/refuge-action-id';
import { ANNOUNCEMENT_BUTTONS, announcementButton } from './announcement-buttons';

test('chaque bouton proposé vise une vue de l’Activity ou une action du Refuge qui existe', () => {
  const views = allActivityViews();
  for (const target of ANNOUNCEMENT_BUTTONS) {
    const known = parseLaunchButtonId(target.customId, views) ?? parseRefugeActionId(target.customId);
    assert.ok(known, `${target.id} → ${target.customId}`);
  }
  assert.equal(announcementButton('expedition')!.customId, 'refuge:action:expedition');
  assert.equal(announcementButton('photos')!.customId, 'activity:open:photos');
  assert.equal(announcementButton('ascension')!.customId, 'activity:open:ascension');
});
