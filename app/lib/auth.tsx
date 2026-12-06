import {type FormEvent, type ReactNode, useEffect, useState} from "react";

import {getToken, setToken, studioApi} from "./studio";
import {Button, Card, Input, Logo, Spinner} from "./ui";

/** Shows [children] once the user is logged in with their Transat account, the login form before. */
export function RequireLogin({children}: { children: ReactNode }) {
    const [state, setState] = useState<"loading" | "in" | "out">("loading");

    useEffect(() => {
        setState(getToken() ? "in" : "out");
        const out = () => setState("out");
        window.addEventListener("studio-logout", out);
        return () => window.removeEventListener("studio-logout", out);
    }, []);

    if (state === "loading") {
        return <div className="flex min-h-screen items-center justify-center"><Spinner/></div>;
    }
    if (state === "out") return <LoginForm onDone={() => setState("in")}/>;
    return <>{children}</>;
}

export function logout() {
    setToken(null);
    window.dispatchEvent(new Event("studio-logout"));
}

function LoginForm({onDone}: { onDone: () => void }) {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    async function submit(e: FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
            const {token} = await studioApi.login(email.trim(), password);
            setToken(token);
            onDone();
        } catch (err) {
            setError((err as Error).message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <main className="flex min-h-screen flex-col items-center justify-center gap-8 p-6">
            <Logo/>
            <Card className="w-full max-w-md py-6">
                <h1 className="text-2xl font-bold">Crée ton collage photobooth</h1>
                <p className="mt-1.5 text-sm text-muted">
                    Connecte-toi avec ton compte Transat pour composer le tirage imprimé par la borne : fond, photos,
                    images, textes.
                </p>
                <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
                    <Input label="Adresse email" type="email" autoComplete="email" required value={email}
                           onChange={(e) => setEmail(e.target.value)} placeholder="prenom.nom@imt-atlantique.net"/>
                    <Input label="Mot de passe" type="password" autoComplete="current-password" required value={password}
                           onChange={(e) => setPassword(e.target.value)}/>
                    {error && <p className="rounded-lg bg-destructive/15 px-3 py-2 text-sm text-destructive">{error}</p>}
                    <Button type="submit" size="lg" loading={busy}>Se connecter</Button>
                </form>
                <p className="mt-5 text-center text-sm text-muted">
                    Pas encore de compte ? Crée-le dans{" "}
                    <a href="https://transat.dev/download" className="font-semibold text-primary hover:underline">l'app Transat</a>.
                </p>
            </Card>
        </main>
    );
}
