import {useEffect, useState} from "react";
import {Link, useNavigate, useParams} from "react-router";
import {FaArrowLeft, FaCheck, FaCopy, FaPlus, FaRegTrashAlt} from "react-icons/fa";

import {RequireLogin} from "../lib/auth";
import {BoothSteps, EventForm} from "../lib/events";
import {
    type DesignSummary, formatCode, formatDay, MAX_EVENT_DESIGNS, type StudioEvent, type StudioEventInput, studioApi,
} from "../lib/studio";
import {Button, Card, Modal, Spinner} from "../lib/ui";
import {DesignCard, Header, Thumb} from "./home";

export default function EventPage() {
    return (
        <RequireLogin>
            <EventEditor/>
        </RequireLogin>
    );
}

function inputOf(e: StudioEvent): StudioEventInput {
    return {
        name: e.name, date: e.date, photo_aspect: e.photo_aspect, max_prints_per_session: e.max_prints_per_session,
        approval_required: e.approval_required,
    };
}

function EventEditor() {
    const id = Number(useParams().id);
    const navigate = useNavigate();
    const [event, setEvent] = useState<StudioEvent | null>(null);
    const [designs, setDesigns] = useState<DesignSummary[] | null>(null);
    const [form, setForm] = useState<StudioEventInput | null>(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [saved, setSaved] = useState(false);
    const [adding, setAdding] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [deletingDesign, setDeletingDesign] = useState<DesignSummary | null>(null);
    const [copied, setCopied] = useState(false);

    async function load() {
        try {
            const [e, d] = await Promise.all([studioApi.event(id), studioApi.list()]);
            setEvent(e);
            setForm((f) => f ?? inputOf(e));
            setDesigns(d.designs);
        } catch (e) {
            setError((e as Error).message);
        }
    }

    useEffect(() => {
        void load();
    }, [id]);

    const dirty = !!event && !!form && JSON.stringify(inputOf(event)) !== JSON.stringify(form);

    async function save() {
        if (!form) return;
        setBusy(true);
        setError("");
        try {
            const e = await studioApi.updateEvent(id, form);
            setEvent(e);
            setForm(inputOf(e));
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    }

    async function act(fn: () => Promise<unknown>) {
        setBusy(true);
        setError("");
        try {
            await fn();
            await load();
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    }

    async function removeEvent() {
        setBusy(true);
        try {
            await studioApi.removeEvent(id);
            navigate("/");
        } catch (e) {
            setError((e as Error).message);
            setBusy(false);
        }
    }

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

    function copyCode() {
        if (!event) return;
        void navigator.clipboard?.writeText(event.code).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        });
    }

    if (!event || !form || !designs) {
        return (
            <div className="min-h-screen">
                <Header/>
                <main className="mx-auto max-w-6xl px-4 py-8">
                    {error
                        ? <Card className="flex flex-col items-center gap-4 py-12 text-center">
                            <p>{error}</p>
                            <Link to="/"><Button>Retour à mes évènements</Button></Link>
                        </Card>
                        : <div className="mt-16 flex justify-center"><Spinner/></div>}
                </main>
            </div>
        );
    }

    // In the booth's order (the event's), not the list's.
    const order = new Map(event.designs.map((d, i) => [d.id, i]));
    const inEvent = designs.filter((d) => d.event_id === id).sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
    const loose = designs.filter((d) => d.event_id === null);
    const full = inEvent.length >= MAX_EVENT_DESIGNS;

    return (
        <div className="min-h-screen">
            <Header/>
            <main className="mx-auto max-w-6xl px-4 py-8">
                <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted hover:text-text"><FaArrowLeft/> Mes évènements</Link>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                    <div className="min-w-0">
                        <h1 className="truncate text-2xl font-bold">{event.name}</h1>
                        <p className="mt-1 text-sm text-muted first-letter:uppercase">{formatDay(event.date)}</p>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setDeleting(true)} className="hover:text-destructive">
                        <FaRegTrashAlt/> Supprimer l'évènement
                    </Button>
                </div>

                {error && <p className="mt-6 rounded-lg bg-destructive/15 px-4 py-3 text-sm text-destructive">{error}</p>}

                <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_360px]">
                    <Card className="py-5">
                        <h2 className="mb-4 text-lg font-semibold">Réglages</h2>
                        <EventForm value={form} onChange={setForm}/>
                        <div className="mt-5 flex items-center justify-end gap-3 border-t border-line pt-4">
                            {saved && <span className="inline-flex items-center gap-1.5 text-sm text-success"><FaCheck/> Enregistré</span>}
                            {dirty && <Button variant="ghost" disabled={busy} onClick={() => setForm(inputOf(event))}>Annuler</Button>}
                            <Button loading={busy && dirty} disabled={!dirty || !form.name.trim()} onClick={save}>Enregistrer</Button>
                        </div>
                    </Card>

                    <Card className="flex flex-col gap-4 py-5">
                        <div>
                            <h2 className="text-lg font-semibold">Code de l'évènement</h2>
                            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-page/70 px-4 py-3">
                                <span className="whitespace-nowrap font-mono text-2xl font-bold tracking-[0.2em] text-primary xl:text-3xl">{formatCode(event.code)}</span>
                                <Button variant="ghost" size="sm" onClick={copyCode}>{copied ? <FaCheck/> : <FaCopy/>} {copied ? "Copié" : "Copier"}</Button>
                            </div>
                        </div>
                        <BoothSteps code={event.code}/>
                    </Card>
                </div>

                <div className="mt-10 flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h2 className="text-xl font-bold">Collages <span className="text-muted">{inEvent.length}/{MAX_EVENT_DESIGNS}</span></h2>
                        <p className="mt-1 text-sm text-muted">
                            Sur la borne, l'évènement ne propose que ces collages, dans cet ordre.
                        </p>
                    </div>
                    <div className="flex gap-2">
                        <Button variant="secondary" disabled={full || loose.length === 0} onClick={() => setAdding(true)}>
                            Ajouter un collage existant
                        </Button>
                        {full
                            ? <Button disabled><FaPlus/> Nouveau collage</Button>
                            : <Link to={`/nouveau?event=${id}`}><Button><FaPlus/> Nouveau collage</Button></Link>}
                    </div>
                </div>

                {inEvent.length === 0 && (
                    <Card className="mt-6 flex flex-col items-center gap-3 py-12 text-center">
                        <p className="text-lg font-semibold">Aucun collage pour l'instant</p>
                        <p className="max-w-sm text-sm text-muted">
                            Ajoute au moins un collage : c'est ce que les invités choisiront sur la borne.
                        </p>
                        <Link to={`/nouveau?event=${id}`}><Button size="lg"><FaPlus/> Créer un collage</Button></Link>
                    </Card>
                )}
                {inEvent.length > 0 && (
                    <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {inEvent.map((d) => (
                            <DesignCard key={d.id} design={d} busy={busy} onDuplicate={() => duplicate(d)}
                                        onUnfile={() => act(() => studioApi.moveDesign(d.id, 0))}
                                        onDelete={() => setDeletingDesign(d)}/>
                        ))}
                    </div>
                )}
            </main>

            <Modal open={adding} onClose={() => setAdding(false)} title="Ajouter un collage existant" wide>
                <div className="grid gap-3 sm:grid-cols-3">
                    {loose.map((d) => (
                        <button key={d.id} type="button" disabled={busy}
                                onClick={() => act(() => studioApi.moveDesign(d.id, id)).then(() => setAdding(false))}
                                className="flex cursor-pointer flex-col gap-2 rounded-xl border-[1.5px] border-line p-3 text-left transition-colors hover:border-primary/60 disabled:cursor-wait">
                            <div className="flex h-28 items-center justify-center rounded-lg bg-page/60 p-2"><Thumb design={d}/></div>
                            <span className="truncate text-sm font-semibold">{d.name}</span>
                            <span className="text-xs text-muted">{d.photo_count} photo{d.photo_count > 1 ? "s" : ""}</span>
                        </button>
                    ))}
                </div>
            </Modal>

            <Modal open={deleting} onClose={() => setDeleting(false)} title="Supprimer cet évènement ?">
                <p className="text-sm text-muted">
                    Le code {formatCode(event.code)} ne marchera plus. Ses {inEvent.length} collage{inEvent.length > 1 ? "s" : ""} ne
                    sont pas supprimés : ils restent dans « Collages hors évènement ». Les bornes qui l'ont déjà gardent leur copie.
                </p>
                <div className="mt-6 flex justify-end gap-2">
                    <Button variant="ghost" onClick={() => setDeleting(false)}>Annuler</Button>
                    <Button variant="destructive" loading={busy} onClick={removeEvent}>Supprimer</Button>
                </div>
            </Modal>

            <Modal open={!!deletingDesign} onClose={() => setDeletingDesign(null)} title="Supprimer ce collage ?">
                <p className="text-sm text-muted">
                    « {deletingDesign?.name} » et ses images seront supprimés définitivement. Pour le garder ailleurs,
                    retire-le plutôt de l'évènement.
                </p>
                <div className="mt-6 flex justify-end gap-2">
                    <Button variant="ghost" onClick={() => setDeletingDesign(null)}>Annuler</Button>
                    <Button variant="destructive" loading={busy} onClick={() => {
                        const d = deletingDesign;
                        setDeletingDesign(null);
                        if (d) void act(() => studioApi.remove(d.id));
                    }}>Supprimer</Button>
                </div>
            </Modal>
        </div>
    );
}

