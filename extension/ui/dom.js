export function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

export function icon(name) {
  const node = element('span', 'icon', name);
  node.setAttribute('aria-hidden', 'true');
  return node;
}

export function button(label, action, { style = '', symbol, id, only = false } = {}) {
  const node = element('button', `button ${style}`.trim());
  node.type = 'button';
  if (id) node.id = id;
  node.dataset.asSurface = 'button';
  if (symbol) node.append(icon(symbol));
  if (only) {
    node.classList.add('icon-only');
    node.setAttribute('aria-label', label);
    node.title = label;
  } else {
    node.append(label);
  }
  node.addEventListener('click', action);
  return node;
}

export function link(label, href, { style = '', symbol } = {}) {
  const node = element('a', `button ${style}`.trim());
  node.href = href;
  node.dataset.asSurface = 'button';
  if (symbol) node.append(icon(symbol));
  node.append(label);
  return node;
}

export function panel(className = '') {
  const node = element('section', `card dashboard-panel ${className}`.trim());
  node.dataset.asSurface = 'card';
  return node;
}

export function header(title, description, ...actions) {
  const node = element('header', 'page-head dashboard-panel');
  node.dataset.asSurface = 'heading';
  const copy = element('div');
  copy.append(element('h1', '', title));
  if (description) copy.append(element('p', '', description));
  node.append(copy, ...actions);
  return node;
}

export function sectionHeader(title, description, ...actions) {
  const node = element('header', 'section-head');
  const copy = element('div');
  copy.append(element('h2', '', title));
  if (description) copy.append(element('p', '', description));
  node.append(copy, ...actions);
  return node;
}

export function searchBox(label, id, onInput) {
  const node = element('label', 'search');
  const input = element('input');
  input.type = 'search';
  input.id = id;
  input.placeholder = label;
  input.setAttribute('aria-label', label);
  input.addEventListener('input', () => onInput(input.value.trim().toLowerCase()));
  node.append(icon('search'), input);
  return node;
}

export function emptyState(title, copy, action) {
  const node = element('div', 'empty');
  node.append(element('strong', '', title), element('p', '', copy));
  if (action) node.append(action);
  return node;
}

export function input(type, initial = '', maxLength) {
  const node = element('input');
  node.type = type;
  node.value = initial;
  if (maxLength) node.maxLength = maxLength;
  return node;
}

export function select(choices, initial) {
  const node = element('select');
  choices.forEach(([key, name]) => {
    const option = element('option', '', name);
    option.value = key;
    node.append(option);
  });
  node.value = initial;
  return node;
}

export function label(title, node, style = 'label') {
  const wrapper = element('label', style);
  wrapper.append(element('span', '', title), node);
  return wrapper;
}

export function checkedLabel(title, initial, onChange, { switchStyle = false } = {}) {
  const node = element('input', switchStyle ? 'switch' : '');
  node.type = 'checkbox';
  node.checked = initial;
  if (switchStyle) node.setAttribute('role', 'switch');
  if (onChange) node.addEventListener('change', () => onChange(node.checked, node));
  return label(title, node, switchStyle ? 'switch-label' : 'toggle');
}

export function actions(...items) {
  const box = element('div', 'toolbar');
  box.append(...items);
  return box;
}

export function message(error) {
  return error instanceof Error ? error.message : 'The operation could not be completed.';
}
