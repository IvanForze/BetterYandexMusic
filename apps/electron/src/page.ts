import { bootstrapBymPage } from '@bym/features';
import { createElectronPlatformBridge } from '@bym/platform';

const bridge = createElectronPlatformBridge();
void bootstrapBymPage(bridge);
