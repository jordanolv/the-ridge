import type { TcgIllustrationStudioView } from '../../../../../../src/features/tcg/tcg-illustration.types';
import type { Session } from '../../../../lib/session';
import type { TcgAdminApi } from '../../../../lib/tcg-admin-api';
import type { TcgIllustrationApi } from '../../../../lib/tcg-illustration-api';
import type { useNotice } from '../../shared/AdminControls';
import type { ConfirmState } from '../../shared/AdminDialogs';

export interface StudioContext {
  session: Session;
  api: TcgIllustrationApi;
  cardsApi: TcgAdminApi;
  studio: TcgIllustrationStudioView;
  notify: ReturnType<typeof useNotice>['notify'];
  confirm: (state: ConfirmState) => void;
  reload: () => Promise<void>;
  setStudio: (studio: TcgIllustrationStudioView) => void;
}
