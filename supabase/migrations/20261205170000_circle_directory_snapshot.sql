-- Privacy-safe aggregate for Circle cards and public profile activity.
-- Returns counts, not member identities. Private Circles are included only for
-- their owner, an admin, or a viewer with an active/muted membership.
CREATE OR REPLACE FUNCTION public.get_circle_directory_snapshot(
  target_circle_ids uuid[],
  target_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  circle_id uuid,
  member_count bigint,
  target_is_member boolean,
  target_joined_at timestamptz,
  target_is_pinned boolean,
  target_pinned_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT
    c.id,
    membership_count.total,
    target_member.user_id IS NOT NULL,
    target_member.joined_at,
    CASE WHEN target_user_id = auth.uid()
      THEN COALESCE(target_member.is_pinned, false) ELSE false END,
    CASE WHEN target_user_id = auth.uid()
      THEN target_member.pinned_at ELSE NULL END
  FROM public.circles AS c
  CROSS JOIN LATERAL (
    SELECT COUNT(*)::bigint AS total
    FROM public.circle_members AS cm
    WHERE cm.circle_id = c.id AND cm.status = 'active'
  ) AS membership_count
  LEFT JOIN LATERAL (
    SELECT cm.user_id, cm.joined_at, cm.is_pinned, cm.pinned_at
    FROM public.circle_members AS cm
    WHERE cm.circle_id = c.id
      AND cm.user_id = target_user_id
      AND cm.status = 'active'
    ORDER BY cm.joined_at DESC NULLS LAST
    LIMIT 1
  ) AS target_member ON true
  WHERE auth.uid() IS NOT NULL
    AND c.id = ANY(COALESCE(target_circle_ids, ARRAY[]::uuid[]))
    AND (
      COALESCE(c.privacy::text, 'public') <> 'private'
      OR c.owner_id = auth.uid()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.circle_members AS viewer_member
        WHERE viewer_member.circle_id = c.id
          AND viewer_member.user_id = auth.uid()
          AND viewer_member.status IN ('active', 'muted')
      )
    );
$function$;

REVOKE ALL ON FUNCTION public.get_circle_directory_snapshot(uuid[], uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_circle_directory_snapshot(uuid[], uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_circle_directory_snapshot(uuid[], uuid) TO authenticated;

COMMENT ON FUNCTION public.get_circle_directory_snapshot(uuid[], uuid) IS
  'Returns active-member aggregates and only viewer-accessible profile Circle memberships. It never returns member identities or another user''s personal pin state.';
