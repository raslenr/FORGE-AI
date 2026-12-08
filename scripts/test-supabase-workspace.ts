import "dotenv/config";
import { randomUUID } from "node:crypto";

const url=process.env.SUPABASE_URL?.replace(/\/$/,"");
const anon=process.env.SUPABASE_ANON_KEY||process.env.SUPABASE_PUBLISHABLE_KEY;
const secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
const email=process.env.ONECLICK_TEST_EMAIL;
const password=process.env.ONECLICK_TEST_PASSWORD;
const businessId=process.env.ONECLICK_TEST_WORKSPACE_ID;
if(!url||!anon||!email||!password)throw new Error("Set SUPABASE_URL, SUPABASE_ANON_KEY, ONECLICK_TEST_EMAIL and ONECLICK_TEST_PASSWORD in your local environment.");
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
if(businessId&&!uuid.test(businessId))throw new Error("ONECLICK_TEST_WORKSPACE_ID must be a UUID.");

async function parse(response:Response):Promise<unknown>{
  const body=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(`HTTP ${response.status}: ${body?.message||body?.details||body?.error_description||body?.error||"request failed"}`);
  return body;
}
async function main(){
  const login=await parse(await fetch(`${url}/auth/v1/token?grant_type=password`,{
    method:"POST",headers:{apikey:anon,"Content-Type":"application/json"},
    body:JSON.stringify({email,password})
  }));
  const session=login as {access_token?:string;user?:{id?:string}};
  const token=session.access_token||"";
  const userId=session.user?.id||"";
  if(!token||!userId)throw new Error("Supabase Auth did not return a user session.");
  const authHeaders={apikey:anon,Authorization:`Bearer ${token}`,"Content-Type":"application/json"};
  const memberships=await parse(await fetch(`${url}/rest/v1/business_memberships?select=business_id,role&user_id=eq.${userId}&limit=20`,{headers:authHeaders})) as Array<{business_id:string;role:string}>;
  const selected=businessId?memberships.find(item=>item.business_id===businessId):memberships[0];
  if(!selected)throw new Error("RLS test failed: this user has no membership in the selected workspace.");
  const activeBusinessId=selected.business_id;
  console.log("PASS authenticated workspace membership");

  const profile=await parse(await fetch(`${url}/rest/v1/workspace_profiles?select=business_id,profile,brand&business_id=eq.${activeBusinessId}`,{headers:authHeaders}));
  if(!Array.isArray(profile)||!profile.length)throw new Error("Workspace profile is missing or blocked by RLS.");
  console.log("PASS workspace profile read through RLS");

  const id=randomUUID(),now=new Date().toISOString();
  let inserted=false;
  try{
    const create=await fetch(`${url}/rest/v1/workspace_records`,{
      method:"POST",headers:{...authHeaders,Prefer:"return=representation"},
      body:JSON.stringify({id,business_id:activeBusinessId,record_type:"reports",payload:{id,title:"1click Supabase smoke test",testOnly:true,createdAt:now,updatedAt:now}})
    });
    const created=await parse(create) as Array<{id:string}>;
    if(!Array.isArray(created)||created[0]?.id!==id)throw new Error("Insert did not return the test record.");
    inserted=true;
    console.log("PASS workspace record insert through RLS");

    const read=await parse(await fetch(`${url}/rest/v1/workspace_records?select=id,payload&business_id=eq.${activeBusinessId}&record_type=eq.reports&id=eq.${id}`,{headers:authHeaders})) as Array<{id:string;payload:Record<string,unknown>}>;
    if(!Array.isArray(read)||read.length!==1||read[0].payload?.testOnly!==true)throw new Error("Read-after-insert failed.");
    console.log("PASS workspace record read-after-write");

    const update=await parse(await fetch(`${url}/rest/v1/workspace_records?business_id=eq.${activeBusinessId}&record_type=eq.reports&id=eq.${id}`,{
      method:"PATCH",headers:{...authHeaders,Prefer:"return=representation"},
      body:JSON.stringify({payload:{...read[0].payload,updatedAt:new Date().toISOString(),smokeUpdated:true}})
    }));
    if(!Array.isArray(update)||update[0]?.payload?.smokeUpdated!==true)throw new Error("Workspace record update failed.");
    console.log("PASS workspace record update through RLS");

    const otherId=process.env.ONECLICK_TEST_OTHER_WORKSPACE_ID;
    if(otherId&&uuid.test(otherId)&&otherId!==activeBusinessId){
      const hidden=await parse(await fetch(`${url}/rest/v1/workspace_records?select=id&business_id=eq.${otherId}&id=eq.${id}`,{headers:authHeaders}));
      if(Array.isArray(hidden)&&hidden.length)throw new Error("Tenant isolation failed: another workspace's row was visible.");
      console.log("PASS cross-workspace row isolation");
    }

    const deletion=await fetch(`${url}/rest/v1/workspace_records?business_id=eq.${activeBusinessId}&record_type=eq.reports&id=eq.${id}`,{
      method:"DELETE",headers:{...authHeaders,Prefer:"return=representation"}
    });
    const deleted=await parse(deletion) as Array<{id:string}>;
    if(!Array.isArray(deleted)||!deleted.length)throw new Error("Delete did not return the temporary test record. Ensure the test user is workspace owner/admin.");
    inserted=false;
    console.log("PASS temporary test record cleanup through RLS");
  }finally{
    if(inserted&&secret){
      await fetch(`${url}/rest/v1/workspace_records?business_id=eq.${activeBusinessId}&id=eq.${id}`,{
        method:"DELETE",headers:{apikey:secret,Authorization:`Bearer ${secret}`}
      }).catch(()=>undefined);
    }
  }

  if(!secret)console.warn("SKIP plan catalogue verification: SUPABASE_SECRET_KEY is not set.");
  else{
    const plans=await parse(await fetch(`${url}/rest/v1/subscription_plans?select=id,name,monthly_price_tnd,entitlements&order=id`,{
      headers:{apikey:secret,Authorization:`Bearer ${secret}`}
    }));
    const planRows=plans as Array<{id:string;name:string;monthly_price_tnd:string|number;entitlements:Record<string,unknown>}>;
    const expected=[["starter","Basic",249,12,10,35],["growth","Pro",499,20,24,70],["pro","Ultra",899,30,48,140]] as const;
    for(const [id,name,price,posts,seconds,cost] of expected){
      const plan=planRows.find(p=>p.id===id);
      if(!plan||plan.name!==name||Number(plan.monthly_price_tnd)!==price||Number(plan.entitlements.posts_monthly)!==posts||Number(plan.entitlements.video_seconds_monthly)!==seconds||Number(plan.entitlements.monthly_direct_cost_target_tnd)!==cost){
        throw new Error(`Plan catalogue mismatch for ${id}.`);
      }
    }
    console.log("PASS Basic/Pro/Ultra catalogue and quota verification");
  }
  console.log("Supabase smoke test completed successfully.");
}
main().catch(error=>{console.error(error);process.exitCode=1;});
