import {index, route, type RouteConfig} from "@react-router/dev/routes";

export default [
    index("routes/home.tsx"),
    route("/nouveau", "routes/new.tsx"),
    route("/collage/:id", "routes/editor.tsx"),
    route("/evenement/:id", "routes/event.tsx"),
    route("/api/*", "routes/api.ts"),
] satisfies RouteConfig;
