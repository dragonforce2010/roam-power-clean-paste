/**
 * Writes a cleaned block tree next to the target block. An empty target is reused for the
 * first block. Everything written is recorded so one Undo removes it and restores the target.
 */
import type { Graph } from "./core/graph";
import type { RoamNode } from "./clean";

export interface InsertRecord {
  targetUid: string;
  before: string;
  beforeHeading: number | null;
  beforeOpen: boolean;
  reused: boolean;
  /** Uids to delete on undo (each removes its subtree). */
  roots: string[];
}

const props = (node: RoamNode) => ({ ...(node.heading ? { heading: node.heading } : {}), ...(node.open === false ? { open: false } : {}) });

async function createTree(graph: Graph, parentUid: string, order: number | "last", node: RoamNode): Promise<string> {
  const uid = await graph.createBlock(parentUid, order, { string: node.text, ...props(node) });
  for (const child of node.children) await createTree(graph, uid, "last", child);
  return uid;
}

export async function insertNodes(graph: Graph, targetUid: string, nodes: RoamNode[]): Promise<InsertRecord> {
  const target = graph.block(targetUid);
  if (!target?.parentUid) throw new Error("The target block no longer exists.");
  const record: InsertRecord = { targetUid, before: target.string, beforeHeading: target.heading, beforeOpen: target.open, reused: false, roots: [] };
  if (!nodes.length) return record;
  let rest = nodes;
  if (!target.string.trim()) {
    const [first, ...others] = nodes;
    record.reused = true;
    await graph.updateBlock(targetUid, { string: first.text, ...props(first) });
    for (const child of first.children) record.roots.push(await createTree(graph, targetUid, "last", child));
    rest = others;
  }
  let order = target.order + 1;
  for (const node of rest) record.roots.push(await createTree(graph, target.parentUid, order++, node));
  return record;
}

export async function undoInsert(graph: Graph, record: InsertRecord): Promise<void> {
  for (const uid of [...record.roots].reverse()) if (graph.block(uid)) await graph.deleteBlock(uid);
  if (record.reused && graph.block(record.targetUid)) await graph.updateBlock(record.targetUid, { string: record.before, heading: record.beforeHeading ?? 0, open: record.beforeOpen });
}

/** Undo, then put the raw clipboard text into the target block as plain text. */
export async function pasteRaw(graph: Graph, record: InsertRecord, raw: string): Promise<void> {
  await undoInsert(graph, record);
  const before = record.before.trim();
  await graph.updateBlock(record.targetUid, { string: before ? `${record.before} ${raw}` : raw });
}
