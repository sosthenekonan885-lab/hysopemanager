// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const admin = "00000000-0000-0000-0000-000000000001";
const staff = "00000000-0000-0000-0000-000000000002";
let orderId = "";
let number = 0;
const migrationPath = () => process.env["INVOICE_MIGRATION_SQL"] ?? `drizzle/migrations/${readdirSync("drizzle/migrations").find((name) => name.endsWith("_admin_invoice_management.sql")) ?? "missing-migration"}`;

beforeAll(async () => {
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('app.user_id',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;`);
  for (const name of ["0000_migration.sql", "0001_retraits_anciens_recus_casiers.sql", "0002_client_title_pro_receipt.sql", "0003_fix_receipt_number_double_increment.sql", "0004_receipt_trigger_placeholder_default.sql", "0005_optional_withdrawal_receipt.sql", "0006_withdrawal_payment_method.sql", "0008_partner_billing_article_grammar.sql"]) {
    await db.exec(readFileSync(`drizzle/migrations/${name}`, "utf8"));
  }
  await db.exec(`INSERT INTO auth.users VALUES ('${admin}'),('${staff}');
    INSERT INTO profiles(id,username,full_name) VALUES ('${admin}','admin','Administrateur'),('${staff}','gerante','Gérante');
    INSERT INTO user_roles(user_id,role) VALUES ('${admin}','admin'),('${staff}','gerante');`);
  await db.exec(readFileSync(migrationPath(), "utf8"));
  await db.exec(`SET ROLE authenticated; SELECT set_config('app.user_id','${admin}',false);`);
  const client = (await db.query<{ id: string }>("INSERT INTO clients(name,phone) VALUES ('Élodie','0701') RETURNING id")).rows[0];
  if (!client) throw new Error("Client missing");
  const order = (await db.query<{ id: string; number: number }>("INSERT INTO orders(client_id) VALUES ($1) RETURNING id,number", [client.id])).rows[0];
  if (!order) throw new Error("Order missing");
  orderId = order.id; number = Number(order.number);
  await db.query("INSERT INTO order_items(order_id,designation,quantity,unit_price) VALUES ($1,'Chemise',2,1000)", [orderId]);
  await db.query("INSERT INTO payments(order_id,amount,method,created_at) VALUES ($1,1000,'wave','2026-12-02T09:00:00Z')", [orderId]);
}, 30000);
afterAll(() => db.close());

async function current(id = orderId) {
  const result = await db.query<{ row: Record<string, unknown> }>("SELECT to_jsonb(o) row FROM orders o WHERE id=$1", [id]);
  const row = result.rows[0]?.row;
  if (!row) throw new Error("Missing invoice");
  return row;
}
async function changes(id = orderId) {
  const row = await current(id);
  const items = (await db.query<Record<string, unknown>>("SELECT * FROM order_items WHERE order_id=$1 ORDER BY id", [id])).rows;
  const payments = (await db.query<Record<string, unknown>>("SELECT * FROM payments WHERE order_id=$1 ORDER BY id", [id])).rows;
  return { reason: "Correction demandée", client: row["invoice_client_snapshot"], created_at: "2026-12-02T09:00:00Z", pickup_date: "2026-12-04", withdrawn_at: row["withdrawn_at"], delivered_at: row["delivered_at"], delivery_mode: "retrait", receipt_type: "particulier", notes: "Corrigée", discount: 0, items, payments };
}
async function correct(payload: unknown, id = orderId, revision?: number) {
  return db.query("SELECT correct_invoice($1,$2,$3::jsonb)", [id, revision ?? Number((await current(id))["invoice_revision"]), JSON.stringify(payload)]);
}

describe("correction et archivage des factures", () => {
  it("corrige les valeurs ensemble, conserve le numéro et enregistre avant/après", async () => {
    const payload = await changes();
    const first = payload.items[0]; const payment = payload.payments[0];
    if (!first || !payment) throw new Error("Missing fixture");
    first["quantity"] = 3; first["unit_price"] = 1500;
    payment["amount"] = 2000;
    payload.client = { ...(payload.client as object), name: "Élodie corrigée", phone: "0702" };
    payload.discount = 500;
    await correct(payload);
    const summary = (await db.query<{ number: number; total: number; final_total: number; paid: number; balance: number; client_name: string; client_phone: string }>("SELECT * FROM order_summary WHERE id=$1", [orderId])).rows[0];
    expect(summary).toMatchObject({ number, total: 4500, final_total: 4000, paid: 2000, balance: 2000, client_name: "ÉLODIE CORRIGÉE", client_phone: "0702" });
    const log = (await db.query<{ old_data: Record<string, unknown>; new_data: Record<string, unknown>; user_id: string }>("SELECT * FROM audit_log WHERE action='correction_facture' AND record_id=$1", [orderId])).rows[0];
    expect(log?.user_id).toBe(admin);
    expect(log?.new_data["reason"]).toBe("Correction demandée");
    expect(log?.old_data["order"]).not.toEqual(log?.new_data["order"]);
    const client = (await db.query<{ name: string; phone: string }>("SELECT c.name,c.phone FROM clients c JOIN orders o ON o.client_id=c.id WHERE o.id=$1", [orderId])).rows[0];
    expect(client).toEqual({ name: "ÉLODIE", phone: "0701" });
    await db.exec("RESET ROLE");
    const sequence = (await db.query<{ last_value: number }>("SELECT last_value FROM order_number_seq")).rows[0];
    await db.exec("SET ROLE authenticated");
    expect(Number(sequence?.last_value)).toBe(number);
  });

  it("refuse la correction par une gérante et les contournements directs", async () => {
    const payload = await changes();
    await db.exec(`SELECT set_config('app.user_id','${staff}',false);`);
    try {
      await expect(correct(payload)).rejects.toThrow("administrateurs");
      await expect(db.query("UPDATE order_items SET quantity=99 WHERE order_id=$1", [orderId])).rejects.toThrow("administrateurs");
      await expect(db.query("DELETE FROM order_items WHERE order_id=$1", [orderId])).rejects.toThrow("administrateurs");
      await expect(db.query("INSERT INTO order_items(order_id,designation,quantity,unit_price) VALUES ($1,'Ajout',1,100)", [orderId])).rejects.toThrow("administrateurs");
      await expect(db.query("UPDATE orders SET pickup_date='2026-12-09' WHERE id=$1", [orderId])).rejects.toThrow("administrateurs");
      await expect(db.query("UPDATE payments SET amount=99 WHERE order_id=$1", [orderId])).rejects.toThrow("administrateurs");
    } finally { await db.exec(`SELECT set_config('app.user_id','${admin}',false);`); }
    expect((await current())["total"]).toBe(4500);
  });

  it("préserve le dépôt initial et le traitement des articles par le personnel", async () => {
    await db.exec(`SELECT set_config('app.user_id','${staff}',false);`);
    try {
      const result = await db.query<{ id: string }>("INSERT INTO orders(client_id) SELECT client_id FROM orders WHERE id=$1 RETURNING id", [orderId]);
      const id = result.rows[0]?.id;
      if (!id) throw new Error("Missing deposit");
      await db.query("INSERT INTO order_items(order_id,designation,quantity,unit_price) VALUES ($1,'Chemise',1,500),($1,'Drap',2,1000)", [id]);
      expect((await current(id))["total"]).toBe(2500);
      await db.query("UPDATE order_items SET ready=true WHERE order_id=$1", [id]);
      expect((await current(id))["status"]).toBe("pret");
    } finally { await db.exec(`SELECT set_config('app.user_id','${admin}',false);`); }
  });

  it("annule toutes les écritures si le paiement dépasse le total corrigé", async () => {
    const before = await current();
    const payload = await changes(); const first = payload.items[0];
    if (!first) throw new Error("Missing item");
    first["unit_price"] = 1;
    await expect(correct(payload)).rejects.toThrow("dépasse");
    expect(await current()).toEqual(before);
    expect((await db.query<{ unit_price: number }>("SELECT unit_price FROM order_items WHERE order_id=$1", [orderId])).rows[0]?.unit_price).toBe(1500);
  });

  it("refuse une ancienne version de la facture", async () => {
    await expect(correct(await changes(), orderId, 0)).rejects.toThrow("Actualisez");
  });

  it("conserve les factures annulées mais les exclut des listes et des sommes encaissées", async () => {
    const cancelled = (await db.query<{ id: string; number: number }>("INSERT INTO orders(client_id) SELECT client_id FROM orders WHERE id=$1 RETURNING id,number", [orderId])).rows[0];
    if (!cancelled) throw new Error("Missing cancelled invoice");
    await db.query("INSERT INTO order_items(order_id,designation,quantity,unit_price) VALUES ($1,'Drap',1,9000)", [cancelled.id]);
    await db.query("INSERT INTO payments(order_id,amount,method,created_at) VALUES ($1,9000,'especes','2026-12-02T09:00:00Z')", [cancelled.id]);
    await db.query("INSERT INTO withdrawals(order_id,receipt_no,client_name,amount,date,method) VALUES ($1,$2,'ÉLODIE',500,'2026-12-02','especes')", [cancelled.id, cancelled.number]);
    await db.query("UPDATE orders SET status='annule',cancel_reason='Erreur de saisie' WHERE id=$1", [cancelled.id]);
    expect((await current(cancelled.id))["status"]).toBe("annule");
    expect((await db.query("SELECT * FROM order_summary WHERE id=$1", [cancelled.id])).rows).toHaveLength(0);
    expect((await db.query("SELECT * FROM active_invoice_payments WHERE order_id=$1", [cancelled.id])).rows).toHaveLength(0);
    expect((await db.query("SELECT * FROM active_invoice_withdrawals WHERE order_id=$1", [cancelled.id])).rows).toHaveLength(0);
    const ranking = (await db.query<{ r: { rows: { total_spent: number }[] } }>("SELECT monthly_client_ranking(2026,12) r")).rows[0]?.r;
    expect(Number(ranking?.rows[0]?.total_spent)).toBe(2000);
    expect((await db.query("SELECT * FROM payments WHERE order_id=$1", [cancelled.id])).rows).toHaveLength(1);
  });

  it("synchronise le retrait lié à un paiement corrigé sans créer une seconde recette", async () => {
    const linked = (await db.query<{ id: string }>("INSERT INTO orders(client_id) SELECT client_id FROM orders WHERE id=$1 RETURNING id", [orderId])).rows[0];
    if (!linked) throw new Error("Missing invoice");
    await db.query("INSERT INTO order_items(order_id,designation,quantity,unit_price) VALUES ($1,'Drap',1,3000)", [linked.id]);
    await db.query("INSERT INTO payments(order_id,amount,method,context,created_at) VALUES ($1,1000,'wave','retrait','2026-12-02T09:00:00Z')", [linked.id]);
    await db.query("UPDATE orders SET status='retire',withdrawn_at='2026-12-02T09:00:00Z' WHERE id=$1", [linked.id]);
    const payload = await changes(linked.id); const payment = payload.payments[0];
    if (!payment) throw new Error("Missing payment");
    payment["amount"] = 1500; payment["method"] = "orange_money";
    await correct(payload, linked.id);
    const journal = (await db.query<{ amount: number; method: string }>("SELECT amount,method FROM active_invoice_withdrawals WHERE order_id=$1", [linked.id])).rows;
    expect(journal).toEqual([{ amount: 1500, method: "orange_money" }]);
    expect((await db.query<{ paid: number }>("SELECT paid FROM order_summary WHERE id=$1", [linked.id])).rows[0]?.paid).toBe(1500);
  });
});