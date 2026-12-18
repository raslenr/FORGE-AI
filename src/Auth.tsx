import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Command, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Sparkles, X } from "lucide-react";
import App from "./App";
import { clearSession, readSession, writeSession, type OneClickSession } from "./auth-session";
import "./auth.css";

type Workspace = { id: string; name: string; slug: string; role: string };
type AuthPayload = { user?: { id: string; email?: string }; authenticated?: boolean; confirmationRequired?: boolean };

async function account<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as { error?: string }).error || "Something went wrong.");
  return data as T;
}

const PKCE_VERIFIER_KEY = "oneclick_pkce_verifier";
function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const random = new Uint8Array(32);
  crypto.getRandomValues(random);

  const verifier = base64Url(random);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier)
  );

  return {
    verifier,
    challenge: base64Url(new Uint8Array(digest))
  };
}

function Brand() { return <a className="auth-brand" href="/"><span><Command size={21}/></span><b>1click<small>AI MARKETING TEAM</small></b></a>; }

export function AuthPage() {
  const params = new URLSearchParams(window.location.search);
  const [mode,setMode]=useState<"login"|"signup">(params.get("mode")==="signup"?"signup":"login");
  const [stage,setStage]=useState<"account"|"workspace">(params.get("setup")==="workspace"?"workspace":"account");
  const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [confirm,setConfirm]=useState("");
  const [workspaceName,setWorkspaceName]=useState(""); const [showPassword,setShowPassword]=useState(false);
  const [busy,setBusy]=useState(()=>{const query=new URLSearchParams(window.location.search);const hash=new URLSearchParams(window.location.hash.replace(/^#/, ""));const hasError=Boolean(hash.get("error_code")||query.get("error_code")||query.get("error"));const code=query.get("code")||"";const accessToken=hash.get("access_token")||"";const refreshToken=hash.get("refresh_token")||"";return !hasError&&(Boolean(code&&sessionStorage.getItem(PKCE_VERIFIER_KEY))||Boolean(accessToken&&refreshToken));}); const [error,setError]=useState(()=>{const query=new URLSearchParams(window.location.search);const hash=new URLSearchParams(window.location.hash.replace(/^#/, ""));const code=query.get("code")||"";const accessToken=hash.get("access_token")||"";const refreshToken=hash.get("refresh_token")||"";const errorCode=hash.get("error_code")||query.get("error_code")||query.get("error");const description=hash.get("error_description")||query.get("error_description");if(errorCode)return (description||"Email confirmation failed. Request a new confirmation email and try again.").slice(0,300);if(code&&!sessionStorage.getItem(PKCE_VERIFIER_KEY))return "This confirmation link was opened in a different browser session. Sign in with your password to continue.";if((code||accessToken||refreshToken)&&!(code||(accessToken&&refreshToken)))return "The confirmation response was incomplete. Please sign in or request a new confirmation email.";return "";}); const [notice,setNotice]=useState(()=>params.get("confirmed")==="1"?"Your email has been confirmed. Sign in to continue to your 1click workspace.":"");
  const [canResendConfirmation,setCanResendConfirmation]=useState(true);
  const confirmationStarted=useRef(false);
  const [configured,setConfigured]=useState<boolean|null>(null);
  useEffect(()=>{account<{configured:boolean}>("/api/account/config").then(x=>setConfigured(x.configured)).catch(()=>setConfigured(false));},[]);
  const continueWithSession=useCallback(async(user?: {id:string;email?:string})=>{
    const session:OneClickSession={authenticated:true,user};
    writeSession(session);
    const result=await account<{workspaces:Workspace[]}>("/api/account/workspaces",{method:"GET"});
    if(result.workspaces.length){
      const chosen=result.workspaces[0];
      writeSession({...session,workspace_id:chosen.id});
      window.location.assign("/app");
    }else{setStage("workspace");setNotice("Your account is ready. Create your business workspace to continue.");}
  },[]);
  useEffect(()=>{
    if(confirmationStarted.current)return;
    const query=new URLSearchParams(window.location.search);
    const hash=new URLSearchParams(window.location.hash.replace(/^#/,""));
    const authCode=query.get("code")||"";
    const accessToken=hash.get("access_token")||"";
    const refreshToken=hash.get("refresh_token")||"";
    const errorCode=hash.get("error_code")||query.get("error_code")||query.get("error");

    if(!authCode&&!accessToken&&!refreshToken&&!errorCode){
      return;
    }

    confirmationStarted.current=true;
    // Remove one-time credentials from the address bar before making any network request.
    const cleanUrl=new URL(window.location.href);
    cleanUrl.searchParams.delete("code");
    cleanUrl.hash="";
    window.history.replaceState(null,document.title,`${cleanUrl.pathname}${cleanUrl.search}`);

    if(errorCode){
      return;
    }

    let exchangePath="/api/account/session/exchange";
    let exchangeBody:Record<string,unknown>;
    if(authCode){
      const codeVerifier=sessionStorage.getItem(PKCE_VERIFIER_KEY)||"";
      sessionStorage.removeItem(PKCE_VERIFIER_KEY);
      if(!codeVerifier)return;
      exchangePath="/api/account/session/exchange-code";
      exchangeBody={auth_code:authCode,code_verifier:codeVerifier};
    }else if(accessToken&&refreshToken){
      // Supabase resend links may return an implicit session; validate it server-side before setting cookies.
      sessionStorage.removeItem(PKCE_VERIFIER_KEY);
      exchangeBody={access_token:accessToken,refresh_token:refreshToken,expires_in:Number(hash.get("expires_in"))||3600};
    }else{
      return;
    }

    void (async()=>{
      try{
        const result=await account<AuthPayload>(exchangePath,{method:"POST",body:JSON.stringify(exchangeBody)});
        if(!result.authenticated||!result.user?.id)throw new Error("Email confirmation did not create a valid session.");
        setMode("login");
        setCanResendConfirmation(false);
        setNotice("Email confirmed successfully. Preparing your workspaceâ€¦");
        await continueWithSession(result.user);
      }catch(err){
        setError(err instanceof Error?err.message:"Unable to complete email confirmation. Please sign in again.");
      }finally{
        setBusy(false);
      }
    })();
  },[continueWithSession]);

  const resendConfirmation=async()=>{
    setBusy(true);setError("");setNotice("");
    try{
      await account<{success:boolean}>("/api/account/resend-confirmation",{
        method:"POST",
        body:JSON.stringify({email})
      });
      setNotice("If an unconfirmed account exists for this email, a fresh confirmation link has been sent.");
    }catch(err){
      setError(err instanceof Error?err.message:"Unable to request a new confirmation email.");
    }finally{setBusy(false);}
  };
  const submitAccount=async(e:FormEvent)=>{
    e.preventDefault();setBusy(true);setError("");setNotice("");
    try{
      if(mode==="signup"){
        if(password!==confirm)throw new Error("Your passwords do not match.");
        if(password.length<12)throw new Error("Use at least 12 characters for a stronger password.");
        const pkce = await createPkcePair();
        sessionStorage.setItem(PKCE_VERIFIER_KEY, pkce.verifier);
        const result=await account<AuthPayload>("/api/account/signup",{method:"POST",body:JSON.stringify({email,password,code_challenge:pkce.challenge})});
        if(result.authenticated){setCanResendConfirmation(false);await continueWithSession(result.user);}
        else{setCanResendConfirmation(true);setNotice("Check your email for the confirmation link. Open it to confirm your account, or request a fresh link below.");setMode("login");}
      }else{
        try {
          const result=await account<AuthPayload>("/api/account/login",{method:"POST",body:JSON.stringify({email,password})});
          if(!result.authenticated)throw new Error("Sign-in did not create a valid session.");
          await continueWithSession(result.user);
        } catch(customerError) {
          try {
            const admin=await account<{authenticated:boolean}>("/api/admin/auth/login",{
              method:"POST",
              body:JSON.stringify({email,password})
            });
            if(!admin.authenticated)throw customerError;
            window.location.replace("/admin/");
            return;
          } catch {
            throw customerError;
          }
        }
      }
    }catch(err){setError(err instanceof Error?err.message:"Unable to continue.");}
    finally{setBusy(false);}
  };
  const createWorkspace=async(e:FormEvent)=>{
    e.preventDefault();const session=readSession();if(!session){setError("Your session expired. Please sign in again.");setStage("account");return;}
    setBusy(true);setError("");
    try{
      const result=await account<{workspace:Workspace}>("/api/account/workspaces",{method:"POST",body:JSON.stringify({name:workspaceName})});
      writeSession({...session,workspace_id:result.workspace.id});
      window.location.assign("/app");
    }catch(err){setError(err instanceof Error?err.message:"Could not create your workspace.");}
    finally{setBusy(false);}
  };
  return <main className="auth-screen"><div className="auth-glow auth-glow-a"/><div className="auth-glow auth-glow-b"/>
    <header className="auth-top"><Brand/><a href="/" className="back-home"><ArrowLeft size={15}/> Back to 1click</a></header>
    <section className="auth-layout"><div className="auth-story"><div className="auth-kicker"><Sparkles size={14}/> YOUR BUSINESS, BACKED BY A FULL TEAM</div><h1>Make room for <em>better growth.</em></h1><p>One workspace for your brand, content, campaigns and eight coordinated AI marketing specialists.</p>
      <div className="auth-benefits"><div><CheckCircle2/> One connected marketing workspace</div><div><CheckCircle2/> Your strategy and content in one place</div><div><CheckCircle2/> You approve every external action</div></div>
      <div className="auth-trust"><ShieldCheck size={16}/> Your account is protected by Supabase Authentication.</div></div>
      <section className="auth-card">
        {stage==="workspace"?<><div className="auth-icon"><Command size={21}/></div><div className="auth-card-kicker">ONE LAST STEP</div><h2>Create your workspace</h2><p>Give your business a home. You can add more team members later.</p>
          <form onSubmit={createWorkspace} className="auth-form"><label>Business or workspace name<input value={workspaceName} onChange={e=>setWorkspaceName(e.target.value)} required minLength={2} maxLength={100} placeholder="e.g. Studio Nova"/></label>{error&&<div className="auth-error"><X size={15}/>{error}</div>}{notice&&<div className="auth-notice"><CheckCircle2 size={15}/>{notice}</div>}<button disabled={busy}>{busy?"Creating workspaceâ€¦":<>Create workspace <ArrowRight size={16}/></>}</button></form>
        </>:<><div className="auth-icon"><LockKeyhole size={21}/></div><div className="auth-card-kicker">{mode==="signup"?"START YOUR WORKSPACE":"WELCOME BACK"}</div><h2>{mode==="signup"?"Create your account":"Sign in to 1click"}</h2><p>{mode==="signup"?"Start building your business with a coordinated AI marketing team.":"Continue to your business workspace."}</p>
          <div className="auth-tabs"><button type="button" className={mode==="login"?"active":""} onClick={()=>{setMode("login");setError("");setNotice("");}}>Sign in</button><button type="button" className={mode==="signup"?"active":""} onClick={()=>{setMode("signup");setCanResendConfirmation(false);setError("");setNotice("");}}>Create account</button></div>
          <form onSubmit={submitAccount} className="auth-form"><label>Email address<div className="auth-input-icon"><Mail size={16}/><input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="you@company.com"/></div></label><label>Password<div className="auth-input-icon"><LockKeyhole size={16}/><input type={showPassword?"text":"password"} autoComplete={mode==="signup"?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)} required minLength={mode==="signup"?12:1} placeholder={mode==="signup"?"At least 12 characters":"Your password"}/><button type="button" className="password-toggle" onClick={()=>setShowPassword(!showPassword)} aria-label={showPassword?"Hide password":"Show password"}>{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}</button></div></label>
            {mode==="signup"&&<label>Confirm password<input type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required minLength={12} placeholder="Enter your password again"/></label>}
            {error&&<div className="auth-error"><X size={15}/>{error}</div>}{notice&&<div className="auth-notice"><CheckCircle2 size={15}/>{notice}</div>}
            {!configured&&<div className="auth-error"><X size={15}/>Customer authentication is not configured. Check SUPABASE_URL and SUPABASE_ANON_KEY in the server environment.</div>}
            <button disabled={busy||!configured}>{busy?"Please waitâ€¦":<>{mode==="signup"?"Create your account":"Sign in"} <ArrowRight size={16}/></>}</button>
            {canResendConfirmation&&mode==="login"&&<button type="button" className="auth-resend" onClick={resendConfirmation} disabled={busy||!email.trim()}>{busy?"Sendingâ€¦":"Resend confirmation email"}</button>}
          </form><div className="auth-secure"><ShieldCheck size={14}/> Encrypted session Â· Secure account access</div>
        </>}
      </section>
    </section><footer className="auth-footer">1click Â· Your business deserves a full marketing team.</footer>
  </main>;
}

export function ProtectedApp(){
  const [status,setStatus]=useState<"checking"|"ready">("checking");
  useEffect(()=>{
    let active=true;
    const boot=async()=>{
      let session:OneClickSession=readSession()||{authenticated:true};
      let user:{id:string;email?:string}|undefined;
      try{
        const me=await account<{user:{id:string;email?:string}}>("/api/account/me",{method:"GET"});
        if(!me.user?.id)throw new Error("Session expired");
        user=me.user;
      }catch{
        try{
          const refreshed=await account<{user:{id:string;email?:string};authenticated:boolean}>("/api/account/refresh",{method:"POST",body:JSON.stringify({})});
          if(!refreshed.authenticated)throw new Error("Refresh failed");
          user=refreshed.user;
        }catch{clearSession();window.location.replace("/auth");return;}
      }
      try{
        const workspaces=await account<{workspaces:Workspace[]}>("/api/account/workspaces",{method:"GET"});
        const selected=workspaces.workspaces.find(w=>w.id===session?.workspace_id)||workspaces.workspaces[0];
        if(!selected){window.location.replace("/auth?setup=workspace");return;}
        session={...session,authenticated:true,user,workspace_id:selected.id};writeSession(session);
        if(active)setStatus("ready");
      }catch{clearSession();window.location.replace("/auth");}
    };
    void boot();return()=>{active=false;};
  },[]);
  if(status!=="ready")return <div className="auth-loading"><div className="auth-spinner"/><span>SECURING YOUR WORKSPACE</span></div>;
  return <App/>;
}


export function EmailConfirmPage() {
  const params = new URLSearchParams(window.location.search);
  const tokenHash = params.get("token_hash") || "";
  const type = params.get("type") || "email";

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() =>
    tokenHash ? "" : "This confirmation link is incomplete. Request a new email."
  );

  const confirmEmail = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      if (
        type !== "email" ||
        !/^[A-Za-z0-9_-]{20,512}$/.test(tokenHash)
      ) {
        throw new Error("This confirmation link is invalid or incomplete. Request a new email.");
      }

      const result = await account<AuthPayload>(
        "/api/account/confirm",
        {
          method: "POST",
          body: JSON.stringify({
            token_hash: tokenHash,
            type: "email"
          })
        }
      );

      if (!result.authenticated || !result.user?.id) {
        throw new Error("Supabase did not return a valid confirmed session.");
      }

      window.location.replace("/app");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Email confirmation failed. Request a new confirmation email."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-screen">
      <header className="auth-top">
        <Brand />
        <a href="/" className="back-home">
          <ArrowLeft size={15} /> Back to 1click
        </a>
      </header>

      <section className="auth-layout">
        <div className="auth-story">
          <div className="auth-kicker">
            <ShieldCheck size={14} /> SECURE ACCOUNT VERIFICATION
          </div>
          <h1>One last step. <em>You're almost in.</em></h1>
          <p>
            Confirm your email address to activate your 1click account
            and access your AI marketing workspace.
          </p>
        </div>

        <section className="auth-card">
          <div className="auth-icon"><Mail size={21} /></div>
          <div className="auth-card-kicker">EMAIL VERIFICATION</div>
          <h2>Confirm your email</h2>
          <p>
            Press the button below to securely verify your email address.
          </p>

          <form onSubmit={confirmEmail} className="auth-form">
            {error && <div className="auth-error"><X size={15} />{error}</div>}
            <button type="submit" disabled={busy || !tokenHash}>
              {busy ? "Verifying your email…" : "Confirm email address"}
              {!busy && <ArrowRight size={16} />}
            </button>
          </form>

          <div className="auth-secure">
            <ShieldCheck size={14} />
            Secure verification powered by Supabase.
          </div>
        </section>
      </section>

      <footer className="auth-footer">
        1click · Your business deserves a full marketing team.
      </footer>
    </main>
  );
}

