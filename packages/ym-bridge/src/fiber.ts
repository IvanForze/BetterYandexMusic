import type { ObservableBox, SonataCore, SonataPlayer, YmRootModel } from '@bym/types';
import { YM_SELECTORS } from './selectors.ts';

interface ReactFiberNode {
  memoizedProps?: { value?: unknown };
  child?: ReactFiberNode | null;
  sibling?: ReactFiberNode | null;
  return?: ReactFiberNode | null;
  current?: ReactFiberNode | null;
}

type ElementWithFiber = Element & Record<string, unknown>;

let cachedSonataCore: SonataCore | null = null;
let cachedRootModel: YmRootModel | null = null;

function isSonataCore(val: unknown): val is SonataCore {
  return (
    typeof val === 'object' &&
    val !== null &&
    'playbackController' in val &&
    typeof (val as SonataCore).playbackController === 'object'
  );
}

function isYmRootModel(val: unknown): val is YmRootModel {
  if (typeof val !== 'object' || val === null) return false;
  const rec = val as Record<string, unknown>;
  return Boolean(
    rec.isRootModel ||
      ('library' in rec && 'collections' in rec && 'services' in rec) ||
      'pinsCollection' in rec ||
      'likesCollection' in rec,
  );
}

function getFiberFromElement(el: Element): ReactFiberNode | null {
  const rec = el as ElementWithFiber;
  for (const key of Object.keys(rec)) {
    if (key.startsWith('__reactContainer$') || key.startsWith('__reactFiber$')) {
      const candidate = rec[key] as ReactFiberNode | null | undefined;
      if (candidate) {
        return candidate.current ?? candidate;
      }
    }
  }
  return null;
}

function findInFiberTree<T>(
  rootFiber: ReactFiberNode | null,
  predicate: (val: unknown) => val is T,
): T | null {
  if (!rootFiber) return null;
  const queue: ReactFiberNode[] = [rootFiber];
  let visited = 0;
  const MAX_NODES = 15_000;

  while (queue.length > 0 && visited < MAX_NODES) {
    const node = queue.shift();
    if (!node) continue;
    visited++;

    const value = node.memoizedProps?.value;
    if (predicate(value)) return value;

    let child = node.child;
    while (child) {
      queue.push(child);
      child = child.sibling;
    }
  }
  return null;
}

function findUpwardInFiber<T>(
  startFiber: ReactFiberNode | null,
  predicate: (val: unknown) => val is T,
): T | null {
  let fiber = startFiber;
  while (fiber) {
    const value = fiber.memoizedProps?.value;
    if (predicate(value)) return value;
    fiber = fiber.return ?? null;
  }
  return null;
}

function findRootElement(): Element | null {
  for (const selector of YM_SELECTORS.rootContainers) {
    const el = document.querySelector(selector);
    if (el) return el;
  }
  return document.body;
}

export function getSonataCore(): SonataCore | null {
  if (cachedSonataCore?.playbackController) {
    return cachedSonataCore;
  }

  const rootEl = findRootElement();
  if (rootEl) {
    const fromRoot = findInFiberTree(getFiberFromElement(rootEl), isSonataCore);
    if (fromRoot) {
      cachedSonataCore = fromRoot;
      return fromRoot;
    }
  }

  const playerEl = document.querySelector(YM_SELECTORS.playerProbe);
  if (playerEl) {
    const fromPlayer = findUpwardInFiber(getFiberFromElement(playerEl), isSonataCore);
    if (fromPlayer) {
      cachedSonataCore = fromPlayer;
      return fromPlayer;
    }
  }

  return null;
}

export function getActivePlayer(): SonataPlayer | null {
  const core = getSonataCore();
  const wrapper = core?.playbackController?.activePlayback;
  if (!wrapper) return null;
  if ('value' in wrapper) {
    return (wrapper as ObservableBox<SonataPlayer | null>).value;
  }
  return wrapper as SonataPlayer;
}

export function getRootModel(): YmRootModel | null {
  if (cachedRootModel) return cachedRootModel;

  const globalYm = (window as unknown as { __ym?: { rootModel?: unknown } }).__ym;
  if (globalYm?.rootModel && isYmRootModel(globalYm.rootModel)) {
    cachedRootModel = globalYm.rootModel;
    return cachedRootModel;
  }

  const rootEl = findRootElement();
  if (rootEl) {
    const found = findInFiberTree(getFiberFromElement(rootEl), isYmRootModel);
    if (found) {
      cachedRootModel = found;
      return found;
    }
  }
  return null;
}

export function resetFiberCache(): void {
  cachedSonataCore = null;
  cachedRootModel = null;
}
