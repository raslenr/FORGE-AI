import "dotenv/config";
import express from "express";
import cors from "cors";
import OpenAI from "openai";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors({ origin: ["http://localhost:5173", "http://127.0.0.1:5173"] }));
app.use(express.json({ limit: "1mb" }));
app.use("/generated-assets", express.static(path.resolve("generated-assets")));

const apiKey = process.env.API_KEY;
const baseURL = process.env.API_BASE_URL;
const model = process.env.AI_MODEL || "auto:fast";

const ai = apiKey && baseURL
  ? new OpenAI({ apiKey, baseURL, timeout: 120000, maxRetries: 1 })
  : null;

async function askAI(system: string, user: string): Promise<string> {
  if (!ai) throw new Error("AI is not configured. Check the server .env file.");
  const response = await ai.chat.completions.create({
    model,
    temperature: 0.7,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  });
  return response.choices[0]?.message?.content?.trim() || "No response was returned.";
}

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "FORGE AI",
    aiConfigured: Boolean(ai),
    model,
    agents: 8,
  });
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
    const result = await ai.images.generate({
      model: "auto",
      prompt,
      size,
      n: 1,
    });

    const imageData = result.data?.[0]?.b64_json;

    if (!imageData) {
      return res.status(502).json({
        error: "The image provider did not return image data. Try again or check provider support.",
      });
    }

    const filename = `${randomUUID()}.png`;
    const generatedDir = path.resolve("generated-assets");

    await mkdir(generatedDir, { recursive: true });
    await writeFile(
      path.join(generatedDir, filename),
      Buffer.from(imageData, "base64")
    );

    return res.json({
      success: true,
      asset: {
        id: filename.replace(".png", ""),
        url: `/generated-assets/${filename}`,
        prompt,
        size,
        createdAt: new Date().toISOString(),
      },
    });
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
  const context = {
    businessName,
    industry,
    location: location || "Not specified",
    audience: audience || "Not specified",
    language: language || "English",
    objective,
    budget: budget || "Not specified",
    website: website || "Not provided",
  };

  const contextText = JSON.stringify(context, null, 2);
  const outputs: Array<{ agent: string; name: string; output: string }> = [];

  try {
    send("mission_started", {
      missionId,
      businessName,
      message: "FORGE has started your marketing mission.",
      totalAgents: 8,
    });

    send("agent_started", { id: "cmo", name: "Chief Marketing Officer" });

    const plan = await askAI(
      `You are the Chief Marketing Officer of FORGE AI, an expert global digital marketing department.
Create a focused, realistic mission brief for the business. Define priorities, target customer, strategic direction, KPIs and specific assignments for the six specialists. Do not invent research or metrics. Respond in ${context.language}.`,
      `BUSINESS CONTEXT:\n${contextText}\n\nMISSION:\n${objective}\n\nCreate the department's strategic brief.`
    );

    outputs.push({ agent: "cmo", name: "Chief Marketing Officer", output: plan });
    send("agent_completed", { id: "cmo", name: "Chief Marketing Officer", output: plan });

    for (const specialist of specialists) {
      if (disconnected) return;

      send("agent_started", { id: specialist.id, name: specialist.name });

      const sharedContext = outputs.map((item) =>
        `### ${item.name}\n${item.output}`
      ).join("\n\n");

      const output = await askAI(
        `You are the ${specialist.name}, a senior specialist inside FORGE AI's coordinated marketing department.
Your responsibility: ${specialist.role}
You must collaborate with the CMO and other specialists. Use the shared context, avoid contradictions, be specific and actionable, and clearly label assumptions. Never invent verified data. Respond in ${context.language}.`,
        `BUSINESS:\n${contextText}\n\nCMO STRATEGIC BRIEF:\n${plan}\n\nOTHER AGENT FINDINGS:\n${sharedContext}\n\nProduce your specialist deliverable for this mission.`
      );

      outputs.push({ agent: specialist.id, name: specialist.name, output });
      send("agent_completed", {
        id: specialist.id,
        name: specialist.name,
        output,
      });
    }

    if (disconnected) return;

    send("agent_started", { id: "auditor", name: "Growth Analyst & Auditor" });

    const audit = await askAI(
      `You are FORGE AI's independent Growth Analyst and Quality Auditor.
Review all specialist work for contradictions, unsupported claims, missing deliverables, weak recommendations and alignment with the business objective.
If work is good enough, begin your response with APPROVED.
If a specific deliverable needs correction, begin with REVISION REQUIRED and identify exactly one specialist by their exact name, explain the problem and give precise correction instructions.
Be strict, fair and honest. Respond in ${context.language}.`,
      `BUSINESS:\n${contextText}\n\nMISSION:\n${objective}\n\nALL DEPARTMENT OUTPUTS:\n${outputs.map(x => `### ${x.name}\n${x.output}`).join("\n\n")}`
    );

    outputs.push({ agent: "auditor", name: "Growth Analyst & Auditor", output: audit });
    send("agent_completed", { id: "auditor", name: "Growth Analyst & Auditor", output: audit });

    if (audit.toUpperCase().includes("REVISION REQUIRED")) {
      const target = specialists.find(s => audit.toLowerCase().includes(s.name.toLowerCase()));

      if (target && !disconnected) {
        send("revision_started", { agent: target.name, message: "Auditor requested a correction." });

        const previous = outputs.find(x => x.agent === target.id)?.output || "";
        const revision = await askAI(
          `You are the ${target.name}. Revise your previous deliverable using the auditor's feedback. Correct the identified problems, preserve useful work and return the complete improved deliverable. Respond in ${context.language}.`,
          `BUSINESS:\n${contextText}\n\nPREVIOUS DELIVERABLE:\n${previous}\n\nAUDITOR FEEDBACK:\n${audit}`
        );

        const index = outputs.findIndex(x => x.agent === target.id);
        if (index >= 0) outputs[index].output = revision;

        send("revision_completed", { agent: target.name, output: revision });
      }
    }

    if (disconnected) return;

    send("final_report_started", { message: "CMO is consolidating the department's work." });

    const finalReport = await askAI(
      `You are the Chief Marketing Officer of FORGE AI.
Consolidate the department's actual deliverables into one excellent, coherent, practical marketing action plan.
Include executive summary, market and audience insights, positioning, marketing strategy, content plan, creative campaigns, SEO, paid advertising recommendations, budget considerations, KPIs, priorities and a 30-day action roadmap.
Preserve uncertainty: distinguish research findings from hypotheses and estimates. Do not claim external actions were performed. Make the report easy for a business owner to use. Respond in ${context.language}.`,
      `BUSINESS:\n${contextText}\n\nMISSION:\n${objective}\n\nDEPARTMENT WORK:\n${outputs.map(x => `### ${x.name}\n${x.output}`).join("\n\n")}\n\nAUDITOR REVIEW:\n${audit}`
    );

    send("mission_completed", {
      missionId,
      business: context,
      report: finalReport,
      audit,
      outputs,
      completedAgents: 8,
      status: "completed",
    });

    res.end();
  } catch (error) {
    send("mission_error", {
      message: error instanceof Error ? error.message : "Mission failed unexpectedly.",
    });
    res.end();
  }
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`FORGE AI backend running at http://127.0.0.1:${PORT}`);
  console.log(`AI configured: ${Boolean(ai)} | Model: ${model}`);
});
