/**
 * Writes a cleaned block tree next to the target block. An empty target is reused for the
 * first block. Everything written is recorded, so Undo can remove it, except for the blocks
 * that were changed or added to since, and restore the target.
 */
import type { Graph } from "./core/graph";
import type { RoamNode } from "./clean";

/** A block as the paste wrote it, to tell later whether it was changed. */
interface Written {
  text: string;
  heading: number | null;
  parentUid: string;
}

export interface InsertRecord {
  targetUid: string;
  before: string;
  beforeHeading: number | null;
  beforeOpen: boolean;
  /** Children the target already had. */
  beforeChildren: string[];
  reused: boolean;
  /** Top-level pasted blocks (under the target when it was reused, or after it). */
  roots: string[];
  /** Every block the paste wrote, by uid, including a reused target. */
  written: Map<string, Written>;
}

const props = (node: RoamNode) => ({ ...(node.heading ? { heading: node.heading } : {}), ...(node.open === false ? { open: false } : {}) });
const written = (node: RoamNode, parentUid: string): Written => ({ text: node.text, heading: node.heading ?? null, parentUid });

/** The insert failed. `left` is set when what was already written could not be removed: Undo can finish that. */
export class InsertError extends Error {
  constructor(
    cause: unknown,
    readonly left: InsertRecord | null,
  ) {
    super(cause instanceof Error ? cause.message : String(cause));
  }
}

async function createTree(graph: Graph, record: InsertRecord, parentUid: string, order: number | "last", node: RoamNode, isRoot = false): Promise<void> {
  const uid = await graph.createBlock(parentUid, order, { string: node.text, ...props(node) });
  // Recorded at once: a failure further down must still find this block.
  record.written.set(uid, written(node, parentUid));
  if (isRoot) record.roots.push(uid);
  for (const child of node.children) await createTree(graph, record, uid, "last", child);
}

/** Writes all nodes or, when a write fails, none: what was written is removed again. Throws `InsertError`. */
export async function insertNodes(graph: Graph, targetUid: string, nodes: RoamNode[]): Promise<InsertRecord> {
  const target = graph.block(targetUid);
  if (!target?.parentUid) throw new Error("The target block no longer exists.");
  const record: InsertRecord = {
    targetUid,
    before: target.string,
    beforeHeading: target.heading,
    beforeOpen: target.open,
    beforeChildren: target.childUids,
    reused: false,
    roots: [],
    written: new Map(),
  };
  if (!nodes.length) return record;
  try {
    await writeNodes(graph, record, nodes);
  } catch (error) {
    const left = await undoInsert(graph, record).then(
      () => null,
      () => record,
    );
    throw new InsertError(error, left);
  }
  return record;
}

async function writeNodes(graph: Graph, record: InsertRecord, nodes: RoamNode[]): Promise<void> {
  const { targetUid } = record;
  const target = graph.block(targetUid);
  if (!target?.parentUid) throw new Error("The target block no longer exists.");
  let rest = nodes;
  if (!target.string.trim()) {
    const [first, ...others] = nodes;
    record.reused = true;
    await graph.updateBlock(targetUid, { string: first.text, ...props(first), heading: first.heading ?? 0 });
    record.written.set(targetUid, written(first, target.parentUid));
    for (const child of first.children) await createTree(graph, record, targetUid, "last", child, true);
    rest = others;
  }
  let order = target.order + 1;
  for (const node of rest) await createTree(graph, record, target.parentUid, order++, node, true);
}

/**
 * Removes what the paste wrote. A block that was edited or moved since stays with everything
 * under it; a block that got new children stays too, and so do the blocks above it.
 * Returns true when something was kept.
 */
export async function undoInsert(graph: Graph, record: InsertRecord): Promise<boolean> {
  const edited = (uid: string): boolean => {
    const block = graph.block(uid);
    const was = record.written.get(uid);
    return !!block && !!was && (block.string.trim() !== was.text.trim() || block.heading !== was.heading || block.parentUid !== was.parentUid);
  };
  const childUids = (uid: string) => (graph.block(uid)?.childUids ?? []).filter((id) => uid !== record.targetUid || !record.beforeChildren.includes(id));
  const keeps = (uid: string): boolean => edited(uid) || childUids(uid).some((id) => !record.written.has(id) || keeps(id));

  // Decide everything first, then write.
  const remove: string[] = [];
  let kept = [...record.written.keys()].some(edited);
  const visit = (uid: string) => {
    if (!graph.block(uid)) return;
    if (!keeps(uid)) {
      if (uid !== record.targetUid) remove.push(uid);
      else remove.push(...childUids(uid));
      return;
    }
    kept = true;
    if (!edited(uid)) childUids(uid).filter((id) => record.written.has(id)).forEach(visit);
  };
  const restoreTarget = record.reused && !!graph.block(record.targetUid) && !keeps(record.targetUid);
  if (record.reused) visit(record.targetUid);
  for (const uid of record.roots) if (!record.reused || record.written.get(uid)?.parentUid !== record.targetUid) visit(uid);

  for (const uid of remove.reverse()) await graph.deleteBlock(uid);
  if (restoreTarget) await graph.updateBlock(record.targetUid, { string: record.before, heading: record.beforeHeading ?? 0, open: record.beforeOpen });
  return kept;
}

/** Undo, then add the raw clipboard text as plain text: to the target block, or after it when the target keeps pasted text. */
export async function pasteRaw(graph: Graph, record: InsertRecord, raw: string): Promise<boolean> {
  const kept = await undoInsert(graph, record);
  const target = graph.block(record.targetUid);
  if (!target?.parentUid) return kept;
  if (record.reused && target.string.trim() !== record.before.trim()) await graph.createBlock(target.parentUid, target.order + 1, { string: raw });
  else await graph.updateBlock(record.targetUid, { string: target.string.trim() ? `${target.string} ${raw}` : raw });
  return kept;
}
