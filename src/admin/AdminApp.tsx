import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity, Bot, Building2, Check, ChevronRight,
  CircleDollarSign, Clock3, Command, CreditCard, Gauge, KeyRound, LayoutDashboard,
  LockKeyhole, LogOut, Menu, Plus, RefreshCw, Save, Server,
  ShieldCheck, Sparkles, Users, X, Zap,
} from "lucide-react";

type Section="overview"|"plans"|"providers"|"agents"|"customers"|"audit";
type Plan={id:string;name:string;priceTnd:number|null;billing:"monthly"|"annual";active:boolean;limits:Record<string,number>;features:string[]};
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
  {id:"customers",label:"Customers & billing",group:"BUSINESS",icon:Users},
  {id:"plans",label:"Plans & entitlements",group:"BUSINESS",icon:CreditCard},
  {id:"providers",label:"AI provider center",group:"AI OPERATIONS",icon:KeyRound},
  {id:"agents",label:"AI workforce",group:"AI OPERATIONS",icon:Bot},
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
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [mobileOpen,setMobileOpen]=useState(false);

  const refresh=useCallback(async()=>{
    const [o,p,v,a,l]=await Promise.all([
      request<Overview>("/api/admin/overview"),request<{plans:Plan[]}>("/api/admin/plans"),
      request<{providers:Provider[]}>("/api/admin/providers"),request<{agents:Agent[]}>("/api/admin/agents"),
      request<{events:AuditEvent[]}>("/api/admin/audit"),
    ]);
    setOverview(o);setPlans(p.plans);setProviders(v.providers);setAgents(a.agents);setEvents(l.events);
  },[]);
  useEffect(()=>{
    let active=true;
    request<{authenticated:boolean}>("/api/admin/auth/me")
      .then(async x=>{
        if(!active)return;
        setAuthenticated(x.authenticated);
        if(x.authenticated){
          try{await refresh();}
          catch(e){if(active)setError(e instanceof Error?e.message:"Could not load admin data.");}
        }
      })
      .catch(()=>{if(active)setAuthenticated(false);});
    return()=>{active=false;};
  },[refresh]);
  const active=nav.find(x=>x.id===section)!;
  const groups=useMemo(()=>Array.from(new Set(nav.map(x=>x.group))),[]);

  const login=async(e:FormEvent)=>{
    e.preventDefault();setBusy(true);setLoginError("");
    try{await request("/api/admin/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});setAuthenticated(true);setPassword("");}
    catch(e){setLoginError(e instanceof Error?e.message:"Unable to sign in.");}
    finally{setBusy(false);}
  };
  const logout=async()=>{await request("/api/admin/auth/logout",{method:"POST"});setAuthenticated(false);setSection("overview");};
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
            {metric("MONTHLY RECURRING REVENUE",money(overview.billing.mrrTnd),overview.billing.status==="not_connected"?"Connect billing to report real MRR":"Verified billing data",<CircleDollarSign size={18}/>,"violet")}
            {metric("ACTIVE CUSTOMERS",overview.customers.value===null?"—":String(overview.customers.value),overview.customers.status==="not_connected"?"Customer identity not connected":"Registered customer accounts",<Users size={18}/>,"blue")}
            {metric("AI MISSIONS",String(overview.workspace.missions),"Recorded workspace missions",<Bot size={18}/>,"cyan")}
            {metric("CONTENT ASSETS",String(overview.workspace.contentAssets),"Saved creative and content items",<Sparkles size={18}/>,"amber")}
          </div>
          <div className="overview-columns"><section className="surface-card operations-card"><div className="card-heading"><div><span className="eyebrow">SYSTEM HEALTH</span><h3>Operational status</h3></div><span className="subtle-badge"><i/> LIVE CHECK</span></div><div className="health-row"><div className="health-icon"><Server size={17}/></div><div><b>Application API</b><small>Backend health endpoint</small></div><span className="health-value good">Connected</span></div><div className="health-row"><div className="health-icon"><Zap size={17}/></div><div><b>AI runtime</b><small>{overview.platform.aiConfigured?"Server-side provider credentials detected":"Provider credentials not detected"}</small></div><span className={"health-value "+(overview.platform.aiConfigured?"good":"warning")}>{overview.platform.aiConfigured?"Configured":"Setup needed"}</span></div><div className="health-row"><div className="health-icon"><Gauge size={17}/></div><div><b>Data infrastructure</b><small>{overview.infrastructure.note}</small></div><span className="health-value warning">Prototype</span></div></section>
          <section className="surface-card readiness-card"><div className="card-heading"><div><span className="eyebrow">BUSINESS READINESS</span><h3>What needs connecting</h3></div><span className="readiness-count">02</span></div><div className="readiness-item"><div className="readiness-number">01</div><div><b>Customer accounts & billing</b><p>Connect identity, checkout, subscription lifecycle and webhooks before accepting payments.</p><button onClick={()=>go("customers")}>View integration status <ChevronRight size={14}/></button></div></div><div className="readiness-item"><div className="readiness-number">02</div><div><b>Production AI routing</b><p>Provider credentials are stored encrypted and now drive mission and creative requests.</p><button onClick={()=>go("providers")}>Configure providers <ChevronRight size={14}/></button></div></div></section></div>
          <div className="footnote"><Clock3 size={13}/> Last refreshed {new Date(overview.updatedAt).toLocaleString()} · Revenue and customer metrics are intentionally blank until real billing and identity systems are connected.</div>
        </div>}
        {section==="plans"&&<Plans plans={plans} setPlans={setPlans} save={save} busy={busy}/>}
        {section==="providers"&&<Providers providers={providers} setProviders={setProviders} save={save} busy={busy}/>}
        {section==="agents"&&<Agents agents={agents} setAgents={setAgents} providers={providers} save={save} busy={busy}/>}
        {section==="customers"&&<Customers/>}
        {section==="audit"&&<Audit events={events}/>}
      </div>
    </main>
  </div>;
}

function Plans({plans,setPlans,save,busy}:{plans:Plan[];setPlans:(v:Plan[])=>void;save:(p:string,b:unknown)=>void;busy:boolean}){
  const edit=(id:string,patch:Partial<Plan>)=>setPlans(plans.map(p=>p.id===id?{...p,...patch}:p));
  const limitKeys=[["missions","AI missions / month"],["chatMessages","AI chat messages / month"],["imageGenerations","Image generations / month"],["socialAccounts","Connected social accounts"],["scheduledPosts","Scheduled posts / month"]];
  return <div className="section-stack"><div className="section-intro"><div><h2>Subscription architecture</h2><p>Set your Basic, Pro and Ultra packaging. Prices remain unset until you decide your commercial strategy.</p></div><span className="tag">TND · MONTHLY</span></div><div className="plan-grid">{plans.map((p,i)=><article className={"plan-card plan-"+p.id} key={p.id}><div className="plan-card-top"><div><span className="plan-index">0{i+1} / SUBSCRIPTION</span><h3>{p.name}</h3></div><label className="switch"><input type="checkbox" checked={p.active} onChange={e=>edit(p.id,{active:e.target.checked})}/><span/></label></div><label className="form-label">Monthly price <span>TND</span><input type="number" min="0" step="0.1" placeholder="Set your price" value={p.priceTnd??""} onChange={e=>edit(p.id,{priceTnd:e.target.value===""?null:Number(e.target.value)})}/></label><div className="limits-heading">USAGE ALLOWANCES</div><div className="limit-list">{limitKeys.map(([key,label])=><label key={key}>{label}<input type="number" min="0" step="1" value={p.limits[key]??0} onChange={e=>edit(p.id,{limits:{...p.limits,[key]:Math.max(0,Number(e.target.value))}})}/></label>)}</div><div className="feature-note"><Check size={14}/>{p.features.length} included capabilities configured</div></article>)}</div><div className="save-row"><span><ShieldCheck size={15}/> Changes update platform configuration, not customer billing.</span><button className="primary-action" disabled={busy} onClick={()=>save("/api/admin/plans",{plans})}><Save size={15}/> Save subscription plans</button></div></div>;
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
function Customers(){return <div className="surface-card integration-panel"><div className="integration-art"><Building2 size={32}/></div><span className="eyebrow">COMMERCE INFRASTRUCTURE</span><h2>Customer & subscription operations</h2><p>Your current application has one shared business workspace. It does not yet have customer authentication, isolated tenant records, checkout, payment webhooks or a subscription ledger.</p><div className="integration-list"><div><Check size={15}/> Admin-only owner access</div><div><Clock3 size={15}/> Multi-tenant customer accounts — next phase</div><div><Clock3 size={15}/> Payment provider & recurring billing — next phase</div><div><Clock3 size={15}/> Invoices, refunds and subscription lifecycle — next phase</div></div><div className="integration-warning"><ShieldCheck size={16}/> No fake customers, transactions or revenue are shown. Payment collection must not be enabled until this layer is implemented and tested.</div></div>}
function Audit({events}:{events:AuditEvent[]}){return <div className="surface-card audit-card"><div className="card-heading"><div><span className="eyebrow">GOVERNANCE</span><h3>Recent administrative activity</h3></div><span className="tag">LAST 200 EVENTS</span></div>{events.length?events.map(e=><div className="audit-row" key={e.id}><div className="audit-icon"><ShieldCheck size={16}/></div><div><b>{e.action}</b><p>{e.detail}</p></div><time>{new Date(e.at).toLocaleString()}</time></div>):<div className="empty-state"><Activity size={24}/><b>No admin activity yet</b><span>Sign-ins and configuration changes will appear here.</span></div>}</div>}
