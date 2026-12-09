/** Refresh mutable user fields even when Better Auth reads its Redis session cache. */
export async function refreshSessionResponse(
  response: Response,
  refresh: (user: {
    id: string;
    emailVerified: boolean;
  }) => Promise<boolean | void>,
): Promise<Response> {
  if (!response.ok) return response;
  const payload = (await response.clone().json()) as {
    user?: { id: string; emailVerified: boolean };
  } | null;
  if (!payload?.user?.id) return response;
  const userExists = await refresh(payload.user);
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.set("Cache-Control", "private, no-store");
  if (userExists === false) {
    // The session points at a user row that no longer exists (for example,
    // after self-service account deletion). Return the anonymous shape so the
    // client drops the stale session even if session revocation degraded.
    return new Response("null", {
      status: response.status,
      headers,
    });
  }
  return new Response(JSON.stringify(payload), {
    status: response.status,
    headers,
  });
}
