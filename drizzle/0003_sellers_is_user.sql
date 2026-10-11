ALTER TABLE "sellers" ADD COLUMN "is_user" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- People already managed in the app are users: those given an agency or a login.
UPDATE "sellers" SET "is_user" = true WHERE "agency_id" IS NOT NULL OR "login" IS NOT NULL;
