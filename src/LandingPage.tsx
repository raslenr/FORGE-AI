import {
  Activity, ArrowRight, Bot, CheckCircle2, Command,
  LockKeyhole, LogIn, Palette, Search, ShieldCheck,
  Target, Megaphone, PenTool, Globe2
} from "lucide-react";
import "./landing.css";
import AIUniverse3D from "./AIUniverse3D";

const agents = [
  { short: "CMO", name: "Chief Marketing Officer", role: "Strategy & coordination", icon: Target },
  { short: "MI", name: "Market Intelligence", role: "Market & competitors", icon: Search },
  { short: "BS", name: "Brand Strategist", role: "Positioning & identity", icon: Palette },
  { short: "SM", name: "Social Media Director", role: "Social content strategy", icon: Globe2 },
  { short: "CD", name: "Creative Director", role: "Campaign concepts", icon: PenTool },
  { short: "SEO", name: "SEO & Content", role: "Search & content", icon: Activity },
  { short: "PM", name: "Performance Marketing", role: "Advertising strategy", icon: Megaphone },
  { short: "GA", name: "Growth Analyst & Auditor", role: "Quality & growth review", icon: ShieldCheck },
];

export default function LandingPage() {
  return (
    <main className="landing">
      <header className="lnav">
        <a className="lbrand" href="/" aria-label="1click home">
          <span className="brand-mark brand-mark-1click" aria-hidden="true">
  <svg viewBox="0 0 220 220" fill="none">
    <path d="M91 38 128 17 Q139 11 150 20 L176 41 Q186 49 176 59 L151 80 151 184 Q151 198 137 198 L111 198 Q97 198 97 184 L97 103 78 119 Q68 127 59 117 L43 99 Q34 89 45 80Z"
      fill="url(#brandBlue)" />
    <path d="M53 151 C66 99 111 66 161 73 C202 79 218 107 198 133 C181 157 145 170 112 162"
      stroke="#DDFBFF" strokeWidth="13" strokeLinecap="round" />
    <defs>
      <linearGradient id="brandBlue" x1="45" y1="18" x2="180" y2="198" gradientUnits="userSpaceOnUse">
        <stop stopColor="#9BEAFF" />
        <stop offset=".32" stopColor="#1768F5" />
        <stop offset=".72" stopColor="#0641C8" />
        <stop offset="1" stopColor="#69D5FF" />
      </linearGradient>
    </defs>
  </svg>
</span>
          <b>1click<small>AI MARKETING TEAM</small></b>
        </a>
        <nav>
          <a href="#how">How it works</a>
          <a href="#workforce">AI workforce</a>
          <a href="#control">Your control</a>
        </nav>
        <div className="nav-actions">
          <a className="nav-login" href="/auth"><LogIn size={15} /> Sign in</a>
          <a className="cta" href="/auth?mode=signup">Start free <ArrowRight size={16} /></a>
          <a className="admin-entry" href="/admin"><LockKeyhole size={14} /> Admin</a>
        </div>
      </header>

      <section className="lhero lhero-reference">
        <div className="hero-copy hero-copy-reference">
          <h1>Eight minds.<br />One <span className="gradient-text">growth</span><br /><span className="gradient-text">engine.</span></h1>
          <p className="hero-description">
            You stay in control.<br />
            Eight coordinated specialists.<br />
            One team. Shared context.
          </p>
          <div className="hero-actions">
            <a className="cta cta-large" href="/auth?mode=signup">Build your marketing team <ArrowRight size={17} /></a>
            <a className="text-link" href="#how">Learn more <ArrowRight size={16} /></a>
          </div>
        </div>
        <AIUniverse3D />
      </section>

      <div className="logo-strip">
        <span>BUILT FOR AMBITIOUS SMALL BUSINESSES</span>
        <b>RETAIL</b><i /><b>HOSPITALITY</b><i /><b>CREATORS</b><i /><b>SERVICES</b><i /><b>ONLINE STORES</b>
      </div>

      <section className="lsection workflow-section" id="how">
        <div className="section-heading">
          <div>
            <div className="eyebrow">FROM BRIEF TO BETTER DECISIONS</div>
            <h2>Your next marketing move,<br /><span className="gradient-text">built as a team.</span></h2>
          </div>
          <p>Not eight disconnected chatbots. One coordinated workflow with shared business context and a quality checkpoint.</p>
        </div>
        <div className="workflow-grid">
          <article className="workflow-card">
            <span className="workflow-number">01 / INPUT</span>
            <div className="workflow-icon"><Target size={22} /></div>
            <h3>Understand the business</h3>
            <p>Start with your business, audience, goals, and brand context. Your team works from the same foundation.</p>
            <div className="workflow-foot">BUSINESS CONTEXT <span>→</span></div>
          </article>
          <article className="workflow-card featured">
            <span className="workflow-number">02 / COLLABORATION</span>
            <div className="workflow-icon"><Bot size={22} /></div>
            <h3>Specialists work in sync</h3>
            <p>The CMO coordinates market, brand, social, creative, SEO, and performance work across the mission.</p>
            <div className="workflow-foot">SHARED INTELLIGENCE <span>→</span></div>
          </article>
          <article className="workflow-card">
            <span className="workflow-number">03 / REVIEW</span>
            <div className="workflow-icon"><ShieldCheck size={22} /></div>
            <h3>Audit before delivery</h3>
            <p>The Growth Analyst checks claims and consistency. You review the resulting strategy and creative drafts.</p>
            <div className="workflow-foot">OWNER IN CONTROL <span>✓</span></div>
          </article>
        </div>
      </section>

      <section className="workforce-section" id="workforce">
        <div className="workforce-intro">
          <div className="eyebrow">THE PEOPLE BEHIND THE PROCESS</div>
          <h2>A whole department.<br /><span className="gradient-text">One shared mission.</span></h2>
          <p>Each specialist has a clear role. The team shares context, passes findings forward, and works toward one coherent result.</p>
          <a className="text-link" href="/auth?mode=signup">Meet your team <ArrowRight size={16} /></a>
        </div>
        <div className="workforce-list">
          {agents.map((agent, index) => {
            const Icon = agent.icon;
            return <article className="workforce-row" key={agent.short}>
              <span className="workforce-index">0{index + 1}</span>
              <span className="workforce-icon"><Icon size={18} /></span>
              <span className="workforce-copy"><b>{agent.name}</b><small>{agent.role}</small></span>
              <span className="workforce-arrow">↗</span>
            </article>;
          })}
        </div>
      </section>

      <section className="control-section" id="control">
        <div className="control-orb"><div className="control-orb-inner"><ShieldCheck size={42} /></div></div>
        <div className="control-copy">
          <div className="eyebrow">YOUR BUSINESS. YOUR DECISIONS.</div>
          <h2>AI does the groundwork.<br /><span className="gradient-text">You stay in control.</span></h2>
          <p>Review the mission report, refine your brand, manage content, and decide what happens next. 1click prepares the work; external actions remain yours to approve.</p>
          <div className="control-promise"><CheckCircle2 size={18} /> Nothing is published or spent without your approval.</div>
          <a className="cta cta-large" href="/auth?mode=signup">Start your workspace <ArrowRight size={17} /></a>
        </div>
      </section>

      <section className="final-cta">
        <div className="eyebrow">YOUR MARKETING TEAM IS READY</div>
        <h2>Make your next move<br /><span className="gradient-text">a smarter one.</span></h2>
        <a className="cta cta-large" href="/auth?mode=signup">Create your workspace <ArrowRight size={17} /></a>
      </section>

      <footer className="lfooter">
        <a className="footer-brand" href="/"><Command size={18} /> 1click</a>
        <span>Your business deserves a full marketing team.</span>
        <a href="/admin"><LockKeyhole size={14} /> Secure owner access</a>
      </footer>
    </main>
  );
}






