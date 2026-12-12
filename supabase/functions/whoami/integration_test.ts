// Added in QA-01. Integration tests: the real whoami handler against a local
// Supabase stack (real Auth server, real access-token hook). They are ignored
// unless SISIG_SUPABASE_INTEGRATION=1, so the plain `deno test` in the
// deno-tests job skips them; the database job in ci.yml runs them after
// `supabase start`. How to run them locally: docs/TESTING.md.
import {
  assert,
  assertEquals,
} from "https://deno.land/std@0.208.0/assert/mod.ts";
import { handler } from "./handler.ts";

interface LocalSupabase {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

/**
 * Returns the local stack's URL and keys, or null when integration tests are
 * off. Throws when they are on but misconfigured, so CI can't silently skip,
 * and refuses any non-local URL so a service-role key never reaches a hosted
 * project from a test.
 */
function localSupabase(): LocalSupabase | null {
  if (Deno.env.get("SISIG_SUPABASE_INTEGRATION") !== "1") {
    return null;
  }
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceRoleKey) {
    throw new Error(
      "SISIG_SUPABASE_INTEGRATION=1 needs SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY",
    );
  }
  const { hostname } = new URL(url);
  if (hostname !== "127.0.0.1" && hostname !== "localhost") {
    throw new Error(
      `Integration tests only run against a local stack, not ${hostname}`,
    );
  }
  return { url, anonKey, serviceRoleKey };
}

const env = localSupabase();

async function authFetch(
  path: string,
  apiKey: string,
  init: RequestInit = {},
): Promise<unknown> {
  const res = await fetch(`${env!.url}/auth/v1${path}`, {
    ...init,
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
  });
  const body = await res.text();
  if (!res.ok) {
    throw new Error(`Auth ${path} returned ${res.status}: ${body}`);
  }
  return body ? JSON.parse(body) : null;
}

/** A confirmed user with a fresh access token; delete it with `cleanup`. */
async function signedInUser(): Promise<{
  id: string;
  email: string;
  accessToken: string;
  cleanup: () => Promise<void>;
}> {
  const email = `qa01-${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  // Local Auth requires email confirmation, so create the user as an admin.
  const user = await authFetch("/admin/users", env!.serviceRoleKey, {
    method: "POST",
    body: JSON.stringify({ email, password, email_confirm: true }),
  }) as { id: string };
  // Logs instead of throwing, so a failed delete never hides the test's own failure.
  const cleanup = async () => {
    try {
      await authFetch(`/admin/users/${user.id}`, env!.serviceRoleKey, {
        method: "DELETE",
      });
    } catch (error) {
      console.error(`Could not delete test user ${email}:`, error);
    }
  };
  try {
    const session = await authFetch(
      "/token?grant_type=password",
      env!.anonKey,
      { method: "POST", body: JSON.stringify({ email, password }) },
    ) as { access_token: string };
    return { id: user.id, email, accessToken: session.access_token, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

function whoamiRequest(token: string): Request {
  return new Request("http://localhost/whoami", {
    headers: { authorization: `Bearer ${token}` },
  });
}

Deno.test({
  name: "integration: a signed-in member gets their id, email and app role",
  ignore: env === null,
  fn: async () => {
    const user = await signedInUser();
    try {
      // Default deps: exercises authConfigFromEnv() and the real Auth server.
      const res = await handler(whoamiRequest(user.accessToken));
      assertEquals(res.status, 200);
      assertEquals(await res.json(), {
        user: { id: user.id, email: user.email, appRole: "customer" },
      });
    } finally {
      await user.cleanup();
    }
  },
});

Deno.test({
  name: "integration: a token with a forged signature returns 401",
  ignore: env === null,
  fn: async () => {
    const user = await signedInUser();
    try {
      const [header, payload] = user.accessToken.split(".");
      const forged = `${header}.${payload}.${"A".repeat(43)}`;
      const res = await handler(whoamiRequest(forged));
      assertEquals(res.status, 401);
      const body = await res.json() as { error: { code: string } };
      assert(body.error.code === "unauthorized");
    } finally {
      await user.cleanup();
    }
  },
});
