ALTER TYPE "public"."notification_type" ADD VALUE 'question_received' BEFORE 'question_answered';--> statement-breakpoint
DO $realtime_rls$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL
    AND to_regproc('auth.jwt()') IS NOT NULL
    AND to_regproc('realtime.topic()') IS NOT NULL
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
END
$realtime_rls$;