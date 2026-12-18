import { Router, type Response } from "express";

type AuditWriter = (action: string, detail: string) => Promise<void>;
type JsonObject = Record<string, unknown>;

const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
const supabaseSecret =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

function configured() {
  return Boolean(supabaseUrl && supabaseSecret);
}

async function db<T = unknown>(path: string, init: RequestInit = {}): Promise<{ data: T; count: number | null }> {
  if (!configured()) throw Object.assign(new Error("Supabase server secret is not configured. Set SUPABASE_SECRET_KEY on the server."), { status: 503 });
  const headers = new Headers(init.headers);
  headers.set("apikey", supabaseSecret!);
  headers.set("Authorization", `Bearer ${supabaseSecret!}`);
  headers.set("Content-Type", "application/json");
  const response = await fetch(`${supabaseUrl}${path}`, { ...init, headers });
  const raw = await response.text();
  let data: unknown = null;
  if (raw) {
    try { data = JSON.parse(raw); } catch { data = raw; }
  }
  if (!response.ok) {
    const body = data && typeof data === "object" ? data as JsonObject : {};
    throw Object.assign(new Error(String(body.message || body.msg || body.error || "Supabase request failed.")), { status: response.status });
  }
  const range = response.headers.get("content-range");
  const total = range?.split("/")[1];
  return { data: data as T, count: total && total !== "*" ? Number(total) : null };
}

function inList(ids: string[]) {
  return `in.(${ids.join(",")})`;
}
function rows<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}
function sendError(res: Response, error: unknown) {
  const status = typeof error === "object" && error !== null && "status" in error && typeof error.status === "number" ? error.status : 500;
  return res.status(status).json({ error: error instanceof Error ? error.message : "Admin data request failed." });
}
function number(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}
function sum(items: JsonObject[], field: string) {
  return items.reduce((total, item) => total + number(item[field]), 0);
}

export type PlatformControls = {
  maintenanceMode: boolean;
  featureFlags: Record<string, boolean>;
};
let controlsCache: { expiresAt: number; value: PlatformControls } | null = null;
const defaultControls: PlatformControls = {
  maintenanceMode: false,
  featureFlags: { customer_signup: true, ai_generation: true, publishing: false, checkout: false },
};
export async function getPlatformControls(): Promise<PlatformControls> {
  if (controlsCache && controlsCache.expiresAt > Date.now()) return controlsCache.value;
  if (!configured()) return defaultControls;
  try {
    const result = await db<JsonObject[]>("/rest/v1/platform_settings?select=id,value&id=in.(maintenance_mode,feature_flags)");
    const settings = rows<JsonObject>(result.data);
    const maintenance = settings.find((x) => x.id === "maintenance_mode")?.value;
    const flags = settings.find((x) => x.id === "feature_flags")?.value;
    const value: PlatformControls = {
      maintenanceMode: Boolean(maintenance && typeof maintenance === "object" && (maintenance as JsonObject).enabled),
      featureFlags: {
        ...defaultControls.featureFlags,
        ...(flags && typeof flags === "object" ? flags as Record<string, boolean> : {}),
      },
    };
    controlsCache = { expiresAt: Date.now() + 5000, value };
    return value;
  } catch {
    return defaultControls;
  }
}

export function createAdminPlatformRouter(audit: AuditWriter) {
  const router = Router();

  router.get("/platform/status", (_req, res) => res.json({
    supabaseAdminConfigured: configured(),
    source: configured() ? "supabase" : "not_configured",
    paymentCollectionEnabled: false,
    publishingRequiresApproval: true,
  }));

  router.get("/platform/overview", async (_req, res) => {
    try {
      if (!configured()) return res.json({ configured: false, source: "not_connected" });
      const [metricsResult, memberships, invoices, jobs, approvals, publishing] = await Promise.all([
        db<JsonObject>("/rest/v1/rpc/admin_metrics", { method: "POST", body: "{}" }),
        db<unknown[]>("/rest/v1/business_memberships?select=id&limit=1", { headers: { Prefer: "count=exact" } }),
        db<unknown[]>("/rest/v1/invoices?select=id&limit=1", { headers: { Prefer: "count=exact" } }),
        db<unknown[]>("/rest/v1/ai_jobs?select=id&limit=1", { headers: { Prefer: "count=exact" } }),
        db<unknown[]>("/rest/v1/approval_requests?select=id&status=eq.pending&limit=1", { headers: { Prefer: "count=exact" } }),
        db<unknown[]>("/rest/v1/publishing_jobs?select=id&limit=1", { headers: { Prefer: "count=exact" } }),
      ]);
      const metrics = metricsResult.data as JsonObject;
      return res.json({
        configured: true, source: "supabase",
        customers: number(metrics.customers),
        memberships: memberships.count ?? null,
        activeSubscriptions: number(metrics.activeSubscriptions),
        subscriptions: null,
        payments: { count: null, succeededTnd: number(metrics.revenueTnd), refundedTnd: null },
        mrrTnd: number(metrics.mrrTnd),
        invoices: invoices.count ?? null,
        aiJobs: jobs.count ?? null,
        pendingApprovals: approvals.count ?? null,
        publishingJobs: publishing.count ?? null,
        updatedAt: new Date().toISOString(),
      });
    } catch (error) { return sendError(res, error); }
  });

  const planLabels: Record<string, string> = { starter: "Basic", growth: "Pro", pro: "Ultra" };
  router.get("/platform/plans", async (_req, res) => {
    try {
      if (!configured()) return res.json({ configured: false, plans: [] });
      const result = await db<JsonObject[]>("/rest/v1/subscription_plans?select=id,name,monthly_price_tnd,annual_price_tnd,active,entitlements&order=id.asc");
      const plans = rows<JsonObject>(result.data).map((p) => {
        const entitlements = (p.entitlements && typeof p.entitlements === "object" ? p.entitlements : {}) as JsonObject;
        return {
          id: p.id === "starter" ? "basic" : p.id === "growth" ? "pro" : p.id === "pro" ? "ultra" : String(p.id),
          databaseId: p.id,
          name: planLabels[String(p.id)] || p.name,
          priceTnd: p.monthly_price_tnd === null ? null : number(p.monthly_price_tnd),
          annualPriceTnd: p.annual_price_tnd === null ? null : number(p.annual_price_tnd),
          active: Boolean(p.active),
          limits: {
            contentDrafts: number(entitlements.content_drafts_monthly),
            socialAccounts: number(entitlements.social_accounts),
            scheduledPosts: number(entitlements.scheduled_posts),
            posts: number(entitlements.posts_monthly),
            videoSeconds: number(entitlements.video_seconds_monthly),
          },
          features: Object.entries(entitlements).filter(([, v]) => v === true).map(([k]) => k),
          entitlements,
        };
      }).sort((a, b) => ["basic", "pro", "ultra"].indexOf(String(a.id)) - ["basic", "pro", "ultra"].indexOf(String(b.id)));
      return res.json({ configured: true, plans });
    } catch (error) { return sendError(res, error); }
  });

  router.put("/platform/plans", async (req, res) => {
    try {
      if (!configured()) return res.status(503).json({ error: "Supabase admin access is not configured." });
      const incoming = req.body?.plans;
      if (!Array.isArray(incoming) || incoming.length !== 3) return res.status(400).json({ error: "Exactly three subscription plans are required." });
      const mapping: Record<string, string> = { basic: "starter", pro: "growth", ultra: "pro" };
      const submittedIds = new Set(incoming.map((plan: JsonObject) => String(plan?.id)));
      if (submittedIds.size !== 3 || !["basic", "pro", "ultra"].every((id) => submittedIds.has(id))) {
        return res.status(400).json({ error: "Basic, Pro and Ultra must each appear exactly once." });
      }
      for (const plan of incoming) {
        if (!mapping[String(plan?.id)] || typeof plan.active !== "boolean" ||
          (plan.priceTnd !== null && (!Number.isFinite(plan.priceTnd) || plan.priceTnd < 0)) ||
          (plan.annualPriceTnd !== null && plan.annualPriceTnd !== undefined && (!Number.isFinite(plan.annualPriceTnd) || plan.annualPriceTnd < 0)) ||
          !plan.limits || typeof plan.limits !== "object") {
          return res.status(400).json({ error: "Invalid plan configuration." });
        }
        for (const value of Object.values(plan.limits as JsonObject)) {
          if (value !== undefined && (!Number.isInteger(value) || number(value) < 0)) return res.status(400).json({ error: "Plan limits must be non-negative integers." });
        }
      }
      const existing = rows<JsonObject>((await db<JsonObject[]>("/rest/v1/subscription_plans?select=id,annual_price_tnd,entitlements")).data);
      for (const plan of incoming) {
        const dbId = mapping[String(plan.id)];
        const previous = existing.find((p) => p.id === dbId);
        if (!previous) return res.status(409).json({ error: `Database plan ${dbId} is missing. No plan changes were saved.` });
        const entitlements = { ...((previous.entitlements && typeof previous.entitlements === "object" ? previous.entitlements : {}) as JsonObject) };
        const limits = plan.limits as JsonObject;
        entitlements.content_drafts_monthly = number(limits.contentDrafts);
        entitlements.social_accounts = number(limits.socialAccounts);
        entitlements.scheduled_posts = number(limits.scheduledPosts);
        entitlements.posts_monthly = number(limits.posts);
        entitlements.video_seconds_monthly = number(limits.videoSeconds);
        const patch = {
          name: planLabels[dbId],
          monthly_price_tnd: plan.priceTnd,
          annual_price_tnd: plan.annualPriceTnd === undefined ? previous.annual_price_tnd : plan.annualPriceTnd,
          active: plan.active,
          entitlements,
        };
        await db<JsonObject[]>(`/rest/v1/subscription_plans?id=eq.${dbId}`, {
          method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(patch),
        });
      }
      await audit("plans.database.updated", "Subscription plan prices, status and quotas updated in Supabase");
      const saved = await db<JsonObject[]>("/rest/v1/subscription_plans?select=id,name,monthly_price_tnd,annual_price_tnd,active,entitlements&order=id.asc");
      return res.json({ success: true, configured: true, plans: rows<JsonObject>(saved.data) });
    } catch (error) { return sendError(res, error); }
  });

  router.get("/platform/customers", async (req, res) => {
    try {
      if (!configured()) return res.json({ configured: false, customers: [] });
      const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 50));
      const offset = Math.max(0, Number(req.query.offset) || 0);
      const businessResult = await db<JsonObject[]>(`/rest/v1/businesses?select=id,name,slug,status,owner_user_id,created_at,updated_at&order=created_at.desc&limit=${limit}&offset=${offset}`, { headers: { Prefer: "count=exact" } });
      const businesses = rows<JsonObject>(businessResult.data);
      const ids = businesses.map((b) => String(b.id)).filter(Boolean);
      if (!ids.length) return res.json({ configured: true, customers: [], total: businessResult.count ?? 0 });
      const [membershipsResult, subscriptionsResult, authResult] = await Promise.all([
        db<JsonObject[]>(`/rest/v1/business_memberships?select=business_id,user_id,role,created_at&business_id=${inList(ids)}`),
        db<JsonObject[]>(`/rest/v1/subscriptions?select=id,business_id,plan_id,billing_interval,status,current_period_start,current_period_end,cancel_at_period_end,created_at&business_id=${inList(ids)}&order=created_at.desc`),
        db<JsonObject>("/auth/v1/admin/users?page=1&per_page=1000").catch(() => ({ data: {} as JsonObject, count: null })),
      ]);
      const members = rows<JsonObject>(membershipsResult.data);
      const subscriptions = rows<JsonObject>(subscriptionsResult.data);
      const authPayload = authResult.data as JsonObject;
      const authUsers = rows<JsonObject>(authPayload.users);
      const emails = new Map(authUsers.map((u) => [String(u.id), String(u.email || "")]));
      const customers = businesses.map((business) => {
        const businessId = String(business.id);
        const businessMembers = members.filter((m) => m.business_id === businessId);
        const ownerId = String(business.owner_user_id || "");
        return {
          ...business,
          owner_email: emails.get(ownerId) || null,
          member_count: businessMembers.length,
          memberships: businessMembers.map((m) => ({ user_id: m.user_id, email: emails.get(String(m.user_id)) || null, role: m.role, created_at: m.created_at })),
          subscription: subscriptions.find((s) => s.business_id === businessId) || null,
        };
      });
      return res.json({ configured: true, customers, total: businessResult.count ?? customers.length, offset, limit });
    } catch (error) { return sendError(res, error); }
  });

  router.patch("/platform/customers/:id/status", async (req, res) => {
    try {
      const id = req.params.id;
      if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: "Invalid business ID." });
      const status = req.body?.status;
      if (!["active", "suspended", "closed"].includes(status)) return res.status(400).json({ error: "Status must be active, suspended or closed." });
      const result = await db<JsonObject[]>(`/rest/v1/businesses?id=eq.${encodeURIComponent(id)}&select=id,name,status`, {
        method: "PATCH", headers: { Prefer: "return=representation" },
        body: JSON.stringify({ status, updated_at: new Date().toISOString() }),
      });
      const updated = rows<JsonObject>(result.data)[0];
      if (!updated) return res.status(404).json({ error: "Business not found." });
      await audit("customer.status.updated", `Business ${id} status changed to ${status}`);
      return res.json({ success: true, business: updated });
    } catch (error) { return sendError(res, error); }
  });

  router.get("/platform/finance", async (_req, res) => {
    try {
      if (!configured()) return res.json({ configured: false });
      const [payments, invoices, expenses, subscriptions, plans, usage, platformMetrics] = await Promise.all([
        db<JsonObject[]>("/rest/v1/payments?select=id,business_id,subscription_id,amount_tnd,currency,status,provider,provider_reference,paid_at,created_at&order=created_at.desc&limit=500"),
        db<JsonObject[]>("/rest/v1/invoices?select=id,business_id,invoice_number,status,subtotal_tnd,tax_tnd,total_tnd,issued_at,due_at,paid_at&order=issued_at.desc&limit=500"),
        db<JsonObject[]>("/rest/v1/expenses?select=id,business_id,category,description,amount_tnd,expense_date,created_at&order=expense_date.desc&limit=500"),
        db<JsonObject[]>("/rest/v1/subscriptions?select=id,business_id,plan_id,billing_interval,status,current_period_end,cancel_at_period_end,created_at&order=created_at.desc&limit=500"),
        db<JsonObject[]>("/rest/v1/subscription_plans?select=id,name,monthly_price_tnd,annual_price_tnd,active,entitlements"),
        db<JsonObject[]>("/rest/v1/ai_usage_ledger?select=id,provider,model,provider_cost_tnd,provider_cost_usd,fx_rate_tnd_per_usd,settlement_status,created_at&order=created_at.desc&limit=1000"),
        db<JsonObject>("/rest/v1/rpc/admin_metrics", { method: "POST", body: "{}" }),
      ]);
      const p = rows<JsonObject>(payments.data), e = rows<JsonObject>(expenses.data), u = rows<JsonObject>(usage.data);
      const refunded = p.filter((x) => x.status === "refunded");
      const settledUsage = u.filter((x) => x.settlement_status === "settled");
      const estimatedUsage = u.filter((x) => x.settlement_status === "estimated");
      const planRows = rows<JsonObject>(plans.data);
      return res.json({
        configured: true,
        actual: { collectedTnd: number((platformMetrics.data as JsonObject).revenueTnd), refundedTnd: sum(refunded, "amount_tnd"), expensesTnd: sum(e, "amount_tnd"), settledAiCostTnd: sum(settledUsage, "provider_cost_tnd"), mrrTnd: number((platformMetrics.data as JsonObject).mrrTnd) },
        estimates: { aiCostTnd: sum(estimatedUsage, "provider_cost_tnd") },
        payments: p, invoices: rows<JsonObject>(invoices.data), expenses: e, subscriptions: rows<JsonObject>(subscriptions.data), plans: planRows,
      });
    } catch (error) { return sendError(res, error); }
  });


  router.post("/platform/expenses", async (req, res) => {
    try {
      const category = String(req.body?.category || "");
      const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
      const amount = Number(req.body?.amount_tnd);
      const expenseDate = typeof req.body?.expense_date === "string" ? req.body.expense_date : new Date().toISOString().slice(0, 10);
      const allowed = ["ai_text", "image_generation", "video_generation", "hosting", "database", "payment_fees", "other"];
      if (!allowed.includes(category)) return res.status(400).json({ error: "Choose a valid expense category." });
      if (description.length < 2 || description.length > 240) return res.status(400).json({ error: "Expense description must be between 2 and 240 characters." });
      if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: "Expense amount must be greater than zero." });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) return res.status(400).json({ error: "Expense date must use YYYY-MM-DD." });
      const result = await db<JsonObject[]>("/rest/v1/expenses?select=id,category,description,amount_tnd,expense_date,created_at", {
        method: "POST", headers: { Prefer: "return=representation" },
        body: JSON.stringify({ category, description, amount_tnd: amount, expense_date: expenseDate, business_id: null }),
      });
      const expense = rows<JsonObject>(result.data)[0] || null;
      await audit("finance.expense.created", `Recorded ${amount.toFixed(3)} TND expense: ${description}`);
      return res.status(201).json({ success: true, expense });
    } catch (error) { return sendError(res, error); }
  });

  router.get("/platform/operations", async (_req, res) => {
    try {
      if (!configured()) return res.json({ configured: false });
      const [jobs, approvals, publishing, assets, usage] = await Promise.all([
        db<JsonObject[]>("/rest/v1/ai_jobs?select=id,business_id,job_type,status,provider,model,estimated_cost_tnd,actual_cost_tnd,error_code,error_message,created_at,started_at,completed_at&order=created_at.desc&limit=100"),
        db<JsonObject[]>("/rest/v1/approval_requests?select=id,business_id,subject_type,action_type,status,requested_payload,decision_note,requested_at,decided_at,expires_at&order=requested_at.desc&limit=100"),
        db<JsonObject[]>("/rest/v1/publishing_jobs?select=id,business_id,approval_request_id,channel,status,scheduled_at,published_at,external_reference,error_message,created_at&order=created_at.desc&limit=100"),
        db<JsonObject[]>("/rest/v1/generated_assets?select=id,business_id,asset_type,storage_bucket,storage_path,mime_type,file_size_bytes,provider,model,created_at&order=created_at.desc&limit=100"),
        db<JsonObject[]>("/rest/v1/ai_usage_ledger?select=id,business_id,provider,model,unit,quantity,provider_cost_tnd,customer_credits,settlement_status,created_at&order=created_at.desc&limit=100"),
      ]);
      return res.json({ configured: true, jobs: rows<JsonObject>(jobs.data), approvals: rows<JsonObject>(approvals.data), publishing: rows<JsonObject>(publishing.data), assets: rows<JsonObject>(assets.data), usage: rows<JsonObject>(usage.data) });
    } catch (error) { return sendError(res, error); }
  });

  router.get("/platform/analytics", async (_req, res) => {
    try {
      if (!configured()) return res.json({ configured: false });
      const [usage, jobs, payments, expenses] = await Promise.all([
        db<JsonObject[]>("/rest/v1/usage_events?select=event_type,quantity,estimated_cost_tnd,created_at&order=created_at.desc&limit=5000"),
        db<JsonObject[]>("/rest/v1/ai_jobs?select=job_type,status,estimated_cost_tnd,actual_cost_tnd,created_at,completed_at&order=created_at.desc&limit=5000"),
        db<JsonObject[]>("/rest/v1/payments?select=amount_tnd,status,created_at&order=created_at.desc&limit=5000"),
        db<JsonObject[]>("/rest/v1/expenses?select=category,amount_tnd,expense_date&order=expense_date.desc&limit=5000"),
      ]);
      const eventRows = rows<JsonObject>(usage.data), jobRows = rows<JsonObject>(jobs.data), paymentRows = rows<JsonObject>(payments.data), expenseRows = rows<JsonObject>(expenses.data);
      const byType = new Map<string, { events: number; quantity: number; estimatedCostTnd: number }>();
      for (const item of eventRows) {
        const key = String(item.event_type || "unknown");
        const entry = byType.get(key) || { events: 0, quantity: 0, estimatedCostTnd: 0 };
        entry.events += 1; entry.quantity += number(item.quantity); entry.estimatedCostTnd += number(item.estimated_cost_tnd); byType.set(key, entry);
      }
      const byJob = new Map<string, number>();
      for (const item of jobRows) byJob.set(String(item.job_type || "unknown"), (byJob.get(String(item.job_type || "unknown")) || 0) + 1);
      return res.json({
        configured: true,
        totals: {
          usageEvents: eventRows.length, aiJobs: jobRows.length,
          succeededJobs: jobRows.filter((j) => j.status === "succeeded").length,
          failedJobs: jobRows.filter((j) => j.status === "failed").length,
          successfulPaymentsTnd: sum(paymentRows.filter((p) => p.status === "succeeded"), "amount_tnd"),
          recordedExpensesTnd: sum(expenseRows, "amount_tnd"),
          estimatedUsageCostTnd: sum(eventRows, "estimated_cost_tnd"),
          estimatedJobCostTnd: sum(jobRows, "estimated_cost_tnd"),
          actualJobCostTnd: sum(jobRows, "actual_cost_tnd"),
        },
        usageByType: [...byType.entries()].map(([eventType, value]) => ({ eventType, ...value })),
        jobsByType: [...byJob.entries()].map(([jobType, count]) => ({ jobType, count })),
      });
    } catch (error) { return sendError(res, error); }
  });

  router.get("/platform/settings", async (_req, res) => {
    try {
      if (!configured()) return res.json({ configured: false, settings: [] });
      const result = await db<JsonObject[]>("/rest/v1/platform_settings?select=id,value,updated_at&order=id.asc");
      return res.json({ configured: true, settings: rows<JsonObject>(result.data) });
    } catch (error) { return sendError(res, error); }
  });

  router.put("/platform/settings/:id", async (req, res) => {
    try {
      const id = String(req.params.id || "").trim();
      if (!/^[a-z0-9_.-]{2,80}$/i.test(id)) return res.status(400).json({ error: "Invalid setting key." });
      const value = req.body?.value;
      if (!value || typeof value !== "object" || Array.isArray(value)) return res.status(400).json({ error: "Setting value must be a JSON object." });
      if (id === "maintenance_mode" && typeof (value as JsonObject).enabled !== "boolean") {
        return res.status(400).json({ error: "maintenance_mode.enabled must be a boolean." });
      }
      if (id === "feature_flags") {
        const flags = value as JsonObject;
        if (Object.values(flags).some((flag) => typeof flag !== "boolean")) return res.status(400).json({ error: "Every feature flag must be a boolean." });
        if (flags.checkout === true || flags.publishing === true) return res.status(409).json({ error: "Checkout and publishing remain disabled until their integrations are implemented and verified." });
      }
      const result = await db<JsonObject[]>(`/rest/v1/platform_settings?on_conflict=id&select=id,value,updated_at`, {
        method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify({ id, value, updated_at: new Date().toISOString() }),
      });
      controlsCache = null;
      await audit("platform.setting.updated", `Platform setting ${id} updated`);
      return res.json({ success: true, setting: rows<JsonObject>(result.data)[0] || null });
    } catch (error) { return sendError(res, error); }
  });

  return router;
}
