import type { CleanupFn } from '@bym/types';
import { type ComponentChild, render } from 'preact';

export function mountPreact(
  containerId: string,
  node: ComponentChild,
  parent: Element = document.body,
): CleanupFn {
  let container = document.getElementById(containerId);
  if (!container) {
    container = document.createElement('div');
    container.id = containerId;
    parent.appendChild(container);
  }
  render(node, container);

  return () => {
    const current = document.getElementById(containerId);
    if (current) {
      render(null, current);
      current.remove();
    }
  };
}
