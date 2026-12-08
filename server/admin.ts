import { Router, type Request, type Response, type NextFunction } from "express";
import { createHmac, randomBytes, timingSafeEqual, createCipheriv, createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";


type Plan = { id: string; name: string; priceTnd: number | null; billing: "monthly" | "annual"; active: boolean; limits: Record<string, number>; costTargetTnd: number; features: string[] };
type Provider = { id: string; name: string; endpoint: string; model: string; enabled: boolean; encryptedKey?: string; keyLast4?: string };
type AgentControl = { id: string; name: string; enabled: boolean; providerId: string; model: string; dailyBudgetTnd: number | null };
type AdminState = { planCatalogVersion?: number; plans: Plan[]; providers: Provider[]; agents: AgentControl[]; audit: Array<{ id: string; action: string; detail: string; at: string }> };

const router = Router();
const statePath = path.resolve("data", "admin-control.json");
const loginAttempts = new Map<string, { count: number; lockedUntil: number }>();
const supabaseUrl=process.env.SUPABASE_URL?.replace(/\/$/,"");
const supabaseSecret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
const remoteAdminEnabled=Boolean(supabaseUrl&&supabaseSecret);

async function adminDb<T>(endpoint:string,init:RequestInit={}):Promise<T>{
  if(!remoteAdminEnabled||!supabaseUrl||!supabaseSecret)throw new Error("Supabase server credentials are required for platform administration.");
  const headers=new Headers(init.headers);
  headers.set("apikey",supabaseSecret);
  headers.set("Authorization",`Bearer ${supabaseSecret}`);
  headers.set("Content-Type","application/json");
  const response=await fetch(`${supabaseUrl}${endpoint}`,{...init,headers});
  const body=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(body?.message||body?.details||body?.error||"Supabase admin request failed.");
  return body as T;
}
async function countRows(table:string,filter=""){
  if(!remoteAdminEnabled||!supabaseUrl||!supabaseSecret)return null;
  const response=await fetch(`${supabaseUrl}/rest/v1/${table}?select=id${filter}`,{
    method:"HEAD",
    headers:{apikey:supabaseSecret,Authorization:`Bearer ${supabaseSecret}`,Prefer:"count=exact",Range:"0-0"}
  });
  if(!response.ok)throw new Error(`Could not count ${table} in Supabase.`);
  const range=response.headers.get("content-range")||"*/0";
  const total=Number(range.split("/")[1]);
  return Number.isFinite(total)?total:0;
}
async function readLocalState():Promise<Partial<AdminState>>{
  try{return JSON.parse(await readFile(statePath,"utf8")) as Partial<AdminState>;}
  catch(error){if((error as NodeJS.ErrnoException).code==="ENOENT")return {};throw error;}
}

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
  const base=defaults();
  if(remoteAdminEnabled){
    const rows=await adminDb<Array<{value:Partial<AdminState>}>>("/rest/v1/platform_settings?select=value&id=eq.admin-control&limit=1");
    if(rows[0]?.value){
      const saved=rows[0].value;
      state={
        ...base,
        providers:Array.isArray(saved.providers)?saved.providers:base.providers,
        agents:Array.isArray(saved.agents)?saved.agents:base.agents,
        audit:Array.isArray(saved.audit)?saved.audit:[],
        plans:base.plans,
        planCatalogVersion:2
      };
    }else{
      const saved=await readLocalState();
      state={
        ...base,
        providers:Array.isArray(saved.providers)?saved.providers:base.providers,
        agents:Array.isArray(saved.agents)?saved.agents:base.agents,
        audit:Array.isArray(saved.audit)?saved.audit:[],
        plans:base.plans,
        planCatalogVersion:2
      };
      await saveState();
    }
    return state;
  }
  if(supabaseUrl||process.env.NODE_ENV==="production")throw new Error("Supabase platform settings are not configured. Set SUPABASE_SECRET_KEY on the server.");
  const saved=await readLocalState();
  state={
    ...base,
    providers:Array.isArray(saved.providers)?saved.providers:base.providers,
    agents:Array.isArray(saved.agents)?saved.agents:base.agents,
    audit:Array.isArray(saved.audit)?saved.audit:[],
    plans:base.plans,
    planCatalogVersion:2
  };
  await saveState();
  return state;
}
async function saveState() {
  if(!state)return;
  if(remoteAdminEnabled){
    await adminDb<unknown>("/rest/v1/platform_settings?on_conflict=id",{
      method:"POST",
      headers:{Prefer:"resolution=merge-duplicates,return=minimal"},
      body:JSON.stringify({id:"admin-control",value:{providers:state.providers,agents:state.agents,audit:state.audit},updated_at:new Date().toISOString()})
    });
    return;
  }
  if(supabaseUrl||process.env.NODE_ENV==="production")throw new Error("Refusing to store platform settings in local JSON while Supabase is configured or in production.");
  const snapshot=JSON.stringify(state,null,2);
  const task=writeQueue.then(async()=>{
    await mkdir(path.dirname(statePath),{recursive:true});
    const temp=statePath+"."+randomBytes(6).toString("hex")+".tmp";
    await writeFile(temp,snapshot,"utf8");
    await rename(temp,statePath);
  });
  writeQueue=task.catch(()=>undefined);
  await task;
}
async function readPlanCatalog():Promise<Plan[]>{
  if(!remoteAdminEnabled)return (await loadState()).plans;
  const rows=await adminDb<Array<{id:string;name:string;monthly_price_tnd:string|number;active:boolean;entitlements:Record<string,unknown>}>>(
    "/rest/v1/subscription_plans?select=id,name,monthly_price_tnd,active,entitlements&order=id"
  );
  const base=defaults().plans;
  if(rows.length!==3||!base.every(p=>rows.some(row=>row.id===p.id)))throw new Error("Supabase plan catalogue must contain the three approved 1click plan IDs.");
  return base.map(fallback=>{
    const row=rows.find(item=>item.id===fallback.id)!;
    return {
      ...fallback,
      name:row.name,
      priceTnd:Number(row.monthly_price_tnd),
      active:row.active,
      costTargetTnd:Number(row.entitlements.monthly_direct_cost_target_tnd),
      limits:{
        workspaces:Number(row.entitlements.workspaces),
        socialChannels:Number(row.entitlements.social_channels),
        posts:Number(row.entitlements.posts_monthly),
        videoSeconds:Number(row.entitlements.video_seconds_monthly)
      }
    };
  });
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
  if(!remoteAdminEnabled){
    return res.json({
      platform:{status:"development",aiConfigured:Boolean(process.env.API_KEY&&process.env.API_BASE_URL),agents:s.agents.filter(a=>a.enabled).length,totalAgents:s.agents.length},
      workspace:{missions:0,contentAssets:0,reports:0},
      customers:{value:null,status:"not_connected",note:"Configure Supabase to read live customer counts."},
      billing:{mrrTnd:null,revenueTnd:null,paidSubscriptions:null,status:"not_connected",note:"Live billing metrics require the Supabase connection."},
      infrastructure:{status:"local-development",note:"Local JSON is development-only; production uses Supabase workspace storage."},
      updatedAt:new Date().toISOString()
    });
  }
  const [customers,missions,content,reports,subscriptions,payments]=await Promise.all([
    countRows("businesses"),
    countRows("workspace_records","&record_type=eq.missions"),
    countRows("workspace_records","&record_type=eq.content"),
    countRows("workspace_records","&record_type=eq.reports"),
    adminDb<Array<{plan_id:string;billing_interval:string}>>("/rest/v1/subscriptions?select=plan_id,billing_interval&status=eq.active&limit=5000"),
    adminDb<Array<{amount_tnd:string|number}>>("/rest/v1/payments?select=amount_tnd&status=eq.succeeded&limit=10000")
  ]);
  const plans=await readPlanCatalog();
  const planMap=new Map(plans.map(p=>[p.id,p.priceTnd||0]));
  const mrrTnd=subscriptions.reduce((sum,item)=>sum+(item.billing_interval==="annual"?(planMap.get(item.plan_id)||0)/12:(planMap.get(item.plan_id)||0)),0);
  const revenueTnd=payments.reduce((sum,item)=>sum+Number(item.amount_tnd||0),0);
  return res.json({
    platform:{status:"operational",aiConfigured:Boolean(process.env.API_KEY&&process.env.API_BASE_URL),agents:s.agents.filter(a=>a.enabled).length,totalAgents:s.agents.length},
    workspace:{missions,contentAssets:content,reports},
    customers:{value:customers,status:"connected"},
    billing:{mrrTnd,revenueTnd,paidSubscriptions:subscriptions.length,status:"records_connected",note:"MRR is calculated from active Supabase subscriptions and revenue from successful payment records; checkout and payment webhooks are not connected yet."},
    infrastructure:{status:"supabase",note:"Workspace profiles and records use Supabase with membership-based RLS; generated assets use a private workspace bucket."},
    updatedAt:new Date().toISOString()
  });
});
router.get("/plans",async (_req,res)=>res.json({plans:await readPlanCatalog()}));
router.put("/plans",async (req,res)=>{
  const incoming=req.body?.plans;
  const canonical=defaults().plans;
  if(!Array.isArray(incoming)||incoming.length!==3||!canonical.every(target=>incoming.some((p:Plan)=>p?.id===target.id)))
    return res.status(400).json({error:"Exactly Basic, Pro and Ultra plans are required."});
  for(const target of canonical){
    const candidate=incoming.find((p:Plan)=>p.id===target.id);
    if(typeof candidate.active!=="boolean"||candidate.name!==target.name||Number(candidate.priceTnd)!==target.priceTnd||candidate.costTargetTnd!==target.costTargetTnd||
      Object.entries(target.limits).some(([key,value])=>candidate.limits?.[key]!==value)){
      return res.status(400).json({error:"Plan prices, quotas and cost targets are locked to the approved 1click master plan. Only activation status can be changed."});
    }
  }
  if(remoteAdminEnabled){
    for(const candidate of incoming as Plan[]){
      await adminDb<unknown>(`/rest/v1/subscription_plans?id=eq.${encodeURIComponent(candidate.id)}`,{
        method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({active:candidate.active})
      });
    }
  }else{
    const current=await loadState();
    current.plans=canonical.map(target=>({...target,active:(incoming as Plan[]).find(p=>p.id===target.id)!.active}));
    await saveState();
  }
  await audit("plans.updated","Subscription plan activation updated; approved prices and quotas remain locked");
  return res.json({success:true,plans:await readPlanCatalog()});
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
