// Administratorske radnje nad narudžbom. Provjerava Supabase Auth JWT i tablicu admins,
// status mijenja preko admin_apply, a e-mail kupcu šalje tek kad se status stvarno promijeni.
import { corsHeaders, json, originAllowed } from "../_shared/cors.ts";
import { KINDS, sendOrderEmail, type Kind } from "../_shared/notify.ts";
import { serviceClient } from "../_shared/supabase.ts";
import { emailOk, oibOk, phoneOk, postalOk, str } from "../_shared/validate.ts";

const STATUS_ACTIONS = ["contacted", "confirm", "reject", "complete", "save_note"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "Metoda nije dopuštena." }, 405);
  if (!originAllowed(req)) return json(req, { error: "Zahtjev nije dopušten s ove domene." }, 403);

  try {
    const header = req.headers.get("Authorization") ?? "";
    const jwt = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!jwt) return json(req, { error: "Prijava je potrebna." }, 401);

    const sb = serviceClient();
    const { data: userData, error: userErr } = await sb.auth.getUser(jwt);
    const user = userData?.user;
    if (userErr || !user) return json(req, { error: "Sesija je istekla. Prijavite se ponovno." }, 401);

    const { data: admin } = await sb.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
    if (!admin) return json(req, { error: "Ovaj račun nema administratorske ovlasti." }, 403);

    const b = await req.json().catch(() => ({}));
    const action = String(b.action ?? "");
    const actor = { actor_id: user.id, actor_email: user.email ?? "" };
    const rpcError = (m: string) => {
      if (m.includes("NOT_FOUND")) return json(req, { error: "Narudžba nije pronađena." }, 404);
      if (m.includes("NUMBER_TAKEN")) return json(req, { error: "Taj broj narudžbe već postoji. Upišite drugi." }, 400);
      if (m.includes("INVALID_NUMBER")) return json(req, { error: "Broj narudžbe smije imati slova, brojke i znakove - / . _ (najviše 40 znakova)." }, 400);
      if (m.includes("INVALID_ITEMS")) return json(req, { error: "Provjerite vina i količine (1–1200 boca)." }, 400);
      if (m.includes("check constraint")) return json(req, { error: "Nedostaju obvezni podaci o kupcu." }, 400);
      return null;
    };

    // ---------- ručni unos narudžbe (telefon / uživo / e-mail) ----------
    if (action === "create_manual") {
      const type = b.customer_type === "company" ? "company" : "individual";
      const err = (m: string) => json(req, { error: m }, 400);
      const p: Record<string, unknown> = {
        ...actor, customer_type: type, source: ["telefon", "uzivo", "email", "ostalo"].includes(b.source) ? b.source : "telefon",
        status: b.status === "confirmed" ? "confirmed" : "pending", order_number: str(b.order_number, 40),
        email: str(b.email, 120), phone: str(b.phone, 30), pickup_method: b.pickup_method === "delivery" ? "delivery" : "ftrr",
        customer_note: str(b.customer_note, 1500), admin_note: str(b.admin_note, 2000),
      };
      if (p.email && !emailOk(p.email as string)) return err("E-mail adresa nije ispravna (ili ostavite polje prazno).");
      if (p.phone && !phoneOk(p.phone as string)) return err("Broj telefona nije ispravan (ili ostavite polje prazno).");
      if (!p.email && !p.phone) return err("Upišite barem telefon ili e-mail kupca.");
      if (type === "individual") {
        p.first_name = str(b.first_name, 60); p.last_name = str(b.last_name, 60);
        if (!p.first_name || !p.last_name) return err("Upišite ime i prezime kupca.");
      } else {
        p.company_name = str(b.company_name, 160); p.oib = str(b.oib, 11); p.street_address = str(b.street_address, 160);
        p.postal_code = str(b.postal_code, 10); p.city = str(b.city, 80);
        p.contact_first_name = str(b.contact_first_name, 60); p.contact_last_name = str(b.contact_last_name, 60);
        if (!p.company_name || !p.street_address || !p.city || !p.contact_first_name || !p.contact_last_name) return err("Ispunite sve podatke o tvrtki i kontakt osobi.");
        if (!oibOk(p.oib as string)) return err("OIB nije ispravan.");
        if (!postalOk(p.postal_code as string)) return err("Poštanski broj mora imati 5 znamenki.");
      }
      if (!Array.isArray(b.items) || b.items.length < 1 || b.items.length > 40) return err("Dodajte barem jedno vino.");
      const items = [];
      for (const it of b.items) {
        const q = Math.floor(Number(it?.quantity));
        if (!(q >= 1 && q <= 1200)) return err("Količina mora biti između 1 i 1200 boca.");
        const row: Record<string, unknown> = { quantity: q };
        if (it?.product_id) row.product_id = str(it.product_id, 120);
        if (it?.product_name) row.product_name = str(it.product_name, 160);
        if (it && "unit_price" in it) {
          const up = it.unit_price === null || it.unit_price === "" ? "" : Number(it.unit_price);
          if (up !== "" && !(up >= 0)) return err("Cijena nije ispravna.");
          row.unit_price = up === "" ? "" : String(up);
        }
        items.push(row);
      }
      p.items = items;
      const { data, error } = await sb.rpc("admin_create_order", { p });
      if (error) { const r = rpcError(error.message ?? ""); if (r) return r; console.error("admin_create_order:", error); return json(req, { error: "Spremanje nije uspjelo." }, 500); }
      const row = Array.isArray(data) ? data[0] : data;
      let email;
      if (b.send_email === true && p.status === "confirmed" && p.email) email = await sendOrderEmail(sb, row.o_id, "customer_confirmation");
      return json(req, { ok: true, order_id: row.o_id, order_number: row.o_number, email });
    }

    const orderId = String(b.order_id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(orderId)) return json(req, { error: "Nepoznata narudžba." }, 400);

    if (action === "set_number") {
      const { data, error } = await sb.rpc("admin_set_order_number", { p: { ...actor, order_id: orderId, order_number: str(b.order_number, 40) } });
      if (error) { const r = rpcError(error.message ?? ""); if (r) return r; console.error(error); return json(req, { error: "Promjena nije uspjela." }, 500); }
      return json(req, { ok: true, ...(data as Record<string, unknown>) });
    }
    if (action === "delete") {
      const { data, error } = await sb.rpc("admin_delete_order", { p: { ...actor, order_id: orderId, reason: str(b.reason, 500) } });
      if (error) { const r = rpcError(error.message ?? ""); if (r) return r; console.error(error); return json(req, { error: "Brisanje nije uspjelo." }, 500); }
      return json(req, { ok: true, ...(data as Record<string, unknown>) });
    }

    if (action === "resend_email") {
      const kind = String(b.kind ?? "");
      if (!KINDS.includes(kind as Kind)) return json(req, { error: "Nepoznata vrsta e-maila." }, 400);
      const email = await sendOrderEmail(sb, orderId, kind as Kind);
      return json(req, email.ok ? { ok: true, email } : { ok: false, email, error: email.error }, email.ok ? 200 : 502);
    }

    if (!STATUS_ACTIONS.includes(action)) return json(req, { error: "Nepoznata radnja." }, 400);

    const p: Record<string, unknown> = {
      order_id: orderId,
      action,
      actor_id: user.id,
      actor_email: user.email ?? "",
      note: typeof b.note === "string" ? b.note : "",
      message: typeof b.message === "string" ? b.message : "",
    };
    if (b.pickup_method === "ftrr" || b.pickup_method === "delivery") p.pickup_method = b.pickup_method;
    if (Array.isArray(b.items)) p.items = b.items;

    const { data, error } = await sb.rpc("admin_apply", { p });
    if (error) {
      const m = error.message ?? "";
      if (m.includes("NOT_FOUND")) return json(req, { error: "Narudžba nije pronađena." }, 404);
      if (m.includes("REASON_REQUIRED")) return json(req, { error: "Unesite razlog odbijanja." }, 400);
      if (m.includes("INVALID_TRANSITION")) return json(req, { error: "Taj prijelaz statusa nije dopušten." }, 400);
      if (m.includes("INVALID_ITEMS")) return json(req, { error: "Neispravne stavke narudžbe." }, 400);
      if (m.includes("INVALID_ACTION")) return json(req, { error: "Nepoznata radnja." }, 400);
      console.error("admin_apply:", error);
      return json(req, { error: "Radnja nije uspjela. Pokušajte ponovno." }, 500);
    }

    const row = (data ?? {}) as { changed?: boolean; already?: boolean; status?: string; order_number?: string };
    let email: { ok: boolean; error?: string } | undefined;
    if (row.changed && action === "confirm") email = await sendOrderEmail(sb, orderId, "customer_confirmation");
    if (row.changed && action === "reject") email = await sendOrderEmail(sb, orderId, "customer_rejection");

    return json(req, {
      ok: true,
      already: !!row.already,
      changed: row.changed !== false,
      status: row.status,
      order_number: row.order_number,
      email,
    });
  } catch (e) {
    console.error(e);
    return json(req, { error: "Došlo je do greške. Pokušajte ponovno." }, 500);
  }
});
