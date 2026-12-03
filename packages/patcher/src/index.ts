export { findYandexMusicResourcesDir, findPreloadScript, findAppExecutable } from './finder.ts';
export {
  installPatch,
  uninstallPatch,
  type InstallPatchOptions,
  type UninstallPatchOptions,
  type PatchResult,
} from './patcher.ts';
export { patchIndexJsContent, patchPreloadJsContent } from './transforms.ts';
