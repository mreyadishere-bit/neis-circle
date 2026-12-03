import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
const MODEL="@cf/meta/llama-4-scout-17b-16e-instruct",LIMIT=18,WINDOW=60000;
const rate=new Map<string,number[]>(),ORIGINS=new Set(["https://neiscircle.site","https://www.neiscircle.site"]);
const out=(body:Record<string,unknown>,status=200,origin="https://neiscircle.site")=>new Response(JSON.stringify(body),{status,headers:{
 "content-type":"application/json; charset=utf-8","access-control-allow-origin":origin,
 "access-control-allow-headers":"authorization, apikey, content-type, x-client-info",
 "access-control-allow-methods":"POST, OPTIONS","vary":"Origin","cache-control":"no-store"
}});
function parse(raw:string):Record<string,unknown>|null{try{const v=JSON.parse(raw.trim());return v&&typeof v==="object"&&!Array.isArray(v)?v:null}catch(_){return null}}
function rateOk(uid:string){const now=Date.now(),old=(rate.get(uid)||[]).filter(x=>now-x<WINDOW);if(old.length>=LIMIT)return false;old.push(now);rate.set(uid,old);if(rate.size>500)for(const [k,v] of rate)if(!v.some(x=>now-x<WINDOW))rate.delete(k);return true}
async function ai(token:string,account:string,prompt:string){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);
 try{
  const response=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/ai/run/"+MODEL,{method:"POST",
   headers:{"authorization":"Bearer "+token,"content-type":"application/json"},
   body:JSON.stringify({messages:[
    {role:"system",content:"You are the senior product localization editor for NEIS Circle, a student community platform. Translate each short interface label naturally using its supplied screen, component and UI role. Return ONLY valid JSON with shape {translations:[{id,text}]}. Arabic: clear, polished, consistent Modern Standard Arabic for a student web app; avoid awkward literal translation and Egyptian colloquialisms. English: concise natural product English. Translate mixed-script interface labels fully into the requested language, preserving only established brands and meaningful acronyms such as NEIS Circle, EUI, Google, YouTube, APPY and WhatsApp. Do not leave English descriptors inside Arabic labels or Arabic descriptors inside English labels. Preserve IDs, numbers, punctuation, keyboard shortcuts, URLs, placeholders and variables such as {name}, %{count}, {{value}} exactly. The same source word in different UI contexts must be localized independently. Keep results short enough for buttons, options, filters, navigation labels and fields. For school or university dropdown options, use the widely recognized official Arabic institution name when unambiguous; otherwise translate generic education descriptors and render the proper institution name accurately in Arabic, preserving acronyms. Do not invent legal names, campuses, affiliations or accreditation. For branch and campus options, use established Arabic place names when known. Keep all option values and stored identifiers unchanged. Input contains interface labels and public institution/branch choices only, never posts, messages, profile names or free-form user content."},
    {role:"user",content:prompt}],max_tokens:4600,temperature:0.15}),signal:controller.signal});
  if(!response.ok)throw new Error("AI_PROVIDER_UNAVAILABLE");const data=await response.json(),text=data?.result?.response;
  if(data?.success!==true||typeof text!=="string")throw new Error("AI_PROVIDER_BAD_RESPONSE");return text;
 }finally{clearTimeout(timer)}
}
Deno.serve(async(req:Request)=>{
 const incoming=req.headers.get("origin")||"https://neiscircle.site",origin=ORIGINS.has(incoming)?incoming:"https://neiscircle.site";
 if(req.method==="OPTIONS")return new Response("ok",{headers:{"access-control-allow-origin":origin,"access-control-allow-headers":"authorization, apikey, content-type, x-client-info","access-control-allow-methods":"POST, OPTIONS","vary":"Origin"}});
 if(req.method!=="POST")return out({error:"Method not allowed"},405,origin);
 try{
  const jwt=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();if(!jwt)return out({error:"Authentication required"},401,origin);
  const url=(Deno.env.get("SUPABASE_URL")||"").trim(),anon=(Deno.env.get("SUPABASE_ANON_KEY")||"").trim();
  if(!url||!anon)return out({error:"Authentication unavailable"},503,origin);
  const client=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+jwt}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:auth,error:authErr}=await client.auth.getUser(jwt),uid=String(auth?.user?.id||"");
  if(authErr||!uid)return out({error:"Session invalid"},401,origin);
  const {data:profile,error:profileErr}=await client.from("profiles").select("account_status").eq("id",uid).maybeSingle();
  if(profileErr)return out({error:"Account check unavailable"},503,origin);
  if(profile?.account_status&&profile.account_status!=="active")return out({error:"Account is restricted"},403,origin);
  if(!rateOk(uid))return out({error:"Translation rate limit reached"},429,origin);
  const body=await req.json().catch(()=>null),target=body?.target,items=body?.items;
  if(!body||!["ar","en"].includes(target)||!Array.isArray(items)||items.length<1||items.length>35)return out({error:"Invalid translation request"},400,origin);
  const safe:Array<{id:string;from:string;text:string;context:string}>=[],seen=new Set<string>();let total=0;
  for(const row of items){
   const id=String(row?.id??""),from=String(row?.from??""),text=String(row?.text??"").trim(),context=String(row?.context??"").replace(/\s+/g," ").trim().slice(0,180);
   if(!/^\d{1,3}$/.test(id)||seen.has(id)||!["ar","en"].includes(from)||!text||text.length>220||!/[A-Za-z\u0600-\u06ff]/.test(text))return out({error:"Invalid UI string"},400,origin);
   seen.add(id);total+=text.length;safe.push({id,from,text,context});
  }
  if(total>6500)return out({error:"Translation batch too large"},413,origin);
  const token=(Deno.env.get("CLOUDFLARE_API_TOKEN")||"").trim(),account=(Deno.env.get("CLOUDFLARE_ACCOUNT_ID")||"").trim();
  if(!token||! /^[a-f0-9]{32}$/i.test(account))return out({error:"AI localization is not configured"},503,origin);
  const model=await ai(token,account,JSON.stringify({target_language:target==="ar"?"Arabic":"English",items:safe}));
  const parsed=parse(model),list=Array.isArray(parsed?.translations)?parsed.translations:[];
  const rows=list.filter((x:Record<string,unknown>)=>typeof x?.id==="string"&&seen.has(x.id)&&typeof x?.text==="string"&&String(x.text).trim().length>0&&String(x.text).length<=360)
   .map((x:Record<string,unknown>)=>({id:String(x.id),text:String(x.text).trim()}));
  if(rows.length!==safe.length)return out({error:"AI returned an incomplete translation"},502,origin);
  const indexed=new Map(rows.map(x=>[x.id,x]));return out({translations:safe.map(x=>indexed.get(x.id)!)},200,origin);
 }catch(_){console.warn("[NEIS UI translation] Provider request failed");return out({error:"AI localization is temporarily unavailable"},503,origin)}
});
