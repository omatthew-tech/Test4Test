import { createClient, type Session } from "@supabase/supabase-js";
import { requireSupabase, supabaseUrl, supabasePublishableKey } from "./supabase";
import { createAuthFetch } from "./authTransport";

export type ClaimPath = "new" | "existing";

// Never replace the browser's only guest credential before the transfer commits.
export function createGuestClaim(guestId: string) {
  const client = requireSupabase();
  const destination = createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      storageKey: "test4test-claim-target",
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: { fetch: createAuthFetch(supabaseUrl) },
  });
  let verified: Session | null = null;
  async function guestSession() {
    const {
      data: { session },
    } = await client.auth.getSession();
    if (!session?.user.is_anonymous || session.user.id !== guestId)
      throw new Error("Your guest session changed. Return to My tests.");
    return session;
  }
  return {
    async request(email: string, path: ClaimPath): Promise<ClaimPath> {
      await guestSession();
      verified = null;
      if (path === "new") {
        const { error } = await client.auth.updateUser({ email });
        if (!error) return "new";
        if (error.code !== "email_exists" && error.code !== "user_already_exists") throw error;
      }
      const { error } = await destination.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false },
      });
      if (error) throw error;
      return "existing";
    },
    async verify(email: string, token: string, path: ClaimPath) {
      await guestSession();
      if (path === "new") {
        const { data, error } = await client.auth.verifyOtp({ email, token, type: "email_change" });
        if (error) throw error;
        if (data.user?.id !== guestId) throw new Error("We couldn’t verify this guest account.");
        const refresh = await client.auth.refreshSession();
        if (
          refresh.error ||
          refresh.data.user?.is_anonymous ||
          !refresh.data.user?.email_confirmed_at
        )
          throw new Error("Check your email and try again.");
        return;
      }
      const { data, error } = await destination.auth.verifyOtp({ email, token, type: "email" });
      if (error) throw error;
      if (!data.session || !data.user?.email_confirmed_at || data.user.is_anonymous)
        throw new Error("Verify your founder email before continuing.");
      verified = data.session;
    },
    async merge() {
      const guest = await guestSession();
      if (!verified) throw new Error("Verify your email again.");
      const { data, error } = await client.functions.invoke("claim-guest-test", {
        headers: { Authorization: "Bearer " + guest.access_token },
        body: { destinationToken: verified.access_token },
      });
      if (error || data?.ownerId !== verified.user.id) {
        const details = await error?.context?.json?.().catch(() => null);
        throw new Error(
          details?.message ??
            "We couldn’t combine the accounts. Try again or sign in with your verified email to check the result.",
        );
      }
      const installed = await client.auth.setSession({
        access_token: verified.access_token,
        refresh_token: verified.refresh_token,
      });
      if (installed.error)
        throw new Error("Your test is saved. Sign in with your verified email to continue.");
      verified = null;
    },
  };
}
