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

async function createTree(graph: Graph, record: InsertRecord, parentUid: string, order: number | "last", node: RoamNode): Promise<string> {
  const uid = await graph.createBlock(parentUid, order, { string: node.text, ...props(node) });
  record.written.set(uid, written(node, parentUid));
  for (const child of node.children) await createTree(graph, record, uid, "last", child);
  return uid;
}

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
  let rest = nodes;
  if (!target.string.trim()) {
    const [first, ...others] = nodes;
    record.reused = true;
    await graph.updateBlock(targetUid, { string: first.text, ...props(first) });
    record.written.set(targetUid, written(first, target.parentUid));
    for (const child of first.children) record.roots.push(await createTree(graph, record, targetUid, "last", child));
    rest = others;
  }
  let order = target.order + 1;
  for (const node of rest) record.roots.push(await createTree(graph, record, target.parentUid, order++, node));
  return record;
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
