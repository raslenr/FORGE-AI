import "dotenv/config";
import express from "express";
import cors from "cors";
import OpenAI from "openai";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { generateAndSaveCreative, getSignedGeneratedAssetUrl, type GeneratedAsset } from "./creative";
import * as store from "./store";
import { reserveAiJob, finishAiJob } from "./ai-jobs";
import adminRouter from "./admin";
import accountRouter, { requireWorkspace } from "./auth";

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors({ origin: ["http://localhost:3000", "http://127.0.0.1:3000"] }));
app.use(express.json({ limit: "1mb" }));
app.use("/api/admin", adminRouter);
app.use("/api/account", accountRouter);

app.use("/api", (req, res, next) => {
  if (req.originalUrl.startsWith("/api/account") || req.originalUrl.startsWith("/api/admin") || req.originalUrl.startsWith("/api/health")) return next();
  return requireWorkspace(req, res, next);
});

if (process.env.NODE_ENV !== "production") {
  app.use("/generated-assets", express.static(path.resolve("generated-assets")));
}
app.get("/api/assets/:id", async (req, res) => {
  try {
    const url = await getSignedGeneratedAssetUrl(req.params.id);
    if (!url) return res.status(404).json({ error: "Asset not found in this workspace." });
    return res.redirect(302, url);
  } catch (error) {
    return res.status(502).json({ error: error instanceof Error ? error.message : "Asset URL could not be created." });
  }
});

const apiKey = process.env.API_KEY;
const baseURL = process.env.API_BASE_URL;
const model = process.env.AI_MODEL || "auto:fast";

const ai = apiKey && baseURL
  ? new OpenAI({ apiKey, baseURL, timeout: 120000, maxRetries: 1 })
  : null;

async function askAI(
  system: string,
  user: string,
  options: { quotaKey?: "posts" | "video_seconds"; quotaQuantity?: number; idempotencyKey?: string } = {},
): Promise<string> {
  if (!ai) throw new Error("AI is not configured. Check the server .env file.");
  const job = await reserveAiJob({
    jobType: "text",
    quotaKey: options.quotaKey,
    quotaQuantity: options.quotaQuantity,
    idempotencyKey: options.idempotencyKey,
    provider: "openai-compatible",
    model,
    requestPayload: { task: options.quotaKey === "posts" ? "content-draft" : "agent-or-text" },
  });
  if (job?.status === "succeeded") {
    const cached = job.resultPayload.content;
    if (typeof cached === "string") return cached;
    throw new Error("The previous idempotent AI job completed without a cached response.");
  }
  if (job && !job.claimed) throw new Error(`This AI request already has a job in state: ${job.status}.`);
  const jobId = job?.id || null;
  try {
    const response = await ai.chat.completions.create({
      model,
      temperature: 0.7,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    });
    const output = response.choices[0]?.message?.content?.trim() || "No response was returned.";
    await finishAiJob(jobId, true, { outputQuantity: options.quotaKey === "posts" ? (options.quotaQuantity || 1) : 0, resultPayload: { content: output, outputCharacters: output.length }, model });
    return output;
  } catch (error) {
    await finishAiJob(jobId, false, { model }).catch((settlementError) => console.error("AI job failure settlement failed:", settlementError));
    throw error;
  }
}

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "1click",
    aiConfigured: Boolean(ai),
    model,
    agents: 8,
    storageBackend: store.getStorageBackend(),
    aiJobAccounting: Boolean(process.env.SUPABASE_URL && (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)),
  });
});

app.get("/api/business", async (_req, res) => res.json({ business: await store.getBusiness() }));
app.put("/api/business", async (req, res) => {
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({ error: "A valid business profile is required." });
  }
  return res.json({ success: true, business: await store.saveBusiness(body) });
});

app.get("/api/brand", async (_req, res) => res.json({ brand: await store.getBrand() }));
app.put("/api/brand", async (req, res) => {
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({ error: "A valid brand profile is required." });
  }
  return res.json({ success: true, brand: await store.saveBrand(body) });
});

const registerCrud = (
  route: string,
  key: "content" | "calendar" | "campaigns" | "analytics" | "reports" | "approvals"
) => {
  app.get(`/api/${route}`, async (_req, res) => res.json({ items: await store.list(key) }));
  app.get(`/api/${route}/:id`, async (req, res) => {
    const item = await store.getById(key, req.params.id);
    if (!item) return res.status(404).json({ error: "Item not found." });
    return res.json({ item });
  });
  app.post(`/api/${route}`, async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "A valid item is required." });
    }
    const item = await store.create(key, body);
    return res.status(201).json({ success: true, item });
  });
  app.put(`/api/${route}/:id`, async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "A valid item is required." });
    }
    const item = await store.update(key, req.params.id, body);
    if (!item) return res.status(404).json({ error: "Item not found." });
    return res.json({ success: true, item });
  });
  app.delete(`/api/${route}/:id`, async (req, res) => {
    const deleted = await store.remove(key, req.params.id);
    if (!deleted) return res.status(404).json({ error: "Item not found." });
    return res.json({ success: true });
  });
};

registerCrud("content", "content");
registerCrud("calendar", "calendar");
registerCrud("campaigns", "campaigns");
registerCrud("analytics", "analytics");
registerCrud("reports", "reports");
registerCrud("approvals", "approvals");

app.get("/api/missions", async (_req, res) => res.json({ missions: await store.list("missions") }));
app.get("/api/missions/:id", async (req, res) => {
  const mission = await store.getById("missions", req.params.id);
  if (!mission) return res.status(404).json({ error: "Mission not found." });
  return res.json({ mission });
});


app.post("/api/test-ai", async (_req, res) => {
  try {
    const answer = await askAI(
      "You are FORGE AI. Reply briefly and clearly.",
      "Confirm that the FORGE AI backend is connected and ready."
    );
    res.json({ success: true, answer });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "AI request failed",
    });

  }
});

app.post("/api/content/generate", async (req, res) => {
const body = req.body || {};
const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
if (prompt.length < 10) {
  return res.status(400).json({ error: "A content brief of at least 10 characters is required." });
}
if (!ai) {
  return res.status(503).json({ error: "AI is not configured. Check your server .env settings." });
}
const brand = await store.getBrand();
const business = await store.getBusiness();
const system = `You are FORGE AI's content specialist. Create high-quality, actionable ${body.contentType || "marketing"} content. Use the supplied brand context and never invent products, prices, customers or performance claims. Respond in ${body.language || "English"}.`;
const user = `BUSINESS: ${JSON.stringify(business)}\nBRAND: ${JSON.stringify(brand)}\nPLATFORM: ${body.platform || "General"}\nTONE: ${body.tone || "Professional"}\nAUDIENCE: ${body.audience || "Not specified"}\nOBJECTIVE: ${body.objective || "Not specified"}\nLENGTH: ${body.length || "Medium"}\nBRIEF: ${prompt}`;
try {
  const content = await askAI(system, user, { quotaKey: "posts", quotaQuantity: 1, idempotencyKey: req.header("idempotency-key") || randomUUID() });
  return res.json({ success: true, content });
} catch (error) {
  return res.status(502).json({ error: error instanceof Error ? error.message : "Content generation failed." });
}
    });

const specialists = [
  {
    id: "market-intelligence",
    name: "Market Intelligence",
    role: "Research the target market, customer needs, competitors, positioning and opportunities. Separate evidence from assumptions.",
  },
  {
    id: "brand-strategist",
    name: "Brand Strategist",
    role: "Develop brand positioning, personality, value proposition, messaging, tone of voice and identity direction.",
  },
  {
    id: "social-media",
    name: "Social Media Director",
    role: "Create a practical social media strategy, platform priorities, content calendar, captions and short-form video concepts.",
  },
  {
    id: "creative-director",
    name: "Creative Director",
    role: "Develop original campaign concepts, creative briefs, visual directions, advertising concepts and video scripts.",
  },
  {
    id: "seo-content",
    name: "SEO & Content Specialist",
    role: "Create an SEO and content strategy, keyword themes, website improvements, local SEO ideas and optimized content.",
  },
  {
    id: "performance-marketing",
    name: "Performance Marketing Specialist",
    role: "Design advertising strategy, campaign structure, audiences, budget allocation, ad copy and measurable KPIs. Never claim campaigns were launched.",
  },
];

app.post("/api/creative/generate", async (req, res) => {
  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  const requestedSize = req.body?.size;
  const allowedSizes = ["1024x1024", "1536x1024", "1024x1536"];
  const size = allowedSizes.includes(requestedSize) ? requestedSize : "1024x1024";
  const category = typeof req.body?.category === "string"
    ? req.body.category.trim().slice(0, 80)
    : "custom";

  if (prompt.length < 20 || prompt.length > 3000) {
    return res.status(400).json({
      error: "Your creative brief must contain between 20 and 3000 characters.",
    });
  }

  if (!ai) {
    return res.status(503).json({
      error: "AI is not configured. Check your server .env settings.",
    });
  }

  try {
    const asset = await generateAndSaveCreative(ai, prompt, category, size);
    return res.json({ success: true, asset });
  } catch (error) {
    console.error("Creative image generation failed:", error);
    return res.status(502).json({
      error: error instanceof Error ? error.message : "Image generation failed.",
    });
  }
});
app.post("/api/missions/stream", async (req, res) => {
  const { businessName, industry, location, audience, language, objective, budget, website } = req.body || {};

  if (!businessName || !industry || !objective) {
    return res.status(400).json({
      error: "Business name, industry and objective are required.",
    });
  }

  if (!ai) {
    return res.status(503).json({
      error: "AI is not configured. Check your server .env settings.",
    });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  let disconnected = false;
  res.on("close", () => {
    if (!res.writableEnded) disconnected = true;
  });

  const send = (event: string, data: unknown) => {
    if (!disconnected && !res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  const missionId = randomUUID();
  await store.create("missions", {
    id: missionId,
    businessName,
    industry,
    location: location || "",
    audience: audience || "",
    objective,
    language: language || "English",
    budget: budget || "",
    website: website || "",
    status: "running",
    assignments: [],
  });

  const missionDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Tunis",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const persistedBusiness = await store.getBusiness();
  const persistedBrand = await store.getBrand();

  const context = {
    missionDate,
    businessName,
    industry,
    location: location || "Not specified",
    audience: audience || "Not specified",
    language: language || "English",
    objective,
    budget: budget || "Not specified",
    website: website || "Not provided",
    persistedBusiness,
    persistedBrand,
  };

  const contextText = JSON.stringify(context, null, 2);
  const outputs: Array<{ agent: string; name: string; output: string }> = [];
  const assets: GeneratedAsset[] = [];
  const assignments = [
    { agentId: "cmo", name: "Chief Marketing Officer", status: "pending", startedAt: null as string | null, completedAt: null as string | null, inputContext: contextText, output: "", error: null as string | null, revisionHistory: [] as unknown[] },
    ...specialists.map((specialist) => ({ agentId: specialist.id, name: specialist.name, status: "pending", startedAt: null as string | null, completedAt: null as string | null, inputContext: contextText, output: "", error: null as string | null, revisionHistory: [] as unknown[] })),
    { agentId: "auditor", name: "Growth Analyst & Auditor", status: "pending", startedAt: null as string | null, completedAt: null as string | null, inputContext: contextText, output: "", error: null as string | null, revisionHistory: [] as unknown[] },
  ];
  const updateAssignment = (agentId: string, changes: Partial<(typeof assignments)[number]>) => {
    const assignment = assignments.find((item) => item.agentId === agentId);
    if (assignment) Object.assign(assignment, changes);
  };
  await store.update("missions", missionId, { assignments });

  try {
    send("mission_started", {
      missionId,
      businessName,
      message: "FORGE has started your marketing mission.",
      totalAgents: 8,
    });

    send("agent_started", { id: "cmo", name: "Chief Marketing Officer" });
    updateAssignment("cmo", { status: "working", startedAt: new Date().toISOString() });
    await store.update("missions", missionId, { assignments });

    const plan = await askAI(
      `You are the Chief Marketing Officer of FORGE AI, an expert global digital marketing department.
The authoritative mission date is ${context.missionDate}. Create a focused, realistic mission brief. Define priorities, target customers, strategic direction and proposed KPIs. The only specialists available for assignment are: ${specialists.map((specialist) => specialist.name).join(", ")}. Assign work using these exact names only. Do not invent, rename, merge or substitute specialist roles. Give each specialist a clear, relevant responsibility. STRICT FACT RULES: use only facts supplied in the business context; never invent business facilities, products, prices, offers, history, customer data, competitors, research, statistics or analytics. Explicitly label assumptions and hypotheses. Treat all promotions, discounts and spending as proposals requiring owner approval. KPI targets are proposed targets, never actual results. Respond in ${context.language}.`,
      `BUSINESS CONTEXT:\n${contextText}\n\nMISSION:\n${objective}\n\nCreate the department's strategic brief.`
    );

    outputs.push({ agent: "cmo", name: "Chief Marketing Officer", output: plan });
    updateAssignment("cmo", { status: "completed", completedAt: new Date().toISOString(), output: plan });
    await store.update("missions", missionId, { assignments });
    send("agent_completed", { id: "cmo", name: "Chief Marketing Officer", output: plan });

    for (const specialist of specialists) {
      if (disconnected) return;

      send("agent_started", { id: specialist.id, name: specialist.name });
      updateAssignment(specialist.id, { status: "working", startedAt: new Date().toISOString() });
      await store.update("missions", missionId, { assignments });

      const sharedContext = outputs.map((item) =>
        `### ${item.name}\n${item.output}`
      ).join("\n\n");

      const output = await askAI(
        `You are the ${specialist.name}, a senior specialist inside FORGE AI's coordinated marketing department.
Your responsibility: ${specialist.role}
The authoritative mission date is ${context.missionDate}. Collaborate with the CMO and other specialists. STRICT FACT RULES: use only supplied business facts. Never invent facilities, products, prices, offers, competitors, research, demographics, statistics, customer behavior or analytics. Clearly label assumptions, hypotheses and recommendations. Never present a proposed promotion or budget as approved. Never present KPI targets as actual results. If information is unavailable, say so and explain how to obtain it. Respond in ${context.language}.`,
        `BUSINESS:\n${contextText}\n\nCMO STRATEGIC BRIEF:\n${plan}\n\nOTHER AGENT FINDINGS:\n${sharedContext}\n\nProduce your specialist deliverable for this mission.`
      );

      outputs.push({ agent: specialist.id, name: specialist.name, output });
      updateAssignment(specialist.id, { status: "completed", completedAt: new Date().toISOString(), output });
      await store.update("missions", missionId, { assignments });
      send("agent_completed", {
        id: specialist.id,
        name: specialist.name,
        output,
      });
    }

    if (disconnected) return;

    send("agent_started", { id: "auditor", name: "Growth Analyst & Auditor" });
    updateAssignment("auditor", { status: "working", startedAt: new Date().toISOString() });
    await store.update("missions", missionId, { assignments });

    const auditSystemPrompt = `
You are FORGE AI's independent and strict Growth Analyst & Quality Auditor.
The authoritative mission date is ${context.missionDate}.

You are not a cheerleader. Your job is to protect the business owner from unreliable, fabricated or incomplete work.

MANDATORY CHECKS:
1. FACTUAL INTEGRITY: identify invented business details, products, facilities, prices, offers, competitors, customer data, statistics, demographics, research or analytics.
2. EVIDENCE: distinguish supplied facts from assumptions, hypotheses and recommendations. Research must never be claimed unless actual research evidence is provided.
3. DATE ACCURACY: reject obsolete, invented or contradictory dates. The mission date is ${context.missionDate}.
4. INTERNAL CONSISTENCY: detect contradictions between the CMO and specialists.
5. DELIVERABLE QUALITY: verify practical, actionable recommendations and alignment with the stated objective.
6. COMMERCIAL HONESTY: discounts, promotions, pricing and advertising budgets must be proposals unless explicitly approved by the owner.
7. KPI HONESTY: targets and estimates must never be presented as measured results.
8. EXECUTION HONESTY: never claim publishing, advertising, account changes or analytics retrieval without evidence of an actual connected integration.
9. CREATIVE HONESTY: distinguish generated image files from concepts and scripts. Do not claim to have visually inspected image files based only on metadata.
10. COMPLETENESS: identify missing information that materially affects the strategy.

If any critical issue exists, respond first with:
REVISION REQUIRED
TARGET SPECIALIST: [exact specialist name]

Then explain the evidence, problem and precise correction required.

Choose exactly one specialist from:
${specialists.map((specialist) => specialist.name).join("\n")}

If no specialist-specific correction is appropriate, use:
TARGET SPECIALIST: NONE

Only respond first with APPROVED if all critical checks pass.
An approval must briefly explain why the work passes.
Never approve work merely because it is plausible.
Respond in ${context.language}.
`;

    const buildAuditInput = () =>
      `BUSINESS CONTEXT:\n${contextText}\n\nMISSION:\n${objective}\n\nDEPARTMENT OUTPUTS:\n${outputs.map(x => `### ${x.name}\n${x.output}`).join("\n\n")}\n\nGENERATED ASSET METADATA (metadata only; do not claim visual inspection):\n${JSON.stringify(assets.map(a => ({ category: a.category, url: a.url, size: a.size })), null, 2)}`;

    let audit = await askAI(
      auditSystemPrompt,
      buildAuditInput()
    );

    let auditApproved = /^\s*APPROVED\b/i.test(audit);
    let auditUnresolved = false;

    if (!auditApproved && /^\s*REVISION REQUIRED\b/i.test(audit)) {
      const targetMatch = audit.match(/^\s*TARGET SPECIALIST:\s*(.+?)\s*$/im);
      const targetName = targetMatch?.[1]?.trim();

      const target = specialists.find(
        specialist => specialist.name.toLowerCase() === targetName?.toLowerCase()
      );

      if (target && !disconnected) {
        send("revision_started", {
          agentId: target.id,
          agent: target.name,
          message: "The Auditor identified a quality issue. A targeted correction is underway."
        });
        updateAssignment(target.id, { status: "revision", revisionHistory: [...(assignments.find((item) => item.agentId === target.id)?.revisionHistory || []), { requestedAt: new Date().toISOString(), feedback: audit }] });
        await store.update("missions", missionId, { assignments });

        const previous = outputs.find(x => x.agent === target.id)?.output || "";

        const revision = await askAI(
          `You are the ${target.name}. The independent Auditor has rejected part of your deliverable. Correct every issue in the feedback. Do not introduce unsupported facts. Preserve valid work and return the complete corrected deliverable. The authoritative mission date is ${context.missionDate}. Respond in ${context.language}.`,
          `BUSINESS CONTEXT:\n${contextText}\n\nPREVIOUS DELIVERABLE:\n${previous}\n\nAUDITOR FEEDBACK:\n${audit}\n\nReturn the complete corrected deliverable.`
        );

        const outputIndex = outputs.findIndex(x => x.agent === target.id);

        if (outputIndex >= 0) {
          outputs[outputIndex].output = revision;
        }

        send("revision_completed", {
          agentId: target.id,
          agent: target.name,
          output: revision
        });
        updateAssignment(target.id, { status: "completed", completedAt: new Date().toISOString(), output: revision });
        await store.update("missions", missionId, { assignments });

        if (!disconnected) {
          send("auditor_recheck_started", {
            message: "The Auditor is independently checking the corrected work."
          });

          audit = await askAI(
            `${auditSystemPrompt}\n\nMANDATORY POST-REVISION RECHECK: Verify whether the previous rejection was genuinely corrected. Do not automatically approve. If critical problems remain, identify the remaining issue. No second specialist revision is permitted.`,
            buildAuditInput()
          );

          auditApproved = /^\s*APPROVED\b/i.test(audit);
          auditUnresolved = !auditApproved;
        }
      } else {
        auditUnresolved = true;
      }
    } else if (!auditApproved) {
      auditUnresolved = true;
    }

    outputs.push({
      agent: "auditor",
      name: "Growth Analyst & Auditor",
      output: audit
    });
    updateAssignment("auditor", { status: auditApproved ? "completed" : "revision", completedAt: new Date().toISOString(), output: audit });
    await store.update("missions", missionId, { assignments });

    send("agent_completed", {
      id: "auditor",
      name: "Growth Analyst & Auditor",
      output: audit,
      status: auditApproved ? "approved" : "needs_attention"
    });

    if (disconnected) return;
    // Creative Director deliverables become actual generated campaign assets.
    send("creative_production_started", {
      message: "Creative production has started.",
      plannedAssets: 2,
    });

    const brandOutput = outputs.find(x => x.agent === "brand-strategist")?.output || "";
    const creativeOutput = outputs.find(x => x.agent === "creative-director")?.output || "";
    const socialOutput = outputs.find(x => x.agent === "social-media")?.output || "";

    const creativeTasks = [
      {
        category: "campaign-hero",
        size: "1536x1024",
        prompt: `Create a premium, photorealistic advertising campaign hero image for ${context.businessName}, a ${context.industry} business in ${context.location}. Target audience: ${context.audience}. Business objective: ${context.objective}. Brand strategy: ${brandOutput.slice(0, 3500)}. Creative direction: ${creativeOutput.slice(0, 3500)}. Produce a distinctive, commercially polished campaign photograph with excellent art direction, composition, lighting and authentic details appropriate to the business and its market. Respect the brand personality and visual direction. No readable text, no fake logos, no watermarks, no fabricated product claims.`
      },
      {
        category: "social-post",
        size: "1024x1024",
        prompt: `Create a premium social media campaign image for ${context.businessName}, a ${context.industry} business in ${context.location}. Target audience: ${context.audience}. Brand strategy: ${brandOutput.slice(0, 2500)}. Creative direction: ${creativeOutput.slice(0, 2500)}. Social strategy: ${socialOutput.slice(0, 2500)}. Create a visually striking, platform-ready square creative with a clear focal point, professional commercial photography and a distinctive brand mood. No readable text, no fake logos, no watermarks.`
      }
    ];

    for (const task of creativeTasks) {
      if (disconnected) return;

      send("asset_started", {
        category: task.category,
        message: `Generating ${task.category.replace("-", " ")}.`,
      });

      try {
        const asset = await generateAndSaveCreative(
          ai!,
          task.prompt,
          task.category,
          task.size
        );

        assets.push(asset);

        send("asset_completed", {
          asset,
          completedAssets: assets.length,
          plannedAssets: creativeTasks.length,
        });
      } catch (error) {
        console.error(`Creative production failed (${task.category}):`, error);

        send("asset_error", {
          category: task.category,
          message: error instanceof Error ? error.message : "Asset generation failed.",
        });
      }
    }

    send("creative_production_completed", {
      generatedAssets: assets.length,
      plannedAssets: creativeTasks.length,
    });

    if (disconnected) return;


    send("final_report_started", { message: "CMO is consolidating the department's work." });

    const finalReport = await askAI(
      `You are 1click, an exceptionally practical marketing partner for a small-business owner who may run the entire business alone.
Your job is NOT to write a traditional marketing-agency report. Your job is to tell a busy owner exactly how to get more customers, save time and use money wisely.

AUTHORITATIVE MISSION DATE: ${context.missionDate}
OUTPUT LANGUAGE: ${context.language}

WRITE FOR THIS PERSON:
- Assume the owner is busy, not a marketing expert, and may have no employees.
- Use plain everyday language. Explain any unavoidable marketing term in one short sentence.
- Be direct, specific and helpful. Never lecture, overwhelm or sound like a corporate consultant.
- The owner does not need to see internal agent names, department discussions, audit mechanics, long SWOT tables or the process used to create the plan. Keep all specialist work behind the scenes.
- Do not make the owner do work that 1click can prepare. Clearly separate what 1click has prepared from the few things only the owner can approve or provide.
- Prefer the simplest low-cost action that can realistically help the business. Do not recommend spending just because a budget field contains a number.

REPORT FORMAT — FOLLOW THIS EXACT ORDER:

# Your business growth plan
One short sentence describing the business goal in the owner's language.

## 1. The answer in 30 seconds
Give the 3 most important recommendations only. For each: what to do, why it matters, estimated owner time, and cost. Put the most valuable action first.

## 2. What 1click has prepared for you
List only real deliverables created in this mission: ready-to-use captions, video ideas/scripts, content plan, brand direction, generated images and their working asset URLs. Say clearly when something is a draft and not yet published. Never invent a deliverable.

## 3. Your simple 7-day plan
Use a short table with columns: Day, What happens, Who does it (1click or You), Time you need, Cost.
Keep the owner's tasks minimal. Batch similar tasks together. If the owner must record a video, approve a post or provide a file, say exactly that. Do not assign work to a nonexistent team.

## 4. How to get customers without wasting money
Give a practical first choice and a lower-cost alternative. Explain which channel to use and what to post, in plain language. Start with organic activity when the budget, audience or tracking is uncertain. Paid promotion is optional, never the default.

## 5. Money: what you may spend
Show only costs supported by the supplied information. Distinguish confirmed budget from a suggested budget. If currency is unclear, say it is unclear and do not silently assume USD or convert it. Give a $0 / no-ad-spend starting option when practical. Never promise revenue, customers, followers or streams. If costs cannot be verified, say "price needs checking" rather than inventing a figure.

## 6. What success looks like
Give at most 3 simple measures the owner can understand (for example: enquiries, orders, bookings, listens or repeat customers). Separate goals from real results. If no tracking data exists, say "not measured yet"; do not fill the report with rows of zeros or pretend targets are forecasts.

## 7. We need only these things from you
Ask for no more than 3 essential inputs or decisions. Put the single most important one first. Do not ask for information already supplied. If no action is needed from the owner yet, say so.

## 8. Important limits
In 2–4 short bullets, disclose anything that materially affects the plan: missing information, unverified assumptions, or actions not performed. Do not add a long risk register.

STRICT BUSINESS RULES:
- Use only facts in the business context and actual department deliverables. Never invent products, services, facilities, prices, offers, competitors, customer data, research, platform access, analytics or past results.
- Clearly label an estimate as an estimate and a recommendation as a recommendation. Never turn a guess into a fact.
- Do not claim anything has been posted, published, advertised, booked, purchased, connected or changed unless a real integration confirms it.
- Do not claim generated images were visually inspected if you only have their metadata. Include their real asset URLs exactly as supplied.
- Do not treat a budget value as approved spending. If its currency or period is unclear, explicitly say so.
- Never guarantee commercial results. Explain what the owner can measure after launch.
- Design the plan for one busy owner. Avoid daily tasks that require a marketing employee or more than a few minutes of routine attention. Where substantial creation is needed, prepare it in batches.
- If the audience includes children or teenagers, keep content age-appropriate and do not recommend ad targeting or data collection that violates platform rules or applicable law. Prefer safe, organic discovery unless compliant adult-directed promotion is clearly appropriate.
- Do not use unexplained jargon such as SWOT, CPC, CTR, funnel, retargeting, algorithmic velocity or KPI. If a concept is essential, translate it into normal language.
- Do not include a generic approval checklist, a list of all agents, or a long executive strategy chapter.
- Keep the complete report concise enough to read in about 3 minutes. Use short paragraphs and no more than 3 bullets per section.

AUDIT STATUS: ${auditUnresolved ? "ISSUES REMAIN — explain only the practical impact and do not call the plan approved." : "Internal factual review passed. This does not mean external actions have been executed."}
The final report must feel like a helpful business partner handing the owner a clear plan, ready-made work and a small number of next steps — not a marketing textbook.`,
      `BUSINESS:\n${contextText}\n\nMISSION:\n${objective}\n\nDEPARTMENT WORK (internal source material; synthesize for the owner, do not expose agent-by-agent reports):\n${outputs.map(x => `### ${x.name}\n${x.output}`).join("\n\n")}\n\nGENERATED ASSETS:\n${JSON.stringify(assets, null, 2)}\n\nAUDITOR REVIEW (internal quality check; summarize only material issues):\n${audit}`
    );

    send("mission_completed", {
      missionId,
      business: context,
      report: finalReport,
      audit,
      auditStatus: auditUnresolved ? "needs_attention" : "approved",
      outputs,
      assets,
      completedAgents: 8,
      status: "completed",
    });

    await store.update("missions", missionId, {
      status: auditUnresolved ? "completed_with_issues" : "completed",
      report: finalReport,
      audit,
      auditStatus: auditUnresolved ? "needs_attention" : "approved",
      outputs,
      assets,
      assignments,
      completedAt: new Date().toISOString(),
    });

    await store.create("reports", {
      missionId,
      title: `${businessName} Marketing Report`,
      business: context,
      report: finalReport,
      audit,
      auditStatus: auditUnresolved ? "needs_attention" : "approved",
      status: "completed",
    });

    res.end();
  } catch (error) {
    await store.update("missions", missionId, {
      status: "failed",
      error: error instanceof Error ? error.message : "Mission failed unexpectedly.",
      completedAt: new Date().toISOString(),
    });
    send("mission_error", {
      message: error instanceof Error ? error.message : "Mission failed unexpectedly.",
    });
    res.end();
  }
});

app.use(express.static(path.resolve("dist")));

app.use((req, res, next) => {
  if (
    req.method !== "GET" ||
    req.path.startsWith("/api/") ||
    req.path.startsWith("/generated-assets/")
  ) {
    return next();
  }

  if (req.path === "/admin" || req.path.startsWith("/admin/")) {
    return res.sendFile(path.resolve("dist/admin/index.html"));
  }

  return res.sendFile(path.resolve("dist/index.html"));
});
app.listen(PORT, "0.0.0.0", () => {
  console.log(`1click backend running at http://127.0.0.1:${PORT}`);
  console.log(`AI configured: ${Boolean(ai)} | Model: ${model}`);
});



