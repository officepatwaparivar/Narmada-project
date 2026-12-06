const API = "https://rnhwinxaovoyhjmcgczd.supabase.co/functions/v1/narmada-api";
const $ = (id) => document.getElementById(id);
let sessionToken = sessionStorage.getItem("narmada_session") || "";
let currentTab = "districts";
let currentRole = "team";
let selectedDistrictId = "";
let selectedJanpadId = "";
let selectedVillageIds = new Set();
let teamVillages = [];
let dashboardData = null;

async function api(path, options = {}) {
  if (!API) throw new Error("API is not configured.");
  const response = await fetch(API + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(sessionToken ? { Authorization: "Bearer " + sessionToken } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

async function checkSystem() {
  if (!API) { $("connection").textContent = "Setup required"; return; }
  try { await api("/health"); $("connection").textContent = "System online"; }
  catch { $("connection").textContent = "Server connection failed"; }
}

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("loginError").textContent = "";
  $("loginBtn").disabled = true;
  try {
    const result = await api("/login", { method: "POST", body: JSON.stringify({ pin: $("pin").value.trim() }) });
    sessionToken = result.token;
    sessionStorage.setItem("narmada_session", sessionToken);
    sessionStorage.setItem("narmada_role", result.role);
    sessionStorage.setItem("narmada_name", result.name || "");
    await showDashboard(result.role, result.name);
  } catch (error) {
    $("loginError").textContent = error.message;
  } finally { $("loginBtn").disabled = false; }
});

async function showDashboard(role, name) {
  currentRole = role;
  currentTab = role === "team" ? "entry" : "districts";
  $("login").classList.add("hidden");
  $("dashboard").classList.remove("hidden");
  $("roleLabel").textContent = role === "admin" ? "ADMIN DASHBOARD" : "SURVEY TEAM";
  document.querySelectorAll(".admin-only").forEach(el=>el.classList.toggle("hidden",role!=="admin"));
  document.querySelectorAll(".team-only").forEach(el=>el.classList.toggle("hidden",role!=="team"));
  $("welcomeTitle").textContent = role === "admin" ? "Welcome, Admin" : "Welcome, " + (name || "Team");
  dashboardData = await api("/dashboard");
  $("villageCount").textContent = dashboardData.stats.totalVillages;
  $("completedCount").textContent = dashboardData.stats.completedVillages;
  $("pendingCount").textContent = dashboardData.stats.pendingVillages;
  renderTab();
}

function renderTab() {
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === currentTab));
  if (!dashboardData) return;
  const panel = $("panel");
  if (currentTab === "entry") { renderTeamEntry(panel); return; }
  if (currentTab === "reports") { renderReports(panel); return; }
  if (currentTab === "allocation") { renderAllocation(panel); return; }
  if (currentTab === "districts") {
    panel.innerHTML = '<div class="district-list">' + dashboardData.districts.map(d => `<article class="district"><div><strong>${escapeHtml(d.name)}</strong><small>${d.villageCount} villages • ${d.completedCount} completed • ${d.pendingCount} incomplete</small></div><span class="badge">${d.progressPercent}%</span></article>`).join("") + '</div>';
  } else if (currentTab === "progress") {
    panel.innerHTML = '<div class="table-wrap"><table><thead><tr><th>District</th><th>Total Villages</th><th>Completed</th><th>Incomplete</th><th>Progress</th></tr></thead><tbody>' + dashboardData.districts.map(d => `<tr><td>${escapeHtml(d.name)}</td><td>${d.villageCount}</td><td>${d.completedCount}</td><td>${d.pendingCount}</td><td>${d.progressPercent}%</td></tr>`).join("") + '</tbody></table></div>';
  } else if (currentTab === "history") {
    panel.innerHTML = '<div class="empty">Previously surveyed village records will be shown here.</div>';
  }
}



async function renderTeamEntry(panel) {
  const districts = dashboardData?.districts || [];
  panel.innerHTML = `
    <section class="entry-head"><h3>गाँव सर्वे एंट्री</h3><p>पहले जिला और जनपद चुनें, फिर गाँव चुनकर चारों कार्यों की स्थिति सेव करें।</p></section>
    <div class="entry-filters">
      <label>जिला<select id="entryDistrict"><option value="">जिला चुनें</option>${districts.map(d=>`<option value="${d.id}">${escapeHtml(d.name)}</option>`).join("")}</select></label>
      <label>जनपद<select id="entryJanpad" disabled><option value="">पहले जिला चुनें</option></select></label>
    </div>
    <div id="villageEntryList" class="village-entry-list"><div class="empty">सर्वे शुरू करने के लिए जिला चुनें।</div></div>
    <div id="entryStatus" class="entry-status" aria-live="polite"></div>`;
  const districtSelect=$("entryDistrict"), janpadSelect=$("entryJanpad"), list=$("villageEntryList");
  districtSelect.addEventListener("change", async()=>{
    selectedDistrictId=districtSelect.value;selectedJanpadId="";selectedVillageIds.clear();teamVillages=[];
    janpadSelect.disabled=true;janpadSelect.innerHTML='<option value="">लोड हो रहा है…</option>';
    list.innerHTML='<div class="loading">गाँवों की सूची लोड हो रही है…</div>';
    if(!selectedDistrictId){janpadSelect.innerHTML='<option value="">पहले जिला चुनें</option>';list.innerHTML='<div class="empty">जिला चुनें।</div>';return;}
    try{
      const data=await api("/villages?district_id="+encodeURIComponent(selectedDistrictId));
      teamVillages=data.villages||[];
      const janpads=[...new Map(teamVillages.map(v=>[v.janpad_id,{id:v.janpad_id,name:v.janpads?.name||v.janpad_name||"जनपद"}])).values()].sort((a,b)=>a.name.localeCompare(b.name,"hi"));
      janpadSelect.innerHTML='<option value="">जनपद चुनें</option>'+janpads.map(j=>'<option value="'+j.id+'">'+escapeHtml(j.name)+'</option>').join("");
      janpadSelect.disabled=false;list.innerHTML='<div class="empty">अब जनपद चुनें।</div>';
    }catch(e){janpadSelect.innerHTML='<option value="">लोड नहीं हुआ</option>';list.innerHTML='<div class="error">'+escapeHtml(e.message)+'</div>';}
  });
  janpadSelect.addEventListener("change",()=>{selectedJanpadId=janpadSelect.value;selectedVillageIds.clear();renderVillageChoices();});
  function renderVillageChoices(){
    const rows=teamVillages.filter(v=>v.janpad_id===selectedJanpadId);
    if(!selectedJanpadId){list.innerHTML='<div class="empty">जनपद चुनें।</div>';return;}
    if(!rows.length){list.innerHTML='<div class="empty">इस जनपद में गाँव उपलब्ध नहीं हैं।</div>';return;}
    const labels=[
      ["biodiversity_form","Biodiversity Form भर गया।"],
      ["bmc_form_drive","Biodiversity Form Google Drive पर अपलोड हो गया।"],
      ["hard_copy_office","Biodiversity Form की Hard Copy भोपाल ऑफिस में जमा हो गई।"],
      ["form_photos_drive","गाँव की कम से कम 5 फ़ोटो Google Drive पर अपलोड हो गईं।"]
    ];
    list.innerHTML='<div class="village-list-title"><b>गाँव चुनें</b><span>'+rows.length+' गाँव</span></div>'+rows.map(v=>{
      const saved=!!v.task_entry_saved_at;
      const checked=saved||selectedVillageIds.has(v.id);
      const tasks=v.village_tasks||[];
      return '<article class="village-entry"><label class="village-select"><input type="checkbox" data-village="'+v.id+'" '+(checked?'checked':'')+' '+(saved?'disabled':'')+'><strong>'+escapeHtml(v.name)+'</strong></label>'+
        (saved?'<small class="saved-label">✓ एंट्री सेव है</small>':'')+
        (checked?'<div class="task-checks">'+labels.map(([type,label])=>{const t=tasks.find(x=>x.task_type===type);return '<label><input type="checkbox" data-task="'+(t?.id||'')+'" data-type="'+type+'" '+(t?.status==="completed"?'checked':'')+' '+(!t?.id?'disabled':'')+'> '+label+'</label>';}).join('')+
        '<div class="entry-save-row"><button type="button" data-save-village="'+v.id+'" '+(saved?'disabled':'')+'>'+(saved?'सेव हो चुका है':'Save करें')+'</button></div></div>':'')+'</article>';
    }).join('');
    list.querySelectorAll("[data-village]").forEach(input=>input.addEventListener("change",()=>{
      if(input.checked)selectedVillageIds.add(input.dataset.village);else selectedVillageIds.delete(input.dataset.village);
      renderVillageChoices();
    }));
    list.querySelectorAll("[data-save-village]").forEach(save=>save.addEventListener("click",async()=>{
      const villageId=save.dataset.saveVillage;
      const card=save.closest(".village-entry");
      const changes=[...card.querySelectorAll("[data-task]")].filter(x=>x.dataset.task).map(x=>({task_id:x.dataset.task,status:x.checked?"completed":"pending"}));
      save.disabled=true;save.textContent="सेव हो रहा है…";$("entryStatus").textContent="गाँव की एंट्री सेव हो रही है…";
      try{
        for(const change of changes) await api("/tasks",{method:"PATCH",body:JSON.stringify(change)});
        await api("/village-entry-save",{method:"PATCH",body:JSON.stringify({village_id:villageId})});
        selectedVillageIds.delete(villageId);
        const refreshed=await api("/villages?district_id="+encodeURIComponent(selectedDistrictId));
        teamVillages=refreshed.villages||[];
        $("entryStatus").textContent="गाँव की एंट्री सेव हो गई। अब यह गाँव हमेशा टिक और सेव दिखेगा।";
        renderVillageChoices();
      }catch(e){$("entryStatus").textContent="सेव नहीं हुआ: "+e.message;save.disabled=false;save.textContent="दोबारा Save करें";}
    }));
  }
}

async function renderAllocation(panel) {
 panel.innerHTML='<div class="loading">Loading teams and districts…</div>';
 try {
  const data=await api("/allocations");
  panel.innerHTML='<section class="allocation-head"><h3>District Allocation</h3><p>Choose any number of districts for each survey team, then save.</p></section>'+
   data.teams.map(t=>'<section class="allocation-card"><h3>'+escapeHtml(t.name)+'</h3><p>Select districts for this team</p><div class="allocation-options">'+data.districts.map(d=>'<label><input type="checkbox" value="'+d.id+'" data-team="'+t.id+'" '+(data.assignments.some(a=>a.team_id===t.id&&a.district_id===d.id)?'checked':'')+'> '+escapeHtml(d.name)+'</label>').join('')+'</div></section>').join('')+
   '<div class="allocation-footer"><span id="allocationStatus"></span><button id="saveAllocation">Save District Allocation</button></div>';
  $("saveAllocation").addEventListener("click",async()=>{
   const button=$("saveAllocation");button.disabled=true;$("allocationStatus").textContent="Saving…";
   try{
    const assignments=data.teams.map(t=>({team_id:t.id,district_ids:[...panel.querySelectorAll('input[data-team="'+t.id+'"]:checked')].map(x=>x.value)}));
    await api("/allocations",{method:"PUT",body:JSON.stringify({assignments})});
    $("allocationStatus").textContent="Saved successfully."; 
   }catch(e){$("allocationStatus").textContent=e.message;}finally{button.disabled=false;}
  });
 }catch(e){panel.innerHTML='<div class="error">'+escapeHtml(e.message)+'</div>';}
}

async function renderReports(panel){
 panel.innerHTML='<div class="loading">Loading report filters…</div>';
 try{
  const meta=await api("/report-options");
  panel.innerHTML=`<div class="report-toolbar">
   <label>Districts <select id="reportDistricts" multiple size="5">${meta.districts.map(d=>`<option value="${d.id}">${escapeHtml(d.name)}</option>`).join("")}</select></label>
   <label>Janpads <select id="reportJanpads" multiple size="5"><option value="">Select district(s) first</option></select></label>
   <label>Teams <select id="reportTeams" multiple size="5">${meta.teams.map(t=>`<option value="${t.id}">${escapeHtml(t.name)}</option>`).join("")}</select></label>
   <div class="report-actions"><button id="loadReport">Apply Filters</button><button class="secondary" id="exportExcel">Export Excel</button><button class="secondary" id="exportPdf">Export PDF</button></div></div>
   <div id="reportSummary" class="report-summary"></div><div id="teamSummary"></div><div id="reportTable" class="table-wrap"></div>`;
  const ds=$("reportDistricts"),jsel=$("reportJanpads");
  ds.addEventListener("change",async()=>{const p=new URLSearchParams();[...ds.selectedOptions].forEach(o=>p.append("district_ids",o.value));const data=await api("/report-options?"+p);jsel.innerHTML=data.janpads.map(j=>`<option value="${j.id}">${escapeHtml(j.name)}</option>`).join("");});
  let report=null;
  async function load(){
   const p=new URLSearchParams();[...ds.selectedOptions].forEach(o=>p.append("district_ids",o.value));[...jsel.selectedOptions].forEach(o=>p.append("janpad_ids",o.value));[...$("reportTeams").selectedOptions].forEach(o=>p.append("team_ids",o.value));
   report=await api("/reports?"+p);
   $("reportSummary").innerHTML=[["total","Total villages"],["completed","Completed"],["incomplete","Incomplete"],["inProgress","In progress"]].map(([k,l])=>`<div class="report-kpi"><b>${report.summary[k]}</b><span>${l}</span></div>`).join("");
   $("teamSummary").innerHTML='<h3>Team-wise Task Completion</h3><div class="team-grid">'+report.teams.map(t=>`<article class="team-card"><b>${escapeHtml(t.name)}</b><strong>${t.completedTasks}</strong><small>Completed tasks</small></article>`).join("")+'</div>';
   const labels=["Biodiversity Form भर गया","Biodiversity Form Google Drive पर अपलोड","गाँव की कम से कम 5 फ़ोटो Google Drive पर अपलोड","Biodiversity Form की Hard Copy भोपाल ऑफिस में जमा"];
   $("reportTable").innerHTML='<table><thead><tr><th>District</th><th>Janpad</th><th>Village</th>'+labels.map(x=>'<th>'+x+'</th>').join("")+'</tr></thead><tbody>'+report.rows.map(r=>'<tr><td>'+escapeHtml(r.district)+'</td><td>'+escapeHtml(r.janpad)+'</td><td>'+escapeHtml(r.village)+'</td>'+r.tasks.map(t=>'<td>'+escapeHtml(t.statusLabel)+(t.team?' · '+escapeHtml(t.team):'')+'</td>').join("")+'</tr>').join("")+'</tbody></table>';
  }
  $("loadReport").addEventListener("click",load);
  $("exportExcel").addEventListener("click",()=>{if(!report)return alert("Load the report first.");const rows=report.rows.map(r=>({District:r.district,Janpad:r.janpad,Village:r.village,...Object.fromEntries(r.tasks.map((t,i)=>[["Biodiversity Form","BMC Form Drive","Form Photos Drive","Hard Copy Office"][i],t.statusLabel+(t.team?" - "+t.team:"")]))}));const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),"Village Report");XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(report.teams),"Team Summary");XLSX.writeFile(wb,"Narmada_Survey_Report.xlsx");});
  $("exportPdf").addEventListener("click",()=>{if(!report)return alert("Load the report first.");window.print();});
  await load();
 }catch(e){panel.innerHTML='<div class="error">'+escapeHtml(e.message)+'</div>';}
}

function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

document.querySelectorAll(".tab").forEach(button => button.addEventListener("click", () => { currentTab = button.dataset.tab; renderTab(); }));
$("logoutBtn").addEventListener("click", () => { sessionToken = ""; sessionStorage.removeItem("narmada_session"); $("dashboard").classList.add("hidden"); $("login").classList.remove("hidden"); $("pin").value = ""; });
checkSystem();
if (sessionToken) showDashboard(sessionStorage.getItem("narmada_role") || "admin", sessionStorage.getItem("narmada_name") || "Admin").catch(() => { sessionStorage.removeItem("narmada_session"); sessionStorage.removeItem("narmada_role"); sessionStorage.removeItem("narmada_name"); sessionToken = ""; });