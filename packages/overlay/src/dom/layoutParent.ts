/**
 * The element that lays `element` out: its parent, past those with no box of
 * their own (`display: contents`), whose children the next one up lays out.
 */
export function layoutParent(element: Element): Element | null {
  let parent = element.parentElement;
  while (parent && getComputedStyle(parent).display === "contents") parent = parent.parentElement;
  return parent;
}
