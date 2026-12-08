import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

const supabaseUrl=process.env.SUPABASE_URL?.replace(/\/$/,"");
const secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
const root=path.resolve("data","workspaces");
const collections=["missions","content","calendar","campaigns","analytics","reports","approvals"] as const;
type LegacyRecord=Record<string,unknown>&{id?:string};
type LegacyWorkspace={
  business?:Record<string,unknown>;
  brand?:Record<string,unknown>;
  missions?:LegacyRecord[];
  content?:LegacyRecord[];
  calendar?:LegacyRecord[];
  campaigns?:LegacyRecord[];
  analytics?:LegacyRecord[];
  reports?:LegacyRecord[];
  approvals?:LegacyRecord[];
};
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function request(endpoint:string,init:RequestInit={}){
  if(!supabaseUrl||!secret)throw new Error("Set SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) before migration.");
  const headers=new Headers(init.headers);
  headers.set("apikey",secret);headers.set("Authorization",`Bearer ${secret}`);headers.set("Content-Type","application/json");
  const response=await fetch(`${supabaseUrl}${endpoint}`,{...init,headers});
  const body=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(`Supabase ${response.status}: ${body?.message||body?.details||body?.error||"request failed"}`);
  return body;
}

async function main(){
  let workspaceFolders:string[];
  try{workspaceFolders=await readdir(root);}catch(error){
    if((error as NodeJS.ErrnoException).code==="ENOENT"){console.log("No local workspace JSON folder found. Nothing to migrate.");return;}
    throw error;
  }
  let migratedProfiles=0,migratedRecords=0,skipped=0;
  for(const folder of workspaceFolders){
    if(!uuidPattern.test(folder)){skipped++;continue;}
    const file=path.join(root,folder,"forge-ai.json");
    let data:LegacyWorkspace;
    try{data=JSON.parse(await readFile(file,"utf8")) as LegacyWorkspace;}catch(error){
      if((error as NodeJS.ErrnoException).code==="ENOENT"){skipped++;continue;}
      throw new Error(`Cannot read ${file}: ${String(error)}`,{cause:error});
    }
    const business=await request(`/rest/v1/businesses?select=id&id=eq.${folder}&limit=1`);
    if(!Array.isArray(business)||!business.length){
      console.warn(`Skipping ${folder}: no matching existing Supabase business. No business or membership will be created by this script.`);
      skipped++;continue;
    }
    const existingProfiles=await request(`/rest/v1/workspace_profiles?select=profile,brand&business_id=eq.${folder}&limit=1`);
    const existing=Array.isArray(existingProfiles)?existingProfiles[0]:null;
    const isEmpty=(value:unknown)=>!value||typeof value!=="object"||Object.keys(value as Record<string,unknown>).length===0;
    if(!existing||((isEmpty(existing.profile))&&(isEmpty(existing.brand)))){
      await request("/rest/v1/workspace_profiles?on_conflict=business_id",{
        method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},
        body:JSON.stringify({business_id:folder,profile:data.business||{},brand:data.brand||{},updated_at:new Date().toISOString()})
      });
      migratedProfiles++;
    }else{
      console.warn(`Preserving non-empty Supabase profile for ${folder}; profile/brand import skipped to avoid overwriting newer data.`);
    }
    for(const type of collections){
      const items=Array.isArray(data[type])?data[type]!: [];
      for(const item of items){
        const id=typeof item.id==="string"&&uuidPattern.test(item.id)?item.id:randomUUID();
        const now=new Date().toISOString();
        const payload={...item,id,createdAt:String(item.createdAt||now),updatedAt:now};
        await request("/rest/v1/workspace_records?on_conflict=id",{
          method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=minimal"},
          body:JSON.stringify({id,business_id:folder,record_type:type,payload,updated_at:now})
        });
        migratedRecords++;
      }
    }
    console.log(`Migrated workspace ${folder}: profile plus ${collections.reduce((n,k)=>n+(data[k]?.length||0),0)} records.`);
  }
  console.log(JSON.stringify({migratedProfiles,migratedRecords,skipped,sourceFilesPreserved:true},null,2));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
