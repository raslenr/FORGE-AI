import { randomUUID } from "node:crypto";
import { getCurrentWorkspaceScope } from "./store";

const supabaseUrl=process.env.SUPABASE_URL?.replace(/\/$/,"");
const secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
const enabled=Boolean(supabaseUrl&&secret);

type JobType="text"|"research"|"image"|"video"|"voice"|"audio"|"campaign"|"report";
type QuotaKey="posts"|"video_seconds";
export type AiJobOptions={jobType:JobType;quotaKey?:QuotaKey;quotaQuantity?:number;idempotencyKey?:string;requestPayload?:Record<string,unknown>;provider?:string;model?:string};
export type ReservedAiJob={id:string;status:string;resultPayload:Record<string,unknown>;claimed:boolean};
export async function reserveAiJob(options:AiJobOptions):Promise<ReservedAiJob|null>{
  const scope=getCurrentWorkspaceScope();
  if(!scope) throw new Error("AI jobs require an authenticated workspace.");
  if(!enabled){
    if(process.env.NODE_ENV==="production" || supabaseUrl) throw new Error("Supabase AI job accounting is not configured. Set SUPABASE_SECRET_KEY on the server.");
    return null;
  }
  const response=await fetch(`${supabaseUrl}/rest/v1/rpc/reserve_ai_job`,{
    method:"POST",
    headers:{apikey:secret!,Authorization:`Bearer ${secret!}`,"Content-Type":"application/json"},
    body:JSON.stringify({
      p_business_id:scope.workspaceId,p_requested_by:scope.userId,p_job_type:options.jobType,
      p_quota_key:options.quotaKey||null,p_quota_quantity:options.quotaQuantity||0,
      p_idempotency_key:options.idempotencyKey||randomUUID(),p_provider:options.provider||"openai-compatible",
      p_model:options.model||"configured-default",p_estimated_cost_tnd:0,
      p_request_payload:options.requestPayload||{},p_allow_dev_bypass:process.env.NODE_ENV!=="production"&&process.env.ONECLICK_DEV_ALLOW_UNPAID_AI==="true"
    })
  });
  const body=await response.json().catch(()=>null);
  if(!response.ok) throw new Error(body?.message||body?.details||body?.hint||body?.error||"Could not reserve AI job or plan quota.");
  const id=typeof body==="string"?body:Array.isArray(body)?String(body[0]):String(body);
  const lookup=await fetch(`${supabaseUrl}/rest/v1/ai_jobs?id=eq.${encodeURIComponent(id)}&select=id,status,result_payload&limit=1`,{
    headers:{apikey:secret!,Authorization:`Bearer ${secret!}`}
  });
  const rows=await lookup.json().catch(()=>null);
  if(!lookup.ok||!Array.isArray(rows)||!rows[0]) throw new Error("AI job was reserved but its state could not be read.");
  const claim=await fetch(`${supabaseUrl}/rest/v1/rpc/claim_ai_job`,{
    method:"POST",headers:{apikey:secret!,Authorization:`Bearer ${secret!}`,"Content-Type":"application/json"},
    body:JSON.stringify({p_job_id:id})
  });
  const claimedBody=await claim.json().catch(()=>false);
  if(!claim.ok) throw new Error("AI job could not be claimed for execution.");
  const claimed=claimedBody===true || (Array.isArray(claimedBody)&&claimedBody[0]===true);
  const latest=claimed?{...rows[0],status:"running"}:rows[0];
  return {id:String(latest.id),status:String(latest.status),resultPayload:latest.result_payload||{},claimed};
}
export async function finishAiJob(jobId:string|null,success:boolean,options:{resultPayload?:Record<string,unknown>;outputQuantity?:number;provider?:string;model?:string}={}){
  if(!jobId||!enabled)return;
  const response=await fetch(`${supabaseUrl}/rest/v1/rpc/finish_ai_job`,{
    method:"POST",
    headers:{apikey:secret!,Authorization:`Bearer ${secret!}`,"Content-Type":"application/json"},
    body:JSON.stringify({
      p_job_id:jobId,p_success:success,p_result_payload:options.resultPayload||{},
      p_output_quantity:success?(options.outputQuantity??0):0,
      p_actual_cost_tnd:null,p_provider:options.provider||"openai-compatible",
      p_model:options.model||"configured-default",p_unit:"request",p_quantity:1,
      p_provider_cost_usd:null,p_fx_rate_tnd_per_usd:null,p_provider_cost_tnd:null
    })
  });
  const body=await response.json().catch(()=>null);
  if(!response.ok) throw new Error(body?.message||body?.details||body?.error||"Could not settle AI job.");
}
