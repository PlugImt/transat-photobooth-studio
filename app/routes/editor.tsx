import {type ChangeEvent, type DragEvent as ReactDragEvent, type PointerEvent as ReactPointerEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from "react";
import {Link, useNavigate, useParams} from "react-router";
import {
    FaAlignCenter, FaAlignLeft, FaAlignRight, FaArrowLeft, FaBold, FaCamera, FaCheck, FaClone,
    FaExclamationTriangle, FaEye, FaEyeSlash, FaFillDrip, FaFont, FaImage, FaItalic, FaLock, FaLockOpen, FaRedo,
    FaRegTrashAlt, FaTimes, FaUndo,
} from "react-icons/fa";
import {MdFlipToBack, MdFlipToFront} from "react-icons/md";

import {RequireLogin} from "../lib/auth";
import {
    ApiError, BLEED_PX, compactShots, type Design, type DesignDocument, type DesignLayer, type DesignText, drawText, FONTS,
    fontCss, formatCode, layerLabel, loadAssetImage, loadFont, MAX_SHOTS, newId, normalizeImage, photoCount,
    MAX_EVENT_DESIGNS, photoTint, rasterizeText, renderDesign, type StudioEvent, studioApi, textHeight, textKey, toBlob,
} from "../lib/studio";
import {Button, cn, IconButton, Modal, Spinner} from "../lib/ui";

export default function EditorPage() {
    return (
        <RequireLogin>
            <EditorLoader/>
        </RequireLogin>
    );
}

function EditorLoader() {
    const {id} = useParams();
    const [design, setDesign] = useState<Design | null>(null);
    const [error, setError] = useState("");
    useEffect(() => {
        const n = Number(id);
        if (!Number.isInteger(n) || n <= 0) {
            setError("Ce collage n'existe pas.");
            return;
        }
        studioApi.get(n).then(setDesign).catch((e: ApiError) =>
            setError(e.status === 404 ? "Ce collage n'existe pas, a été supprimé ou appartient à un autre compte." : e.message));
    }, [id]);
    if (error) {
        return (
            <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
                <p className="text-lg font-semibold">{error}</p>
                <Link to="/"><Button>Retour à mes évènements</Button></Link>
            </main>
        );
    }
    if (!design) return <div className="flex min-h-screen items-center justify-center"><Spinner/></div>;
    return <Editor initial={design}/>;
}

/* ---------- Geometry ---------- */

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const HANDLES: { h: Handle; sx: number; sy: number }[] = [
    {h: "nw", sx: -1, sy: -1}, {h: "n", sx: 0, sy: -1}, {h: "ne", sx: 1, sy: -1}, {h: "e", sx: 1, sy: 0},
    {h: "se", sx: 1, sy: 1}, {h: "s", sx: 0, sy: 1}, {h: "sw", sx: -1, sy: 1}, {h: "w", sx: -1, sy: 0},
];
const MIN_SIZE = 20;
/** The selection id of the sheet's background. */
const BACKGROUND = "background";
const SNAP_PX = 7; // on screen

const rad = (deg: number) => (deg * Math.PI) / 180;

function rotate(x: number, y: number, deg: number): [number, number] {
    const c = Math.cos(rad(deg));
    const s = Math.sin(rad(deg));
    return [x * c - y * s, x * s + y * c];
}

/** The axis-aligned box around a (possibly rotated) layer. */
function bounds(l: DesignLayer) {
    const cx = l.x + l.w / 2;
    const cy = l.y + l.h / 2;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => rotate((a * l.w) / 2, (b * l.h) / 2, l.rotation));
    const xs = corners.map(([x]) => cx + x);
    const ys = corners.map(([, y]) => cy + y);
    return {left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys), cx, cy};
}

const round = (v: number) => Math.round(v * 10) / 10;

/* ---------- History ---------- */

interface History {
    past: DesignDocument[];
    present: DesignDocument;
    future: DesignDocument[];
}

const MAX_HISTORY = 100;

type SaveState = "saved" | "dirty" | "saving" | "error";

type Drag =
    | { kind: "move"; id: string; startX: number; startY: number; origin: DesignLayer; before: DesignDocument; moved: boolean }
    | { kind: "resize"; id: string; handle: Handle; sx: number; sy: number; startX: number; startY: number; origin: DesignLayer; before: DesignDocument }
    | { kind: "rotate"; id: string; origin: DesignLayer; before: DesignDocument };

/* ---------- Editor ---------- */

function Editor({initial}: { initial: Design }) {
    const designId = initial.id;
    const [history, setHistory] = useState<History>({past: [], present: initial.document, future: []});
    const doc = history.present;
    const [name, setName] = useState(initial.name);
    const [meta, setMeta] = useState(initial);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [images, setImages] = useState<Record<string, HTMLImageElement>>({});
    const [saveState, setSaveState] = useState<SaveState>("saved");
    const [saveError, setSaveError] = useState("");
    const [notice, setNotice] = useState("");
    const [uploading, setUploading] = useState(0);
    const [savedOpen, setSavedOpen] = useState(false);
    const [finishing, setFinishing] = useState(false);
    /** The event the collage belongs to: the breadcrumb, and whether another collage still fits. */
    const [event, setEvent] = useState<StudioEvent | null>(null);
    const navigate = useNavigate();
    const [guides, setGuides] = useState<{ v: number[]; h: number[] }>({v: [], h: []});

    const docRef = useRef(doc);
    docRef.current = doc;
    const nameRef = useRef(name);
    nameRef.current = name;
    const revisionRef = useRef(initial.revision);
    /** Text pictures already uploaded: asset id -> what they show. */
    const textAssets = useRef(new Map<string, string>());
    const dirtyRef = useRef(false);
    const savingRef = useRef(false);
    const lastPreview = useRef(0);
    const imagesRef = useRef(images);
    imagesRef.current = images;

    useEffect(() => {
        studioApi.event(initial.event_id).then(setEvent).catch(() => undefined);
    }, [initial.event_id]);

    // The texts saved with the design were drawn from what they show now.
    useEffect(() => {
        for (const l of initial.document.layers) if (l.kind === "text" && l.asset) textAssets.current.set(l.asset, textKey(l));
    }, [initial]);

    const selected = doc.layers.find((l) => l.id === selectedId) ?? null;
    const backgroundSelected = selectedId === BACKGROUND;

    /* ----- Pictures ----- */

    useEffect(() => {
        const wanted = new Set<string>();
        if (doc.background.asset) wanted.add(doc.background.asset);
        for (const l of doc.layers) if (l.kind === "image" && l.asset) wanted.add(l.asset);
        const missing = [...wanted].filter((a) => !imagesRef.current[a]);
        if (missing.length === 0) return;
        let cancelled = false;
        for (const a of missing) {
            loadAssetImage(designId, a).then((img) => {
                if (!cancelled) setImages((m) => ({...m, [a]: img}));
            }).catch(() => undefined);
        }
        return () => {
            cancelled = true;
        };
    }, [doc, designId]);

    /* ----- Changes ----- */

    const markDirty = useCallback(() => {
        dirtyRef.current = true;
        setSaveState("dirty");
    }, []);

    const lastCoalesce = useRef({key: "", at: 0});

    /**
     * Replaces the document and records the previous one for undo. Changes with the same [coalesce] key in a quick
     * row (a slider dragged, a text typed) make a single undo step.
     */
    const commit = useCallback((next: DesignDocument | ((d: DesignDocument) => DesignDocument), before?: DesignDocument, coalesce?: string) => {
        const now = Date.now();
        const merge = !!coalesce && lastCoalesce.current.key === coalesce && now - lastCoalesce.current.at < 1000;
        lastCoalesce.current = {key: coalesce ?? "", at: now};
        setHistory((h) => {
            const value = compactShots(typeof next === "function" ? next(h.present) : next);
            const base = before ?? h.present;
            if (value === base) return h;
            if (merge && h.past.length > 0) return {past: h.past, present: value, future: []};
            return {past: [...h.past, base].slice(-MAX_HISTORY), present: value, future: []};
        });
        markDirty();
    }, [markDirty]);

    /** Replaces the document while a gesture runs, without an undo step (commit() closes the gesture). */
    const setLive = useCallback((next: DesignDocument) => {
        setHistory((h) => ({...h, present: next}));
    }, []);

    const updateLayer = useCallback((id: string, patch: Partial<DesignLayer> | ((l: DesignLayer) => Partial<DesignLayer>), coalesce?: string) => {
        commit((d) => ({
            ...d,
            layers: d.layers.map((l) => (l.id === id ? {...l, ...(typeof patch === "function" ? patch(l) : patch)} : l)),
        }), undefined, coalesce ? `${id}:${coalesce}` : undefined);
    }, [commit]);

    const undo = useCallback(() => {
        setHistory((h) => (h.past.length === 0 ? h : {
            past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future],
        }));
        markDirty();
    }, [markDirty]);

    const redo = useCallback(() => {
        setHistory((h) => (h.future.length === 0 ? h : {
            past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1),
        }));
        markDirty();
    }, [markDirty]);

    /* ----- Saving ----- */

    /** Saves the pending changes; false when the save failed. */
    const save = useCallback(async (): Promise<boolean> => {
        if (savingRef.current || !dirtyRef.current) return true;
        savingRef.current = true;
        dirtyRef.current = false;
        setSaveState("saving");
        try {
            // Texts reach the booths as pictures: draw again the ones that changed.
            for (const l of docRef.current.layers) {
                if (l.kind !== "text" || !l.text) continue;
                const key = textKey(l);
                if (l.asset && textAssets.current.get(l.asset) === key) continue;
                if (!l.text.content.trim()) continue;
                const asset = await studioApi.addAsset(designId, await rasterizeText(l));
                textAssets.current.set(asset.id, key);
                // The layer may have changed meanwhile: only a text still showing the same takes the picture.
                setHistory((h) => {
                    const patch = (d: DesignDocument) => ({
                        ...d,
                        layers: d.layers.map((x) => (x.id === l.id && textKey(x) === key ? {...x, asset: asset.id} : x)),
                    });
                    return {past: h.past, present: patch(h.present), future: h.future};
                });
                docRef.current = {...docRef.current, layers: docRef.current.layers.map((x) => (x.id === l.id && textKey(x) === key ? {...x, asset: asset.id} : x))};
            }
            const saved = await studioApi.update(designId, nameRef.current, revisionRef.current, docRef.current);
            revisionRef.current = saved.revision;
            setMeta(saved);
            if (Date.now() - lastPreview.current > 8000 || !saved.has_preview) {
                lastPreview.current = Date.now();
                void savePreview();
            }
            setSaveError("");
            setSaveState(dirtyRef.current ? "dirty" : "saved");
            return true;
        } catch (e) {
            dirtyRef.current = true;
            setSaveState("error");
            setSaveError((e as Error).message);
            return false;
        } finally {
            savingRef.current = false;
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [designId]);

    /** Waits for the save under way, then saves what is left and the thumbnail: what "Enregistrer" does. */
    async function flush(): Promise<boolean> {
        for (let i = 0; i < 5; i++) {
            while (savingRef.current) await new Promise((r) => setTimeout(r, 100));
            if (!dirtyRef.current) break;
            if (!(await save())) return false;
        }
        if (dirtyRef.current) return false;
        lastPreview.current = Date.now();
        await savePreview();
        return true;
    }

    /** Saves, then opens [to]; stays on the editor if the save failed. */
    async function saveThen(to?: string) {
        setFinishing(true);
        const ok = await flush();
        setFinishing(false);
        if (!ok) return;
        if (to) navigate(to);
        else setSavedOpen(true);
    }

    async function savePreview() {
        const d = docRef.current;
        const scale = 600 / Math.max(d.width, d.height);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(d.width * scale);
        canvas.height = Math.round(d.height * scale);
        await Promise.all(d.layers.filter((l) => l.kind === "text" && l.text).map((l) => loadFont(l.text!)));
        renderDesign(canvas.getContext("2d")!, d, scale, (a) => imagesRef.current[a]);
        try {
            await studioApi.setPreview(designId, await toBlob(canvas, "image/jpeg", 0.85));
        } catch {
            /* the list shows a blank sheet */
        }
    }

    // Saves a moment after the last change; retries a failed save on the next change or after a while.
    useEffect(() => {
        if (saveState !== "dirty") return;
        const t = setTimeout(() => void save(), 900);
        return () => clearTimeout(t);
    }, [saveState, doc, name, save]);

    useEffect(() => {
        if (saveState !== "error") return;
        const t = setTimeout(() => {
            if (!saveError.includes("autre onglet")) setSaveState("dirty");
        }, 8000);
        return () => clearTimeout(t);
    }, [saveState, saveError]);

    useEffect(() => {
        const warn = (e: BeforeUnloadEvent) => {
            if (dirtyRef.current || savingRef.current) e.preventDefault();
        };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, []);

    /* ----- Adding ----- */

    const W = doc.width;
    const H = doc.height;
    const shots = photoCount(doc);

    /** Adds a layer, shifted down and right while another one already sits at the same place. */
    function addLayer(layer: DesignLayer) {
        let {x, y} = layer;
        for (let i = 0; i < 20 && doc.layers.some((l) => Math.abs(l.x - x) < 8 && Math.abs(l.y - y) < 8); i++) {
            x += 40;
            y += 40;
        }
        if (x + layer.w > W) x = Math.max(0, W - layer.w);
        if (y + layer.h > H) y = Math.max(0, H - layer.h);
        layer = {...layer, x, y};
        commit((d) => ({...d, layers: [...d.layers, layer]}));
        setSelectedId(layer.id);
    }

    function addPhoto() {
        if (shots >= MAX_SHOTS) {
            setNotice(`La borne prend ${MAX_SHOTS} photos au plus : réutilise un numéro existant pour répéter une photo.`);
            return;
        }
        const w = Math.round(W * (W > H ? 0.36 : 0.6));
        const h = Math.round(w / 1.5);
        addLayer({id: newId("p"), kind: "photo", x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h, rotation: 0, opacity: 1, shot: shots + 1});
    }

    function addText() {
        const light = isLight(doc.background.color);
        const text: DesignText = {content: "Ton texte", font: "Poppins", color: light ? "#1A1A1A" : "#FFFFFF", size: 110, align: "center", bold: true};
        const w = Math.round(W * 0.6);
        const h = textHeight(text, w);
        addLayer({id: newId("t"), kind: "text", x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h, rotation: 0, opacity: 1, text});
        void loadFont(text).then(() => setHistory((x) => ({...x}))); // redraw once the font is there
    }

    async function uploadImages(files: File[], asBackground = false) {
        const pictures = files.filter((f) => f.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif|heic)$/i.test(f.name));
        if (pictures.length === 0) return;
        setUploading((n) => n + pictures.length);
        for (const file of pictures) {
            try {
                const blob = await normalizeImage(file);
                const asset = await studioApi.addAsset(designId, blob);
                const img = await loadAssetImage(designId, asset.id);
                setImages((m) => ({...m, [asset.id]: img}));
                if (asBackground) {
                    commit((d) => ({...d, background: {...d.background, asset: asset.id}}));
                } else {
                    // Fits the sheet with a margin, keeping the picture's shape; a picture the size of the sheet
                    // (a frame, an overlay) covers it exactly.
                    const sameShape = Math.abs(asset.width / asset.height - W / H) < 0.02;
                    const f = sameShape ? 1 : Math.min((W * 0.6) / asset.width, (H * 0.6) / asset.height);
                    const w = sameShape ? W : Math.round(asset.width * f);
                    const h = sameShape ? H : Math.round(asset.height * f);
                    addLayer({
                        id: newId("i"), kind: "image", name: file.name.replace(/\.[^.]+$/, "").slice(0, 40),
                        x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h, rotation: 0, opacity: 1, asset: asset.id,
                    });
                }
            } catch (e) {
                setNotice(`${file.name} : ${(e as Error).message}`);
            } finally {
                setUploading((n) => n - 1);
            }
        }
    }

    /* ----- Layer actions ----- */

    function removeLayer(id: string) {
        commit((d) => ({...d, layers: d.layers.filter((l) => l.id !== id)}));
        setSelectedId(null);
    }

    function duplicateLayer(id: string) {
        const l = doc.layers.find((x) => x.id === id);
        if (!l) return;
        const copy = {...l, id: newId(l.kind[0]), x: l.x + 40, y: l.y + 40, locked: false, name: l.name};
        commit((d) => {
            const i = d.layers.findIndex((x) => x.id === id);
            const layers = [...d.layers];
            layers.splice(i + 1, 0, copy);
            return {...d, layers};
        });
        setSelectedId(copy.id);
    }

    function reorder(id: string, to: "front" | "back" | "up" | "down" | number) {
        commit((d) => {
            const i = d.layers.findIndex((l) => l.id === id);
            if (i < 0) return d;
            const layers = [...d.layers];
            const [l] = layers.splice(i, 1);
            const target = to === "front" ? layers.length : to === "back" ? 0 : to === "up" ? Math.min(layers.length, i + 1)
                : to === "down" ? Math.max(0, i - 1) : to;
            layers.splice(target, 0, l);
            return {...d, layers};
        });
    }

    /* ----- Keyboard ----- */

    useEffect(() => {
        function onKey(e: KeyboardEvent) {
            const target = e.target as HTMLElement;
            const typing = target.closest("input, textarea, select, [contenteditable=true]");
            const mod = e.metaKey || e.ctrlKey;
            if (mod && e.key.toLowerCase() === "z" && !typing) {
                e.preventDefault();
                if (e.shiftKey) redo();
                else undo();
                return;
            }
            if (mod && e.key.toLowerCase() === "y" && !typing) {
                e.preventDefault();
                redo();
                return;
            }
            if (typing) return;
            if (e.key === "Escape") {
                setSelectedId(null);
                return;
            }
            if (!selected) return;
            if ((e.key === "Delete" || e.key === "Backspace") && !selected.locked) {
                e.preventDefault();
                removeLayer(selected.id);
            } else if (mod && e.key.toLowerCase() === "d") {
                e.preventDefault();
                duplicateLayer(selected.id);
            } else if (e.key.startsWith("Arrow") && !selected.locked) {
                e.preventDefault();
                const step = e.shiftKey ? 10 : 1;
                const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
                const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
                updateLayer(selected.id, (l) => ({x: l.x + dx, y: l.y + dy}));
            }
        }
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    });

    useEffect(() => {
        function onPaste(e: ClipboardEvent) {
            if ((e.target as HTMLElement).closest("input, textarea")) return;
            const files = [...(e.clipboardData?.files ?? [])];
            if (files.length > 0) {
                e.preventDefault();
                void uploadImages(files);
            }
        }
        window.addEventListener("paste", onPaste);
        return () => window.removeEventListener("paste", onPaste);
    });

    /* ----- Stage ----- */

    const stageBox = useRef<HTMLDivElement>(null);
    const [space, setSpace] = useState({w: 800, h: 600});
    useLayoutEffect(() => {
        const el = stageBox.current;
        if (!el) return;
        const ro = new ResizeObserver(() => setSpace({w: el.clientWidth, h: el.clientHeight}));
        ro.observe(el);
        setSpace({w: el.clientWidth, h: el.clientHeight});
        return () => ro.disconnect();
    }, []);
    // Room around the sheet, and below it for the toolbox.
    const scale = Math.max(0.05, Math.min((space.w - 64) / W, (space.h - 64 - 96) / H));
    const drag = useRef<Drag | null>(null);
    const stageRef = useRef<HTMLDivElement>(null);

    function toCanvas(e: { clientX: number; clientY: number }): [number, number] {
        const r = stageRef.current!.getBoundingClientRect();
        return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale];
    }

    function startMove(e: ReactPointerEvent, l: DesignLayer) {
        e.stopPropagation();
        setSelectedId(l.id);
        if (l.locked || e.button !== 0) return;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = {kind: "move", id: l.id, startX: e.clientX, startY: e.clientY, origin: l, before: doc, moved: false};
    }

    function startResize(e: ReactPointerEvent, l: DesignLayer, h: (typeof HANDLES)[number]) {
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = {kind: "resize", id: l.id, handle: h.h, sx: h.sx, sy: h.sy, startX: e.clientX, startY: e.clientY, origin: l, before: doc};
    }

    function startRotate(e: ReactPointerEvent, l: DesignLayer) {
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = {kind: "rotate", id: l.id, origin: l, before: doc};
    }

    function onPointerMove(e: ReactPointerEvent) {
        const d = drag.current;
        if (!d) return;
        const o = d.origin;
        let next: DesignLayer = o;
        const found: { v: number[]; h: number[] } = {v: [], h: []};
        if (d.kind === "move") {
            const dx = (e.clientX - d.startX) / scale;
            const dy = (e.clientY - d.startY) / scale;
            if (!d.moved && Math.hypot(dx, dy) * scale < 3) return;
            d.moved = true;
            next = {...o, x: o.x + dx, y: o.y + dy};
            if (!e.altKey) {
                // Snap the box's edges and centre to the sheet's and to the other layers'.
                const b = bounds(next);
                const xs = [0, W / 2, W, BLEED_PX, W - BLEED_PX];
                const ys = [0, H / 2, H, BLEED_PX, H - BLEED_PX];
                for (const other of d.before.layers) {
                    if (other.id === o.id || (other.hidden && other.kind !== "photo")) continue;
                    const ob = bounds(other);
                    xs.push(ob.left, ob.cx, ob.right);
                    ys.push(ob.top, ob.cy, ob.bottom);
                }
                const tol = SNAP_PX / scale;
                const best = (mine: number[], targets: number[]) => {
                    let pick: { delta: number; at: number } | null = null;
                    for (const m of mine) for (const t of targets) {
                        const delta = t - m;
                        if (Math.abs(delta) <= tol && (!pick || Math.abs(delta) < Math.abs(pick.delta))) pick = {delta, at: t};
                    }
                    return pick;
                };
                const sx = best([b.left, b.cx, b.right], xs);
                const sy = best([b.top, b.cy, b.bottom], ys);
                if (sx) {
                    next.x += sx.delta;
                    found.v.push(sx.at);
                }
                if (sy) {
                    next.y += sy.delta;
                    found.h.push(sy.at);
                }
            }
            next = {...next, x: round(next.x), y: round(next.y)};
        } else if (d.kind === "resize") {
            const [ldx, ldy] = rotate((e.clientX - d.startX) / scale, (e.clientY - d.startY) / scale, -o.rotation);
            let w = d.sx ? o.w + d.sx * ldx : o.w;
            let h = d.sy ? o.h + d.sy * ldy : o.h;
            const corner = d.sx !== 0 && d.sy !== 0;
            // Pictures and texts keep their shape from the corners (Shift frees them); photos are free (Shift keeps).
            const keepRatio = corner && ((o.kind !== "photo") !== e.shiftKey);
            if (keepRatio || o.kind === "text") {
                const f = Math.max(MIN_SIZE / Math.min(o.w, o.h), corner ? (w / o.w + h / o.h) / 2 : w / o.w);
                if (corner || o.kind !== "text") {
                    w = o.w * f;
                    h = o.h * f;
                }
            }
            w = Math.max(MIN_SIZE, w);
            h = Math.max(MIN_SIZE, h);
            let text = o.text;
            if (o.kind === "text" && o.text) {
                if (corner) text = {...o.text, size: round(Math.max(8, o.text.size * (w / o.w)))};
                h = Math.max(MIN_SIZE, textHeight(text!, w));
            }
            // The opposite corner (or side) stays where it was.
            const [ax, ay] = rotate((-d.sx * o.w) / 2, (-d.sy * o.h) / 2, o.rotation);
            const anchorX = o.x + o.w / 2 + ax;
            const anchorY = o.y + o.h / 2 + ay;
            const [cx, cy] = rotate((d.sx * w) / 2, (d.sy * h) / 2, o.rotation);
            next = {...o, w: round(w), h: round(h), x: round(anchorX + cx - w / 2), y: round(anchorY + cy - h / 2), text};
        } else {
            const [px, py] = toCanvas(e);
            let angle = (Math.atan2(py - (o.y + o.h / 2), px - (o.x + o.w / 2)) * 180) / Math.PI + 90;
            if (angle > 180) angle -= 360;
            if (e.shiftKey) angle = Math.round(angle / 15) * 15;
            else {
                const near = Math.round(angle / 90) * 90;
                if (Math.abs(angle - near) < 4) angle = near;
            }
            next = {...o, rotation: Math.round(angle * 10) / 10 === -180 ? 180 : Math.round(angle * 10) / 10};
        }
        setGuides(found);
        setLive({...d.before, layers: d.before.layers.map((l) => (l.id === o.id ? next : l))});
    }

    function onPointerUp() {
        const d = drag.current;
        drag.current = null;
        setGuides({v: [], h: []});
        if (!d || (d.kind === "move" && !d.moved)) return;
        commit(docRef.current, d.before);
    }

    function onDrop(e: ReactDragEvent) {
        e.preventDefault();
        void uploadImages([...e.dataTransfer.files]);
    }

    /* ----- Render ----- */

    const missingPhoto = shots === 0;
    const formats = photoFormats(doc);
    const [formatWarningClosed, setFormatWarningClosed] = useState(false);
    useEffect(() => {
        if (!formats.mixed) setFormatWarningClosed(false);
    }, [formats.mixed]);
    const banner = notice
        ? {tone: "info" as const, text: notice, close: () => setNotice("")}
        : missingPhoto
            ? {tone: "info" as const, text: "Ajoute au moins une photo : c'est là que la borne place les photos des invités."}
            : formats.mixed && !formatWarningClosed
                ? {
                    tone: "warning" as const,
                    text: "Tes photos n'ont pas toutes le même format : sur le tirage, certains invités risquent d'être coupés.",
                    close: () => setFormatWarningClosed(true),
                }
                : null;
    const setBackground = (patch: Partial<DesignDocument["background"]>, coalesce?: string) =>
        commit((d) => ({...d, background: {...d.background, ...patch}}), undefined, coalesce);

    return (
        <div className="flex h-screen flex-col overflow-hidden">
            <TopBar
                name={name}
                onName={(v) => {
                    setName(v);
                    markDirty();
                }}
                saveState={saveState}
                saveError={saveError}
                canUndo={history.past.length > 0}
                canRedo={history.future.length > 0}
                onUndo={undo}
                onRedo={redo}
                event={event}
                eventId={meta.event_id}
                saving={finishing}
                onSave={() => void saveThen()}
            />
            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
                <div
                    ref={stageBox}
                    className="relative flex min-h-[55vh] flex-1 items-center justify-center overflow-hidden bg-[#120b09] bg-[radial-gradient(#ffffff12_1px,transparent_1px)] [background-size:20px_20px]"
                    onPointerDown={() => setSelectedId(null)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={onDrop}
                >
                    {banner && (
                        <div className={cn("absolute left-1/2 top-3 z-20 flex w-max max-w-[min(40rem,90%)] -translate-x-1/2 items-center gap-3 rounded-xl border px-4 py-2 text-sm shadow-xl",
                            banner.tone === "warning" ? "border-warning/40 bg-[#2a2210] text-warning" : "border-line bg-card")}
                             onPointerDown={(e) => e.stopPropagation()}>
                            {banner.tone === "warning" && <FaExclamationTriangle className="shrink-0"/>}
                            <span>{banner.text}</span>
                            {banner.close && (
                                <button type="button" aria-label="Fermer" className="cursor-pointer text-muted hover:text-text" onClick={banner.close}>
                                    <FaTimes/>
                                </button>
                            )}
                        </div>
                    )}
                    <div
                        ref={stageRef}
                        className={cn("relative shadow-[0_10px_40px_rgba(0,0,0,0.6)] transition-[outline-color]",
                            backgroundSelected ? "outline-2 outline-offset-4 outline-primary" : "outline-2 outline-offset-4 outline-transparent")}
                        style={{width: W * scale, height: H * scale, backgroundColor: doc.background.color}}
                        onPointerDown={(e) => {
                            e.stopPropagation();
                            setSelectedId(BACKGROUND);
                        }}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                        onPointerCancel={onPointerUp}
                    >
                        <div className="absolute inset-0 overflow-hidden">
                            {doc.background.asset && images[doc.background.asset] && (
                                <img src={images[doc.background.asset].src} alt="" draggable={false}
                                     className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover"/>
                            )}
                            {doc.layers.map((l) => (l.hidden && l.kind !== "photo") ? null : (
                                <LayerView key={l.id} layer={l} scale={scale} image={l.asset ? images[l.asset] : undefined}
                                           onPointerDown={(e) => startMove(e, l)}/>
                            ))}
                        </div>
                        {/* What the printer may trim. */}
                        <div className="pointer-events-none absolute border border-dashed border-black/25 mix-blend-difference"
                             style={{inset: BLEED_PX * scale}}/>
                        {guides.v.map((x, i) => <div key={`v${i}`} className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#ff2d87]" style={{left: x * scale}}/>)}
                        {guides.h.map((y, i) => <div key={`h${i}`} className="pointer-events-none absolute left-0 right-0 h-px bg-[#ff2d87]" style={{top: y * scale}}/>)}
                        {selected && !(selected.hidden && selected.kind !== "photo") && (
                            <Selection layer={selected} scale={scale}
                                       onMove={(e) => startMove(e, selected)}
                                       onResize={(e, h) => startResize(e, selected, h)}
                                       onRotate={(e) => startRotate(e, selected)}/>
                        )}
                    </div>
                    <Toolbox
                        uploading={uploading}
                        backgroundActive={backgroundSelected}
                        onPhoto={addPhoto}
                        onText={addText}
                        onImages={(files) => uploadImages(files)}
                        onBackground={() => setSelectedId(backgroundSelected ? null : BACKGROUND)}
                    />
                </div>
                <aside className="flex max-h-[55vh] shrink-0 flex-col border-line bg-page lg:max-h-none lg:w-80 lg:border-l">
                    {/* What is selected, then the layers, always there. */}
                    <div className="min-h-0 flex-1 overflow-y-auto">
                        {selected ? (
                            <Properties key={selected.id} layer={selected} shots={shots} formats={formats} onUpdate={updateLayer}
                                        onRemove={removeLayer} onDuplicate={duplicateLayer} onReorder={reorder} onClose={() => setSelectedId(null)}/>
                        ) : backgroundSelected ? (
                            <>
                                <PanelHeader title="Fond" onClose={() => setSelectedId(null)}/>
                                <BackgroundPanel doc={doc} uploading={uploading} onChange={setBackground}
                                                 onImage={(files) => uploadImages(files, true)}
                                                 onRemoveImage={() => commit((d) => ({...d, background: {color: d.background.color}}))}/>
                            </>
                        ) : (
                            <Overview doc={doc} shots={shots} formats={formats}/>
                        )}
                    </div>
                    <div className="max-h-[45%] shrink-0 overflow-y-auto border-t border-line">
                        <LayersList doc={doc} selectedId={selectedId} onSelect={setSelectedId} onUpdate={updateLayer}
                                    onReorder={reorder} image={(a) => images[a]}/>
                    </div>
                </aside>
            </div>
            <SavedModal open={savedOpen} onClose={() => setSavedOpen(false)} event={event} eventId={meta.event_id}
                        shots={shots} formats={formats} busy={finishing} onGo={(to) => void saveThen(to)}/>
        </div>
    );
}

/** The photos' shapes: [mixed] when they are not all the same, [main] the shape of the largest. */
interface PhotoFormats {
    mixed: boolean;
    main: number;
}

function photoFormats(doc: DesignDocument): PhotoFormats {
    const photos = doc.layers.filter((l) => l.kind === "photo");
    if (photos.length === 0) return {mixed: false, main: 1.5};
    const ratios = photos.map((l) => l.w / l.h);
    const largest = photos.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
    return {mixed: Math.max(...ratios) / Math.min(...ratios) > 1.03, main: largest.w / largest.h};
}

function sameFormat(l: DesignLayer, ratio: number): boolean {
    const r = l.w / l.h;
    return Math.max(r, ratio) / Math.min(r, ratio) <= 1.03;
}

/** A shape as people say it: 3:2, 4:3, carré… or the nearest simple fraction. */
function ratioLabel(r: number): string {
    if (Math.abs(r - 1) < 0.02) return "carré";
    let best = {a: 1, b: 1, err: Infinity};
    for (let b = 1; b <= 12; b++) {
        const a = Math.round(r * b);
        const err = Math.abs(a / b - r) / r;
        if (a > 0 && err < best.err - 1e-9) best = {a, b, err};
    }
    return best.err < 0.02 ? `${best.a}:${best.b}` : `${r.toFixed(2).replace(".", ",")}:1`;
}

function isLight(hex: string): boolean {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

/* ---------- Stage pieces ---------- */

function LayerView({layer: l, scale, image, onPointerDown}:
                   { layer: DesignLayer; scale: number; image?: HTMLImageElement; onPointerDown: (e: ReactPointerEvent) => void }) {
    const style = {
        left: l.x * scale, top: l.y * scale, width: l.w * scale, height: l.h * scale,
        transform: `rotate(${l.rotation}deg)`, opacity: l.opacity,
    };
    return (
        <div className={cn("absolute select-none", l.locked ? "cursor-default" : "cursor-move")} style={style} onPointerDown={onPointerDown}>
            {l.kind === "photo" && <PhotoPlaceholder shot={l.shot ?? 1} scale={scale} w={l.w} h={l.h}/>}
            {l.kind === "image" && (image
                ? <img src={image.src} alt="" draggable={false} className="pointer-events-none h-full w-full"/>
                : <div className="flex h-full w-full items-center justify-center bg-white/10"><Spinner className="h-4 w-4"/></div>)}
            {l.kind === "text" && l.text && <TextCanvas text={l.text} w={l.w} h={l.h} scale={scale}/>}
        </div>
    );
}

function PhotoPlaceholder({shot, scale, w, h}: { shot: number; scale: number; w: number; h: number }) {
    const tint = photoTint(shot);
    return (
        <div className="relative flex h-full w-full items-center justify-center overflow-hidden"
             style={{background: `linear-gradient(135deg, ${tint}cc, ${tint}66), #2b2424`}}>
            <span className="font-bold text-white/90" style={{fontSize: Math.min(w, h) * 0.38 * scale, lineHeight: 1}}>{shot}</span>
            <FaCamera className="absolute right-[6%] bottom-[8%] text-white/60" style={{fontSize: Math.max(10, Math.min(w, h) * 0.1 * scale)}}/>
        </div>
    );
}

function TextCanvas({text, w, h, scale}: { text: DesignText; w: number; h: number; scale: number }) {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const canvas = ref.current;
        if (!canvas) return;
        let cancelled = false;
        const dpr = window.devicePixelRatio || 1;
        const draw = () => {
            if (cancelled) return;
            canvas.width = Math.max(1, Math.round(w * scale * dpr));
            canvas.height = Math.max(1, Math.round(h * scale * dpr));
            const ctx = canvas.getContext("2d")!;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            drawText(ctx, text, w, h, scale * dpr);
        };
        draw();
        void loadFont(text).then(draw);
        return () => {
            cancelled = true;
        };
    }, [text, w, h, scale]);
    return <canvas ref={ref} className="pointer-events-none h-full w-full"/>;
}

function Selection({layer: l, scale, onMove, onResize, onRotate}: {
    layer: DesignLayer; scale: number; onMove: (e: ReactPointerEvent) => void;
    onResize: (e: ReactPointerEvent, h: (typeof HANDLES)[number]) => void; onRotate: (e: ReactPointerEvent) => void;
}) {
    const handles = l.kind === "text" ? HANDLES.filter((h) => h.sy === 0 || h.sx !== 0) : HANDLES;
    return (
        <div
            className="absolute"
            style={{
                left: l.x * scale, top: l.y * scale, width: l.w * scale, height: l.h * scale,
                transform: `rotate(${l.rotation}deg)`, pointerEvents: "none",
            }}
        >
            <div className={cn("absolute -inset-px border-2", l.locked ? "border-muted border-dashed" : "border-primary")}
                 style={{pointerEvents: l.locked ? "none" : "auto", cursor: "move"}} onPointerDown={onMove}/>
            {!l.locked && (
                <>
                    {handles.map((h) => (
                        <div
                            key={h.h}
                            onPointerDown={(e) => onResize(e, h)}
                            className={cn("absolute border-2 border-primary bg-white shadow",
                                h.sx !== 0 && h.sy !== 0 ? "h-3.5 w-3.5 rounded-full" : h.sx === 0 ? "h-2 w-5 rounded-full" : "h-5 w-2 rounded-full")}
                            style={{
                                left: `${((h.sx + 1) / 2) * 100}%`, top: `${((h.sy + 1) / 2) * 100}%`,
                                transform: "translate(-50%, -50%)", pointerEvents: "auto",
                                cursor: `${h.h}-resize`,
                            }}
                        />
                    ))}
                    <div className="absolute left-1/2 h-6 w-px -translate-x-1/2 bg-primary" style={{top: -24}}/>
                    <div
                        onPointerDown={onRotate}
                        title="Tourner (Maj : par 15°)"
                        className="absolute left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full border-2 border-primary bg-white text-[10px] text-primary shadow"
                        style={{top: -36, pointerEvents: "auto", cursor: "grab"}}
                    >
                        ⟳
                    </div>
                </>
            )}
        </div>
    );
}

/* ---------- Bars and panels ---------- */

function TopBar({name, onName, saveState, saveError, canUndo, canRedo, onUndo, onRedo, event, eventId, saving, onSave}: {
    name: string; onName: (v: string) => void; saveState: SaveState; saveError: string; canUndo: boolean; canRedo: boolean;
    onUndo: () => void; onRedo: () => void; event: StudioEvent | null; eventId: number; saving: boolean; onSave: () => void;
}) {
    const status = {
        saved: <span className="flex items-center gap-1.5 text-success"><FaCheck/> Enregistré</span>,
        dirty: <span className="text-muted">Modifications…</span>,
        saving: <span className="flex items-center gap-1.5 text-muted"><Spinner className="h-3 w-3 border"/> Enregistrement…</span>,
        error: <span className="text-destructive" title={saveError}>Non enregistré : {saveError}</span>,
    }[saveState];
    return (
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-page px-3">
            <Link to={`/evenement/${eventId}`} title="Retour à l'évènement"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-line/70"><FaArrowLeft/></Link>
            <nav aria-label="Fil d'Ariane" className="flex min-w-0 items-center gap-1 text-sm">
                <Link to="/" className="hidden shrink-0 text-muted hover:text-text lg:inline">Mes évènements</Link>
                <span className="hidden text-tertiary lg:inline">/</span>
                <Link to={`/evenement/${eventId}`} title="Évènement de ce collage"
                      className="hidden max-w-48 truncate text-muted hover:text-text sm:inline">{event?.name ?? "Évènement"}</Link>
                <span className="hidden text-tertiary sm:inline">/</span>
                <input
                    value={name}
                    onChange={(e) => onName(e.target.value)}
                    maxLength={60}
                    aria-label="Nom du collage"
                    className="h-9 w-36 min-w-0 rounded-lg bg-transparent px-2 font-semibold outline-none hover:bg-input focus:bg-input sm:w-56"
                />
            </nav>
            <div className="hidden min-w-0 truncate text-xs md:block">{status}</div>
            <div className="ml-auto flex items-center gap-1">
                <IconButton label="Annuler (Ctrl+Z)" disabled={!canUndo} onClick={onUndo}><FaUndo/></IconButton>
                <IconButton label="Rétablir (Ctrl+Maj+Z)" disabled={!canRedo} onClick={onRedo}><FaRedo/></IconButton>
                <Button className="ml-2" loading={saving} onClick={onSave}>Enregistrer</Button>
            </div>
        </header>
    );
}

const SWATCHES = ["#FFFFFF", "#F5F4F2", "#FFE6CC", "#1A1A1A", "#070402", "#EC7F32", "#0049A8", "#F7C6D0", "#BDE0FE", "#C1E1C1", "#FDE68A", "#B91C1C"];

function Section({title, children, action}: { title: string; children: ReactNode; action?: ReactNode }) {
    return (
        <section className="border-b border-line px-4 py-4">
            <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">{title}</h3>
                {action}
            </div>
            {children}
        </section>
    );
}

function FilePick({onFiles, children, multiple = true}: { onFiles: (f: File[]) => void; children: ReactNode; multiple?: boolean }) {
    const ref = useRef<HTMLInputElement>(null);
    return (
        <>
            <input ref={ref} type="file" accept="image/*" multiple={multiple} className="hidden"
                   onChange={(e: ChangeEvent<HTMLInputElement>) => {
                       onFiles([...(e.target.files ?? [])]);
                       e.target.value = "";
                   }}/>
            <span className="contents" onClick={() => ref.current?.click()}>{children}</span>
        </>
    );
}

/* ----- Toolbox (bottom of the stage) ----- */

function Tool({icon, label, hint, active, onClick}: { icon: ReactNode; label: string; hint: string; active?: boolean; onClick?: () => void }) {
    return (
        <button type="button" onClick={onClick} title={hint}
                className={cn("group flex h-14 w-[4.5rem] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition-colors",
                    active ? "bg-primary text-page" : "text-muted hover:bg-line/60 hover:text-text")}>
            <span className="text-lg">{icon}</span>
            {label}
        </button>
    );
}

function Toolbox({uploading, backgroundActive, onPhoto, onText, onImages, onBackground}: {
    uploading: number; backgroundActive: boolean; onPhoto: () => void; onText: () => void;
    onImages: (f: File[]) => void; onBackground: () => void;
}) {
    return (
        <div className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-2xl border-[1.5px] border-line bg-card/95 p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.55)] backdrop-blur"
             onPointerDown={(e) => e.stopPropagation()}>
            <Tool icon={<FaCamera/>} label="Photo" hint="Ajouter une case pour la photo d'un invité" onClick={onPhoto}/>
            <FilePick onFiles={onImages}>
                <Tool icon={uploading > 0 ? <Spinner className="h-4 w-4 border"/> : <FaImage/>} label="Image"
                      hint="Ajouter un logo, un sticker, un cadre (PNG transparent)… Tu peux aussi glisser ou coller une image"/>
            </FilePick>
            <Tool icon={<FaFont/>} label="Texte" hint="Ajouter un texte : nom de la soirée, date…" onClick={onText}/>
            <span className="mx-1 h-9 w-px bg-line"/>
            <Tool icon={<FaFillDrip/>} label="Fond" hint="Couleur ou image de fond" active={backgroundActive} onClick={onBackground}/>
        </div>
    );
}

/* ----- Right panel: background, overview ----- */

function BackgroundPanel({doc, uploading, onChange, onImage, onRemoveImage}: {
    doc: DesignDocument; uploading: number; onChange: (patch: Partial<DesignDocument["background"]>, coalesce?: string) => void;
    onImage: (f: File[]) => void; onRemoveImage: () => void;
}) {
    const color = doc.background.color.toUpperCase();
    return (
        <>
            <Section title="Couleur">
                <div className="grid grid-cols-6 gap-2">
                    {SWATCHES.map((c) => (
                        <button key={c} type="button" title={c} onClick={() => onChange({color: c})}
                                className={cn("aspect-square w-full cursor-pointer rounded-lg border-2 transition-transform hover:scale-110",
                                    color === c ? "border-primary" : "border-line")}
                                style={{backgroundColor: c}}/>
                    ))}
                </div>
                <label className="mt-3 flex h-10 cursor-pointer items-center gap-3 rounded-lg bg-input px-2 text-sm">
                    <input type="color" value={color.toLowerCase()} onChange={(e) => onChange({color: e.target.value.toUpperCase()}, "background")}
                           className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent"/>
                    <span className="flex-1">Autre couleur</span>
                    <span className="font-mono text-xs text-muted">{color}</span>
                </label>
            </Section>
            <Section title="Image de fond">
                {doc.background.asset ? (
                    <div className="flex gap-2">
                        <FilePick onFiles={onImage} multiple={false}>
                            <Button size="sm" variant="secondary" className="flex-1"><FaImage/> Changer</Button>
                        </FilePick>
                        <Button size="sm" variant="ghost" onClick={onRemoveImage}><FaRegTrashAlt/> Retirer</Button>
                    </div>
                ) : (
                    <FilePick onFiles={onImage} multiple={false}>
                        <button type="button"
                                className="flex w-full cursor-pointer flex-col items-center gap-1 rounded-xl border-[1.5px] border-dashed border-line px-3 py-5 text-sm text-muted transition-colors hover:border-primary hover:text-text">
                            {uploading > 0 ? <Spinner className="h-5 w-5"/> : <FaImage className="text-xl"/>}
                            Choisir une image
                        </button>
                    </FilePick>
                )}
                <p className="mt-2 text-xs text-tertiary">Elle remplit toute la feuille, par-dessus la couleur ({doc.width}×{doc.height} px conseillés).</p>
            </Section>
        </>
    );
}

function Overview({doc, shots, formats}: { doc: DesignDocument; shots: number; formats: PhotoFormats }) {
    return (
        <>
            <div className="flex h-12 items-center border-b border-line px-4 text-sm">
                <span className="font-semibold">{doc.width > doc.height ? "Paysage" : "Portrait"} 10×15</span>
                <span className="ml-auto text-muted">{shots} photo{shots > 1 ? "s" : ""} par invité</span>
            </div>
            {formats.mixed && <div className="border-b border-line p-3"><FormatWarning/></div>}
            <p className="px-4 py-4 text-sm text-muted">Clique sur un élément de la feuille ou un calque pour le modifier.</p>
        </>
    );
}

function FormatWarning({children}: { children?: ReactNode }) {
    return (
        <div className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-sm">
            <p className="flex items-center gap-2 font-semibold text-warning"><FaExclamationTriangle/> Photos de formats différents</p>
            <p className="mt-1 text-muted">
                Les invités se cadrent une seule fois sur l'écran de la borne. Une case plus large ou plus haute que les
                autres recadre leur photo : ceux qui sont au bord risquent d'être coupés s'ils ne se replacent pas.
                Ça reste possible, la borne l'accepte.
            </p>
            {children}
        </div>
    );
}

function Slider({label, value, min, max, step = 1, onChange, format}: {
    label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string;
}) {
    return (
        <label className="flex flex-col gap-1">
            <span className="flex justify-between text-xs text-muted"><span>{label}</span><span>{format ? format(value) : value}</span></span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}/>
        </label>
    );
}

function PanelHeader({title, onClose}: { title: string; onClose: () => void }) {
    return (
        <div className="flex h-12 items-center justify-between gap-2 border-b border-line pl-4 pr-2">
            <span className="text-sm font-semibold">{title}</span>
            <IconButton label="Désélectionner (Échap)" onClick={onClose}><FaTimes/></IconButton>
        </div>
    );
}

function Properties({layer: l, shots, formats, onUpdate, onRemove, onDuplicate, onReorder, onClose}: {
    layer: DesignLayer; shots: number; formats: PhotoFormats;
    onUpdate: (id: string, patch: Partial<DesignLayer> | ((l: DesignLayer) => Partial<DesignLayer>), coalesce?: string) => void;
    onRemove: (id: string) => void; onDuplicate: (id: string) => void;
    onReorder: (id: string, to: "front" | "back" | "up" | "down" | number) => void; onClose: () => void;
}) {
    const set = (patch: Partial<DesignLayer>, coalesce?: string) => onUpdate(l.id, patch, coalesce);
    const setText = (patch: Partial<DesignText>, coalesce?: string) => onUpdate(l.id, (x) => {
        const text = {...x.text!, ...patch};
        return {text, h: textHeight(text, x.w)};
    }, coalesce);
    const title = l.kind === "photo" ? `Photo ${l.shot ?? 1}` : l.kind === "text" ? "Texte" : "Image";
    const maxShot = Math.min(MAX_SHOTS, shots + 1);
    return (
        <>
            <PanelHeader title={title} onClose={onClose}/>
            {l.kind === "photo" && (
                <Section title="Quelle photo de l'invité ?">
                    <div className="flex flex-wrap gap-1.5">
                        {Array.from({length: maxShot}, (_, i) => i + 1).map((n) => (
                            <button key={n} type="button" onClick={() => set({shot: n})}
                                    className={cn("h-9 w-9 cursor-pointer rounded-lg text-sm font-bold", l.shot === n ? "text-white" : "bg-input text-muted hover:text-text")}
                                    style={l.shot === n ? {backgroundColor: photoTint(n)} : undefined}>{n}</button>
                        ))}
                    </div>
                    <p className="mt-2 text-xs text-tertiary">Même numéro = même photo, répétée.</p>
                    {formats.mixed && !sameFormat(l, formats.main) && (
                        <div className="mt-3">
                            <FormatWarning>
                                <Button size="sm" variant="secondary" className="mt-2.5 w-full" onClick={() => onUpdate(l.id, (x) => {
                                    // Same width, height of the main photos' shape, around the same centre.
                                    const h = Math.round(x.w / formats.main);
                                    return {h, y: Math.round(x.y + (x.h - h) / 2)};
                                })}>
                                    Mettre au format {ratioLabel(formats.main)}
                                </Button>
                            </FormatWarning>
                        </div>
                    )}
                </Section>
            )}
            {l.kind === "text" && l.text && (
                <Section title="Texte">
                    <div className="flex flex-col gap-3">
                        <textarea
                            value={l.text.content}
                            onChange={(e) => setText({content: e.target.value}, "content")}
                            rows={2}
                            maxLength={300}
                            className="w-full resize-y rounded-lg bg-input px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary"
                        />
                        <select value={l.text.font} onChange={(e) => setText({font: e.target.value})}
                                className="h-9 rounded-lg bg-input px-2 text-sm outline-none" style={{font: fontCss(l.text, 14)}}>
                            {FONTS.map((f) => <option key={f.name} value={f.name} style={{fontFamily: f.css}}>{f.name}</option>)}
                        </select>
                        <div className="flex items-center gap-1">
                            <input type="color" value={l.text.color.toLowerCase()} onChange={(e) => setText({color: e.target.value.toUpperCase()}, "color")}
                                   className="h-9 w-10 cursor-pointer rounded border-0 bg-transparent" title="Couleur"/>
                            <IconButton label="Gras" active={l.text.bold} onClick={() => setText({bold: !l.text!.bold})}><FaBold/></IconButton>
                            <IconButton label="Italique" active={l.text.italic} onClick={() => setText({italic: !l.text!.italic})}><FaItalic/></IconButton>
                            <span className="mx-1 h-6 w-px bg-line"/>
                            <IconButton label="Aligner à gauche" active={l.text.align === "left"} onClick={() => setText({align: "left"})}><FaAlignLeft/></IconButton>
                            <IconButton label="Centrer" active={l.text.align === "center"} onClick={() => setText({align: "center"})}><FaAlignCenter/></IconButton>
                            <IconButton label="Aligner à droite" active={l.text.align === "right"} onClick={() => setText({align: "right"})}><FaAlignRight/></IconButton>
                        </div>
                        <Slider label="Taille" value={Math.round(l.text.size)} min={20} max={500} onChange={(v) => setText({size: v}, "size")} format={(v) => `${v} px`}/>
                    </div>
                </Section>
            )}
            {l.kind === "image" && (
                <Section title="Image">
                    <Slider label="Opacité" value={Math.round(l.opacity * 100)} min={5} max={100}
                            onChange={(v) => set({opacity: v / 100}, "opacity")} format={(v) => `${v} %`}/>
                </Section>
            )}
            <div className="flex items-center justify-between gap-1 px-3 py-3">
                <div className="flex gap-1">
                    <IconButton label="Mettre devant" onClick={() => onReorder(l.id, "front")}><MdFlipToFront/></IconButton>
                    <IconButton label="Mettre derrière" onClick={() => onReorder(l.id, "back")}><MdFlipToBack/></IconButton>
                    <IconButton label="Dupliquer (Ctrl+D)" onClick={() => onDuplicate(l.id)}><FaClone/></IconButton>
                    <IconButton label={l.locked ? "Déverrouiller" : "Verrouiller"} active={l.locked} onClick={() => set({locked: !l.locked})}>
                        {l.locked ? <FaLock/> : <FaLockOpen/>}
                    </IconButton>
                </div>
                <IconButton label="Supprimer (Suppr)" className="hover:!bg-destructive/20 hover:!text-destructive" onClick={() => onRemove(l.id)}>
                    <FaRegTrashAlt/>
                </IconButton>
            </div>
        </>
    );
}

function LayersList({doc, selectedId, onSelect, onUpdate, onReorder, image}: {
    doc: DesignDocument; selectedId: string | null; onSelect: (id: string | null) => void;
    onUpdate: (id: string, patch: Partial<DesignLayer>) => void; onReorder: (id: string, to: number) => void;
    image: (asset: string) => HTMLImageElement | undefined;
}) {
    const [dragging, setDragging] = useState<string | null>(null);
    const [over, setOver] = useState<number | null>(null);
    // Front first, like a stack seen from above; the background always last.
    const list = useMemo(() => doc.layers.map((l, i) => ({l, i})).reverse(), [doc.layers]);
    const bg = doc.background.asset ? image(doc.background.asset) : undefined;
    return (
        <div className="px-3 py-4">
                <h3 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted">Calques</h3>
                <ul className="flex flex-col gap-0.5">
                    {list.map(({l, i}) => (
                        <li
                            key={l.id}
                            draggable
                            onDragStart={(e) => {
                                setDragging(l.id);
                                e.dataTransfer.effectAllowed = "move";
                            }}
                            onDragOver={(e) => {
                                if (!dragging) return;
                                e.preventDefault();
                                setOver(i);
                            }}
                            onDragEnd={() => {
                                setDragging(null);
                                setOver(null);
                            }}
                            onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (dragging && dragging !== l.id) onReorder(dragging, i);
                                setDragging(null);
                                setOver(null);
                            }}
                            onClick={() => onSelect(l.id)}
                            className={cn("group flex h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-sm transition-colors",
                                l.id === selectedId ? "bg-primary/20 text-text" : "hover:bg-line/50",
                                over === i && dragging !== l.id && "ring-1 ring-primary", dragging === l.id && "opacity-40")}
                        >
                            <LayerIcon layer={l} image={l.asset ? image(l.asset) : undefined}/>
                            <span className={cn("min-w-0 flex-1 truncate", l.hidden && "text-tertiary line-through")}>{layerLabel(l)}</span>
                            {l.kind !== "photo" && (
                                <button type="button" title={l.hidden ? "Afficher" : "Masquer"}
                                        className={cn("cursor-pointer p-1 text-muted hover:text-text", !l.hidden && "opacity-0 group-hover:opacity-100")}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onUpdate(l.id, {hidden: !l.hidden});
                                        }}>
                                    {l.hidden ? <FaEyeSlash/> : <FaEye/>}
                                </button>
                            )}
                            <button type="button" title={l.locked ? "Déverrouiller" : "Verrouiller"}
                                    className={cn("cursor-pointer p-1 hover:text-text", l.locked ? "text-primary" : "text-tertiary opacity-0 group-hover:opacity-100")}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onUpdate(l.id, {locked: !l.locked});
                                    }}>
                                {l.locked ? <FaLock/> : <FaLockOpen/>}
                            </button>
                        </li>
                    ))}
                    <li onClick={() => onSelect(BACKGROUND)}
                        className={cn("mt-1 flex h-10 cursor-pointer items-center gap-2.5 rounded-lg border-t border-line px-2 text-sm transition-colors",
                            selectedId === BACKGROUND ? "bg-primary/20" : "hover:bg-line/50")}>
                        <span className="h-6 w-6 shrink-0 overflow-hidden rounded border border-line" style={{backgroundColor: doc.background.color}}>
                            {bg && <img src={bg.src} alt="" className="h-full w-full object-cover"/>}
                        </span>
                        <span className="flex-1">Fond</span>
                        <FaFillDrip className="text-tertiary"/>
                    </li>
                </ul>
                {doc.layers.length === 0 && <p className="mt-3 px-1 text-xs text-tertiary">Ajoute des éléments avec la boîte à outils en bas.</p>}
                {doc.layers.length > 1 && <p className="mt-3 px-1 text-xs text-tertiary">Le haut de la liste passe devant. Glisse un calque pour changer l'ordre.</p>}
        </div>
    );
}

function LayerIcon({layer: l, image}: { layer: DesignLayer; image?: HTMLImageElement }) {
    if (l.kind === "photo") {
        return <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-xs font-bold text-white" style={{backgroundColor: photoTint(l.shot ?? 1)}}>{l.shot}</span>;
    }
    if (l.kind === "image" && image) {
        return <img src={image.src} alt="" className="h-6 w-6 shrink-0 rounded bg-[repeating-conic-gradient(#3a3333_0%_25%,#2a2424_0%_50%)] bg-[length:8px_8px] object-contain"/>;
    }
    return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-input text-xs text-muted">
            {l.kind === "text" ? <FaFont/> : <FaImage/>}
        </span>
    );
}

/** After "Enregistrer": what the booth needs to get the change, and where to go next. */
function SavedModal({open, onClose, event, eventId, shots, formats, busy, onGo}: {
    open: boolean; onClose: () => void; event: StudioEvent | null; eventId: number; shots: number; formats: PhotoFormats;
    busy: boolean; onGo: (to: string) => void;
}) {
    const full = !!event && event.designs.length >= MAX_EVENT_DESIGNS;
    return (
        <Modal open={open} onClose={onClose} title="Collage enregistré">
            <p className="text-sm text-muted">
                Il fait partie de l'évènement <span className="font-semibold text-text">{event?.name ?? "…"}</span>
                {event && <> (code <span className="whitespace-nowrap font-mono font-bold text-primary">{formatCode(event.code)}</span>)</>}.
            </p>
            <p className="mt-3 rounded-lg bg-page/70 px-3 py-2 text-sm text-muted">
                Si la borne a déjà l'évènement, mets-le à jour pour récupérer ce collage :
                <span className="font-semibold text-text"> Admin → Événement → Mettre à jour</span>. Sinon, tape le code de
                l'évènement sur la borne.
            </p>
            {formats.mixed && <div className="mt-3"><FormatWarning/></div>}
            {shots === 0 && <p className="mt-3 rounded-lg bg-warning/15 px-3 py-2 text-sm text-warning">Ajoute au moins une photo : sans photo, la borne ne pourra pas utiliser ce collage.</p>}
            <div className="mt-5 flex flex-col gap-2">
                <Button disabled={busy} onClick={() => onGo(`/evenement/${eventId}`)}>Retour à l'évènement</Button>
                <Button variant="secondary" disabled={busy || full} onClick={() => onGo(`/nouveau?event=${eventId}`)}
                        title={full ? `L'évènement a déjà ${MAX_EVENT_DESIGNS} collages` : undefined}>
                    Créer un autre collage dans cet évènement
                </Button>
                <Button variant="ghost" onClick={onClose}>Continuer à modifier</Button>
            </div>
        </Modal>
    );
}
