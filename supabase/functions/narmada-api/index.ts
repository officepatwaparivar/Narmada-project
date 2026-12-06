import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import bcrypt from "npm:bcryptjs@2.4.3";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
const encoder = new TextEncoder();

function b64url(bytes: Uint8Array) {
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function fromB64url(s: string) {
  const padded = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}
async function sign(payload: Record<string, unknown>) {
  const body = b64url(encoder.encode(JSON.stringify({ ...payload, exp: Date.now() + 12 * 60 * 60 * 1000 })));
  const key = await crypto.subtle.importKey("raw", encoder.encode(serviceKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body)));
  return body + "." + b64url(sig);
}
async function verify(token: string) {
  const [body, signature] = token.split(".");
  if (!body || !signature) throw new Error("Invalid session");
  const key = await crypto.subtle.importKey("raw", encoder.encode(serviceKey), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  if (!await crypto.subtle.verify("HMAC", key, fromB64url(signature), encoder.encode(body))) throw new Error("Invalid session");
  const data = JSON.parse(new TextDecoder().decode(fromB64url(body)));
  if (data.exp < Date.now()) throw new Error("Session expired");
  return data as { role: "admin" | "team"; teamId?: string; name: string };
}
async function actor(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) throw new Error("Login required");
  return await verify(token);
}
async function dashboard(user: { role: string; teamId?: string }) {
  let districtIds: string[] | null = null;
  if (user.role === "team") {
    const { data: assignments, error } = await db.from("district_assignments").select("district_id").eq("team_id", user.teamId).eq("active", true);
    if (error) throw error;
    districtIds = (assignments || []).map(x => x.district_id);
  }
  let dq = db.from("districts").select("id,name,sort_order").order("sort_order");
  if (districtIds) dq = dq.in("id", districtIds.length ? districtIds : ["00000000-0000-0000-0000-000000000000"]);
  const { data: districts, error: de } = await dq;
  if (de) throw de;
  let vq = db.from("villages").select("id,district_id,is_previously_surveyed,approval_status").eq("approval_status", "approved");
  if (districtIds) vq = vq.in("district_id", districtIds.length ? districtIds : ["00000000-0000-0000-0000-000000000000"]);
  const { data: villages, error: ve } = await vq;
  if (ve) throw ve;
  const villageRows = villages || [];
  const villageIds = villageRows.filter(v => !v.is_previously_surveyed).map(v => v.id);
  let tasks: any[] = [];
  if (villageIds.length) {
    const { data, error } = await db.from("village_tasks").select("village_id,status").in("village_id", villageIds);
    if (error) throw error;
    tasks = data || [];
  }
  const byVillage = new Map<string, { total: number; done: number }>();
  for (const t of tasks) {
    const x = byVillage.get(t.village_id) || { total: 0, done: 0 };
    x.total++; if (t.status === "completed") x.done++;
    byVillage.set(t.village_id, x);
  }
  const newVillages = villageRows.filter(v => !v.is_previously_surveyed);
  const completed = newVillages.filter(v => (byVillage.get(v.id)?.total || 0) === 4 && (byVillage.get(v.id)?.done || 0) === 4).length;
  const historyCount = villageRows.filter(v => v.is_previously_surveyed).length;
  const resultDistricts = (districts || []).map(d => {
    const rows = newVillages.filter(v => v.district_id === d.id);
    const done = rows.filter(v => (byVillage.get(v.id)?.total || 0) === 4 && (byVillage.get(v.id)?.done || 0) === 4).length;
    return { id: d.id, name: d.name, villageCount: rows.length, completedCount: done, pendingCount: rows.length - done, progressPercent: rows.length ? Math.round(done * 100 / rows.length) : 0 };
  });
  return { stats: { totalDistricts: resultDistricts.length, totalVillages: newVillages.length, completedVillages: completed, pendingVillages: newVillages.length - completed, historicalVillages: historyCount }, districts: resultDistricts };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/narmada-api/, "").replace(/\/$/, "") || "/";
  try {
    if (path === "/health" && req.method === "GET") {
      const { error } = await db.from("districts").select("id", { count: "exact", head: true });
      if (error) throw error;
      return json({ ok: true, service: "narmada-api" });
    }
    if (path === "/login" && req.method === "POST") {
      const { pin } = await req.json();
      if (typeof pin !== "string" || !/^\d{6,12}$/.test(pin)) return json({ error: "कृपया सही PIN दर्ज करें।" }, 400);
      const { data: admin } = await db.from("admin_settings").select("value").eq("key", "admin_pin_hash").maybeSingle();
      const adminHash = typeof admin?.value === "string" ? admin.value : null;
      if (adminHash && await bcrypt.compare(pin, adminHash)) {
        const token = await sign({ role: "admin", name: "Admin" });
        return json({ token, role: "admin", name: "Admin" });
      }
      const { data: teams, error } = await db.from("teams").select("id,name,pin_hash").eq("is_active", true);
      if (error) throw error;
      for (const team of teams || []) {
        if (await bcrypt.compare(pin, team.pin_hash)) {
          const token = await sign({ role: "team", teamId: team.id, name: team.name });
          return json({ token, role: "team", name: team.name });
        }
      }
      return json({ error: "गलत PIN। कृपया दोबारा कोशिश करें।" }, 401);
    }
    if (path === "/dashboard" && req.method === "GET") {
      const user = await actor(req);
      return json(await dashboard(user));
    }

    if(path==="/report-options"&&req.method==="GET"){
      const user=await actor(req);if(user.role!=="admin")return json({error:"Admin access required"},403);
      const districtIds=url.searchParams.getAll("district_ids").filter(Boolean);
      const [{data:districts,error:de},{data:teams,error:te}]=await Promise.all([db.from("districts").select("id,name").order("name"),db.from("teams").select("id,name,is_active").eq("is_active",true).order("name")]);
      if(de)throw de;if(te)throw te;let jq=db.from("janpads").select("id,name,district_id").order("name");if(districtIds.length)jq=jq.in("district_id",districtIds);const {data:janpads,error:je}=await jq;if(je)throw je;
      return json({districts:districts||[],teams:teams||[],janpads:janpads||[]});
    }
    if(path==="/reports"&&req.method==="GET"){
      const user=await actor(req);if(user.role!=="admin")return json({error:"Admin access required"},403);
      const districtIds=url.searchParams.getAll("district_ids").filter(Boolean),janpadIds=url.searchParams.getAll("janpad_ids").filter(Boolean),teamIds=url.searchParams.getAll("team_ids").filter(Boolean);
      let vq=db.from("villages").select("id,name,district_id,janpad_id").eq("approval_status","approved").eq("is_previously_surveyed",false).order("name");
      if(districtIds.length)vq=vq.in("district_id",districtIds);if(janpadIds.length)vq=vq.in("janpad_id",janpadIds);
      const {data:villages,error:ve}=await vq;if(ve)throw ve;const vs=villages||[],ids=vs.map(v=>v.id);
      const [{data:districts,error:de},{data:janpads,error:je},{data:teams,error:te}]=await Promise.all([db.from("districts").select("id,name"),db.from("janpads").select("id,name"),db.from("teams").select("id,name,is_active").eq("is_active",true)]);
      if(de)throw de;if(je)throw je;if(te)throw te;const taskRows:any[]=[];
      for(let i=0;i<ids.length;i+=500){const {data,error}=await db.from("village_tasks").select("id,village_id,task_type,status,completed_by_team_id,completed_at,remarks").in("village_id",ids.slice(i,i+500));if(error)throw error;taskRows.push(...(data||[]));}
      const dm=new Map((districts||[]).map(x=>[x.id,x.name])),jm=new Map((janpads||[]).map(x=>[x.id,x.name])),tm=new Map((teams||[]).map(x=>[x.id,x.name]));
      const types=["biodiversity_form","bmc_form_drive","form_photos_drive","hard_copy_office"],by=new Map<string,any[]>();
      for(const t of taskRows){const a=by.get(t.village_id)||[];a.push(t);by.set(t.village_id,a);}
      const selected=teamIds.length?new Set(taskRows.filter(t=>teamIds.includes(t.completed_by_team_id)).map(t=>t.village_id)):null;
      const rows=vs.filter(v=>!selected||selected.has(v.id)).map(v=>{const ts=by.get(v.id)||[];return{district:dm.get(v.district_id)||"",janpad:jm.get(v.janpad_id)||"",village:v.name,tasks:types.map(type=>{const t=ts.find(x=>x.task_type===type),done=!!t&&t.status==="completed";return{type,status:done?"completed":"pending",statusLabel:done?"Completed":"Pending",team:done?(tm.get(t.completed_by_team_id)||""):"",completedAt:done?t.completed_at:null,remarks:t?.remarks||""};})};});
      const completed=rows.filter(r=>r.tasks.length===4&&r.tasks.every(t=>t.status==="completed")).length,inProgress=rows.filter(r=>r.tasks.some(t=>t.status==="completed")&&!r.tasks.every(t=>t.status==="completed")).length;
      const teamSummary=(teams||[]).map(team=>({id:team.id,name:team.name,completedTasks:taskRows.filter(t=>t.completed_by_team_id===team.id&&t.status==="completed").length}));
      return json({summary:{total:rows.length,completed,incomplete:rows.length-completed,inProgress},teams:teamSummary,rows});
    }
    if (path === "/villages" && req.method === "GET") {
      const user = await actor(req);
      const districtId = url.searchParams.get("district_id");
      let q = db.from("villages").select("id,district_id,janpad_id,name,distance_km,pdf_page,is_previously_surveyed,is_team_added,approval_status,remarks,source_order,janpads(name),village_tasks(id,task_type,status,completed_at)").eq("approval_status","approved").order("source_order",{ascending:true,nullsFirst:false}).order("id");
      if (districtId) q = q.eq("district_id", districtId);
      if (user.role === "team") {
        const { data: a } = await db.from("district_assignments").select("district_id").eq("team_id", user.teamId).eq("active",true);
        const allowed = (a || []).map(x => x.district_id);
        if (districtId && !allowed.includes(districtId)) return json({ error: "इस जिले की अनुमति नहीं है।" },403);
        q = q.in("district_id", allowed.length ? allowed : ["00000000-0000-0000-0000-000000000000"]);
      }
      const { data, error } = await q;
      if (error) throw error;
      return json({ villages: data || [] });
    }
    if (path === "/import" && req.method === "POST") {
      const user = await actor(req);
      if (user.role !== "admin") return json({ error: "केवल Admin Excel import कर सकता है।" },403);
      const body = await req.json();
      const rows = body.rows;
      if (!Array.isArray(rows) || !rows.length || rows.length > 5000) return json({ error: "Excel में 1 से 5000 तक valid village rows होनी चाहिए।" },400);
      const { data: districts, error: districtError } = await db.from("districts").select("id,name");
      if (districtError) throw districtError;
      const districtMap = new Map((districts || []).map((d:any) => [String(d.name).trim().toLowerCase(),d.id]));
      let inserted = 0;
      for (const [i,row] of rows.entries()) {
        const districtName = String(row.district || "").trim();
        const janpadName = String(row.janpad || "").trim();
        const villageName = String(row.village || "").trim();
        if (!districtName || !janpadName || !villageName) continue;
        let districtId = districtMap.get(districtName.toLowerCase());
        if (!districtId) {
          const { data:d, error:e } = await db.from("districts").insert({name:districtName,sort_order:1000}).select("id").single();
          if (e) throw e; districtId=d.id; districtMap.set(districtName.toLowerCase(),districtId);
        }
        let { data:j, error:je } = await db.from("janpads").select("id").eq("district_id",districtId).eq("name",janpadName).maybeSingle();
        if (je) throw je;
        if (!j) { const r=await db.from("janpads").insert({district_id:districtId,name:janpadName,sort_order:Number(row.janpadOrder)||i+1}).select("id").single(); if(r.error) throw r.error; j=r.data; }
        const payload = {district_id:districtId,janpad_id:j.id,name:villageName,normalized_name:villageName.toLowerCase().trim(),distance_km:row.distanceKm===""?null:row.distanceKm,pdf_page:row.pdfPage||null,is_previously_surveyed:!!row.historical,source_verified:true,source_order:Number(row.sourceOrder)||i+1,approval_status:"approved"};
        const { error:ve } = await db.from("villages").insert(payload);
        if (ve) throw ve;
        inserted++;
      }
      await db.from("activity_logs").insert({actor_type:"admin",action:"excel_village_import",entity_type:"villages",details:{inserted,submitted:rows.length}});
      return json({ok:true,inserted,submitted:rows.length});
    }
    if (path === "/tasks" && req.method === "PATCH") {
      const user = await actor(req);
      const { task_id, status, remarks } = await req.json();
      if (!task_id || !["pending","completed"].includes(status)) return json({ error: "Invalid task update" },400);
      const { data: task, error: te } = await db.from("village_tasks").select("id,village_id").eq("id",task_id).single();
      if (te || !task) return json({ error: "Task not found" },404);
      if (user.role === "team") {
        const { data: village } = await db.from("villages").select("district_id").eq("id",task.village_id).single();
        const { data: assignment } = await db.from("district_assignments").select("id").eq("team_id",user.teamId).eq("district_id",village?.district_id).eq("active",true).maybeSingle();
        if (!assignment) return json({ error: "इस गाँव की अनुमति नहीं है।" },403);
      }
      const update = { status, completed_at: status === "completed" ? new Date().toISOString() : null, completed_by_team_id: status === "completed" && user.role === "team" ? user.teamId : null, remarks: remarks || null, updated_at: new Date().toISOString() };
      const { data, error } = await db.from("village_tasks").update(update).eq("id",task_id).select().single();
      if (error) throw error;
      await db.from("activity_logs").insert({ actor_type:user.role, actor_team_id:user.teamId || null, action:"task_status_updated", entity_type:"village_task", entity_id:task_id, details:{status} });
      return json({ task:data });
    }
    return json({ error: "Not found" },404);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected server error" }, 500);
  }
});