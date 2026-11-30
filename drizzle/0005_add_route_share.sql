CREATE TABLE IF NOT EXISTS "route_share" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"route_id" uuid NOT NULL,
	"token" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "route_share_token_unique" UNIQUE("token")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "route_share" ADD CONSTRAINT "route_share_route_id_saved_route_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."saved_route"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "route_share" ADD CONSTRAINT "route_share_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "route_share_route_id_idx" ON "route_share" USING btree ("route_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "route_share_created_by_idx" ON "route_share" USING btree ("created_by");
--> statement-breakpoint
ALTER TABLE "route_share" ENABLE ROW LEVEL SECURITY;
