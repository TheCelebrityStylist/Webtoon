"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as Y from "yjs";
import type { JSONContent } from "@tiptap/react";
import { HttpCollaborationTransport } from "@/lib/storyworld/local-first/collaboration-transport";
import { createSceneYDocument, encodeSceneSnapshot } from "@/lib/storyworld/local-first/y-document";
import { publishSaveStatus } from "@/lib/storyworld/local-first/save-status";

export function useCollaborativeScene(input: {
  projectId: string;
  sceneId: string;
  branchId?: string;
  initialJson: JSONContent;
  initialText: string;
  enabled: boolean;
}) {
  // Initial content seeds a newly opened scene only; parent autosave updates must never replace the Y.Doc.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const document = useMemo(() => createSceneYDocument(input.sceneId, { json: input.initialJson, text: input.initialText }), [input.branchId, input.sceneId]);
  const [status, setStatus] = useState<"local" | "syncing" | "synced" | "offline" | "conflict">("local");
  const [localHydrated, setLocalHydrated] = useState(!input.enabled);
  const [snapshotSequence, setSnapshotSequence] = useState(0);
  // The editor binds to the document only once it holds the server's copy (or the local copy while offline).
  // Binding to an empty document first makes the editor insert a blank paragraph that then merges into the
  // real text — one extra empty line per session.
  const [ready, setReady] = useState(!input.enabled);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transport = useMemo(() => new HttpCollaborationTransport(input.projectId), [input.projectId]);

  useEffect(() => {
    if (!input.enabled) return;
    let active = true;
    let persistence: { destroy: () => Promise<void>; once: (name: string, callback: () => void) => void } | undefined;
    void import("y-indexeddb").then(({ IndexeddbPersistence }) => {
      if (!active) return;
      persistence = new IndexeddbPersistence(`morrow:${input.projectId}:${input.branchId ?? "main"}:${input.sceneId}`, document);
      persistence.once("synced", () => { if (active) setLocalHydrated(true); });
    });
    return () => {
      active = false;
      void persistence?.destroy();
    };
  }, [document, input.branchId, input.enabled, input.projectId, input.sceneId]);

  useEffect(() => {
    if (!input.enabled) return;
    let active = true;
    // What the server is known to hold. Every push sends the full difference against it, so an edit
    // made before this listener existed (or lost to a failed request) is always delivered — Yjs cannot
    // apply a client's later edits until it has all of that client's earlier ones.
    let serverVector: Uint8Array | null = null;
    let inFlight = false;
    let dirty = false;
    const push = async () => {
      if (inFlight) { dirty = true; return; }
      if (!navigator.onLine) { setStatus("offline"); return; }
      inFlight = true; dirty = false;
      setStatus("syncing");
      const bytes = serverVector ? Y.encodeStateAsUpdate(document, serverVector) : Y.encodeStateAsUpdate(document);
      try {
        const result = await transport.sync({
          sceneId: input.sceneId,
          branchId: input.branchId,
          stateVector: Y.encodeStateVector(document),
          updates: bytes.length > 2 ? [{ mutationId: crypto.randomUUID(), bytes }] : [],
        });
        Y.applyUpdate(document, result.update, "server-sync");
        serverVector = result.stateVector;
        if (active) { setSnapshotSequence(result.snapshotSequence); setStatus(dirty ? "local" : "synced"); setReady(true); }
      } catch {
        dirty = true;
        if (active) setStatus(navigator.onLine ? "conflict" : "offline");
      } finally {
        inFlight = false;
        if (dirty && active) { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => void push(), navigator.onLine ? 1500 : 5000); }
      }
    };
    const update = (_bytes: Uint8Array, origin: unknown) => {
      if (origin === "server-sync" || origin === "server-snapshot") return;
      setStatus(navigator.onLine ? "local" : "offline");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void push(), 350);
    };
    document.on("update", update);
    const reconnect = () => void push();
    addEventListener("online", reconnect);
    // Flush before the tab closes or is hidden so the last sentence is never left only in the browser.
    const hide = () => { if (globalThis.document.visibilityState === "hidden") void push(); };
    globalThis.document.addEventListener("visibilitychange", hide);
    void push();
    // Offline or a slow network must never lock the writer out: fall back to the local copy.
    const fallback = setTimeout(() => { if (active) setReady(true); }, navigator.onLine ? 6000 : 800);
    return () => {
      clearTimeout(fallback);
      active = false;
      document.off("update", update);
      removeEventListener("online", reconnect);
      globalThis.document.removeEventListener("visibilitychange", hide);
      if (timer.current) clearTimeout(timer.current);
      void push();
    };
  }, [document, input.branchId, input.enabled, input.sceneId, transport]);

  // The studio header shows the real state of the writer's words, and warns before closing with unsaved text.
  useEffect(() => {
    if (!input.enabled) return;
    publishSaveStatus(status);
    const unsaved = status === "local" || status === "syncing" || status === "conflict";
    const warn = (event: BeforeUnloadEvent) => { if (unsaved) { event.preventDefault(); event.returnValue = ""; } };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [input.enabled, status]);
  useEffect(() => () => publishSaveStatus(null), []);

  return { document, status, localHydrated, ready: ready && localHydrated, snapshotSequence, snapshot: () => encodeSceneSnapshot(document) };
}
