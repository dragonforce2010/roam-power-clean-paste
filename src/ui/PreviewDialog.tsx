import { Button, Classes, Dialog } from "@blueprintjs/core";
import React from "react";
import { fill } from "../core/i18n";
import { outline, type CleanResult } from "../clean";
import type { Strings } from "../strings";

export type PreviewRequest =
  | { kind: "paste-box"; resolve: (data: { text: string; html: string } | null) => void }
  | { kind: "preview"; result: CleanResult; resolve: (ok: boolean) => void };

export class PreviewController {
  request: PreviewRequest | null = null;
  onChange: (() => void) | null = null;

  private show(request: PreviewRequest | null) {
    this.request = request;
    this.onChange?.();
  }

  pasteBox(): Promise<{ text: string; html: string } | null> {
    return new Promise((resolve) => this.show({ kind: "paste-box", resolve: (d) => (this.show(null), resolve(d)) }));
  }

  preview(result: CleanResult): Promise<boolean> {
    return new Promise((resolve) => this.show({ kind: "preview", result, resolve: (ok) => (this.show(null), resolve(ok)) }));
  }
}

export function PreviewDialog({ controller, t }: { controller: PreviewController; t: () => Strings }) {
  const [, setVersion] = React.useState(0);
  React.useEffect(() => {
    controller.onChange = () => setVersion((v) => v + 1);
    return () => {
      controller.onChange = null;
    };
  }, [controller]);
  const request = controller.request;
  if (!request) return null;
  const s = t();
  if (request.kind === "paste-box")
    return (
      <Dialog isOpen onClose={() => request.resolve(null)} title={s.appName} icon="clipboard" className="cpa-dialog">
        <div className={Classes.DIALOG_BODY}>
          <p className="cpa-muted">{s.pasteHint}</p>
          <textarea
            className="cpa-paste-box"
            autoFocus
            placeholder={s.pasteHere}
            aria-label={s.pasteHere}
            onPaste={(event) => {
              event.preventDefault();
              request.resolve({ text: event.clipboardData.getData("text/plain"), html: event.clipboardData.getData("text/html") });
            }}
          />
        </div>
      </Dialog>
    );
  const { result } = request;
  return (
    <Dialog isOpen onClose={() => request.resolve(false)} title={s.previewTitle} icon="clean" className="cpa-dialog">
      <div className={Classes.DIALOG_BODY}>
        <div className="cpa-stats">{fill(s.stats, { blocks: result.stats.blocks, citations: result.stats.citations, tables: result.stats.tables, math: result.stats.math, tags: result.stats.protectedTags })}</div>
        <pre className="cpa-preview">{outline(result.nodes)}</pre>
      </div>
      <div className={Classes.DIALOG_FOOTER}>
        <div className={Classes.DIALOG_FOOTER_ACTIONS}>
          <Button text={s.cancel} onClick={() => request.resolve(false)} />
          <Button intent="primary" icon="import" text={s.insert} disabled={!result.nodes.length} onClick={() => request.resolve(true)} />
        </div>
      </div>
    </Dialog>
  );
}
