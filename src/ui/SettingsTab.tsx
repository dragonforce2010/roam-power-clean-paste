import React from "react";
import { LANGUAGE_SETTINGS } from "../core/i18n";
import type { SettingsStore } from "../core/settings-store";
import { CITATIONS, type Settings } from "../settings";
import type { Strings } from "../strings";
import { ErrorBoundary } from "./error-boundary";
import { SettingsPanel } from "./settings-panel";

export function SettingsTab({ store, t }: { store: SettingsStore<Settings>; t: () => Strings }) {
  return (
    <ErrorBoundary name="Clean Paste settings">
      <SettingsPanel
        store={store}
        prefix="cpa"
        intro={t().settingsIntro}
        fields={() => {
          const s = t();
          return [
            { kind: "switch", name: "auto", label: s.auto, description: s.autoHelp },
            { kind: "select", name: "citations", label: s.citations, options: CITATIONS.map((v) => ({ value: v, label: s[v] })) },
            { kind: "switch", name: "protectTags", label: s.protectTags },
            { kind: "switch", name: "preferHtml", label: s.preferHtml },
            { kind: "select", name: "language", label: s.language, options: LANGUAGE_SETTINGS.map((v) => ({ value: v, label: v === "auto" ? s.langAuto : v === "en" ? "English" : "简体中文" })) },
          ];
        }}
      />
    </ErrorBoundary>
  );
}
