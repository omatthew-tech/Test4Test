import { creatorEndpoint } from "../_shared/creator-http.ts";

// Read the session ID only after Auth has verified the corresponding bearer.
function sessionId(jwt: string): string {
  const payload = jwt.split(".")[1].replaceAll("-", "+").replaceAll("_", "/");
  const id = JSON.parse(atob(payload)).session_id;
  if (typeof id !== "string" || !id) throw new Error("Invalid session");
  return id;
}

Deno.serve(creatorEndpoint(async (request, body, reply, admin) => {
  const token = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)
    ?.[1];
  const other = body.destinationToken;
  if (!token || typeof other !== "string" || other === token) {
    return reply(401, { message: "Please verify both accounts." });
  }
  const [from, to] = await Promise.all([
    admin.auth.getUser(token),
    admin.auth.getUser(other),
  ]);
  const guest = from.data.user;
  const owner = to.data.user;
  if (
    from.error || to.error || !guest?.is_anonymous ||
    !owner?.email_confirmed_at || owner.is_anonymous || guest.id === owner.id
  ) {
    return reply(401, { message: "Verify your founder email again." });
  }
  const { data, error } = await admin.rpc("merge_guest_test", {
    p_guest: guest.id,
    p_owner: owner.id,
    p_guest_session: sessionId(token),
    p_owner_session: sessionId(other),
  });
  if (error) {
    if (error.code === "23505") {
      return reply(409, {
        message:
          "These accounts have overlapping reviews. Your guest test is unchanged. Claim it with a new email.",
      });
    }
    if (error.code === "42501") {
      return reply(403, {
        message: "Use an active founder account or a new email address.",
      });
    }
    return reply(409, {
      message: "Couldn’t transfer this test. Check My tests and try again.",
    });
  }
  return reply(200, { ownerId: data });
}));
