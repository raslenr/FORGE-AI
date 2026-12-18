import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity, Bot, Building2, Check, ChevronRight,
  CircleDollarSign, Clock3, Command, CreditCard, Gauge, KeyRound, LayoutDashboard,
  LockKeyhole, LogOut, Menu, Plus, RefreshCw, Save, Server,
  ShieldCheck, Sparkles, Users, X, Zap,
} from "lucide-react";

type Section="overview"|"customers"|"plans"|"providers"|"agents"|"operations"|"finance"|"analytics"|"settings"|"audit";
type LiveRow=Record<string,unknown>;
type PlatformSummary={configured:boolean;customers?:number|null;memberships?:number|null;activeSubscriptions?:number;subscriptions?:number|null;payments?:{count:number|null;succeededTnd:number;refundedTnd:number|null};invoices?:number|null;aiJobs?:number|null;pendingApprovals?:number|null;publishingJobs?:number|null;updatedAt?:string};
type FinanceData={configured:boolean;actual?:{collectedTnd:number;refundedTnd:number;expensesTnd:number;settledAiCostTnd:number;mrrTnd:number};estimates?:{aiCostTnd:number};payments?:LiveRow[];invoices?:LiveRow[];expenses?:LiveRow[];subscriptions?:LiveRow[];plans?:LiveRow[]};
type OperationsData={configured:boolean;jobs?:LiveRow[];approvals?:LiveRow[];publishing?:LiveRow[];assets?:LiveRow[];usage?:LiveRow[]};
type AnalyticsData={configured:boolean;totals?:Record<string,number>;usageByType?:LiveRow[];jobsByType?:LiveRow[]};
type Plan={id:string;name:string;priceTnd:number|null;annualPriceTnd?:number|null;billing:"monthly"|"annual";active:boolean;limits:Record<string,number>;features:string[]};
type Provider={id:string;name:string;endpoint:string;model:string;enabled:boolean;hasKey?:boolean;keyLast4?:string;apiKey?:string};
type Agent={id:string;name:string;enabled:boolean;providerId:string;model:string;dailyBudgetTnd:number|null};
type Overview={platform:{status:string;aiConfigured:boolean;agents:number;totalAgents:number};workspace:{missions:number;contentAssets:number;reports:number};customers:{value:number|null;status:string;note:string};billing:{mrrTnd:number|null;revenueTnd:number|null;paidSubscriptions:number|null;status:string;note:string};infrastructure:{status:string;note:string};updatedAt:string};
type AuditEvent={id:string;action:string;detail:string;at:string};

async function request<T>(url:string,init?:RequestInit):Promise<T>{
  const response=await fetch(url,{credentials:"same-origin",...init});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(payload.error||"Request failed");
  return payload as T;
}
const money=(v:number|null)=>v===null?"Not connected":new Intl.NumberFormat("en-TN",{style:"currency",currency:"TND",maximumFractionDigits:0}).format(v);
const nav:{id:Section;label:string;group:string;icon:typeof LayoutDashboard}[]=[
  {id:"overview",label:"Overview",group:"COMMAND",icon:LayoutDashboard},
  {id:"customers",label:"Customers & accounts",group:"BUSINESS",icon:Users},
  {id:"plans",label:"Plans & entitlements",group:"BUSINESS",icon:CreditCard},
  {id:"finance",label:"Finance & billing",group:"BUSINESS",icon:CircleDollarSign},
  {id:"providers",label:"AI provider center",group:"AI OPERATIONS",icon:KeyRound},
  {id:"agents",label:"AI workforce",group:"AI OPERATIONS",icon:Bot},
  {id:"operations",label:"Missions & publishing",group:"AI OPERATIONS",icon:Activity},
  {id:"analytics",label:"Analytics & reports",group:"INTELLIGENCE",icon:Gauge},
  {id:"settings",label:"Platform settings",group:"GOVERNANCE",icon:LockKeyhole},
  {id:"audit",label:"Security & audit",group:"GOVERNANCE",icon:ShieldCheck},
];

export default function AdminApp(){
  const [authenticated,setAuthenticated]=useState<boolean|null>(null);
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [loginError,setLoginError]=useState("");
  const [busy,setBusy]=useState(false);
  const [section,setSection]=useState<Section>("overview");
  const [overview,setOverview]=useState<Overview|null>(null);
  const [plans,setPlans]=useState<Plan[]>([]);
  const [providers,setProviders]=useState<Provider[]>([]);
  const [agents,setAgents]=useState<Agent[]>([]);
  const [events,setEvents]=useState<AuditEvent[]>([]);
  const [platformSummary,setPlatformSummary]=useState<PlatformSummary|null>(null);
  const [customers,setCustomers]=useState<LiveRow[]>([]);
  const [finance,setFinance]=useState<FinanceData|null>(null);
  const [operations,setOperations]=useState<OperationsData|null>(null);
  const [analytics,setAnalytics]=useState<AnalyticsData|null>(null);
  const [platformSettings,setPlatformSettings]=useState<LiveRow[]>([]);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [mobileOpen,setMobileOpen]=useState(false);

  const refresh=useCallback(async()=>{
    const [o,p,v,a,l,summary,c,fin,ops,ana,settings]=await Promise.all([
      request<Overview>("/api/admin/overview"),
      request<{plans:Plan[]}>("/api/admin/platform/plans").catch(()=>request<{plans:Plan[]}>("/api/admin/plans")),
      request<{providers:Provider[]}>("/api/admin/providers"),
      request<{agents:Agent[]}>("/api/admin/agents"),
      request<{events:AuditEvent[]}>("/api/admin/audit"),
      request<PlatformSummary>("/api/admin/platform/overview").catch(()=>({configured:false})),
      request<{customers:LiveRow[]}>("/api/admin/platform/customers").catch(()=>({customers:[]})),
      request<FinanceData>("/api/admin/platform/finance").catch(()=>({configured:false})),
      request<OperationsData>("/api/admin/platform/operations").catch(()=>({configured:false})),
      request<AnalyticsData>("/api/admin/platform/analytics").catch(()=>({configured:false})),
      request<{settings:LiveRow[]}>("/api/admin/platform/settings").catch(()=>({settings:[]})),
    ]);
    setOverview(o);setPlans(p.plans);setProviders(v.providers);setAgents(a.agents);setEvents(l.events);
    setPlatformSummary(summary);setCustomers(c.customers);setFinance(fin);setOperations(ops);setAnalytics(ana);setPlatformSettings(settings.settings);
  },[]);
  useEffect(()=>{
    let active=true;
    request<{authenticated:boolean}>("/api/admin/auth/me")
      .then(async x=>{
        if(!active)return;
        if(!x.authenticated){
          setAuthenticated(false);
          return;
        }
        setAuthenticated(true);
        try{await refresh();}
        catch(e){if(active)setError(e instanceof Error?e.message:"Could not load admin data.");}
      })
      .catch(()=>{
        if(active)setAuthenticated(false);
      });
    return()=>{active=false;};
  },[refresh]);
  const active=nav.find(x=>x.id===section)!;
  const groups=useMemo(()=>Array.from(new Set(nav.map(x=>x.group))),[]);

  const login=async(e:FormEvent)=>{
    e.preventDefault();setBusy(true);setLoginError("");
    try{await request("/api/admin/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});setAuthenticated(true);setPassword("");await refresh();}
    catch(e){setLoginError(e instanceof Error?e.message:"Unable to sign in.");}
    finally{setBusy(false);}
  };
  const logout=async()=>{try{await request("/api/admin/auth/logout",{method:"POST"});}finally{window.location.replace("/");}};
  const save=async(path:string,body:unknown)=>{
    setBusy(true);setError("");setNotice("");
    try{const result=await request<{runtime?:string}>(path,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});setNotice(result.runtime||"Changes saved.");await refresh();}
    catch(e){setError(e instanceof Error?e.message:"Could not save changes.");}
    finally{setBusy(false);}
  };
  const go=(id:Section)=>{setSection(id);setMobileOpen(false);setNotice("");setError("");};

  if(authenticated===null)return <div className="admin-loading"><div className="loading-orbit"/><span>SECURE ADMIN SESSION</span></div>;
  if(!authenticated)return <main className="login-screen">
    <div className="login-ambient"/><div className="login-card">
      <div className="brand-lockup"><div className="brand-symbol"><Command size={21}/></div><div><strong>1click</strong><span>CONTROL PLANE</span></div></div>
      <div className="login-eyebrow"><LockKeyhole size={14}/> RESTRICTED ACCESS</div>
      <h1>Welcome back.</h1><p>Sign in to manage your 1click platform.</p>
      <form onSubmit={login} className="login-form">
        <label>Administrator email<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="owner@yourcompany.com"/></label>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="Enter your admin password"/></label>
        {loginError&&<div className="inline-error"><X size={15}/>{loginError}</div>}
        <button className="primary-action" disabled={busy}>{busy?"Authenticating…":<>Access command center <ChevronRight size={16}/></>}</button>
      </form>
      <div className="login-foot"><ShieldCheck size={14}/> Owner-only session · HTTP-only secure cookie</div>
    </div>
  </main>;

  const metric=(label:string,value:string,sub:string,icon:ReactNode,kind="neutral")=><article className="metric-card"><div className="metric-top"><span>{label}</span><div className={"metric-icon "+kind}>{icon}</div></div><strong>{value}</strong><small>{sub}</small></article>;

  return <div className="admin-shell">
    <aside className={"sidebar "+(mobileOpen?"open":"")}>
      <div className="sidebar-brand"><div className="brand-symbol"><Command size={20}/></div><div><strong>1click</strong><span>SUPER ADMIN</span></div><button className="mobile-close" onClick={()=>setMobileOpen(false)}><X size={18}/></button></div>
      <div className="workspace-chip"><div className="workspace-avatar">1</div><div><b>Platform operations</b><span>Global workspace</span></div><span className="online-dot"/></div>
      <nav>{groups.map(group=><div className="nav-group" key={group}><div className="nav-label">{group}</div>{nav.filter(x=>x.group===group).map(item=><button key={item.id} className={"nav-item "+(section===item.id?"selected":"")} onClick={()=>go(item.id)}><item.icon size={17}/><span>{item.label}</span>{section===item.id&&<i/>}</button>)}</div>)}</nav>
      <div className="sidebar-bottom"><div className="secure-status"><span className="status-pulse"/><div><b>Admin session active</b><small>Protected control plane</small></div></div><button className="logout-button" onClick={logout}><LogOut size={16}/> Sign out</button></div>
    </aside>
    {mobileOpen&&<button className="mobile-scrim" onClick={()=>setMobileOpen(false)} aria-label="Close navigation"/>}
    <main className="admin-main">
      <header className="topbar"><button className="mobile-menu" onClick={()=>setMobileOpen(true)}><Menu size={19}/></button><div className="breadcrumbs"><span>1click</span><ChevronRight size={14}/><b>{active.label}</b></div><div className="topbar-right"><span className="live-indicator"><i/> CONTROL PLANE</span><div className="admin-avatar">O</div><span className="owner-label">Owner</span></div></header>
      <div className="page-content">
        <div className="page-heading"><div><div className="eyebrow">{active.group} / 1CLICK PLATFORM</div><h1>{section==="overview"?"Platform overview":active.label}</h1><p>{section==="overview"?"Your business, AI operations and platform health — in one place.":"Configure and monitor the systems that power your 1click business."}</p></div><button className="refresh-button" onClick={()=>refresh().catch(e=>setError(e.message))}><RefreshCw size={15}/> Refresh data</button></div>
        {notice&&<div className="notice"><Check size={16}/>{notice}</div>}{error&&<div className="inline-error"><X size={15}/>{error}</div>}
        {section==="overview"&&overview&&<div className="overview-page">
          <div className="hero-strip"><div className="hero-glow"/><div className="hero-copy"><div className="hero-label"><Sparkles size={13}/> YOUR PLATFORM COMMAND CENTER</div><h2>Build. Operate. <em>Scale.</em></h2><p>One control plane for your AI workforce, subscription business and customer experience.</p><div className="hero-meta"><span><i className="status-pulse"/> API {overview.platform.aiConfigured?"CONNECTED":"NOT CONFIGURED"}</span><span><Bot size={14}/> {overview.platform.agents}/{overview.platform.totalAgents} agents enabled</span></div></div><div className="hero-orb"><div className="orb-core"><Command size={48}/></div><div className="orb-ring ring-one"/><div className="orb-ring ring-two"/><div className="orb-node node-a"><Zap size={15}/></div><div className="orb-node node-b"><Activity size={15}/></div><div className="orb-node node-c"><ShieldCheck size={15}/></div></div></div>
          <div className="metrics-grid">
            {metric("REGISTERED BUSINESSES",platformSummary?.customers==null?"—":String(platformSummary.customers),"Live Supabase business records",<Building2 size={18}/>,"blue")}
            {metric("ACTIVE SUBSCRIPTIONS",platformSummary?.activeSubscriptions==null?"—":String(platformSummary.activeSubscriptions),"Paid/trialing subscription records",<CreditCard size={18}/>,"violet")}
            {metric("PAYMENTS COLLECTED",platformSummary?.payments?money(platformSummary.payments.succeededTnd):"—","Successful payment records only",<CircleDollarSign size={18}/>,"cyan")}
            {metric("PENDING APPROVALS",platformSummary?.pendingApprovals==null?"—":String(platformSummary.pendingApprovals),"Customer decisions awaiting approval",<ShieldCheck size={18}/>,"amber")}
          </div>
          <div className="metrics-grid">
            {metric("AI JOBS",platformSummary?.aiJobs==null?"—":String(platformSummary.aiJobs),"Recorded background AI jobs",<Bot size={18}/>,"cyan")}
            {metric("INVOICES",platformSummary?.invoices==null?"—":String(platformSummary.invoices),"Recorded invoice documents",<CreditCard size={18}/>,"amber")}
            {metric("PUBLISHING JOBS",platformSummary?.publishingJobs==null?"—":String(platformSummary.publishingJobs),"Publishing queue records",<Activity size={18}/>,"blue")}
            {metric("WORKSPACE MEMBERS",platformSummary?.memberships==null?"—":String(platformSummary.memberships),"Real membership records",<Users size={18}/>,"violet")}
          </div>
          <div className="overview-columns"><section className="surface-card operations-card"><div className="card-heading"><div><span className="eyebrow">SYSTEM HEALTH</span><h3>Operational status</h3></div><span className="subtle-badge"><i/> LIVE CHECK</span></div><div className="health-row"><div className="health-icon"><Server size={17}/></div><div><b>Application API</b><small>Backend health endpoint</small></div><span className="health-value good">Connected</span></div><div className="health-row"><div className="health-icon"><Zap size={17}/></div><div><b>AI runtime</b><small>{overview.platform.aiConfigured?"Server-side provider credentials detected":"Provider credentials not detected"}</small></div><span className={"health-value "+(overview.platform.aiConfigured?"good":"warning")}>{overview.platform.aiConfigured?"Configured":"Setup needed"}</span></div><div className="health-row"><div className="health-icon"><Gauge size={17}/></div><div><b>Data infrastructure</b><small>{overview.infrastructure.note}</small></div><span className="health-value warning">Prototype</span></div></section>
          <section className="surface-card readiness-card"><div className="card-heading"><div><span className="eyebrow">BUSINESS READINESS</span><h3>What needs connecting</h3></div><span className="readiness-count">02</span></div><div className="readiness-item"><div className="readiness-number">01</div><div><b>Customer accounts & billing</b><p>Customer authentication, workspaces and tenant isolation exist. Connect verified checkout and payment webhooks before accepting payments.</p><button onClick={()=>go("customers")}>View integration status <ChevronRight size={14}/></button></div></div><div className="readiness-item"><div className="readiness-number">02</div><div><b>AI provider routing</b><p>Agent enablement and selected text-model providers are enforced by the mission runtime. Confirm image-model compatibility and add metering before production scale.</p><button onClick={()=>go("providers")}>Configure providers <ChevronRight size={14}/></button></div></div></section></div>
          <div className="footnote"><Clock3 size={13}/> Last refreshed {new Date(overview.updatedAt).toLocaleString()} · Metrics come from Supabase. Empty tables are shown as zero; estimates and actuals are kept separate.</div>
        </div>}
        {section==="plans"&&<Plans plans={plans} setPlans={setPlans} save={save} busy={busy}/>}
        {section==="providers"&&<Providers providers={providers} setProviders={setProviders} save={save} busy={busy}/>}
        {section==="agents"&&<Agents agents={agents} setAgents={setAgents} providers={providers} save={save} busy={busy}/>}
        {section==="customers"&&<Customers customers={customers} refresh={refresh} setNotice={setNotice} setError={setError}/>}
        {section==="finance"&&<FinancePanel finance={finance} refresh={refresh} setNotice={setNotice} setError={setError}/>}
        {section==="operations"&&<OperationsPanel data={operations}/>}
        {section==="analytics"&&<AnalyticsPanel data={analytics}/>}
        {section==="settings"&&<SettingsPanel settings={platformSettings} refresh={refresh} setNotice={setNotice} setError={setError}/>}
        {section==="audit"&&<Audit events={events}/>}
      </div>
    </main>
  </div>;
}

function Plans({plans,setPlans,save,busy}:{plans:Plan[];setPlans:(v:Plan[])=>void;save:(p:string,b:unknown)=>void;busy:boolean}){
  const edit=(id:string,patch:Partial<Plan>)=>setPlans(plans.map(p=>p.id===id?{...p,...patch}:p));
  const limitKeys=[["contentDrafts","Content drafts / month"],["socialAccounts","Connected social accounts"],["scheduledPosts","Scheduled posts / month"],["posts","Posts / month"],["videoSeconds","Included video seconds / month"]];
  return <div className="section-stack"><div className="section-intro"><div><h2>Subscription architecture</h2><p>Manage the live Basic, Pro and Ultra plans, TND prices and usage entitlements stored in Supabase.</p></div><span className="tag">TND · MONTHLY</span></div><div className="plan-grid">{plans.map((p,i)=><article className={"plan-card plan-"+p.id} key={p.id}><div className="plan-card-top"><div><span className="plan-index">0{i+1} / SUBSCRIPTION</span><h3>{p.name}</h3></div><label className="switch"><input type="checkbox" checked={p.active} onChange={e=>edit(p.id,{active:e.target.checked})}/><span/></label></div><label className="form-label">Monthly price <span>TND</span><input type="number" min="0" step="0.001" placeholder="Monthly price" value={p.priceTnd??""} onChange={e=>edit(p.id,{priceTnd:e.target.value===""?null:Number(e.target.value)})}/></label><label className="form-label">Annual price <span>TND</span><input type="number" min="0" step="0.001" placeholder="Annual price" value={p.annualPriceTnd??""} onChange={e=>edit(p.id,{annualPriceTnd:e.target.value===""?null:Number(e.target.value)})}/></label><div className="limits-heading">USAGE ALLOWANCES</div><div className="limit-list">{limitKeys.map(([key,label])=><label key={key}>{label}<input type="number" min="0" step="1" value={p.limits[key]??0} onChange={e=>edit(p.id,{limits:{...p.limits,[key]:Math.max(0,Number(e.target.value))}})}/></label>)}</div><div className="feature-note"><Check size={14}/>{p.features.length} included capabilities configured</div></article>)}</div><div className="save-row"><span><ShieldCheck size={15}/> Changes update the live subscription plan catalog in Supabase. Existing subscriptions are not retroactively charged.</span><button className="primary-action" disabled={busy} onClick={()=>save("/api/admin/platform/plans",{plans})}><Save size={15}/> Save subscription plans</button></div></div>;
}
function Providers({providers,setProviders,save,busy}:{providers:Provider[];setProviders:(v:Provider[])=>void;save:(p:string,b:unknown)=>void;busy:boolean}){
  const [testing,setTesting]=useState<string|null>(null);
  const [testResults,setTestResults]=useState<Record<string,{ok:boolean;text:string}>>({});
  const edit=(id:string,patch:Partial<Provider>)=>setProviders(providers.map(p=>p.id===id?{...p,...patch}:p));
  const add=()=>setProviders([...providers,{id:"provider-"+Math.random().toString(36).slice(2,8),name:"New AI provider",endpoint:"",model:"",enabled:false,apiKey:""}]);
  const test=async(id:string)=>{
    setTesting(id);setTestResults(current=>({...current,[id]:{ok:false,text:"Testing provider…"}}));
    try{
      const result=await request<{provider:string;model:string;message:string}>("/api/admin/providers/test",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({providerId:id})});
      setTestResults(current=>({...current,[id]:{ok:true,text:result.message+" · "+result.model}}));
    }catch(error){
      setTestResults(current=>({...current,[id]:{ok:false,text:error instanceof Error?error.message:"Provider test failed."}}));
    }finally{setTesting(null);}
  };
  return <div className="section-stack">
    <div className="section-intro"><div><h2>Provider credentials & routing</h2><p>Manage server-side provider connections. Secret values are never returned to this browser.</p></div><button className="secondary-action" onClick={add}><Plus size={15}/> Add provider</button></div>
    <div className="security-callout"><LockKeyhole size={18}/><div><b>Encrypted credential vault</b><p>API keys are encrypted at rest using AES-256-GCM. The live AI runtime now reads these saved credentials and applies provider/model assignments to each specialist.</p></div></div>
    {providers.map(p=><article className="surface-card provider-card" key={p.id}>
      <div className="provider-heading"><div className="provider-mark"><KeyRound size={18}/></div><div><h3>{p.name}</h3><small>{p.hasKey?"Credential saved · ending "+p.keyLast4:"No credential saved"}</small></div><label className="switch"><input type="checkbox" checked={p.enabled} onChange={e=>edit(p.id,{enabled:e.target.checked})}/><span/></label></div>
      <div className="provider-fields">
        <label className="form-label">Provider name<input value={p.name} onChange={e=>edit(p.id,{name:e.target.value})}/></label>
        <label className="form-label">Base URL<input value={p.endpoint} onChange={e=>edit(p.id,{endpoint:e.target.value})} placeholder="https://api.provider.com/v1"/></label>
        <label className="form-label">Model ID<input value={p.model} onChange={e=>edit(p.id,{model:e.target.value})} placeholder="model-name"/></label>
        <label className="form-label">API key<input type="password" autoComplete="new-password" value={p.apiKey||""} onChange={e=>edit(p.id,{apiKey:e.target.value})} placeholder={p.hasKey?"Saved securely · enter to rotate":"Paste provider API key"}/></label>
      </div>
      <div className="provider-test-row"><button className="secondary-action" disabled={busy||testing!==null||!p.enabled||!p.hasKey} onClick={()=>test(p.id)}><Zap size={14}/>{testing===p.id?"Testing…":"Test connection"}</button>{testResults[p.id]&&<span className={testResults[p.id].ok?"provider-test-success":"provider-test-error"}>{testResults[p.id].text}</span>}</div>
    </article>)}
    <div className="save-row"><span><ShieldCheck size={15}/> Save changes before testing a newly entered key.</span><button className="primary-action" disabled={busy} onClick={()=>save("/api/admin/providers",{providers})}><Save size={15}/> Save provider settings</button></div>
  </div>;
}
function Agents({agents,setAgents,providers,save,busy}:{agents:Agent[];setAgents:(v:Agent[])=>void;providers:Provider[];save:(p:string,b:unknown)=>void;busy:boolean}){
  const edit=(id:string,patch:Partial<Agent>)=>setAgents(agents.map(a=>a.id===id?{...a,...patch}:a));
  return <div className="section-stack"><div className="section-intro"><div><h2>Your coordinated AI department</h2><p>Assign a provider and optional model override to each specialist. These settings are applied by the live mission pipeline.</p></div><span className="tag">{agents.filter(a=>a.enabled).length} / 8 ENABLED</span></div><div className="agent-grid">{agents.map((a,i)=><article className="surface-card agent-card" key={a.id}><div className="agent-top"><div className="agent-number">0{i+1}</div><label className="switch"><input type="checkbox" checked={a.enabled} onChange={e=>edit(a.id,{enabled:e.target.checked})}/><span/></label></div><h3>{a.name}</h3><div className="agent-fields"><label className="form-label">Provider<select value={a.providerId} onChange={e=>edit(a.id,{providerId:e.target.value})}><option value="default">Current default</option>{providers.filter(p=>p.id!=="default").map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label className="form-label">Model override<input value={a.model} onChange={e=>edit(a.id,{model:e.target.value})} placeholder="Use provider default"/></label><label className="form-label">Daily budget (TND)<input type="number" min="0" value={a.dailyBudgetTnd??""} placeholder="No limit set" onChange={e=>edit(a.id,{dailyBudgetTnd:e.target.value===""?null:Number(e.target.value)})}/></label></div></article>)}</div><div className="save-row"><span><ShieldCheck size={15}/> Provider and model routing is active. Enable switches and daily budget limits are configuration-only for now.</span><button className="primary-action" disabled={busy} onClick={()=>save("/api/admin/agents",{agents})}><Save size={15}/> Save workforce settings</button></div></div>;
}
function Customers({customers,refresh,setNotice,setError}:{customers:LiveRow[];refresh:()=>Promise<void>;setNotice:(v:string)=>void;setError:(v:string)=>void}){
  const [busyId,setBusyId]=useState("");
  const [search,setSearch]=useState("");
  const filtered=customers.filter((c)=>`${String(c.name||"")} ${String(c.slug||"")} ${String(c.owner_email||"")}`.toLowerCase().includes(search.toLowerCase()));
  const changeStatus=async(c:LiveRow,status:string)=>{
    const id=String(c.id||"");if(!id)return;
    setBusyId(id);setError("");setNotice("");
    try{await request(`/api/admin/platform/customers/${encodeURIComponent(id)}/status`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({status})});setNotice(`Workspace status changed to ${status}.`);await refresh();}
    catch(e){setError(e instanceof Error?e.message:"Could not update workspace status.");}
    finally{setBusyId("");}
  };
  return <div className="section-stack">
    <div className="section-intro"><div><h2>Customer accounts & workspaces</h2><p>Live business workspaces, owner accounts, memberships and subscription state from Supabase.</p></div><span className="tag">{customers.length} LOADED</span></div>
    <div className="surface-card"><div className="card-heading"><div><span className="eyebrow">TENANT DIRECTORY</span><h3>Registered business workspaces</h3></div><input aria-label="Search customers" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search business or owner…" style={{maxWidth:260}}/></div>
      {filtered.length?<div className="table-wrap"><table className="admin-table"><thead><tr><th>Business</th><th>Owner</th><th>Members</th><th>Subscription</th><th>Status</th><th>Controls</th></tr></thead><tbody>{filtered.map(c=><tr key={String(c.id)}><td><b>{String(c.name||"Unnamed business")}</b><small>{String(c.slug||c.id||"")}</small></td><td>{String(c.owner_email||"Email unavailable")}</td><td>{String(c.member_count??0)}</td><td>{c.subscription?`${String((c.subscription as LiveRow).plan_id)} · ${String((c.subscription as LiveRow).status)}`:"No subscription"}</td><td><span className={"status-pill "+String(c.status||"unknown")}>{String(c.status||"unknown")}</span></td><td><button className="secondary-action" disabled={busyId===String(c.id)} onClick={()=>changeStatus(c,String(c.status)==="suspended"?"active":"suspended")}>{busyId===String(c.id)?"Saving…":String(c.status)==="suspended"?"Reactivate":"Suspend"}</button></td></tr>)}</tbody></table></div>:<div className="empty-state"><Building2 size={24}/><b>No matching customer workspaces</b><span>Customer records appear here when real businesses register.</span></div>}
    </div>
    <div className="integration-warning"><ShieldCheck size={16}/> Suspension changes the business workspace status only. It does not delete the account, cancel a subscription, or trigger a payment action.</div>
  </div>;
}
function FinancePanel({finance,refresh,setNotice,setError}:{finance:FinanceData|null;refresh:()=>Promise<void>;setNotice:(v:string)=>void;setError:(v:string)=>void}){
  const [category,setCategory]=useState("other");
  const [description,setDescription]=useState("");
  const [amount,setAmount]=useState("");
  const [expenseDate,setExpenseDate]=useState(new Date().toISOString().slice(0,10));
  const [savingExpense,setSavingExpense]=useState(false);
  const addExpense=async(e:FormEvent)=>{
    e.preventDefault();setSavingExpense(true);setError("");setNotice("");
    try{
      await request("/api/admin/platform/expenses",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({category,description,amount_tnd:Number(amount),expense_date:expenseDate})});
      setDescription("");setAmount("");setNotice("Expense recorded in the platform ledger.");await refresh();
    }catch(error){setError(error instanceof Error?error.message:"Could not record expense.");}
    finally{setSavingExpense(false);}
  };
  if(!finance?.configured)return <div className="surface-card integration-panel"><h2>Finance data is not connected</h2><p>Configure the Supabase server secret to read billing records. No financial figures are fabricated.</p></div>;
  const actual=finance.actual||{collectedTnd:0,refundedTnd:0,expensesTnd:0,settledAiCostTnd:0,mrrTnd:0};
  const estimates=finance.estimates||{aiCostTnd:0};
  return <div className="section-stack"><div className="section-intro"><div><h2>Finance & subscription ledger</h2><p>Actual payments, refunds, expenses and settled AI costs are separated from estimates.</p></div><span className="tag">TND · ACTUALS</span></div>
    <form className="surface-card provider-card" onSubmit={addExpense}><div className="card-heading"><div><span className="eyebrow">COST CONTROL</span><h3>Record an operating expense</h3></div></div><div className="provider-fields"><label className="form-label">Category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="ai_text">AI text</option><option value="image_generation">Image generation</option><option value="video_generation">Video generation</option><option value="hosting">Hosting</option><option value="database">Database</option><option value="payment_fees">Payment fees</option><option value="other">Other</option></select></label><label className="form-label">Description<input value={description} onChange={e=>setDescription(e.target.value)} required minLength={2} maxLength={240}/></label><label className="form-label">Amount (TND)<input type="number" min="0.001" step="0.001" value={amount} onChange={e=>setAmount(e.target.value)} required/></label><label className="form-label">Date<input type="date" value={expenseDate} onChange={e=>setExpenseDate(e.target.value)} required/></label></div><button className="primary-action" disabled={savingExpense}>{savingExpense?"Saving…":"Record expense"}</button></form>
    <div className="metrics-grid">{[["MRR",actual.mrrTnd],["Collected",actual.collectedTnd],["Refunded",actual.refundedTnd],["Recorded expenses",actual.expensesTnd],["Settled AI cost",actual.settledAiCostTnd],["Estimated AI cost",estimates.aiCostTnd]].map(([label,value])=><article className="metric-card" key={String(label)}><div className="metric-top"><span>{String(label)}</span><div className="metric-icon violet"><CircleDollarSign size={18}/></div></div><strong>{money(Number(value))}</strong><small>{label==="Estimated AI cost"?"Estimated · recent 1,000 ledger rows":label==="MRR"?"Full active subscription aggregate":label==="Collected"?"Full successful-payment aggregate":label==="Refunded"?"Recent 500 payment rows":label==="Recorded expenses"?"Recent 500 expense rows":"Recent 1,000 settled usage rows"}</small></article>)}</div>
    <div className="surface-card"><div className="card-heading"><div><span className="eyebrow">PAYMENT LEDGER</span><h3>Recent payments</h3></div><span className="tag">{finance.payments?.length||0} RECORDS</span></div><DataTable rows={finance.payments||[]} columns={["created_at","amount_tnd","status","provider","provider_reference"]}/></div>
    <div className="surface-card"><div className="card-heading"><div><span className="eyebrow">INVOICING</span><h3>Invoices</h3></div><span className="tag">{finance.invoices?.length||0} RECORDS</span></div><DataTable rows={finance.invoices||[]} columns={["invoice_number","status","total_tnd","issued_at","paid_at"]}/></div>
    <div className="surface-card"><div className="card-heading"><div><span className="eyebrow">OPERATING COSTS</span><h3>Recorded expenses</h3></div><span className="tag">{finance.expenses?.length||0} RECORDS</span></div><DataTable rows={finance.expenses||[]} columns={["expense_date","category","description","amount_tnd"]}/></div>
    <div className="integration-warning"><ShieldCheck size={16}/> Checkout, refunds and recurring charges remain disabled until the payment provider integration and verified webhook lifecycle are implemented.</div>
  </div>;
}
function OperationsPanel({data}:{data:OperationsData|null}){
  if(!data?.configured)return <div className="surface-card integration-panel"><h2>Operations data is not connected</h2><p>Supabase server access is required to inspect the job queue, approvals and publishing pipeline.</p></div>;
  return <div className="section-stack"><div className="section-intro"><div><h2>AI missions & publishing operations</h2><p>Inspect real AI jobs, customer approvals, generated assets and publishing queue status.</p></div><span className="tag">LIVE QUEUE DATA</span></div>
    <div className="surface-card"><div className="card-heading"><h3>AI jobs</h3><span className="tag">{data.jobs?.length||0} RECENT</span></div><DataTable rows={data.jobs||[]} columns={["created_at","job_type","status","provider","model","estimated_cost_tnd","actual_cost_tnd","error_code"]}/></div>
    <div className="surface-card"><div className="card-heading"><h3>Approval requests</h3><span className="tag">{(data.approvals||[]).filter(x=>x.status==="pending").length} PENDING</span></div><DataTable rows={data.approvals||[]} columns={["requested_at","action_type","subject_type","status","decision_note","expires_at"]}/></div>
    <div className="surface-card"><div className="card-heading"><h3>Publishing queue</h3><span className="tag">{data.publishing?.length||0} RECENT</span></div><DataTable rows={data.publishing||[]} columns={["created_at","channel","status","scheduled_at","published_at","error_message"]}/></div>
    <div className="surface-card"><div className="card-heading"><h3>Generated assets</h3><span className="tag">{data.assets?.length||0} RECENT</span></div><DataTable rows={data.assets||[]} columns={["created_at","asset_type","provider","model","mime_type","file_size_bytes"]}/></div>
    <div className="integration-warning"><ShieldCheck size={16}/> Publishing and advertising spend remain gated by the customer's explicit approval. This panel is observational and does not bypass approval requests.</div>
  </div>;
}
function AnalyticsPanel({data}:{data:AnalyticsData|null}){
  if(!data?.configured)return <div className="surface-card integration-panel"><h2>Analytics are not connected</h2><p>Real usage and cost events will appear here after they are recorded.</p></div>;
  const totals=data.totals||{};
  return <div className="section-stack"><div className="section-intro"><div><h2>Usage, performance & cost analytics</h2><p>Aggregates from the latest 5,000 usage events and AI jobs. This is a recent sample, not a lifetime total.</p></div><span className="tag">DATABASE AGGREGATES</span></div>
    <div className="metrics-grid">{Object.entries(totals).map(([key,value])=><article className="metric-card" key={key}><div className="metric-top"><span>{key.replace(/([A-Z])/g," $1").toUpperCase()}</span><div className="metric-icon cyan"><Gauge size={18}/></div></div><strong>{key.toLowerCase().includes("tnd")?money(value):value.toLocaleString()}</strong><small>Recorded database value</small></article>)}</div>
    <div className="surface-card"><div className="card-heading"><h3>Usage by event type</h3></div><DataTable rows={data.usageByType||[]} columns={["eventType","events","quantity","estimatedCostTnd"]}/></div>
    <div className="surface-card"><div className="card-heading"><h3>AI jobs by type</h3></div><DataTable rows={data.jobsByType||[]} columns={["jobType","count"]}/></div>
  </div>;
}
function SettingsPanel({settings,refresh,setNotice,setError}:{settings:LiveRow[];refresh:()=>Promise<void>;setNotice:(v:string)=>void;setError:(v:string)=>void}){
  const [maintenanceDraft,setMaintenanceDraft]=useState<boolean|null>(null);
  const [flagsDraft,setFlagsDraft]=useState<Record<string,boolean>|null>(null);
  const maintenanceRow=settings.find(x=>x.id==="maintenance_mode");
  const flagsRow=settings.find(x=>x.id==="feature_flags");
  const storedMaintenance=maintenanceRow?.value&&typeof maintenanceRow.value==="object"
    ? Boolean((maintenanceRow.value as LiveRow).enabled) : false;
  const storedFlags: Record<string,boolean> = flagsRow?.value&&typeof flagsRow.value==="object"
    ? {...(flagsRow.value as Record<string,boolean>),checkout:false,publishing:false}
    : {customer_signup:true,ai_generation:true,publishing:false,checkout:false};
  const maintenance=maintenanceDraft??storedMaintenance;
  const flags=flagsDraft??storedFlags;
  const saveSetting=async(id:string,value:Record<string,unknown>)=>{
    setError("");setNotice("");
    try{await request(`/api/admin/platform/settings/${encodeURIComponent(id)}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({value})});setNotice(`${id} saved.`);await refresh();}
    catch(e){setError(e instanceof Error?e.message:"Could not save platform setting.");}
  };
  return <div className="section-stack"><div className="section-intro"><div><h2>Platform controls</h2><p>Server-side feature flags and maintenance mode. These settings do not activate payments or publish content.</p></div><span className="tag">{settings.length} STORED SETTINGS</span></div>
    <div className="surface-card provider-card"><div className="card-heading"><div><span className="eyebrow">AVAILABILITY</span><h3>Maintenance mode</h3></div><label className="switch"><input type="checkbox" checked={maintenance} onChange={e=>setMaintenanceDraft(e.target.checked)}/><span/></label></div><p>When enabled, customer API requests are blocked with a maintenance response. Admin access and account recovery endpoints remain available.</p><button className="primary-action" onClick={()=>saveSetting("maintenance_mode",{enabled:maintenance})}>Save maintenance setting</button></div>
    <div className="surface-card provider-card"><div className="card-heading"><div><span className="eyebrow">FEATURE MANAGEMENT</span><h3>Feature flags</h3></div></div>{Object.entries(flags).map(([key,value])=><div className="health-row" key={key}><span>{key.replace(/_/g," ")}{(key==="publishing"||key==="checkout")?" · integration not enabled":""}</span><label className="switch"><input type="checkbox" checked={Boolean(value)} disabled={key==="publishing"||key==="checkout"} onChange={e=>setFlagsDraft({...flags,[key]:e.target.checked})}/><span/></label></div>)}<button className="primary-action" onClick={()=>saveSetting("feature_flags",flags)}>Save feature flags</button></div>
    <div className="integration-warning"><ShieldCheck size={16}/> Customer signup and AI generation flags are enforced by the API. Checkout and publishing remain locked off because those external integrations are not implemented.</div>
  </div>;
}
function DataTable({rows,columns}:{rows:LiveRow[];columns:string[]}){
  return rows.length?<div className="table-wrap"><table className="admin-table"><thead><tr>{columns.map(c=><th key={c}>{c.replace(/_/g," ")}</th>)}</tr></thead><tbody>{rows.slice(0,100).map((r,i)=><tr key={String(r.id||i)}>{columns.map(c=><td key={c}>{r[c]===null||r[c]===undefined?"—":typeof r[c]==="object"?JSON.stringify(r[c]):String(r[c])}</td>)}</tr>)}</tbody></table></div>:<div className="empty-state"><Activity size={22}/><b>No records yet</b><span>Nothing has been recorded in this section.</span></div>;
}
function Audit({events}:{events:AuditEvent[]}){return <div className="surface-card audit-card"><div className="card-heading"><div><span className="eyebrow">GOVERNANCE</span><h3>Recent administrative activity</h3></div><span className="tag">LAST 200 EVENTS</span></div>{events.length?events.map(e=><div className="audit-row" key={e.id}><div className="audit-icon"><ShieldCheck size={16}/></div><div><b>{e.action}</b><p>{e.detail}</p></div><time>{new Date(e.at).toLocaleString()}</time></div>):<div className="empty-state"><Activity size={24}/><b>No admin activity yet</b><span>Sign-ins and configuration changes will appear here.</span></div>}</div>}
