import logoAsset from "@/assets/logo-hysope-pressing.jpg.asset.json";
import { articleLabel, clientName, RECEIPT_THANKS, type Grammar } from "@/lib/article-language";
import { dateFr, dateTimeFr, fcfa, orderNo, paymentWatermark, type OrderStatus } from "@/lib/format";
import { cn } from "@/lib/utils";

export type ProfessionalInvoiceItem = Grammar & {
  id: string;
  designation: string;
  quantity: number;
  unit_price: number;
  colors: string[];
  observation: string | null;
};

export type ProfessionalInvoiceProps = {
  number: number | null;
  createdAt: string | null;
  pickupDate: string | null;
  deliveryMode: string | null;
  status: OrderStatus;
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
  items: ProfessionalInvoiceItem[];
};

const LEGAL = { ncc: "2403250R", rccm: "CI-ABJ-03-2024-A10-02333", taxRegime: "TEE" };

/** Facture professionnelle A4 inspirée du modèle comptable fourni par le pressing. */
export function ProfessionalInvoice({ number, createdAt, pickupDate, deliveryMode, status, total, finalTotal, discount, paid, balance, paymentMethods, notes, client, items }: ProfessionalInvoiceProps) {
  const watermark = paymentWatermark(balance ?? 0, status);
  const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const address = [client.address, client.quartier].filter(Boolean).join(" · ");

  return (
    <div className="overflow-x-auto py-4 print:overflow-visible print:p-0">
      <article className="invoice-a4 relative isolate mx-auto min-h-[277mm] w-[190mm] shrink-0 border border-foreground/30 bg-card p-[5mm] text-[9px] leading-[1.35] text-foreground shadow-sm print:border-0 print:shadow-none" style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
        <div aria-hidden className={cn("pointer-events-none absolute left-1/2 top-1/2 -z-10 -translate-x-1/2 -translate-y-1/2 -rotate-[24deg] whitespace-nowrap rounded-md border-[3px] px-4 py-1 font-display text-6xl font-bold tracking-wider", watermark === "NON PAYÉ" ? "border-destructive text-destructive" : "border-primary text-primary")} style={{ opacity: 0.13 }}>{watermark}</div>
        <img src={logoAsset.url} alt="" aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -z-20 h-[115mm] w-[115mm] -translate-x-1/2 -translate-y-1/2 rounded-full object-cover" style={{ opacity: 0.045 }} />

        <header className="grid grid-cols-[1fr_67mm] items-start gap-4">
          <div className="border border-foreground/50 p-2.5">
            <h1 className="font-display text-lg font-bold text-primary">PRESSING L'HYSOPE</h1>
            <div className="mt-1 grid grid-cols-[38mm_1fr] gap-x-2 gap-y-0.5">
              <span>NCC : {LEGAL.ncc}</span><span>Régime d'imposition : {LEGAL.taxRegime}</span>
              <span>RCCM : {LEGAL.rccm}</span><span>Établissement : Pressing</span>
              <span className="col-span-2">Adresse : Yopougon Ananeraie, Abidjan</span>
              <span className="col-span-2">Tél. : 07 57 32 14 89 · 07 08 52 11 44 · 05 45 51 92 36</span>
            </div>
          </div>
          <div className="flex flex-col items-end text-right">
            <div className="text-[11px] font-bold uppercase">Facture professionnelle</div>
            <div className="mt-0.5 text-base font-bold text-primary">{orderNo(number)}</div>
            <img src={logoAsset.url} alt="Pressing L'Hysope" className="mt-2 h-[24mm] w-[24mm] rounded-full object-cover" />
          </div>
        </header>

        <section className="mt-3 grid grid-cols-2 gap-5">
          <div>
            <h2 className="mb-1 border-b border-foreground/40 pb-1 text-[10px] font-bold uppercase">Facture émise par</h2>
            <p>Nom du vendeur : <b>Pressing L'Hysope</b></p>
            <p>Nom du point de vente : <b>Yopougon Ananeraie</b></p>
            <p>Date et heure : <b>{dateTimeFr(createdAt)}</b></p>
            <p>Mode de paiement : <b>{paymentMethods || "—"}</b></p>
            <p>{deliveryMode === "livraison" ? "Livraison prévue" : "Retrait prévu"} : <b>{dateFr(pickupDate)}</b></p>
          </div>
          <div>
            <h2 className="mb-1 border-b border-foreground/40 pb-1 text-[10px] font-bold uppercase">Client</h2>
            <p>Nom : <b>{client.title ? `${client.title} ` : ""}{clientName(client.name)}</b></p>
            {client.establishmentType && <p>Type d'établissement : <b>{client.establishmentType}</b></p>}
            <p>Adresse : {address || "—"}</p>
            <p>Téléphone : {client.phone || "—"}</p>
            {client.contactPerson && <p>Responsable : {clientName(client.contactPerson)}{client.contactPhone ? ` · ${client.contactPhone}` : ""}</p>}
            <p>NCC : —</p>
          </div>
        </section>

        <table className="mt-4 w-full table-fixed border-collapse border border-foreground/60 text-[8px]">
          <colgroup><col className="w-[22mm]" /><col /><col className="w-[20mm]" /><col className="w-[10mm]" /><col className="w-[11mm]" /><col className="w-[16mm]" /><col className="w-[16mm]" /><col className="w-[23mm]" /></colgroup>
          <thead>
            <tr className="bg-secondary font-bold [&_th]:border [&_th]:border-foreground/50 [&_th]:px-1 [&_th]:py-1.5">
              <th className="text-left">RÉF.</th><th className="text-left">DÉSIGNATION</th><th className="text-right">P.U. HT</th><th className="text-center">QTÉ</th><th className="text-center">UNITÉ</th><th className="text-center">TAXES (%)</th><th className="text-center">REM. (%)</th><th className="text-right">MONTANT HT</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="align-top [&_td]:border [&_td]:border-foreground/40 [&_td]:px-1 [&_td]:py-1.5">
                <td>Pressing</td>
                <td><b>{articleLabel(item)}</b>{item.observation && <div className="mt-0.5 text-[7px]">Observation : {item.observation}</div>}</td>
                <td className="text-right">{fcfa(item.unit_price)}</td><td className="text-center">{item.quantity}</td><td className="text-center">U</td><td className="text-center">0</td><td className="text-center">—</td><td className="text-right">{fcfa(item.unit_price * item.quantity)}</td>
              </tr>
            ))}
            {Array.from({ length: Math.max(0, 8 - items.length) }).map((_, index) => <tr key={`empty-${index}`} className="h-[7mm] [&_td]:border [&_td]:border-foreground/40"><td /><td /><td /><td /><td /><td /><td /><td /></tr>)}
          </tbody>
        </table>

        <div className="grid grid-cols-[1fr_72mm] items-start gap-5">
          <div className="pt-3 text-[8px]">
            <div>Nombre total d'articles : <b>{quantity}</b></div>
            <div className="mt-2 min-h-[15mm] border border-foreground/40 p-1.5"><b>Observations</b><div>{notes || "—"}</div></div>
          </div>
          <table className="w-full border-collapse border-l border-foreground/60 text-[8.5px] [&_td]:border-b [&_td]:border-r [&_td]:border-foreground/50 [&_td]:px-1.5 [&_td]:py-1">
            <tbody>
              <tr><td>TOTAL HT</td><td className="text-right">{fcfa(total)}</td></tr>
              <tr><td>REMISE</td><td className="text-right">{fcfa(discount)}</td></tr>
              <tr><td>TVA</td><td className="text-right">{fcfa(0)}</td></tr>
              <tr><td>AUTRES TAXES</td><td className="text-right">{fcfa(0)}</td></tr>
              <tr><td>TIMBRE DE QUITTANCE</td><td className="text-right">{fcfa(0)}</td></tr>
              <tr className="bg-secondary font-bold"><td>TOTAL TTC</td><td className="text-right">{fcfa(finalTotal)}</td></tr>
              <tr><td>MONTANT PAYÉ / AVANCE</td><td className="text-right">{fcfa(paid)}</td></tr>
              <tr className="bg-secondary font-bold"><td>TOTAL À PAYER</td><td className="text-right">{fcfa(finalTotal)}</td></tr>
              <tr className="bg-primary font-bold text-primary-foreground"><td>RESTE À PAYER</td><td className="text-right">{fcfa(balance)}</td></tr>
            </tbody>
          </table>
        </div>

        <section className="mt-4 border border-foreground/50 text-[8px]">
          <h2 className="border-b border-foreground/50 bg-secondary px-1.5 py-1 font-bold">RÉSUMÉ DES TAXES DE LA FACTURE</h2>
          <table className="w-full border-collapse [&_td]:border-r [&_td]:border-foreground/40 [&_td]:px-1.5 [&_td]:py-1 [&_th]:border-r [&_th]:border-foreground/40 [&_th]:px-1.5 [&_th]:py-1">
            <thead><tr className="border-b border-foreground/40 text-left"><th>CATÉGORIE</th><th>SOUS-TOTAL</th><th>TAUX (%)</th><th>TOTAL TAXES</th></tr></thead>
            <tbody><tr><td>Prestations de pressing</td><td>{fcfa(finalTotal)}</td><td>0</td><td>{fcfa(0)}</td></tr></tbody>
          </table>
        </section>

        <div className="mt-4 grid grid-cols-2 gap-12 text-center text-[8px]">
          <div><div className="h-[14mm] border-b border-foreground/50" />Signature du pressing</div>
          <div><div className="h-[14mm] border-b border-foreground/50" />Signature du client</div>
        </div>
        <footer className="mt-3 border-t border-foreground/50 pt-2 text-center text-[7.5px]">
          <div>NCC : {LEGAL.ncc} · RCCM : {LEGAL.rccm}</div>
          <div>PRESSING L'HYSOPE · Yopougon Ananeraie, Abidjan · Tél. : 07 57 32 14 89 / 07 08 52 11 44 / 05 45 51 92 36</div>
          <div className="mt-1 font-semibold text-primary">{RECEIPT_THANKS}</div>
        </footer>
      </article>
    </div>
  );
}
