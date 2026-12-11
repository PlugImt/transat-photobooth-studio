// What the studio edits of an event: name, date, photo format, print limit and whether pictures wait for an
// approval before reaching the gallery.
import {FaCheck, FaHourglassHalf} from "react-icons/fa";

import {MAX_PRINTS, PHOTO_ASPECTS, type StudioEventInput} from "./studio";
import {cn, Input} from "./ui";

export function EventForm({value, onChange}: { value: StudioEventInput; onChange: (v: StudioEventInput) => void }) {
    const set = <K extends keyof StudioEventInput>(key: K, v: StudioEventInput[K]) => onChange({...value, [key]: v});
    return (
        <div className="flex flex-col gap-5">
            <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                <Input label="Nom de l'évènement" value={value.name} maxLength={80} placeholder="Soirée d'intégration"
                       onChange={(e) => set("name", e.target.value)}/>
                <Input label="Date" type="date" value={value.date} onChange={(e) => set("date", e.target.value)}
                       className="sm:w-48 [color-scheme:dark]"/>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <div>
                    <p className="mb-1.5 text-sm text-muted">Format des photos</p>
                    <div className="flex rounded-lg border-[1.5px] border-line bg-input p-1">
                        {PHOTO_ASPECTS.map((a) => (
                            <button key={a.id} type="button" onClick={() => set("photo_aspect", a.id)} title={a.hint}
                                    className={cn("flex-1 cursor-pointer rounded-md px-3 py-2 text-sm font-semibold transition-colors",
                                        value.photo_aspect === a.id ? "bg-primary text-page" : "text-muted hover:text-text")}>
                                {a.label}
                            </button>
                        ))}
                    </div>
                </div>
                <div>
                    <p className="mb-1.5 text-sm text-muted">Tirages max. par session</p>
                    <div className="flex h-[46px] items-center gap-3 rounded-lg bg-input px-3">
                        <input type="range" min={1} max={MAX_PRINTS} value={value.max_prints_per_session}
                               onChange={(e) => set("max_prints_per_session", Number(e.target.value))}
                               className="flex-1 accent-[var(--color-primary)]" aria-label="Tirages max. par session"/>
                        <span className="w-8 text-right text-lg font-bold tabular-nums">{value.max_prints_per_session}</span>
                    </div>
                </div>
            </div>

            <div>
                <p className="mb-1.5 text-sm text-muted">Quand les photos arrivent sur le Drive</p>
                <div className="grid gap-3 sm:grid-cols-2">
                    <Choice active={value.approval_required} onClick={() => set("approval_required", true)}
                            icon={<FaHourglassHalf/>} title="Après validation"
                            text="Les photos attendent dans « photobooth_temp » qu'un admin ou le Club Photo les valide."/>
                    <Choice active={!value.approval_required} onClick={() => set("approval_required", false)}
                            icon={<FaCheck/>} title="Tout de suite"
                            text="Les photos vont directement dans le dossier « Photobooth », visibles dans la galerie."/>
                </div>
            </div>
        </div>
    );
}

function Choice({active, onClick, icon, title, text}:
                { active: boolean; onClick: () => void; icon: React.ReactNode; title: string; text: string }) {
    return (
        <button type="button" onClick={onClick} aria-pressed={active}
                className={cn("flex cursor-pointer gap-3 rounded-xl border-[1.5px] px-4 py-3 text-left transition-colors",
                    active ? "border-primary bg-primary/10" : "border-line bg-input hover:border-primary/50")}>
            <span className={cn("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs",
                active ? "bg-primary text-page" : "bg-line text-muted")}>{icon}</span>
            <span>
                <span className="block font-semibold">{title}</span>
                <span className="block text-xs text-muted">{text}</span>
            </span>
        </button>
    );
}

/** On the booth: how to bring the event in, then how to get the changes. */
export function BoothSteps() {
    const steps = [
        "Sur l'écran d'accueil de la borne, touche « Choisir l'évènement », puis « Importer avec un code » (code PIN de la borne demandé).",
        "Tape le code de l'évènement : il arrive avec tous ses collages.",
    ];
    return (
        <div className="flex flex-col gap-3">
            <ol className="flex flex-col gap-2">
                {steps.map((s, i) => (
                    <li key={i} className="flex gap-3 text-sm">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/25 text-xs font-bold text-primary">{i + 1}</span>
                        <span className="text-muted">{s}</span>
                    </li>
                ))}
            </ol>
            <p className="rounded-lg bg-page/70 px-3 py-2 text-sm text-muted">
                <span className="font-semibold text-text">Tu modifies un collage ou en ajoutes un ?</span> Enregistre ici, puis
                sur la borne : <span className="font-semibold text-text">Admin → Événement → Mettre à jour</span>. Le code ne
                change pas.
            </p>
        </div>
    );
}
