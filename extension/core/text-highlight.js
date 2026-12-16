// Loaded as a module by the Dashboard and as a packaged script in the isolated page world.
(() => {
  const name = 'appearance-studio-text';
  const hostAttribute = 'data-as-text-host';
  const relativeAttribute = 'data-as-text-relative';
  const contrastAttribute = 'data-as-text-contrast';
  const excludedText = 'input,textarea,select,img,picture,svg,video,audio,canvas,iframe,object,embed,[role="img"],[aria-hidden="true"],[contenteditable]:not([contenteditable="false"])';
  const layerSelector = 'as-text-backing[aria-hidden="true"]';

  function isBacking(node) {
    return node.nodeType === Node.ELEMENT_NODE && Boolean(node.closest(layerSelector));
  }

  function removeHost(host, layer) {
    layer.remove();
    host.removeAttribute(hostAttribute);
    host.removeAttribute(relativeAttribute);
  }

  function clearOrphans(document) {
    for (const layer of document.querySelectorAll(layerSelector)) removeHost(layer.parentElement, layer);
    for (const node of document.querySelectorAll(`[${hostAttribute}],[${contrastAttribute}]`)) {
      node.removeAttribute(hostAttribute);
      node.removeAttribute(relativeAttribute);
      node.removeAttribute(contrastAttribute);
    }
    globalThis.CSS?.highlights?.delete(name);
    globalThis.CSS?.highlights?.delete(`${name}-ink`);
  }

  function backingHost(parent, root, styleFor, highlightName) {
    if (styleFor(parent).getPropertyValue('--as-text-box-effect').trim() !== highlightName) return null;
    for (let host = parent; host && root.contains(host); host = host.parentElement) {
      if (!(host instanceof HTMLElement) || host.matches('body,summary,details,tr,thead,tbody,tfoot,table')) return null;
      const style = styleFor(host);
      if (style.visibility !== 'visible' || style.display === 'none') return null;
      if (style.display === 'inline' || style.display === 'contents') {
        if (style.backgroundImage !== 'none' || (parseColor(style.backgroundColor)?.[3] ?? 0) > 0) return null;
        continue;
      }
      if (style.getPropertyValue('--as-text-box-effect').trim() !== highlightName) return null;
      return host;
    }
    return null;
  }

  function canAnchor(host, styleFor) {
    // A new containing block must not move the site's positioned controls.
    const descendants = host.querySelectorAll('*');
    if (descendants.length > 64) return false;
    for (const node of descendants) {
      if (!isBacking(node) && ['absolute', 'fixed'].includes(styleFor(node).position)) return false;
    }
    return ['::before', '::after'].every(pseudo => {
      const style = getComputedStyle(host, pseudo);
      return ['none', 'normal'].includes(style.content) || style.position !== 'absolute';
    });
  }

  function lineRects(ranges) {
    const rects = ranges.flatMap(range => Array.from(range.getClientRects()))
      .filter(rect => rect.width > 0 && rect.height > 0)
      .sort((a, b) => a.top - b.top || a.left - b.left);
    const lines = [];
    for (const { top, right, bottom, left } of rects) {
      const last = lines.at(-1);
      if (last && Math.abs(last.top - top) < 1 && Math.abs(last.bottom - bottom) < 1 && left <= last.right + 1) {
        last.right = Math.max(last.right, right);
      } else lines.push({ top, right, bottom, left });
    }
    return lines;
  }

  function paintLines(document, host, layer, lines, origin, bounds) {
    const xScale = host.offsetWidth && bounds.width ? bounds.width / host.offsetWidth : 1;
    const yScale = host.offsetHeight && bounds.height ? bounds.height / host.offsetHeight : 1;
    while (layer.children.length > lines.length) layer.lastElementChild.remove();
    for (const [index, rect] of lines.entries()) {
      const box = layer.children[index] ?? layer.appendChild(document.createElement('as-text-line'));
      const geometry = [
        ['left', (rect.left - origin.left) / xScale], ['top', (rect.top - origin.top) / yScale],
        ['width', (rect.right - rect.left) / xScale], ['height', (rect.bottom - rect.top) / yScale],
      ];
      for (const [property, value] of geometry) {
        const next = `${value.toFixed(2)}px`;
        if (box.style.getPropertyValue(property) !== next) box.style.setProperty(property, next, 'important');
      }
    }
  }

  function parseColor(value) {
    const color = value.trim();
    if (/^#[\da-f]{6}$/i.test(color)) return [...color.slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255), 1];
    if (!/^(?:rgba?\(|color\(srgb )/.test(color)) return null;
    const channels = color.match(/(?:\d*\.)?\d+%?/g);
    if (!channels || channels.length < 3) return null;
    const scale = color.startsWith('rgb') ? 255 : 1;
    const component = (channel, denominator) => Math.min(1, parseFloat(channel) / (channel.endsWith('%') ? 100 : denominator));
    return [...channels.slice(0, 3).map(channel => component(channel, scale)), component(channels[3] ?? '1', 1)];
  }

  function luminance(color) {
    const [r, g, b] = color.map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * b;
  }

  function backdrop(element, styleFor, canvas, cached) {
    if (!element) return canvas;
    if (cached.has(element)) return cached.get(element);
    const color = parseColor(styleFor(element).backgroundColor);
    let result = color?.slice(0, 3);
    if (color?.[3] !== 1) {
      const under = backdrop(element.parentElement, styleFor, canvas, cached);
      result = color?.[3] ? under.map((value, index) => (1 - color[3]) * value + color[3] * color[index]) : under;
    }
    cached.set(element, result);
    return result;
  }

  function markDarkInk(parents, styleFor, root, marked) {
    const palette = styleFor(root);
    const canvas = parseColor(palette.getPropertyValue('--as-background'))?.slice(0, 3) ?? [0, 0, 0];
    const ink = parseColor(palette.getPropertyValue('--as-text')) ?? [1, 1, 1];
    const contrast = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    const themeInk = luminance(ink);
    const surfaces = new Map();
    const corrections = [];
    for (const parent of parents) {
      const style = styleFor(parent);
      if (style.getPropertyValue('--as-text-effect').trim()) continue;
      const fill = parseColor(style.webkitTextFillColor || style.color);
      if (!fill || luminance(fill) > .22) continue;
      const surface = luminance(backdrop(parent, styleFor, canvas, surfaces));
      if (surface > .24 || contrast(luminance(fill), surface) >= 4.5) continue;
      const value = contrast(themeInk, surface) >= 4.5 ? 'theme' : 'light';
      corrections.push([parent, value]);
    }
    for (const [parent, value] of corrections) {
      marked.add(parent);
      parent.setAttribute(contrastAttribute, value);
    }
  }

  function mount(root, highlightName = name, { backing = true, boxes = false, contrast = false } = {}) {
    const document = root.ownerDocument;
    const window = document.defaultView;
    const registry = backing && typeof globalThis.Highlight === 'function' ? globalThis.CSS?.highlights : null;
    if (!root.isConnected || (!registry && !boxes && !contrast)) return null;

    const fillHighlight = registry ? new Highlight() : null;
    const inkHighlight = registry && boxes ? new Highlight() : null;
    const inkName = `${highlightName}-ink`;
    if (fillHighlight) registry.set(highlightName, fillHighlight);
    if (inkHighlight) registry.set(inkName, inkHighlight);
    const layers = new Map();
    const corrected = new Set();
    const ignored = `${excludedText},script,style,template,noscript,as-text-backing${highlightName === name ? ',[data-as-text-preview]' : ''}`;
    let timer;

    function paint() {
      timer = undefined;
      if (!root.isConnected) return;
      const styles = new Map();
      const styleFor = element => {
        if (!styles.has(element)) styles.set(element, window.getComputedStyle(element));
        return styles.get(element);
      };
      const flat = [];
      const groups = new Map();
      const parents = new Set();
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, node => {
        if (node.nodeType === Node.TEXT_NODE) return node.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        return node.matches(ignored) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      });
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (contrast) parents.add(node.parentElement);
        if (!fillHighlight && !boxes) continue;
        const range = document.createRange();
        // Ranges never select an element, so the browser cannot paint over replaced content.
        range.selectNodeContents(node);
        const host = boxes ? backingHost(node.parentElement, root, styleFor, highlightName) : null;
        if (!host) flat.push(range);
        else {
          if (!groups.has(host)) groups.set(host, []);
          groups.get(host).push(range);
        }
      }

      const decorated = new Map();
      for (const [host, ranges] of groups) {
        const bounds = host.getBoundingClientRect();
        const visible = bounds.bottom > -window.innerHeight && bounds.top < 2 * window.innerHeight;
        const relative = styleFor(host).position === 'static';
        if (visible && (!relative || canAnchor(host, styleFor))) {
          const lines = lineRects(ranges);
          if (lines.length) decorated.set(host, { lines, ranges, relative, bounds });
          else for (const range of ranges) flat.push(range);
        } else for (const range of ranges) flat.push(range);
      }
      for (const [host, layer] of layers) {
        if (decorated.has(host) && layer.parentNode === host) continue;
        removeHost(host, layer);
        layers.delete(host);
      }
      for (const [host, { relative }] of decorated) {
        if (layers.has(host)) continue;
        const layer = document.createElement('as-text-backing');
        layer.inert = true;
        layer.setAttribute('aria-hidden', 'true');
        host.setAttribute(hostAttribute, highlightName);
        host.toggleAttribute(relativeAttribute, relative);
        host.append(layer);
        layers.set(host, layer);
      }
      fillHighlight?.clear();
      inkHighlight?.clear();
      for (const range of flat) fillHighlight?.add(range);
      const origins = new Map([...decorated.keys()].map(host => [host, layers.get(host).getBoundingClientRect()]));
      for (const [host, { lines, ranges, bounds }] of decorated) {
        paintLines(document, host, layers.get(host), lines, origins.get(host), bounds);
        for (const range of ranges) inkHighlight?.add(range);
      }
      if (contrast) {
        for (const parent of corrected) parent.removeAttribute(contrastAttribute);
        corrected.clear();
        markDarkInk(parents, styleFor, root, corrected);
      }
    }

    const schedule = () => {
      if (timer === undefined) timer = setTimeout(paint, 70);
    };
    const observer = new MutationObserver(records => {
      if (records.some(record => !isBacking(record.target) && (record.type !== 'childList'
        || [...record.addedNodes, ...record.removedNodes].some(node => !isBacking(node))))) schedule();
    });
    const attributes = ['aria-hidden', 'hidden', 'contenteditable', 'role'];
    if (boxes || contrast) attributes.push('class', 'style', 'open', 'data-as-page-canvas', 'data-as-found-surface');
    observer.observe(root, {
      childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: attributes,
    });
    const resize = boxes ? new ResizeObserver(schedule) : null;
    resize?.observe(root);
    if (boxes) {
      window.addEventListener('resize', schedule);
      document.addEventListener('scroll', schedule, { capture: true, passive: true });
      document.fonts?.addEventListener('loadingdone', schedule);
    }
    paint();

    return () => {
      observer.disconnect();
      resize?.disconnect();
      clearTimeout(timer);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('scroll', schedule, true);
      document.fonts?.removeEventListener('loadingdone', schedule);
      if (fillHighlight && registry.get(highlightName) === fillHighlight) registry.delete(highlightName);
      if (inkHighlight && registry.get(inkName) === inkHighlight) registry.delete(inkName);
      for (const [host, layer] of layers) removeHost(host, layer);
      for (const parent of corrected) parent.removeAttribute(contrastAttribute);
    };
  }

  globalThis[Symbol.for('appearance-studio.text-highlight')] = { name, excludedText, mount, isBacking, clearOrphans };
})();
