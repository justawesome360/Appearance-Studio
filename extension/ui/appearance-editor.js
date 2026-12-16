import { defaultAppearance, normalizeAppearance } from "../core/appearance.js";
import { api } from "../core/browser.js";
import { normalizeSchedule } from "../core/schedule.js";
import { matchProfiles, safeSelector } from "../site/profiles.js";
import { previewWebsite, clearWebsitePreview, pickElement } from "../site/client.js";
import { appearanceFields } from "./appearance-fields.js";
import { createAppearancePreview } from "./appearance-preview.js";
import { scheduleField } from "./editor-schedule.js";
import { action, choice, cssForEditors, disclosure, editorPanel, el, field, grid, historyOf, parseTabId, reportStatus, row, toggle } from "./editor-controls.js";

const dashboardTarget = "dashboard";
const popupTarget = "popup";
const profilePrefix = "profile:";
const presetPrefix = "preset:";

function targetOptions(state) {
  return {
    [dashboardTarget]: "Dashboard",
    [popupTarget]: "Toolbar popup",
    ...Object.fromEntries(state.profiles.map(profile => [profilePrefix + profile.id, profile.name])),
    ...Object.fromEntries(state.themes.map(preset => [presetPrefix + preset.id, `${preset.name} (preset)`])),
  };
}

function targetRecord(state, target) {
  const profile = state.profiles.find(entry => profilePrefix + entry.id === target);
  const preset = state.themes.find(entry => presetPrefix + entry.id === target);
  const ui = state.ui ?? {};
  return {
    appearance: normalizeAppearance(profile?.appearance ?? preset?.appearance ?? ui[target]),
    appearanceEnabled: profile?.appearanceEnabled !== false,
    websiteLayout: profile?.websiteLayout === true,
    schedule: normalizeSchedule(profile ? profile.schedule : ui[target + "Schedule"]),
    syncPopup: target === popupTarget && ui.syncPopup === true,
    elements: profile?.elements ?? [],
  };
}

function profileWithDraft(profile, { appearance, appearanceEnabled, websiteLayout, elements, schedule }) {
  return { ...profile, appearance, appearanceEnabled, websiteLayout, elements, schedule };
}

export function mountAppearance(root, ctx) {
  cssForEditors();
  let state = ctx.state;
  let target = ctx.profileId ? profilePrefix + ctx.profileId : ctx.presetId ? presetPrefix + ctx.presetId : ctx.target ?? dashboardTarget;
  if (!Object.hasOwn(targetOptions(state), target)) target = dashboardTarget;
  const saved = new Map();
  let current = null;
  let editingElement = null;
  let activeSurface = "default";
  let previewTab = null;
  let selectedTab = ctx.tabId ?? parseTabId();
  let pending = Promise.resolve();
  let timer;
  let disposed = false;
  const histories = new Map();
  const open = new Map();
  const page = el("div", "editor-page");
  const controls = el("div", "editor-stack");
  const side = el("div", "editor-stack");
  const status = el("p", "editor-status");
  status.setAttribute("role", "status");
  const report = (text, error) => reportStatus(status, text, error);
  const preview = createAppearancePreview();
  const previewCard = editorPanel("section", "card editor-card appearance-preview-card", "preview");
  previewCard.append(el("h2", "subheading", "Live preview"), preview.root, preview.actions, side);
  const previewColumn = el("aside", "appearance-preview-column");
  const savePanel = editorPanel("div", "editor-card appearance-save-panel", "preview");
  previewColumn.append(previewCard, savePanel);
  const columns = el("div", "editor-columns");
  columns.append(controls, previewColumn);
  const actions = row();
  const canEditTarget = () => Boolean(profileForTarget()) || !target.startsWith(profilePrefix);
  const profileForTarget = () => state.profiles.find(profile => profilePrefix + profile.id === target);
  const isOpen = (key, fallback) => open.get(key) ?? fallback;
  const setOpen = (key, value) => open.set(key, value);

  function useTarget(value) {
    endWebsitePreview();
    target = value;
    editingElement = null;
    activeSurface = "default";
    if (!histories.has(value)) {
      const next = targetRecord(state, value);
      histories.set(value, historyOf(next));
      saved.set(value, next);
    }
    current = histories.get(value);
    render();
  }

  function visualAppearance() {
    if (editingElement) {
      const element = current.value.elements.find(entry => entry.id === editingElement);
      if (element) return element.appearance;
    }
    if (target === popupTarget && current.value.syncPopup) {
      return histories.get(dashboardTarget)?.value.appearance ?? targetRecord(state, dashboardTarget).appearance;
    }
    return current.value.appearance;
  }

  function endWebsitePreview() {
    if (previewTab === null) return;
    const tab = previewTab;
    previewTab = null;
    pending = pending.then(() => clearWebsitePreview(tab)).catch(() => {});
  }

  function paint() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (disposed) return;
      const appearance = visualAppearance();
      const dashboard = target === dashboardTarget;
      const surface = dashboard && !appearance.syncSurfaces && activeSurface !== "default" ? activeSurface : "panel";
      void preview.update(appearance, { dashboard, surface }).catch(error => report(error.message, true));
      const profile = profileForTarget();
      if (!profile || previewTab === null) return;
      const tab = previewTab;
      const draft = profileWithDraft(profile, current.value);
      pending = pending.then(async () => {
        if (disposed || previewTab !== tab) return;
        await previewWebsite(tab, draft);
      }).catch(error => {
        if (!disposed) {
          endWebsitePreview();
          report(error.message, true);
          renderSite();
        }
      });
    }, 110);
  }

  function stageDraft(next, group = "", refresh = false) {
    if (disposed) return;
    current.set(next, group);
    if (refresh) render();
    else {
      renderActions();
      paint();
    }
  }

  function stageAppearance(appearance, group, refresh) {
    const normalized = normalizeAppearance(appearance);
    const draft = current.value;
    if (!editingElement) {
      stageDraft({ ...draft, appearance: normalized }, group, refresh);
      return;
    }
    stageDraft({
      ...draft,
      elements: draft.elements.map(element => element.id === editingElement ? { ...element, appearance: normalized } : element),
    }, group, refresh);
  }

  function draftOptions() {
    const branch = editingElement;
    const history = current;
    const stillCurrent = () => current === history && editingElement === branch && !disposed;
    return {
      stage: (patch, group = "", refresh = false) => {
        if (stillCurrent()) stageAppearance({ ...visualAppearance(), ...patch }, group, refresh);
      },
      updateGroup: (scope, key, value, group, refresh) => {
        if (!stillCurrent()) return;
        const appearance = visualAppearance();
        stageAppearance({ ...appearance, [scope]: { ...appearance[scope], [key]: value } }, group ? scope + "." + group : "", refresh);
      },
      writeSurface: (surface, key, value, group, refresh) => {
        if (!stillCurrent()) return;
        const appearance = visualAppearance();
        const surfaces = { ...appearance.surfaces, [surface]: { ...appearance.surfaces[surface], [key]: value } };
        stageAppearance({ ...appearance, surfaces }, group ? surface + "." + group : "", refresh);
      },
      resetGroup: current.resetGroup,
      render, report, activeSurface, isOpen, setOpen, isElement: Boolean(editingElement), dashboard: target === dashboardTarget,
      currentAppearance: visualAppearance,
      selectSurface(surface) { activeSurface = surface; render(); },
    };
  }

  async function commit() {
    if (!current.dirty || !canEditTarget()) return;
    const destination = target;
    const history = current;
    const next = history.value;
    report("Saving appearance…");
    try {
      state = await ctx.save(latest => {
        if (destination.startsWith(profilePrefix)) {
          const id = destination.slice(profilePrefix.length);
          if (!latest.profiles.some(profile => profile.id === id)) throw new Error("This website profile was removed.");
          return { profiles: latest.profiles.map(profile => profile.id === id ? profileWithDraft(profile, next) : profile) };
        }
        if (destination.startsWith(presetPrefix)) {
          const id = destination.slice(presetPrefix.length);
          if (!latest.themes.some(theme => theme.id === id)) throw new Error("This appearance preset was removed.");
          return { themes: latest.themes.map(theme => theme.id === id ? { ...theme, appearance: next.appearance } : theme) };
        }
        return { ui: {
          [destination]: next.appearance,
          [destination + "Schedule"]: next.schedule,
          ...(destination === popupTarget ? { syncPopup: next.syncPopup } : {}),
        } };
      });
      saved.set(destination, next);
      history.markSaved(next);
      endWebsitePreview();
      if (!disposed) {
        report("Appearance saved.");
        render();
      }
    } catch (error) {
      report(error.message ?? "The appearance could not be saved.", true);
    }
  }

  const undo = action("Undo", () => {
    current.undo();
    if (!current.value.elements.some(element => element.id === editingElement)) editingElement = null;
    render();
  });
  const redo = action("Redo", () => {
    current.redo();
    if (!current.value.elements.some(element => element.id === editingElement)) editingElement = null;
    render();
  });
  const reset = action("Reset", () => {
    if (editingElement) {
      stageAppearance(defaultAppearance, "", true);
    } else {
      stageDraft({
        ...current.value,
        appearance: defaultAppearance,
        schedule: normalizeSchedule({ ...current.value.schedule, mode: "manual", manual: null, override: null }),
      }, "", true);
    }
    report("Default appearance staged.");
  });
  const discard = action("Discard changes", () => {
    endWebsitePreview();
    current = historyOf(saved.get(target));
    histories.set(target, current);
    editingElement = null;
    render();
    report("Draft discarded.");
  });
  const save = action("Save changes", commit, "primary");
  const badge = el("span", "editor-badge");
  actions.append(save, discard, undo, redo, reset, badge);
  savePanel.append(actions, status);
  page.append(columns);
  root.replaceChildren(page);

  function renderActions() {
    save.disabled = discard.disabled = !current.dirty;
    undo.disabled = !current.canUndo;
    redo.disabled = !current.canRedo;
    reset.disabled = target === popupTarget && current.value.syncPopup;
    badge.textContent = current.dirty ? "Unsaved changes" : "Saved";
  }

  async function renderSite() {
    side.replaceChildren();
    const profile = profileForTarget();
    if (!profile) return;
    const slot = el("div", "editor-website-picker");
    const connected = () => !disposed && slot.isConnected && profile.id === profileForTarget()?.id;
    side.append(slot);

    try {
      const tabs = (await api.tabs.query({})).filter(tab =>
        Number.isInteger(tab.id) && tab.url && matchProfiles([{ ...profile, enabled: true }], tab.url).length,
      );
      if (!connected()) return;
      if (!tabs.length) {
        slot.append(el("small", "muted", "Open a matching website tab and grant its permission to preview or select elements."));
        return;
      }
      if (!tabs.some(tab => tab.id === selectedTab)) selectedTab = tabs[0].id;
      const options = Object.fromEntries(tabs.map(tab => {
        const url = new URL(tab.url);
        return [tab.id, `${url.hostname}${url.pathname === "/" ? "" : url.pathname}`.slice(0, 72)];
      }));
      slot.append(
        field("Preview website tab", choice(options, String(selectedTab), value => {
          endWebsitePreview();
          selectedTab = Number(value);
          void renderSite();
        })),
        row(
          action(previewTab !== null ? "End site preview" : "Preview on site", () => {
            if (previewTab !== null) endWebsitePreview();
            else { previewTab = selectedTab; paint(); }
            void renderSite();
          }),
          action("Pick an element", async event => {
            if (current.value.elements.length >= 40) {
              report("A profile can contain up to 40 element overrides.", true);
              return;
            }
            const button = event.currentTarget;
            button.disabled = true;
            const editorTab = await api.tabs.getCurrent().catch(() => null);
            const selected = selectedTab;
            try {
              report("Select an element in the website tab. Escape cancels.");
              await api.tabs.update(selected, { active: true });
              const result = safeSelector(await pickElement(selected));
              if (!connected() || !result) return;
              const next = current.value;
              const existing = next.elements.find(element => element.selector === result);
              editingElement = existing?.id ?? crypto.randomUUID();
              if (existing) render();
              else stageDraft({
                ...next,
                elements: [...next.elements, { id: editingElement, selector: result, appearance: defaultAppearance }],
              }, "", true);
              report("Element selected. Edit its appearance below.");
            } catch (error) {
              report(error.message ?? "Element selection was unavailable.", true);
            } finally {
              button.disabled = false;
              if (editorTab?.id != null) void api.tabs.update(editorTab.id, { active: true }).catch(() => {});
            }
          }),
        ),
      );
    } catch (error) {
      if (connected()) slot.append(el("small", "muted", error.message));
    }
  }

  function openCopyDialog(to) {
    const list = el("div", "appearance-copy-list");
    const destinations = Object.entries(targetOptions(state)).filter(([key]) => key !== target || Boolean(editingElement));
    for (const [key, label] of destinations) {
      list.append(action(label, () => {
        ctx.closeModal();
        if (to) {
          const appearance = visualAppearance();
          useTarget(key);
          stageDraft({ ...current.value, appearance, ...(key === popupTarget ? { syncPopup: false } : {}) }, "", true);
        } else {
          const source = histories.get(key)?.value ?? targetRecord(state, key);
          const appearance = key === popupTarget && source.syncPopup
            ? histories.get(dashboardTarget)?.value.appearance ?? targetRecord(state, dashboardTarget).appearance
            : source.appearance;
          if (target === popupTarget && current.value.syncPopup) {
            stageDraft({ ...current.value, syncPopup: false, appearance }, "", true);
          } else stageAppearance(appearance, "", true);
        }
        report("Appearance copied to the draft. Save changes to apply it.");
      }));
    }
    ctx.openModal(to ? "Copy appearance to" : "Copy appearance from", [list]);
  }

  function render() {
    if (disposed) return;
    const profile = profileForTarget();
    const draft = current.value;
    const options = targetOptions(state);
    const header = editorPanel("section", "card editor-card editor-stack");
    header.append(
      field("Editing appearance for", choice(options, target, useTarget)),
      row(action("Copy from…", () => openCopyDialog(false)), action("Copy to…", () => openCopyDialog(true))),
    );
    if (target === popupTarget) header.append(
      toggle("Keep the popup in sync with the dashboard", draft.syncPopup, syncPopup => stageDraft({ ...current.value, syncPopup }, "", true)),
    );
    if (profile) header.append(grid(
      toggle("Apply graphical appearance", draft.appearanceEnabled, appearanceEnabled => stageDraft({
        ...current.value, appearanceEnabled,
      }, "", true)),
      toggle("Allow page spacing and sizing changes", draft.websiteLayout, websiteLayout => stageDraft({
        ...current.value, websiteLayout,
      })),
    ));
    controls.replaceChildren(header);
    if (profile && draft.elements.length) {
      const elementControls = el("div", "editor-stack");
      const options = Object.fromEntries([["", "Entire website"], ...draft.elements.map(entry => [entry.id, entry.selector])]);
      elementControls.append(field("Editing target", choice(options, editingElement, value => {
        editingElement = value || null;
        activeSurface = "default";
        render();
      })));
      if (editingElement) elementControls.append(row(action("Remove element override", () => {
        const elements = current.value.elements.filter(entry => entry.id !== editingElement);
        editingElement = null;
        stageDraft({ ...current.value, elements }, "", true);
      })));
      const label = "Selected elements";
      const elements = disclosure(label, elementControls, isOpen(label, true));
      elements.addEventListener("toggle", () => setOpen(label, elements.open));
      controls.append(elements);
    }
    if (target !== popupTarget || !draft.syncPopup) {
      controls.append(...appearanceFields(visualAppearance(), draftOptions()));
      if (!editingElement && !target.startsWith(presetPrefix)) controls.append(scheduleField(
        draft.schedule, state.themes,
        (patch, refresh) => stageDraft({ ...current.value, schedule: normalizeSchedule({ ...current.value.schedule, ...patch }) }, "", refresh),
        report, isOpen, setOpen,
      ));
    } else {
      controls.append(el("p", "muted", "The toolbar popup follows the dashboard appearance and its switching schedule."));
    }
    renderActions();
    paint();
    void renderSite();
  }

  useTarget(target);
  return () => {
    disposed = true;
    clearTimeout(timer);
    preview.destroy();
    endWebsitePreview();
    saved.clear();
  };
}
