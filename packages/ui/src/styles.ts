import type { CleanupFn } from '@bym/types';
import tokensCss from './tokens.css?inline';

export function injectStyle(id: string, css: string): CleanupFn {
  let el = document.getElementById(id) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = id;
    (document.head ?? document.documentElement).appendChild(el);
  }
  el.textContent = css;

  return () => {
    const current = document.getElementById(id);
    current?.remove();
  };
}

export function injectBaseTokens(): CleanupFn {
  return injectStyle('bym-base-tokens', tokensCss);
}
