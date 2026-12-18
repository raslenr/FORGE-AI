
import { Router, type NextFunction, type Request, type Response } from "express";
import { randomUUID } from "node:crypto";
import { runWithWorkspace } from "./store";

const router = Router();

const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");

const supabaseKey =
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY;

const supabaseSecretKey =
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY;

type AuthUser = {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
};

type AuthSession = {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  expires_in?: number;
  token_type?: string;
};

type SupabaseResponse = Record<string, unknown> & {
  session?: AuthSession;
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  token_type?: string;
  user?: AuthUser;
};

type AuthRequest = Request & {
  authUser?: AuthUser;
  accessToken?: string;
};

function configured() {
  return Boolean(supabaseUrl && supabaseKey);
}

function adminConfigured() {
  return Boolean(supabaseUrl && supabaseSecretKey);
}

function authRedirectUrl() {
  const configuredAppUrl =
    process.env.APP_URL || "http://localhost:3000";

  let appUrl: URL;

  try {
    appUrl = new URL(configuredAppUrl);
  } catch {
    throw new Error("APP_URL must be a valid absolute URL.");
  }

  if (
    !["http:", "https:"].includes(appUrl.protocol) ||
    appUrl.username ||
    appUrl.password
  ) {
    throw new Error("APP_URL must be a valid HTTP or HTTPS origin.");
  }

  if (
    process.env.NODE_ENV === "production" &&
    appUrl.protocol !== "https:"
  ) {
    throw new Error("Production APP_URL must use HTTPS.");
  }

  return new URL("/auth?confirmed=1", appUrl.origin).toString();
}

async function supabase(
  path: string,
  init: RequestInit = {},
  accessToken?: string,
): Promise<SupabaseResponse> {
  if (!configured()) {
    throw new Error(
      "Supabase Auth is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY.",
    );
  }

  const headers = new Headers(init.headers);

  headers.set("apikey", supabaseKey!);
  headers.set("Content-Type", "application/json");

  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(`${supabaseUrl}${path}`, {
    ...init,
    headers,
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errorBody = body as Record<string, unknown>;

    const message =
      typeof errorBody.message === "string"
        ? errorBody.message
        : typeof errorBody.msg === "string"
          ? errorBody.msg
          : typeof errorBody.error_description === "string"
            ? errorBody.error_description
            : typeof errorBody.error === "string"
              ? errorBody.error
              : "Supabase request failed.";

    const error = new Error(message) as Error & {
      status?: number;
      code?: string;
      details?: string;
      hint?: string;
    };

    error.status = response.status;

    if (typeof errorBody.code === "string") {
      error.code = errorBody.code;
    }

    if (typeof errorBody.details === "string") {
      error.details = errorBody.details;
    }

    if (typeof errorBody.hint === "string") {
      error.hint = errorBody.hint;
    }

    throw error;
  }

  return body as SupabaseResponse;
}

/**
 * Server-only Supabase request.
 *
 * This helper is used only after the customer has been authenticated.
 * Never call it directly from frontend code.
 */
async function supabaseAdmin(
  path: string,
  init: RequestInit = {},
): Promise<SupabaseResponse> {
  if (!adminConfigured()) {
    throw new Error(
      "Workspace creation is not configured. Add SUPABASE_SECRET_KEY to the server environment.",
    );
  }

  const headers = new Headers(init.headers);

  headers.set("apikey", supabaseSecretKey!);
  headers.set("Authorization", `Bearer ${supabaseSecretKey!}`);
  headers.set("Content-Type", "application/json");

  const response = await fetch(`${supabaseUrl}${path}`, {
    ...init,
    headers,
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errorBody = body as Record<string, unknown>;

    const message =
      typeof errorBody.message === "string"
        ? errorBody.message
        : typeof errorBody.msg === "string"
          ? errorBody.msg
          : typeof errorBody.error_description === "string"
            ? errorBody.error_description
            : typeof errorBody.error === "string"
              ? errorBody.error
              : "Supabase workspace creation failed.";

    const error = new Error(message) as Error & {
      status?: number;
      code?: string;
      details?: string;
      hint?: string;
    };

    error.status = response.status;

    if (typeof errorBody.code === "string") {
      error.code = errorBody.code;
    }

    if (typeof errorBody.details === "string") {
      error.details = errorBody.details;
    }

    if (typeof errorBody.hint === "string") {
      error.hint = errorBody.hint;
    }

    throw error;
  }

  return body as SupabaseResponse;
}

function sendError(res: Response, error: unknown) {
  const status =
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
      ? error.status
      : 500;

  return res.status(status).json({
    error:
      error instanceof Error
        ? error.message
        : "Request failed.",
  });
}

function cookieValue(req: Request, name: string) {
  const item = (req.headers.cookie || "")
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(`${name}=`));

  if (!item) return "";

  try {
    return decodeURIComponent(item.slice(name.length + 1));
  } catch {
    return "";
  }
}

function bearer(req: Request) {
  const value = req.header("authorization") || "";

  if (value.startsWith("Bearer ")) {
    return value.slice(7).trim();
  }

  return cookieValue(req, "oneclick_access");
}

function setCustomerCookies(
  res: Response,
  session: AuthSession,
) {
  const secure =
    process.env.NODE_ENV === "production" ? "; Secure" : "";

  const accessMaxAge = Math.max(
    60,
    Math.min(3600, session.expires_in || 3600),
  );

  const cookies = [
    `oneclick_access=${encodeURIComponent(session.access_token || "")}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${accessMaxAge}${secure}`,
    `oneclick_refresh=${encodeURIComponent(session.refresh_token || "")}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=2592000${secure}`,
  ];

  res.setHeader("Set-Cookie", cookies);
}

function clearCustomerCookies(res: Response) {
  const secure =
    process.env.NODE_ENV === "production" ? "; Secure" : "";

  res.setHeader("Set-Cookie", [
    `oneclick_access=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0${secure}`,
    `oneclick_refresh=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0${secure}`,
  ]);
}

export async function requireCustomer(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  const token = bearer(req);

  if (!token) {
    return res.status(401).json({
      error: "Sign in to access your workspace.",
    });
  }

  try {
    const user = (await supabase(
      "/auth/v1/user",
      { method: "GET" },
      token,
    )) as AuthUser;

    if (!user.id) {
      return res.status(401).json({
        error: "Your session is invalid. Sign in again.",
      });
    }

    req.authUser = user;
    req.accessToken = token;

    return next();
  } catch {
    return res.status(401).json({
      error: "Your session is invalid or expired. Sign in again.",
    });
  }
}

const workspaceIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function requireWorkspace(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  return requireCustomer(req, res, async () => {
    const workspaceId = req.header("x-workspace-id") || "";

    if (!workspaceIdPattern.test(workspaceId)) {
      return res.status(400).json({
        error: "Select a valid business workspace.",
      });
    }

    try {
      const memberships = (await supabase(
        `/rest/v1/business_memberships?select=business_id,role&user_id=eq.${encodeURIComponent(req.authUser!.id)}&business_id=eq.${workspaceId}`,
        { method: "GET" },
        req.accessToken,
      )) as unknown as Array<{ business_id: string; role: string }>;

      if (
        !Array.isArray(memberships) ||
        !memberships.some(
          (item) => item.business_id === workspaceId,
        )
      ) {
        return res.status(403).json({
          error: "You do not have access to this workspace.",
        });
      }

      const membership = memberships.find((item) => item.business_id === workspaceId);
      if (!membership) {
        return res.status(403).json({
          error: "You do not have access to this workspace.",
        });
      }

      const businessRows = (await supabase(
        `/rest/v1/businesses?select=id,status&id=eq.${encodeURIComponent(workspaceId)}&limit=1`,
        { method: "GET" },
        req.accessToken,
      )) as unknown as Array<{ id: string; status: string }>;
      const business = businessRows[0];
      if (!business || business.status !== "active") {
        return res.status(403).json({
          error: business?.status === "suspended"
            ? "This workspace has been suspended. Contact 1click support."
            : "This workspace is not active.",
        });
      }

      return runWithWorkspace(workspaceId, next, {
        accessToken: req.accessToken!,
        role: membership.role,
      });
    } catch (error) {
      return sendError(res, error);
    }
  });
}

router.get("/config", (_req, res) => {
  return res.json({
    configured: configured(),
    workspaceCreationConfigured: adminConfigured(),
  });
});

// SIGNUP

router.post("/signup", async (req, res) => {
  try {
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    const password =
      typeof req.body?.password === "string"
        ? req.body.password
        : "";

    const codeChallenge =
      typeof req.body?.code_challenge === "string"
        ? req.body.code_challenge
        : "";

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        error: "Enter a valid email address.",
      });
    }

    if (password.length < 12) {
      return res.status(400).json({
        error: "Use a password with at least 12 characters.",
      });
    }

    if (!/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge)) {
      return res.status(400).json({
        error:
          "A valid PKCE code challenge is required. Please retry signup.",
      });
    }

    const redirectTo = authRedirectUrl();

    const result = await supabase(
      `/auth/v1/signup?redirect_to=${encodeURIComponent(redirectTo)}`,
      {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          code_challenge: codeChallenge,
          code_challenge_method: "s256",
        }),
      },
    );

    const session: AuthSession = result.session ?? result;

    if (session.access_token) {
      setCustomerCookies(res, session);
    }

    return res.status(201).json({
      user: result.user || null,
      authenticated: Boolean(session.access_token),
      confirmationRequired: !session.access_token,
    });
  } catch (error) {
    return sendError(res, error);
  }
});

// RESEND EMAIL CONFIRMATION

router.post("/resend-confirmation", async (req, res) => {
  try {
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        error: "Enter a valid email address.",
      });
    }

    const redirectTo = authRedirectUrl();

    await supabase(
      `/auth/v1/resend?redirect_to=${encodeURIComponent(redirectTo)}`,
      {
        method: "POST",
        body: JSON.stringify({
          type: "signup",
          email,
        }),
      },
    );

    return res.json({ success: true });
  } catch (error) {
    return sendError(res, error);
  }
});

// EMAIL CONFIRMATION: PKCE CODE EXCHANGE

router.post("/session/exchange-code", async (req, res) => {
  try {
    const authCode =
      typeof req.body?.auth_code === "string"
        ? req.body.auth_code
        : "";

    const codeVerifier =
      typeof req.body?.code_verifier === "string"
        ? req.body.code_verifier
        : "";

    if (
      !authCode ||
      authCode.length > 2048 ||
      !/^[A-Za-z0-9._~-]{43,128}$/.test(codeVerifier)
    ) {
      return res.status(400).json({
        error:
          "The email confirmation code is incomplete. Please sign in again.",
      });
    }

    const session = await supabase(
      "/auth/v1/token?grant_type=pkce",
      {
        method: "POST",
        body: JSON.stringify({
          auth_code: authCode,
          code_verifier: codeVerifier,
        }),
      },
    );

    if (
      typeof session.access_token !== "string" ||
      typeof session.refresh_token !== "string"
    ) {
      return res.status(401).json({
        error:
          "Supabase did not return a valid confirmation session.",
      });
    }

    const user = (await supabase(
      "/auth/v1/user",
      { method: "GET" },
      session.access_token,
    )) as AuthUser;

    if (!user.id) {
      return res.status(401).json({
        error:
          "The confirmation session is invalid. Please sign in again.",
      });
    }

    setCustomerCookies(res, session);

    return res.json({
      user,
      authenticated: true,
    });
  } catch (error) {
    return sendError(res, error);
  }
});

// EMAIL CONFIRMATION: SESSION EXCHANGE

router.post("/session/exchange", async (req, res) => {
  try {
    const accessToken =
      typeof req.body?.access_token === "string"
        ? req.body.access_token
        : "";

    const refreshToken =
      typeof req.body?.refresh_token === "string"
        ? req.body.refresh_token
        : "";

    const expiresIn = Number(req.body?.expires_in);

    if (
      !accessToken ||
      accessToken.length > 8192 ||
      !refreshToken ||
      refreshToken.length > 8192
    ) {
      return res.status(400).json({
        error:
          "The confirmation session is incomplete. Please sign in again.",
      });
    }

    const user = (await supabase(
      "/auth/v1/user",
      { method: "GET" },
      accessToken,
    )) as AuthUser;

    if (!user.id) {
      return res.status(401).json({
        error:
          "The confirmation session is invalid. Please sign in again.",
      });
    }

    setCustomerCookies(res, {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: Number.isFinite(expiresIn)
        ? expiresIn
        : 3600,
    });

    return res.json({
      user,
      authenticated: true,
    });
  } catch (error) {
    return sendError(res, error);
  }
});

// LOGIN

router.post("/login", async (req, res) => {
  try {
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    const password =
      typeof req.body?.password === "string"
        ? req.body.password
        : "";

    if (!email || !password) {
      return res.status(400).json({
        error: "Email and password are required.",
      });
    }

    const result = await supabase(
      "/auth/v1/token?grant_type=password",
      {
        method: "POST",
        body: JSON.stringify({ email, password }),
      },
    );

    setCustomerCookies(res, result);

    return res.json({
      user: result.user,
      authenticated: true,
    });
  } catch (error) {
    return sendError(res, error);
  }
});

// REFRESH SESSION

router.post("/refresh", async (req, res) => {
  try {
    const refreshToken =
      typeof req.body?.refresh_token === "string"
        ? req.body.refresh_token
        : cookieValue(req, "oneclick_refresh");

    if (!refreshToken) {
      return res.status(401).json({
        error: "Your session expired. Sign in again.",
      });
    }

    const result = await supabase(
      "/auth/v1/token?grant_type=refresh_token",
      {
        method: "POST",
        body: JSON.stringify({
          refresh_token: refreshToken,
        }),
      },
    );

    setCustomerCookies(res, result);

    return res.json({
      user: result.user,
      authenticated: true,
    });
  } catch (error) {
    return sendError(res, error);
  }
});

// LOGOUT

router.post(
  "/logout",
  requireCustomer,
  async (req: AuthRequest, res) => {
    try {
      await supabase(
        "/auth/v1/logout",
        { method: "POST" },
        req.accessToken,
      );
    } catch (error) {
      clearCustomerCookies(res);
      return sendError(res, error);
    }

    clearCustomerCookies(res);

    return res.json({ success: true });
  },
);

// CURRENT USER

router.get("/me", requireCustomer, (req: AuthRequest, res) => {
  return res.json({ user: req.authUser });
});

// LIST WORKSPACES

router.get(
  "/workspaces",
  requireCustomer,
  async (req: AuthRequest, res) => {
    try {
      const memberships = (await supabase(
        "/rest/v1/business_memberships?select=business_id,role&order=created_at.asc",
        { method: "GET" },
        req.accessToken,
      )) as unknown as Array<{
        business_id: string;
        role: string;
      }>;

      if (!memberships.length) {
        return res.json({ workspaces: [] });
      }

      const ids = memberships
        .map((item) => item.business_id)
        .filter((id) => workspaceIdPattern.test(id));

      if (!ids.length) {
        return res.json({ workspaces: [] });
      }

      const filter = encodeURIComponent(
        `in.(${ids.join(",")})`,
      );

      const businesses = (await supabase(
        `/rest/v1/businesses?select=id,name,slug,status,created_at&id=${filter}&order=created_at.asc`,
        { method: "GET" },
        req.accessToken,
      )) as unknown as Array<Record<string, unknown>>;

      const roles = new Map(
        memberships.map((item) => [
          item.business_id,
          item.role,
        ]),
      );

      return res.json({
        workspaces: businesses.map((business) => ({
          ...business,
          role: roles.get(String(business.id)) || "member",
        })),
      });
    } catch (error) {
      return sendError(res, error);
    }
  },
);

// CREATE WORKSPACE

router.post(
  "/workspaces",
  requireCustomer,
  async (req: AuthRequest, res) => {
    try {
      const name =
        typeof req.body?.name === "string"
          ? req.body.name.trim()
          : "";

      if (name.length < 2 || name.length > 100) {
        return res.status(400).json({
          error:
            "Workspace name must be between 2 and 100 characters.",
        });
      }

      const userId = req.authUser?.id;

      if (!userId) {
        return res.status(401).json({
          error:
            "Your authenticated session is incomplete. Please sign in again.",
        });
      }

      if (!adminConfigured()) {
        return res.status(500).json({
          error:
            "Workspace creation is not configured. Add SUPABASE_SECRET_KEY to the server environment and restart the server.",
        });
      }

      const baseSlug =
        name
          .normalize("NFKD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 48) || "workspace";

      const slug = `${baseSlug}-${randomUUID().slice(0, 8)}`;

      // The user ID is taken from the verified Supabase Auth session.
      // The browser cannot choose or override the workspace owner.
      const created = (await supabaseAdmin(
        "/rest/v1/businesses?select=id,name,slug,status,created_at",
        {
          method: "POST",
          headers: {
            Prefer: "return=representation",
            "Content-Profile": "public",
            "Accept-Profile": "public",
          },
          body: JSON.stringify({
            name,
            slug,
            owner_user_id: userId,
          }),
        },
      )) as unknown as Array<Record<string, unknown>>;

      const workspace = created?.[0];

      if (!workspace) {
        return res.status(502).json({
          error:
            "Workspace creation did not return a record.",
        });
      }

      return res.status(201).json({
        workspace: {
          ...workspace,
          role: "owner",
        },
      });
    } catch (error) {
      console.error("[workspace:create:error]", {
        message:
          error instanceof Error
            ? error.message
            : "Unknown error",
        status:
          typeof error === "object" &&
          error !== null &&
          "status" in error
            ? error.status
            : undefined,
        code:
          typeof error === "object" &&
          error !== null &&
          "code" in error
            ? error.code
            : undefined,
      });

      return sendError(res, error);
    }
  },
);

// WORKSPACE RECORD TYPES

const recordTypes = new Set([
  "missions",
  "content",
  "calendar",
  "campaigns",
  "analytics",
  "reports",
  "approvals",
]);

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// GET WORKSPACE PROFILE

router.get(
  "/workspaces/:workspaceId/profile",
  requireCustomer,
  async (req: AuthRequest, res) => {
    const workspaceId = req.params.workspaceId;

    if (!uuidPattern.test(workspaceId)) {
      return res.status(400).json({
        error: "Invalid workspace ID.",
      });
    }

    try {
      const rows = (await supabase(
        `/rest/v1/workspace_profiles?select=business_id,profile,brand,updated_at&business_id=eq.${workspaceId}`,
        { method: "GET" },
        req.accessToken,
      )) as unknown as Array<Record<string, unknown>>;

      return res.json({
        profile:
          rows[0] || {
            business_id: workspaceId,
            profile: {},
            brand: {},
          },
      });
    } catch (error) {
      return sendError(res, error);
    }
  },
);

// UPDATE WORKSPACE PROFILE

router.put(
  "/workspaces/:workspaceId/profile",
  requireCustomer,
  async (req: AuthRequest, res) => {
    const workspaceId = req.params.workspaceId;

    if (!uuidPattern.test(workspaceId)) {
      return res.status(400).json({
        error: "Invalid workspace ID.",
      });
    }

    const profile = req.body?.profile;
    const brand = req.body?.brand;

    if (
      !profile ||
      typeof profile !== "object" ||
      Array.isArray(profile) ||
      !brand ||
      typeof brand !== "object" ||
      Array.isArray(brand)
    ) {
      return res.status(400).json({
        error: "Both profile and brand must be valid objects.",
      });
    }

    try {
      const rows = (await supabase(
        "/rest/v1/workspace_profiles?on_conflict=business_id&select=business_id,profile,brand,updated_at",
        {
          method: "POST",
          headers: {
            Prefer:
              "resolution=merge-duplicates,return=representation",
          },
          body: JSON.stringify({
            business_id: workspaceId,
            profile,
            brand,
            updated_at: new Date().toISOString(),
          }),
        },
        req.accessToken,
      )) as unknown as Array<Record<string, unknown>>;

      return res.json({ profile: rows[0] });
    } catch (error) {
      return sendError(res, error);
    }
  },
);

// GET WORKSPACE RECORDS

router.get(
  "/workspaces/:workspaceId/records",
  requireCustomer,
  async (req: AuthRequest, res) => {
    const workspaceId = req.params.workspaceId;

    const type =
      typeof req.query.type === "string"
        ? req.query.type
        : "";

    if (!uuidPattern.test(workspaceId)) {
      return res.status(400).json({
        error: "Invalid workspace ID.",
      });
    }

    if (!recordTypes.has(type)) {
      return res.status(400).json({
        error: "A supported record type is required.",
      });
    }

    try {
      const records = await supabase(
        `/rest/v1/workspace_records?select=id,business_id,record_type,payload,created_at,updated_at&business_id=eq.${workspaceId}&record_type=eq.${type}&order=created_at.desc`,
        { method: "GET" },
        req.accessToken,
      );

      return res.json({ records });
    } catch (error) {
      return sendError(res, error);
    }
  },
);

// CREATE WORKSPACE RECORD

router.post(
  "/workspaces/:workspaceId/records",
  requireCustomer,
  async (req: AuthRequest, res) => {
    const workspaceId = req.params.workspaceId;

    const type =
      typeof req.body?.type === "string"
        ? req.body.type
        : "";

    const payload = req.body?.payload;

    if (!uuidPattern.test(workspaceId)) {
      return res.status(400).json({
        error: "Invalid workspace ID.",
      });
    }

    if (!recordTypes.has(type)) {
      return res.status(400).json({
        error: "Unsupported record type.",
      });
    }

    if (
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload)
    ) {
      return res.status(400).json({
        error: "Record payload must be an object.",
      });
    }

    try {
      const rows = (await supabase(
        "/rest/v1/workspace_records?select=id,business_id,record_type,payload,created_at,updated_at",
        {
          method: "POST",
          headers: {
            Prefer: "return=representation",
          },
          body: JSON.stringify({
            business_id: workspaceId,
            record_type: type,
            payload,
          }),
        },
        req.accessToken,
      )) as unknown as Array<Record<string, unknown>>;

      return res.status(201).json({
        record: rows[0],
      });
    } catch (error) {
      return sendError(res, error);
    }
  },
);

// UPDATE WORKSPACE RECORD

router.patch(
  "/workspaces/:workspaceId/records/:recordId",
  requireCustomer,
  async (req: AuthRequest, res) => {
    const { workspaceId, recordId } = req.params;
    const payload = req.body?.payload;

    if (
      !uuidPattern.test(workspaceId) ||
      !uuidPattern.test(recordId)
    ) {
      return res.status(400).json({
        error: "Invalid workspace or record ID.",
      });
    }

    if (
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload)
    ) {
      return res.status(400).json({
        error: "Record payload must be an object.",
      });
    }

    try {
      const rows = (await supabase(
        `/rest/v1/workspace_records?id=eq.${recordId}&business_id=eq.${workspaceId}&select=id,business_id,record_type,payload,created_at,updated_at`,
        {
          method: "PATCH",
          headers: {
            Prefer: "return=representation",
          },
          body: JSON.stringify({
            payload,
            updated_at: new Date().toISOString(),
          }),
        },
        req.accessToken,
      )) as unknown as Array<Record<string, unknown>>;

      if (!rows.length) {
        return res.status(404).json({
          error: "Record not found or access denied.",
        });
      }

      return res.json({ record: rows[0] });
    } catch (error) {
      return sendError(res, error);
    }
  },
);

// DELETE WORKSPACE RECORD

router.delete(
  "/workspaces/:workspaceId/records/:recordId",
  requireCustomer,
  async (req: AuthRequest, res) => {
    const { workspaceId, recordId } = req.params;

    if (
      !uuidPattern.test(workspaceId) ||
      !uuidPattern.test(recordId)
    ) {
      return res.status(400).json({
        error: "Invalid workspace or record ID.",
      });
    }

    try {
      const rows = (await supabase(
        `/rest/v1/workspace_records?id=eq.${recordId}&business_id=eq.${workspaceId}&select=id`,
        {
          method: "DELETE",
          headers: {
            Prefer: "return=representation",
          },
        },
        req.accessToken,
      )) as unknown as Array<Record<string, unknown>>;

      if (!rows.length) {
        return res.status(404).json({
          error: "Record not found or access denied.",
        });
      }

      return res.json({ success: true });
    } catch (error) {
      return sendError(res, error);
    }
  },
);

export default router;