import {useEffect, useState} from "react";
import {Link, useNavigate, useParams} from "react-router";
import {FaArrowLeft, FaCheck, FaCopy, FaPlus, FaRegTrashAlt} from "react-icons/fa";

import {RequireLogin} from "../lib/auth";
import {BoothSteps, EventForm} from "../lib/events";
import {
    type DesignSummary, formatCode, formatDay, MAX_EVENT_DESIGNS, type StudioEvent, type StudioEventInput, studioApi,
} from "../lib/studio";
import {Button, Card, Modal, Spinner} from "../lib/ui";
import {DesignCard, Header} from "./home";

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
    const full = inEvent.length >= MAX_EVENT_DESIGNS;
    const plural = inEvent.length > 1 ? "s" : "";

    return (
        <div className="min-h-screen">
            <Header/>
            <main className="mx-auto max-w-6xl px-4 py-8">
                <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted hover:text-text"><FaArrowLeft/> Mes évènements</Link>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                    <div className="min-w-0">
                        <p className="text-xs uppercase tracking-wider text-tertiary">Évènement</p>
                        <h1 className="truncate text-2xl font-bold">{event.name}</h1>
                        <p className="mt-1 text-sm text-muted first-letter:uppercase">{formatDay(event.date)}</p>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setDeleting(true)} className="hover:text-destructive">
                        <FaRegTrashAlt/> Supprimer l'évènement
                    </Button>
                </div>

                {error && <p className="mt-6 rounded-lg bg-destructive/15 px-4 py-3 text-sm text-destructive">{error}</p>}

                <Card className="mt-6 grid gap-6 py-5 md:grid-cols-[auto_1fr] md:items-center">
                    <div className="flex flex-col items-center gap-2 rounded-xl bg-page/70 px-6 py-4 text-center">
                        <span className="text-xs uppercase tracking-wider text-muted">Code à taper sur la borne</span>
                        <span className="whitespace-nowrap font-mono text-4xl font-bold tracking-[0.25em] text-primary">{formatCode(event.code)}</span>
                        <Button variant="ghost" size="sm" onClick={copyCode}>{copied ? <FaCheck/> : <FaCopy/>} {copied ? "Copié" : "Copier"}</Button>
                    </div>
                    <div>
                        <p className="mb-3 text-sm">
                            Un seul code pour tout l'évènement : il installe tous ses collages sur la borne.
                        </p>
                        <BoothSteps/>
                    </div>
                </Card>

                <div className="mt-10 flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h2 className="text-xl font-bold">Collages de l'évènement <span className="text-muted">{inEvent.length}/{MAX_EVENT_DESIGNS}</span></h2>
                        <p className="mt-1 text-sm text-muted">
                            Les invités choisissent parmi ces collages sur la borne, dans cet ordre. Chaque collage est gardé un
                            an après sa création.
                        </p>
                    </div>
                    {full
                        ? <Button disabled title={`Un évènement contient au plus ${MAX_EVENT_DESIGNS} collages`}><FaPlus/> Nouveau collage</Button>
                        : <Link to={`/nouveau?event=${id}`}><Button><FaPlus/> Nouveau collage</Button></Link>}
                </div>

                {inEvent.length === 0 && (
                    <Card className="mt-6 flex flex-col items-center gap-3 py-12 text-center">
                        <p className="text-lg font-semibold">Aucun collage pour l'instant</p>
                        <p className="max-w-sm text-sm text-muted">
                            Crée au moins un collage : c'est ce que les invités choisiront sur la borne.
                        </p>
                        <Link to={`/nouveau?event=${id}`}><Button size="lg"><FaPlus/> Créer le premier collage</Button></Link>
                    </Card>
                )}
                {inEvent.length > 0 && (
                    <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {inEvent.map((d) => (
                            <DesignCard key={d.id} design={d} busy={busy} onDuplicate={full ? undefined : () => duplicate(d)}
                                        onDelete={() => setDeletingDesign(d)}/>
                        ))}
                    </div>
                )}

                <Card className="mt-10 py-5">
                    <h2 className="mb-4 text-lg font-semibold">Réglages de l'évènement</h2>
                    <EventForm value={form} onChange={setForm}/>
                    <div className="mt-5 flex items-center justify-end gap-3 border-t border-line pt-4">
                        {saved && <span className="inline-flex items-center gap-1.5 text-sm text-success"><FaCheck/> Enregistré</span>}
                        {dirty && <Button variant="ghost" disabled={busy} onClick={() => setForm(inputOf(event))}>Annuler</Button>}
                        <Button loading={busy && dirty} disabled={!dirty || !form.name.trim()} onClick={save}>Enregistrer</Button>
                    </div>
                </Card>
            </main>

            <Modal open={deleting} onClose={() => setDeleting(false)} title="Supprimer cet évènement ?">
                <p className="text-sm text-muted">
                    L'évènement <span className="font-semibold text-text">{event.name}</span>
                    {inEvent.length > 0
                        ? <> et {inEvent.length > 1 ? "ses" : "son"} <span className="font-semibold text-text">{inEvent.length > 1 ? `${inEvent.length} collages` : "collage"}</span> seront
                            supprimés définitivement :</>
                        : " sera supprimé définitivement."}
                </p>
                {inEvent.length > 0 && (
                    <ul className="mt-2 list-disc pl-5 text-sm text-muted">
                        {inEvent.map((d) => <li key={d.id}>{d.name}</li>)}
                    </ul>
                )}
                <p className="mt-3 text-sm text-muted">
                    Le code {formatCode(event.code)} ne marchera plus. Les bornes qui ont déjà l'évènement gardent leur copie.
                </p>
                <div className="mt-6 flex flex-wrap justify-end gap-2">
                    <Button variant="ghost" onClick={() => setDeleting(false)}>Annuler</Button>
                    <Button variant="destructive" loading={busy} onClick={removeEvent}>
                        {inEvent.length > 0 ? `Tout supprimer (${inEvent.length} collage${plural})` : "Supprimer l'évènement"}
                    </Button>
                </div>
            </Modal>

            <Modal open={!!deletingDesign} onClose={() => setDeletingDesign(null)} title="Supprimer ce collage ?">
                <p className="text-sm text-muted">
                    « {deletingDesign?.name} » et ses images seront supprimés définitivement. Les bornes qui l'ont déjà
                    gardent leur copie.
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
