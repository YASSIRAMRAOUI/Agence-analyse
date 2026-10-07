CREATE TABLE "agencies" (
	"id" serial PRIMARY KEY NOT NULL,
	"sf_id" text,
	"code" text,
	"label" text NOT NULL,
	"name" text NOT NULL,
	"zone" text,
	"city" text,
	"manager" text,
	"phone" text,
	"monthly_target" integer,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"attributes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agencies_sf_id_unique" UNIQUE("sf_id"),
	CONSTRAINT "agencies_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" serial PRIMARY KEY NOT NULL,
	"sf_id" text,
	"name" text NOT NULL,
	"attributes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_sf_id_unique" UNIQUE("sf_id")
);
--> statement-breakpoint
CREATE TABLE "imports" (
	"id" serial PRIMARY KEY NOT NULL,
	"dataset" text NOT NULL,
	"file_name" text,
	"file_hash" text NOT NULL,
	"file_size" integer NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_count" integer NOT NULL,
	"total_amount_cents" integer DEFAULT 0 NOT NULL,
	"stats" jsonb,
	"checks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"meta" jsonb,
	"raw_content" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"import_id" integer NOT NULL,
	"order_number" text NOT NULL,
	"start_date" date NOT NULL,
	"status" text,
	"amount_cents" integer,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_number" text NOT NULL,
	"sf_id" text,
	"url" text,
	"icc" text,
	"line_number" text,
	"customer_id" integer,
	"agency_id" integer,
	"seller_id" integer,
	"order_type" text,
	"with_portability" boolean,
	"offer" text,
	"subscription_offer" text,
	"offer_family" text,
	"offer_type" text,
	"status" text,
	"start_date" date NOT NULL,
	"payment_mode" text,
	"transaction_code" text,
	"amount_cents" integer,
	"currency" text,
	"migration_type" text,
	"extra" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"first_import_id" integer,
	"last_import_id" integer,
	"removed_at" timestamp with time zone,
	"removed_by_import_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_order_number_unique" UNIQUE("order_number")
);
--> statement-breakpoint
CREATE TABLE "sellers" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"attributes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sellers_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "order_snapshots" ADD CONSTRAINT "order_snapshots_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_first_import_id_imports_id_fk" FOREIGN KEY ("first_import_id") REFERENCES "public"."imports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_last_import_id_imports_id_fk" FOREIGN KEY ("last_import_id") REFERENCES "public"."imports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_removed_by_import_id_imports_id_fk" FOREIGN KEY ("removed_by_import_id") REFERENCES "public"."imports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customers_name_idx" ON "customers" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "imports_dataset_hash_uq" ON "imports" USING btree ("dataset","file_hash");--> statement-breakpoint
CREATE INDEX "imports_period_idx" ON "imports" USING btree ("dataset","period_start","period_end");--> statement-breakpoint
CREATE UNIQUE INDEX "order_snapshots_import_order_uq" ON "order_snapshots" USING btree ("import_id","order_number");--> statement-breakpoint
CREATE INDEX "order_snapshots_order_idx" ON "order_snapshots" USING btree ("order_number");--> statement-breakpoint
CREATE INDEX "orders_start_date_idx" ON "orders" USING btree ("start_date");--> statement-breakpoint
CREATE INDEX "orders_agency_idx" ON "orders" USING btree ("agency_id","start_date");--> statement-breakpoint
CREATE INDEX "orders_seller_idx" ON "orders" USING btree ("seller_id","start_date");