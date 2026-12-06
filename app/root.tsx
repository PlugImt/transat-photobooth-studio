import {isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration} from "react-router";

import {FONTS_STYLESHEET} from "./lib/studio";
import "./app.css";

export const links = () => [
    {rel: "icon", href: "/favicon.ico"},
    {rel: "preconnect", href: "https://fonts.googleapis.com"},
    {rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous"},
    // Poppins is the Transat app's font; the others are offered for the collages' texts.
    {rel: "stylesheet", href: FONTS_STYLESHEET},
];

export function meta() {
    return [
        {title: "Studio Photobooth · Transat"},
        {name: "description", content: "Crée le collage imprimé par le photobooth Transat."},
        {name: "robots", content: "noindex, nofollow"},
        {name: "theme-color", content: "#070402"},
    ];
}

export function Layout({children}: { children: React.ReactNode }) {
    return (
        <html lang="fr">
        <head>
            <meta charSet="utf-8"/>
            <meta name="viewport" content="width=device-width, initial-scale=1"/>
            <Meta/>
            <Links/>
        </head>
        <body className="min-h-screen antialiased">
        {children}
        <ScrollRestoration/>
        <Scripts/>
        </body>
        </html>
    );
}

export default function App() {
    return <Outlet/>;
}

export function ErrorBoundary({error}: { error: unknown }) {
    const notFound = isRouteErrorResponse(error) && error.status === 404;
    return (
        <main className="min-h-screen flex items-center justify-center p-6">
            <div className="max-w-md w-full rounded-xl border-[1.5px] border-line bg-card px-6 py-6 text-center">
                <h1 className="text-xl font-bold">{notFound ? "Page introuvable" : "Oups, une erreur est survenue"}</h1>
                <p className="mt-2 text-muted text-sm">
                    {notFound ? "Ce lien ne mène nulle part." : "Recharge la page ; si le problème continue, réessaie plus tard."}
                </p>
                <a href="/" className="mt-5 inline-flex h-10 items-center rounded-lg bg-primary px-4 font-semibold text-white">
                    Retour à mes collages
                </a>
            </div>
        </main>
    );
}
