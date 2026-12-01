import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildProfessionalInvoicePdf, type ProfessionalPdfData } from "../invoice-pdf.server";

const item = {
  designation: "Drap",
  singular_name: "Drap",
  plural_name: "Draps",
  grammatical_gender: "masculin",
  quantity: 2,
  unit_price: 1500,
  colors: ["Blanc"],
};

const invoice: ProfessionalPdfData = {
  number: 23,
  createdAt: "2026-12-01T10:30:00Z",
  pickupDate: "2026-12-03",
  deliveryMode: "retrait",
  total: 6000,
  finalTotal: 5500,
  discount: 500,
  paid: 2000,
  balance: 3500,
  paymentMethods: "Espèces",
  client: { name: "Résidence Les Palmiers", phone: "0700000000", establishmentType: "Résidence", address: "Yopougon" },
  items: [item, { ...item, designation: "Serviette", singular_name: "Serviette", plural_name: "Serviettes", grammatical_gender: "feminin", quantity: 2, unit_price: 1500 }],
};

describe("facture professionnelle PDF", () => {
  it("produit une page A4 portrait avec les montants existants", async () => {
    const bytes = await buildProfessionalInvoicePdf(invoice);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.28, 1);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo(841.89, 1);
  });

  it("répartit tous les articles sur des pages A4 supplémentaires", async () => {
    const bytes = await buildProfessionalInvoicePdf({ ...invoice, items: Array.from({ length: 13 }, (_, index) => ({ ...item, designation: `Article ${index + 1}` })) });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(2);
    for (const page of pdf.getPages()) {
      expect(page.getWidth()).toBeCloseTo(595.28, 1);
      expect(page.getHeight()).toBeCloseTo(841.89, 1);
    }
  });
});
