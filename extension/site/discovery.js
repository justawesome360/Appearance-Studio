// Runs in the isolated page world. Only element geometry and paint are used.
(() => {
  const canvasAttribute = 'data-as-page-canvas';
  const surfaceAttribute = 'data-as-found-surface';
  const mainRegion = 'main, [role="main"], [data-surface="canvas"]';
  const protectedRegion = 'dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"], [popover], [inert], [hidden], [aria-hidden="true"]';
  const foreground = 'a, button, input, textarea, select, label, img, picture, video, audio, canvas, svg, iframe, embed, object, [contenteditable="true"], [role="button"], [role="img"]';
  const canvasBoundary = `:is(header, footer, nav, aside, article, form, [role="banner"], [role="navigation"], [role="complementary"], [role="article"], [role="search"], [role="menu"], [role="listbox"], [role="tooltip"], ${foreground})`;
  const searchField = '[role="search"] :is(input:not([type]), input[type="text"], input[type="search"], textarea, [role="searchbox"]), input[type="search"], [role="searchbox"]';
  const panelContent = 'h1, h2, h3, h4, [role="heading"], p, a[href], label, button, input, textarea';
  const cardLandmark = 'article, [role="article"], .card, .tile, [data-surface="card"], [data-surface="tile"]';
  const bars = 'header,nav,[role="banner"],[role="navigation"],[role="toolbar"],[data-surface="nav"],[data-surface="topbar"]';
  const rails = 'aside,[role="complementary"],[data-surface="sidebar"]';
  const navigation = 'nav,[role="navigation"],[role="search"],a[href],button,[role="link"]';
  const media = 'img, picture, video';
  const maxCandidates = 240;
  const maxPanels = 72;

  function opaque(color) {
    if (!color || color === 'transparent') return false;
    const alpha = color.includes('/') ? color.split('/').at(-1).trim().replace(/\)$/, '')
      : color.startsWith('rgba(') ? color.split(',').at(-1).trim().replace(/\)$/, '') : '1';
    return Number.parseFloat(alpha) >= (alpha.endsWith('%') ? 88 : .88);
  }

  function overlaps(rect, width, height) {
    return rect.right > 0 && rect.left < width && rect.bottom > 0 && rect.top < height;
  }

  function coversWidth(rect, width) {
    return Math.min(rect.right, width) - Math.max(rect.left, 0);
  }

  function boundsPanel(rect, width, height) {
    return rect.width >= Math.min(140, width * .42) && rect.height >= 56
      && rect.height <= height * .84 && rect.width * rect.height <= width * height * .58;
  }

  function paintBoundary(style) {
    return Number.parseFloat(style.borderTopLeftRadius) >= 4
      || (style.borderTopStyle !== 'none' && Number.parseFloat(style.borderTopWidth) > 0)
      || style.boxShadow !== 'none';
  }

  function canContainCanvas(element) {
    if (element.matches(mainRegion) || element.matches('div, section, center, [role="presentation"]')) return true;
    if (element.localName.includes('-')) return true;
    // A table wrapping another table is a common legacy page layout.
    return element.localName === 'table' && element.parentElement?.matches('body, center')
      && Boolean(element.querySelector('table'));
  }

  function canvasPaint(element, rect, style, width, height, previous) {
    const landmark = element.matches(mainRegion);
    if (!canContainCanvas(element) || element.closest(canvasBoundary)
      || coversWidth(rect, width) < width * (landmark ? .55 : .81)
      || rect.height < height * .62 || element.childElementCount === 0) return '';
    if (!landmark && (style.position === 'fixed' || style.position === 'absolute' || paintBoundary(style))
      && !element.querySelector(mainRegion)) return '';
    if (style.backgroundImage !== 'none') return '';

    const parts = [];
    if (opaque(style.backgroundColor) || previous?.includes('fill')) parts.push('fill');
    for (const side of ['before', 'after']) {
      const paint = getComputedStyle(element, `::${side}`);
      if (paint.content === '""' && paint.backgroundImage === 'none'
        && (paint.position === 'absolute' || paint.position === 'fixed')
        && ['top', 'right', 'bottom', 'left'].every(inset => paint[inset] === '0px')
        && (opaque(paint.backgroundColor) || previous?.includes(side))) parts.push(side);
    }
    return parts.join(' ');
  }

  function repeatedMediaCard(element) {
    if (!element.querySelector(media) || !element.querySelector('a[href], h2, h3, [role="heading"]')) return false;
    return [element.previousElementSibling, element.nextElementSibling].some(peer => {
      if (peer?.localName !== element.localName) return false;
      return (element.localName.includes('-') || [...element.classList].some(name => peer.classList.contains(name)))
        && Boolean(peer.querySelector(media));
    });
  }

  function panelKind(element, style, previous) {
    if (previous) return previous;
    if (style.backgroundImage !== 'none') return '';
    if (element.matches(cardLandmark) || repeatedMediaCard(element)) return 'card';
    if (opaque(style.backgroundColor) && paintBoundary(style) && element.querySelector(panelContent)) return 'panel';
    return '';
  }

  function plainPaint(style) {
    const image = style.backgroundImage;
    return image === 'none' || /^(?:repeating-)?(?:linear|radial|conic)-gradient\(/.test(image)
      && !/\b(?:url|image|image-set|cross-fade|element|paint)\(/i.test(image);
  }

  function chromeParts(element, style, previous) {
    const parts = [];
    if ((plainPaint(style) && (style.backgroundImage !== 'none' || opaque(style.backgroundColor)))
      || previous?.split(' ').includes('chrome')) {
      parts.push('chrome');
    }
    for (const side of ['before', 'after']) {
      const paint = getComputedStyle(element, `::${side}`);
      if (paint.content === '""' && ['absolute', 'fixed'].includes(paint.position)
        && ['top', 'right', 'bottom', 'left'].every(inset => paint[inset] === '0px')
        && plainPaint(paint) && (paint.backgroundImage !== 'none' || opaque(paint.backgroundColor) || previous?.includes(`chrome-${side}`))) {
        parts.push(`chrome-${side}`);
      }
    }
    return parts;
  }

  function chromeKind(element, rect, style, width, height, previous) {
    if (previous === 'sidebar' || previous === 'nav') return previous;
    if (!plainPaint(style) || element.matches(mainRegion) || element.closest('article,[role="article"]')
      || element.querySelector(mainRegion)) return '';
    const bar = element.matches(bars);
    const rail = element.matches(rails);
    const pinned = ['fixed', 'sticky'].includes(style.position);
    const wide = coversWidth(rect, width) >= width * (bar ? .55 : .75);
    const nearPageTop = rect.top + window.scrollY < height * .28 || pinned;
    const top = nearPageTop && rect.top >= -40 && rect.top < height * .2 && rect.height >= 26 && rect.height < Math.min(216, height * .28);
    if (wide && top && (bar || pinned || element.querySelectorAll(navigation).length >= 3)) return 'nav';
    const edge = rect.left <= width * .1 || rect.right >= width * .9;
    const tall = rect.height >= (rail ? 88 : Math.min(height * .5, 280)) && rect.width >= (rail ? 48 : 120) && rect.width <= width * .44;
    if (tall && (rail || (edge && (pinned || element.querySelectorAll(navigation).length >= 3)))) return 'sidebar';
    return '';
  }

  function updateMarkers(current, next, attribute) {
    for (const element of current.keys()) {
      if (!next.has(element)) element.removeAttribute(attribute);
    }
    for (const [element, value] of next) {
      if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
    }
    return next;
  }

  globalThis[Symbol.for('appearance-studio.page-discovery')] = () => {
    let canvases = new Map();
    let panels = new Map();
    const changed = new Set();

    function clear() {
      canvases = updateMarkers(canvases, new Map(), canvasAttribute);
      panels = updateMarkers(panels, new Map(), surfaceAttribute);
      changed.clear();
    }

    function invalidate(element) {
      if (canvases.has(element) || panels.has(element)) changed.add(element);
    }

    function refresh(layout) {
      const { generic, revealCanvas, knownSurfaces, selectedElements } = layout;
      const width = document.documentElement.clientWidth;
      const height = window.innerHeight;
      if (!width || !height || !document.body) return;
      const candidates = new Set();
      const nextCanvases = new Map();
      const nextPanels = new Map();
      const metrics = new Map();
      const known = element => (knownSurfaces && element.matches(knownSurfaces))
        || (selectedElements && element.matches(selectedElements));
      const eligible = element => element instanceof HTMLElement && element !== document.body
        && element !== document.documentElement && element.childElementCount > 0
        && !element.closest(protectedRegion) && !element.matches(foreground);

      const measure = element => {
        if (!metrics.has(element)) metrics.set(element, {
          rect: element.getBoundingClientRect(), style: getComputedStyle(element),
        });
        return metrics.get(element);
      };
      const add = element => {
        if (element && candidates.size < maxCandidates) candidates.add(element);
      };
      const addPath = element => {
        for (let node = element; node && node !== document.body && candidates.size < maxCandidates; node = node.parentElement) {
          add(node);
        }
      };

      // Recheck changed hosts against native paint without our own surface paint in the way.
      for (const element of changed) {
        if (canvases.delete(element)) element.removeAttribute(canvasAttribute);
        if (panels.delete(element)) element.removeAttribute(surfaceAttribute);
        if (element.isConnected) add(element);
      }
      changed.clear();
      for (const element of canvases.keys()) add(element);
      for (const element of Array.from(document.querySelectorAll(`${bars},${rails}`)).slice(0, 48)) addPath(element);

      // Sample the visible layout rather than walking every descendant in a feed.
      for (const x of [.08, .30, .52, .74, .93]) {
        for (const y of [.035, .12, .36, .61, .86]) {
          for (const hit of document.elementsFromPoint(width * x, height * y).slice(0, 4)) {
            addPath(hit);
          }
        }
      }
      for (const root of Array.from(document.body.children).slice(0, 24)) add(root);
      // Inspect the immediate children of wide layout branches to catch panels between probes.
      for (const element of candidates) {
        if (candidates.size >= maxCandidates) break;
        if (!eligible(element) || !canContainCanvas(element)) continue;
        const { rect } = measure(element);
        if (!overlaps(rect, width, height) || coversWidth(rect, width) < width * .55) continue;
        for (const child of Array.from(element.children).slice(0, 18)) add(child);
      }

      const searchFields = generic ? Array.from(document.querySelectorAll(searchField)).slice(0, 16) : [];
      for (const input of searchFields) {
        const field = input.getBoundingClientRect();
        if (!overlaps(field, width, height) || !field.width || !field.height) continue;
        const painted = [];
        for (let host = input.parentElement; host && host !== document.body; host = host.parentElement) {
          if (known(host) || host.closest(protectedRegion)) break;
          if (!eligible(host)) continue;
          const { rect, style } = measure(host);
          if (rect.height > 168) break;
          const first = painted[0]?.rect;
          if (first && (rect.height > first.height + 12 || rect.width > first.width + 16)) break;
          const paintedFill = opaque(style.backgroundColor) || canvases.get(host) === 'fill';
          if (rect.height >= 32 && rect.width >= 120 && (panels.get(host) === 'composer'
            || (style.backgroundImage === 'none' && paintedFill && paintBoundary(style)))) painted.push({ host, rect });
        }
        const surface = painted.pop();
        if (!surface) continue;
        nextPanels.set(surface.host, 'composer');
        // Search widgets can paint the same box on both their frame and editor wrapper.
        for (const { host } of painted) nextCanvases.set(host, 'fill');
      }

      for (const element of panels.keys()) add(element);
      for (const element of candidates) {
        if (!element.isConnected || !eligible(element) || known(element)
          || nextPanels.has(element) || nextCanvases.has(element)) continue;
        const { rect, style } = measure(element);
        if (!overlaps(rect, width, height) || style.visibility !== 'visible' || style.display === 'contents') continue;
        const chrome = chromeKind(element, rect, style, width, height, panels.get(element));
        if (chrome) {
          const parts = chromeParts(element, style, canvases.get(element)).filter(part => part !== 'chrome');
          const duplicates = new Map();
          // Paint can sit on a near-identical inner wrapper instead of the landmark itself.
          let wrappers = Array.from(element.children).slice(0, 12);
          for (let depth = 0; depth < 3 && wrappers.length; depth++) {
            const inner = [];
            for (const child of wrappers) {
              if (!eligible(child) || known(child)) continue;
              const nested = measure(child);
              if (Math.abs(nested.rect.left - rect.left) > 16 || Math.abs(nested.rect.top - rect.top) > 16
                || nested.rect.width < rect.width * .88 || nested.rect.height < rect.height * .8) continue;
              const paint = chromeParts(child, nested.style, canvases.get(child));
              if (paint.length) duplicates.set(child, paint.join(' '));
              inner.push(...Array.from(child.children).slice(0, 6));
            }
            wrappers = inner.slice(0, 24);
          }
          if (panels.get(element) === chrome || parts.length || duplicates.size || chromeParts(element, style).length) {
            nextPanels.set(element, chrome);
            if (parts.length) nextCanvases.set(element, parts.join(' '));
            for (const [child, paint] of duplicates) {
              nextCanvases.set(child, paint);
              nextPanels.delete(child);
            }
            continue;
          }
        }
        if (revealCanvas) {
          const parts = canvasPaint(element, rect, style, width, height, canvases.get(element));
          if (parts) {
            nextCanvases.set(element, parts);
            continue;
          }
        }
        if (!generic || nextPanels.size >= maxPanels || element.matches(mainRegion)
          || element.closest('header, nav, aside, footer, [role="menu"], [role="tooltip"], [role="listbox"]')
          || (!element.matches('div, section, article, fieldset, li, [role="region"], [role="group"], [role="article"]') && !element.localName.includes('-'))
          || style.position === 'fixed' || style.position === 'absolute' || style.display === 'inline'
          || !boundsPanel(rect, width, height)) continue;
        const kind = panelKind(element, style, panels.get(element));
        if (kind) {
          nextPanels.set(element, kind);
          if (kind === 'card') {
            add(element.previousElementSibling);
            add(element.nextElementSibling);
          }
        }
      }

      // Keep one automatic glass surface per nested component.
      for (const element of nextPanels.keys()) {
        for (let ancestor = element.parentElement; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
          const kind = nextPanels.get(ancestor);
          if (!kind) continue;
          if (['nav', 'sidebar'].includes(nextPanels.get(element)) && !['nav', 'sidebar'].includes(kind)) continue;
          nextPanels.delete(element);
          break;
        }
      }
      canvases = updateMarkers(canvases, nextCanvases, canvasAttribute);
      panels = updateMarkers(panels, nextPanels, surfaceAttribute);
    }

    return { clear, invalidate, refresh };
  };
})();
