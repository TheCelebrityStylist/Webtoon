"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpenText, Boxes, CalendarRange, ChevronsLeft, ChevronsRight, Gauge, Globe2, House, Kanban, LibraryBig,
  MapPin, PenLine, Plus, Search, Settings2, ShieldCheck, UsersRound, type LucideIcon,
} from "lucide-react";
import { quickCreate } from "@/app/actions/create";
import { SAVE_STATUS_EVENT, saveStatusLabel, type SceneSaveStatus } from "@/lib/storyworld/local-first/save-status";

type SearchItem = { id: string; label: string; detail: string; href: string; type: string };
type Area = { slug: string; label: string; icon: LucideIcon };

const groups: { label: string | null; areas: Area[] }[] = [
  { label: null, areas: [{ slug: "overview", label: "Home", icon: House }, { slug: "chapters", label: "Manuscript", icon: PenLine }, { slug: "plan", label: "Plan", icon: Kanban }] },
  { label: "Story world", areas: [{ slug: "characters", label: "Characters", icon: UsersRound }, { slug: "places", label: "Places", icon: MapPin }, { slug: "world", label: "Objects & rules", icon: Globe2 }, { slug: "timeline", label: "Timeline", icon: CalendarRange }] },
  { label: "Craft", areas: [{ slug: "progress", label: "Progress", icon: Gauge }, { slug: "review", label: "Review", icon: ShieldCheck }, { slug: "search", label: "Search", icon: Search }] },
];
const creates = [
  ["scene", "Scene", "A new piece of prose"], ["chapter", "Chapter", "Add structure"], ["character", "Character", "Only a name is required"],
  ["place", "Place", "Somewhere the story happens"], ["event", "Timeline event", "Something that happens in story time"],
  ["object", "Object", "Track who has it and where"], ["thread", "Plot thread", "Connect scenes across the book"],
] as const;
const COLLAPSE_KEY = "morrow:sidebar-collapsed";

export function StudioWorkspaceChrome({ projectId, projectTitle, children, items }: { projectId: string; projectTitle: string; children: React.ReactNode; items: SearchItem[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const [saveStatus, setSaveStatus] = useState<SceneSaveStatus | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [kind, setKind] = useState<(typeof creates)[number][0]>("scene");
  const [query, setQuery] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const palette = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const listen = (event: Event) => setSaveStatus((event as CustomEvent<SceneSaveStatus | null>).detail);
    addEventListener(SAVE_STATUS_EVENT, listen);
    try { setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1"); } catch { /* storage unavailable */ }
    return () => removeEventListener(SAVE_STATUS_EVENT, listen);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "k") { event.preventDefault(); setPaletteOpen(true); }
      if (mod && event.key.toLowerCase() === "j") { event.preventDefault(); setCreateOpen(true); }
      if (mod && event.key === "\\") { event.preventDefault(); toggle(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });
  useEffect(() => { if (createOpen) dialog.current?.showModal(); else dialog.current?.close(); }, [createOpen]);
  useEffect(() => { if (paletteOpen) palette.current?.showModal(); else palette.current?.close(); }, [paletteOpen]);

  const toggle = () => setCollapsed(value => { try { localStorage.setItem(COLLAPSE_KEY, value ? "0" : "1"); } catch { /* ignore */ } return !value; });
  const results = useMemo(() => items.filter(item => `${item.label} ${item.detail} ${item.type}`.toLowerCase().includes(query.toLowerCase())).slice(0, 12), [items, query]);
  const base = `/studio/projects/${projectId}`;
  const current = groups.flatMap(g => g.areas).find(area => pathname.includes(`/${area.slug}`)) ?? (pathname.endsWith("/settings") ? { label: "Settings" } : null);

  return (
    <div className="workspace-shell" data-collapsed={collapsed || undefined}>
      <aside className="m-side" aria-label="Project navigation">
        <div className="m-side-head">
          <Link href="/studio/projects" className="m-side-project" title="All projects">
            <span className="m-monogram" aria-hidden>{projectTitle.trim().charAt(0).toUpperCase() || "M"}</span>
            <span className="m-side-label"><small>Morrow</small><strong>{projectTitle}</strong></span>
          </Link>
        </div>
        <button className="m-side-search" onClick={() => setPaletteOpen(true)}>
          <Search size={16} aria-hidden /><span className="m-side-label">Jump to…</span><kbd className="m-side-label">⌘K</kbd>
        </button>
        <nav className="m-side-nav" aria-label="Project areas">
          {groups.map(group => (
            <div key={group.label ?? "main"} className="m-side-group">
              {group.label && <p className="m-side-label">{group.label}</p>}
              {group.areas.map(({ slug, label, icon: Icon }) => (
                <Link key={slug} href={`${base}/${slug}`} aria-current={pathname.includes(`/${slug}`) ? "page" : undefined} title={collapsed ? label : undefined}>
                  <Icon size={17} strokeWidth={1.8} aria-hidden /><span className="m-side-label">{label}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="m-side-foot">
          <button className="m-side-create" onClick={() => setCreateOpen(true)}><Plus size={17} aria-hidden /><span className="m-side-label">New</span><kbd className="m-side-label">⌘J</kbd></button>
          <Link href={`${base}/settings`} aria-current={pathname.endsWith("/settings") ? "page" : undefined} title={collapsed ? "Project settings" : undefined}><Settings2 size={17} strokeWidth={1.8} aria-hidden /><span className="m-side-label">Project settings</span></Link>
          <Link href="/studio/projects" title={collapsed ? "All projects" : undefined}><LibraryBig size={17} strokeWidth={1.8} aria-hidden /><span className="m-side-label">All projects</span></Link>
          <button className="m-side-collapse" onClick={toggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title="Toggle sidebar (⌘\\)">
            {collapsed ? <ChevronsRight size={16} aria-hidden /> : <ChevronsLeft size={16} aria-hidden />}
          </button>
        </div>
      </aside>

      <section className="workspace-frame">
        <header className="m-topbar">
          <p>{current?.label ?? projectTitle}</p>
          {saveStatus && <span className="m-save" data-state={saveStatus} role="status"><i aria-hidden />{saveStatusLabel[saveStatus]}</span>}
        </header>
        {children}
      </section>

      <dialog ref={dialog} className="m-dialog create-dialog" onClose={() => setCreateOpen(false)} aria-labelledby="create-title">
        <header><h2 id="create-title">Add to {projectTitle}</h2><button onClick={() => setCreateOpen(false)} aria-label="Close">×</button></header>
        <div className="create-grid">
          <nav aria-label="What to add">
            {creates.map(([value, label, description]) => (
              <button key={value} aria-pressed={kind === value} onClick={() => setKind(value)}><b>{label}</b><span>{description}</span></button>
            ))}
          </nav>
          <form action={quickCreate}>
            <input type="hidden" name="projectId" value={projectId} />
            <input type="hidden" name="kind" value={kind} />
            <label><span>Name</span><input name="name" autoFocus required maxLength={160} placeholder={`Name this ${creates.find(item => item[0] === kind)?.[1].toLowerCase()}`} /></label>
            <label><span>{kind === "character" ? "Role" : kind === "place" ? "Short description" : kind === "object" ? "Object type" : "Note"} <em>optional</em></span><textarea name="detail" placeholder="Everything else can come later." /></label>
            <footer><button type="button" onClick={() => setCreateOpen(false)}>Cancel</button><button type="submit">Add {creates.find(item => item[0] === kind)?.[1].toLowerCase()}</button></footer>
          </form>
        </div>
      </dialog>

      <dialog ref={palette} className="m-dialog command-dialog" onClose={() => setPaletteOpen(false)} aria-label="Jump to">
        <header><Search size={18} aria-hidden /><input aria-label="Search scenes, characters and places" value={query} onChange={event => setQuery(event.target.value)} placeholder="Scene, character, place…" autoFocus /><kbd>Esc</kbd></header>
        <section>
          <button onClick={() => { setPaletteOpen(false); setCreateOpen(true); }}><Plus size={16} aria-hidden /><span><b>Add something new</b><small>Scene, chapter, character, place…</small></span><kbd>⌘J</kbd></button>
          {results.map(item => (
            <button key={`${item.type}-${item.id}`} onClick={() => { setPaletteOpen(false); router.push(item.href); }}>
              {item.type === "scene" ? <BookOpenText size={16} aria-hidden /> : item.type === "character" ? <UsersRound size={16} aria-hidden /> : item.type === "location" || item.type === "place" ? <MapPin size={16} aria-hidden /> : <Boxes size={16} aria-hidden />}
              <span><b>{item.label}</b><small>{item.detail}</small></span>
            </button>
          ))}
        </section>
      </dialog>
    </div>
  );
}
