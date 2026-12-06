// The Transat API this site talks to. Production by default: a deployment without TRANSAT_API_URL must never
// write into the develop database. The develop site sets TRANSAT_API_URL=https://develop.transat.dev.
const DEFAULT_API = "https://api.transat.dev";

export function transatApi(): string {
    return (process.env.TRANSAT_API_URL || DEFAULT_API).replace(/\/+$/, "");
}
