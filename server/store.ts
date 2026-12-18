import { AsyncLocalStorage } from "node:async_hooks";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export type RecordWithId = Record<string, unknown> & { id: string };
type StoreData = {
  business: Record<string, unknown>; brand: Record<string, unknown>;
  missions: RecordWithId[]; content: RecordWithId[]; calendar: RecordWithId[];
  campaigns: RecordWithId[]; analytics: RecordWithId[]; reports: RecordWithId[]; approvals: RecordWithId[];
};
type StoreState = { data: StoreData; ready: Promise<void> | null };
type WorkspaceContext = { workspaceId: string; accessToken: string; role: string };
const scope = new AsyncLocalStorage<WorkspaceContext>();
const states = new Map<string, StoreState>();
const dataDir = path.resolve("data");
const emptyData = (): StoreData => ({ business:{},brand:{},missions:[],content:[],calendar:[],campaigns:[],analytics:[],reports:[],approvals:[] });
const validWorkspace = (id:string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
const validRecordTypes = new Set<Collection>(["missions","content","calendar","campaigns","analytics","reports","approvals"]);
const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;

type SupabaseError = Error & { status?: number; code?: string };
function httpError(message: string, status = 500, code?: string): SupabaseError {
  const error = new Error(message) as SupabaseError;
  error.status = status;
  error.code = code;
  return error;
}
async function workspaceRequest<T>(endpoint: string, init: RequestInit = {}): Promise<T> {
  const context = scope.getStore();
  if (!context?.accessToken || !supabaseUrl || !supabaseKey) {
    throw httpError("Supabase workspace storage is not configured for this request.", 503);
  }
  const headers = new Headers(init.headers);
  headers.set("apikey", supabaseKey);
  headers.set("Authorization", `Bearer ${context.accessToken}`);
  headers.set("Content-Type", "application/json");
  const response = await fetch(`${supabaseUrl}/rest/v1/${endpoint}`, { ...init, headers });
  const raw = await response.text();
  let body: unknown = null;
  if (raw) {
    try { body = JSON.parse(raw); } catch { body = raw; }
  }
  if (!response.ok) {
    const detail = body && typeof body === "object" ? body as Record<string, unknown> : {};
    const message = typeof detail.message === "string" ? detail.message
      : typeof detail.error === "string" ? detail.error
      : "Supabase workspace storage request failed.";
    throw httpError(message, response.status, typeof detail.code === "string" ? detail.code : undefined);
  }
  return body as T;
}
function requireWorkspaceContext(): WorkspaceContext {
  const context = scope.getStore();
  if (!context) throw httpError("Workspace context is missing.", 500);
  return context;
}
function requireWorkspaceAdmin() {
  const { role } = requireWorkspaceContext();
  if (role !== "owner" && role !== "admin") {
    throw httpError("Only workspace owners and admins can change workspace profiles or delete records.", 403);
  }
}
function profileEndpoint(workspaceId: string, select: string) {
  return `workspace_profiles?business_id=eq.${encodeURIComponent(workspaceId)}&select=${select}`;
}
type ProfileRow = { business_id: string; profile?: Record<string, unknown>; brand?: Record<string, unknown> };
async function readProfileField(field: "profile" | "brand") {
  const { workspaceId } = requireWorkspaceContext();
  const rows = await workspaceRequest<ProfileRow[]>(profileEndpoint(workspaceId, field));
  return rows[0]?.[field] || {};
}
async function saveProfileField(field: "profile" | "brand", value: Record<string, unknown>) {
  requireWorkspaceAdmin();
  const { workspaceId } = requireWorkspaceContext();
  const merged = { ...(await readProfileField(field)), ...value, updatedAt: new Date().toISOString() };
  const endpoint = profileEndpoint(workspaceId, "business_id");
  const existing = await workspaceRequest<Array<{ business_id: string }>>(endpoint);
  if (existing.length) {
    const rows = await workspaceRequest<ProfileRow[]>(
      `workspace_profiles?business_id=eq.${encodeURIComponent(workspaceId)}&select=business_id,${field}`,
      { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ [field]: merged, updated_at: new Date().toISOString() }) },
    );
    return rows[0]?.[field] || merged;
  }
  try {
    const rows = await workspaceRequest<ProfileRow[]>(
      "workspace_profiles?select=business_id,profile,brand",
      { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ business_id: workspaceId, [field]: merged }) },
    );
    return rows[0]?.[field] || merged;
  } catch (error) {
    if ((error as SupabaseError).status !== 409) throw error;
    const latest = await readProfileField(field);
    const retried = { ...latest, ...value, updatedAt: new Date().toISOString() };
    const rows = await workspaceRequest<ProfileRow[]>(
      `workspace_profiles?business_id=eq.${encodeURIComponent(workspaceId)}&select=business_id,${field}`,
      { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ [field]: retried, updated_at: new Date().toISOString() }) },
    );
    return rows[0]?.[field] || retried;
  }
}
type Collection = "missions"|"content"|"calendar"|"campaigns"|"analytics"|"reports"|"approvals";
type DatabaseRecord = { id: string; business_id: string; record_type: Collection; payload: Record<string, unknown>; created_at: string; updated_at: string };
function fromDatabase(row: DatabaseRecord): RecordWithId {
  return { ...(row.payload || {}), id: row.id, createdAt: row.created_at, updatedAt: row.updated_at };
}
function toPayload(value: Record<string, unknown>) {
  const payload = { ...value };
  delete payload.id;
  delete payload.createdAt;
  delete payload.updatedAt;
  return payload;
}
function recordEndpoint(type: Collection, extra = "") {
  const { workspaceId } = requireWorkspaceContext();
  return `workspace_records?business_id=eq.${encodeURIComponent(workspaceId)}&record_type=eq.${encodeURIComponent(type)}${extra}`;
}
export function runWithWorkspace<T>(workspaceId:string, callback:()=>T, auth: { accessToken: string; role: string }):T {
  if(!validWorkspace(workspaceId)) throw new Error("Invalid workspace scope.");
  if (!auth.accessToken) throw new Error("Authenticated workspace token is required.");
  return scope.run({ workspaceId, accessToken: auth.accessToken, role: auth.role }, callback);
}
function currentKey(){const id=scope.getStore()?.workspaceId;return id&&validWorkspace(id)?id:"__platform__";}
function fileFor(key:string){return key==="__platform__"?path.join(dataDir,"forge-ai.json"):path.join(dataDir,"workspaces",key,"forge-ai.json");}
function getState():StoreState{
  const key=currentKey();let state=states.get(key);
  if(!state){state={data:emptyData(),ready:null};states.set(key,state);}
  return state;
}
async function persist(state:StoreState,key:string){
  const file=fileFor(key);await mkdir(path.dirname(file),{recursive:true});
  const temp=`${file}.${randomUUID()}.tmp`;
  await writeFile(temp,JSON.stringify(state.data,null,2),"utf8");
  try{await rename(temp,file);}catch(error){
    if((error as NodeJS.ErrnoException).code!=="EPERM")throw error;
    await unlink(file).catch(e=>{if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e;});
    await rename(temp,file);
  }
}
async function ensureLoaded():Promise<{state:StoreState;key:string}>{
  const key=currentKey(),state=getState();
  state.ready??=(async()=>{
    const file=fileFor(key);await mkdir(path.dirname(file),{recursive:true});
    try{state.data={...emptyData(),...(JSON.parse(await readFile(file,"utf8")) as Partial<StoreData>)};}
    catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw new Error("1click platform data is invalid or unreadable.",{cause:error});await persist(state,key);}
  })();
  await state.ready;return {state,key};
}
export async function getBusiness(){
  if (scope.getStore()) return readProfileField("profile");
  const {state}=await ensureLoaded();return state.data.business;
}
export async function saveBusiness(value:Record<string,unknown>){
  if (scope.getStore()) return saveProfileField("profile", value);
  const {state,key}=await ensureLoaded();state.data.business={...state.data.business,...value,updatedAt:new Date().toISOString()};await persist(state,key);return state.data.business;
}
export async function getBrand(){
  if (scope.getStore()) return readProfileField("brand");
  const {state}=await ensureLoaded();return state.data.brand;
}
export async function saveBrand(value:Record<string,unknown>){
  if (scope.getStore()) return saveProfileField("brand", value);
  const {state,key}=await ensureLoaded();state.data.brand={...state.data.brand,...value,updatedAt:new Date().toISOString()};await persist(state,key);return state.data.brand;
}
export async function list(key:Collection){
  if (scope.getStore()) {
    if (!validRecordTypes.has(key)) throw httpError("Unsupported workspace record type.", 400);
    const rows = await workspaceRequest<DatabaseRecord[]>(recordEndpoint(key, "&select=id,business_id,record_type,payload,created_at,updated_at&order=created_at.desc"));
    return rows.map(fromDatabase);
  }
  const {state}=await ensureLoaded();return state.data[key];
}
export async function getById(key:Collection,id:string){
  if (scope.getStore()) {
    const rows = await workspaceRequest<DatabaseRecord[]>(recordEndpoint(key, `&id=eq.${encodeURIComponent(id)}&select=id,business_id,record_type,payload,created_at,updated_at&limit=1`));
    return rows[0] ? fromDatabase(rows[0]) : undefined;
  }
  const {state}=await ensureLoaded();return state.data[key].find(item=>item.id===id);
}
export async function create(key:Collection,value:Record<string,unknown>){
  if (scope.getStore()) {
    const { workspaceId } = requireWorkspaceContext();
    const candidateId = typeof value.id === "string" && validWorkspace(value.id) ? value.id : randomUUID();
    const createdAt = typeof value.createdAt === "string" ? value.createdAt : new Date().toISOString();
    const rows = await workspaceRequest<DatabaseRecord[]>(
      "workspace_records?select=id,business_id,record_type,payload,created_at,updated_at",
      { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ id: candidateId, business_id: workspaceId, record_type: key, payload: toPayload(value), created_at: createdAt }) },
    );
    if (!rows[0]) throw httpError("Supabase did not return the created workspace record.", 502);
    return fromDatabase(rows[0]);
  }
  const {state, key:scopeKey}=await ensureLoaded();const item:RecordWithId={...value,id:String(value.id||randomUUID()),createdAt:String(value.createdAt||new Date().toISOString()),updatedAt:new Date().toISOString()};state.data[key].unshift(item);await persist(state,scopeKey);return item;
}
export async function update(key:Collection,id:string,value:Record<string,unknown>){
  if (scope.getStore()) {
    const existing = await getById(key, id);
    if (!existing) return undefined;
    const merged = { ...existing, ...value, id, updatedAt: new Date().toISOString() };
    const rows = await workspaceRequest<DatabaseRecord[]>(
      recordEndpoint(key, `&id=eq.${encodeURIComponent(id)}&select=id,business_id,record_type,payload,created_at,updated_at`),
      { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ payload: toPayload(merged), updated_at: merged.updatedAt }) },
    );
    return rows[0] ? fromDatabase(rows[0]) : undefined;
  }
  const {state, key:scopeKey}=await ensureLoaded();const index=state.data[key].findIndex(item=>item.id===id);if(index<0)return undefined;state.data[key][index]={...state.data[key][index],...value,id,updatedAt:new Date().toISOString()};await persist(state,scopeKey);return state.data[key][index];
}
export async function remove(key:Collection,id:string){
  if (scope.getStore()) {
    requireWorkspaceAdmin();
    const rows = await workspaceRequest<Array<{ id: string }>>(
      recordEndpoint(key, `&id=eq.${encodeURIComponent(id)}&select=id`),
      { method: "DELETE", headers: { Prefer: "return=representation" } },
    );
    return rows.length > 0;
  }
  const {state, key:scopeKey}=await ensureLoaded();const before=state.data[key].length;state.data[key]=state.data[key].filter(item=>item.id!==id);if(state.data[key].length===before)return false;await persist(state,scopeKey);return true;
}
