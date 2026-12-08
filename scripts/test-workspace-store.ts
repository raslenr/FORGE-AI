import "dotenv/config";
import { create, getBrand, getBusiness, getById, getStorageBackend, list, remove, runWithWorkspace, update } from "../server/store";

const url=process.env.SUPABASE_URL?.replace(/\/$/,"");
const anon=process.env.SUPABASE_ANON_KEY||process.env.SUPABASE_PUBLISHABLE_KEY;
const secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
const email=process.env.ONECLICK_TEST_EMAIL;
const password=process.env.ONECLICK_TEST_PASSWORD;
const workspaceId=process.env.ONECLICK_TEST_WORKSPACE_ID;
if(!url||!anon||!email||!password)throw new Error("Set SUPABASE_URL, SUPABASE_ANON_KEY, ONECLICK_TEST_EMAIL and ONECLICK_TEST_PASSWORD in .env.");
async function main(){
  const login=await fetch(`${url}/auth/v1/token?grant_type=password`,{
    method:"POST",headers:{apikey:anon,"Content-Type":"application/json"},body:JSON.stringify({email,password})
  });
  const session=await login.json().catch(()=>null);
  if(!login.ok||!session?.access_token||!session?.user?.id)throw new Error("Supabase test-account login failed.");
  if(getStorageBackend()!=="supabase")throw new Error("The workspace store is not using Supabase. Check SUPABASE_URL and SUPABASE_ANON_KEY.");
  const membershipResponse=await fetch(`${url}/rest/v1/business_memberships?select=business_id&user_id=eq.${session.user.id}&limit=20`,{
    headers:{apikey:anon,Authorization:`Bearer ${session.access_token}`}
  });
  const memberships=await membershipResponse.json().catch(()=>null) as Array<{business_id:string}>|null;
  const selected=workspaceId?memberships?.find(item=>item.business_id===workspaceId):memberships?.[0];
  if(!membershipResponse.ok||!selected)throw new Error("The test account has no membership in the selected workspace.");
  const activeWorkspaceId=selected.business_id;
  let createdId:string|undefined;
  try{
    await runWithWorkspace(activeWorkspaceId,session.user.id,session.access_token,async()=>{
      const [business,brand]=await Promise.all([getBusiness(),getBrand()]);
      if(!business||typeof business!=="object"||!brand||typeof brand!=="object")throw new Error("Workspace profile/brand read failed.");
      console.log("PASS store adapter profile and brand reads");

      const item=await create("reports",{title:"1click workspace store smoke test",testOnly:true});
      createdId=item.id;
      if(!item.id)throw new Error("Store adapter did not return a created record ID.");
      console.log("PASS store adapter create");

      const found=await getById("reports",item.id);
      if(!found||found.testOnly!==true)throw new Error("Store adapter getById failed.");
      console.log("PASS store adapter getById");

      const rows=await list("reports");
      if(!rows.some(row=>row.id===item.id))throw new Error("Store adapter list failed.");
      console.log("PASS store adapter list");

      const changed=await update("reports",item.id,{smokeUpdated:true});
      if(!changed||changed.smokeUpdated!==true)throw new Error("Store adapter update failed.");
      console.log("PASS store adapter update");

      const deleted=await remove("reports",item.id);
      if(!deleted)throw new Error("Store adapter delete failed. Ensure the test account is workspace owner/admin.");
      createdId=undefined;
      console.log("PASS store adapter delete");
    });
  }finally{
    if(createdId&&secret){
      await fetch(`${url}/rest/v1/workspace_records?business_id=eq.${activeWorkspaceId}&id=eq.${createdId}`,{
        method:"DELETE",headers:{apikey:secret,Authorization:`Bearer ${secret}`}
      }).catch(()=>undefined);
    }
  }
  console.log("Workspace store integration test completed successfully.");
}
main().catch(error=>{console.error(error);process.exitCode=1;});
