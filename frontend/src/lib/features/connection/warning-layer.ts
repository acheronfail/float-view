/** Keep warnings on the dashboard; conceal them while any modal owns interaction. */
export function warningLayer(node: HTMLElement) {
  function update() {
    const blocked = [
      ...document.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"], [role="alertdialog"]'),
    ].some((el) => !el.closest('[inert]') && el.getClientRects().length > 0 && !node.contains(el));
    if (node.inert !== blocked) node.inert = blocked;
    node.style.visibility = blocked ? 'hidden' : '';
    if (node.getAttribute('aria-hidden') !== String(blocked)) node.setAttribute('aria-hidden', String(blocked));
  }
  const observer = new MutationObserver(update);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['open', 'inert', 'aria-hidden'],
  });
  update();
  return {
    destroy() {
      observer.disconnect();
    },
  };
}
