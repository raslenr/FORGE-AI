import { useState } from "react";
import {
  Activity, ArrowRight, BarChart3, Bell, BookOpen, Bot, CalendarDays,
  CheckCircle2, ChevronDown, Circle, Copy,
  FileText, Globe2, ImagePlus, Download, LayoutDashboard, Loader2, Menu, Megaphone,
  MessageSquare, Plus, Rocket, Settings, ShieldCheck,
  Sparkles, Target, Users, WandSparkles, X
} from "lucide-react";
import "./App.css";

type AgentStatus = "pending" | "working" | "completed" | "revision";

type Agent = {
  id: string;
  name: string;
  short: string;
  description: string;
  status: AgentStatus;
  output?: string;
};

type CreativeAsset = {
  id: string;
  url: string;
  prompt: string;
  size: string;
  createdAt: string;
};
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
  { label: "Overview", icon: LayoutDashboard },
  { label: "Missions", icon: Target },
  { label: "Brand Center", icon: BookOpen },
  { label: "Content Studio", icon: WandSparkles },
  { label: "Marketing Calendar", icon: CalendarDays },
  { label: "Advertising", icon: Megaphone },
  { label: "Analytics", icon: BarChart3 },
  { label: "Reports", icon: FileText },
];

function App() {
  const [activePage, setActivePage] = useState("Overview");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [industry, setIndustry] = useState("");
  const [location, setLocation] = useState("");
  const [audience, setAudience] = useState("");
  const [language, setLanguage] = useState("English");
  const [objective, setObjective] = useState("");
  const [budget, setBudget] = useState("");
  const [website, setWebsite] = useState("");
  const [agents, setAgents] = useState<Agent[]>(initialAgents);
  const [running, setRunning] = useState(false);
  const [missionId, setMissionId] = useState("");
  const [missionMessage, setMissionMessage] = useState("");
  const [report, setReport] = useState("");
  const [audit, setAudit] = useState("");
  const [error, setError] = useState("");
  const [selectedOutput, setSelectedOutput] = useState<string | null>(null);
  const [completedCount, setCompletedCount] = useState(0);
  const [creativePrompt, setCreativePrompt] = useState("");
  const [creativeFormat, setCreativeFormat] = useState("Square");
  const [creativeBusy, setCreativeBusy] = useState(false);
  const [creativeError, setCreativeError] = useState("");
  const [creativeAssets, setCreativeAssets] = useState<CreativeAsset[]>([]);

  const updateAgent = (id: string, changes: Partial<Agent>) => {
    setAgents((current) =>
      current.map((agent) => agent.id === id ? { ...agent, ...changes } : agent)
    );
  };

  const startMission = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (running) return;

    setRunning(true);
    setError("");
    setReport("");
    setAudit("");
    setMissionId("");
    setCompletedCount(0);
    setSelectedOutput(null);
    setAgents(initialAgents);
    setMissionMessage("Connecting to your FORGE AI department...");

    try {
      const response = await fetch("/api/missions/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName, industry, location, audience, language,
          objective, budget, website
        }),
      });

      if (!response.ok) {
        const details = await response.json().catch(() => ({}));
        throw new Error(details.error || `Server error (${response.status})`);
      }
      if (!response.body) throw new Error("The server did not provide a live response.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() || "";

        for (const chunk of chunks) {
          const eventLine = chunk.split("\n").find((line) => line.startsWith("event:"));
          const dataLine = chunk.split("\n").find((line) => line.startsWith("data:"));
          if (!eventLine || !dataLine) continue;

          const eventName = eventLine.slice(6).trim();
          let data: Record<string, unknown>;
          try {
            const parsed: unknown = JSON.parse(dataLine.slice(5).trim());
            if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) continue;
            data = parsed as Record<string, unknown>;
          } catch {
            continue;
          }

          const getString = (key: string, fallback = ""): string => {
            const value = data[key];
            return typeof value === "string" ? value : fallback;
          };

          if (eventName === "mission_started") {
            setMissionId(getString("missionId"));
            setMissionMessage(getString("message", "Mission started."));
          }

          if (eventName === "agent_started") {
            const match = initialAgents.find((agent) => agent.id === getString("id"));
            if (match) {
              updateAgent(getString("id"), { status: "working" });
              setSelectedOutput(getString("id"));
              setMissionMessage(`${getString("name")} is working...`);
            }
          }

          if (eventName === "agent_completed") {
            updateAgent(getString("id"), { status: "completed", output: getString("output") });
            setCompletedCount((count) => count + 1);
            if (getString("id") === "auditor") setAudit(getString("output") || "");
            setMissionMessage(`${getString("name")} completed its work.`);
          }

          if (eventName === "revision_started") {
            const target = initialAgents.find((agent) => agent.id === getString("agentId") || agent.name === getString("agent"));
            if (target) updateAgent(target.id, { status: "revision" });
            setMissionMessage(getString("message", "Auditor requested a revision."));
          }

          if (eventName === "revision_completed") {
            const target = initialAgents.find((agent) => agent.id === getString("agentId") || agent.name === getString("agent"));
            if (target) updateAgent(target.id, { status: "completed", output: getString("output") });
            setMissionMessage(`${getString("agent")} delivered its revision.`);
          }

          if (eventName === "final_report_started") {
            setMissionMessage(getString("message", "Preparing the final report..."));
          }

          if (eventName === "mission_completed") {
            setReport(getString("report"));
            setAudit(getString("audit"));
            setMissionId(getString("missionId"));
            setMissionMessage("Your marketing mission is complete.");
            setCompletedCount(8);
            setActivePage("Missions");
          }

          if (eventName === "mission_error") {
            throw new Error(getString("message", "The mission failed."));
          }
        }
      }

      setRunning(false);
      if (!report && !missionId) {
        setMissionMessage("The connection closed. Check the server terminal for details.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setMissionMessage("Mission interrupted.");
      setRunning(false);
    }
  };

  const generateCreative = async () => {
    if (creativeBusy) return;

    if (creativePrompt.trim().length < 20) {
      setCreativeError("Please write a creative brief with at least 20 characters.");
      return;
    }

    setCreativeBusy(true);
    setCreativeError("");

    const sizes: Record<string, string> = {
      Square: "1024x1024",
      Landscape: "1536x1024",
      Portrait: "1024x1536",
    };

    try {
      const response = await fetch("/api/creative/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: creativePrompt.trim(),
          size: sizes[creativeFormat] || "1024x1024",
        }),
      });

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || `Image generation failed (${response.status}).`);
      }

      const asset: CreativeAsset = {
        ...payload.asset,
        url: `http://${window.location.hostname}:3001${payload.asset.url}`,
      };

      setCreativeAssets((current) => [asset, ...current]);
    } catch (err) {
      setCreativeError(
        err instanceof Error ? err.message : "Something went wrong during image generation."
      );
    } finally {
      setCreativeBusy(false);
    }
  };
  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setMissionMessage("Copied to clipboard.");
    } catch {
      setError("Clipboard access was blocked by your browser.");
    }
  };

  const activeAgent = agents.find((agent) => agent.id === selectedOutput);
  const isWorkspace = activePage === "Overview" || activePage === "Missions";

  return (
    <div className="forge-shell">
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand-lockup">
          <div className="brand-symbol">F</div>
          <div className="brand-name">FORGE<span> AI</span><small>MARKETING INTELLIGENCE</small></div>
          <button className="mobile-close icon-button" onClick={() => setMobileMenu(false)} aria-label="Close menu"><X size={19} /></button>
        </div>

        <button className="workspace-switch">
          <div className="workspace-avatar">B</div>
          <div className="workspace-copy"><strong>Business workspace</strong><span>Personal account</span></div>
          <ChevronDown size={15} />
        </button>

        <div className="nav-label">WORKSPACE</div>
        <nav className="main-nav">
          {navigation.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-item ${activePage === label ? "active" : ""}`} onClick={() => { setActivePage(label); setMobileMenu(false); }}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
              {label === "Missions" && running && <span className="nav-live-dot" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <div className="help-icon"><MessageSquare size={17} /></div>
            <strong>Your AI department</strong>
            <p>Eight specialists. One coordinated marketing team.</p>
          </div>
          <button className="nav-item"><Settings size={18} /><span>Settings</span></button>
          <div className="profile-row">
            <div className="profile-avatar">F</div>
            <div><strong>Founder workspace</strong><span>Free plan Â· Prototype</span></div>
            <button className="icon-button" aria-label="Notifications"><Bell size={17} /></button>
          </div>
        </div>
      </aside>

      {mobileMenu && <button className="mobile-backdrop" onClick={() => setMobileMenu(false)} aria-label="Close navigation" />}

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu-button icon-button" onClick={() => setMobileMenu(true)} aria-label="Open menu"><Menu size={21} /></button>
            <div className="breadcrumb">Workspace <span>/</span> <strong>{activePage}</strong></div>
          </div>
          <div className="topbar-right">
            <div className="system-status"><span /> AI systems operational</div>
            <button className="topbar-avatar">F</button>
          </div>
        </header>

        <div className="page-content">
          {isWorkspace ? (
            <>
              <section className="welcome-row">
                <div>
                  <div className="eyebrow"><Sparkles size={14} /> YOUR AI MARKETING DEPARTMENT</div>
                  <h1>{activePage === "Overview" ? "Good work starts with a strategy." : "Mission workspace"}</h1>
                  <p>One brief. Eight specialists. A complete marketing direction for your business.</p>
                </div>
                <div className="welcome-actions">
                  <div className="date-chip"><Globe2 size={15} /> Global workspace</div>
                  <button className="primary-button" onClick={() => { setActivePage("Missions"); document.getElementById("mission-form")?.scrollIntoView({ behavior: "smooth" }); }}><Plus size={17} /> New mission</button>
                </div>
              </section>

              <section className="status-strip">
                <div className="status-cell">
                  <div className="status-icon purple"><Bot size={19} /></div>
                  <div><strong>8</strong><span>AI specialists</span></div>
                </div>
                <div className="status-divider" />
                <div className="status-cell">
                  <div className="status-icon green"><Activity size={19} /></div>
                  <div><strong>{completedCount}/8</strong><span>Agents completed</span></div>
                </div>
                <div className="status-divider" />
                <div className="status-cell">
                  <div className="status-icon blue"><ShieldCheck size={19} /></div>
                  <div><strong>{audit ? "Reviewed" : "Quality review"}</strong><span>Independent auditor</span></div>
                </div>
                <div className="status-divider" />
                <div className="status-cell">
                  <div className="status-icon amber"><Rocket size={19} /></div>
                  <div><strong>{running ? "In progress" : report ? "Completed" : "Ready"}</strong><span>Mission status</span></div>
                </div>
              </section>

              <div className="workspace-grid">
                <section className="panel mission-panel" id="mission-form">
                  <div className="panel-heading">
                    <div><div className="section-kicker">START SOMETHING GREAT</div><h2>Create a marketing mission</h2><p>Tell your team what you want to achieve.</p></div>
                    <div className="heading-icon"><Target size={20} /></div>
                  </div>

                  <form onSubmit={startMission} className="mission-form">
                    <div className="form-section-title"><span>01</span> Business information</div>
                    <div className="form-grid">
                      <label className="field full"><span>Business name <b>*</b></span><input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Maison Olive" required disabled={running} /></label>
                      <label className="field"><span>Industry <b>*</b></span><select value={industry} onChange={(e) => setIndustry(e.target.value)} required disabled={running}><option value="">Select your industry</option><option>Restaurant & Food</option><option>Retail & Fashion</option><option>Beauty & Wellness</option><option>E-commerce</option><option>Hospitality & Tourism</option><option>Fitness & Sports</option><option>Real Estate</option><option>Professional Services</option><option>Home Services</option><option>Technology & Startups</option><option>Other</option></select></label>
                      <label className="field"><span>Location</span><input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City, country" disabled={running} /></label>
                      <label className="field"><span>Target audience</span><input value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="Who are your ideal customers?" disabled={running} /></label>
                      <label className="field"><span>Website or social link</span><input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://..." disabled={running} /></label>
                    </div>

                    <div className="form-section-title second"><span>02</span> Mission objectives</div>
                    <label className="field"><span>What do you want to accomplish? <b>*</b></span><textarea value={objective} onChange={(e) => setObjective(e.target.value)} placeholder="Describe your challenge or goal. For example: Build a 30-day launch strategy to attract new customers and increase local brand awareness..." rows={4} required disabled={running} /></label>
                    <div className="form-grid bottom-fields">
                      <label className="field"><span>Marketing budget</span><input value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="e.g. 500 TND / month" disabled={running} /></label>
                      <label className="field"><span>Deliverable language</span><select value={language} onChange={(e) => setLanguage(e.target.value)} disabled={running}><option>English</option><option>French</option><option>Arabic</option></select></label>
                    </div>

                    {error && <div className="error-banner"><X size={16} />{error}</div>}
                    <div className="form-footer">
                      <span><ShieldCheck size={15} /> Nothing is published or spent without your approval.</span>
                      <button className="primary-button launch-button" type="submit" disabled={running}>
                        {running ? <><Loader2 className="spin" size={17} /> Running mission...</> : <><Sparkles size={17} /> Launch AI mission <ArrowRight size={16} /></>}
                      </button>
                    </div>
                  </form>
                </section>

                <div className="right-column">
                  <section className="panel team-panel">
                    <div className="panel-heading compact">
                      <div><div className="section-kicker">YOUR COLLABORATIVE TEAM</div><h2>Meet your specialists</h2></div>
                      <span className="team-count">08 AGENTS</span>
                    </div>
                    <div className="agent-list">
                      {agents.map((agent) => (
                        <button key={agent.id} className={`agent-row ${selectedOutput === agent.id ? "selected" : ""}`} onClick={() => setSelectedOutput(agent.id)}>
                          <div className={`agent-avatar ${agent.status}`}><span>{agent.short}</span>{agent.status === "working" && <i />}</div>
                          <div className="agent-info"><strong>{agent.name}</strong><span>{agent.description}</span></div>
                          <div className={`agent-state ${agent.status}`}>
                            {agent.status === "working" ? <Loader2 size={15} className="spin" /> : agent.status === "completed" ? <CheckCircle2 size={15} /> : agent.status === "revision" ? <Activity size={15} /> : <Circle size={13} />}
                          </div>
                        </button>
                      ))}
                    </div>
                    <div className="team-footnote"><Users size={15} /> Specialists share context and collaborate on one mission.</div>
                  </section>

                  <section className="panel progress-panel">
                    <div className="progress-heading"><div><div className="section-kicker">LIVE EXECUTION</div><h2>Mission progress</h2></div><span className={`progress-pill ${running ? "live" : ""}`}>{running ? "LIVE" : report ? "DONE" : "IDLE"}</span></div>
                    <div className="progress-track"><div style={{ width: `${(completedCount / 8) * 100}%` }} /></div>
                    <div className="progress-numbers"><strong>{completedCount} of 8 agents</strong><span>{Math.round((completedCount / 8) * 100)}%</span></div>
                    <p className="mission-message">{running && <Loader2 size={14} className="spin" />}{missionMessage || "Your team is ready when you are."}</p>
                    {missionId && <div className="mission-id">MISSION Â· {missionId.slice(0, 8).toUpperCase()}</div>}
                  </section>
                </div>
              </div>

              {(activeAgent?.output || report) && (
                <section className="panel output-panel">
                  <div className="panel-heading output-heading">
                    <div><div className="section-kicker">DEPARTMENT DELIVERABLES</div><h2>{report ? "Your marketing action plan" : activeAgent?.name}</h2><p>{report ? "Consolidated by the CMO and reviewed by the Growth Analyst & Auditor." : "Live output from your AI specialist."}</p></div>
                    <div className="output-actions">
                      {activeAgent?.output && <button className="secondary-button" onClick={() => copyText(activeAgent.output!)}><Copy size={15} /> Copy output</button>}
                      {report && <button className="primary-button" onClick={() => copyText(report)}><Copy size={15} /> Copy final report</button>}
                    </div>
                  </div>
                  {report ? <div className="report-content">{report}</div> : <div className="report-content">{activeAgent?.output}</div>}
                  {audit && <div className="audit-note"><ShieldCheck size={18} /><div><strong>Auditor review</strong><p>{audit}</p></div></div>}
                </section>
              )}
            </>
          ) : activePage === "Content Studio" ? (
            <div className="studio-page">
              <section className="studio-hero">
                <div>
                  <div className="eyebrow"><Sparkles size={14} /> AI-POWERED CREATIVE PRODUCTION</div>
                  <h1>Bring your next big idea to life.</h1>
                  <p>Create original campaign visuals, social media graphics and advertising concepts with AI.</p>
                </div>
                <div className="studio-hero-icon"><ImagePlus size={30} /></div>
              </section>

              <div className="studio-layout">
                <section className="panel studio-editor">
                  <div className="panel-heading">
                    <div>
                      <div className="section-kicker">CREATIVE WORKSPACE</div>
                      <h2>Create a new visual</h2>
                      <p>Describe what you want. Your AI creative engine will generate it.</p>
                    </div>
                    <div className="heading-icon"><WandSparkles size={20} /></div>
                  </div>

                  <form onSubmit={(event) => { event.preventDefault(); void generateCreative(); }}>
                    <label className="field studio-brief">
                      <span>Creative brief <b>*</b></span>
                      <textarea
                        value={creativePrompt}
                        onChange={(event) => setCreativePrompt(event.target.value)}
                        placeholder="Describe your visual. Example: A premium summer campaign for a modern Tunisian coffee shop, warm Mediterranean sunlight, elegant iced coffee photography, deep navy and cream art direction..."
                        rows={7}
                        maxLength={3000}
                        disabled={creativeBusy}
                        required
                      />
                      <small>{creativePrompt.length}/3000 characters Â· Be specific about style, subject and mood.</small>
                    </label>

                    <div className="studio-format">
                      <div className="field">
                        <span>Canvas format</span>
                        <select value={creativeFormat} onChange={(event) => setCreativeFormat(event.target.value)} disabled={creativeBusy}>
                          <option>Square</option>
                          <option>Landscape</option>
                          <option>Portrait</option>
                        </select>
                      </div>
                      <div className="format-hint">
                        <strong>{creativeFormat === "Square" ? "1:1" : creativeFormat === "Landscape" ? "3:2" : "2:3"}</strong>
                        <span>{creativeFormat === "Square" ? "Social posts" : creativeFormat === "Landscape" ? "Websites & banners" : "Stories & vertical ads"}</span>
                      </div>
                    </div>

                    {creativeError && <div className="error-banner"><X size={16} />{creativeError}</div>}

                    <button className="primary-button studio-generate" type="submit" disabled={creativeBusy || creativePrompt.trim().length < 20}>
                      {creativeBusy ? <><Loader2 className="spin" size={17} /> Creating your visual...</> : <><Sparkles size={17} /> Generate visual <ArrowRight size={16} /></>}
                    </button>
                    <p className="studio-disclaimer">AI-generated concepts may need final typography or logo refinement before commercial use. Nothing is published automatically.</p>
                  </form>
                </section>

                <section className="panel studio-gallery">
                  <div className="panel-heading">
                    <div>
                      <div className="section-kicker">YOUR CREATIVE LIBRARY</div>
                      <h2>Generated visuals</h2>
                      <p>Your creations from this session.</p>
                    </div>
                    <span className="team-count">{creativeAssets.length} ASSETS</span>
                  </div>

                  {creativeBusy && (
                    <div className="studio-generating">
                      <div className="studio-loader"><Loader2 className="spin" size={25} /></div>
                      <strong>Your visual is being created</strong>
                      <span>The AI image engine is working. This can take a little while.</span>
                    </div>
                  )}

                  {creativeAssets.length > 0 ? (
                    <div className="studio-asset-grid">
                      {creativeAssets.map((asset) => (
                        <article className="studio-asset" key={asset.id}>
                          <a href={asset.url} target="_blank" rel="noreferrer" className="studio-image-link">
                            <img src={asset.url} alt="AI-generated creative visual" />
                          </a>
                          <div className="studio-asset-info">
                            <div><strong>{asset.size}</strong><span>{new Date(asset.createdAt).toLocaleString()}</span></div>
                            <a className="secondary-button studio-download" href={asset.url} download={`forge-creative-${asset.id}.png`}>
                              <Download size={14} /> Download
                            </a>
                          </div>
                          <p>{asset.prompt}</p>
                        </article>
                      ))}
                    </div>
                  ) : !creativeBusy ? (
                    <div className="studio-empty">
                      <div className="studio-empty-icon"><ImagePlus size={26} /></div>
                      <strong>Your creative library starts here.</strong>
                      <span>Generate your first visual and it will appear in this space.</span>
                    </div>
                  ) : null}
                </section>
              </div>
            </div>
          ) : (
            <section className="coming-soon">
              <div className="coming-icon"><Sparkles size={28} /></div>
              <div className="eyebrow">FORGE AI WORKSPACE</div>
              <h1>{activePage}</h1>
              <p>This module is part of the FORGE AI platform roadmap. The live AI mission workspace is ready to use now.</p>
              <button className="primary-button" onClick={() => setActivePage("Missions")}>Open mission workspace <ArrowRight size={16} /></button>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

export default App;
