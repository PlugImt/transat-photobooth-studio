import {useEffect, useMemo, useState} from "react";
import {Link, useLoaderData, useNavigate, useSearchParams} from "react-router";
import {FaArrowLeft} from "react-icons/fa";

import {RequireLogin} from "../lib/auth";
import {studioExamples} from "../lib/examples.server";
import {
    BLANK_PRESETS, boothPresets, documentFromPreset, PHOTO_ASPECTS, type PhotoAspect, photoTint, type Preset, studioApi,
    type StudioEvent,
} from "../lib/studio";
import {Button, Card, Modal} from "../lib/ui";
import {Header} from "./home";

export async function loader() {
    return {examples: await studioExamples()};
}

export default function NewDesign() {
    return (
        <RequireLogin>
            <PresetPicker/>
        </RequireLogin>
    );
}

function PresetPicker() {
    const {examples} = useLoaderData<typeof loader>();
    const navigate = useNavigate();
    // A collage always goes in an event: the one given in the address, whose photo format it starts from.
    const [params] = useSearchParams();
    const eventId = Number(params.get("event")) || 0;
    const [event, setEvent] = useState<StudioEvent | null>(null);
    const [aspect, setAspect] = useState<PhotoAspect>("RATIO_3_2");
    useEffect(() => {
        if (!eventId) {
            navigate("/?collage=1", {replace: true});
            return;
        }
        studioApi.event(eventId).then((e) => {
            setEvent(e);
            setAspect(e.photo_aspect);
        }).catch(() => navigate("/?collage=1", {replace: true}));
    }, [eventId, navigate]);
    const presets = useMemo(() => boothPresets(aspect), [aspect]);
    const [error, setError] = useState("");
    const [creating, setCreating] = useState<string | null>(null);
    const [zoom, setZoom] = useState<string | null>(null);

    async function choose(p: Preset) {
        setCreating(p.id);
        setError("");
        try {
            const name = p.id.startsWith("BLANK_") ? "Mon collage" : p.title;
            const design = await studioApi.create(name, p.id, documentFromPreset(p), eventId);
            navigate(`/collage/${design.id}`);
        } catch (e) {
            setError((e as Error).message);
            setCreating(null);
        }
    }

    return (
        <div className="min-h-screen">
            <Header/>
            <main className="mx-auto max-w-6xl px-4 py-8">
                <Link to={`/evenement/${eventId}`} className="inline-flex items-center gap-2 text-sm text-muted hover:text-text">
                    <FaArrowLeft/> {event?.name ?? "L'évènement"}
                </Link>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <p className="text-xs uppercase tracking-wider text-tertiary">Nouveau collage{event ? ` · ${event.name}` : ""}</p>
                        <h1 className="text-2xl font-bold">Choisis une mise en page</h1>
                        <p className="mt-1 text-sm text-muted">
                            Les mêmes que sur la borne. Tout reste modifiable ensuite : photos, fond, images et textes.
                        </p>
                    </div>
                    <div>
                        <p className="mb-1.5 text-xs text-tertiary">Format des photos de la borne</p>
                        <div className="flex rounded-lg border-[1.5px] border-line bg-card p-1">
                            {PHOTO_ASPECTS.map((a) => (
                                <button key={a.id} type="button" onClick={() => setAspect(a.id)} title={a.hint}
                                        className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
                                            aspect === a.id ? "bg-primary text-page" : "text-muted hover:text-text"}`}>
                                    {a.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
                {error && <p className="mt-6 rounded-lg bg-destructive/15 px-4 py-3 text-sm text-destructive">{error}</p>}
                <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {presets.map((p) => (
                        <PresetCard key={p.id} preset={p} examples={examples[p.id] ?? []} creating={creating}
                                    onChoose={() => choose(p)} onZoom={setZoom}/>
                    ))}
                </div>

                <h2 className="mt-12 text-lg font-semibold">Ou pars de zéro</h2>
                <div className="mt-4 flex flex-wrap gap-3">
                    {BLANK_PRESETS.map((p) => (
                        <button key={p.id} type="button" disabled={!!creating} onClick={() => choose(p)}
                                className="flex cursor-pointer items-center gap-3 rounded-xl border-[1.5px] border-line bg-card px-4 py-3 text-left transition-colors hover:border-primary/60 disabled:cursor-wait">
                            <span className={`rounded-sm bg-white ${p.width > p.height ? "h-8 w-12" : "h-12 w-8"}`}/>
                            <span>
                                <span className="block font-semibold">{p.title}</span>
                                <span className="block text-xs text-muted">Aucune photo placée</span>
                            </span>
                        </button>
                    ))}
                </div>
            </main>
            <Modal open={!!zoom} onClose={() => setZoom(null)} title="Exemple de tirage" wide>
                {zoom && <img src={zoom} alt="Exemple de tirage" className="mx-auto max-h-[70vh] rounded-md"/>}
            </Modal>
        </div>
    );
}

function PresetCard({preset: p, examples, creating, onChoose, onZoom}: {
    preset: Preset; examples: string[]; creating: string | null; onChoose: () => void; onZoom: (src: string) => void;
}) {
    return (
        <Card className="group flex flex-col gap-3 px-4 transition-colors hover:border-primary/60">
            <button type="button" onClick={onChoose} disabled={!!creating}
                    className="flex h-48 cursor-pointer items-center justify-center rounded-lg bg-page/60 p-3 disabled:cursor-wait">
                <PresetSketch preset={p}/>
            </button>
            <div className="flex items-center justify-between gap-2">
                <div>
                    <p className="font-semibold">{p.title}</p>
                    <p className="text-xs text-muted">
                        {p.width > p.height ? "Paysage" : "Portrait"} · {shots(p)} photo{shots(p) > 1 ? "s" : ""}
                    </p>
                </div>
                <Button size="sm" variant="secondary" loading={creating === p.id} disabled={!!creating} onClick={onChoose}>
                    Choisir
                </Button>
            </div>
            {examples.length > 0 && (
                <div>
                    <p className="mb-1.5 text-xs text-tertiary">Exemples de tirages</p>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                        {examples.map((src) => (
                            <button key={src} type="button" onClick={() => onZoom(src)} className="shrink-0 cursor-zoom-in">
                                <img src={src} alt="Exemple de tirage" loading="lazy" className="h-16 rounded-md object-cover"/>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </Card>
    );
}

function shots(p: Preset): number {
    return p.photos.length === 0 ? 0 : Math.max(...p.photos.map((z, i) => z.shot ?? i + 1));
}

/** The preset drawn small: the sheet and its numbered photos. */
function PresetSketch({preset}: { preset: Preset }) {
    return (
        <svg viewBox={`0 0 ${preset.width} ${preset.height}`} className="max-h-full max-w-full rounded-sm shadow-lg">
            <rect width={preset.width} height={preset.height} fill="#fff"/>
            {preset.photos.map((z, i) => {
                const shot = z.shot ?? i + 1;
                return (
                    <g key={i}>
                        <rect x={z.x} y={z.y} width={z.w} height={z.h} fill={photoTint(shot)} opacity={0.85}/>
                        <text x={z.x + z.w / 2} y={z.y + z.h / 2} fill="#fff" fontSize={Math.min(z.w, z.h) * 0.4}
                              fontWeight={700} textAnchor="middle" dominantBaseline="central" fontFamily="Poppins">{shot}</text>
                    </g>
                );
            })}
            {preset.photos.length === 0 && (
                <text x={preset.width / 2} y={preset.height / 2} fill="#a1a1aa" fontSize={90} textAnchor="middle"
                      dominantBaseline="central" fontFamily="Poppins">Feuille vierge</text>
            )}
        </svg>
    );
}
