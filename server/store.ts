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
const scope = new AsyncLocalStorage<string>();
const states = new Map<string, StoreState>();
const dataDir = path.resolve("data");
const emptyData = (): StoreData => ({ business:{},brand:{},missions:[],content:[],calendar:[],campaigns:[],analytics:[],reports:[],approvals:[] });
const validWorkspace = (id:string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
export function runWithWorkspace<T>(workspaceId:string, callback:()=>T):T {
  if(!validWorkspace(workspaceId)) throw new Error("Invalid workspace scope.");
  return scope.run(workspaceId,callback);
}
function currentKey(){const id=scope.getStore();return id&&validWorkspace(id)?id:"__platform__";}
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
    catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw new Error("1click workspace data is invalid or unreadable.",{cause:error});await persist(state,key);}
  })();
  await state.ready;return {state,key};
}
export async function getBusiness(){const {state}=await ensureLoaded();return state.data.business;}
export async function saveBusiness(value:Record<string,unknown>){const {state,key}=await ensureLoaded();state.data.business={...state.data.business,...value,updatedAt:new Date().toISOString()};await persist(state,key);return state.data.business;}
export async function getBrand(){const {state}=await ensureLoaded();return state.data.brand;}
export async function saveBrand(value:Record<string,unknown>){const {state,key}=await ensureLoaded();state.data.brand={...state.data.brand,...value,updatedAt:new Date().toISOString()};await persist(state,key);return state.data.brand;}
type Collection="missions"|"content"|"calendar"|"campaigns"|"analytics"|"reports"|"approvals";
export async function list(key:Collection){const {state}=await ensureLoaded();return state.data[key];}
export async function getById(key:Collection,id:string){const {state}=await ensureLoaded();return state.data[key].find(item=>item.id===id);}
export async function create(key:Collection,value:Record<string,unknown>){const {state, key:scopeKey}=await ensureLoaded();const item:RecordWithId={...value,id:String(value.id||randomUUID()),createdAt:String(value.createdAt||new Date().toISOString()),updatedAt:new Date().toISOString()};state.data[key].unshift(item);await persist(state,scopeKey);return item;}
export async function update(key:Collection,id:string,value:Record<string,unknown>){const {state, key:scopeKey}=await ensureLoaded();const index=state.data[key].findIndex(item=>item.id===id);if(index<0)return undefined;state.data[key][index]={...state.data[key][index],...value,id,updatedAt:new Date().toISOString()};await persist(state,scopeKey);return state.data[key][index];}
export async function remove(key:Collection,id:string){const {state, key:scopeKey}=await ensureLoaded();const before=state.data[key].length;state.data[key]=state.data[key].filter(item=>item.id!==id);if(state.data[key].length===before)return false;await persist(state,scopeKey);return true;}
