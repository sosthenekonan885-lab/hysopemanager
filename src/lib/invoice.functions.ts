import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { invoiceCorrectionSchema } from "./invoice-edit";

export const correctInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => invoiceCorrectionSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("is_admin");
    if (roleError || !allowed) throw new Error("Action réservée aux administrateurs");
    const { data: revision, error } = await context.supabase.rpc("correct_invoice", {
      p_order_id: data.orderId, p_expected_revision: data.revision, p_changes: JSON.parse(JSON.stringify(data.changes)),
    });
    if (error) throw new Error(error.message);
    return { revision };
  });