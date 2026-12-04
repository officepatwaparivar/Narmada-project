const API = "https://rnhwinxaovoyhjmcgczd.supabase.co/functions/v1/narmada-api";
const $ = (id) => document.getElementById(id);
let sessionToken = sessionStorage.getItem("narmada_session") || "";
let currentTab = "districts";
let dashboardData = null;

async function api(path, options = {}) {
  if (!API) throw new Error("API अभी configure नहीं हुई है। Backend setup बाकी है।");
  const response = await fetch(API + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(sessionToken ? { Authorization: "Bearer " + sessionToken } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

async function checkSystem() {
  if (!API) { $("connection").textContent = "Setup pending"; return; }
  try { await api("/health"); $("connection").textContent = "System online"; }
  catch { $("connection").textContent = "Backend connection pending"; }
}

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("loginError").textContent = "";
  $("loginBtn").disabled = true;
  try {
    const result = await api("/login", { method: "POST", body: JSON.stringify({ pin: $("pin").value.trim() }) });
    sessionToken = result.token;
    sessionStorage.setItem("narmada_session", sessionToken);
    await showDashboard(result.role, result.name);
  } catch (error) {
    $("loginError").textContent = error.message;
  } finally { $("loginBtn").disabled = false; }
});

async function showDashboard(role, name) {
  $("login").classList.add("hidden");
  $("dashboard").classList.remove("hidden");
  $("roleLabel").textContent = role === "admin" ? "ADMIN DASHBOARD" : "SURVEY TEAM";
  document.querySelectorAll(".admin-only").forEach(el=>el.classList.toggle("hidden",role!=="admin"));
  $("welcomeTitle").textContent = role === "admin" ? "नमस्ते, Admin" : "नमस्ते, " + (name || "Team");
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
  if (currentTab === "districts") {
    panel.innerHTML = '<div class="district-list">' + dashboardData.districts.map(d => `<article class="district"><div><strong>${escapeHtml(d.name)}</strong><small>${d.villageCount} गाँव • ${d.completedCount} पूरे</small></div><span class="badge">${d.progressPercent}%</span></article>`).join("") + '</div>';
  } else if (currentTab === "progress") {
    panel.innerHTML = '<div class="table-wrap"><table><thead><tr><th>जिला</th><th>कुल गाँव</th><th>पूरे</th><th>बाकी</th><th>प्रगति</th></tr></thead><tbody>' + dashboardData.districts.map(d => `<tr><td>${escapeHtml(d.name)}</td><td>${d.villageCount}</td><td>${d.completedCount}</td><td>${d.pendingCount}</td><td>${d.progressPercent}%</td></tr>`).join("") + '</tbody></table></div>';
  } else if (currentTab === "history") {
    panel.innerHTML = '<div class="empty">पहले से सर्वे किए गए गाँवों का रिकॉर्ड यहाँ दिखेगा।</div>';
  } else if (currentTab === "import") {
    panel.innerHTML = `<section class="import-box"><h3>Excel से गाँव Import करें</h3><p class="muted">Village_Master शीट चुनें। पहले preview जाँचें, फिर Import करें। Duplicate गाँव और Excel का क्रम सुरक्षित रहेगा।</p><input id="excelFile" type="file" accept=".xlsx,.xls,.csv" /><div id="importStatus" class="muted"></div><div id="importPreview"></div><button id="confirmImport" disabled>Confirm करके Import करें</button></section>`;
    const fileInput=$("excelFile");
    fileInput.addEventListener("change", async () => {
      const file=fileInput.files?.[0]; if(!file) return;
      $("importStatus").textContent="Excel पढ़ा जा रहा है…"; $("confirmImport").disabled=true;
      try {
        const wb=XLSX.read(await file.arrayBuffer(),{type:"array"});
        const sheet=wb.Sheets[wb.SheetNames.includes("Village_Master")?"Village_Master":wb.SheetNames[0]];
        const data=XLSX.utils.sheet_to_json(sheet,{defval:""});
        const norm=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]/g,"");
        const pick=(row,keys)=>{const k=Object.keys(row).find(x=>keys.includes(norm(x)));return k?row[k]:"";};
        window.narmadaImportRows=data.map((r,i)=>{
          const status=String(pick(r,["pdfstatus","status","remarks","historicalstatus"])).toLowerCase();
          return {district:String(pick(r,["districtaspdf","district","zila"])).trim(),janpad:String(pick(r,["janpad","janpadname","block"])).trim(),village:String(pick(r,["village","villagename","gram"])).trim(),distanceKm:Number(pick(r,["riverdistancekm","distancekm","distance"]))||null,pdfPage:Number(pick(r,["pdfpage","page"]))||null,historical:/highlight|histor|previous|already|surveyed|पहले|पूर्व/.test(status),sourceOrder:i+1};
        }).filter(r=>r.district&&r.janpad&&r.village);
        const rows=window.narmadaImportRows;
        $("importStatus").textContent=rows.length+" valid गाँव मिले; "+(data.length-rows.length)+" अधूरी पंक्तियाँ छोड़ी गईं।";
        $("importPreview").innerHTML=`<div class="table-wrap"><table><thead><tr><th>क्रम</th><th>जिला</th><th>जनपद</th><th>गाँव</th><th>स्थिति</th></tr></thead><tbody>${rows.slice(0,12).map((r,i)=>`<tr><td>${i+1}</td><td>${escapeHtml(r.district)}</td><td>${escapeHtml(r.janpad)}</td><td>${escapeHtml(r.village)}</td><td>${r.historical?"पहले सर्वे":"नया"}</td></tr>`).join("")}</tbody></table></div>`;
        $("confirmImport").disabled=!rows.length;
      } catch(e) { $("importStatus").textContent="Excel पढ़ने में समस्या: "+e.message; }
    });
    $("confirmImport").addEventListener("click",async()=>{const b=$("confirmImport");b.disabled=true;b.textContent="Import हो रहा है…";try{const out=await api("/import",{method:"POST",body:JSON.stringify({rows:window.narmadaImportRows||[]})});$("importStatus").textContent=out.inserted+" गाँव सफलतापूर्वक Import हुए।";dashboardData=await api("/dashboard");}catch(e){$("importStatus").textContent="Import असफल: "+e.message;}finally{b.disabled=false;b.textContent="Confirm करके Import करें";}});
  }
}
function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

document.querySelectorAll(".tab").forEach(button => button.addEventListener("click", () => { currentTab = button.dataset.tab; renderTab(); }));
$("logoutBtn").addEventListener("click", () => { sessionToken = ""; sessionStorage.removeItem("narmada_session"); $("dashboard").classList.add("hidden"); $("login").classList.remove("hidden"); $("pin").value = ""; });
checkSystem();
if (sessionToken) showDashboard("admin", "Admin").catch(() => { sessionStorage.removeItem("narmada_session"); sessionToken = ""; });