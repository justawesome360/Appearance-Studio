import { api } from "../core/browser.js";
import { tokenizeCSS, validateCSS } from "../core/css-security.js";
import { createProfile, matchProfiles } from "../site/profiles.js";
import { clearWebsitePreview, previewWebsite } from "../site/client.js";
import { action, choice, cssForEditors, editorPanel, el, field, historyOf, parseTabId, reportStatus, row } from "./editor-controls.js";

const globalTarget = "@global";
const globalId = "studio-global-css";
const maxSize = 100_000;

function captureGlobal(profiles) {
  return profiles.find(profile => profile.kind === "global" &&
    (profile.id === globalId || profile.id.startsWith(globalId + "-")));
}

function cssFileLink(source, name) {
  const url = URL.createObjectURL(new Blob([source], { type: "text/css" }));
  const link = el("a");
  link.href = url;
  link.download = (name.toLowerCase().replace(/[^a-z\d_-]+/g, "-").replace(/^-+|-+$/g, "") || "custom-style") + ".css";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 15_000);
}

function renderedCode(source) {
  const fragment = document.createDocumentFragment();
  if (source.length > 25_000) {
    fragment.append(document.createTextNode(source + "\n"));
    return fragment;
  }
  try {
    for (const token of tokenizeCSS(source)) {
      const text = source.slice(token.start, token.end);
      if (token.kind === "symbol" || token.kind === "space") {
        fragment.append(document.createTextNode(text));
        continue;
      }
      fragment.append(el("span", "editor-token-" + (token.kind === "at" ? "at-keyword" : token.kind), text));
    }
    fragment.append(document.createTextNode("\n"));
  } catch {
    fragment.replaceChildren(document.createTextNode(source + "\n"));
  }
  return fragment;
}

export function mountCssEditor(root, ctx) {
  cssForEditors();
  let state = ctx.state;
  let target = ctx.profileId && state.profiles.some(profile => profile.id === ctx.profileId)
    ? ctx.profileId : globalTarget;
  let current = null;
  let result = { ok: true, css: "", error: null };
  let selectedTab = ctx.tabId ?? parseTabId();
  let previewTab = null;
  let pending = Promise.resolve();
  let timer;
  let typingTimer;
  let disposed = false;
  const drafts = new Map();
  const saved = new Map();
  const page = el("div", "editor-page");
  const controls = editorPanel("section", "card editor-card editor-stack");
  const actionBar = row();
  const targetOptions = () => ({
    [globalTarget]: "Global stylesheet",
    ...Object.fromEntries(state.profiles.filter(profile => profile !== captureGlobal(state.profiles)).map(profile => [profile.id, profile.name])),
  });
  const profileFor = (profiles = state.profiles, destination = target) =>
    destination === globalTarget ? captureGlobal(profiles) : profiles.find(profile => profile.id === destination);

  const scope = choice(targetOptions(), target, useTarget);
  const file = el("input");
  file.type = "file";
  file.accept = ".css,text/css";
  file.hidden = true;
  const status = el("p", "editor-status");
  status.id = "css-validation-status";
  status.setAttribute("role", "status");
  const report = (message, error) => reportStatus(status, message, error);

  const editor = el("div", "editor-css-shell");
  const numbers = el("pre", "editor-lines", "1");
  numbers.setAttribute("aria-hidden", "true");
  const code = el("div", "editor-code-surface");
  const colors = el("pre", "editor-code-colors");
  colors.setAttribute("aria-hidden", "true");
  const textarea = el("textarea", "editor-code-text");
  textarea.wrap = "off";
  textarea.spellcheck = false;
  textarea.autocapitalize = "off";
  textarea.autocomplete = "off";
  textarea.maxLength = maxSize;
  textarea.placeholder = "/* Add a stylesheet */";
  textarea.setAttribute("aria-label", "Custom CSS");
  textarea.setAttribute("aria-describedby", "css-editor-note css-validation-status");
  code.append(colors, textarea);
  editor.append(numbers, code);

  const live = el("iframe", "editor-iframe");
  live.src = new URL("./css-sample.html", import.meta.url).href;
  live.title = "Isolated CSS sample";
  live.setAttribute("sandbox", "allow-same-origin");
  const side = el("div", "editor-website-picker");
  const preview = editorPanel("section", "card editor-preview-card editor-card editor-stack");
  preview.append(el("h2", "subheading", "Live CSS preview"), live, side);
  const layout = el("div", "editor-columns");
  const note = el("p", "muted", "Custom CSS can alter page readability and hide controls. External resources and named fonts are blocked. Put animation and transition rules inside a prefers-reduced-motion: no-preference media query.");
  note.id = "css-editor-note";
  const description = el("p", "muted");
  controls.append(field("Stylesheet", scope), description, editor, note, actionBar, status);
  layout.append(controls, preview);
  page.append(layout);
  root.replaceChildren(page);

  function stopPreview() {
    if (previewTab === null) return;
    const tab = previewTab;
    previewTab = null;
    pending = pending.then(() => clearWebsitePreview(tab)).catch(() => {});
  }

  function previewSample() {
    if (disposed) return;
    const sample = live.contentDocument;
    if (!sample?.head || !sample.body?.classList.contains("as-css-sample")) return;
    let style = sample.querySelector("#draft-css");
    if (!style) {
      style = sample.createElement("style");
      style.id = "draft-css";
      sample.head.append(style);
    }
    style.textContent = result.ok ? result.css : "";
  }
  live.addEventListener("load", previewSample);

  function scrollSync() {
    colors.scrollTop = textarea.scrollTop;
    colors.scrollLeft = textarea.scrollLeft;
    numbers.scrollTop = textarea.scrollTop;
  }

  function renderText() {
    colors.replaceChildren(...(textarea.value ? [renderedCode(textarea.value)] : [document.createTextNode(textarea.placeholder)]));
    const length = textarea.value.split("\n").length;
    numbers.textContent = Array.from({ length }, (_, index) => index + 1).join("\n") + "\n";
    scrollSync();
  }

  function renderButtons() {
    undo.disabled = !current.canUndo;
    redo.disabled = !current.canRedo;
    save.disabled = !current.dirty || !result.ok;
    discard.disabled = !current.dirty;
    badge.textContent = current.dirty ? "Unsaved changes" : "Saved";
  }

  function runPreview() {
    clearTimeout(timer);
    result = validateCSS(textarea.value);
    report(result.ok ? (textarea.value.trim() ? "Stylesheet passed validation." : "") : result.error, !result.ok);
    renderButtons();
    previewSample();
    if (previewTab === null) return;
    const tab = previewTab;
    const profile = profileFor();
    if (!profile) return;
    const css = result.ok ? textarea.value : "";
    pending = pending.then(async () => {
      if (!disposed && previewTab === tab) await previewWebsite(tab, { ...profile, css });
    }).catch(error => {
      if (!disposed) {
        stopPreview();
        report(error.message, true);
        void renderSite();
      }
    });
  }

  function refresh(syncText = true) {
    if (syncText) textarea.value = current.value;
    renderText();
    runPreview();
  }

  function useTarget(next) {
    stopPreview();
    target = next;
    if (!drafts.has(next)) {
      const css = profileFor()?.css ?? "";
      drafts.set(next, historyOf(css));
      saved.set(next, css);
    }
    current = drafts.get(next);
    scope.value = next;
    description.textContent = next === globalTarget
      ? "Applies to websites covered by the global profile and its current permissions."
      : "Applies wherever this profile matches and website permission is granted.";
    refresh();
    void renderSite();
  }

  function stageText(value, continuous = false) {
    current.set(value, continuous ? "typing" : "");
    clearTimeout(typingTimer);
    const edited = current;
    if (continuous) typingTimer = setTimeout(() => edited.resetGroup(), 750);
    renderText();
    save.disabled = true;
    clearTimeout(timer);
    timer = setTimeout(runPreview, 125);
  }

  textarea.addEventListener("input", () => stageText(textarea.value, true));
  textarea.addEventListener("blur", () => current.resetGroup());
  textarea.addEventListener("scroll", scrollSync);
  textarea.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) current.redo();
      else current.undo();
      refresh();
    } else if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const line = textarea.value.slice(0, textarea.selectionStart).split("\n").at(-1);
      const leading = /^\s*/.exec(line)[0];
      const indent = line.trimEnd().endsWith("{") ? leading + "  " : leading;
      if (!indent) return;
      event.preventDefault();
      textarea.setRangeText("\n" + indent, textarea.selectionStart, textarea.selectionEnd, "end");
      stageText(textarea.value, true);
    }
  });

  const undo = action("Undo", () => { current.undo(); refresh(); });
  const redo = action("Redo", () => { current.redo(); refresh(); });
  const discard = action("Discard changes", () => {
    stopPreview();
    current = historyOf(saved.get(target));
    drafts.set(target, current);
    refresh();
    void renderSite();
    report("Draft discarded.");
  });
  const save = action("Save CSS", async () => {
    const history = current;
    const destination = target;
    const source = history.value;
    const validated = validateCSS(source);
    if (!validated.ok) {
      report(validated.error, true);
      return;
    }
    save.disabled = true;
    report("Saving stylesheet…");
    try {
      state = await ctx.save(latest => {
        const profile = profileFor(latest.profiles, destination);
        if (profile) return {
          profiles: latest.profiles.map(entry => entry.id === profile.id ? { ...entry, css: source } : entry),
        };
        if (destination !== globalTarget) throw new Error("This website profile was removed.");
        if (latest.profiles.length >= 200) throw new Error("The profile library is full.");
        const id = latest.profiles.some(entry => entry.id === globalId) ? globalId + "-" + crypto.randomUUID() : globalId;
        return { profiles: [...latest.profiles, createProfile({
          id, kind: "global", name: "Global stylesheet", appearanceEnabled: false, css: source,
        })] };
      });
      saved.set(destination, source);
      history.markSaved(source);
      stopPreview();
      if (!disposed) {
        scope.replaceChildren(...Object.entries(targetOptions()).map(([key, label]) => new Option(label, key)));
        scope.value = target;
        refresh();
        report("Stylesheet saved.");
        void renderSite();
      }
    } catch (error) {
      report(error.message ?? "The stylesheet could not be saved.", true);
      renderButtons();
    }
  }, "primary");
  const badge = el("span", "editor-badge");
  actionBar.append(save, discard, undo, redo,
    action("Import CSS", () => file.click()),
    action("Export CSS", () => cssFileLink(current.value, targetOptions()[target])),
    file, badge,
  );
  file.addEventListener("change", async () => {
    const incoming = file.files[0];
    file.value = "";
    if (!incoming) return;
    if (incoming.size > maxSize * 4) {
      report("Choose a smaller CSS file.", true);
      return;
    }
    const history = current;
    try {
      const value = await incoming.text();
      if (value.length > maxSize) throw new Error("CSS files may contain up to 100,000 characters.");
      if (disposed || current !== history) return;
      current.set(value);
      refresh();
    } catch (error) {
      report(error.message, true);
    }
  });

  async function renderSite() {
    side.replaceChildren();
    const profile = profileFor();
    if (!profile) return;
    try {
      const tabs = (await api.tabs.query({})).filter(tab =>
        Number.isInteger(tab.id) && tab.url && matchProfiles([{ ...profile, enabled: true }], tab.url).length,
      );
      if (disposed || profileFor()?.id !== profile.id) return;
      if (!tabs.length) {
        side.append(el("small", "muted", "Open a matching website tab and grant permission to preview CSS on it."));
        return;
      }
      if (!tabs.some(tab => tab.id === selectedTab)) selectedTab = tabs[0].id;
      const tabOptions = Object.fromEntries(tabs.map(tab => {
        const url = new URL(tab.url);
        return [tab.id, `${url.hostname}${url.pathname === "/" ? "" : url.pathname}`.slice(0, 72)];
      }));
      side.replaceChildren(
        field("Preview website tab", choice(tabOptions, String(selectedTab), value => {
          stopPreview();
          selectedTab = Number(value);
          void renderSite();
        })),
        row(action(previewTab === null ? "Preview on site" : "End site preview", () => {
          if (previewTab === null) {
            if (!result.ok) {
              report(result.error, true);
              return;
            }
            previewTab = selectedTab;
            runPreview();
          } else stopPreview();
          void renderSite();
        })),
      );
    } catch (error) {
      if (!disposed) side.append(el("small", "muted", error.message));
    }
  }

  useTarget(target);
  return () => {
    disposed = true;
    clearTimeout(timer);
    clearTimeout(typingTimer);
    stopPreview();
  };
}
