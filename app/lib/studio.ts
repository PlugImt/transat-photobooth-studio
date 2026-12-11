// The collage studio (photobooth.transat.dev): types shared with the API, the browser's calls to it (through
// /studio/api) and the renderer that draws a design exactly as the booths print it.

import boothCatalog from "./booth-presets.json";

export const SHEET = {landscape: {width: 1800, height: 1200}, portrait: {width: 1200, height: 1800}} as const;
export const MAX_SHOTS = 8;
/** 2 mm at 300 dpi: what the printer may trim off each edge. */
export const BLEED_PX = 24;

export type LayerKind = "photo" | "image" | "text";

export interface DesignText {
    content: string;
    font: string;
    color: string;
    size: number;
    align: "left" | "center" | "right";
    bold?: boolean;
    italic?: boolean;
}

export interface DesignLayer {
    id: string;
    kind: LayerKind;
    name?: string;
    x: number;
    y: number;
    w: number;
    h: number;
    rotation: number;
    opacity: number;
    hidden?: boolean;
    locked?: boolean;
    shot?: number;
    asset?: string;
    text?: DesignText;
}

export interface DesignDocument {
    version: number;
    width: number;
    height: number;
    background: { color: string; asset?: string };
    layers: DesignLayer[];
}

export interface DesignAsset {
    id: string;
    mime: string;
    sha256: string;
    width: number;
    height: number;
    size: number;
}

export interface DesignSummary {
    id: number;
    /** Internal: the booths download the collage with it. Never shown: the event's code is the only one people see. */
    code: string;
    name: string;
    preset: string;
    /** The event the collage belongs to: every collage is in one. */
    event_id: number;
    revision: number;
    width: number;
    height: number;
    photo_count: number;
    has_preview: boolean;
    applied_count: number;
    last_applied_at: string | null;
    created_at: string;
    updated_at: string;
    expires_at: string;
}

export interface Design extends DesignSummary {
    document: DesignDocument;
    assets: DesignAsset[];
}

export interface FrameZone {
    x: number;
    y: number;
    w: number;
    h: number;
    shot?: number;
}

export interface CatalogLayout {
    type: string;
    title: string;
    width: number;
    height: number;
    title_zone?: FrameZone;
    photos: FrameZone[];
    enabled_by_default?: boolean;
}

export interface LayoutCatalog {
    aspects: Record<string, CatalogLayout[]>;
}

/** A starting point: one of the booth's layouts, or a blank sheet. */
export interface Preset {
    id: string;
    title: string;
    width: number;
    height: number;
    photos: FrameZone[];
}

export const BLANK_PRESETS: Preset[] = [
    {id: "BLANK_LANDSCAPE", title: "Feuille vierge paysage", ...SHEET.landscape, photos: []},
    {id: "BLANK_PORTRAIT", title: "Feuille vierge portrait", ...SHEET.portrait, photos: []},
];

export type PhotoAspect = "RATIO_3_2" | "RATIO_4_3" | "RATIO_16_9";

export const PHOTO_ASPECTS: { id: PhotoAspect; label: string; hint: string }[] = [
    {id: "RATIO_3_2", label: "3:2", hint: "Appareil reflex"},
    {id: "RATIO_4_3", label: "4:3", hint: "Tablette"},
    {id: "RATIO_16_9", label: "16:9", hint: "Webcam"},
];

/** The tablet's own layouts for a photo ratio, copied from the booth app (scripts/sync-booth-presets.mjs). */
export function boothPresets(aspect: PhotoAspect): Preset[] {
    const layouts = (boothCatalog as LayoutCatalog).aspects[aspect] ?? [];
    return layouts.map((l) => ({id: l.type, title: l.title, width: l.width, height: l.height, photos: l.photos}));
}

export function newId(prefix = "l"): string {
    return `${prefix}${Math.random().toString(36).slice(2, 10)}`;
}

export function documentFromPreset(p: Preset): DesignDocument {
    return {
        version: 1,
        width: p.width,
        height: p.height,
        background: {color: "#FFFFFF"},
        layers: p.photos.map((z, i) => ({
            id: newId("p"),
            kind: "photo",
            x: z.x,
            y: z.y,
            w: z.w,
            h: z.h,
            rotation: 0,
            opacity: 1,
            shot: z.shot ?? i + 1,
        })),
    };
}

export function photoCount(doc: DesignDocument): number {
    return doc.layers.reduce((n, l) => (l.kind === "photo" ? Math.max(n, l.shot ?? 1) : n), 0);
}

/** Renumbers the photos 1..n without gaps, keeping their order (the booth needs every number it prints). */
export function compactShots(doc: DesignDocument): DesignDocument {
    const used = [...new Set(doc.layers.filter((l) => l.kind === "photo").map((l) => l.shot ?? 1))].sort((a, b) => a - b);
    const map = new Map(used.map((s, i) => [s, i + 1]));
    if (used.every((s, i) => s === i + 1)) return doc;
    return {...doc, layers: doc.layers.map((l) => (l.kind === "photo" ? {...l, shot: map.get(l.shot ?? 1) ?? 1} : l))};
}

export function layerLabel(l: DesignLayer): string {
    if (l.name) return l.name;
    if (l.kind === "photo") return `Photo ${l.shot ?? 1}`;
    if (l.kind === "text") return l.text?.content?.split("\n")[0]?.slice(0, 28) || "Texte";
    return "Image";
}

/* ---------- API ---------- */

const TOKEN_KEY = "transat.studio.token";

export function getToken(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
}

/* ---------- Events ---------- */

/** A collage of an event, as the event lists it. */
export interface EventDesign {
    id: number;
    /** Internal, like DesignSummary.code. */
    code: string;
    name: string;
    revision: number;
    photo_count: number;
    has_preview: boolean;
    updated_at: string;
}

/** An event: up to MAX_EVENT_DESIGNS collages with the settings the booth applies. Its code, typed on a booth, brings
 * the whole event in: it is the only code people see. */
export interface StudioEvent {
    id: number;
    code: string;
    name: string;
    /** yyyy-mm-dd */
    date: string;
    photo_aspect: PhotoAspect;
    max_prints_per_session: number;
    approval_required: boolean;
    designs: EventDesign[];
    created_at: string;
    updated_at: string;
}

export interface StudioEventInput {
    name: string;
    date: string;
    photo_aspect: PhotoAspect;
    max_prints_per_session: number;
    approval_required: boolean;
}

export const MAX_EVENT_DESIGNS = 6;
export const MAX_PRINTS = 20;

export function formatDay(date: string): string {
    const [y, m, d] = date.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("fr-FR", {weekday: "long", day: "numeric", month: "long", year: "numeric"});
}

export function today(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export class ApiError extends Error {
    constructor(public status: number, message: string) {
        super(message);
    }
}

/** Translates the API's messages for the people using the studio. */
function frenchError(status: number, message: string): string {
    if (status === 401) return "Ta session a expiré : reconnecte-toi.";
    if (status === 409 && message.includes("changed elsewhere")) return "Ce collage a été modifié dans un autre onglet : recharge la page.";
    if (message.includes("at most 6 collages")) return "Un évènement contient au plus 6 collages (les emplacements de la borne).";
    if (message.includes("prints per session")) return "Le nombre de tirages doit être entre 1 et 20.";
    if (message === "event name is required") return "Donne un nom à l'évènement.";
    if (message.includes("event date")) return "Choisis une date.";
    if (message === "event not found") return "Cet évènement n'existe plus.";
    if (message.includes("belongs to an event")) return "Un collage fait toujours partie d'un évènement : choisis-en un ou crée-le d'abord.";
    if (status === 413) return "Fichier trop lourd.";
    if (status === 429) return "Trop de requêtes, patiente quelques secondes.";
    if (message === "Invalid credentials") return "Email ou mot de passe incorrect.";
    if (message.includes("not verified") || message.includes("verify")) return "Ton compte n'est pas encore vérifié : termine l'inscription dans l'app Transat.";
    return message || `Erreur ${status}`;
}

async function call<T>(method: string, path: string, body?: BodyInit | object, signal?: AbortSignal): Promise<T> {
    const headers: Record<string, string> = {Accept: "application/json"};
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    let payload: BodyInit | undefined;
    if (body instanceof FormData || body instanceof Blob) payload = body;
    else if (body !== undefined) {
        headers["Content-Type"] = "application/json";
        payload = JSON.stringify(body);
    }
    let res: Response;
    try {
        res = await fetch(`/api/${path}`, {method, headers, body: payload, signal});
    } catch (e) {
        if ((e as Error).name === "AbortError") throw e;
        throw new ApiError(0, "Pas de connexion : vérifie ton réseau.");
    }
    if (res.status === 401 && path !== "auth/login") {
        setToken(null);
        window.dispatchEvent(new Event("studio-logout"));
    }
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new ApiError(res.status, frenchError(res.status, String(err.error ?? "")));
    }
    if (res.headers.get("content-type")?.includes("application/json")) return (await res.json()) as T;
    return (await res.blob()) as T;
}

export const studioApi = {
    login: (email: string, password: string) => call<{ token: string }>("POST", "auth/login", {email, password}),
    list: () => call<{ designs: DesignSummary[]; lifetime_days: number }>("GET", "photobooth/studio/designs"),
    get: (id: number) => call<Design>("GET", `photobooth/studio/designs/${id}`),
    /** Creates a collage in an event (required). */
    create: (name: string, preset: string, document: DesignDocument, eventId: number) =>
        call<Design>("POST", "photobooth/studio/designs", {name, preset, document, event_id: eventId}),
    /** Moves a collage to another event (it never leaves events altogether). */
    moveDesign: (id: number, eventId: number) => call<Design>("PUT", `photobooth/studio/designs/${id}/event`, {event_id: eventId}),
    events: () => call<{ events: StudioEvent[]; max_designs: number }>("GET", "photobooth/studio/events"),
    event: (id: number) => call<StudioEvent>("GET", `photobooth/studio/events/${id}`),
    createEvent: (input: StudioEventInput) => call<StudioEvent>("POST", "photobooth/studio/events", input),
    updateEvent: (id: number, input: StudioEventInput) => call<StudioEvent>("PUT", `photobooth/studio/events/${id}`, input),
    removeEvent: (id: number) => call<{ ok: boolean }>("DELETE", `photobooth/studio/events/${id}`),
    update: (id: number, name: string, revision: number, document: DesignDocument) =>
        call<Design>("PUT", `photobooth/studio/designs/${id}`, {name, revision, document}),
    remove: (id: number) => call<{ ok: boolean }>("DELETE", `photobooth/studio/designs/${id}`),
    duplicate: (id: number) => call<Design>("POST", `photobooth/studio/designs/${id}/duplicate`),
    addAsset: (id: number, file: Blob) => {
        const form = new FormData();
        form.set("file", file, file.type === "image/jpeg" ? "image.jpg" : "image.png");
        return call<DesignAsset>("POST", `photobooth/studio/designs/${id}/assets`, form);
    },
    asset: (id: number, asset: string, signal?: AbortSignal) =>
        call<Blob>("GET", `photobooth/studio/designs/${id}/assets/${asset}`, undefined, signal),
    setPreview: (id: number, jpeg: Blob) => {
        const form = new FormData();
        form.set("file", jpeg, "preview.jpg");
        return call<{ ok: boolean }>("PUT", `photobooth/studio/designs/${id}/preview`, form);
    },
    preview: (id: number, signal?: AbortSignal) => call<Blob>("GET", `photobooth/studio/designs/${id}/preview`, undefined, signal),
};

/* ---------- Pictures ---------- */

const MAX_UPLOAD_PX = 3600;
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

/**
 * Turns any picture the browser can open into what the API takes: a PNG (transparency kept) or a JPEG, at most
 * MAX_UPLOAD_PX on its longest side.
 */
export async function normalizeImage(file: Blob): Promise<Blob> {
    let bitmap: ImageBitmap;
    try {
        bitmap = await createImageBitmap(file);
    } catch {
        throw new Error("Ce fichier n'est pas une image lisible (PNG, JPEG, WebP…).");
    }
    const fits = Math.max(bitmap.width, bitmap.height) <= MAX_UPLOAD_PX;
    if (fits && (file.type === "image/png" || file.type === "image/jpeg") && file.size <= MAX_UPLOAD_BYTES) {
        bitmap.close();
        return file;
    }
    const scale = Math.min(1, MAX_UPLOAD_PX / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
    let out = await toBlob(canvas, type, 0.92);
    if (out.size > MAX_UPLOAD_BYTES) out = await toBlob(canvas, "image/jpeg", 0.85);
    return out;
}

export function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
    return new Promise((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Export impossible"))), type, quality));
}

/* ---------- Text ---------- */

export const FONTS = [
    {name: "Poppins", css: "'Poppins', sans-serif"},
    {name: "Montserrat", css: "'Montserrat', sans-serif"},
    {name: "Playfair Display", css: "'Playfair Display', serif"},
    {name: "Bebas Neue", css: "'Bebas Neue', sans-serif"},
    {name: "Pacifico", css: "'Pacifico', cursive"},
    {name: "Caveat", css: "'Caveat', cursive"},
    {name: "Lobster", css: "'Lobster', cursive"},
    {name: "Special Elite", css: "'Special Elite', monospace"},
];

export const FONTS_STYLESHEET =
    "https://fonts.googleapis.com/css2?family=Poppins:ital,wght@0,400;0,700;1,400;1,700&family=Montserrat:ital,wght@0,400;0,700;1,400;1,700" +
    "&family=Playfair+Display:ital,wght@0,400;0,700;1,400;1,700&family=Bebas+Neue&family=Pacifico&family=Caveat:wght@400;700" +
    "&family=Lobster&family=Special+Elite&display=swap";

export function fontCss(t: DesignText, sizePx: number): string {
    const family = FONTS.find((f) => f.name === t.font)?.css ?? "sans-serif";
    return `${t.italic ? "italic " : ""}${t.bold ? "700 " : "400 "}${sizePx}px ${family}`;
}

export async function loadFont(t: DesignText) {
    try {
        await document.fonts.load(fontCss(t, 40), t.content || "A");
    } catch {
        /* the fallback font draws it */
    }
}

export const LINE_HEIGHT = 1.2;
/** Inner margin of a text box, as a share of the font size. */
const TEXT_PAD = 0.15;

/** Splits the text into lines no wider than the box, at spaces when possible. */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const out: string[] = [];
    for (const paragraph of text.split("\n")) {
        const words = paragraph.split(/(\s+)/);
        let line = "";
        for (const word of words) {
            const candidate = line + word;
            if (line && ctx.measureText(candidate.trimEnd()).width > maxWidth) {
                out.push(line.trimEnd());
                line = word.trimStart();
                // A single word wider than the box is cut.
                while (ctx.measureText(line).width > maxWidth && line.length > 1) {
                    let cut = line.length - 1;
                    while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > maxWidth) cut--;
                    out.push(line.slice(0, cut));
                    line = line.slice(cut);
                }
            } else {
                line = candidate;
            }
        }
        out.push(line.trimEnd());
    }
    return out;
}

let measureCanvas: HTMLCanvasElement | null = null;

/** Height a text needs in a box [width] wide, in canvas pixels. */
export function textHeight(t: DesignText, width: number): number {
    measureCanvas ??= document.createElement("canvas");
    const ctx = measureCanvas.getContext("2d")!;
    ctx.font = fontCss(t, t.size);
    const lines = wrapText(ctx, t.content || " ", Math.max(1, width - 2 * TEXT_PAD * t.size));
    return Math.ceil(lines.length * t.size * LINE_HEIGHT + 2 * TEXT_PAD * t.size);
}

/** Draws a text layer's content into a box of w x h canvas pixels, scaled by [scale]. */
export function drawText(ctx: CanvasRenderingContext2D, t: DesignText, w: number, h: number, scale: number) {
    const size = t.size * scale;
    const pad = TEXT_PAD * size;
    ctx.font = fontCss(t, size);
    ctx.fillStyle = t.color;
    ctx.textBaseline = "middle";
    ctx.textAlign = t.align;
    const lines = wrapText(ctx, t.content, Math.max(1, w * scale - 2 * pad));
    const lineH = size * LINE_HEIGHT;
    const top = (h * scale - lines.length * lineH) / 2 + lineH / 2;
    const x = t.align === "left" ? pad : t.align === "right" ? w * scale - pad : (w * scale) / 2;
    lines.forEach((line, i) => ctx.fillText(line, x, top + i * lineH));
}

/** A text layer as the booths draw it: a transparent PNG of its box at print resolution. */
export async function rasterizeText(l: DesignLayer): Promise<Blob> {
    const t = l.text!;
    await loadFont(t);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(l.w));
    canvas.height = Math.max(1, Math.round(l.h));
    drawText(canvas.getContext("2d")!, t, l.w, l.h, canvas.width / l.w);
    return toBlob(canvas, "image/png");
}

/** What a text's picture depends on: when it changes, the picture is drawn again. */
export function textKey(l: DesignLayer): string {
    return JSON.stringify([l.text, Math.round(l.w), Math.round(l.h)]);
}

/* ---------- Rendering ---------- */

export type ImageSource = (asset: string) => CanvasImageSource | undefined;

function drawCover(ctx: CanvasRenderingContext2D, img: CanvasImageSource, w: number, h: number, srcW: number, srcH: number) {
    const s = Math.max(w / srcW, h / srcH);
    const cw = w / s;
    const ch = h / s;
    ctx.drawImage(img, (srcW - cw) / 2, (srcH - ch) / 2, cw, ch, 0, 0, w, h);
}

function sizeOf(img: CanvasImageSource): [number, number] {
    const anyImg = img as { naturalWidth?: number; naturalHeight?: number; width: number; height: number };
    return [anyImg.naturalWidth || anyImg.width, anyImg.naturalHeight || anyImg.height];
}

const PHOTO_TINTS = ["#ec7f32", "#3b82f6", "#22c55e", "#a855f7", "#ef4444", "#14b8a6", "#eab308", "#ec4899"];

export function photoTint(shot: number): string {
    return PHOTO_TINTS[(shot - 1) % PHOTO_TINTS.length];
}

/** Placeholder for a guest's photo: a tinted card with its number. */
function drawPhotoPlaceholder(ctx: CanvasRenderingContext2D, w: number, h: number, shot: number) {
    const tint = photoTint(shot);
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, tint + "cc");
    g.addColorStop(1, tint + "66");
    ctx.fillStyle = "#2b2424";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = `700 ${Math.min(w, h) * 0.38}px Poppins, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(shot), w / 2, h / 2);
}

/**
 * Draws a design like the booths do: background colour, background picture (cover), then every layer in order;
 * photos centre-cropped into their box, pictures stretched to theirs.
 */
export function renderDesign(
    ctx: CanvasRenderingContext2D,
    doc: DesignDocument,
    scale: number,
    image: ImageSource,
    opts: { photos?: (shot: number) => CanvasImageSource | undefined } = {},
) {
    const W = doc.width * scale;
    const H = doc.height * scale;
    ctx.save();
    ctx.fillStyle = doc.background.color;
    ctx.fillRect(0, 0, W, H);
    const bg = doc.background.asset ? image(doc.background.asset) : undefined;
    if (bg) drawCover(ctx, bg, W, H, ...sizeOf(bg));
    for (const l of doc.layers) {
        if (l.hidden && l.kind !== "photo") continue;
        const w = l.w * scale;
        const h = l.h * scale;
        ctx.save();
        ctx.globalAlpha = l.opacity ?? 1;
        ctx.translate(l.x * scale + w / 2, l.y * scale + h / 2);
        ctx.rotate(((l.rotation || 0) * Math.PI) / 180);
        ctx.translate(-w / 2, -h / 2);
        if (l.kind === "photo") {
            ctx.beginPath();
            ctx.rect(0, 0, w, h);
            ctx.clip();
            const photo = opts.photos?.(l.shot ?? 1);
            if (photo) drawCover(ctx, photo, w, h, ...sizeOf(photo));
            else drawPhotoPlaceholder(ctx, w, h, l.shot ?? 1);
        } else if (l.kind === "image") {
            const img = l.asset ? image(l.asset) : undefined;
            if (img) ctx.drawImage(img, 0, 0, w, h);
        } else if (l.text) {
            drawText(ctx, l.text, l.w, l.h, scale);
        }
        ctx.restore();
    }
    ctx.restore();
}

/** Loads a picture of a design as an <img> (the API needs the token, so through a blob URL). */
export async function loadAssetImage(designId: number, asset: string, signal?: AbortSignal): Promise<HTMLImageElement> {
    const blob = await studioApi.asset(designId, asset, signal);
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
}

export function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString("fr-FR", {day: "numeric", month: "long", year: "numeric"});
}

export function formatCode(code: string): string {
    return `${code.slice(0, 3)} ${code.slice(3)}`;
}
