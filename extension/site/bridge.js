// Isolated, top-frame bridge. Runs only after a matching granted host is found.
(() => {
  const key = Symbol.for('appearance-studio.site-bridge');
  if (globalThis[key]) return;

  const api = globalThis.browser ?? globalThis.chrome;
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  const assetPattern = /^data:image\/(?:png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/;
  const stylesheetAttribute = 'data-as-website-style';
  const stylesheetMarker = ':not(*) { --as-website-style: 1; }';
  const textureAttribute = 'data-as-website-texture';
  const pageDiscovery = globalThis[Symbol.for('appearance-studio.page-discovery')]();
  const textHighlight = globalThis[Symbol.for('appearance-studio.text-highlight')];
  const bookmark = { href: location.href };
  const textureHosts = new Map();
  let styles = [];
  let styleNodes = [];
  let lastCss = null;
  let textureSelector = '';
  let pageLayout = null;
  let textEffects = null;
  let highlightedBody = null;
  let clearHighlight;
  let layoutTimer;
  let background;
  let slideshow;
  let refreshTimer;
  let previewExpiry;
  let picker;

  const layoutObserver = new MutationObserver(records => {
    if (pageLayout) {
      for (const record of records) {
        if (record.type === 'attributes' && !textHighlight.isBacking(record.target)) pageDiscovery.invalidate(record.target);
      }
    }
    if ((textEffects && highlightedBody !== document.body) || (background && !background.isConnected)
      || records.some(record => !background?.contains(record.target) && !textHighlight.isBacking(record.target)
        && (record.type === 'attributes'
      || [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === Node.ELEMENT_NODE
        && !textHighlight.isBacking(node) && !node.matches('as-website-texture, [data-as-background]'))))) scheduleLayout();
  });

  function send(action, fields) {
    return api.runtime.sendMessage({ channel: 'as-page', action, dark: scheme.matches, ...fields });
  }

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(async () => {
      try {
        const result = await send('synchronize');
        if (!result?.ok) {
          clearSheets();
          stopBackground();
        }
      } catch {
        dispose();
      }
    }, 20);
  }

  function navigationChanged() {
    if (bookmark.href === location.href) return;
    bookmark.href = location.href;
    scheduleRefresh();
  }

  function isStudioSheet(sheet) {
    try {
      const rules = sheet.cssRules;
      const marker = rules[rules.length - 1];
      if (marker?.selectorText === ':not(*)' && marker.style.getPropertyValue('--as-website-style') === '1') return true;

      // Older versions emitted up to two font rules before the theme or element overrides.
      const first = [rules[0], rules[1], rules[2]].find(rule => rule?.selectorText);
      if (first?.selectorText === 'html') {
        return ['--as-accent', '--as-panel-ink', '--as-font', '--as-padding']
          .every(name => first.style.getPropertyPriority(name) === 'important');
      }
      return first?.selectorText?.startsWith(':is(') && ['--as-radius', '--as-surface', '--as-surface-fill', '--as-surface-ink']
        .every(name => first.style.getPropertyPriority(name) === 'important');
    } catch {
      return false;
    }
  }

  function removeOrphanedAppearance() {
    // CSS and DOM nodes outlive the isolated script when the extension reloads.
    const sheets = document.adoptedStyleSheets;
    textHighlight.clearOrphans(document);
    if (sheets?.length) {
      const remaining = sheets.filter(sheet => !isStudioSheet(sheet));
      if (remaining.length !== sheets.length) document.adoptedStyleSheets = remaining;
    }
    for (const node of document.querySelectorAll('html > style')) {
      if (node.hasAttribute(stylesheetAttribute) || (node.sheet && isStudioSheet(node.sheet))) node.remove();
    }
    for (const layer of document.querySelectorAll('body > [data-as-background="website"][inert][aria-hidden="true"]')) {
      layer.remove();
    }
    for (const host of document.querySelectorAll(`[${textureAttribute}]`)) host.removeAttribute(textureAttribute);
    for (const layer of document.querySelectorAll('as-website-texture[inert][aria-hidden="true"]')) layer.remove();
    for (const element of document.querySelectorAll('[data-as-page-canvas], [data-as-found-surface]')) {
      element.removeAttribute('data-as-page-canvas');
      element.removeAttribute('data-as-found-surface');
    }
  }

  function chooseSheets(css, customCss) {
    if (lastCss?.css === css && lastCss.customCss === customCss
      && styles.every(sheet => document.adoptedStyleSheets.includes(sheet))
      && styleNodes.every(node => node.isConnected)) return false;
    const inputs = [css, customCss].filter(Boolean);
    try {
      const next = inputs.map(text => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(text);
        sheet.insertRule(stylesheetMarker, sheet.cssRules.length);
        return sheet;
      });
      const current = document.adoptedStyleSheets.filter(sheet => !styles.includes(sheet));
      document.adoptedStyleSheets = [...current, ...next];
      styles = next;
      for (const node of styleNodes) node.remove();
      styleNodes = [];
    } catch (error) {
      // Some browsers reject adopting a stylesheet from the isolated realm.
      // A regular stylesheet stays removable even after host access is revoked.
      const next = inputs.map(text => {
        const node = document.createElement('style');
        node.setAttribute(stylesheetAttribute, '');
        node.textContent = text;
        return node;
      });
      document.documentElement.append(...next);
      if (next.some(node => !node.sheet)) {
        for (const node of next) node.remove();
        throw new Error(`This page did not allow the stylesheet. (${error.name})`);
      }
      clearSheets();
      styleNodes = next;
    }
    lastCss = { css, customCss };
    return true;
  }

  function clearSheets() {
    clearLayout();
    if (styles.length) {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => !styles.includes(sheet));
      styles = [];
    }
    for (const node of styleNodes) node.remove();
    styleNodes = [];
    lastCss = null;
  }

  function availableTextureSlot(element) {
    if (!(element instanceof HTMLElement)
      || element.matches('html, body, img, input, textarea, select, iframe, video, canvas, object, embed, progress, meter, hr, br')) return null;
    const style = getComputedStyle(element);
    if (['none', 'contents', 'inline'].includes(style.display)
      || style.getPropertyValue('--as-site-texture').trim() !== '1') return null;

    const before = getComputedStyle(element, '::before');
    const after = getComputedStyle(element, '::after');
    const unused = pseudo => pseudo.content === 'none' || pseudo.content === 'normal';
    const slot = unused(before) ? 'before' : unused(after) ? 'after' : 'child';
    if (style.position !== 'static') return slot;

    // A new containing block would reanchor the site's absolutely positioned content.
    if ([before, after].some(pseudo => !unused(pseudo) && pseudo.position === 'absolute')
      || [...element.children].some(child => !textHighlight.isBacking(child) && getComputedStyle(child).position === 'absolute')) return null;
    return `${slot}-static`;
  }

  function refreshTextures() {
    if (!textureSelector) return;
    const matches = new Set(document.querySelectorAll(textureSelector));
    for (const [element, layer] of textureHosts) {
      if (matches.has(element) && element.hasAttribute(textureAttribute)
        && (!layer || layer.parentElement === element)
        && getComputedStyle(element).getPropertyValue('--as-site-texture').trim() === '1') continue;
      element.removeAttribute(textureAttribute);
      layer?.remove();
      textureHosts.delete(element);
    }
    // Read the site's layout before writing any attributes that could change it.
    const layers = [];
    for (const element of matches) {
      if (textureHosts.has(element)) continue;
      const slot = availableTextureSlot(element);
      if (slot) layers.push([element, slot]);
    }
    for (const [element, slot] of layers) {
      element.setAttribute(textureAttribute, slot);
      let layer;
      if (slot.startsWith('child')) {
        layer = document.createElement('as-website-texture');
        layer.inert = true;
        layer.setAttribute('aria-hidden', 'true');
        element.append(layer);
      }
      textureHosts.set(element, layer);
    }
  }

  function clearTextures() {
    for (const [element, layer] of textureHosts) {
      element.removeAttribute(textureAttribute);
      layer?.remove();
    }
    textureHosts.clear();
    textureSelector = '';
  }

  function stopLayoutObservation() {
    layoutObserver.disconnect();
    window.removeEventListener('scroll', scheduleLayout, true);
    window.removeEventListener('resize', scheduleLayout);
    clearTimeout(layoutTimer);
    layoutTimer = undefined;
  }

  function clearLayout() {
    stopLayoutObservation();
    clearTextures();
    pageDiscovery.clear();
    pageLayout = null;
    textEffects = null;
    refreshTextHighlight();
  }

  function refreshTextHighlight(repaint = false) {
    const body = textEffects ? document.body : null;
    if (highlightedBody === body && !repaint) return;
    clearHighlight?.();
    highlightedBody = body;
    clearHighlight = body ? textHighlight.mount(body, textHighlight.name, textEffects) : null;
  }

  function refreshLayout(repaint = false) {
    if (background && !background.isConnected && document.body) document.body.prepend(background);
    if (pageLayout) pageDiscovery.refresh(pageLayout);
    refreshTextures();
    refreshTextHighlight(repaint);
  }

  function scheduleLayout() {
    const textNeedsMount = textEffects && highlightedBody !== document.body;
    if ((!pageLayout && !textureSelector && !textNeedsMount) || document.hidden || layoutTimer !== undefined) return;
    layoutTimer = setTimeout(() => {
      layoutTimer = undefined;
      if (api.runtime?.id) refreshLayout();
    }, 120);
  }

  function applyLayout(layout, selector, nextTextEffects, sheetsChanged) {
    const settingsChanged = JSON.stringify(layout) !== JSON.stringify(pageLayout);
    const textChanged = JSON.stringify(nextTextEffects) !== JSON.stringify(textEffects);
    if (!settingsChanged && selector === textureSelector && !textChanged && !sheetsChanged) return;
    stopLayoutObservation();
    clearTextures();
    if (settingsChanged) pageDiscovery.clear();
    pageLayout = layout;
    textureSelector = selector;
    textEffects = nextTextEffects;
    refreshLayout(textChanged || sheetsChanged);
    if (!layout && !selector) {
      if (textEffects) layoutObserver.observe(document.documentElement, { childList: true });
      return;
    }
    layoutObserver.observe(document.documentElement, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: layout
        ? ['class', 'id', 'role', 'data-surface', 'data-testid', 'open', 'hidden', 'inert', 'popover', 'aria-hidden', 'aria-modal', 'style']
        : ['class', 'id', 'role', 'data-surface', 'data-testid', 'open'],
    });
    if (layout) {
      window.addEventListener('scroll', scheduleLayout, { capture: true, passive: true });
      window.addEventListener('resize', scheduleLayout);
    }
  }

  function createBackground() {
    if (background?.isConnected && background.childElementCount === 2) return background;
    background?.remove();
    const layer = document.createElement('div');
    layer.dataset.asBackground = 'website';
    layer.inert = true;
    layer.setAttribute('aria-hidden', 'true');
    layer.style.setProperty('pointer-events', 'none', 'important');
    for (const number of ['0', '1']) {
      const image = document.createElement('div');
      image.dataset.asWallpaper = number;
      image.style.setProperty('pointer-events', 'none', 'important');
      layer.append(image);
    }
    document.body.prepend(layer);
    background = layer;
    return layer;
  }

  function stopSlideshow() {
    if (!slideshow) return;
    clearTimeout(slideshow.timer);
    slideshow.sequence += 1;
    slideshow = null;
  }

  function stopBackground() {
    stopSlideshow();
    background?.remove();
    background = null;
  }

  function planSlide() {
    if (!slideshow) return;
    clearTimeout(slideshow.timer);
    if (!document.hidden && slideshow.ids.length > 1) {
      slideshow.timer = setTimeout(() => changeSlide(slideshow.index + 1), slideshow.interval * 1000);
    }
  }

  async function changeSlide(index) {
    const current = slideshow;
    if (!current || document.hidden) return false;
    clearTimeout(current.timer);
    const sequence = ++current.sequence;
    const { ids } = current;
    current.index = (index + ids.length) % ids.length;
    let result;
    try {
      result = await send('slide', { id: ids[current.index] });
    } catch {
      result = null;
    }
    if (slideshow !== current || sequence !== current.sequence) return false;
    if (document.hidden || !result?.ok || !assetPattern.test(result.result ?? '')) {
      planSlide();
      return false;
    }
    const target = current.active === 0 ? 1 : 0;
    const [first, second] = background.children;
    const layers = [first, second];
    if (!background.isConnected || !first || !second) {
      scheduleRefresh();
      return false;
    }
    layers[target].style.setProperty('--as-wallpaper-url', `url("${result.result}")`, 'important');
    layers[target].style.setProperty('--as-wallpaper-opacity', '1', 'important');
    layers[current.active].style.setProperty('--as-wallpaper-opacity', '0', 'important');
    current.active = target;
    current.loaded = true;
    planSlide();
    return true;
  }

  function applyBackground(hasBackground, configuration) {
    if (!hasBackground) {
      stopBackground();
      return;
    }
    const oldBackground = background;
    const layer = createBackground();
    const configurationKey = configuration ? JSON.stringify(configuration) : null;
    if (configurationKey && oldBackground === layer && slideshow?.configurationKey === configurationKey) return;
    stopSlideshow();
    for (const child of layer.children) {
      child.style.setProperty('--as-wallpaper-url', configurationKey ? 'none' : 'initial', 'important');
      child.style.setProperty('--as-wallpaper-opacity', configurationKey ? '0' : 'initial', 'important');
    }
    if (!configurationKey) return;
    const ids = [...configuration.ids];
    if (configuration.shuffle) {
      for (let index = ids.length - 1; index > 0; index--) {
        const other = Math.floor(Math.random() * (index + 1));
        [ids[index], ids[other]] = [ids[other], ids[index]];
      }
    }
    slideshow = { ids, configurationKey, interval: configuration.interval, index: 0, active: 1, sequence: 0 };
    void changeSlide(0);
  }

  function onVisibility() {
    if (document.hidden) {
      if (slideshow) clearTimeout(slideshow.timer);
      return;
    }
    if (slideshow?.loaded) planSlide();
    else if (slideshow) void changeSlide(slideshow.index);
    scheduleLayout();
    navigationChanged();
  }

  function onPageShow(event) {
    if (event.persisted) scheduleRefresh();
  }

  function structuralSelector(element) {
    const sections = [];
    for (let current = element; current && current !== document.body; current = current.parentElement) {
      const name = current.localName;
      if (!/^[a-z][a-z0-9-]{0,39}$/.test(name) || sections.length === 19) return null;
      let position = 1;
      for (let sibling = current.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
        if (sibling.localName === name) position += 1;
        if (position > 999999) return null;
      }
      sections.unshift(`${name}:nth-of-type(${position})`);
    }
    return ['body', ...sections].join(' > ');
  }

  function renderPickerBox(box, rectangle) {
    box.style.setProperty('inset', 'auto', 'important');
    box.style.setProperty('left', `${rectangle.left}px`, 'important');
    box.style.setProperty('top', `${rectangle.top}px`, 'important');
    box.style.setProperty('width', `${rectangle.width}px`, 'important');
    box.style.setProperty('height', `${rectangle.height}px`, 'important');
  }

  function startPicker() {
    picker?.finish(null);
    return new Promise(resolve => {
      const overlay = document.createElement('div');
      overlay.setAttribute('aria-hidden', 'true');
      overlay.inert = true;
      const hint = document.createElement('div');
      hint.textContent = 'Select a website element · Esc to cancel';
      for (const [property, value] of Object.entries({
        position: 'fixed', bottom: '16px', left: '16px', display: 'block',
        padding: '8px 12px', background: '#211436', color: '#fff',
        font: '14px/1.5 system-ui', 'border-radius': '8px',
        'z-index': '2147483647', 'pointer-events': 'none',
      })) hint.style.setProperty(property, value, 'important');
      const box = document.createElement('div');
      for (const [property, value] of Object.entries({
        position: 'fixed', display: 'none', outline: '2px solid #6c45ec',
        background: 'rgb(108 69 236 / .12)', 'z-index': '2147483647',
        'pointer-events': 'none', 'box-sizing': 'border-box',
      })) box.style.setProperty(property, value, 'important');
      overlay.style.setProperty('pointer-events', 'none', 'important');
      overlay.append(hint, box);
      document.body.append(overlay);
      let frame = 0;
      let pickedSelector = null;
      let fallback;
      const timeout = setTimeout(() => finish(null), 25_000);

      function finish(selector) {
        if (picker?.finish !== finish) return;
        picker = null;
        clearTimeout(timeout);
        clearTimeout(fallback);
        cancelAnimationFrame(frame);
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerdown', down, true);
        window.removeEventListener('click', click, true);
        window.removeEventListener('keydown', keydown, true);
        overlay.remove();
        resolve(selector);
      }

      function eligible(event) {
        const element = event.target;
        return event.isTrusted && element instanceof Element && document.body.contains(element)
          && !overlay.contains(element) && !background?.contains(element);
      }

      function move(event) {
        if (!eligible(event) || frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          const rectangle = event.target.getBoundingClientRect();
          box.style.setProperty('display', rectangle.width && rectangle.height ? 'block' : 'none', 'important');
          renderPickerBox(box, rectangle);
        });
      }

      function down(event) {
        if (event.button !== 0 || !eligible(event)) return;
        const selector = structuralSelector(event.target);
        if (!selector) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        pickedSelector = selector;
        clearTimeout(fallback);
        fallback = setTimeout(() => finish(pickedSelector), 450);
      }

      function click(event) {
        if (!event.isTrusted || !pickedSelector) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        finish(pickedSelector);
      }

      function keydown(event) {
        if (!event.isTrusted || event.key !== 'Escape') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        finish(null);
      }

      picker = { finish };
      window.addEventListener('pointermove', move, { capture: true, passive: true });
      window.addEventListener('pointerdown', down, true);
      window.addEventListener('click', click, true);
      window.addEventListener('keydown', keydown, true);
    });
  }

  function apply(message) {
    if (message.url !== location.href || !document.body) return { ok: false, stale: true };
    const sheetsChanged = chooseSheets(message.css, message.customCss);
    applyBackground(message.hasBackground, message.slideshow);
    const effects = message.textEffects;
    applyLayout(message.pageLayout ?? null, message.textureSelector ?? '', effects?.backing || effects?.contrast ? effects : null, sheetsChanged);
    clearTimeout(previewExpiry);
    if (message.previewUntil) {
      previewExpiry = setTimeout(scheduleRefresh, Math.max(0, message.previewUntil - Date.now()) + 50);
    }
    return { ok: true };
  }

  function receive(message, sender, respond) {
    if (sender.id !== api.runtime.id || sender.tab || message?.channel !== 'as-bridge') return false;
    if (message.action === 'status') respond({ ok: true, dark: scheme.matches, url: location.href });
    if (message.action === 'apply') {
      try {
        respond(apply(message));
      } catch (error) {
        stopBackground();
        clearSheets();
        respond({ ok: false, error: error.message });
      }
    }
    if (message.action === 'clear') {
      dispose();
      respond({ ok: true });
    }
    if (message.action === 'pick') {
      startPicker().then(selector => respond({ ok: true, selector }));
      return true;
    }
    if (message.action === 'step' && slideshow) {
      changeSlide(slideshow.index + message.offset).then(
        result => respond({ ok: true, result }), () => respond({ ok: false }),
      );
      return true;
    }
    return false;
  }

  function dispose() {
    clearTimeout(refreshTimer);
    clearTimeout(previewExpiry);
    clearSheets();
    stopBackground();
    picker?.finish(null);
    scheme.removeEventListener('change', scheduleRefresh);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('popstate', navigationChanged);
    window.removeEventListener('hashchange', navigationChanged);
    globalThis.navigation?.removeEventListener('currententrychange', navigationChanged);
    api.runtime.onMessage.removeListener(receive);
    delete globalThis[key];
  }

  removeOrphanedAppearance();
  globalThis[key] = true;
  api.runtime.onMessage.addListener(receive);
  scheme.addEventListener('change', scheduleRefresh);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pageshow', onPageShow);
  window.addEventListener('popstate', navigationChanged);
  window.addEventListener('hashchange', navigationChanged);
  globalThis.navigation?.addEventListener('currententrychange', navigationChanged);
})();
