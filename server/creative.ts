import OpenAI from "openai";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getCurrentWorkspaceScope } from "./store";
import { reserveAiJob, finishAiJob } from "./ai-jobs";

export type GeneratedAsset = {
  id: string;
  url: string;
  prompt: string;
  size: string;
  createdAt: string;
  category: string;
};

const supabaseUrl=process.env.SUPABASE_URL?.replace(/\/$/,"");
const secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
const remoteAssets=Boolean(supabaseUrl&&secret);

async function uploadToSupabase(id:string,bytes:Buffer,prompt:string,size:string,category:string,jobId:string|null){
  const scope=getCurrentWorkspaceScope();
  if(!scope||!supabaseUrl||!secret)throw new Error("Supabase asset storage requires an authenticated workspace and server secret.");
  const storagePath=`${scope.workspaceId}/${id}.png`;
  const storageResponse=await fetch(`${supabaseUrl}/storage/v1/object/workspace-assets/${storagePath.split("/").map(encodeURIComponent).join("/")}`,{
    method:"POST",
    headers:{apikey:secret,Authorization:`Bearer ${secret}`,"Content-Type":"image/png","x-upsert":"false"},
    body:new Uint8Array(bytes)
  });
  if(!storageResponse.ok){
    const detail=await storageResponse.json().catch(()=>null);
    throw new Error(detail?.message||detail?.error||"Supabase Storage upload failed.");
  }
  const metadataResponse=await fetch(`${supabaseUrl}/rest/v1/generated_assets`,{
    method:"POST",
    headers:{apikey:secret,Authorization:`Bearer ${secret}`,"Content-Type":"application/json",Prefer:"return=minimal"},
    body:JSON.stringify({
      id,business_id:scope.workspaceId,ai_job_id:jobId,asset_type:"image",
      storage_bucket:"workspace-assets",storage_path:storagePath,mime_type:"image/png",
      file_size_bytes:bytes.length,prompt,provider:"openai-compatible",model:"auto",
      metadata:{category,size}
    })
  });
  if(!metadataResponse.ok){
    const detail=await metadataResponse.json().catch(()=>null);
    await fetch(`${supabaseUrl}/storage/v1/object/workspace-assets/${storagePath.split("/").map(encodeURIComponent).join("/")}`,{
      method:"DELETE",headers:{apikey:secret,Authorization:`Bearer ${secret}`}
    }).catch(()=>undefined);
    throw new Error(detail?.message||detail?.details||"Could not save generated asset metadata.");
  }
  return `/api/assets/${id}`;
}

export async function getSignedGeneratedAssetUrl(id:string):Promise<string|null>{
  const scope=getCurrentWorkspaceScope();
  if(!scope||!supabaseUrl||!secret)return null;
  const query=new URLSearchParams({select:"storage_path",id:`eq.${id}`,business_id:`eq.${scope.workspaceId}`,limit:"1"});
  const lookup=await fetch(`${supabaseUrl}/rest/v1/generated_assets?${query}`,{
    headers:{apikey:secret,Authorization:`Bearer ${secret}`}
  });
  const rows=await lookup.json().catch(()=>null);
  if(!lookup.ok||!Array.isArray(rows)||!rows[0])return null;
  const signed=await fetch(`${supabaseUrl}/storage/v1/object/sign/workspace-assets/${String(rows[0].storage_path).split("/").map(encodeURIComponent).join("/")}`,{
    method:"POST",headers:{apikey:secret,Authorization:`Bearer ${secret}`,"Content-Type":"application/json"},
    body:JSON.stringify({expiresIn:604800})
  });
  const result=await signed.json().catch(()=>null);
  if(!signed.ok||typeof result?.signedURL!=="string")throw new Error("Could not create a temporary private asset URL.");
  return result.signedURL.startsWith("http")?result.signedURL:`${supabaseUrl}/storage/v1${result.signedURL}`;
}

export async function generateAndSaveCreative(
  ai: OpenAI,
  prompt: string,
  category: string,
  size = "1024x1024"
): Promise<GeneratedAsset> {
  const job=await reserveAiJob({jobType:"image",provider:"openai-compatible",model:"auto",requestPayload:{category,size}});
  if(job?.status==="succeeded"){
    const cached=job.resultPayload.asset;
    if(cached&&typeof cached==="object")return cached as GeneratedAsset;
    throw new Error("The previous image job completed without a cached asset reference.");
  }
  if(job&&!job.claimed)throw new Error(`This image request already has a job in state: ${job.status}.`);
  const jobId=job?.id||null;
  try{
    const result = await ai.images.generate({
      model: "auto",
      prompt,
      size: size as "1024x1024" | "1536x1024" | "1024x1536",
      n: 1,
    });
    const imageData = result.data?.[0]?.b64_json;
    if (!imageData) throw new Error("The image provider returned no image data.");
    const id = randomUUID();
    const bytes=Buffer.from(imageData,"base64");
    const createdAt=new Date().toISOString();
    let url:string;
    if(remoteAssets){
      url=await uploadToSupabase(id,bytes,prompt,size,category,jobId);
    }else{
      if(process.env.NODE_ENV==="production")throw new Error("Private Supabase asset storage is not configured.");
      const filename = `${id}.png`;
      const generatedDir = path.resolve("generated-assets");
      await mkdir(generatedDir, { recursive: true });
      await writeFile(path.join(generatedDir, filename),bytes);
      url = `/generated-assets/${filename}`;
    }
    const asset:GeneratedAsset={id,url,prompt,size,createdAt,category};
    await finishAiJob(jobId,true,{outputQuantity:0,resultPayload:{asset}});
    return asset;
  }catch(error){
    await finishAiJob(jobId,false).catch(settlementError=>console.error("Image job failure settlement failed:",settlementError));
    throw error;
  }
}
