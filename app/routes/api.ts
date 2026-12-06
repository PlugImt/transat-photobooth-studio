import {transatApi} from "../lib/api.server";

// The browser code talks to the Transat API through this server, like the share pages: no CORS rule to
// keep in step with the site's addresses, and the user's token only travels between the browser, this server and
// the API. Only the routes the studio needs go through.
const ALLOWED = [/^auth\/login$/, /^photobooth\/studio\/[A-Za-z0-9/_-]{1,120}$/];
const MAX_BODY = 14 * 1024 * 1024;

async function forward(request: Request, path: string | undefined): Promise<Response> {
    if (!path || !ALLOWED.some((re) => re.test(path))) {
        return Response.json({error: "not found"}, {status: 404});
    }
    if (path === "auth/login" && request.method !== "POST") {
        return Response.json({error: "not found"}, {status: 404});
    }
    if (Number(request.headers.get("content-length") || 0) > MAX_BODY) {
        return Response.json({error: "Fichier trop lourd (14 Mo au plus)"}, {status: 413});
    }
    const headers = new Headers();
    for (const name of ["authorization", "content-type", "accept"]) {
        const value = request.headers.get(name);
        if (value) headers.set(name, value);
    }
    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    let upstream: Response;
    try {
        upstream = await fetch(`${transatApi()}/${path}${new URL(request.url).search}`, {
            method: request.method,
            headers,
            body: hasBody ? await request.arrayBuffer() : undefined,
            signal: AbortSignal.timeout(60_000),
        });
    } catch {
        return Response.json({error: "Le serveur Transat ne répond pas, réessaie dans un instant"}, {status: 502});
    }
    const out = new Headers();
    for (const name of ["content-type", "cache-control", "content-length"]) {
        const value = upstream.headers.get(name);
        if (value) out.set(name, value);
    }
    out.set("X-Robots-Tag", "noindex, nofollow");
    out.set("X-Content-Type-Options", "nosniff");
    return new Response(upstream.body, {status: upstream.status, headers: out});
}

export async function loader({request, params}: { request: Request; params: Record<string, string | undefined> }) {
    return forward(request, params["*"]);
}

export async function action({request, params}: { request: Request; params: Record<string, string | undefined> }) {
    return forward(request, params["*"]);
}
