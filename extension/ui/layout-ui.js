import { normalizeLayout } from '../core/state.js';
import { actions, button, checkedLabel, element, header, input, label, panel, select } from './dom.js';

export const sectionNames = { featured: 'Featured themes', sites: 'Your websites' };

export function layoutPanel(node, settings) {
  if (!settings) return;
  node.classList.add('layout-panel');
  if (settings.color) node.style.setProperty('--layout-color', settings.color);
  node.style.setProperty('--layout-opacity', settings.opacity / 100);
}

export function renderLayout(root, ctx) {
  const layouts = ctx.state.layout.presets;
  let draft = structuredClone(layouts.find(item => item.id === ctx.state.layout.active));
  const options = select(layouts.map(item => [item.id, item.name]), draft.id);
  const name = input('text', draft.name, 80);
  const sections = element('div', 'stack');
  const save = button('Save and apply', () => ctx.run(async () => {
    const next = normalizeLayout({ ...draft, name: name.value });
    await ctx.save(state => ({
      layout: {
        active: next.id,
        presets: state.layout.presets.some(item => item.id === next.id)
          ? state.layout.presets.map(item => item.id === next.id ? next : item)
          : [...state.layout.presets, next],
      },
    }));
    ctx.notify('Layout saved.');
  }), { symbol: 'check', style: 'primary' });
  const discard = button('Discard changes', () => {
    draft = structuredClone(layouts.find(item => item.id === options.value) ?? layouts[0]);
    name.value = draft.name;
    drawSections();
  });
  const duplicate = button('Duplicate layout', () => {
    draft = normalizeLayout({ ...draft, name: `${name.value} copy`, id: `layout-${crypto.randomUUID()}` });
    name.value = draft.name;
    drawSections();
    name.focus();
  }, { symbol: 'add' });
  const reset = button('Use default settings', () => {
    draft = normalizeLayout({ name: draft.name, id: draft.id });
    drawSections();
  });
  const download = button('Export layout', () => ctx.run(() => ctx.exportFile('layout', normalizeLayout({ ...draft, name: name.value }))), { symbol: 'download' });
  const remove = button('Delete layout', () => ctx.confirm('Delete this layout?', 'You can still use and customize the other saved layouts.', async () => {
    await ctx.save(state => ({ layout: { presets: state.layout.presets.filter(item => item.id !== draft.id) } }));
    ctx.notify('Layout deleted.');
  }), { style: 'danger' });
  function drawSections() {
    remove.disabled = !layouts.some(layout => layout.id === draft.id);
    sections.replaceChildren();
    for (const [index, key] of draft.order.entries()) {
      const card = panel('stack');
      card.append(element('h3', '', sectionNames[key]));
      const visible = checkedLabel('Show on Overview', !draft.hidden.includes(key), enabled => {
        draft.hidden = enabled ? draft.hidden.filter(item => item !== key) : [...draft.hidden, key];
      });
      const colors = draft.panels[key] ?? { color: null, opacity: 100 };
      const color = input('color', colors.color ?? '#ffffff');
      color.disabled = colors.color === null;
      const setColor = checkedLabel('Use custom panel color', colors.color !== null, enabled => {
        color.disabled = !enabled;
        draft.panels[key] = { ...draft.panels[key] ?? colors, color: enabled ? color.value : null };
      });
      color.addEventListener('input', () => {
        draft.panels[key] = { ...draft.panels[key] ?? colors, color: color.value };
      });
      const opacity = input('number', colors.opacity);
      opacity.min = 0;
      opacity.max = 100;
      opacity.addEventListener('change', () => {
        opacity.value = Math.max(0, Math.min(100, Number(opacity.value)));
        draft.panels[key] = { ...draft.panels[key] ?? colors, opacity: Number(opacity.value) };
      });
      const controls = element('div', 'field-grid');
      controls.append(label('Panel color', color), label('Panel opacity (%)', opacity));
      const earlier = button('Move earlier', () => {
        [draft.order[index - 1], draft.order[index]] = [draft.order[index], draft.order[index - 1]];
        drawSections();
        sections.children[index - 1].querySelector('button:not(:disabled)')?.focus();
      }, { symbol: 'chevron_left' });
      earlier.disabled = index === 0;
      const later = button('Move later', () => {
        [draft.order[index + 1], draft.order[index]] = [draft.order[index], draft.order[index + 1]];
        drawSections();
        sections.children[index + 1].querySelector('button:not(:disabled)')?.focus();
      }, { symbol: 'chevron_right' });
      later.disabled = index === draft.order.length - 1;
      card.append(actions(visible, setColor), controls, actions(earlier, later));
      sections.append(card);
    }
  }
  options.addEventListener('change', () => {
    draft = structuredClone(layouts.find(layout => layout.id === options.value));
    name.value = draft.name;
    drawSections();
  });
  const controls = panel('stack');
  const fields = element('div', 'field-grid');
  fields.append(label('Saved layout', options), label('Layout name', name));
  controls.append(fields, actions(save, discard, duplicate, reset, download, remove));
  root.append(header('Dashboard layout', 'Arrange and style the sections on Overview. Layouts are saved separately from appearance presets.'), controls, sections);
  drawSections();
}
