import { injectStyle, mountPreact } from '@bym/ui';
import type { BymFeature } from '../registry.ts';
import { WrappedModal } from './WrappedModal.tsx';
import { WrappedDatabase } from './db.ts';
import { openWrappedModal, wrappedDataVersionSignal, wrappedOpenSignal } from './state.ts';
import { startWrappedTracker } from './tracker.ts';
import wrappedCss from './wrapped.css?inline';

const STYLE_ID = 'bym-wrapped-styles';
const MOUNT_ID = 'bym-wrapped-modal-root';

function WrappedNavbarIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M18 20V10M12 20V4M6 20v-6" />
    </svg>
  );
}

/**
 * Local Wrapped feature:
 * - Tracks real active listening sessions into IndexedDB (`BetterYandexMusic_WrappedDB` v1, 1:1 legacy schema)
 * - Registers the "Wrapped" button in Yandex Music's left sidebar
 * - Displays an interactive dashboard (7 tabs, SVG charts, 53-week heatmap, JSON export/import)
 *   and 5 animated "Итоги в Историях" slides with Sonata soundtrack playback
 */
export const wrappedFeature: BymFeature = {
  id: 'wrapped',
  name: 'Local Wrapped',
  description: 'Локальная статистика прослушиваний, карта активности и Итоги в Историях',
  init(ctx) {
    const removeCss = injectStyle(STYLE_ID, wrappedCss);
    const db = new WrappedDatabase();

    const stopTracker = startWrappedTracker(db, () => {
      wrappedDataVersionSignal.value++;
    });

    const unregisterNavbar = ctx.registerNavbarItem({
      id: 'bym-wrapped-btn',
      label: 'Wrapped',
      title: 'Локальная статистика',
      order: 35,
      renderIcon: () => <WrappedNavbarIcon />,
      onClick: () => openWrappedModal(),
    });

    const unmountModal = mountPreact(
      MOUNT_ID,
      <WrappedModal db={db} platformKind={ctx.platformKind} />,
    );

    return () => {
      stopTracker();
      unregisterNavbar();
      unmountModal();
      wrappedOpenSignal.value = false;
      removeCss();
    };
  },
};
