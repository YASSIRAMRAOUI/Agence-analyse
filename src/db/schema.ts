import type { OrderRecord } from "@/features/orders/report";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

/** Free-form custom fields, reserved for user-defined columns. */
type Attributes = Record<string, string | number | boolean | null>;

export interface ImportCheck {
  label: string;
  expected: string;
  actual: string;
  ok: boolean;
}

export interface ImportStats {
  inserted: number;
  updated: number;
  unchanged: number;
  /** Orders that disappeared from the latest export covering their date. */
  removed: number;
  /** Previously removed orders that reappeared. */
  restored: number;
}

export interface ImportMeta {
  reportTitle: string | null;
  reportId: string | null;
  periodLabel: string | null;
  periodField: string | null;
  filters: string[];
  lockedFilters: string[];
  columns: string[];
  /** Columns present in the file but unknown to the dataset (kept in `extra`). */
  unknownColumns: string[];
}

/** One uploaded file. Raw content is kept so data can be re-parsed later. */
export const imports = pgTable(
  "imports",
  {
    id: serial("id").primaryKey(),
    dataset: text("dataset").notNull(),
    fileName: text("file_name"),
    fileHash: text("file_hash").notNull(),
    fileSize: integer("file_size").notNull(),
    /** Dates covered by the export; the most recent capture of a date is authoritative. */
    periodStart: date("period_start", { mode: "string" }).notNull(),
    periodEnd: date("period_end", { mode: "string" }).notNull(),
    /** When the export was taken (file modification time, or upload time). */
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull(),
    importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
    rowCount: integer("row_count").notNull(),
    totalAmountCents: integer("total_amount_cents").notNull().default(0),
    stats: jsonb("stats").$type<ImportStats>(),
    checks: jsonb("checks").$type<ImportCheck[]>().notNull().default([]),
    warnings: jsonb("warnings").$type<string[]>().notNull().default([]),
    meta: jsonb("meta").$type<ImportMeta>(),
    rawContent: text("raw_content").notNull(),
  },
  (t) => [
    uniqueIndex("imports_dataset_hash_uq").on(t.dataset, t.fileHash),
    index("imports_period_idx").on(t.dataset, t.periodStart, t.periodEnd),
  ],
);

/** Points of sale ("Partenaire" in the report). Static fields are edited in the app. */
export const agencies = pgTable("agencies", {
  id: serial("id").primaryKey(),
  sfId: text("sf_id").unique(),
  code: text("code").unique(),
  /** Label as printed in the latest report. */
  label: text("label").notNull(),
  /** Display name; initialised from the label, then editable. */
  name: text("name").notNull(),
  zone: text("zone"),
  city: text("city"),
  manager: text("manager"),
  phone: text("phone"),
  monthlyTarget: integer("monthly_target"),
  notes: text("notes"),
  isActive: boolean("is_active").notNull().default(true),
  attributes: jsonb("attributes").$type<Attributes>().notNull().default({}),
  ...timestamps,
});

/** End customers ("Compte Client"). */
export const customers = pgTable(
  "customers",
  {
    id: serial("id").primaryKey(),
    sfId: text("sf_id").unique(),
    name: text("name").notNull(),
    attributes: jsonb("attributes").$type<Attributes>().notNull().default({}),
    ...timestamps,
  },
  (t) => [index("customers_name_idx").on(t.name)],
);

/** Sales people ("Créé par"). */
export const sellers = pgTable("sellers", {
  id: serial("id").primaryKey(),
  /** Accent/case-insensitive name used to match report values. */
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  attributes: jsonb("attributes").$type<Attributes>().notNull().default({}),
  ...timestamps,
});

/** Current state of every known order, projected from `order_snapshots`. */
export const orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    orderNumber: text("order_number").notNull().unique(),
    sfId: text("sf_id"),
    url: text("url"),
    icc: text("icc"),
    lineNumber: text("line_number"),
    customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
    agencyId: integer("agency_id").references(() => agencies.id, { onDelete: "set null" }),
    sellerId: integer("seller_id").references(() => sellers.id, { onDelete: "set null" }),
    orderType: text("order_type"),
    withPortability: boolean("with_portability"),
    offer: text("offer"),
    subscriptionOffer: text("subscription_offer"),
    offerFamily: text("offer_family"),
    offerType: text("offer_type"),
    status: text("status"),
    startDate: date("start_date", { mode: "string" }).notNull(),
    paymentMode: text("payment_mode"),
    transactionCode: text("transaction_code"),
    amountCents: integer("amount_cents"),
    currency: text("currency"),
    migrationType: text("migration_type"),
    extra: jsonb("extra").$type<Record<string, string>>().notNull().default({}),
    firstImportId: integer("first_import_id").references(() => imports.id, { onDelete: "set null" }),
    lastImportId: integer("last_import_id").references(() => imports.id, { onDelete: "set null" }),
    /** Set when a later export covering `start_date` no longer lists the order. */
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedByImportId: integer("removed_by_import_id").references(() => imports.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("orders_start_date_idx").on(t.startDate),
    index("orders_agency_idx").on(t.agencyId, t.startDate),
    index("orders_seller_idx").on(t.sellerId, t.startDate),
  ],
);

/** Every order row of every import, exactly as parsed: the history of the data. */
export const orderSnapshots = pgTable(
  "order_snapshots",
  {
    id: serial("id").primaryKey(),
    importId: integer("import_id")
      .notNull()
      .references(() => imports.id, { onDelete: "cascade" }),
    orderNumber: text("order_number").notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    status: text("status"),
    amountCents: integer("amount_cents"),
    data: jsonb("data").$type<OrderRecord>().notNull(),
  },
  (t) => [
    uniqueIndex("order_snapshots_import_order_uq").on(t.importId, t.orderNumber),
    index("order_snapshots_order_idx").on(t.orderNumber),
  ],
);

export type Import = typeof imports.$inferSelect;
export type Agency = typeof agencies.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type Seller = typeof sellers.$inferSelect;
