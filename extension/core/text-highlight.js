// Loaded as a module by Studio and as a packaged script in the isolated page world.
(() => {
  const name = 'appearance-studio-text';

  function mount(element, highlightName = name) {
    const registry = globalThis.CSS?.highlights;
    if (!registry || typeof globalThis.Highlight !== 'function' || !element?.isConnected) return null;

    const range = element.ownerDocument.createRange();
    // The boundaries surround the element, so content appended inside it stays covered.
    range.selectNode(element);
    const highlight = new Highlight(range);
    registry.set(highlightName, highlight);
    return () => {
      if (registry.get(highlightName) === highlight) registry.delete(highlightName);
    };
  }

  globalThis[Symbol.for('appearance-studio.text-highlight')] = { name, mount };
})();
