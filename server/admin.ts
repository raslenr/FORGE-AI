import { Router, type Request, type Response, type NextFunction } from "express";
import { createHmac, randomBytes, timingSafeEqual, createCipheriv, createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import * as store from "./store";

type Plan = { id: string; name: string; priceTnd: number | null; billing: "monthly" | "annual"; active: boolean; limits: Record<string, number>; costTargetTnd: number; features: string[] };
type Provider = { id: string; name: string; endpoint: string; model: string; enabled: boolean; encryptedKey?: string; keyLast4?: string };
type AgentControl = { id: string; name: string; enabled: boolean; providerId: string; model: string; dailyBudgetTnd: number | null };
type AdminState = { planCatalogVersion?: number; plans: Plan[]; providers: Provider[]; agents: AgentControl[]; audit: Array<{ id: string; action: string; detail: string; at: string }> };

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
    { id:"starter", name:"Basic", priceTnd:249, billing:"monthly", active:true, costTargetTnd:35, limits:{ workspaces:1, socialChannels:1, posts:12, videoSeconds:10 }, features:["1 business workspace","1 social channel","12 posts per month","10 successful AI-generated video seconds","Captions, hashtags and images","Monthly content calendar and basic report","All eight AI agents with Basic limits"] },
    { id:"growth", name:"Pro", priceTnd:499, billing:"monthly", active:true, costTargetTnd:70, limits:{ workspaces:1, socialChannels:2, posts:20, videoSeconds:24 }, features:["1 business workspace","2 social channels","20 posts per month","24 successful AI-generated video seconds","Competitor research","Brand consistency and campaign planning","Detailed monthly report","All eight AI agents with Pro limits"] },
    { id:"pro", name:"Ultra", priceTnd:899, billing:"monthly", active:true, costTargetTnd:140, limits:{ workspaces:1, socialChannels:3, posts:30, videoSeconds:48 }, features:["1 business workspace","3 social channels","30 posts per month","48 successful AI-generated video seconds","SEO and content planning","Advanced analytics and campaign drafts","Priority generation","All eight AI agents with Ultra limits"] },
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
  try {
    const saved = JSON.parse(await readFile(statePath,"utf8")) as Partial<AdminState>;
    const base = defaults();
    const savedPlans = Array.isArray(saved.plans) ? saved.plans : [];
    const findSaved = (targetId:string) => {
      if (targetId === "starter") return savedPlans.find(p => p.id === "starter" || p.id === "basic");
      if (targetId === "growth") return savedPlans.find(p => p.id === "growth" || (p.id === "pro" && p.name === "Pro"));
      return savedPlans.find(p => p.id === "ultra" || (p.id === "pro" && p.name === "Ultra"));
    };
    const hasCurrentCatalog = saved.planCatalogVersion === 2
      && savedPlans.length === 3
      && base.plans.every(target => savedPlans.some(p => p.id === target.id));
    const plans = base.plans.map(target => {
      const savedPlan = findSaved(target.id);
      return hasCurrentCatalog && savedPlan
        ? { ...target, ...savedPlan, id: target.id, name: target.name }
        : { ...target, active: savedPlan?.active ?? target.active };
    });
    state = { ...base, ...saved, planCatalogVersion: 2, plans };
    await saveState();
  }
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
function encrypt(value:string) {
  const iv=randomBytes(12), cipher=createCipheriv("aes-256-gcm",encryptionKey(),iv);
  const encrypted=Buffer.concat([cipher.update(value,"utf8"),cipher.final()]);
  return [iv.toString("base64"),cipher.getAuthTag().toString("base64"),encrypted.toString("base64")].join(".");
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
router.get("/overview", async (_req,res) => {
  const s=await loadState();
  const [missions,content,reports]=await Promise.all([store.list("missions"),store.list("content"),store.list("reports")]);
  res.json({
    platform:{ status:"operational", aiConfigured:Boolean(process.env.API_KEY&&process.env.API_BASE_URL), agents:s.agents.filter(a=>a.enabled).length, totalAgents:s.agents.length },
    workspace:{ missions:missions.length, contentAssets:content.length, reports:reports.length },
    customers:{ value:null, status:"not_connected", note:"Multi-tenant customer identity is not implemented yet." },
    billing:{ mrrTnd:null, revenueTnd:null, paidSubscriptions:null, status:"not_connected", note:"No payment provider or subscription ledger is connected. No revenue is fabricated." },
    infrastructure:{ status:"prototype_storage", note:"Workspace records are isolated by authenticated business ID in local JSON prototype storage; use shared durable storage before production scaling." },
    updatedAt:new Date().toISOString()
  });
});
router.get("/plans",async (_req,res)=>res.json({plans:(await loadState()).plans}));
router.put("/plans",async (req,res)=>{
  const plans=req.body?.plans;
  if (!Array.isArray(plans)||plans.length!==3||!["starter","growth","pro"].every(id=>plans.some((p:Plan)=>p?.id===id)))
    return res.status(400).json({error:"Exactly Basic, Pro and Ultra plans are required."});
  for (const p of plans) {
    if (typeof p.name!=="string"||typeof p.active!=="boolean"||(p.priceTnd!==null&&(!Number.isFinite(p.priceTnd)||p.priceTnd<0)))
      return res.status(400).json({error:"Invalid plan configuration."});
    for (const v of Object.values(p.limits||{})) if (!Number.isInteger(v)||v<0) return res.status(400).json({error:"Plan limits must be non-negative integers."});
  }
  const s=await loadState(); s.planCatalogVersion=2; s.plans=plans; await saveState(); await audit("plans.updated","Subscription plan configuration updated");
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
  res.json({success:true,providers:s.providers.map(publicProvider),runtime:"Provider settings are stored securely but are not yet wired into the mission model router."});
});
router.get("/agents",async (_req,res)=>res.json({agents:(await loadState()).agents}));
router.put("/agents",async (req,res)=>{
  const incoming=req.body?.agents;
  if (!Array.isArray(incoming)||incoming.length!==8||!agentDefaults.every(a=>incoming.some((p:AgentControl)=>p.id===a.id)))
    return res.status(400).json({error:"All eight known AI specialists must be supplied."});
  const s=await loadState();
  s.agents=incoming.map((p:AgentControl)=>({id:p.id,name:agentDefaults.find(a=>a.id===p.id)!.name,enabled:Boolean(p.enabled),providerId:String(p.providerId||"default").slice(0,40),model:String(p.model||"").slice(0,120),dailyBudgetTnd:p.dailyBudgetTnd===null?null:Math.max(0,Number(p.dailyBudgetTnd)||0)}));
  await saveState(); await audit("agents.updated","AI workforce controls updated");
  res.json({success:true,agents:s.agents,runtime:"Agent settings are stored; enforcement in mission orchestration is the next integration step."});
});
router.get("/audit",async (_req,res)=>res.json({events:(await loadState()).audit}));
export default router;
