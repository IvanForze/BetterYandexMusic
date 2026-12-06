import type { CleanupFn } from '@bym/types';
import { YM_SELECTORS } from '@bym/ym-bridge';
import {
  normalizeWheelItem,
  saveCachedWheelItems,
  vibePopoverAnchorSignal,
  wheelItemsSignal,
} from './state.ts';
import type { WheelItem } from './types.ts';

type UnknownRecord = Record<string, unknown>;

interface SwiperLike {
  slideToLoop?: (index: number, speed?: number) => void;
  update?: () => void;
}

interface PatchedXhr extends XMLHttpRequest {
  __bymVibeUrl?: string;
}

/**
 * Inspects a `/wheel/new` API payload and caches normalized wave items.
 */
export function inspectWheelResponse(url: string, data: unknown): WheelItem[] | null {
  if (!url || (!url.includes('/wheel/new') && !url.includes('wheel/new'))) {
    return null;
  }
  const rec = data as { items?: unknown[] } | null;
  if (!rec?.items || !Array.isArray(rec.items) || rec.items.length === 0) {
    return null;
  }
  const normalized = rec.items.map((item, idx) =>
    normalizeWheelItem((item as Record<string, unknown>) ?? {}, idx),
  );
  saveCachedWheelItems(normalized);
  return normalized;
}

/**
 * Wraps `window.fetch` and `XMLHttpRequest` to capture `/wheel/new` responses,
 * cleanly restoring originals on dispose.
 */
export function installWheelNetworkInterceptor(): CleanupFn {
  const originalFetch = window.fetch;

  window.fetch = function patchedWheelFetch(
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    const promise = originalFetch.call(this, input, init);
    try {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input instanceof Request
              ? input.url
              : '';
      if (url.includes('wheel/new')) {
        promise
          .then(async (response) => {
            try {
              const json = await response.clone().json();
              inspectWheelResponse(url, json);
            } catch {
              // Ignore non-JSON responses
            }
          })
          .catch(() => {});
      }
    } catch {
      // Never block host fetch
    }
    return promise;
  };

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  let xhrPatched = false;

  try {
    XMLHttpRequest.prototype.open = function patchedWheelOpen(
      this: PatchedXhr,
      method: string,
      url: string | URL,
      async?: boolean,
      username?: string | null,
      password?: string | null,
    ): void {
      this.__bymVibeUrl = typeof url === 'string' ? url : url.href;
      origOpen.call(this, method, url, async ?? true, username ?? null, password ?? null);
    };

    XMLHttpRequest.prototype.send = function patchedWheelSend(
      this: PatchedXhr,
      body?: Document | XMLHttpRequestBodyInit | null,
    ): void {
      const url = this.__bymVibeUrl;
      if (url?.includes('/wheel/new')) {
        this.addEventListener('load', () => {
          try {
            const parsed = JSON.parse(this.responseText) as unknown;
            inspectWheelResponse(url, parsed);
          } catch {
            // Ignore malformed JSON
          }
        });
      }
      origSend.call(this, body);
    };
    xhrPatched = true;
  } catch {
    xhrPatched = false;
  }

  return () => {
    window.fetch = originalFetch;
    if (xhrPatched) {
      XMLHttpRequest.prototype.open = origOpen;
      XMLHttpRequest.prototype.send = origSend;
    }
  };
}

/**
 * Fallback DOM parser when `/wheel/new` hasn't been intercepted yet.
 */
export function getWheelItemsFromDom(): WheelItem[] {
  const slides = document.querySelectorAll(YM_SELECTORS.vibeWheelSlide);
  if (slides.length === 0) return [];

  const items: WheelItem[] = [];
  slides.forEach((slide, idx) => {
    const titleEl = slide.querySelector(YM_SELECTORS.vibeWheelSlideTitle);
    const title = titleEl?.textContent?.trim() ?? '';
    if (!title) return;

    const imgEl = slide.querySelector<HTMLImageElement>('img');
    const coverUrl = imgEl?.src ?? '';
    const ariaLabel =
      slide.getAttribute('aria-label') ??
      slide.closest('[aria-label]')?.getAttribute('aria-label') ??
      '';

    let category: WheelItem['category'] = 'other';
    if (ariaLabel.includes('настроению')) category = 'mood';
    else if (ariaLabel.includes('жанру')) category = 'genre';
    else if (ariaLabel.includes('артиста')) category = 'artist';
    else if (ariaLabel.includes('характеру')) category = 'character';
    else if (title.includes('привычному')) category = 'main';

    const rawIndex =
      slide.getAttribute('data-swiper-slide-index') ??
      slide.closest('[data-swiper-slide-index]')?.getAttribute('data-swiper-slide-index');
    const parsedIdx =
      rawIndex !== null && rawIndex !== undefined ? Number.parseInt(rawIndex, 10) : idx;

    items.push({
      id: `dom-${idx}`,
      index: Number.isFinite(parsedIdx) ? parsedIdx : idx,
      name: title,
      description: ariaLabel || 'Моя волна',
      category,
      color: '#ffdb4d',
      coverUrl,
      seeds: [],
    });
  });

  return items;
}

export function getAllVibeWheelItems(): WheelItem[] {
  if (wheelItemsSignal.value.length > 0) {
    return wheelItemsSignal.value;
  }
  return getWheelItemsFromDom();
}

export function getSwiperInstance(): SwiperLike | null {
  const swiperEl = document.querySelector<HTMLElement>(
    '[class*="WheelDesktop_root"] .swiper, [class*="WheelDesktop_root"] [class*="swiper"], [class*="WheelDesktop_swiper"], [class*="WheelDesktop_root"]',
  );
  if (!swiperEl) return null;

  const direct = (swiperEl as unknown as { swiper?: SwiperLike }).swiper;
  if (direct) return direct;

  const inner = swiperEl.querySelector<HTMLElement>('.swiper, [class*="swiper"]');
  const innerSwiper = (inner as unknown as { swiper?: SwiperLike } | null)?.swiper;
  if (innerSwiper) return innerSwiper;

  const rec = swiperEl as unknown as UnknownRecord;
  for (const key of Object.keys(rec)) {
    if (!key.startsWith('__reactFiber$')) continue;
    let fiber = rec[key] as UnknownRecord | null | undefined;
    let depth = 0;
    while (fiber && depth < 25) {
      const props = fiber.memoizedProps as UnknownRecord | undefined;
      if (props?.swiper) return props.swiper as SwiperLike;

      let state = fiber.memoizedState as UnknownRecord | null | undefined;
      while (state) {
        const ms = state.memoizedState as UnknownRecord | undefined;
        if (ms?.swiper) return ms.swiper as SwiperLike;
        if (typeof ms?.slideToLoop === 'function') return ms as unknown as SwiperLike;
        state = state.next as UnknownRecord | null | undefined;
      }
      fiber = fiber.return as UnknownRecord | null | undefined;
      depth++;
    }
  }

  return null;
}

export function triggerWheelFiberSelect(item: WheelItem): boolean {
  const wheelRoot = document.querySelector(YM_SELECTORS.vibeWheelRoot);
  if (!wheelRoot) return false;

  const rec = wheelRoot as unknown as UnknownRecord;
  for (const key of Object.keys(rec)) {
    if (!key.startsWith('__reactFiber$')) continue;
    let fiber = rec[key] as UnknownRecord | null | undefined;
    let depth = 0;
    while (fiber && depth < 30) {
      const props = fiber.memoizedProps as UnknownRecord | undefined;
      if (props) {
        if (typeof props.onSelect === 'function') {
          try {
            (props.onSelect as (i: WheelItem) => void)(item);
            return true;
          } catch {
            // Continue searching
          }
        }
        if (typeof props.onItemClick === 'function') {
          try {
            (props.onItemClick as (i: WheelItem) => void)(item);
            return true;
          } catch {
            // Continue
          }
        }
        if (typeof props.playWave === 'function') {
          try {
            (props.playWave as (i: WheelItem) => void)(item);
            return true;
          } catch {
            // Continue
          }
        }
        const store = props.wheelStore as UnknownRecord | undefined;
        if (typeof store?.selectItem === 'function') {
          try {
            (store.selectItem as (i: WheelItem) => void)(item);
            return true;
          } catch {
            // Continue
          }
        }
      }
      fiber = fiber.return as UnknownRecord | null | undefined;
      depth++;
    }
  }
  return false;
}

/**
 * Activates a selected Vibe wave item via Swiper slide navigation + native slide click / React Fiber fallback.
 */
export function activateVibeItem(item: WheelItem): void {
  vibePopoverAnchorSignal.value = null;

  const swiper = getSwiperInstance();
  if (swiper && typeof swiper.slideToLoop === 'function') {
    try {
      swiper.slideToLoop(item.index, 0);
      swiper.update?.();
    } catch {
      // Ignore Swiper errors
    }
  }

  window.setTimeout(() => {
    let targetSlide: Element | null = document.querySelector(
      `[class*="WheelDesktop_slide"][data-swiper-slide-index="${item.index}"]`,
    );

    if (!targetSlide) {
      targetSlide = document.querySelector(
        '.swiper-slide-active, [class*="WheelDesktop_activeSlide"]',
      );
    }

    if (!targetSlide) {
      const allSlides = document.querySelectorAll('[class*="WheelDesktop_slide"]');
      for (const slide of allSlides) {
        const titleEl = slide.querySelector(YM_SELECTORS.vibeWheelSlideTitle);
        if (titleEl?.textContent?.trim().toLowerCase() === item.name.toLowerCase()) {
          targetSlide = slide;
          break;
        }
      }
    }

    if (targetSlide) {
      let triggered = false;
      const rec = targetSlide as unknown as UnknownRecord;
      for (const key of Object.keys(rec)) {
        if (!key.startsWith('__reactProps$')) continue;
        const props = rec[key] as UnknownRecord | undefined;
        if (typeof props?.onClick === 'function') {
          try {
            (props.onClick as (ev: unknown) => void)({
              stopPropagation: () => {},
              preventDefault: () => {},
              target: targetSlide,
            });
            triggered = true;
          } catch {
            // Fall through to DOM click
          }
        }
      }

      if (!triggered) {
        const clickable =
          targetSlide.querySelector<HTMLElement>(
            'button[aria-label*="Воспроизведение"], [class*="PlayButtonWithCover_playButton"], button, [role="button"]',
          ) ?? (targetSlide as HTMLElement);
        try {
          clickable.click();
        } catch {
          clickable.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        }
      }
    } else {
      triggerWheelFiberSelect(item);
    }
  }, 45);
}
