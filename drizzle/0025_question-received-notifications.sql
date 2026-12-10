ALTER TYPE "public"."notification_type" ADD VALUE IF NOT EXISTS 'question_received' BEFORE 'question_answered';--> statement-breakpoint
DO $realtime_rls$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_namespace
    WHERE nspname = 'realtime'
  )
    AND EXISTS (
      SELECT 1
      FROM pg_namespace
      WHERE nspname = 'auth'
    )
  THEN
    IF has_schema_privilege(current_user, 'realtime', 'USAGE')
      AND has_schema_privilege(current_user, 'auth', 'USAGE')
    THEN
      IF to_regclass('realtime.messages') IS NOT NULL
        AND to_regprocedure('auth.jwt()') IS NOT NULL
        AND to_regprocedure('realtime.topic()') IS NOT NULL
        AND NOT EXISTS (
          SELECT 1
          FROM pg_policies
          WHERE schemaname = 'realtime'
            AND tablename = 'messages'
            AND policyname = 'asides_user_notifications_select'
        )
      THEN
        EXECUTE $policy$
          CREATE POLICY "asides_user_notifications_select"
            ON "realtime"."messages"
            FOR SELECT
            TO authenticated
            USING (
              realtime.messages.extension = 'broadcast'
              AND realtime.topic() = ('user:' || (select auth.jwt() ->> 'sub') || ':notifications')
            )
        $policy$;
      END IF;
    END IF;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$realtime_rls$;