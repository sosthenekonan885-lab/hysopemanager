import { z } from "zod";

const optionalText = z.string().max(1000).nullable();
const dateTime = z.string().datetime({ offset: true });
export const invoiceClientSchema = z.object({
  name: z.string().trim().min(1).max(200), phone: optionalText,
  address: optionalText, quartier: optionalText, title: optionalText,
  establishment_type: optionalText, contact_person: optionalText, contact_phone: optionalText,
});
export const invoiceCorrectionSchema = z.object({
  orderId: z.string().uuid(), revision: z.number().int().nonnegative(),
  changes: z.object({
    reason: z.string().trim().min(3, "Indiquez le motif de correction").max(1000),
    client: invoiceClientSchema,
    created_at: dateTime, pickup_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    withdrawn_at: dateTime.nullable(), delivered_at: dateTime.nullable(),
    delivery_mode: z.enum(["retrait", "livraison"]), receipt_type: z.enum(["particulier", "pro"]),
    notes: optionalText, discount: z.number().int().nonnegative(),
    items: z.array(z.object({
      id: z.string().uuid().nullable(), designation: z.string().trim().min(1).max(300),
      quantity: z.number().int().positive().max(100000), unit_price: z.number().int().nonnegative().max(100000000),
      colors: z.array(z.string().max(100)).max(30), observation: optionalText,
      grammatical_gender: z.enum(["masculin", "feminin"]).nullable(),
      singular_name: optionalText, plural_name: optionalText,
    })).min(1).max(100),
    payments: z.array(z.object({ id: z.string().uuid(), amount: z.number().int().positive().max(100000000), method: z.enum(["especes", "wave", "orange_money"]), created_at: dateTime })).max(100),
  }),
});
export type InvoiceCorrection = z.infer<typeof invoiceCorrectionSchema>;
export type InvoiceClient = z.infer<typeof invoiceClientSchema>;

/** Read only the invoice identity, never let a directory edit rewrite another receipt. */
export function invoiceClient(snapshot: unknown, fallback: Partial<InvoiceClient>): InvoiceClient {
  const parsed = invoiceClientSchema.safeParse(snapshot);
  if (parsed.success) return parsed.data;
  return { name: fallback.name ?? "", phone: fallback.phone ?? null, address: fallback.address ?? null, quartier: fallback.quartier ?? null,
    title: fallback.title ?? null, establishment_type: fallback.establishment_type ?? null, contact_person: fallback.contact_person ?? null, contact_phone: fallback.contact_phone ?? null };
}