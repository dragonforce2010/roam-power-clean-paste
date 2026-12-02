/**
 * Decides whether a paste in Roam's block editor should be cleaned. Conservative on purpose:
 * only strong AI-citation signals, never Roam's own block copies, files or short snippets.
 */
import { hasAiSignals } from "./clean";

export interface PasteData {
  types: string[];
  text: string;
  html: string;
}

export type Decision = { clean: true; uid: string } | { clean: false; reason: string };

export function decide(target: EventTarget | null, data: PasteData | null, auto: boolean): Decision {
  if (!auto) return { clean: false, reason: "auto off" };
  if (!(target instanceof HTMLTextAreaElement) || !target.classList.contains("rm-block-input")) return { clean: false, reason: "not the block editor" };
  if (!data) return { clean: false, reason: "no clipboard data" };
  if (data.types.includes("Files")) return { clean: false, reason: "files" };
  if (data.types.some((type) => /roam/i.test(type))) return { clean: false, reason: "roam blocks" };
  if (data.text.trim().length < 40) return { clean: false, reason: "short" };
  if (/\(\([\w-]{6,24}\)\)/.test(data.text)) return { clean: false, reason: "block refs" };
  if (!hasAiSignals(data.text, data.html)) return { clean: false, reason: "no AI signals" };
  const uid = /block-input-.*?([\w-]{9})$/.exec(target.id)?.[1];
  if (!uid) return { clean: false, reason: "no block uid" };
  return { clean: true, uid };
}
