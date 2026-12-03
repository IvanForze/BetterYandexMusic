import type { CleanupFn, NavbarItemDefinition } from '@bym/types';
import { type DomObserver, YM_SELECTORS } from '@bym/ym-bridge';
import { render } from 'preact';

const ITEM_PREFIX = 'bym-nav-slot-';
const INJECTED_CLASS = 'bym-navbar-item-injected';

interface NativeItemTemplate {
  liClass: string;
  linkClass: string;
  iconWrapperClass: string;
  textWrapperClass: string;
  textSpanClass: string;
  isCollapsed: boolean;
  signature: string;
}

function inspectNativeTemplate(container: Element): NativeItemTemplate | null {
  const refLi = container.querySelector<HTMLLIElement>(`li:not(.${INJECTED_CLASS})`);
  if (!refLi) return null;

  const refLink = refLi.querySelector<HTMLAnchorElement>('a');
  const refIconWrapper = refLink?.querySelector<HTMLDivElement>('div:first-child') ?? null;
  const refTextSpan = refLink?.querySelector<HTMLSpanElement>('span') ?? null;
  const refTextWrapper = refTextSpan?.parentElement ?? null;

  const spanClasses = refTextSpan ? Array.from(refTextSpan.classList) : [];
  const hasCollapsedClass = spanClasses.some(
    (c) => c.includes('title_collapsed') || c.includes('_title_collapsed'),
  );
  const rectWidth = container.getBoundingClientRect().width;
  const isCollapsed = hasCollapsedClass || (rectWidth > 0 && rectWidth < 110);

  const liClass = refLi.className;
  const linkClass = refLink?.className ?? 'bym-navbar-link-fallback';
  const iconWrapperClass = refIconWrapper?.className ?? '';
  const textWrapperClass = refTextWrapper?.className ?? '';
  const textSpanClass = refTextSpan?.className ?? '';
  const signature = `${liClass}|${linkClass}|${iconWrapperClass}|${textWrapperClass}|${textSpanClass}|${isCollapsed}`;

  return {
    liClass,
    linkClass,
    iconWrapperClass,
    textWrapperClass,
    textSpanClass,
    isCollapsed,
    signature,
  };
}

/**
 * Renders registered feature buttons cleanly into Yandex Music's left navigation bar,
 * cloning native Yandex Music item classes so injected items match 1:1 in both
 * expanded/collapsed and light/dark/custom themes.
 */
export class NavbarManager {
  private items = new Map<string, NavbarItemDefinition>();
  private renderedSignatures = new Map<string, string>();
  private currentContainer: Element | null = null;
  private stopObserving: CleanupFn | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private attrObserver: MutationObserver | null = null;
  private rafId: number | null = null;

  constructor(private readonly dom: DomObserver) {}

  start(): void {
    if (this.stopObserving) return;
    this.stopObserving = this.dom.onElement(YM_SELECTORS.navbarNavigationGroup, (container) => {
      this.attachContainer(container);
      this.scheduleSync();
    });
  }

  stop(): void {
    this.stopObserving?.();
    this.stopObserving = null;
    this.detachContainerObservers();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const id of this.items.keys()) {
      this.unmountItem(id);
    }
    this.items.clear();
    this.renderedSignatures.clear();
    this.currentContainer = null;
  }

  register(item: NavbarItemDefinition): CleanupFn {
    this.items.set(item.id, item);
    this.renderedSignatures.delete(item.id);
    this.scheduleSync();
    return () => {
      this.items.delete(item.id);
      this.renderedSignatures.delete(item.id);
      this.unmountItem(item.id);
    };
  }

  private scheduleSync(): void {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.syncAll();
    });
  }

  private attachContainer(container: Element): void {
    if (this.currentContainer === container) return;
    this.detachContainerObservers();
    this.currentContainer = container;
    this.renderedSignatures.clear();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.scheduleSync());
      this.resizeObserver.observe(container);
    }

    this.attrObserver = new MutationObserver((records) => {
      // Ignore mutations inside our own injected items to prevent feedback loops
      const hasNativeChange = records.some((record) => {
        const target = record.target;
        if (!(target instanceof Element)) return false;
        return !target.closest(`.${INJECTED_CLASS}`);
      });
      if (hasNativeChange) {
        this.scheduleSync();
      }
    });
    this.attrObserver.observe(container, {
      attributes: true,
      attributeFilter: ['class'],
      subtree: true,
    });
  }

  private detachContainerObservers(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.attrObserver?.disconnect();
    this.attrObserver = null;
  }

  private syncAll(): void {
    const container =
      this.currentContainer && document.contains(this.currentContainer)
        ? this.currentContainer
        : document.querySelector(YM_SELECTORS.navbarNavigationGroup);

    if (!container) return;
    if (container !== this.currentContainer) {
      this.attachContainer(container);
    }

    const template = inspectNativeTemplate(container);
    const signature = template?.signature ?? 'fallback';
    const sorted = [...this.items.values()].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));

    for (const item of sorted) {
      const slotId = `${ITEM_PREFIX}${item.id}`;
      let li = container.querySelector<HTMLLIElement>(`#${CSS.escape(slotId)}`);
      const isNew = !li;

      if (!li) {
        li = document.createElement('li');
        li.id = slotId;
        container.appendChild(li);
      }

      if (!isNew && this.renderedSignatures.get(item.id) === signature) {
        continue;
      }

      const nextTitle = item.title ?? item.label;
      if (li.title !== nextTitle) {
        li.title = nextTitle;
      }

      const baseLiClass = template?.liClass ?? '';
      const collapsedClass = template?.isCollapsed ? ' bym-collapsed' : '';
      const nextLiClass = `${baseLiClass} ${INJECTED_CLASS}${collapsedClass}`.trim();
      if (li.className !== nextLiClass) {
        li.className = nextLiClass;
      }

      const anchorEl = li;
      render(
        <button
          type="button"
          class={`${template?.linkClass ?? 'bym-navbar-link-fallback'} bym-navbar-btn`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            item.onClick(anchorEl);
          }}
        >
          <div class={template?.iconWrapperClass ?? ''} style={{ position: 'relative' }}>
            {item.renderIcon()}
          </div>
          <div class={`${template?.textWrapperClass ?? ''} bym-navbar-text`.trim()}>
            <span
              class={template?.textSpanClass ?? ''}
              title={nextTitle}
              style={{ WebkitLineClamp: 1 }}
            >
              {item.renderLabel ? item.renderLabel() : item.label}
            </span>
          </div>
        </button>,
        li,
      );

      this.renderedSignatures.set(item.id, signature);
    }
  }

  private unmountItem(id: string): void {
    const slot = document.getElementById(`${ITEM_PREFIX}${id}`);
    if (slot) {
      render(null, slot);
      slot.remove();
    }
  }
}
