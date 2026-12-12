import * as Y from "yjs";
import { yXmlFragmentToProsemirrorJSON } from "y-prosemirror";
import type { Prisma } from "@/generated/prisma";
import { prisma } from "@/lib/prisma";
import { countWords } from "@/domain/momentum";
import { recordSceneWords } from "@/server/momentum";
import { createSceneYDocument, encodeSceneSnapshot, LEGACY_SEED_FRAGMENT, PROSEMIRROR_FRAGMENT, readManuscriptMetadata, restoreSceneDocument } from "./y-document";

const bytes = (value: Uint8Array) => Buffer.from(value);
const array = (value: Uint8Array | Buffer) => new Uint8Array(value);
const VERSION_INTERVAL_MS = 10 * 60_000;

/** The oldest document is canonical, so every reader and writer agrees on one copy. */
export function findSceneDocument(db: Prisma.TransactionClient | typeof prisma, sceneId: string, branchId?: string) {
  return db.sceneCollaborativeDocument.findFirst({ where: { sceneId, branchId: branchId ?? null }, orderBy: { createdAt: "asc" } });
}

/**
 * Creates the scene's collaborative document exactly once. An advisory lock serialises concurrent first
 * opens (Postgres treats NULL branch ids as distinct, so the unique index alone cannot). Documents
 * duplicated before this lock existed are merged into the canonical one — CRDT merges never lose edits.
 */
async function ensureDocument(sceneId: string, branchId?: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`scene-doc:${sceneId}:${branchId ?? "main"}`}))`;
    const documents = await tx.sceneCollaborativeDocument.findMany({ where: { sceneId, branchId: branchId ?? null }, orderBy: { createdAt: "asc" } });
    if (documents.length > 1) {
      const [canonical, ...duplicates] = documents;
      const merged = createSceneYDocument(sceneId);
      for (const doc of documents) Y.applyUpdate(merged, array(doc.snapshot), "merge-duplicates");
      const encoded = encodeSceneSnapshot(merged);
      const sequence = Math.max(...documents.map((doc) => doc.snapshotSequence));
      const saved = await tx.sceneCollaborativeDocument.update({ where: { id: canonical.id }, data: { snapshot: bytes(encoded.snapshot), stateVector: bytes(encoded.stateVector), snapshotSequence: sequence } });
      // Their content now lives in the canonical document. A duplicate still referenced by a branch override
      // cannot be deleted; it is harmless because readers always take the oldest document.
      for (const duplicate of duplicates) {
        const referenced = await tx.branchSceneOverride.count({ where: { OR: [{ branchDocumentId: duplicate.id }, { baseCheckpoint: { documentId: duplicate.id } }] } });
        if (!referenced) await tx.sceneCollaborativeDocument.delete({ where: { id: duplicate.id } });
      }
      return saved;
    }
    if (documents[0]) return documents[0];
    const scene = await tx.scene.findUniqueOrThrow({ where: { id: sceneId }, select: { manuscriptJson: true, manuscriptText: true } });
    const document = createSceneYDocument(sceneId, { json: scene.manuscriptJson as never, text: scene.manuscriptText });
    const encoded = encodeSceneSnapshot(document);
    return tx.sceneCollaborativeDocument.create({ data: { sceneId, branchId, snapshot: bytes(encoded.snapshot), stateVector: bytes(encoded.stateVector) } });
  });
}

type PMNode = { type?: string; text?: string; content?: PMNode[] };
const TEXTBLOCKS = new Set(["paragraph", "heading", "codeBlock", "code_block"]);
/** Same output as Tiptap's getText({ blockSeparator: "\n\n" }). */
export function manuscriptTextFromJson(doc: PMNode): string {
  const blocks: string[] = [];
  const inline = (node: PMNode): string => node.type === "text" ? node.text ?? "" : node.type === "hardBreak" || node.type === "hard_break" ? "\n" : (node.content ?? []).map(inline).join("");
  const walk = (node: PMNode) => { if (node.type && TEXTBLOCKS.has(node.type)) blocks.push(inline(node)); else (node.content ?? []).forEach(walk); };
  walk(doc);
  return blocks.join("\n\n");
}

/** Writes the collaborative document back to the scene, so export, search, review and progress see the real text. */
async function materializeScene(tx: Prisma.TransactionClient, sceneId: string, userId: string, document: Y.Doc) {
  const live = document.getXmlFragment(PROSEMIRROR_FRAGMENT);
  const fragment = live.length > 0 ? live : document.getXmlFragment(LEGACY_SEED_FRAGMENT);
  const json = fragment.length > 0 ? { type: "doc", ...yXmlFragmentToProsemirrorJSON(fragment) } as PMNode : (readManuscriptMetadata(document).json as PMNode | undefined);
  if (!json) return;
  const text = fragment.length > 0 ? manuscriptTextFromJson(json) : readManuscriptMetadata(document).text;
  const scene = await tx.scene.findUnique({ where: { id: sceneId }, select: { manuscriptText: true, revision: true } });
  if (!scene || scene.manuscriptText === text) return;
  const revision = scene.revision + 1;
  await tx.scene.update({ where: { id: sceneId }, data: { manuscriptJson: json as Prisma.InputJsonValue, manuscriptText: text, wordCount: countWords(text), revision, lastEditedAt: new Date() } });
  await recordSceneWords(tx, { sceneId, previousText: scene.manuscriptText, text });
  // Server-side safety net: one restorable version every ten minutes of writing.
  const last = await tx.manuscriptVersion.findFirst({ where: { sceneId }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  if (!last || Date.now() - last.createdAt.getTime() > VERSION_INTERVAL_MS) await tx.manuscriptVersion.create({ data: { sceneId, userId, revision, manuscriptJson: json as Prisma.InputJsonValue, manuscriptText: text } });
}

export async function synchronizeSceneDocument(input: {
  sceneId: string;
  branchId?: string;
  userId: string;
  clientStateVector: Uint8Array;
  updates: Array<{ mutationId: string; bytes: Uint8Array }>;
}) {
  const record = await ensureDocument(input.sceneId, input.branchId);
  return prisma.$transaction(async (tx) => {
    // Concurrent saves of one scene (two tabs, retries) must not both claim the next sequence number.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`scene-sync:${record.id}`}))`;
    const current = await tx.sceneCollaborativeDocument.findUniqueOrThrow({ where: { id: record.id } });
    const lastUpdate = await tx.sceneCollaborativeUpdate.findFirst({ where: { documentId: current.id }, orderBy: { sequence: "desc" }, select: { sequence: true } });
    const document = restoreSceneDocument(input.sceneId, array(current.snapshot));
    const existing = new Set((await tx.sceneCollaborativeUpdate.findMany({
      where: { documentId: current.id, mutationId: { in: input.updates.map((update) => update.mutationId) } },
      select: { mutationId: true },
    })).map((update) => update.mutationId));
    let sequence = Math.max(current.snapshotSequence, lastUpdate?.sequence ?? 0);
    const accepted: string[] = [];
    for (const update of input.updates) {
      if (existing.has(update.mutationId)) {
        accepted.push(update.mutationId);
        continue;
      }
      Y.applyUpdate(document, update.bytes, "client-sync");
      sequence += 1;
      await tx.sceneCollaborativeUpdate.create({
        data: { documentId: current.id, sequence, updateBytes: bytes(update.bytes), mutationId: update.mutationId, createdById: input.userId },
      });
      accepted.push(update.mutationId);
    }
    const encoded = encodeSceneSnapshot(document);
    await tx.sceneCollaborativeDocument.update({
      where: { id: current.id },
      data: { snapshot: bytes(encoded.snapshot), stateVector: bytes(encoded.stateVector), snapshotSequence: sequence },
    });
    if (!input.branchId && accepted.length > existing.size) await materializeScene(tx, input.sceneId, input.userId, document);
    return {
      snapshotSequence: sequence,
      stateVector: encoded.stateVector,
      update: Y.encodeStateAsUpdate(document, input.clientStateVector),
      acceptedMutationIds: accepted,
    };
  });
}

export async function checkpointSceneDocument(input: { sceneId: string; branchId?: string; sequence: number; userId: string; source: string }) {
  const record = await ensureDocument(input.sceneId, input.branchId);
  if (record.snapshotSequence !== input.sequence) throw Object.assign(new Error("Scene changed before checkpoint"), { code: "STALE_SCENE", currentSequence: record.snapshotSequence });
  const document = restoreSceneDocument(input.sceneId, array(record.snapshot));
  const manuscript = readManuscriptMetadata(document);
  if (!manuscript.json) throw Object.assign(new Error("Collaborative document has no manuscript snapshot"), { code: "MISSING_MANUSCRIPT" });
  return prisma.sceneDocumentCheckpoint.upsert({
    where: { documentId_sequence: { documentId: record.id, sequence: input.sequence } },
    create: {
      documentId: record.id,
      sequence: input.sequence,
      manuscriptJson: manuscript.json as never,
      manuscriptText: manuscript.text,
      wordCount: manuscript.text.trim().split(/\s+/).filter(Boolean).length,
      source: input.source,
      createdById: input.userId,
    },
    update: {},
  });
}
