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
type WorkspaceScope = { workspaceId: string; userId: string; accessToken: string };
type StoreState = { data: StoreData; ready: Promise<void> | null };
const scope = new AsyncLocalStorage<WorkspaceScope>();
const states = new Map<string, StoreState>();
const dataDir = path.resolve("data");
const emptyData = (): StoreData => ({ business:{},brand:{},missions:[],content:[],calendar:[],campaigns:[],analytics:[],reports:[],approvals:[] });
const validWorkspace = (id:string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
const validRecordId = validWorkspace;
const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
const remoteEnabled = Boolean(supabaseUrl && supabaseKey);

export function getStorageBackend() {
  if (remoteEnabled) return "supabase";
  if (supabaseUrl || process.env.NODE_ENV === "production") return "unconfigured";
  return "local-development";
}
export function getCurrentWorkspaceScope() {
  return scope.getStore() || null;
}
export function runWithWorkspace<T>(workspaceId:string, userId:string, accessToken:string, callback:()=>T):T {
  if(!validWorkspace(workspaceId) || !userId || !accessToken) throw new Error("A verified workspace, user and access token are required.");
  return scope.run({ workspaceId, userId, accessToken }, callback);
}
function currentKey(){const item=scope.getStore();return item&&validWorkspace(item.workspaceId)?item.workspaceId:"__platform__";}
function currentScope():WorkspaceScope {
  const value=scope.getStore();
  if(!value) throw new Error("Workspace context is missing. Authenticate and select a workspace first.");
  return value;
}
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
  if (supabaseUrl || process.env.NODE_ENV === "production") throw new Error("Local JSON storage is disabled when Supabase is configured or in production.");
  const key=currentKey(),state=getState();
  state.ready??=(async()=>{
    const file=fileFor(key);await mkdir(path.dirname(file),{recursive:true});
    try{state.data={...emptyData(),...(JSON.parse(await readFile(file,"utf8")) as Partial<StoreData>)};}
    catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw new Error("1click workspace data is invalid or unreadable.",{cause:error});await persist(state,key);}
  })();
  await state.ready;return {state,key};
}
async function rest<T>(pathAndQuery:string, init:RequestInit = {}):Promise<T> {
  if (!remoteEnabled || !supabaseUrl || !supabaseKey) throw new Error("Supabase workspace storage is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY.");
  const active = currentScope();
  const headers = new Headers(init.headers);
  headers.set("apikey", supabaseKey);
  headers.set("Authorization", `Bearer ${active.accessToken}`);
  headers.set("Content-Type", "application/json");
  const response = await fetch(`${supabaseUrl}${pathAndQuery}`, { ...init, headers });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body && typeof body === "object"
      ? String((body as Record<string, unknown>).message || (body as Record<string, unknown>).details || (body as Record<string, unknown>).error || "Supabase workspace request failed.")
      : "Supabase workspace request failed.";
    const error = new Error(message) as Error & { status?: number; code?: string };
    error.status = response.status;
    if (body && typeof body === "object" && typeof (body as Record<string, unknown>).code === "string") error.code = String((body as Record<string, unknown>).code);
    throw error;
  }
  return body as T;
}
function recordType(key:Collection) { return key; }
type Collection="missions"|"content"|"calendar"|"campaigns"|"analytics"|"reports"|"approvals";
type ProfileRow = { profile: Record<string, unknown>; brand: Record<string, unknown> };
type DbRecord = { id:string; payload:Record<string,unknown>; created_at:string; updated_at:string };
async function getProfileRow():Promise<ProfileRow> {
  const active=currentScope();
  const rows=await rest<ProfileRow[]>(`/rest/v1/workspace_profiles?select=profile,brand&business_id=eq.${active.workspaceId}&limit=1`);
  return rows[0] || {profile:{},brand:{}};
}
async function saveProfileRow(value:ProfileRow) {
  const active=currentScope();
  const rows=await rest<Array<{business_id:string}>>("/rest/v1/workspace_profiles?on_conflict=business_id",{
    method:"POST",
    headers:{"Prefer":"resolution=merge-duplicates,return=representation"},
    body:JSON.stringify({business_id:active.workspaceId,profile:value.profile,brand:value.brand,updated_at:new Date().toISOString()}),
  });
  if(!Array.isArray(rows)||!rows.length)throw new Error("Workspace profile changes require an owner or admin role.");
}
function mapDbRecord(row:DbRecord):RecordWithId {
  return {...row.payload,id:row.id,createdAt:row.payload.createdAt || row.created_at,updatedAt:row.updated_at};
}
export async function getBusiness(){
  if(remoteEnabled) return (await getProfileRow()).profile;
  return (await ensureLoaded()).state.data.business;
}
export async function saveBusiness(value:Record<string,unknown>){
  if(remoteEnabled){const row=await getProfileRow();const profile={...row.profile,...value,updatedAt:new Date().toISOString()};await saveProfileRow({...row,profile});return profile;}
  const {state,key}=await ensureLoaded();state.data.business={...state.data.business,...value,updatedAt:new Date().toISOString()};await persist(state,key);return state.data.business;
}
export async function getBrand(){
  if(remoteEnabled) return (await getProfileRow()).brand;
  return (await ensureLoaded()).state.data.brand;
}
export async function saveBrand(value:Record<string,unknown>){
  if(remoteEnabled){const row=await getProfileRow();const brand={...row.brand,...value,updatedAt:new Date().toISOString()};await saveProfileRow({...row,brand});return brand;}
  const {state,key}=await ensureLoaded();state.data.brand={...state.data.brand,...value,updatedAt:new Date().toISOString()};await persist(state,key);return state.data.brand;
}
export async function list(key:Collection){
  if(remoteEnabled){const active=currentScope();const rows=await rest<DbRecord[]>(`/rest/v1/workspace_records?select=id,payload,created_at,updated_at&business_id=eq.${active.workspaceId}&record_type=eq.${recordType(key)}&order=created_at.desc&limit=1000`);return rows.map(mapDbRecord);}
  return (await ensureLoaded()).state.data[key];
}
export async function getById(key:Collection,id:string){
  if(remoteEnabled){if(!validRecordId(id))return undefined;const active=currentScope();const rows=await rest<DbRecord[]>(`/rest/v1/workspace_records?select=id,payload,created_at,updated_at&business_id=eq.${active.workspaceId}&record_type=eq.${recordType(key)}&id=eq.${id}&limit=1`);return rows[0]?mapDbRecord(rows[0]):undefined;}
  return (await ensureLoaded()).state.data[key].find(item=>item.id===id);
}
export async function create(key:Collection,value:Record<string,unknown>){
  if(remoteEnabled){const active=currentScope();const id=typeof value.id==="string"&&validRecordId(value.id)?value.id:randomUUID();const now=new Date().toISOString();const payload={...value,id,createdAt:String(value.createdAt||now),updatedAt:now};const rows=await rest<DbRecord[]>("/rest/v1/workspace_records",{method:"POST",headers:{"Prefer":"return=representation"},body:JSON.stringify({id,business_id:active.workspaceId,record_type:recordType(key),payload})});if(!rows[0])throw new Error("Supabase did not return the created workspace record.");return mapDbRecord(rows[0]);}
  const {state,key:scopeKey}=await ensureLoaded();const item:RecordWithId={...value,id:String(value.id||randomUUID()),createdAt:String(value.createdAt||new Date().toISOString()),updatedAt:new Date().toISOString()};state.data[key].unshift(item);await persist(state,scopeKey);return item;
}
export async function update(key:Collection,id:string,value:Record<string,unknown>){
  if(remoteEnabled){if(!validRecordId(id))return undefined;const active=currentScope();const current=await getById(key,id);if(!current)return undefined;const now=new Date().toISOString();const payload={...current,...value,id,updatedAt:now};const rows=await rest<DbRecord[]>(`/rest/v1/workspace_records?business_id=eq.${active.workspaceId}&record_type=eq.${recordType(key)}&id=eq.${id}`,{method:"PATCH",headers:{"Prefer":"return=representation"},body:JSON.stringify({payload,updated_at:now})});return rows[0]?mapDbRecord(rows[0]):undefined;}
  const {state,key:scopeKey}=await ensureLoaded();const index=state.data[key].findIndex(item=>item.id===id);if(index<0)return undefined;state.data[key][index]={...state.data[key][index],...value,id,updatedAt:new Date().toISOString()};await persist(state,scopeKey);return state.data[key][index];
}
export async function remove(key:Collection,id:string){
  if(remoteEnabled){if(!validRecordId(id))return false;const active=currentScope();const rows=await rest<Array<{id:string}>>(`/rest/v1/workspace_records?business_id=eq.${active.workspaceId}&record_type=eq.${recordType(key)}&id=eq.${id}`,{method:"DELETE",headers:{"Prefer":"return=representation"}});return rows.length>0;}
  const {state,key:scopeKey}=await ensureLoaded();const before=state.data[key].length;state.data[key]=state.data[key].filter(item=>item.id!==id);if(state.data[key].length===before)return false;await persist(state,scopeKey);return true;
}
