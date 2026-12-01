import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { dateFr, dateTimeFr, fcfa, METHOD_LABEL, orderNo } from "./format";
import { articleLabel, clientName, RECEIPT_THANKS, type Grammar } from "./article-language";
import logoAsset from "@/assets/logo-hysope-pressing.jpg.asset.json";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

const BLUE = rgb(0.12, 0.33, 0.62);
const INK = rgb(0.1, 0.1, 0.1);
const PALE = rgb(0.92, 0.95, 0.98);
// Les polices standard ne gèrent que WinAnsi : on remplace les caractères hors jeu.
const safe = (s: string) => s.replace(/[\u202F\u00A0]/g, " ").replace(/[’]/g, "'").replace(/[^\x20-\xFF]/g, "");
const money = (value: number | null | undefined) => fcfa(value ?? 0);

export type ProfessionalPdfItem = Grammar & {
  designation: string;
  quantity: number;
  unit_price: number;
  colors: string[];
  observation?: string | null;
};

export type ProfessionalPdfData = {
  number: number | null;
  createdAt: string | null;
  pickupDate: string | null;
  deliveryMode: string | null;
  total: number | null;
  finalTotal: number | null;
  discount: number | null;
  paid: number | null;
  balance: number | null;
  paymentMethods: string;
  notes?: string | null | undefined;
  client: {
    name: string | null;
    phone: string | null;
    address?: string | null | undefined;
    quartier?: string | null | undefined;
    title?: string | null | undefined;
    establishmentType?: string | null | undefined;
    contactPerson?: string | null | undefined;
    contactPhone?: string | null | undefined;
  };
  items: ProfessionalPdfItem[];
};

type DrawTools = {
  page: PDFPage;
  text: (x: number, y: number, value: string, size?: number, font?: PDFFont, color?: ReturnType<typeof rgb>) => void;
  right: (x: number, y: number, value: string, size?: number, font?: PDFFont, color?: ReturnType<typeof rgb>) => void;
  fit: (value: string, width: number, size?: number, font?: PDFFont) => string;
};

function tools(page: PDFPage, regular: PDFFont, bold: PDFFont): DrawTools {
  const text: DrawTools["text"] = (x, y, value, size = 8, font = regular, color = INK) => page.drawText(safe(value), { x, y, size, font, color });
  const fit = (value: string, width: number, size = 8, font = regular) => {
    const cleaned = safe(value);
    if (font.widthOfTextAtSize(cleaned, size) <= width) return cleaned;
    let result = cleaned;
    while (result.length > 1 && font.widthOfTextAtSize(`${result}...`, size) > width) result = result.slice(0, -1);
    return `${result}...`;
  };
  return { page, text, fit, right: (x, y, value, size = 8, font = regular, color = INK) => text(x - font.widthOfTextAtSize(safe(value), size), y, value, size, font, color) };
}

function line(page: PDFPage, x1: number, y1: number, x2: number, y2: number, thickness = 0.5) {
  page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, color: rgb(0.35, 0.4, 0.48) });
}

function drawProfessionalTable(d: DrawTools, regular: PDFFont, bold: PDFFont, items: ProfessionalPdfItem[], startY: number) {
  const widths = [58, 184, 54, 28, 30, 44, 42, 99];
  const headers = ["REF.", "DESIGNATION", "P.U. HT", "QTE", "UNITE", "TAXES (%)", "REM. (%)", "MONTANT HT"];
  const x = 28;
  const height = 19;
  d.page.drawRectangle({ x, y: startY - height, width: 539, height, color: PALE, borderColor: INK, borderWidth: 0.6 });
  let cursor = x;
  headers.forEach((header, index) => {
    const width = widths[index]!;
    if (index > 0) line(d.page, cursor, startY, cursor, startY - height);
    const alignRight = [2, 7].includes(index);
    if (alignRight) d.right(cursor + width - 3, startY - 13, header, 5.7, bold);
    else d.text(cursor + 3, startY - 13, header, 5.7, bold);
    cursor += width;
  });
  let y = startY - height;
  const rows = Math.max(items.length, 8);
  for (let index = 0; index < rows; index += 1) {
    const item = items[index];
    y -= height;
    d.page.drawRectangle({ x, y, width: 539, height, borderColor: rgb(0.45, 0.48, 0.52), borderWidth: 0.4 });
    cursor = x;
    widths.forEach((width) => { if (cursor > x) line(d.page, cursor, y, cursor, y + height, 0.35); cursor += width; });
    if (!item) continue;
    const values = ["Pressing", articleLabel(item), money(item.unit_price), String(item.quantity), "U", "0", "-", money(item.unit_price * item.quantity)];
    cursor = x;
    values.forEach((value, column) => {
      const width = widths[column]!;
      const content = d.fit(value, width - 6, column === 1 ? 6.8 : 6.4, column === 1 ? bold : regular);
      if ([2, 7].includes(column)) d.right(cursor + width - 3, y + 6.5, content, 6.4);
      else if ([3, 4, 5, 6].includes(column)) d.text(cursor + (width - regular.widthOfTextAtSize(content, 6.4)) / 2, y + 6.5, content, 6.4);
      else d.text(cursor + 3, y + 6.5, content, column === 1 ? 6.8 : 6.4, column === 1 ? bold : regular);
      cursor += width;
    });
  }
  return y;
}

function drawProfessionalHeading(d: DrawTools, bold: PDFFont, data: ProfessionalPdfData, logo: Awaited<ReturnType<PDFDocument["embedJpg"]>> | null, continued: boolean) {
  d.page.drawRectangle({ x: 28, y: 735, width: 330, height: 77, borderColor: INK, borderWidth: 0.6 });
  d.text(36, 794, "PRESSING L'HYSOPE", 14, bold, BLUE);
  d.text(36, 779, "NCC : 2403250R", 7.5);
  d.text(36, 765, "Regime d'imposition : TEE", 7.5);
  d.text(36, 751, "RCCM : CI-ABJ-03-2024-A10-02333", 7.5);
  d.text(175, 779, "Etablissement : Pressing", 7.5);
  d.text(175, 765, "Yopougon Ananeraie, Abidjan", 7.5);
  d.text(175, 751, "07 57 32 14 89 / 07 08 52 11 44", 7.5);
  d.text(375, 796, continued ? "FACTURE PROFESSIONNELLE (SUITE)" : "FACTURE PROFESSIONNELLE", 9, bold);
  d.text(375, 779, orderNo(data.number), 13, bold, BLUE);
  if (logo) d.page.drawImage(logo, { x: 520, y: 735, width: 47, height: 47 });
  else d.page.drawCircle({ x: 543, y: 758, size: 24, borderColor: BLUE, borderWidth: 1 });
}

/** Facture professionnelle A4, également utilisée pour les envois WhatsApp. */
export async function buildProfessionalInvoicePdf(data: ProfessionalPdfData, logoBytes?: Uint8Array): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let logo: Awaited<ReturnType<PDFDocument["embedJpg"]>> | null = null;
  if (logoBytes) {
    try { logo = await pdf.embedJpg(logoBytes); } catch { logo = null; }
  }

  const firstCount = Math.min(12, data.items.length);
  const chunks = [data.items.slice(0, firstCount)];
  for (let index = firstCount; index < data.items.length; index += 12) chunks.push(data.items.slice(index, index + 12));
  if (!chunks.length) chunks.push([]);

  for (let pageIndex = 0; pageIndex < chunks.length; pageIndex += 1) {
    const page = pdf.addPage([595.28, 841.89]);
    const d = tools(page, regular, bold);
    const last = pageIndex === chunks.length - 1;
    drawProfessionalHeading(d, bold, data, logo, pageIndex > 0);
    let tableY = 754;
    if (pageIndex === 0) {
      d.text(28, 716, "FACTURE EMISE PAR", 8, bold);
      line(page, 28, 711, 275, 711);
      d.text(28, 696, "Nom du vendeur : Pressing L'Hysope", 7.5);
      d.text(28, 682, "Point de vente : Yopougon Ananeraie", 7.5);
      d.text(28, 668, `Date et heure : ${dateTimeFr(data.createdAt)}`, 7.5);
      d.text(28, 654, `Mode de paiement : ${data.paymentMethods || "-"}`, 7.5);
      d.text(28, 640, `${data.deliveryMode === "livraison" ? "Livraison prevue" : "Retrait prevu"} : ${dateFr(data.pickupDate)}`, 7.5);

      d.text(315, 716, "CLIENT", 8, bold);
      line(page, 315, 711, 567, 711);
      d.text(315, 696, d.fit(`Nom : ${data.client.title ? `${data.client.title} ` : ""}${clientName(data.client.name)}`, 250, 7.5, bold), 7.5, bold);
      let clientY = 682;
      if (data.client.establishmentType) { d.text(315, clientY, `Type : ${data.client.establishmentType}`, 7.5); clientY -= 14; }
      d.text(315, clientY, d.fit(`Adresse : ${[data.client.address, data.client.quartier].filter(Boolean).join(" - ") || "-"}`, 250), 7.5); clientY -= 14;
      d.text(315, clientY, `Telephone : ${data.client.phone || "-"}`, 7.5); clientY -= 14;
      if (data.client.contactPerson) { d.text(315, clientY, d.fit(`Responsable : ${clientName(data.client.contactPerson)}${data.client.contactPhone ? ` - ${data.client.contactPhone}` : ""}`, 250), 7.5); clientY -= 14; }
      d.text(315, clientY, "NCC : -", 7.5);
      tableY = 615;
    } else {
      d.text(28, 716, `Client : ${clientName(data.client.name)}`, 8, bold);
      d.right(567, 716, `Page ${pageIndex + 1}/${chunks.length}`, 7.5);
      tableY = 690;
    }

    let y = drawProfessionalTable(d, regular, bold, chunks[pageIndex]!, tableY);
    if (last) {
      const totalRows: [string, string, boolean?][] = [
        ["TOTAL HT", money(data.total)], ["REMISE", money(data.discount)], ["TVA", money(0)], ["AUTRES TAXES", money(0)],
        ["TIMBRE DE QUITTANCE", money(0)], ["TOTAL TTC", money(data.finalTotal), true], ["MONTANT PAYE / AVANCE", money(data.paid)],
        ["TOTAL A PAYER", money(data.finalTotal), true], ["RESTE A PAYER", money(data.balance), true],
      ];
      const totalsX = 355;
      const rowHeight = 17;
      totalRows.forEach(([label, value, emphasized], index) => {
        const rowY = y - rowHeight * (index + 1);
        page.drawRectangle({ x: totalsX, y: rowY, width: 212, height: rowHeight, ...(label === "RESTE A PAYER" ? { color: BLUE } : label === "TOTAL TTC" ? { color: PALE } : {}), borderColor: INK, borderWidth: 0.45 });
        d.text(totalsX + 4, rowY + 5.5, label, 6.8, emphasized ? bold : regular, label === "RESTE A PAYER" ? rgb(1, 1, 1) : INK);
        d.right(563, rowY + 5.5, value, 6.8, emphasized ? bold : regular, label === "RESTE A PAYER" ? rgb(1, 1, 1) : INK);
      });
      d.text(28, y - 18, `Nombre total d'articles : ${data.items.reduce((sum, item) => sum + item.quantity, 0)}`, 7.5, bold);
      page.drawRectangle({ x: 28, y: y - 105, width: 305, height: 70, borderColor: INK, borderWidth: 0.45 });
      d.text(33, y - 49, "OBSERVATIONS", 7, bold);
      d.text(33, y - 65, d.fit(data.notes || "-", 285, 7.5), 7.5);
      y -= rowHeight * totalRows.length + 18;

      page.drawRectangle({ x: 28, y: y - 42, width: 539, height: 42, borderColor: INK, borderWidth: 0.5 });
      page.drawRectangle({ x: 28, y: y - 16, width: 539, height: 16, color: PALE });
      d.text(33, y - 11, "RESUME DES TAXES DE LA FACTURE", 7, bold);
      const summaryHeaders = ["CATEGORIE", "SOUS-TOTAL", "TAUX (%)", "TOTAL TAXES"];
      const summaryX = [33, 270, 390, 485];
      summaryHeaders.forEach((header, index) => d.text(summaryX[index]!, y - 29, header, 6.5, bold));
      d.text(33, y - 39, "Prestations de pressing", 6.5);
      d.text(270, y - 39, money(data.finalTotal), 6.5);
      d.text(390, y - 39, "0", 6.5);
      d.text(485, y - 39, money(0), 6.5);
      y -= 62;
      line(page, 55, y - 25, 235, y - 25);
      line(page, 360, y - 25, 540, y - 25);
      d.text(105, y - 36, "Signature du pressing", 7);
      d.text(415, y - 36, "Signature du client", 7);
    }

    line(page, 28, 48, 567, 48);
    d.text(28, 42, "NCC : 2403250R - RCCM : CI-ABJ-03-2024-A10-02333", 6.5);
    d.text(28, 32, "PRESSING L'HYSOPE - Yopougon Ananeraie, Abidjan - 07 57 32 14 89 / 07 08 52 11 44 / 05 45 51 92 36", 6.5);
    const thanks = d.fit(RECEIPT_THANKS, 539, 7, bold);
    d.text(28 + (539 - bold.widthOfTextAtSize(safe(thanks), 7)) / 2, 21, thanks, 7, bold, BLUE);
  }
  return pdf.save();
}

async function pressingLogo(): Promise<Uint8Array | undefined> {
  try {
    const response = await fetch(`https://hysopemanager.lovable.app${logoAsset.url}`, { redirect: "manual" });
    if (!response.ok) return undefined;
    return new Uint8Array(await response.arrayBuffer());
  } catch { return undefined; }
}

/** Facture d'une commande, retrouvée par son code secret de suivi. */
export async function invoicePdfByToken(token: string): Promise<Uint8Array | null> {
  const db = await admin();
  const { data: o } = await db.from("orders").select("id,receipt_type,notes,clients(title,establishment_type,contact_person,contact_phone,address,quartier)").eq("track_token", token).maybeSingle();
  if (!o) return null;
  const [{ data: s }, { data: items }, { data: payments }] = await Promise.all([
    db.from("order_summary").select("number,client_name,client_phone,created_at,pickup_date,delivery_mode,status,total,final_total,paid,balance,discount").eq("id", o.id).maybeSingle(),
    db.from("order_items").select("designation,quantity,unit_price,colors,observation,grammatical_gender,singular_name,plural_name").eq("order_id", o.id),
    db.from("payments").select("method").eq("order_id", o.id),
  ]);
  if (!s) return null;

  if (o.receipt_type === "pro") {
    const cl = Array.isArray(o.clients) ? o.clients[0] : o.clients;
    return buildProfessionalInvoicePdf({
      number: s.number, createdAt: s.created_at, pickupDate: s.pickup_date, deliveryMode: s.delivery_mode,
      total: s.total, finalTotal: s.final_total, discount: s.discount, paid: s.paid, balance: s.balance,
      paymentMethods: [...new Set((payments ?? []).map((payment) => METHOD_LABEL[payment.method]))].join(", "), notes: o.notes,
      client: { name: s.client_name, phone: s.client_phone, title: cl?.title, establishmentType: cl?.establishment_type, contactPerson: cl?.contact_person, contactPhone: cl?.contact_phone, address: cl?.address, quartier: cl?.quartier },
      items: items ?? [],
    }, await pressingLogo());
  }

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 419.53]);
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  const b = await pdf.embedFont(StandardFonts.HelveticaBold);
  const t = (x: number, y: number, text: string, size = 10, font = f, color = rgb(0.1, 0.1, 0.1)) => page.drawText(safe(text), { x, y, size, font, color });
  const right = (x: number, y: number, text: string, size = 10, font = f) => t(x - font.widthOfTextAtSize(safe(text), size), y, text, size, font);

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
  t(28, 24, RECEIPT_THANKS, 8, f, BLUE);
  return pdf.save();
}
