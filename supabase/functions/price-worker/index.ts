import {createClient} from "npm:@supabase/supabase-js@2.118.0";
import webpush from "npm:web-push@3.6.7";
import {parseStoreUrl,parseSteam,parseNintendo} from "./domain.ts";
import {checkStoreResponse,groupByPage,pageKey,readWithRetries,refreshPages,type Offer} from "./refresh.ts";
type EdgeGlobal={EdgeRuntime?:{waitUntil:(work:Promise<unknown>)=>void}};
const base=Deno.env.get("SUPABASE_URL")!;
async function safeFetch(url:string,originalHost:string){
 for(let redirect=0;redirect<4;redirect++){
 const u=new URL(url);if(u.protocol!=="https:"||u.hostname!==originalHost||u.port||u.username||u.password)throw Error("Redirección de tienda rechazada");
 const response=await fetch(url,{redirect:"manual",headers:{"User-Agent":"GameJournal/1.0"},signal:AbortSignal.timeout(12000)});
 if([301,302,303,307,308].includes(response.status)){url=new URL(response.headers.get("location")??"",url).href;continue;}
 checkStoreResponse(response.status);return response;
 }throw Error("Demasiadas redirecciones");
}
Deno.serve(async(req:Request)=>{
 const db=createClient(base,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
 try{
 const {data:initialConfig,error:configError}=await db.rpc("worker_config");if(configError)throw configError;let config=initialConfig;
 const cronToken=req.headers.get("x-cron-secret");let owner:string|null=null;
 if(!cronToken||cronToken!==config.game_journal_cron){
 const jwt=req.headers.get("authorization")?.replace(/^Bearer /i,"");const {data:{user}}=await db.auth.getUser(jwt??"");
 if(!user)return Response.json({error:"No autorizado"},{status:401});
 const {data:member}=await db.from("members").select("active").eq("id",user.id).eq("active",true).single();if(!member)return Response.json({error:"Sin acceso"},{status:403});owner=user.id;
 }
 if(!config.game_journal_vapid_public||!config.game_journal_vapid_private){const keys=webpush.generateVAPIDKeys();const {data:ready,error:keyError}=await db.rpc("configure_push_keys",{public_key:keys.publicKey,private_key:keys.privateKey});if(keyError)throw keyError;config=ready;}
 const {data:offers,error}=await db.rpc("claim_offers",{member_id:owner});if(error)throw error;
 const pausedStores=async()=>{const {data,error:pausedError}=await db.rpc("paused_stores");if(pausedError)throw pausedError;return data;};
 if(!offers.length)return Response.json({processed:0,failed:0,continued:false,pausedStores:await pausedStores()});
 const {data:run}=await db.from("refresh_runs").insert({}).select("id").single();
 async function readPage(offer:Offer){
 const target=parseStoreUrl(offer.url);
 if(target.store==="steam"){const response=await safeFetch("https://store.steampowered.com/api/appdetails?appids="+target.product+"&cc="+offer.region.toLowerCase()+"&l=es","store.steampowered.com");const json=await response.json();return parseSteam(json[target.product]);}
 const response=await safeFetch(target.url,"www.nintendo.com");const text=await response.text();if(text.length>8_000_000)throw Error("Página demasiado grande");return parseNintendo(text,target.url);
 }
 const failed=await refreshPages(groupByPage(offers),{
 async lookup(offer){
 const key=pageKey(offer);const {data:cached}=await db.rpc("get_price_cache",{cache_key:key});if(cached)return cached;
 const quote=await readWithRetries(()=>readPage(offer));
 await db.rpc("set_price_cache",{cache_key:key,quote});return quote;
 },
 async save(offer,quote){const {error:saveError}=await db.rpc("record_quote",{offer_id:offer.id,quote,expected:offer.checked_at});if(saveError)throw saveError;},
 async fail(offer,e){await db.from("offers").update({error:String((e as Error).message??e).slice(0,400),checked_at:new Date().toISOString(),lease_until:null}).eq("id",offer.id);},
 async pause(store,status){const {error:pauseError}=await db.rpc("pause_store",{store_name:store,response_status:status});if(pauseError)throw pauseError;},
 async release(page){await db.from("offers").update({lease_until:null}).in("id",page.map(offer=>offer.id));},
 });
 if(run)await db.from("refresh_runs").update({finished_at:new Date().toISOString(),processed:offers.length,failed}).eq("id",run.id);
 // Keep going until a claim comes back empty.
 const next=fetch(base+"/functions/v1/price-worker",{method:"POST",headers:{"Content-Type":"application/json",...(owner?{Authorization:req.headers.get("authorization")!}:{"x-cron-secret":cronToken!})},body:"{}"});(globalThis as EdgeGlobal).EdgeRuntime?.waitUntil(next);
 return Response.json({processed:offers.length,failed,continued:true,pausedStores:await pausedStores()});
 }catch(e){return Response.json({error:"Actualización no completada: "+String((e as Error).message??e)},{status:500});}
});
