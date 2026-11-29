let modulePromise = null;
const loadOrderModule = () => (modulePromise ??= import('./order-ui.js?v=colors-sync-20261128'));

if (typeof window !== 'undefined') window.__xlOrderTriggerBound = true;
if (typeof document !== 'undefined') {
  const triggerSel = '[data-order-id], [data-order-visit], [data-advice]';
  document.addEventListener('pointerenter', event => {
    if (event.target?.closest?.(triggerSel)) loadOrderModule().catch(() => {});
  }, { capture: true, passive: true, once: true });

  document.addEventListener('click', async event => {
    const trigger = event.target?.closest?.(triggerSel);
    if (!trigger) return;
    event.preventDefault();
    try {
      const { openOrder } = await loadOrderModule();
      const mode = trigger.hasAttribute('data-order-visit')
        ? 'visit'
        : trigger.hasAttribute('data-advice')
          ? 'fit'
          : 'availability';
      openOrder(trigger.dataset.orderId, mode, trigger.dataset.productCode || '', {
        color: trigger.dataset.selectedColor || '',
        size: trigger.dataset.selectedSize || '',
      });
    } catch {
      window.open('https://wa.me/51930527248', '_blank', 'noopener,noreferrer');
    }
  });
}
