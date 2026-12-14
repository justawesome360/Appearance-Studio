import { bundledThemes } from "../core/themes.js";
import { action, choice, disclosure, el, field, grid, row } from "./editor-controls.js";

const times = { 15: "15 minutes", 30: "30 minutes", 60: "1 hour", 240: "4 hours", midnight: "Until midnight" };
const modes = { manual: "Manual", system: "Match device light and dark", scheduled: "Daily schedule" };

export function scheduleField(schedule, themes, change, report, isOpen, setOpen) {
  const available = Object.fromEntries([...themes, ...bundledThemes].map(theme => [theme.id, theme.name]));
  const withFallback = { "": "Use edited appearance", ...available };
  const fields = el("div", "editor-stack");
  fields.append(grid(field("Switching mode", choice(modes, schedule.mode, mode => change({ mode }, true)))));
  if (schedule.mode === "manual") {
    fields.append(field("Linked appearance preset", choice(withFallback,
      Object.hasOwn(available, schedule.manual) ? schedule.manual : "",
      manual => change({ manual: manual || null })),
    "Choose the same saved preset in multiple destinations to share its appearance. The edited appearance serves as the fallback."));
  }
  if (schedule.mode === "system") fields.append(grid(
    field("Light preset", choice(withFallback, schedule.light, light => change({ light: light || null }))),
    field("Dark preset", choice(withFallback, schedule.dark, dark => change({ dark: dark || null }))),
  ));
  if (schedule.mode === "scheduled") {
    const list = el("div", "editor-schedule-list");
    for (const entry of schedule.entries) {
      const time = el("input");
      time.type = "time";
      time.value = entry.time;
      time.setAttribute("aria-label", `Switch time for ${available[entry.themeId] ?? "preset"}`);
      time.addEventListener("change", () => {
        if (!time.value || schedule.entries.some(other => other !== entry && other.time === time.value)) {
          time.value = entry.time;
          report("Choose a different switch time.", true);
          return;
        }
        const entries = schedule.entries.map(other => other === entry ? { ...entry, time: time.value } : other);
        change({ entries }, true);
      });
      const theme = choice(available, entry.themeId, themeId => {
        change({ entries: schedule.entries.map(other => other === entry ? { ...entry, themeId } : other) }, true);
      });
      theme.setAttribute("aria-label", `Preset at ${entry.time}`);
      const item = el("div", "editor-schedule-entry");
      item.append(time, theme, action("Remove", () => change({
        entries: schedule.entries.filter(other => other !== entry),
      }, true)));
      list.append(item);
    }
    fields.append(el("small", "muted", "Switch times follow your device’s local time."), list);
    if (schedule.entries.length < 96) {
      const add = el("input");
      add.type = "time";
      add.value = "08:00";
      const theme = choice(available, Object.keys(available)[0], () => {});
      fields.append(
        grid(field("Add a switch time", add), field("Preset", theme)),
        row(action("Add daily switch", () => {
          if (!add.value || !theme.value || schedule.entries.some(entry => entry.time === add.value)) {
            report("Choose an unused time and a preset.", true);
            return;
          }
          change({ entries: [...schedule.entries, { time: add.value, themeId: theme.value }] }, true);
        })),
      );
    }
  }
  const override = choice(available, schedule.override?.themeId ?? Object.keys(available)[0], () => {});
  const duration = choice(times, "30", () => {});
  fields.append(
    grid(field("Temporary preset", override), field("Duration", duration)),
    row(
      action("Set temporary override", () => {
        if (!override.value) return;
        const until = new Date();
        if (duration.value === "midnight") until.setHours(24, 0, 0, 0);
        else until.setTime(Date.now() + Number(duration.value) * 60_000);
        change({ override: { themeId: override.value, until: until.getTime() } }, true);
      }),
      ...(schedule.override ? [action("Clear override", () => change({ override: null }, true))] : []),
    ),
  );
  if (schedule.override?.until > Date.now()) {
    fields.append(el("small", "muted", `Override until ${new Date(schedule.override.until).toLocaleString()}`));
  }
  const label = "Preset switching";
  const details = disclosure(label, fields, isOpen(label, false));
  details.addEventListener("toggle", () => setOpen(label, details.open));
  return details;
}
