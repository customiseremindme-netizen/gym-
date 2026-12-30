"use client";

import { ArrowLeft, CircleAlert, ExternalLink, Eye, EyeOff, GripVertical, Monitor, Plus, Redo2, Smartphone, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { publishHomeAction, saveHomeDraftAction } from "@/app/admin/_actions/store";
import { useToast } from "@/components/ui/toast";
import type { PickItem } from "@/lib/admin/pick-types";
import type { Homepage } from "@/lib/admin/storefront";
import { ask } from "@/lib/ask";
import type { FromPreview, ToPreview } from "@/lib/cms/preview-talk";
import { MAX_SECTIONS, newSection, sectionProblems, sectionWords, type Content, type SectionDraft } from "@/lib/cms/section-draft";
import { sectionInfo, SECTION_TYPES, type SectionType } from "@/lib/cms/sections";
import { cn } from "@/lib/utils";
import { Button, LinkButton, Spinner, TextLink } from "../ui/button";
import { Menu, type MenuItem } from "../ui/menu";
import { Modal } from "../ui/modal";
import { IconButton } from "../ui/picker";
import { SectionFields } from "./section-fields";
import { SectionSketch } from "./section-sketch";
import { ShopFrame, type Device } from "./shop-frame";

type History = { past: SectionDraft[][]; now: SectionDraft[]; next: SectionDraft[][] };
type Chosen = { section: string } | { around: "menu" | "footer" } | null;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const STEPS = 60;

/** Arranges the homepage beside a live preview. Everything is kept as a draft by itself; "Publish" shows it to visitors. */
export function HomepageEditor({ home, known }: { home: Homepage; known: PickItem[] }) {
  const toast = useToast();
  const router = useRouter();
  const [history, setHistory] = useState<History>({ past: [], now: home.draft, next: [] });
  const [stored, setStored] = useState({ list: home.draft, mark: home.mark as string | null });
  const [live, setLive] = useState(home.live);
  const [saving, setSaving] = useState(false);
  const [trouble, setTrouble] = useState<"lost" | "conflict" | null>(null);
  const [publishing, setPublishing] = useState<"no" | "soon" | "now">("no");
  const [chosen, setChosen] = useState<Chosen>(null);
  const [checked, setChecked] = useState(false);
  const [device, setDevice] = useState<Device>("desktop");
  const [side, setSide] = useState<"edit" | "preview">("edit");
  const [adding, setAdding] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [drawing, setDrawing] = useState(true);
  const frame = useRef<HTMLIFrameElement>(null);
  const lastStep = useRef({ what: "", at: 0 });

  const list = history.now;
  const unsaved = !same(list, stored.list);
  const changed = !same(list, live);
  const section = chosen && "section" in chosen ? list.find((s) => s.key === chosen.section) : undefined;
  const problems = checked && section ? sectionProblems(section) : {};

  const tell = (message: ToPreview) => frame.current?.contentWindow?.postMessage(message, window.location.origin);

  // ---- Changing and undoing ----

  /** `what` names the change: typing on in one field stays one step back. */
  const change = (next: SectionDraft[], what: string) => {
    const now = Date.now();
    const goesOn = lastStep.current.what === what && now - lastStep.current.at < 1500;
    lastStep.current = { what, at: now };
    setHistory((h) => ({ past: goesOn ? h.past : [...h.past, h.now].slice(-STEPS), now: next, next: [] }));
  };
  const undo = () => {
    lastStep.current = { what: "", at: 0 };
    setHistory((h) => (h.past.length ? { past: h.past.slice(0, -1), now: h.past.at(-1)!, next: [h.now, ...h.next] } : h));
  };
  const redo = () => {
    lastStep.current = { what: "", at: 0 };
    setHistory((h) => (h.next.length ? { past: [...h.past, h.now], now: h.next[0]!, next: h.next.slice(1) } : h));
  };

  const choose = (key: string | null) => {
    setChosen(key ? { section: key } : null);
    tell({ do: "show", key });
  };
  const edit = (key: string, patch: Content, what: string) =>
    change(
      list.map((s) => (s.key === key ? { ...s, content: { ...s.content, ...patch } } : s)),
      `${key}.${what}`,
    );
  const show = (s: SectionDraft, visible: boolean) =>
    change(
      list.map((x) => (x.key === s.key ? { ...x, visible } : x)),
      `${s.key}.visible`,
    );
  const move = (from: number, to: number) => {
    if (to < 0 || to >= list.length || from === to) return;
    const next = [...list];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next, "order");
  };
  const add = (type: SectionType) => {
    const made = newSection(type, list.map((s) => s.key));
    // Under the section that is open, otherwise at the end.
    const at = section ? list.indexOf(section) + 1 : list.length;
    change([...list.slice(0, at), made, ...list.slice(at)], `add.${made.key}`);
    setChosen({ section: made.key });
    setAdding(false);
  };
  const copy = (s: SectionDraft) => {
    const made = { ...newSection(s.type, list.map((x) => x.key)), visible: s.visible, content: structuredClone(s.content) };
    const at = list.indexOf(s) + 1;
    change([...list.slice(0, at), made, ...list.slice(at)], `add.${made.key}`);
    setChosen({ section: made.key });
  };
  const remove = (s: SectionDraft) => {
    change(
      list.filter((x) => x.key !== s.key),
      `remove.${s.key}`,
    );
    choose(null);
    toast(`${sectionInfo(s.type).label} removed.`, { action: { label: "Undo", onClick: undo } });
  };

  // ---- Keeping the draft ----

  const keep = async (sections: SectionDraft[], mark: string | null) => {
    setSaving(true);
    const answer = await ask(saveHomeDraftAction(sections, mark));
    setSaving(false);
    if (answer.ok) {
      setStored({ list: sections, mark: answer.data!.mark });
      setTrouble(null);
      setDrawing(true);
      tell({ do: "refresh" });
    } else if (answer.errors?.conflict) {
      setTrouble("conflict");
      setPublishing("no");
    } else {
      if (!trouble) toast(answer.message ?? "Your changes could not be kept.", { tone: "bad" });
      setTrouble("lost");
      setPublishing("no");
    }
    return answer.ok;
  };
  const keepNow = useEffectEvent(() => void keep(list, stored.mark));

  useEffect(() => {
    if (!unsaved || saving || trouble === "conflict") return;
    const timer = setTimeout(keepNow, trouble ? 5000 : publishing === "soon" ? 0 : 450);
    return () => clearTimeout(timer);
  }, [list, unsaved, saving, trouble, publishing]);

  // ---- Publishing ----

  const publish = () => {
    const open = list.find((s) => Object.keys(sectionProblems(s)).length);
    if (open) {
      setChecked(true);
      choose(open.key);
      setSide("edit");
      toast(`“${sectionInfo(open.type).label}” isn't finished yet.`, { tone: "bad" });
      return;
    }
    setPublishing("soon");
  };
  const publishNow = useEffectEvent(async () => {
    setPublishing("now");
    const answer = await ask(publishHomeAction(stored.mark));
    setPublishing("no");
    toast(answer.message ?? "Could not publish.", { tone: answer.ok ? undefined : "bad" });
    if (answer.ok) {
      setLive(stored.list);
      setChecked(false);
    } else if (answer.errors?.conflict) setTrouble("conflict");
  });
  // Waits until the last change is kept.
  useEffect(() => {
    if (publishing !== "soon" || unsaved || saving) return;
    const timer = setTimeout(publishNow, 0);
    return () => clearTimeout(timer);
  }, [publishing, unsaved, saving]);

  // ---- The page inside ----

  const heard = useEffectEvent((message: FromPreview) => {
    if (message.did === "pick") {
      choose(message.key);
      setSide("edit");
    } else if (message.did === "around") {
      setChosen({ around: message.part });
      tell({ do: "show", key: null });
      setSide("edit");
    } else {
      setDrawing(false);
      tell({ do: "show", key: section?.key ?? null });
    }
  });
  useEffect(() => {
    const hear = (e: MessageEvent<FromPreview>) => {
      if (e.origin === window.location.origin && e.source === frame.current?.contentWindow) heard(e.data);
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, []);

  // Closing the window in the moment before a change is kept would lose it.
  useEffect(() => {
    if (!unsaved) return;
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [unsaved]);

  const state = trouble ? "Not saved. Trying again…" : saving || unsaved ? "Saving…" : changed ? "Draft saved. Visitors don't see it yet." : "Visitors see this version";
  const dark = "text-white hover:bg-white/15 hover:text-white disabled:opacity-45 md:size-8";

  return (
    <div data-fullscreen className="flex h-dvh flex-col overflow-hidden bg-ad-page">
      <header className="z-20 flex h-14 shrink-0 items-center gap-2 bg-ad-bar px-2 text-white sm:px-3">
        <Link
          href="/admin/store"
          aria-label="Leave the editor"
          title="Leave the editor"
          onClick={(e) => {
            if (!unsaved) return;
            e.preventDefault();
            void keep(list, stored.mark).then((ok) => ok && router.push("/admin/store"));
          }}
          className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-white/15"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <div className="min-w-0 flex-1 lg:w-[19rem] lg:flex-none">
          <h1 className="truncate font-semibold">Homepage</h1>
          <p role="status" className={cn("truncate text-xs", trouble ? "font-medium text-[#ffb3a8]" : "text-white/70")}>
            {state}
          </p>
        </div>
        <div className="mx-auto hidden items-center gap-1 lg:flex">
          <IconButton label="Undo" onClick={undo} disabled={!history.past.length} className={dark}>
            <Undo2 aria-hidden className="size-4.5" />
          </IconButton>
          <IconButton label="Redo" onClick={redo} disabled={!history.next.length} className={dark}>
            <Redo2 aria-hidden className="size-4.5" />
          </IconButton>
          <span aria-hidden className="mx-2 h-5 w-px bg-white/25" />
          <DeviceSwitch device={device} onChange={setDevice} />
        </div>
        <a href="/" target="_blank" rel="noreferrer" aria-label="Open your shop in a new tab" title="Open your shop in a new tab" className="hidden size-9 place-items-center rounded-lg hover:bg-white/15 sm:grid">
          <ExternalLink aria-hidden className="size-4.5" />
        </a>
        <Button onClick={() => setDiscarding(true)} disabled={!changed || publishing !== "no"} className="bg-white/15 text-white shadow-none hover:bg-white/25 active:bg-white/30 disabled:bg-white/10 disabled:text-white/45 max-sm:hidden">
          Discard changes
        </Button>
        <Button onClick={publish} busy={publishing !== "no"} disabled={!changed} className="disabled:bg-white/25 disabled:text-white/60">
          Publish
        </Button>
        <span className="sm:hidden">
          <Menu
            iconOnly
            label="More"
            look={{ variant: "quiet" }}
            className="text-white hover:bg-white/15"
            items={[
              { label: "Undo", disabled: !history.past.length, onSelect: undo },
              { label: "Redo", disabled: !history.next.length, onSelect: redo },
              { label: "Open your shop", icon: "open", href: "/", newTab: true, line: true },
              { label: "Discard changes", icon: "delete", tone: "critical", disabled: !changed || publishing !== "no", line: true, onSelect: () => setDiscarding(true) },
            ]}
          />
        </span>
      </header>

      <div className="relative flex min-h-0 flex-1">
        <aside aria-label="Sections" className="flex w-full min-w-0 flex-col border-ad-line bg-white lg:w-[22.5rem] lg:shrink-0 lg:border-r">
          {section ? (
            <SectionPanel
              key={section.key}
              section={section}
              index={list.indexOf(section)}
              count={list.length}
              problems={problems}
              known={known}
              onBack={() => choose(null)}
              onEdit={(patch, what) => edit(section.key, patch, what)}
              onShow={(visible) => show(section, visible)}
              onMove={(to) => move(list.indexOf(section), to)}
              onCopy={() => copy(section)}
              onRemove={() => remove(section)}
              full={list.length >= MAX_SECTIONS}
            />
          ) : chosen && "around" in chosen ? (
            <AroundPanel part={chosen.around} onBack={() => setChosen(null)} />
          ) : (
            <SectionList list={list} checked={checked} onChoose={choose} onShow={show} onMove={move} onCopy={copy} onRemove={remove} onAdd={() => setAdding(true)} />
          )}
        </aside>

        <div className={cn("flex min-w-0 flex-1 flex-col bg-ad-page max-lg:absolute max-lg:inset-0 max-lg:z-10", side === "edit" && "max-lg:invisible")}>
          <div aria-hidden className={cn("h-0.5 shrink-0 overflow-hidden transition-opacity", drawing || saving ? "opacity-100" : "opacity-0")}>
            <div className="h-full w-1/3 animate-[slide_1.1s_ease-in-out_infinite] bg-ad-link" />
          </div>
          <div className={cn("grid min-h-0 flex-1", device === "phone" ? "place-items-center lg:p-4" : "lg:p-4 lg:pt-3.5")}>
            <ShopFrame
              ref={frame}
              src="/preview/home"
              title="Preview of your homepage"
              device={device}
              className={cn("size-full", device === "phone" ? "lg:max-h-[53rem] lg:max-w-[24.5rem] lg:rounded-[1.6rem] lg:shadow-[0_0_0_7px_#1a1a1a]" : "lg:rounded-lg lg:shadow-ad-card")}
            />
          </div>
        </div>
      </div>

      <nav aria-label="View" className="grid shrink-0 grid-cols-2 border-t border-ad-line bg-white lg:hidden">
        {(["edit", "preview"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={side === v}
            onClick={() => {
              setSide(v);
              if (v === "preview") setDevice("phone");
              tell({ do: "show", key: section?.key ?? null });
            }}
            className="min-h-13 border-t-2 border-transparent font-semibold text-ad-sub aria-pressed:border-ad-text aria-pressed:text-ad-text"
          >
            {v === "edit" ? "Sections" : "Preview"}
          </button>
        ))}
      </nav>

      <AddSection open={adding} onClose={() => setAdding(false)} used={list.map((s) => s.type)} onAdd={add} />
      <Modal
        open={discarding}
        onClose={() => setDiscarding(false)}
        title="Discard your changes?"
        footer={
          <>
            <Button onClick={() => setDiscarding(false)}>Keep them</Button>
            <Button
              variant="critical"
              onClick={() => {
                change(live, "discard");
                setChecked(false);
                choose(null);
                setDiscarding(false);
                toast("Back to the version visitors see.", { action: { label: "Undo", onClick: undo } });
              }}
            >
              Discard changes
            </Button>
          </>
        }
      >
        The homepage goes back to what visitors see now.
      </Modal>
      <Modal
        open={trouble === "conflict"}
        onClose={() => {}}
        title="Somebody else changed the homepage"
        footer={
          <>
            <Button onClick={() => void keep(list, null)} busy={saving}>
              Keep my version
            </Button>
            <Button variant="primary" onClick={() => window.location.reload()}>
              Load their version
            </Button>
          </>
        }
      >
        They saved it while you had this page open. Only one of the two versions can stay.
      </Modal>
    </div>
  );
}

function DeviceSwitch({ device, onChange }: { device: Device; onChange: (device: Device) => void }) {
  return (
    <div role="group" aria-label="Preview size" className="flex rounded-lg bg-white/10 p-0.5">
      {(
        [
          ["desktop", "Computer", Monitor],
          ["phone", "Phone", Smartphone],
        ] as const
      ).map(([value, label, Icon]) => (
        <button key={value} type="button" aria-pressed={device === value} onClick={() => onChange(value)} className="flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold text-white/75 hover:text-white aria-pressed:bg-white aria-pressed:text-ad-text">
          <Icon aria-hidden className="size-4" />
          {label}
        </button>
      ))}
    </div>
  );
}

function SectionList({
  list,
  checked,
  onChoose,
  onShow,
  onMove,
  onCopy,
  onRemove,
  onAdd,
}: {
  list: SectionDraft[];
  checked: boolean;
  onChoose: (key: string) => void;
  onShow: (section: SectionDraft, visible: boolean) => void;
  onMove: (from: number, to: number) => void;
  onCopy: (section: SectionDraft) => void;
  onRemove: (section: SectionDraft) => void;
  onAdd: () => void;
}) {
  const [held, setHeld] = useState<string | null>(null);
  const full = list.length >= MAX_SECTIONS;
  return (
    <>
      <div className="shrink-0 border-b border-ad-line px-4 py-3">
        <h2 className="text-sm font-semibold">Sections</h2>
        <p className="text-ad-sub">From top to bottom, as visitors see them.</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        <ol className="grid gap-0.5">
          {list.map((s, i) => {
            const info = sectionInfo(s.type);
            const words = sectionWords(s);
            const unfinished = checked && Object.keys(sectionProblems(s)).length > 0;
            return (
              <li
                key={s.key}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  setHeld(s.key);
                }}
                onDragOver={(e) => {
                  if (!held) return;
                  e.preventDefault();
                  if (held !== s.key)
                    onMove(
                      list.findIndex((x) => x.key === held),
                      i,
                    );
                }}
                onDragEnd={() => setHeld(null)}
                className={cn("flex min-w-0 items-center rounded-lg pr-1 hover:bg-ad-hover", held === s.key && "bg-ad-hover opacity-60")}
              >
                <GripVertical aria-hidden className="ml-0.5 size-4 shrink-0 cursor-grab text-[#a0a0a0] max-lg:hidden" />
                <button type="button" onClick={() => onChoose(s.key)} className={cn("flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-2 text-left", !s.visible && "opacity-55")}>
                  <SectionSketch type={s.type} className="w-14 shrink-0 rounded border border-ad-line" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{info.label}</span>
                    {words ? <span className="block truncate text-ad-sub">{words}</span> : null}
                  </span>
                  {unfinished ? <CircleAlert aria-label="Not finished" className="size-4 shrink-0 text-ad-bad-ink" /> : null}
                </button>
                <IconButton label={s.visible ? `Hide ${info.label}` : `Show ${info.label}`} onClick={() => onShow(s, !s.visible)} className="md:size-8">
                  {s.visible ? <Eye aria-hidden className="size-4" /> : <EyeOff aria-hidden className="size-4" />}
                </IconButton>
                <Menu iconOnly label={`More for ${info.label}`} look={{ variant: "quiet" }} items={thingsToDo({ section: s, index: i, count: list.length, full, onMove: (to) => onMove(i, to), onCopy: () => onCopy(s), onRemove: () => onRemove(s) })} />
              </li>
            );
          })}
        </ol>
        {list.length === 0 ? <p className="px-3 py-8 text-center text-ad-sub">Your homepage is empty. Add the first section.</p> : null}
        <Button onClick={onAdd} disabled={full} size="lg" className="mt-2 w-full">
          <Plus aria-hidden />
          Add section
        </Button>
        {full ? <p className="mt-2 px-1 text-ad-sub">{MAX_SECTIONS} sections are the most a page can have.</p> : null}
      </div>
    </>
  );
}

function thingsToDo({ section, index, count, full, onMove, onCopy, onRemove }: { section: SectionDraft; index: number; count: number; full: boolean; onMove: (to: number) => void; onCopy: () => void; onRemove: () => void }): MenuItem[] {
  return [
    { label: "Move up", disabled: index === 0, onSelect: () => onMove(index - 1) },
    { label: "Move down", disabled: index === count - 1, onSelect: () => onMove(index + 1) },
    ...(sectionInfo(section.type).once ? [] : [{ label: "Duplicate", icon: "copy" as const, disabled: full, onSelect: onCopy }]),
    { label: "Remove section", icon: "delete", tone: "critical", line: true, onSelect: onRemove },
  ];
}

function PanelTop({ title, hint, onBack, children }: { title: string; hint?: string; onBack: () => void; children?: React.ReactNode }) {
  return (
    <div className="flex shrink-0 items-center gap-1 border-b border-ad-line py-2 pl-1.5 pr-2">
      <IconButton label="All sections" onClick={onBack}>
        <ArrowLeft aria-hidden className="size-4.5" />
      </IconButton>
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-sm font-semibold">{title}</h2>
        {hint ? <p className="truncate text-ad-sub">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

function SectionPanel({
  section,
  index,
  count,
  problems,
  known,
  full,
  onBack,
  onEdit,
  onShow,
  onMove,
  onCopy,
  onRemove,
}: {
  section: SectionDraft;
  index: number;
  count: number;
  problems: Record<string, string>;
  known: PickItem[];
  full: boolean;
  onBack: () => void;
  onEdit: (patch: Content, what: string) => void;
  onShow: (visible: boolean) => void;
  onMove: (to: number) => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const info = sectionInfo(section.type);
  return (
    <>
      <PanelTop title={info.label} hint={section.visible ? undefined : "Hidden from visitors"} onBack={onBack}>
        <IconButton label={section.visible ? "Hide this section" : "Show this section"} onClick={() => onShow(!section.visible)}>
          {section.visible ? <Eye aria-hidden className="size-4" /> : <EyeOff aria-hidden className="size-4" />}
        </IconButton>
        <Menu iconOnly label="More for this section" look={{ variant: "quiet" }} items={thingsToDo({ section, index, count, full, onMove, onCopy, onRemove })} />
      </PanelTop>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="grid gap-4 p-4">
          <p className="text-ad-sub">{info.description}</p>
          <SectionFields fields={info.fields} content={section.content} onChange={onEdit} problems={problems} known={known} />
        </div>
      </div>
    </>
  );
}

/** The menu and the footer belong to every page, so they have a page of their own. */
function AroundPanel({ part, onBack }: { part: "menu" | "footer"; onBack: () => void }) {
  return (
    <>
      <PanelTop title={part === "menu" ? "Top of the page" : "Footer"} onBack={onBack} />
      <div className="grid gap-3 p-4">
        <p className="text-ad-sub">{part === "menu" ? "The announcement bar and the menu are the same on every page of your shop." : "The footer is the same on every page of your shop."}</p>
        <LinkButton href="/admin/store/navigation" className="justify-self-start">
          Open menus
        </LinkButton>
        <p className="text-ad-sub">
          {part === "menu" ? (
            <>
              The categories in the menu come from <TextLink href="/admin/products/categories">Categories</TextLink>. Your logo is under <TextLink href="/admin/settings/brand">Brand and look</TextLink>.
            </>
          ) : (
            <>
              Phone, email and address come from <TextLink href="/admin/settings/general">Store details</TextLink>.
            </>
          )}
        </p>
      </div>
    </>
  );
}

function AddSection({ open, onClose, used, onAdd }: { open: boolean; onClose: () => void; used: SectionType[]; onAdd: (type: SectionType) => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Add a section" size="lg">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(Object.keys(SECTION_TYPES) as SectionType[]).map((type) => {
          const info = sectionInfo(type);
          const taken = !!info.once && used.includes(type);
          return (
            <li key={type}>
              <button type="button" disabled={taken} onClick={() => onAdd(type)} className="flex size-full gap-3 rounded-xl border border-ad-line p-2.5 text-left hover:border-ad-text disabled:pointer-events-none disabled:opacity-50 sm:flex-col">
                <SectionSketch type={type} className="w-24 shrink-0 self-start rounded-md border border-ad-line sm:w-full" />
                <span className="min-w-0">
                  <span className="block font-semibold">{info.label}</span>
                  <span className="block text-ad-sub">{taken ? "Already on your homepage" : info.description}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

export function EditorLoading() {
  return (
    <div className="grid h-dvh place-items-center bg-ad-page">
      <Spinner className="size-6 text-ad-sub" />
    </div>
  );
}
