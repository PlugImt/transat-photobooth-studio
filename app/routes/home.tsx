import {useEffect, useState} from "react";
import {Link, useNavigate} from "react-router";
import {FaCopy, FaPlus, FaRegTrashAlt, FaSignOutAlt} from "react-icons/fa";

import {logout, RequireLogin} from "../lib/auth";
import {type DesignSummary, formatCode, formatDate, studioApi} from "../lib/studio";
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
    const [lifetime, setLifetime] = useState(365);
    const [error, setError] = useState("");
    const [deleting, setDeleting] = useState<DesignSummary | null>(null);
    const [busy, setBusy] = useState(false);

    async function load() {
        try {
            const res = await studioApi.list();
            setDesigns(res.designs);
            setLifetime(res.lifetime_days);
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

    return (
        <div className="min-h-screen">
            <Header>
                <Link to="/nouveau"><Button><FaPlus/> Nouveau collage</Button></Link>
            </Header>
            <main className="mx-auto max-w-6xl px-4 py-8">
                <h1 className="text-2xl font-bold">Mes collages</h1>
                <p className="mt-1 text-sm text-muted">
                    Tes collages sont gardés {lifetime === 365 ? "un an" : `${lifetime} jours`} après leur création, puis supprimés.
                </p>

                <HowTo/>

                {error && <p className="mt-6 rounded-lg bg-destructive/15 px-4 py-3 text-sm text-destructive">{error}</p>}
                {designs === null && !error && <div className="mt-16 flex justify-center"><Spinner/></div>}
                {designs?.length === 0 && (
                    <Card className="mt-8 flex flex-col items-center gap-4 py-12 text-center">
                        <p className="text-lg font-semibold">Aucun collage pour l'instant</p>
                        <p className="max-w-sm text-sm text-muted">Pars d'une mise en page de la borne ou d'une feuille vierge.</p>
                        <Link to="/nouveau"><Button size="lg"><FaPlus/> Créer mon premier collage</Button></Link>
                    </Card>
                )}
                {designs && designs.length > 0 && (
                    <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {designs.map((d) => (
                            <DesignCard key={d.id} design={d} busy={busy} onDuplicate={() => duplicate(d)} onDelete={() => setDeleting(d)}/>
                        ))}
                    </div>
                )}
            </main>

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

function HowTo() {
    const steps = [
        ["Compose", "Choisis une mise en page, puis place le fond, les photos, tes images et tes textes."],
        ["Note le code", "Chaque collage a un code de 6 caractères, affiché dans l'éditeur."],
        ["Tape-le sur la borne", "Panneau admin de la borne → Layouts → « Importer un collage » → le code. C'est tout."],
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

function DesignPreview({design}: { design: DesignSummary }) {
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
    const portrait = design.height > design.width;
    return (
        <div className="flex h-52 items-center justify-center rounded-lg bg-page/60 p-3">
            {url
                ? <img src={url} alt="" className="max-h-full max-w-full rounded-sm shadow-lg"/>
                : <div className={portrait ? "h-full aspect-[2/3] rounded-sm bg-white/90" : "w-full aspect-[3/2] rounded-sm bg-white/90"}/>}
        </div>
    );
}

function DesignCard({design, busy, onDuplicate, onDelete}:
                    { design: DesignSummary; busy: boolean; onDuplicate: () => void; onDelete: () => void }) {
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
                    <IconButton label="Dupliquer" disabled={busy} onClick={onDuplicate}><FaCopy/></IconButton>
                    <IconButton label="Supprimer" disabled={busy} onClick={onDelete} className="hover:text-destructive"><FaRegTrashAlt/></IconButton>
                </div>
            </div>
        </Card>
    );
}
