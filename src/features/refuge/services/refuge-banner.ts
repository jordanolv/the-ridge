import { bannerFile } from '../../../shared/discord/banners';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import type { RefugeBannerSource } from '../refuge-scene.types';

export function cachedBanner(load: () => Promise<PanelFile>, onError: (error: unknown) => void): RefugeBannerSource {
  let banner: Promise<PanelFile | null> | null = null;
  return () =>
    (banner ??= load().catch(error => {
      onError(error);
      return null;
    }));
}

export const loadRefugeBanner = async (): Promise<PanelFile> => bannerFile('refuge');
