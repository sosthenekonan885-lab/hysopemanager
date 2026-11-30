import { createFileRoute } from "@tanstack/react-router";
import { invoicePdfByToken } from "@/lib/invoice-pdf.server";

// Lien envoyé au client par WhatsApp : le code secret de suivi (non devinable) donne accès à sa facture.
export const Route = createFileRoute("/api/public/facture/$token")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const token = params.token.replace(/\.pdf$/, "");
        if (!/^[0-9a-f-]{36}$/i.test(token)) return new Response("Introuvable", { status: 404 });
        const pdf = await invoicePdfByToken(token);
        if (!pdf) return new Response("Introuvable", { status: 404 });
        return new Response(pdf as BodyInit, { headers: { "Content-Type": "application/pdf", "Content-Disposition": "inline; filename=facture.pdf", "Cache-Control": "private, no-store" } });
      },
    },
  },
});
