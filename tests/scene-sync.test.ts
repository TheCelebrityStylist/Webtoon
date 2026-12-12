import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { prosemirrorJSONToYXmlFragment, yXmlFragmentToProsemirrorJSON } from "y-prosemirror";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { manuscriptTextFromJson } from "@/lib/storyworld/local-first/y-sync-server";
import { PROSEMIRROR_FRAGMENT } from "@/lib/storyworld/local-first/y-document";

const schema = getSchema([StarterKit]);
const doc = { type: "doc", content: [
  { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "The archive" }] },
  { type: "paragraph", content: [{ type: "text", text: "Lena slid the key" }, { type: "hardBreak" }, { type: "text", text: "into her coat." }] },
  { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "a note" }] }] }] },
  { type: "paragraph" },
] };

describe("scene materialisation", () => {
  it("extracts text the way the editor does (blocks separated by a blank line)", () => {
    expect(manuscriptTextFromJson(doc)).toBe("The archive\n\nLena slid the key\ninto her coat.\n\na note\n\n");
  });

  it("reads the fragment the editor binds to", () => {
    const ydoc = new Y.Doc();
    prosemirrorJSONToYXmlFragment(schema, doc, ydoc.getXmlFragment(PROSEMIRROR_FRAGMENT));
    expect(PROSEMIRROR_FRAGMENT).toBe("default"); // Tiptap Collaboration's default field
    const json = { type: "doc", ...yXmlFragmentToProsemirrorJSON(ydoc.getXmlFragment(PROSEMIRROR_FRAGMENT)) };
    expect(manuscriptTextFromJson(json)).toContain("Lena slid the key");
  });

  it("a client's later edits only apply once its earlier ones arrive — so clients must push state diffs", () => {
    const client = new Y.Doc();
    client.getMap("meta").set("sceneId", "s1"); // made before any listener is attached
    const server = new Y.Doc();
    const before = Y.encodeStateVector(client);
    client.getText("t").insert(0, "typed later");
    // Sending only the incremental update leaves it pending on the server…
    Y.applyUpdate(server, Y.encodeStateAsUpdate(client, before));
    expect(server.getText("t").toString()).toBe("");
    // …sending the diff against what the server holds delivers everything.
    Y.applyUpdate(server, Y.encodeStateAsUpdate(client, Y.encodeStateVector(server)));
    expect(server.getText("t").toString()).toBe("typed later");
  });
});
