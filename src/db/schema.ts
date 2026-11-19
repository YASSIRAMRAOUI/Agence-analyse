import type { OrderRecord } from "@/features/orders/report";
import {
  boolean,
  date,
  doublePrecision,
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

/** What an objectives upload contained, kept to rebuild the month's objectives (see src/features/objectives). */
export interface ObjectivesImportMeta {
  kind: "objectives";
  /** Headers of the objective columns, as written in the file. */
  columns: string[];
  rows: {
    agency: string;
    agencyCode: string | null;
    seller: string;
    login: string | null;
    /** One value per column. */
    values: (number | null)[];
  }[];
}

/** The team file of another supervisor, kept to show what his team did (see src/features/teams). */
export interface TeamImportMeta {
  kind: "team";
  /** « DSM » of the file's first line, or the file name when the sheet has none: the team of lines without a DSM. */
  supervisor: string;
  /** Headers of the objective columns, as written in the file. */
  columns: string[];
  /**
   * One per person; `supervisor` is the line's « DSM » (a file may hold several
   * teams). Absent from files uploaded before it was kept: those are read again.
   */
  rows: { agency: string; seller: string; login: string | null; supervisor?: string | null; values: (number | null)[] }[];
}

/** One uploaded file. Raw content is kept so data can be re-parsed later (base64 for a workbook). */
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
    meta: jsonb("meta").$type<ImportMeta | ObjectivesImportMeta | TeamImportMeta>(),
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
  /** Label as printed in the latest report (the name, for agencies created by hand). */
  label: text("label").notNull(),
  /** Display name; initialised from the label, then editable. */
  name: text("name").notNull(),
  zone: text("zone"),
  city: text("city"),
  manager: text("manager"),
  phone: text("phone"),
  monthlyTarget: integer("monthly_target"),
  notes: text("notes"),
  /**
   * True for the agencies the user follows ("mes agences"): every analysis is restricted to them.
   * Agencies created by a report start unfollowed; the reports themselves stay complete.
   */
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

/** Sales people (users, "CDC"). Created by hand or from the report's "Créé par", then completed in the app. */
export const sellers = pgTable(
  "sellers",
  {
    id: serial("id").primaryKey(),
    /** Official name; initialised from the report, then editable. */
    name: text("name").notNull(),
    /** Agency the seller belongs to (their orders may still come from another one). */
    agencyId: integer("agency_id").references(() => agencies.id, { onDelete: "set null" }),
    /** Salesforce user name. */
    login: text("login"),
    /**
     * True for the people the user manages (added by hand, associated to an agency, named by an
     * objectives file); false for a name only the reports know.
     */
    isUser: boolean("is_user").notNull().default(false),
    /** False once the user is removed while orders still name them: kept for history, hidden from lists. */
    isActive: boolean("is_active").notNull().default(true),
    attributes: jsonb("attributes").$type<Attributes>().notNull().default({}),
    ...timestamps,
  },
  (t) => [index("sellers_agency_idx").on(t.agencyId)],
);

/** Names under which a seller appears in reports ("Créé par"), matched by `nameKey`. */
export const sellerAliases = pgTable(
  "seller_aliases",
  {
    id: serial("id").primaryKey(),
    key: text("key").notNull().unique(),
    label: text("label").notNull(),
    sellerId: integer("seller_id")
      .notNull()
      .references(() => sellers.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("seller_aliases_seller_idx").on(t.sellerId)],
);

/** Product families ("types de forfait"): PSP, IDAR, FTTH… */
export const productTypes = pgTable("product_types", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

/** Plans of a product family ("forfaits"): 49, 99, 20 Mega… */
export const plans = pgTable(
  "plans",
  {
    id: serial("id").primaryKey(),
    productTypeId: integer("product_type_id")
      .notNull()
      .references(() => productTypes.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex("plans_type_name_uq").on(t.productTypeId, t.name)],
);

/** Offer names as printed in reports ("désignations"), classified into a family and a plan. */
export const offers = pgTable(
  "offers",
  {
    id: serial("id").primaryKey(),
    /** `normalizeLabel(designation)`: how report values are matched. */
    key: text("key").notNull().unique(),
    designation: text("designation").notNull(),
    productTypeId: integer("product_type_id")
      .notNull()
      .references(() => productTypes.id, { onDelete: "cascade" }),
    planId: integer("plan_id").references(() => plans.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("offers_type_idx").on(t.productTypeId)],
);

/**
 * Objective columns of the monthly uploads (PSP, I-DAR, FTTH…). How orders are
 * counted for each one is defined in code (src/features/objectives/defaults.ts).
 */
export const indicators = pgTable("indicators", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

/** Monthly objective of a seller for an indicator. */
export const objectives = pgTable(
  "objectives",
  {
    id: serial("id").primaryKey(),
    /** First day of the month. */
    month: date("month", { mode: "string" }).notNull(),
    sellerId: integer("seller_id")
      .notNull()
      .references(() => sellers.id, { onDelete: "cascade" }),
    indicatorId: integer("indicator_id")
      .notNull()
      .references(() => indicators.id, { onDelete: "cascade" }),
    /** Agency the objective was given for (the seller's agency that month). */
    agencyId: integer("agency_id").references(() => agencies.id, { onDelete: "set null" }),
    value: doublePrecision("value").notNull(),
    /** Upload the value comes from: the latest objectives file of the month. */
    importId: integer("import_id").references(() => imports.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("objectives_month_seller_indicator_uq").on(t.month, t.sellerId, t.indicatorId),
    index("objectives_month_idx").on(t.month),
  ],
);

/** Reference data loaded once into a new database (see src/db/seed.ts). */
export const seeds = pgTable("seeds", {
  name: text("name").primaryKey(),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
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
export type ProductType = typeof productTypes.$inferSelect;
export type Plan = typeof plans.$inferSelect;
export type Offer = typeof offers.$inferSelect;
export type Indicator = typeof indicators.$inferSelect;
export type Objective = typeof objectives.$inferSelect;
