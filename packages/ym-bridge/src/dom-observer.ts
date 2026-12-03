import type { CleanupFn } from '@bym/types';

type ElementCallback = (el: Element) => void;
type RouteCallback = (pathname: string) => void;

interface ElementWatcher {
  selector: string;
  onMatch: ElementCallback;
  lastSeen: WeakSet<Element>;
}

/**
 * Centralized DOM & SPA route observer shared across all features.
 * Replaces scattered per-feature setInterval/MutationObserver loops.
 */
export class DomObserver {
  private observer: MutationObserver | null = null;
  private elementWatchers = new Set<ElementWatcher>();
  private routeWatchers = new Set<RouteCallback>();
  private scheduled = false;
  private lastPathname = '';
  private restoreHistory: CleanupFn | null = null;

  start(): void {
    if (this.observer) return;
    this.lastPathname = window.location.pathname;

    this.observer = new MutationObserver(() => {
      this.scheduleScan();
    });

    const target = document.documentElement ?? document.body;
    if (target) {
      this.observer.observe(target, { childList: true, subtree: true });
    }

    this.patchHistory();
    this.scheduleScan();
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.restoreHistory?.();
    this.restoreHistory = null;
  }

  /** Fires whenever an element matching `selector` appears in the DOM */
  onElement(selector: string, onMatch: ElementCallback): CleanupFn {
    const watcher: ElementWatcher = {
      selector,
      onMatch,
      lastSeen: new WeakSet(),
    };
    this.elementWatchers.add(watcher);
    this.scanWatcher(watcher);
    return () => {
      this.elementWatchers.delete(watcher);
    };
  }

  /** Fires immediately and on every SPA pathname change */
  onRouteChange(callback: RouteCallback): CleanupFn {
    this.routeWatchers.add(callback);
    callback(window.location.pathname);
    return () => {
      this.routeWatchers.delete(callback);
    };
  }

  private scheduleScan(): void {
    if (this.scheduled) return;
    this.scheduled = true;
    const run = () => {
      this.scheduled = false;
      this.checkRoute();
      for (const watcher of this.elementWatchers) {
        this.scanWatcher(watcher);
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(run);
    } else {
      queueMicrotask(run);
    }
  }

  private scanWatcher(watcher: ElementWatcher): void {
    const el = document.querySelector(watcher.selector);
    if (el && !watcher.lastSeen.has(el)) {
      watcher.lastSeen.add(el);
      try {
        watcher.onMatch(el);
      } catch (err) {
        console.error(`[BYM] DomObserver callback error for "${watcher.selector}":`, err);
      }
    }
  }

  private checkRoute(): void {
    const current = window.location.pathname;
    if (current === this.lastPathname) return;
    this.lastPathname = current;
    for (const cb of this.routeWatchers) {
      try {
        cb(current);
      } catch (err) {
        console.error('[BYM] Route watcher error:', err);
      }
    }
  }

  private patchHistory(): void {
    const origPush = history.pushState.bind(history);
    const origReplace = history.replaceState.bind(history);
    const onPop = () => this.scheduleScan();

    history.pushState = (...args) => {
      origPush(...args);
      this.scheduleScan();
    };
    history.replaceState = (...args) => {
      origReplace(...args);
      this.scheduleScan();
    };
    window.addEventListener('popstate', onPop);

    this.restoreHistory = () => {
      history.pushState = origPush;
      history.replaceState = origReplace;
      window.removeEventListener('popstate', onPop);
    };
  }
}
