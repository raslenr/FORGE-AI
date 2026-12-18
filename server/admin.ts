import { Router, type Request, type Response, type NextFunction } from "express";
import { createHmac, randomBytes, timingSafeEqual, createCipheriv, createDecipheriv, createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import OpenAI from "openai";
import * as store from "./store";
import { createAdminPlatformRouter } from "./admin-platform";

export type AIProviderConfig = { apiKey: string; baseURL: string; model: string; providerId: string; providerName: string };

type Plan = { id: string; name: string; priceTnd: number | null; billing: "monthly" | "annual"; active: boolean; limits: Record<string, number>; features: string[] };
type Provider = { id: string; name: string; endpoint: string; model: string; enabled: boolean; encryptedKey?: string; keyLast4?: string };
type AgentControl = { id: string; name: string; enabled: boolean; providerId: string; model: string; dailyBudgetTnd: number | null };
type AdminState = { plans: Plan[]; providers: Provider[]; agents: AgentControl[]; audit: Array<{ id: string; action: string; detail: string; at: string }> };

const router = Router();
const statePath = path.resolve("data", "admin-control.json");
const loginAttempts = new Map<string, { count: number; lockedUntil: number }>();
const agentDefaults: AgentControl[] = [
  ["cmo","Chief Marketing Officer"],["market-intelligence","Market Intelligence Specialist"],
  ["brand-strategist","Brand Strategist"],["social-media","Social Media Director"],
  ["creative-director","Creative Director"],["seo-content","SEO & Content Specialist"],
  ["performance-marketing","Performance Marketing Specialist"],["auditor","Growth Analyst & Auditor"],
].map(([id,name]) => ({ id, name, enabled: true, providerId: "default", model: "", dailyBudgetTnd: null }));

const defaults = (): AdminState => ({
  plans: [
    { id:"basic", name:"Basic", priceTnd:null, billing:"monthly", active:true, limits:{ missions:5, chatMessages:100, imageGenerations:10, socialAccounts:1, scheduledPosts:10 }, features:["AI marketing strategy","Core content creation","Basic brand workspace"] },
    { id:"pro", name:"Pro", priceTnd:null, billing:"monthly", active:true, limits:{ missions:30, chatMessages:1000, imageGenerations:100, socialAccounts:5, scheduledPosts:100 }, features:["Everything in Basic","All eight AI specialists","Advanced reports","Campaign planning"] },
    { id:"ultra", name:"Ultra", priceTnd:null, billing:"monthly", active:true, limits:{ missions:150, chatMessages:5000, imageGenerations:500, socialAccounts:20, scheduledPosts:500 }, features:["Everything in Pro","Priority model routing","High-volume creative production","Advanced usage controls"] },
  ],
  providers: [{ id:"default", name:"Current server provider", endpoint:"", model:"auto:fast", enabled:true }],
  agents: agentDefaults,
  audit: [],
});

let state: AdminState | null = null;
let writeQueue: Promise<void> = Promise.resolve();
async function loadState(): Promise<AdminState> {
  if (state) return state;
  await mkdir(path.dirname(statePath), { recursive:true });
  try { state = { ...defaults(), ...(JSON.parse(await readFile(statePath,"utf8")) as Partial<AdminState>) }; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    state = defaults(); await saveState();
  }
  return state;
}
async function saveState() {
  const snapshot = JSON.stringify(state, null, 2);
  const task = writeQueue.then(async () => {
    await mkdir(path.dirname(statePath), { recursive:true });
    const temp = statePath + "." + randomBytes(6).toString("hex") + ".tmp";
    await writeFile(temp, snapshot, "utf8");
    await rename(temp, statePath);
  });
  writeQueue = task.catch(() => undefined);
  await task;
}
function sessionSecret() {
  const value = process.env.ADMIN_SESSION_SECRET || "";
  if (value.length < 32) throw new Error("ADMIN_SESSION_SECRET must contain at least 32 characters.");
  return value;
}
function signature(payload: string) { return createHmac("sha256", sessionSecret()).update(payload).digest("base64url"); }
function tokenFor(email: string) {
  const payload = Buffer.from(JSON.stringify({ sub:email, exp:Date.now()+8*60*60*1000, nonce:randomBytes(12).toString("hex") })).toString("base64url");
  return payload + "." + signature(payload);
}
function cookieValue(req: Request, name: string) {
  const entry = (req.headers.cookie || "").split(";").map(v=>v.trim()).find(v=>v.startsWith(name+"="));
  return entry ? decodeURIComponent(entry.slice(name.length+1)) : "";
}
function isAuthenticated(req: Request) {
  try {
    const token = cookieValue(req,"oneclick_admin");
    const [payload, sig] = token.split(".");
    if (!payload || !sig) return false;
    const expected = Buffer.from(signature(payload));
    const actual = Buffer.from(sig);
    if (expected.length !== actual.length || !timingSafeEqual(expected,actual)) return false;
    const data = JSON.parse(Buffer.from(payload,"base64url").toString("utf8")) as {sub:string;exp:number};
    return data.sub === process.env.ADMIN_EMAIL && data.exp > Date.now();
  } catch { return false; }
}
function requireAdmin(req: Request,res: Response,next: NextFunction) {
  if (!isAuthenticated(req)) return res.status(401).json({ error:"Admin authentication required." });
  next();
}
function safeEqual(a:string,b:string) {
  const aa=Buffer.from(a), bb=Buffer.from(b);
  return aa.length===bb.length && timingSafeEqual(aa,bb);
}
function encryptionKey() {
  const secret = process.env.ADMIN_ENCRYPTION_SECRET || "";
  if (secret.length < 32) throw new Error("ADMIN_ENCRYPTION_SECRET must contain at least 32 characters.");
  return createHash("sha256").update(secret+"|1click-provider-v1").digest();
}
function decrypt(value:string) {
  const parts = value.split(".");
  if (parts.length !== 3) throw new Error("Stored AI provider credential has an invalid format.");
  const [ivText, tagText, encryptedText] = parts;
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64"));
  decipher.setAuthTag(Buffer.from(tagText, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, "base64")), decipher.final()]).toString("utf8");
}
function encrypt(value:string) {
  const iv=randomBytes(12), cipher=createCipheriv("aes-256-gcm",encryptionKey(),iv);
  const encrypted=Buffer.concat([cipher.update(value,"utf8"),cipher.final()]);
  return [iv.toString("base64"),cipher.getAuthTag().toString("base64"),encrypted.toString("base64")].join(".");
}
export async function getAIProviderConfig(agentId?: string): Promise<AIProviderConfig | null> {
  const s = await loadState();
  const agent = agentId ? s.agents.find((item) => item.id === agentId) : undefined;
  const explicitlyAssigned = Boolean(agent && agent.providerId !== "default");
  const provider = s.providers.find((item) =>
    item.enabled &&
    Boolean(item.encryptedKey) &&
    Boolean(item.endpoint.trim()) &&
    (!explicitlyAssigned || item.id === agent?.providerId)
  );

  if (explicitlyAssigned && !provider) return null;

  if (provider?.encryptedKey) {
    const apiKey = decrypt(provider.encryptedKey);
    if (apiKey) {
      return {
        apiKey,
        baseURL: provider.endpoint.trim(),
        model: agent?.model?.trim() || provider.model.trim() || process.env.AI_MODEL?.trim() || "auto:fast",
        providerId: provider.id,
        providerName: provider.name,
      };
    }
  }

  const apiKey = process.env.API_KEY?.trim();
  const baseURL = process.env.API_BASE_URL?.trim();
  if (apiKey && baseURL) {
    return {
      apiKey,
      baseURL,
      model: agent?.model?.trim() || process.env.AI_MODEL?.trim() || "auto:fast",
      providerId: "environment",
      providerName: "Environment fallback",
    };
  }
  return null;
}
function publicProvider(p:Provider) {
  const { encryptedKey, ...safe } = p;
  return { ...safe, hasKey:Boolean(encryptedKey), keyLast4:p.keyLast4 || "" };
}
async function audit(action:string, detail:string) {
  const s=await loadState();
  s.audit.unshift({ id:randomBytes(12).toString("hex"), action, detail, at:new Date().toISOString() });
  s.audit=s.audit.slice(0,200);
  await saveState();
}
router.post("/auth/login", async (req,res) => {
  const email=typeof req.body?.email==="string"?req.body.email.trim().toLowerCase():"";
  const password=typeof req.body?.password==="string"?req.body.password:"";
  const expectedEmail=(process.env.ADMIN_EMAIL||"").trim().toLowerCase();
  const expectedPassword=process.env.ADMIN_PASSWORD||"";
  if (!expectedEmail || expectedPassword.length<16 || (process.env.ADMIN_SESSION_SECRET||"").length<32 || (process.env.ADMIN_ENCRYPTION_SECRET||"").length<32)
    return res.status(503).json({error:"Admin is not configured. Set ADMIN_EMAIL, ADMIN_PASSWORD (16+ chars), ADMIN_SESSION_SECRET and ADMIN_ENCRYPTION_SECRET (both 32+ chars)."});
  const client = req.ip || req.socket.remoteAddress || "unknown";
  const attempt = loginAttempts.get(client);
  if (attempt && attempt.lockedUntil > Date.now()) return res.status(429).json({error:"Too many failed attempts. Try again in 15 minutes."});
  if (!safeEqual(email,expectedEmail) || !safeEqual(password,expectedPassword)) {
    const next = attempt && attempt.lockedUntil > 0 && attempt.lockedUntil <= Date.now() ? {count:0,lockedUntil:0} : (attempt || {count:0,lockedUntil:0});
    next.count += 1;
    if (next.count >= 8) next.lockedUntil = Date.now() + 15*60*1000;
    loginAttempts.set(client,next);
    return res.status(401).json({error:"Invalid admin credentials."});
  }
  loginAttempts.delete(client);
  const secure=process.env.NODE_ENV==="production" ? "; Secure" : "";
  res.setHeader("Set-Cookie","oneclick_admin="+encodeURIComponent(tokenFor(expectedEmail))+"; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=28800"+secure);
  await audit("admin.login","Owner signed in");
  return res.json({authenticated:true,email:expectedEmail,expiresIn:28800});
});
router.post("/auth/logout", (_req,res) => {
  res.setHeader("Set-Cookie","oneclick_admin=; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=0");
  res.json({success:true});
});
router.get("/auth/me",(req,res) => {
  if (!isAuthenticated(req)) return res.status(401).json({authenticated:false});
  return res.json({authenticated:true,email:process.env.ADMIN_EMAIL});
});
router.use(requireAdmin);
router.use(createAdminPlatformRouter(audit));
router.get("/overview", async (_req,res) => {
  const s=await loadState();
  const [missions,content,reports,aiRuntime]=await Promise.all([
    store.list("missions"),store.list("content"),store.list("reports"),
    getAIProviderConfig("cmo"),
  ]);
  const supabaseConfigured=Boolean(process.env.SUPABASE_URL && (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY));
  res.json({
    platform:{ status:"operational", aiConfigured:Boolean(aiRuntime?.apiKey && aiRuntime.baseURL), agents:s.agents.filter(a=>a.enabled).length, totalAgents:s.agents.length },
    workspace:{ missions:missions.length, contentAssets:content.length, reports:reports.length },
    customers:{ value:null, status:supabaseConfigured?"connected":"not_connected", note:supabaseConfigured?"Customer identity and business workspaces are backed by Supabase.":"Supabase server access is not configured for admin reporting." },
    billing:{ mrrTnd:null, revenueTnd:null, paidSubscriptions:null, status:supabaseConfigured?"ledger_connected_payment_provider_pending":"not_connected", note:"Subscription, payment and invoice ledgers exist; checkout and verified provider webhooks are not enabled." },
    infrastructure:{ status:supabaseConfigured?"supabase_tenant_storage":"not_connected", note:supabaseConfigured?"Authenticated workspace records are stored in Supabase and scoped by business membership and RLS.":"Configure Supabase server access before production operation." },
    updatedAt:new Date().toISOString()
  });
});
router.get("/plans",async (_req,res)=>res.json({plans:(await loadState()).plans}));
router.put("/plans",async (req,res)=>{
  const plans=req.body?.plans;
  if (!Array.isArray(plans)||plans.length!==3||!["basic","pro","ultra"].every(id=>plans.some((p:Plan)=>p?.id===id)))
    return res.status(400).json({error:"Exactly Basic, Pro and Ultra plans are required."});
  for (const p of plans) {
    if (typeof p.name!=="string"||typeof p.active!=="boolean"||(p.priceTnd!==null&&(!Number.isFinite(p.priceTnd)||p.priceTnd<0)))
      return res.status(400).json({error:"Invalid plan configuration."});
    for (const v of Object.values(p.limits||{})) if (!Number.isInteger(v)||v<0) return res.status(400).json({error:"Plan limits must be non-negative integers."});
  }
  const s=await loadState(); s.plans=plans; await saveState(); await audit("plans.updated","Subscription plan configuration updated");
  res.json({success:true,plans:s.plans});
});
router.get("/providers",async (_req,res)=>res.json({providers:(await loadState()).providers.map(publicProvider)}));
router.put("/providers",async (req,res)=>{
  const incoming=req.body?.providers;
  if (!Array.isArray(incoming)||incoming.length>10) return res.status(400).json({error:"Invalid provider list."});
  const s=await loadState();
  s.providers=incoming.map((p:Provider)=>{
    const previous=s.providers.find(x=>x.id===p.id);
    const apiKey=typeof (p as Provider & {apiKey?:string}).apiKey==="string"?(p as Provider & {apiKey?:string}).apiKey!.trim():"";
    return {id:String(p.id).slice(0,40),name:String(p.name).slice(0,80),endpoint:String(p.endpoint||"").slice(0,500),model:String(p.model||"").slice(0,120),enabled:Boolean(p.enabled),encryptedKey:apiKey?encrypt(apiKey):previous?.encryptedKey,keyLast4:apiKey?apiKey.slice(-4):previous?.keyLast4};
  });
  await saveState(); await audit("providers.updated","AI provider settings updated; credentials are encrypted at rest");
  res.json({success:true,providers:s.providers.map(publicProvider),runtime:"Provider settings are encrypted and connected to the AI runtime."});
});
router.post("/providers/test",async (req,res)=>{
  const providerId=typeof req.body?.providerId==="string"?req.body.providerId:"";
  const provider=(await loadState()).providers.find((item)=>item.id===providerId);
  if(!provider) return res.status(404).json({error:"Provider not found."});
  if(!provider.enabled) return res.status(400).json({error:"Enable this provider before testing it."});
  if(!provider.encryptedKey||!provider.endpoint.trim()) return res.status(400).json({error:"Save an API key and base URL before testing this provider."});
  const model=provider.model.trim()||process.env.AI_MODEL||"auto:fast";
  try {
    const client=new OpenAI({apiKey:decrypt(provider.encryptedKey),baseURL:provider.endpoint.trim(),timeout:30000,maxRetries:0});
    const result=await client.chat.completions.create({model,messages:[{role:"user",content:"Reply with exactly: 1click connection successful."}]});
    const answer=result.choices[0]?.message?.content?.trim();
    if(!answer) return res.status(502).json({error:"The provider responded but returned no text."});
    await audit("providers.tested",`AI provider connection test succeeded: ${provider.name}`);
    return res.json({success:true,provider:provider.name,model,message:answer});
  } catch(error) {
    const status=typeof error==="object"&&error!==null&&"status" in error?Number((error as {status?:unknown}).status):0;
    return res.status(502).json({error:status?`Provider request failed (HTTP ${status}). Verify the API key, base URL and model.`:"Provider connection failed. Verify the API key, base URL and model."});
  }
});
router.get("/agents",async (_req,res)=>res.json({agents:(await loadState()).agents}));
router.put("/agents",async (req,res)=>{
  const incoming=req.body?.agents;
  if (!Array.isArray(incoming)||incoming.length!==8||!agentDefaults.every(a=>incoming.some((p:AgentControl)=>p.id===a.id)))
    return res.status(400).json({error:"All eight known AI specialists must be supplied."});
  const s=await loadState();
  s.agents=incoming.map((p:AgentControl)=>({id:p.id,name:agentDefaults.find(a=>a.id===p.id)!.name,enabled:Boolean(p.enabled),providerId:String(p.providerId||"default").slice(0,40),model:String(p.model||"").slice(0,120),dailyBudgetTnd:p.dailyBudgetTnd===null?null:Math.max(0,Number(p.dailyBudgetTnd)||0)}));
  await saveState(); await audit("agents.updated","AI workforce controls updated");
  res.json({success:true,agents:s.agents,runtime:"Agent provider and model assignments are active in mission orchestration."});
});
router.get("/audit",async (_req,res)=>res.json({events:(await loadState()).audit}));
export default router;
