export function el(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function action(text, onClick, className = "") {
  const button = el("button", `button ${className}`, text);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

export function choice(values, value, onChange) {
  const select = el("select");
  for (const [key, label] of Object.entries(values)) select.append(new Option(label, key));
  select.value = value ?? "";
  select.addEventListener("change", () => onChange(select.value));
  return select;
}

export function field(label, control, hint) {
  const wrapper = el("label", "editor-field");
  wrapper.append(el("span", "label", label), control);
  if (hint) wrapper.append(el("small", "muted", hint));
  return wrapper;
}

export function toggle(label, value, onChange) {
  const input = el("input");
  input.type = "checkbox";
  input.checked = Boolean(value);
  input.addEventListener("change", () => onChange(input.checked));
  const wrapper = el("label", "editor-check");
  wrapper.append(input, el("span", "", label));
  return wrapper;
}

export function disclosure(title, content, open = false) {
  const group = editorPanel("details", "editor-group");
  group.open = open;
  group.append(el("summary", "", title), content);
  return group;
}

export function editorPanel(tag, className, surface = "panel") {
  const node = el(tag, `dashboard-panel ${className}`);
  node.dataset.asSurface = surface;
  return node;
}

export function grid(...content) {
  const node = el("div", "editor-grid");
  node.append(...content);
  return node;
}

export function row(...content) {
  const node = el("div", "editor-row");
  node.append(...content);
  return node;
}

export function cssForEditors() {
  if (document.querySelector('link[data-as-editor-style]')) return;
  const link = el("link");
  link.rel = "stylesheet";
  link.href = new URL("./editors.css", import.meta.url).href;
  link.dataset.asEditorStyle = "";
  document.head.append(link);
}

export function historyOf(initial) {
  let current = initial;
  let saved = JSON.stringify(initial);
  let lastGroup = "";
  const previous = [];
  const next = [];
  const resetGroup = () => { lastGroup = ""; };
  return {
    get value() { return current; },
    get dirty() { return JSON.stringify(current) !== saved; },
    get canUndo() { return Boolean(previous.length); },
    get canRedo() { return Boolean(next.length); },
    set(value, group = "") {
      if (JSON.stringify(value) === JSON.stringify(current)) return;
      if (!group || group !== lastGroup) {
        previous.push(current);
        if (previous.length > 60) previous.shift();
      }
      lastGroup = group;
      next.length = 0;
      current = value;
    },
    undo() {
      if (!previous.length) return;
      resetGroup();
      next.push(current);
      current = previous.pop();
    },
    redo() {
      if (!next.length) return;
      resetGroup();
      previous.push(current);
      current = next.pop();
    },
    resetGroup,
    markSaved(value = current) {
      resetGroup();
      saved = JSON.stringify(value);
    },
  };
}

export function reportStatus(status, message, error = false) {
  status.textContent = message;
  status.dataset.error = String(error);
}

export function parseTabId() {
  const value = new URLSearchParams(location.search).get("tab");
  return value && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
}
