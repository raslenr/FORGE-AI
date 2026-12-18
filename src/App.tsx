import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity, ArrowRight, BarChart3, Bell, BookOpen, Bot, CalendarDays,
  CheckCircle2, ChevronDown, Circle,   Copy, Download, FileText,
  Globe2, ImagePlus, LayoutDashboard, Loader2, Menu, Megaphone,
  MessageSquare, Plus, Rocket, Settings, ShieldCheck, Sparkles, LogOut,
  Target, Trash2, WandSparkles, X,
} from "lucide-react";
import "./App.css";
import "./premium-theme.css";
import { authHeaders, clearSession } from "./auth-session";

type RecordItem = Record<string, unknown> & { id: string };
type AgentStatus = "pending" | "working" | "completed" | "revision";
type Agent = { id: string; name: string; short: string; description: string; status: AgentStatus; output?: string };

const initialAgents: Agent[] = [
  { id: "cmo", name: "Chief Marketing Officer", short: "CMO", description: "Strategy & coordination", status: "pending" },
  { id: "market-intelligence", name: "Market Intelligence Specialist", short: "MI", description: "Market & competitors", status: "pending" },
  { id: "brand-strategist", name: "Brand Strategist", short: "BS", description: "Positioning & identity", status: "pending" },
  { id: "social-media", name: "Social Media Director", short: "SM", description: "Social content strategy", status: "pending" },
  { id: "creative-director", name: "Creative Director", short: "CD", description: "Campaign concepts", status: "pending" },
  { id: "seo-content", name: "SEO & Content Specialist", short: "SEO", description: "Search & content", status: "pending" },
  { id: "performance-marketing", name: "Performance Marketing Specialist", short: "PM", description: "Advertising strategy", status: "pending" },
  { id: "auditor", name: "Growth Analyst & Auditor", short: "GA", description: "Quality & growth review", status: "pending" },
];

const navigation = [
  ["Overview", LayoutDashboard], ["Missions", Target], ["Brand Center", BookOpen],
  ["Content Studio", WandSparkles], ["Marketing Calendar", CalendarDays],
  ["Advertising", Megaphone], ["Analytics", BarChart3], ["Reports", FileText],
] as const;

const translations = {
  English: { overview: "Overview", missions: "Missions", brand: "Brand Center", content: "Content Studio", calendar: "Marketing Calendar", advertising: "Advertising", analytics: "Analytics", reports: "Reports", settings: "Settings", newMission: "New mission" },
  French: { overview: "Vue d'ensemble", missions: "Missions", brand: "Centre de marque", content: "Studio de contenu", calendar: "Calendrier marketing", advertising: "Publicite", analytics: "Analytiques", reports: "Rapports", settings: "Parametres", newMission: "Nouvelle mission" },
  Arabic: { overview: "نظرة عامة", missions: "المهام", brand: "مركز العلامة التجارية", content: "استوديو المحتوى", calendar: "التقويم التسويقي", advertising: "الإعلانات", analytics: "التحليلات", reports: "التقارير", settings: "الإعدادات", newMission: "مهمة جديدة" },
};

async function api<T = unknown>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...options, headers: authHeaders(options?.headers) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((payload as { error?: string }).error || `Request failed (${response.status})`);
  return payload as T;
}

function BrandCenter({ notify }: { notify: (text: string) => void }) {
  const [brand, setBrand] = useState<Record<string, string>>({ businessName: "", industry: "", description: "", website: "", location: "", audience: "", goals: "", positioning: "", mission: "", vision: "", valueProposition: "", personality: "", tone: "", story: "", keyMessages: "", usp: "", primaryColor: "#4169E1", secondaryColor: "#159B70", typography: "", visualDirection: "", guidelines: "" });
  const [error, setError] = useState(""); const [logo, setLogo] = useState("");
  useEffect(() => {
    api<{ brand: Record<string, unknown> }>("/api/brand").then((p) => {
      const strings = Object.fromEntries(Object.entries(p.brand).filter(([, value]) => typeof value === "string")) as Record<string, string>;
      setBrand((current) => ({ ...current, ...strings }));
      if (typeof p.brand.logo === "string") setLogo(p.brand.logo);
    }).catch(() => undefined);
  }, []);
  const save = async (event: FormEvent) => { event.preventDefault(); setError(""); try { await api("/api/brand", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...brand, logo }) }); notify("Brand profile saved."); } catch (err) { setError(err instanceof Error ? err.message : "Could not save brand profile."); } };
  const field = (key: string, label: string, type: "input" | "textarea" = "input") => <label className="field"><span>{label}</span>{type === "textarea" ? <textarea rows={3} value={brand[key] || ""} onChange={(e) => setBrand({ ...brand, [key]: e.target.value })} /> : <input value={brand[key] || ""} onChange={(e) => setBrand({ ...brand, [key]: e.target.value })} />}</label>;
  return <><PageHeader eyebrow="BRAND MANAGEMENT" title="Brand Center" subtitle="Create one consistent brand context for every agent and piece of content." /><form onSubmit={save}><div className="module-grid"><section className="panel module-panel"><div className="panel-heading"><div><div className="section-kicker">BUSINESS PROFILE</div><h2>Core information</h2></div></div><div className="form-grid">{field("businessName", "Business name")}{field("industry", "Industry")}{field("website", "Website")}{field("location", "Location")}{field("audience", "Target audience")}<div className="field full"><span>Logo</span><input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => setLogo(String(reader.result)); reader.readAsDataURL(file); }} />{logo && <img className="logo-preview" src={logo} alt="Business logo preview" />}</div></div><div className="form-grid bottom-fields">{field("description", "Description", "textarea")}{field("goals", "Business goals", "textarea")}</div></section><section className="panel module-panel"><div className="panel-heading"><div><div className="section-kicker">BRAND IDENTITY</div><h2>Positioning and voice</h2></div></div><div className="form-grid">{field("positioning", "Positioning")}{field("mission", "Mission")}{field("vision", "Vision")}{field("valueProposition", "Value proposition")}{field("personality", "Personality")}{field("tone", "Tone of voice")}{field("story", "Brand story", "textarea")}{field("keyMessages", "Key messages", "textarea")}{field("usp", "Unique selling proposition", "textarea")}</div></section></div><section className="panel module-panel"><div className="panel-heading"><div><div className="section-kicker">VISUAL IDENTITY</div><h2>Design direction</h2></div></div><div className="form-grid"><label className="field"><span>Primary color</span><input type="color" value={brand.primaryColor} onChange={(e) => setBrand({ ...brand, primaryColor: e.target.value })} /></label><label className="field"><span>Secondary color</span><input type="color" value={brand.secondaryColor} onChange={(e) => setBrand({ ...brand, secondaryColor: e.target.value })} /></label>{field("typography", "Typography preferences")}{field("visualDirection", "Visual direction")}{field("guidelines", "Brand guidelines", "textarea")}</div>{error && <div className="error-banner"><X size={16} />{error}</div>}<div className="form-footer"><span><ShieldCheck size={15} /> Brand context is shared with missions and content generation.</span><button className="primary-button" type="submit"><CheckCircle2 size={16} /> Save brand</button></div></section></form></>;
}

function ContentStudio({ language, notify }: { language: keyof typeof translations; notify: (text: string) => void }) {
  const [items, setItems] = useState<RecordItem[]>([]);
  const [form, setForm] = useState<{ contentType: string; platform: string; language: keyof typeof translations; tone: string; audience: string; objective: string; length: string; campaign: string; prompt: string }>({ contentType: "Social media post", platform: "General", language, tone: "Professional", audience: "", objective: "", length: "Medium", campaign: "", prompt: "" });
  const [generated, setGenerated] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [outputMode, setOutputMode] = useState<"text" | "image">("text");
  const [creativePrompt, setCreativePrompt] = useState("");
  const [creativeSize, setCreativeSize] = useState("1024x1024");
  const [creativeBusy, setCreativeBusy] = useState(false);
  const [creativeAsset, setCreativeAsset] = useState<{ url: string; id: string } | null>(null);

  const load = () => api<{ items: RecordItem[] }>("/api/content").then((p) => setItems(p.items)).catch(() => setItems([]));
  useEffect(() => { load(); }, []);

  const generate = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const p = await api<{ content: string }>("/api/content/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      setGenerated(p.content);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate content.");
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!generated.trim()) return;
    try {
      await api("/api/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, content: generated, status: "Draft" }),
      });
      notify("Content saved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save content.");
    }
  };

  const remove = async (id: string) => {
    try {
      await api(`/api/content/${id}`, { method: "DELETE" });
      await load();
      notify("Content deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete content.");
    }
  };

  const copy = async () => {
    await navigator.clipboard.writeText(generated);
    notify("Copied to clipboard.");
  };

  const generateImage = async (event: FormEvent) => {
    event.preventDefault();
    if (creativePrompt.trim().length < 20) {
      setError("The image brief must contain at least 20 characters.");
      return;
    }

    setCreativeBusy(true);
    setError("");

    try {
      const payload = await api<{ asset: { id: string; url: string } }>("/api/creative/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: creativePrompt, size: creativeSize, category: "content-studio" }),
      });

      setCreativeAsset(payload.asset);

      await api("/api/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contentType: "Generated image",
          platform: form.platform,
          campaign: form.campaign,
          content: payload.asset.url,
          status: "Draft",
          assetId: payload.asset.id,
        }),
      });

      await load();
      notify("Image generated and saved to the content library.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image generation failed.");
    } finally {
      setCreativeBusy(false);
    }
  };

  const filtered = items.filter((item) => JSON.stringify(item).toLowerCase().includes(query.toLowerCase()));

  return <>
    <PageHeader
      eyebrow="AI-POWERED CREATIVE PRODUCTION"
      title="Content Studio"
      subtitle="One workspace for every idea, campaign and creative asset."
    />

    <div className="studio-layout">
      <section className="panel studio-editor unified-studio">
        <div className="panel-heading">
          <div>
            <div className="section-kicker">CREATIVE WORKSPACE</div>
            <h2>What are we creating today?</h2>
          </div>
        </div>

        <div className="studio-mode-switch" role="group" aria-label="Creation type">
          <button
            type="button"
            className={`studio-mode-option ${outputMode === "text" ? "active" : ""}`}
            aria-pressed={outputMode === "text"}
            onClick={() => { setOutputMode("text"); setError(""); }}
          >
            <Sparkles size={17} />
            <span>Text content</span>
            <small>Posts, captions, articles</small>
          </button>
          <button
            type="button"
            className={`studio-mode-option ${outputMode === "image" ? "active" : ""}`}
            aria-pressed={outputMode === "image"}
            onClick={() => { setOutputMode("image"); setError(""); }}
          >
            <ImagePlus size={17} />
            <span>Image / visual</span>
            <small>Campaigns and creatives</small>
          </button>
        </div>

        {outputMode === "text" ? (
          <form onSubmit={generate} className="unified-creation-form">
            <div className="studio-form-section">
              <div className="studio-form-heading">Content details</div>
              <div className="form-grid">
                <label className="field">
                  <span>Content type</span>
                  <select value={form.contentType} onChange={(e) => setForm({ ...form, contentType: e.target.value })}>
                    <option>Social media post</option>
                    <option>Caption</option>
                    <option>Video script</option>
                    <option>Reels concept</option>
                    <option>Advertising copy</option>
                    <option>Blog article</option>
                    <option>Product description</option>
                    <option>Email marketing</option>
                    <option>Campaign concept</option>
                  </select>
                </label>
                <label className="field">
                  <span>Platform</span>
                  <input value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })} />
                </label>
                <label className="field">
                  <span>Language</span>
                  <select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value as keyof typeof translations })}>
                    <option>English</option>
                    <option>French</option>
                    <option>Arabic</option>
                  </select>
                </label>
                <label className="field">
                  <span>Tone</span>
                  <input value={form.tone} onChange={(e) => setForm({ ...form, tone: e.target.value })} />
                </label>
                <label className="field">
                  <span>Target audience</span>
                  <input value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} />
                </label>
                <label className="field">
                  <span>Campaign</span>
                  <input value={form.campaign} onChange={(e) => setForm({ ...form, campaign: e.target.value })} />
                </label>
                <label className="field">
                  <span>Objective</span>
                  <input value={form.objective} onChange={(e) => setForm({ ...form, objective: e.target.value })} />
                </label>
                <label className="field">
                  <span>Length</span>
                  <select value={form.length} onChange={(e) => setForm({ ...form, length: e.target.value })}>
                    <option>Short</option>
                    <option>Medium</option>
                    <option>Long</option>
                  </select>
                </label>
              </div>
            </div>

            <label className="field studio-brief">
              <span>Your creative brief *</span>
              <textarea rows={5} value={form.prompt} onChange={(e) => setForm({ ...form, prompt: e.target.value })} required />
            </label>

            {error && <div className="error-banner"><X size={16} />{error}</div>}

            <button className="primary-button studio-generate unified-generate" disabled={busy}>
              {busy ? <><Loader2 className="spin" size={16} /> Generating...</> : <><Sparkles size={16} /> Generate</>}
            </button>
          </form>
        ) : (
          <form onSubmit={generateImage} className="image-generator unified-image-form">
            <div className="studio-form-heading">Describe your visual</div>
            <label className="field studio-brief">
              <span>Image brief *</span>
              <textarea
                rows={6}
                value={creativePrompt}
                onChange={(e) => setCreativePrompt(e.target.value)}
                placeholder="Describe the campaign visual, subject, style, mood and details..."
                required
              />
            </label>

            <div className="studio-format">
              <label className="field">
                <span>Canvas format</span>
                <select value={creativeSize} onChange={(e) => setCreativeSize(e.target.value)}>
                  <option value="1024x1024">Square · 1:1</option>
                  <option value="1536x1024">Landscape · 3:2</option>
                  <option value="1024x1536">Portrait · 2:3</option>
                </select>
              </label>
            </div>

            {error && <div className="error-banner"><X size={16} />{error}</div>}

            <button className="primary-button studio-generate unified-generate" disabled={creativeBusy}>
              {creativeBusy ? <><Loader2 className="spin" size={16} /> Creating visual...</> : <><Sparkles size={16} /> Generate</>}
            </button>

            {creativeAsset && (
              <div className="unified-result">
                <div className="studio-form-heading">Your generated visual</div>
                <a className="studio-image-link" href={creativeAsset.url} target="_blank" rel="noreferrer">
                  <img src={creativeAsset.url} alt="Generated campaign visual" />
                </a>
              </div>
            )}
          </form>
        )}

        {outputMode === "text" && generated && (
          <div className="generated-editor">
            <label className="field">
              <span>Generated content · Edit your result</span>
              <textarea rows={12} value={generated} onChange={(e) => setGenerated(e.target.value)} />
            </label>
            <div className="inline-actions">
              <button type="button" className="secondary-button" onClick={copy}><Copy size={14} /> Copy</button>
              <button type="button" className="primary-button" onClick={save}><CheckCircle2 size={14} /> Save</button>
            </div>
          </div>
        )}
      </section>

      <section className="panel studio-gallery">
        <div className="panel-heading">
          <div>
            <div className="section-kicker">YOUR CREATIVE ASSETS</div>
            <h2>Content library</h2>
          </div>
        </div>
        <input
          className="search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search your content..."
        />
        {filtered.length ? (
          <div className="content-list">
            {filtered.map((item) => (
              <article className="content-card" key={String(item.id)}>
                <div>
                  <strong>{String(item.contentType)}</strong>
                  <span>{String(item.platform)} · {String(item.campaign || "No campaign")}</span>
                </div>
                {String(item.contentType).toLowerCase().includes("image") ? (
                  <a className="library-image-link" href={String(item.content)} target="_blank" rel="noreferrer">
                    <img src={String(item.content)} alt="Saved creative" loading="lazy" />
                  </a>
                ) : (
                  <p>{String(item.content).slice(0, 220)}</p>
                )}
                <button className="icon-button danger" onClick={() => remove(String(item.id))} aria-label="Delete content">
                  <Trash2 size={16} />
                </button>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState title="Your creative library is ready" text="Generate content or visuals and save them here." />
        )}
      </section>
    </div>
  </>;
}
function App() {
  const [activePage, setActivePage] = useState("Overview");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [language, setLanguage] = useState<keyof typeof translations>("English");
  const [toast, setToast] = useState("");

  useEffect(() => {
    document.documentElement.lang = language === "Arabic" ? "ar" : language === "French" ? "fr" : "en";
    document.documentElement.dir = language === "Arabic" ? "rtl" : "ltr";
  }, [language]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 3500);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const t = translations[language];
  const labels: Record<string, string> = {
    Overview: t.overview, Missions: t.missions, "Brand Center": t.brand,
    "Content Studio": t.content, "Marketing Calendar": t.calendar,
    Advertising: t.advertising, Analytics: t.analytics, Reports: t.reports,
  };

  return (
    <div className="forge-shell">
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand-lockup">
          <div className="brand-symbol" aria-label="1click logo">1</div>
          <div className="brand-name">1click<small>MARKETING INTELLIGENCE</small></div>
          <button className="mobile-close icon-button" onClick={() => setMobileMenu(false)} aria-label="Close menu"><X size={19} /></button>
        </div>
        <button className="workspace-switch" onClick={() => setActivePage("Brand Center")}>
          <div className="workspace-avatar">B</div>
          <div className="workspace-copy"><strong>Business workspace</strong><span>1click</span></div>
          <ChevronDown size={15} />
        </button>
        <div className="nav-label">WORKSPACE</div>
        <nav className="main-nav">
          {navigation.map(([label, Icon]) => (
            <button key={label} className={`nav-item ${activePage === label ? "active" : ""}`} onClick={() => { setActivePage(label); setMobileMenu(false); }}>
              <Icon size={18} strokeWidth={1.8} /><span>{labels[label]}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-help"><div className="help-icon"><MessageSquare size={17} /></div><strong>Your AI department</strong><p>Eight specialists. One coordinated marketing team.</p></div>
          <button className="nav-item" onClick={() => setActivePage("Settings")}><Settings size={18} /><span>{t.settings}</span></button>
          <div className="profile-row"><div className="profile-avatar">F</div><div><strong>Founder workspace</strong><span>Local workspace</span></div><button className="icon-button" aria-label="Notifications"><Bell size={17} /></button></div>
        </div>
      </aside>
      {mobileMenu && <button className="mobile-backdrop" onClick={() => setMobileMenu(false)} aria-label="Close navigation" />}
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left"><button className="mobile-menu-button icon-button" onClick={() => setMobileMenu(true)} aria-label="Open menu"><Menu size={21} /></button><div className="breadcrumb">Workspace <span>/</span> <strong>{labels[activePage] || t.settings}</strong></div></div>
          <div className="topbar-right"><div className="system-status"><span /> AI systems operational</div><button className="topbar-avatar" title="Sign out" aria-label="Sign out" onClick={async () => { try { await fetch("/api/account/logout", { method: "POST", headers: authHeaders() }); } finally { clearSession(); window.location.assign("/auth"); } }}><LogOut size={16}/></button></div>
        </header>
        <div className="page-content">
          {activePage === "Overview" && <Overview onNavigate={setActivePage} />}
          {activePage === "Missions" && <Missions language={language} setLanguage={setLanguage} notify={setToast} />}
          {activePage === "Brand Center" && <BrandCenter notify={setToast} />}
          {activePage === "Content Studio" && <ContentStudio language={language} notify={setToast} />}
          {activePage === "Marketing Calendar" && <CalendarModule notify={setToast} />}
          {activePage === "Advertising" && <Advertising notify={setToast} />}
          {activePage === "Analytics" && <Analytics notify={setToast} />}
          {activePage === "Reports" && <Reports notify={setToast} />}
          {activePage === "Settings" && <SettingsModule language={language} setLanguage={setLanguage} notify={setToast} />}
        </div>
      </main>
      {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
    </div>
  );
}

function PageHeader({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: ReactNode }) {
  return <section className="welcome-row"><div><div className="eyebrow"><Sparkles size={14} /> {eyebrow}</div><h1>{title}</h1><p>{subtitle}</p></div>{action && <div className="welcome-actions">{action}</div>}</section>;
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="empty-state"><div className="empty-state-icon"><Sparkles size={22} /></div><strong>{title}</strong><span>{text}</span></div>;
}

function Overview({ onNavigate }: { onNavigate: (page: string) => void }) {
  const [missions, setMissions] = useState<RecordItem[]>([]);
  const [reports, setReports] = useState<RecordItem[]>([]);
  const [calendar, setCalendar] = useState<RecordItem[]>([]);
  useEffect(() => {
    Promise.all([
      api<{ missions: RecordItem[] }>("/api/missions").catch(() => ({ missions: [] })),
      api<{ items: RecordItem[] }>("/api/reports").catch(() => ({ items: [] })),
      api<{ items: RecordItem[] }>("/api/calendar").catch(() => ({ items: [] })),
    ]).then(([m, r, c]) => { setMissions(m.missions); setReports(r.items); setCalendar(c.items); });
  }, []);
  const active = missions.filter((m) => m.status === "running").length;
  const completed = missions.filter((m) => m.status === "completed" || m.status === "completed_with_issues").length;
  const upcoming = calendar.filter((item) => item.status !== "Cancelled" && item.status !== "Published").slice(0, 5);
  return <>
    <PageHeader eyebrow="YOUR AI MARKETING DEPARTMENT" title="Good work starts with a strategy." subtitle="A real command center for your marketing activity." action={<button className="primary-button" onClick={() => onNavigate("Missions")}><Plus size={17} /> New mission</button>} />
    <section className="status-strip">
      <div className="status-cell"><div className="status-icon purple"><Bot size={19} /></div><div><strong>8</strong><span>AI specialists</span></div></div><div className="status-divider" />
      <div className="status-cell"><div className="status-icon green"><Activity size={19} /></div><div><strong>{active}</strong><span>Active missions</span></div></div><div className="status-divider" />
      <div className="status-cell"><div className="status-icon blue"><ShieldCheck size={19} /></div><div><strong>{completed}</strong><span>Completed missions</span></div></div><div className="status-divider" />
      <div className="status-cell"><div className="status-icon amber"><Rocket size={19} /></div><div><strong>{reports.length}</strong><span>Saved reports</span></div></div>
    </section>
    <div className="overview-grid">
      <section className="panel overview-panel"><div className="panel-heading"><div><div className="section-kicker">CURRENT WORK</div><h2>Active and recent missions</h2></div></div>{missions.length ? missions.slice(0, 6).map((mission) => <button className="list-row" key={String(mission.id)} onClick={() => onNavigate("Missions")}><div><strong>{String(mission.businessName || "Marketing mission")}</strong><span>{String(mission.objective || "")}</span></div><span className={`status-badge ${String(mission.status).includes("completed") ? "green" : "blue"}`}>{String(mission.status)}</span></button>) : <EmptyState title="No missions yet" text="Create a mission to start your AI marketing department." />}</section>
      <section className="panel overview-panel"><div className="panel-heading"><div><div className="section-kicker">UPCOMING WORK</div><h2>Marketing tasks</h2></div></div>{upcoming.length ? upcoming.map((item) => <div className="list-row" key={String(item.id)}><div><strong>{String(item.title)}</strong><span>{String(item.date || "")} · {String(item.platform || "General")}</span></div><span className="status-badge">{String(item.status)}</span></div>) : <EmptyState title="No upcoming tasks" text="Plan a task in the marketing calendar." />}</section>
    </div>
  </>;
}

function Missions({ language, setLanguage, notify }: { language: keyof typeof translations; setLanguage: (language: keyof typeof translations) => void; notify: (text: string) => void }) {
  const [agents, setAgents] = useState(initialAgents);
  const [running, setRunning] = useState(false);
  const [missionMessage, setMissionMessage] = useState("Your team is ready when you are.");
  const [completedCount, setCompletedCount] = useState(0);
  const [missionId, setMissionId] = useState("");
  const [report, setReport] = useState("");
  const [audit, setAudit] = useState("");
  const [selected, setSelected] = useState("cmo");
  const [error, setError] = useState("");
  const [history, setHistory] = useState<RecordItem[]>([]);
  const [form, setForm] = useState({ businessName: "", industry: "", description: "", location: "", audience: "", objective: "", challenges: "", language, budget: "", website: "" });

  useEffect(() => { api<{ missions: RecordItem[] }>("/api/missions").then((payload) => setHistory(payload.missions)).catch(() => setHistory([])); }, []);

  const updateAgent = (id: string, changes: Partial<Agent>) => setAgents((current) => current.map((agent) => agent.id === id ? { ...agent, ...changes } : agent));

  const startMission = async (event: FormEvent) => {
    event.preventDefault();
    if (running) return;
    setRunning(true); setError(""); setReport(""); setAudit(""); setMissionId(""); setCompletedCount(0);
    setAgents(initialAgents); setMissionMessage("Connecting to your FORGE AI department...");
    try {
      const response = await fetch("/api/missions/stream", { method: "POST", headers: authHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(form) });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error || "Server error");
      if (!response.body) throw new Error("The server did not provide a live response.");
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ""; let finalReport = "";
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        buffer += decoder.decode(value, { stream: true }); const chunks = buffer.split("\n\n"); buffer = chunks.pop() || "";
        for (const chunk of chunks) {
          const eventLine = chunk.split("\n").find((line) => line.startsWith("event:"));
          const dataLine = chunk.split("\n").find((line) => line.startsWith("data:"));
          if (!eventLine || !dataLine) continue;
          const eventName = eventLine.slice(6).trim();
          let data: Record<string, unknown>; try { data = JSON.parse(dataLine.slice(5).trim()) as Record<string, unknown>; } catch { continue; }
          const get = (key: string) => typeof data[key] === "string" ? data[key] as string : "";
          if (eventName === "mission_started") { setMissionId(get("missionId")); setMissionMessage("FORGE has started your marketing mission."); }
          if (eventName === "agent_started") { updateAgent(get("id"), { status: "working" }); setSelected(get("id")); setMissionMessage(`${get("name")} is working...`); }
          if (eventName === "agent_completed") { updateAgent(get("id"), { status: "completed", output: get("output") }); setCompletedCount((count) => count + 1); if (get("id") === "auditor") setAudit(get("output")); }
          if (eventName === "revision_started") { const id = get("agentId"); if (id) updateAgent(id, { status: "revision" }); }
          if (eventName === "revision_completed") { const id = get("agentId"); if (id) updateAgent(id, { status: "completed", output: get("output") }); }
          if (eventName === "mission_completed") { finalReport = get("report"); setReport(finalReport); setAudit(get("audit")); setMissionId(get("missionId")); setMissionMessage("Your marketing mission is complete."); setCompletedCount(8); notify("Mission completed and saved."); }
          if (eventName === "mission_error") throw new Error(get("message") || "Mission failed.");
        }
      }
      if (!finalReport) setMissionMessage("The mission connection closed without a final report.");
    } catch (err) { setError(err instanceof Error ? err.message : "Mission failed."); setMissionMessage("Mission interrupted."); }
    finally { setRunning(false); api<{ missions: RecordItem[] }>("/api/missions").then((payload) => setHistory(payload.missions)).catch(() => undefined); }
  };

  const openMission = (mission: RecordItem) => {
    setMissionId(String(mission.id)); setReport(typeof mission.report === "string" ? mission.report : "");
    setAudit(typeof mission.audit === "string" ? mission.audit : "");
    setCompletedCount(Array.isArray(mission.assignments) ? mission.assignments.length : 0);
    const assignments = Array.isArray(mission.assignments) ? mission.assignments as Record<string, unknown>[] : [];
    setAgents(initialAgents.map((agent) => {
      const assignment = assignments.find((item) => item.agentId === agent.id);
      return { ...agent, status: assignment?.status === "completed" ? "completed" : "pending", output: typeof assignment?.output === "string" ? assignment.output : undefined };
    }));
    setMissionMessage("Saved mission reopened.");
  };

  const copy = async (text: string) => { await navigator.clipboard.writeText(text); notify("Copied to clipboard."); };
  const activeAgent = agents.find((agent) => agent.id === selected);
  return <>
    <PageHeader eyebrow="MISSION WORKSPACE" title="Create a marketing mission" subtitle="One brief. Eight specialists. A persistent, auditable mission report." action={<button className="secondary-button" onClick={() => setAgents(initialAgents)}>Reset view</button>} />
    <div className="workspace-grid">
      <section className="panel mission-panel" id="mission-form"><form onSubmit={startMission} className="mission-form">
        <div className="form-section-title"><span>01</span> Business information</div>
        <div className="form-grid">
          <label className="field full"><span>Business name *</span><input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} required disabled={running} /></label>
          <label className="field"><span>Industry *</span><input value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} required disabled={running} /></label>
          <label className="field"><span>Location</span><input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} disabled={running} /></label>
          <label className="field"><span>Target audience</span><input value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} disabled={running} /></label>
          <label className="field"><span>Website</span><input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} disabled={running} /></label>
        </div>
        <div className="form-section-title second"><span>02</span> Mission objectives</div>
        <label className="field"><span>Business objective *</span><textarea rows={4} value={form.objective} onChange={(e) => setForm({ ...form, objective: e.target.value })} required disabled={running} /></label>
        <label className="field"><span>Business description</span><textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} disabled={running} /></label>
        <label className="field"><span>Marketing challenges</span><textarea rows={3} value={form.challenges} onChange={(e) => setForm({ ...form, challenges: e.target.value })} disabled={running} /></label>
        <div className="form-grid bottom-fields"><label className="field"><span>Budget</span><input value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} disabled={running} /></label><label className="field"><span>Language</span><select value={form.language} onChange={(e) => { const nextLanguage = e.target.value as keyof typeof translations; setLanguage(nextLanguage); setForm({ ...form, language: nextLanguage }); }} disabled={running}><option>English</option><option>French</option><option>Arabic</option></select></label></div>
        {error && <div className="error-banner"><X size={16} />{error}</div>}
        <div className="form-footer"><span><ShieldCheck size={15} /> Nothing is published or spent without approval.</span><button className="primary-button launch-button" disabled={running}>{running ? <><Loader2 className="spin" size={17} /> Running mission</> : <><Sparkles size={17} /> Launch AI mission <ArrowRight size={16} /></>}</button></div>
      </form></section>
      <div className="right-column">
        <section className="panel team-panel"><div className="panel-heading compact"><div><div className="section-kicker">YOUR COLLABORATIVE TEAM</div><h2>Eight specialists</h2></div><span className="team-count">08 AGENTS</span></div><div className="agent-list">{agents.map((agent) => <button key={agent.id} className={`agent-row ${selected === agent.id ? "selected" : ""}`} onClick={() => setSelected(agent.id)}><div className={`agent-avatar ${agent.status}`}><span>{agent.short}</span></div><div className="agent-info"><strong>{agent.name}</strong><span>{agent.description}</span></div><div className={`agent-state ${agent.status}`}>{agent.status === "working" ? <Loader2 className="spin" size={15} /> : agent.status === "completed" ? <CheckCircle2 size={15} /> : <Circle size={13} />}</div></button>)}</div></section>
        <section className="panel progress-panel"><div className="progress-heading"><h2>Mission progress</h2><span className={`progress-pill ${running ? "live" : ""}`}>{running ? "LIVE" : "READY"}</span></div><div className="progress-track"><div style={{ width: `${completedCount / 8 * 100}%` }} /></div><p className="mission-message">{missionMessage}</p>{missionId && <div className="mission-id">MISSION · {missionId.slice(0, 8).toUpperCase()}</div>}</section>
      </div>
    </div>
    {(activeAgent?.output || report) && <section className="panel output-panel"><div className="panel-heading output-heading"><div><div className="section-kicker">DEPARTMENT DELIVERABLES</div><h2>{report ? "Marketing action plan" : activeAgent?.name}</h2></div><button className="secondary-button" onClick={() => copy(report || activeAgent?.output || "")}><Copy size={15} /> Copy</button></div><div className="report-content">{report || activeAgent?.output}</div>{audit && <div className="audit-note"><ShieldCheck size={18} /><div><strong>Auditor review</strong><p>{audit}</p></div></div>}</section>}
    <section className="panel history-panel"><div className="panel-heading"><div><div className="section-kicker">PERSISTENT HISTORY</div><h2>Previous missions</h2></div></div>{history.length ? history.map((mission) => <button className="list-row" key={String(mission.id)} onClick={() => openMission(mission)}><div><strong>{String(mission.businessName || "Marketing mission")}</strong><span>{String(mission.createdAt || "")}</span></div><span className="status-badge">{String(mission.status)}</span></button>) : <EmptyState title="No mission history" text="Completed and running missions will appear here." />}</section>
  </>;
}

function CalendarModule({ notify }: { notify: (text: string) => void }) {
  const [items, setItems] = useState<RecordItem[]>([]);
  const [view, setView] = useState("Month");
  const [form, setForm] = useState({ title: "", date: "", time: "", platform: "", campaign: "", status: "Draft", description: "" });
  const [editing, setEditing] = useState("");
  const load = () => api<{ items: RecordItem[] }>("/api/calendar").then((p) => setItems(p.items)).catch(() => setItems([]));
  useEffect(() => { load(); }, []);
  const save = async (event: FormEvent) => { event.preventDefault(); try { if (editing) await api(`/api/calendar/${editing}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }); else await api("/api/calendar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }); setForm({ title: "", date: "", time: "", platform: "", campaign: "", status: "Draft", description: "" }); setEditing(""); await load(); notify(editing ? "Calendar task updated." : "Calendar task created."); } catch (err) { notify(err instanceof Error ? err.message : "Could not save task."); } };
  const edit = (item: RecordItem) => { setEditing(String(item.id)); setForm({ title: String(item.title || ""), date: String(item.date || ""), time: String(item.time || ""), platform: String(item.platform || ""), campaign: String(item.campaign || ""), status: String(item.status || "Draft"), description: String(item.description || "") }); };
  const remove = async (id: string) => { await api(`/api/calendar/${id}`, { method: "DELETE" }); await load(); notify("Calendar task deleted."); };
  return <><PageHeader eyebrow="MARKETING WORKFLOW" title="Marketing Calendar" subtitle="Schedule content and campaigns without claiming automatic publication." /><div className="toolbar"><div className="segmented">{["Month", "Week", "List"].map((item) => <button key={item} className={view === item ? "active" : ""} onClick={() => setView(item)}>{item}</button>)}</div></div><div className="module-grid"><section className="panel module-panel"><div className="panel-heading"><div><div className="section-kicker">{editing ? "EDIT TASK" : "CREATE TASK"}</div><h2>{editing ? "Update calendar item" : "Schedule marketing work"}</h2></div></div><form onSubmit={save} className="mission-form"><div className="form-grid"><label className="field full"><span>Title *</span><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></label><label className="field"><span>Publication date</span><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label><label className="field"><span>Time</span><input type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></label><label className="field"><span>Platform</span><input value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })} /></label><label className="field"><span>Campaign</span><input value={form.campaign} onChange={(e) => setForm({ ...form, campaign: e.target.value })} /></label><label className="field full"><span>Status</span><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option>Draft</option><option>Scheduled</option><option>Published</option><option>Cancelled</option></select></label></div><label className="field"><span>Complete information</span><textarea rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label><div className="inline-actions"><button className="primary-button" type="submit"><CheckCircle2 size={15} /> {editing ? "Update task" : "Create task"}</button>{editing && <button type="button" className="secondary-button" onClick={() => { setEditing(""); setForm({ title: "", date: "", time: "", platform: "", campaign: "", status: "Draft", description: "" }); }}>Cancel</button>}</div></form></section><section className="panel module-panel"><div className="panel-heading"><div><div className="section-kicker">{view.toUpperCase()} VIEW</div><h2>Scheduled items</h2></div></div>{items.length ? items.map((item) => <article className="task-card" key={String(item.id)}><div><strong>{String(item.title)}</strong><span>{String(item.date || "No date")} {String(item.time || "")} · {String(item.platform || "General")}</span></div><div className="inline-actions"><span className="status-badge">{String(item.status)}</span><button className="secondary-button" onClick={() => edit(item)}>Edit</button><button className="icon-button danger" onClick={() => remove(String(item.id))} aria-label="Delete task"><Trash2 size={16} /></button></div></article>) : <EmptyState title="No scheduled items" text="Create your first marketing task." />}</section></div></>;
}

function Advertising({ notify }: { notify: (text: string) => void }) {
  const [items, setItems] = useState<RecordItem[]>([]);
  const [form, setForm] = useState({ name: "", platform: "", objective: "", audience: "", budget: "", duration: "", adCopy: "", assets: "", expectedResults: "", conversionGoals: "", kpis: "", status: "Draft" });
  const load = () => api<{ items: RecordItem[] }>("/api/campaigns").then((p) => setItems(p.items)).catch(() => setItems([]));
  useEffect(() => { load(); }, []);
  const create = async (event: FormEvent) => { event.preventDefault(); try { await api("/api/campaigns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }); setForm({ name: "", platform: "", objective: "", audience: "", budget: "", duration: "", adCopy: "", assets: "", expectedResults: "", conversionGoals: "", kpis: "", status: "Draft" }); await load(); notify("Campaign proposal created."); } catch (err) { notify(err instanceof Error ? err.message : "Could not create proposal."); } };
  const updateStatus = async (item: RecordItem, status: string) => { await api(`/api/campaigns/${String(item.id)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...item, status }) }); await api("/api/approvals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ campaignId: item.id, status, at: new Date().toISOString(), note: status === "Approved" ? "Explicit owner approval recorded." : "Campaign rejected." }) }); await load(); notify(`Campaign ${status.toLowerCase()}.`); };
  return <><PageHeader eyebrow="CAMPAIGN MANAGEMENT" title="Advertising" subtitle="Build proposals and approval history. No ad is launched or funded here." /><div className="approval-notice"><ShieldCheck size={18} /><div><strong>Spending and publishing remain blocked</strong><span>No advertising integration is assumed. Every result and budget target is a proposal or estimate.</span></div></div><div className="module-grid"><section className="panel module-panel"><div className="panel-heading"><div><div className="section-kicker">NEW PROPOSAL</div><h2>Campaign editor</h2></div></div><form onSubmit={create} className="mission-form"><div className="form-grid"><label className="field full"><span>Campaign name *</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label><label className="field"><span>Platform</span><input value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })} /></label><label className="field"><span>Objective</span><input value={form.objective} onChange={(e) => setForm({ ...form, objective: e.target.value })} /></label><label className="field"><span>Target audience</span><input value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} /></label><label className="field"><span>Budget estimate</span><input value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} /></label><label className="field"><span>Duration</span><input value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} /></label><label className="field"><span>Status</span><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option>Draft</option><option>Pending approval</option></select></label></div>{(["adCopy", "assets", "expectedResults", "conversionGoals", "kpis"] as const).map((key) => <label className="field" key={key}><span>{key === "adCopy" ? "Ad copy" : key === "expectedResults" ? "Expected results (estimate)" : key === "conversionGoals" ? "Conversion goals" : key === "kpis" ? "KPIs" : "Creative assets"}</span><textarea rows={2} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>)}<button className="primary-button" type="submit"><Plus size={15} /> Create proposal</button></form></section><section className="panel module-panel"><div className="panel-heading"><div><div className="section-kicker">PROPOSAL HISTORY</div><h2>Campaigns</h2></div></div>{items.length ? items.map((item) => <article className="task-card campaign-card" key={String(item.id)}><div><strong>{String(item.name)}</strong><span>{String(item.platform)} · {String(item.objective)} · {String(item.budget || "No budget")}</span></div><div className="inline-actions"><span className="status-badge">{String(item.status)}</span>{item.status !== "Approved" && item.status !== "Rejected" && <><button className="secondary-button" onClick={() => updateStatus(item, "Approved")}>Approve</button><button className="secondary-button" onClick={() => updateStatus(item, "Rejected")}>Reject</button></>}</div></article>) : <EmptyState title="No campaign proposals" text="Create a proposal to track details and approval." />}</section></div></>;
}

function Analytics({ notify }: { notify: (text: string) => void }) {
  const [items, setItems] = useState<RecordItem[]>([]);
  const [filter, setFilter] = useState("All");
  const [form, setForm] = useState({ date: "", source: "Manual entry", reach: "", impressions: "", engagement: "", engagementRate: "", ctr: "", leads: "", conversions: "", costPerLead: "", roas: "", campaign: "" });
  const load = () => api<{ items: RecordItem[] }>("/api/analytics").then((p) => setItems(p.items)).catch(() => setItems([]));
  useEffect(() => { load(); }, []);
  const submit = async (event: FormEvent) => { event.preventDefault(); try { await api("/api/analytics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }); setForm({ date: "", source: "Manual entry", reach: "", impressions: "", engagement: "", engagementRate: "", ctr: "", leads: "", conversions: "", costPerLead: "", roas: "", campaign: "" }); await load(); notify("Metric record saved."); } catch (err) { notify(err instanceof Error ? err.message : "Could not save metric."); } };
  const filtered = items.filter((item) => filter === "All" || item.source === filter);
  const metricCards = [
    ["Reach", "reach"], ["Impressions", "impressions"], ["Engagement", "engagement"], ["Engagement rate", "engagementRate"],
    ["CTR", "ctr"], ["Leads", "leads"], ["Conversions", "conversions"], ["Cost per lead", "costPerLead"], ["ROAS", "roas"],
  ] as const;
  return <><PageHeader eyebrow="PERFORMANCE OVERVIEW" title="Analytics" subtitle="Track your marketing performance with actual data, manual entries, and clearly separated AI estimates." /><div className="toolbar"><div className="segmented">{["All", "Manual entry", "Connected platform", "AI estimate"].map((item) => <button key={item} className={filter === item ? "active" : ""} onClick={() => setFilter(item)}>{item}</button>)}</div></div><section className="metric-grid">{metricCards.map(([label, key]) => { const latest = filtered.find((item) => String(item[key] || "") !== ""); return <article className="panel metric-card" key={key}><span>{label}</span><strong>{latest ? String(latest[key]) : "—"}</strong><small>{latest ? String(latest.source) : "No data yet"}</small></article>; })}</section><div className="module-grid"><section className="panel module-panel"><div className="panel-heading"><div><div className="section-kicker">MANUAL ENTRY</div><h2>Add performance metrics</h2></div></div><form onSubmit={submit} className="mission-form"><div className="form-grid"><label className="field"><span>Date</span><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required /></label><label className="field"><span>Data source</span><select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}><option>Manual entry</option><option>Connected platform</option><option>AI estimate</option></select></label><label className="field full"><span>Campaign</span><input value={form.campaign} onChange={(e) => setForm({ ...form, campaign: e.target.value })} /></label>{metricCards.map(([, key]) => <label className="field" key={key}><span>{key}</span><input value={String(form[key])} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>)}</div><button className="primary-button" type="submit"><Plus size={15} /> Save metrics</button></form></section><section className="panel module-panel"><div className="panel-heading"><div><div className="section-kicker">PERFORMANCE HISTORY</div><h2>Recorded data</h2></div></div>{filtered.length ? filtered.map((item) => <div className="list-row" key={String(item.id)}><div><strong>{String(item.date)} · {String(item.campaign || "General")}</strong><span>{String(item.source)} · Reach {String(item.reach || "—")} · Leads {String(item.leads || "—")}</span></div><span className="status-badge">{String(item.source)}</span></div>) : <EmptyState title="No analytics records" text="Add manual metrics or connect a supported platform later." />}</section></div></>;
}

function renderOwnerReport(markdown: string): ReactNode {
  const lines = markdown.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  let listType: "ul" | "ol" = "ul";
  let table: string[][] = [];
  const flushParagraph = () => { if (paragraph.length) { blocks.push(<p key={blocks.length}>{paragraph.join(" ")}</p>); paragraph = []; } };
  const flushList = () => { if (list.length) { const Tag = listType; blocks.push(<Tag key={blocks.length}>{list.map((item, index) => <li key={index}>{item.replace(/^\*\*(.*?)\*\*:?\s*/, "$1: ")}</li>)}</Tag>); list = []; } };
  const flushTable = () => { if (table.length) { const rows = table.filter(row => !row.every(cell => /^:?-{3,}:?$/.test(cell.trim()))); blocks.push(<div className="owner-report-table-wrap" key={blocks.length}><table className="owner-report-table"><tbody>{rows.map((row, ri) => <tr key={ri}>{row.map((cell, ci) => ri === 0 ? <th key={ci}>{cell.trim()}</th> : <td key={ci}>{cell.trim()}</td>)}</tr>)}</tbody></table></div>); table = []; } };
  const flush = () => { flushParagraph(); flushList(); flushTable(); };
  lines.forEach((raw) => {
    const line = raw.trim();
    if (!line) { flush(); return; }
    if (line.startsWith("|")) { flushParagraph(); flushList(); table.push(line.replace(/^\||\|$/g, "").split("|")); return; }
    flushTable();
    if (/^#{1,3}\s/.test(line)) { flush(); const level = line.match(/^#+/)?.[0].length || 2; const title = line.replace(/^#+\s*/, ""); blocks.push(level === 1 ? <h2 key={blocks.length}>{title}</h2> : <h3 key={blocks.length}>{title}</h3>); return; }
    if (/^[-*]\s/.test(line) || /^\d+[.)]\s/.test(line)) { flushParagraph(); const nextType = /^\d/.test(line) ? "ol" : "ul"; if (list.length && listType !== nextType) flushList(); listType = nextType; list.push(line.replace(/^([-*]|\d+[.)])\s*/, "")); return; }
    flushList();
    paragraph.push(line.replace(/\*\*(.*?)\*\*/g, "$1").replace(/\*(.*?)\*/g, "$1").replace(/^>\s*/, ""));
  });
  flush();
  return <div className="owner-report-body">{blocks}</div>;
}

function Reports({ notify }: { notify: (text: string) => void }) {
  const [items, setItems] = useState<RecordItem[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<RecordItem | null>(null);
  useEffect(() => { api<{ items: RecordItem[] }>("/api/reports").then((p) => { setItems(p.items); if (p.items.length) setOpen(p.items[0]); }).catch(() => setItems([])); }, []);
  const filtered = items.filter((item) => JSON.stringify(item).toLowerCase().includes(query.toLowerCase()));
  const reportText = String(open?.report || "");
  const copy = async (text: string) => { await navigator.clipboard.writeText(text); notify("Report copied."); };
  const download = (item: RecordItem) => { const blob = new Blob([String(item.report || "")], { type: "text/markdown;charset=utf-8" }); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `${String(item.title || "1click-business-plan").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.md`; link.click(); URL.revokeObjectURL(url); };
  const business = (open?.business && typeof open.business === "object" ? open.business : {}) as Record<string, unknown>;
  const status = String(open?.auditStatus || "completed");
  return <>
    <PageHeader eyebrow="YOUR BUSINESS, MADE SIMPLER" title="Your growth plans" subtitle="Clear next steps, ready-made marketing and control over your time and money." />
    <div className="owner-reports-layout">
      <aside className="panel owner-report-history">
        <div className="panel-heading"><div><div className="section-kicker">YOUR PLANS</div><h2>Reports</h2></div><span className="status-badge">{items.length} saved</span></div>
        <input className="search-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a business..." />
        {filtered.length ? filtered.map((item) => <button className={`owner-report-item ${open?.id === item.id ? "selected" : ""}`} key={String(item.id)} onClick={() => setOpen(item)}><strong>{String((item.business as Record<string, unknown> | undefined)?.businessName || item.title || "Business plan")}</strong><span>{String(item.title || "Growth plan")}</span><small>{String(item.createdAt || "")}</small></button>) : <EmptyState title="No plans yet" text="Your finished business plans will appear here." />}
      </aside>
      {open ? <section className="panel owner-report-view">
        <div className="owner-report-top"><div><div className="section-kicker">YOUR BUSINESS PLAN</div><h2>{String(business.businessName || open.title || "Your growth plan")}</h2><p>{[business.industry, business.location].filter(Boolean).map(String).join(" · ")}</p></div><div className="inline-actions"><button className="secondary-button" onClick={() => copy(reportText)}><Copy size={14}/> Copy</button><button className="secondary-button" onClick={() => download(open)}><Download size={14}/> Save</button></div></div>
        <div className="owner-report-status"><span className={status === "approved" ? "status-dot success" : "status-dot warning"} />{status === "approved" ? "Plan checked for accuracy" : "Review needed — check the notes below"}</div>
        <div className="owner-report-content">{renderOwnerReport(reportText)}</div>
        <div className="owner-report-footer"><ShieldCheck size={16}/><span>1click prepares the work. You stay in control of what gets published and what gets spent.</span></div>
      </section> : <section className="panel owner-report-empty"><EmptyState title="Your first growth plan starts here" text="Create a mission and 1click will prepare a simple plan for your business." /></section>}
    </div>
  </>;
}

function SettingsModule({ language, setLanguage, notify }: { language: keyof typeof translations; setLanguage: (language: keyof typeof translations) => void; notify: (text: string) => void }) {
  return <><PageHeader eyebrow="WORKSPACE SETTINGS" title="Settings" subtitle="Configure workspace language and review platform status." /><div className="module-grid"><section className="panel module-panel"><div className="panel-heading"><div><div className="section-kicker">LANGUAGE</div><h2>Workspace language</h2></div></div><label className="field"><span>Display and AI output language</span><select value={language} onChange={(e) => { setLanguage(e.target.value as keyof typeof translations); notify("Workspace language updated."); }}><option>English</option><option>French</option><option>Arabic</option></select></label></section><section className="panel module-panel"><div className="panel-heading"><div><div className="section-kicker">SYSTEM STATUS</div><h2>Integration boundaries</h2></div></div><div className="settings-row"><Globe2 size={18} /><div><strong>AI backend</strong><span>Server-side API configuration is required.</span></div></div><div className="settings-row"><Megaphone size={18} /><div><strong>Advertising</strong><span>No platform integration or spending connection is enabled.</span></div></div><div className="settings-row"><ShieldCheck size={18} /><div><strong>Persistence</strong><span>Workspace-scoped local JSON prototype storage is active; production database migration is still required.</span></div></div></section></div></>;
}

export default App;






