# Transat · Studio photobooth

The site at **photobooth.transat.dev** where Transat users design the collage the photobooth prints: start from one
of the booth's layouts or a blank 10×15 cm sheet, then place the background, the guests' photos, pictures (logos,
stickers, overlays) and texts. Every layer can be moved, resized, rotated, faded, locked, hidden and reordered.

Every collage belongs to an **event** (name, date, photo format, print limit, photo approval), which holds up to 6
collages (the booth's custom layout slots). The flow: create or open an event → its page shows the event's code and
its collages → **Nouveau collage** → edit → **Enregistrer** (then back to the event, or on to another collage). A new
collage can only be created inside an event; deleting an event deletes its collages (after a confirmation listing
them).

There is **one code per event**, the only code the site shows. On the booth: home screen → *Choisir l'évènement* →
**Importer avec un code** → the event's code: the event arrives with all its collages. After changing or adding a
collage, the booth gets it when its event is refreshed: **Admin → Événement → Mettre à jour**. No second login and no
review: whoever can open the booth's admin panel can use any code. Collages are deleted by the API one year after they
were created.

(Each collage still has an internal code in the API: the booth downloads every collage of the event with it, and
booths installed before events keep importing collages that way. The site never shows it.)

The site is in French, in the Transat app's dark theme (Poppins, orange `#ec7f32`).

## How it works

- React Router 7 (SSR) + Tailwind 4, like `transat-static-website`.
- The browser never calls the API directly: `/api/*` is proxied by this server (only `auth/login` and
  `photobooth/studio/*`), so no CORS setup is needed. The login is the Transat account's (`POST /auth/login`); the
  token is kept in `localStorage`.
- The API (`transat-backend`, `/photobooth/studio/*`) stores the document (layers in canvas pixels) and its pictures.
  Texts are drawn to transparent PNGs by the browser on save (`app/lib/studio.ts`), so the booth only draws pictures
  and photos — what you see in the editor is what prints.
- `app/lib/studio.ts` holds the types, the API client and the renderer; `app/routes/home.tsx` the events,
  `app/routes/event.tsx` an event (code, collages, settings), `app/routes/new.tsx` the layout picker (needs
  `?event=<id>`), `app/routes/editor.tsx` the editor (autosaves; **Enregistrer** saves now and offers what next).
- Example results for each layout: drop pictures in `public/studio-examples/<LAYOUT>/` (see the README there).

## Layouts

The starting points are the tablet's own layouts, copied into `app/lib/booth-presets.json`. After changing the
layouts in the booth app (`DefaultLayoutPresets.kt`), copy them again:

```bash
cd ../../Photobooth
LAYOUT_TEMPLATES_OUT=/tmp/layouts.tsv ./gradlew :app:testDebugUnitTest --tests '*LayoutTemplateExport'
cd -
node scripts/sync-booth-presets.mjs /tmp/layouts.tsv
```

## Run

```bash
npm install
TRANSAT_API_URL=http://localhost:8099 npm run dev
```

`TRANSAT_API_URL` defaults to `https://api.transat.dev` (production). A develop deployment sets
`https://develop.transat.dev`. Locally, the backend's `scripts/photobooth-devserver` serves the photobooth API and
`/auth/login` when `JWT_SECRET` is set.

## Deploy

`Dockerfile` builds and serves the site on port 3000 (`npm run start`). Point `photobooth.transat.dev` at it and set
`TRANSAT_API_URL` if it is not production.
