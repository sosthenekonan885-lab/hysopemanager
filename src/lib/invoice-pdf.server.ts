import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { orderNo, fcfa } from "./format";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

const BLUE = rgb(0.12, 0.33, 0.62);
// Les polices standard ne gèrent que WinAnsi : on remplace les caractères hors jeu.
const safe = (s: string) => s.replace(/[\u202F\u00A0]/g, " ").replace(/[’]/g, "'").replace(/[^\x20-\xFF]/g, "");

/** Facture A5 paysage d'une commande, retrouvée par son code secret de suivi. */
export async function invoicePdfByToken(token: string): Promise<Uint8Array | null> {
  const db = await admin();
  const { data: o } = await db.from("orders").select("id").eq("track_token", token).maybeSingle();
  if (!o) return null;
  const [{ data: s }, { data: items }] = await Promise.all([
    db.from("order_summary").select("number,client_name,created_at,pickup_date,final_total,paid,balance,discount").eq("id", o.id).maybeSingle(),
    db.from("order_items").select("designation,quantity,unit_price").eq("order_id", o.id),
  ]);
  if (!s) return null;

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 419.53]);
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  const b = await pdf.embedFont(StandardFonts.HelveticaBold);
  const t = (x: number, y: number, text: string, size = 10, font = f, color = rgb(0.1, 0.1, 0.1)) =>
    page.drawText(safe(text), { x, y, size, font, color });
  const right = (x: number, y: number, text: string, size = 10, font = f) =>
    t(x - font.widthOfTextAtSize(safe(text), size), y, text, size, font);

  page.drawRectangle({ x: 0, y: 369, width: 595.28, height: 50.53, color: BLUE });
  t(28, 392, "PRESSING L'HYSOPE", 18, b, rgb(1, 1, 1));
  t(28, 377, "Yopougon Ananeraie", 9, f, rgb(1, 1, 1));
  right(567, 392, `FACTURE ${orderNo(s.number ?? 0)}`, 14, b);
  page.drawText(" ", { x: 0, y: 0, size: 1 });
  t(28, 345, `Client : ${s.client_name ?? ""}`, 11, b);
  t(28, 330, `Date de dépôt : ${new Date(s.created_at ?? Date.now()).toLocaleDateString("fr-FR")}`);
  if (s.pickup_date) t(300, 330, `Retrait prévu : ${new Date(s.pickup_date).toLocaleDateString("fr-FR")}`);

  let y = 300;
  page.drawRectangle({ x: 28, y: y - 4, width: 539, height: 18, color: rgb(0.9, 0.94, 1) });
  t(34, y, "Qté", 9, b); t(80, y, "Désignation", 9, b); right(470, y, "Prix unitaire", 9, b); right(560, y, "Total", 9, b);
  for (const it of (items ?? []).slice(0, 12)) {
    y -= 18;
    t(34, y, String(it.quantity)); t(80, y, it.designation.slice(0, 55));
    right(470, y, fcfa(it.unit_price)); right(560, y, fcfa(it.unit_price * it.quantity));
  }
  y -= 12;
  page.drawLine({ start: { x: 28, y }, end: { x: 567, y }, thickness: 0.5, color: BLUE });
  const rows: [string, number][] = [["Total", s.final_total ?? 0], ["Payé", s.paid ?? 0], ["Reste à payer", s.balance ?? 0]];
  if (s.discount) rows.unshift(["Remise", s.discount]);
  for (const [k, v] of rows) { y -= 16; right(470, y, k, 10, b); right(560, y, fcfa(v), 10, k === "Reste à payer" ? b : f); }
  t(28, 24, "Merci de votre confiance.", 9, f, BLUE);
  return pdf.save();
}
