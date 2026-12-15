// CORS. Ako je postavljena tajna ALLOWED_ORIGINS (popis domena odvojen zarezima),
// preglednik smije slati zahtjeve samo s tih domena (+ localhost za testiranje).
// Ako ALLOWED_ORIGINS nije postavljen ili je prazan, ponašanje je kao prije: dopuštena je svaka domena.
// PAZI: popis mora sadržavati SVE domene na kojima stranica stvarno radi (s www i bez njega),
// inače kupac s te domene vidi „Nema veze s poslužiteljem”.
function allowedList(): string[] {
  return (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",").map((s) => s.trim().toLowerCase().replace(/\/+$/, "")).filter(Boolean);
}
const isLocal = (o: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(o);

// true = zahtjev s te domene je dopušten
export function originAllowed(req: Request): boolean {
  const origin = (req.headers.get("origin") ?? "").toLowerCase().replace(/\/+$/, "");
  const list = allowedList();
  if (!list.length) return true;   // nije podešeno → kao prije
  if (!origin) return true;        // poziv bez preglednika (npr. curl) – CORS ga ionako ne štiti
  return list.includes(origin) || isLocal(origin);
}

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const requested = req.headers.get("access-control-request-headers");
  return {
    "Access-Control-Allow-Origin": originAllowed(req) ? (origin || "*") : "null",
    "Access-Control-Allow-Headers": requested || "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin, Access-Control-Request-Headers",
  };
}
export function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
}
