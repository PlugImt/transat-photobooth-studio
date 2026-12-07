import {useEffect, useState} from "react";
import {Link, useNavigate} from "react-router";
import {FaCopy, FaFolderMinus, FaFolderPlus, FaPlus, FaRegTrashAlt, FaSignOutAlt} from "react-icons/fa";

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
            <Designs/>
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

function Designs() {
    const navigate = useNavigate();
    const [designs, setDesigns] = useState<DesignSummary[] | null>(null);
    const [events, setEvents] = useState<StudioEvent[] | null>(null);
    const [lifetime, setLifetime] = useState(365);
    const [error, setError] = useState("");
    const [deleting, setDeleting] = useState<DesignSummary | null>(null);
    const [filing, setFiling] = useState<DesignSummary | null>(null);
    const [creatingEvent, setCreatingEvent] = useState(false);
    const [busy, setBusy] = useState(false);

    async function load() {
        try {
            const [d, e] = await Promise.all([studioApi.list(), studioApi.events()]);
            setDesigns(d.designs);
            setLifetime(d.lifetime_days);
            setEvents(e.events);
        } catch (e) {
            setError((e as Error).message);
        }
    }

    useEffect(() => {
        void load();
    }, []);

    async function duplicate(d: DesignSummary) {
        setBusy(true);
        try {
            const copy = await studioApi.duplicate(d.id);
            navigate(`/collage/${copy.id}`);
        } catch (e) {
            setError((e as Error).message);
            setBusy(false);
        }
    }

    async function remove() {
        if (!deleting) return;
        setBusy(true);
        try {
            await studioApi.remove(deleting.id);
            setDesigns((list) => list?.filter((d) => d.id !== deleting.id) ?? null);
            setDeleting(null);
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    }

    async function file(event: StudioEvent) {
        if (!filing) return;
        setBusy(true);
        try {
            await studioApi.moveDesign(filing.id, event.id);
            setFiling(null);
            await load();
        } catch (e) {
            setError((e as Error).message);
            setFiling(null);
        } finally {
            setBusy(false);
        }
    }

    const loose = designs?.filter((d) => d.event_id === null) ?? null;
    const loading = (designs === null || events === null) && !error;

    return (
        <div className="min-h-screen">
            <Header>
                <Button variant="secondary" onClick={() => setCreatingEvent(true)}><FaFolderPlus/> Nouvel évènement</Button>
                <Link to="/nouveau"><Button><FaPlus/> Nouveau collage</Button></Link>
            </Header>
            <main className="mx-auto max-w-6xl px-4 py-8">
                <h1 className="text-2xl font-bold">Mes évènements</h1>
                <p className="mt-1 text-sm text-muted">
                    Un évènement regroupe jusqu'à {MAX_EVENT_DESIGNS} collages avec sa date, sa limite de tirages et la
                    validation des photos. La borne le récupère en entier avec son code.
                </p>

                <HowTo/>

                {error && <p className="mt-6 rounded-lg bg-destructive/15 px-4 py-3 text-sm text-destructive">{error}</p>}
                {loading && <div className="mt-16 flex justify-center"><Spinner/></div>}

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

                {loose && (
                    <>
                        <h2 className="mt-14 text-xl font-bold">Collages hors évènement</h2>
                        <p className="mt-1 text-sm text-muted">
                            Gardés {lifetime === 365 ? "un an" : `${lifetime} jours`} après leur création. Range-les dans un
                            évènement, ou importe-les un par un depuis le panneau admin de la borne.
                        </p>
                        {loose.length === 0 && (
                            <Card className="mt-6 flex flex-col items-center gap-3 py-10 text-center">
                                <p className="text-sm text-muted">Aucun collage en dehors de tes évènements.</p>
                                <Link to="/nouveau"><Button variant="secondary"><FaPlus/> Nouveau collage</Button></Link>
                            </Card>
                        )}
                        {loose.length > 0 && (
                            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                                {loose.map((d) => (
                                    <DesignCard key={d.id} design={d} busy={busy} onDuplicate={() => duplicate(d)}
                                                onDelete={() => setDeleting(d)}
                                                onFile={events && events.length > 0 ? () => setFiling(d) : undefined}/>
                                ))}
                            </div>
                        )}
                    </>
                )}
            </main>

            <NewEventModal open={creatingEvent} onClose={() => setCreatingEvent(false)}
                           onCreated={(e) => navigate(`/evenement/${e.id}`)}/>

            <Modal open={!!filing} onClose={() => setFiling(null)} title="Ranger dans un évènement">
                <div className="flex flex-col gap-2">
                    {events?.map((e) => {
                        const full = e.designs.length >= MAX_EVENT_DESIGNS;
                        return (
                            <button key={e.id} type="button" disabled={full || busy} onClick={() => file(e)}
                                    className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border-[1.5px] border-line px-4 py-3 text-left transition-colors hover:border-primary/60 disabled:cursor-not-allowed disabled:opacity-50">
                                <span>
                                    <span className="block font-semibold">{e.name}</span>
                                    <span className="block text-xs text-muted">{formatDay(e.date)}</span>
                                </span>
                                <Badge tone={full ? "muted" : "primary"}>{e.designs.length}/{MAX_EVENT_DESIGNS}</Badge>
                            </button>
                        );
                    })}
                </div>
            </Modal>

            <Modal open={!!deleting} onClose={() => setDeleting(null)} title="Supprimer ce collage ?">
                <p className="text-sm text-muted">
                    « {deleting?.name} » et ses images seront supprimés définitivement. Les bornes qui l'utilisent déjà
                    gardent leur copie, mais le code {deleting && formatCode(deleting.code)} ne marchera plus.
                </p>
                <div className="mt-6 flex justify-end gap-2">
                    <Button variant="ghost" onClick={() => setDeleting(null)}>Annuler</Button>
                    <Button variant="destructive" loading={busy} onClick={remove}>Supprimer</Button>
                </div>
            </Modal>
        </div>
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
        ["Crée un évènement", "Nom, date, limite de tirages et validation des photos."],
        ["Ajoute tes collages", `Jusqu'à ${MAX_EVENT_DESIGNS}, à partir des mises en page de la borne ou d'une feuille vierge.`],
        ["Tape son code sur la borne", "Accueil → « Choisir l'évènement » → « Importer avec un code ». Tout est installé."],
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
                        ? <Thumb key={e.designs[i].id} design={e.designs[i]}/>
                        : <div key={i} className="rounded-sm border border-dashed border-line/70"/>)}
                </div>
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <p className="truncate font-semibold">{e.name}</p>
                        <p className="text-xs text-muted first-letter:uppercase">{formatDay(e.date)}</p>
                    </div>
                    <Badge>{formatCode(e.code)}</Badge>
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

export function DesignCard({design, busy, onDuplicate, onDelete, onFile, onUnfile}: {
    design: DesignSummary; busy: boolean; onDuplicate: () => void; onDelete?: () => void; onFile?: () => void; onUnfile?: () => void;
}) {
    return (
        <Card className="flex flex-col gap-3 px-4 transition-colors hover:border-primary/60">
            <Link to={`/collage/${design.id}`} className="flex flex-col gap-3">
                <DesignPreview design={design}/>
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <p className="truncate font-semibold">{design.name}</p>
                        <p className="text-xs text-muted">
                            {design.photo_count} photo{design.photo_count > 1 ? "s" : ""} · modifié le {formatDate(design.updated_at)}
                        </p>
                    </div>
                    <Badge>{formatCode(design.code)}</Badge>
                </div>
            </Link>
            <div className="flex items-center justify-between border-t border-line pt-3">
                <p className="text-xs text-tertiary">
                    {design.applied_count > 0
                        ? `Importé ${design.applied_count} fois sur une borne`
                        : `Supprimé le ${formatDate(design.expires_at)}`}
                </p>
                <div className="flex">
                    {onFile && <IconButton label="Ranger dans un évènement" disabled={busy} onClick={onFile}><FaFolderPlus/></IconButton>}
                    {onUnfile && <IconButton label="Retirer de l'évènement" disabled={busy} onClick={onUnfile}><FaFolderMinus/></IconButton>}
                    <IconButton label="Dupliquer" disabled={busy} onClick={onDuplicate}><FaCopy/></IconButton>
                    {onDelete && <IconButton label="Supprimer" disabled={busy} onClick={onDelete} className="hover:text-destructive"><FaRegTrashAlt/></IconButton>}
                </div>
            </div>
        </Card>
    );
}
