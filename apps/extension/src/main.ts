import { bootstrapBymPage } from '@bym/features';
import { createExtensionPlatformBridge } from '@bym/platform';

const bridge = createExtensionPlatformBridge();
void bootstrapBymPage(bridge);
