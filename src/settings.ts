import { LANGUAGE_SETTINGS } from "./core/i18n";
import { def } from "./core/settings-store";

export const CITATIONS = ["superscript", "inline", "remove"] as const;

export const SCHEMA = {
  auto: def.bool("cpa-auto", true),
  citations: def.choice("cpa-citations", "superscript", CITATIONS),
  protectTags: def.bool("cpa-protect-tags", true),
  preferHtml: def.bool("cpa-prefer-html", true),
  language: def.choice("cpa-language", "auto", LANGUAGE_SETTINGS),
};

export type Settings = typeof SCHEMA;
