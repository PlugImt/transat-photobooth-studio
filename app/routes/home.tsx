import {useEffect, useState} from "react";
import {Link, useNavigate, useSearchParams} from "react-router";
import {FaCopy, FaFolderPlus, FaPlus, FaRegTrashAlt, FaSignOutAlt} from "react-icons/fa";

import {logout, RequireLogin} from "../lib/auth";
import {EventForm} from "../lib/events";
import {
    type DesignSummary, formatCode, formatDate, formatDay, MAX_EVENT_DESIGNS, type StudioEvent, type StudioEventInput,
    studioApi, today,
} from "../lib/studio";
import {Badge, Button, Card, IconButton, Logo, Modal, Spinner} from "../lib/ui";

export default function Home() {
    return (
        <RequireLogin>
            <Events/>
        </RequireLogin>
    );
}

export function Header({children}: { children?: React.ReactNode }) {
    return (
        <header className="sticky top-0 z-30 border-b border-line bg-page/90 backdrop-blur">
            <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
                <Logo/>
                <div className="flex items-center gap-2">
                    {children}
                    <IconButton label="Se déconnecter" onClick={logout}><FaSignOutAlt/></IconButton>
                </div>
            </div>
        </header>
    );
}

function Events() {
    const navigate = useNavigate();
    // "/?collage=1" (from /nouveau without an event): asks straight away which event the new collage goes in.
    const [params, setParams] = useSearchParams();
    const [events, setEvents] = useState<StudioEvent[] | null>(null);
    const [error, setError] = useState("");
    const [creatingEvent, setCreatingEvent] = useState(false);
    const [choosing, setChoosing] = useState(params.get("collage") === "1");

    useEffect(() => {
        studioApi.events().then((e) => setEvents(e.events)).catch((e) => setError((e as Error).message));
    }, []);

    function closeChooser() {
        setChoosing(false);
        if (params.has("collage")) setParams({}, {replace: true});
    }

    return (
        <div className="min-h-screen">
            <Header>
                <Button variant="secondary" onClick={() => setChoosing(true)}><FaPlus/> Nouveau collage</Button>
                <Button onClick={() => setCreatingEvent(true)}><FaFolderPlus/> Nouvel évènement</Button>
            </Header>
            <main className="mx-auto max-w-6xl px-4 py-8">
                <h1 className="text-2xl font-bold">Mes évènements</h1>
                <p className="mt-1 text-sm text-muted">
                    Chaque collage fait partie d'un évènement. Un évènement contient jusqu'à {MAX_EVENT_DESIGNS} collages
                    et a un seul code : sur la borne, ce code installe l'évènement avec tous ses collages.
                </p>

                <HowTo/>

                {error && <p className="mt-6 rounded-lg bg-destructive/15 px-4 py-3 text-sm text-destructive">{error}</p>}
                {events === null && !error && <div className="mt-16 flex justify-center"><Spinner/></div>}

                {events && (
                    <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {events.map((e) => <EventCard key={e.id} event={e}/>)}
                        <button type="button" onClick={() => setCreatingEvent(true)}
                                className="flex min-h-48 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-[1.5px] border-dashed border-line text-muted transition-colors hover:border-primary/60 hover:text-text">
                            <FaFolderPlus className="text-2xl"/>
                            <span className="font-semibold">Nouvel évènement</span>
                        </button>
                    </div>
                )}
            </main>

            <NewEventModal open={creatingEvent} onClose={() => setCreatingEvent(false)}
                           onCreated={(e) => navigate(`/evenement/${e.id}`)}/>
            <ChooseEventModal open={choosing} events={events} onClose={closeChooser}/>
        </div>
    );
}

/** A new collage always goes in an event: pick one with room left, or create one first. */
function ChooseEventModal({open, events, onClose}: { open: boolean; events: StudioEvent[] | null; onClose: () => void }) {
    const navigate = useNavigate();
    const [creating, setCreating] = useState(false);
    if (creating) {
        return <NewEventModal open onClose={() => setCreating(false)} onCreated={(e) => navigate(`/nouveau?event=${e.id}`)}/>;
    }
    return (
        <Modal open={open} onClose={onClose} title="Dans quel évènement ?">
            <p className="text-sm text-muted">Un collage fait toujours partie d'un évènement : c'est le code de l'évènement qu'on tape sur la borne.</p>
            <div className="mt-4 flex flex-col gap-2">
                {events?.map((e) => {
                    const full = e.designs.length >= MAX_EVENT_DESIGNS;
                    return (
                        <button key={e.id} type="button" disabled={full} onClick={() => navigate(`/nouveau?event=${e.id}`)}
                                className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border-[1.5px] border-line px-4 py-3 text-left transition-colors hover:border-primary/60 disabled:cursor-not-allowed disabled:opacity-50">
                            <span className="min-w-0">
                                <span className="block truncate font-semibold">{e.name}</span>
                                <span className="block text-xs text-muted first-letter:uppercase">{formatDay(e.date)}{full ? " · complet" : ""}</span>
                            </span>
                            <Badge tone={full ? "muted" : "primary"}>{e.designs.length}/{MAX_EVENT_DESIGNS}</Badge>
                        </button>
                    );
                })}
                <Button variant={events && events.length > 0 ? "ghost" : "default"} className="mt-1" onClick={() => setCreating(true)}>
                    <FaFolderPlus/> Nouvel évènement
                </Button>
            </div>
        </Modal>
    );
}

/** Creates an event from its settings, then hands it over. */
export function NewEventModal({open, onClose, onCreated}:
                              { open: boolean; onClose: () => void; onCreated: (e: StudioEvent) => void }) {
    const [value, setValue] = useState<StudioEventInput>(() => ({
        name: "", date: today(), photo_aspect: "RATIO_3_2", max_prints_per_session: 5, approval_required: true,
    }));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function create() {
        setBusy(true);
        setError("");
        try {
            onCreated(await studioApi.createEvent(value));
        } catch (e) {
            setError((e as Error).message);
            setBusy(false);
        }
    }

    return (
        <Modal open={open} onClose={onClose} title="Nouvel évènement" wide>
            <EventForm value={value} onChange={setValue}/>
            {error && <p className="mt-4 rounded-lg bg-destructive/15 px-4 py-3 text-sm text-destructive">{error}</p>}
            <div className="mt-6 flex justify-end gap-2">
                <Button variant="ghost" onClick={onClose}>Annuler</Button>
                <Button loading={busy} disabled={!value.name.trim()} onClick={create}>Créer l'évènement</Button>
            </div>
        </Modal>
    );
}

function HowTo() {
    const steps = [
        ["Crée un évènement", "Nom, date, limite de tirages et validation des photos. Il reçoit un code."],
        ["Ajoute ses collages", `Jusqu'à ${MAX_EVENT_DESIGNS}, à partir des mises en page de la borne ou d'une feuille vierge.`],
        ["Tape le code sur la borne", "Accueil → « Choisir l'évènement » → « Importer avec un code ». Tous les collages arrivent."],
    ];
    return (
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {steps.map(([title, text], i) => (
                <div key={title} className="flex gap-3 rounded-xl border-[1.5px] border-line bg-card/60 px-4 py-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/25 text-sm font-bold text-primary">{i + 1}</span>
                    <div>
                        <p className="font-semibold">{title}</p>
                        <p className="text-sm text-muted">{text}</p>
                    </div>
                </div>
            ))}
        </div>
    );
}

function EventCard({event: e}: { event: StudioEvent }) {
    return (
        <Link to={`/evenement/${e.id}`}>
            <Card className="flex h-full flex-col gap-3 px-4 transition-colors hover:border-primary/60">
                <div className="grid h-32 grid-cols-3 grid-rows-2 gap-1.5 rounded-lg bg-page/60 p-2">
                    {Array.from({length: MAX_EVENT_DESIGNS}, (_, i) => e.designs[i]
                        ? <Thumb key={`d${e.designs[i].id}`} design={e.designs[i]}/>
                        : <div key={`slot${i}`} className="rounded-sm border border-dashed border-line/70"/>)}
                </div>
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <p className="truncate font-semibold">{e.name}</p>
                        <p className="text-xs text-muted first-letter:uppercase">{formatDay(e.date)}</p>
                    </div>
                    <span className="shrink-0 text-right">
                        <span className="block text-[10px] uppercase tracking-wider text-tertiary">Code borne</span>
                        <span className="font-mono text-sm font-bold tracking-widest text-primary">{formatCode(e.code)}</span>
                    </span>
                </div>
                <div className="flex flex-wrap gap-1.5 border-t border-line pt-3">
                    <Badge tone="muted">{e.designs.length}/{MAX_EVENT_DESIGNS} collages</Badge>
                    <Badge tone="muted">{e.max_prints_per_session} tirage{e.max_prints_per_session > 1 ? "s" : ""} max.</Badge>
                    <Badge tone={e.approval_required ? "muted" : "success"}>{e.approval_required ? "Validation" : "Publication directe"}</Badge>
                </div>
            </Card>
        </Link>
    );
}

/** A collage's thumbnail, small. */
export function Thumb({design}: { design: { id: number; has_preview: boolean; revision: number } }) {
    const url = usePreview(design);
    return (
        <div className="flex h-full min-h-0 w-full items-center justify-center overflow-hidden rounded-sm">
            {url ? <img src={url} alt="" className="max-h-full max-w-full rounded-[2px]"/> : <div className="h-full w-full rounded-sm bg-white/80"/>}
        </div>
    );
}

function usePreview(design: { id: number; has_preview: boolean; revision: number }): string | null {
    const [url, setUrl] = useState<string | null>(null);
    useEffect(() => {
        if (!design.has_preview) return;
        const ctrl = new AbortController();
        let objectUrl: string | null = null;
        studioApi.preview(design.id, ctrl.signal).then((blob) => {
            objectUrl = URL.createObjectURL(blob);
            setUrl(objectUrl);
        }).catch(() => undefined);
        return () => {
            ctrl.abort();
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [design.id, design.has_preview, design.revision]);
    return url;
}

export function DesignPreview({design}: { design: DesignSummary }) {
    const url = usePreview(design);
    const portrait = design.height > design.width;
    return (
        <div className="flex h-52 items-center justify-center rounded-lg bg-page/60 p-3">
            {url
                ? <img src={url} alt="" className="max-h-full max-w-full rounded-sm shadow-lg"/>
                : <div className={portrait ? "h-full aspect-[2/3] rounded-sm bg-white/90" : "w-full aspect-[3/2] rounded-sm bg-white/90"}/>}
        </div>
    );
}

export function DesignCard({design, busy, onDuplicate, onDelete}: {
    design: DesignSummary; busy: boolean; onDuplicate?: () => void; onDelete: () => void;
}) {
    return (
        <Card className="flex flex-col gap-3 px-4 transition-colors hover:border-primary/60">
            <Link to={`/collage/${design.id}`} className="flex flex-col gap-3">
                <DesignPreview design={design}/>
                <div className="min-w-0">
                    <p className="truncate font-semibold">{design.name}</p>
                    <p className="text-xs text-muted">
                        {design.photo_count} photo{design.photo_count > 1 ? "s" : ""} · modifié le {formatDate(design.updated_at)}
                    </p>
                </div>
            </Link>
            <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                <Link to={`/collage/${design.id}`}><Button size="sm" variant="secondary">Modifier</Button></Link>
                <div className="flex">
                    {onDuplicate && <IconButton label="Dupliquer dans cet évènement" disabled={busy} onClick={onDuplicate}><FaCopy/></IconButton>}
                    <IconButton label="Supprimer" disabled={busy} onClick={onDelete} className="hover:text-destructive"><FaRegTrashAlt/></IconButton>
                </div>
            </div>
        </Card>
    );
}
