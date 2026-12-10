DELETE FROM "events" WHERE "type" IN ('invite_accepted', 'waitlist_submitted');--> statement-breakpoint
DELETE FROM "rate_limits" WHERE "key" LIKE 'waitlist:%' OR "key" LIKE 'invite-validation:%' OR "key" LIKE 'magic-link:%';--> statement-breakpoint
DROP TABLE "invite_codes" CASCADE;--> statement-breakpoint
DROP TABLE "waitlist_entries" CASCADE;--> statement-breakpoint
DROP TYPE "public"."waitlist_status";