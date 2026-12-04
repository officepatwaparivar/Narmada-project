const API = "https://rnhwinxaovoyhjmcgczd.supabase.co/functions/v1/narmada-api";
const $ = (id) => document.getElementById(id);
let sessionToken = sessionStorage.getItem("narmada_session") || "";
let currentTab = "districts";
let dashboardData = null;

async function api(path, options = {}) {
  if (!API) throw new Error("एपीआई अभी सेट नहीं है। बैकएंड सेटअप बाकी है।");
  const response = await fetch(API + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(sessionToken ? { Authorization: "Bearer " + sessionToken } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "अनुरोध पूरा नहीं हो सका");
  return data;
}

async function checkSystem() {
  if (!API) { $("connection").textContent = "सेटअप बाकी है"; return; }
  try { await api("/health"); $("connection").textContent = "सिस्टम चालू है"; }
  catch { $("connection").textContent = "सर्वर से कनेक्शन नहीं हो पाया"; }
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
  $("roleLabel").textContent = role === "admin" ? "प्रशासक डैशबोर्ड" : "सर्वेक्षण दल";
  document.querySelectorAll(".admin-only").forEach(el=>el.classList.toggle("hidden",role!=="admin"));
  $("welcomeTitle").textContent = role === "admin" ? "नमस्ते, प्रशासक" : "नमस्ते, " + (name || "दल");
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
    panel.innerHTML = '<div class="empty">पहले से सर्वे किए गए गाँवों की सूची यहाँ दिखाई देगी।</div>';
  } else if (currentTab === "supabase") {
    panel.innerHTML = `<section class="import-box"><h3>Supabase डेटाबेस कनेक्शन</h3><p class="muted">यह सर्वेक्षण वेबसाइट पहले से आपके Narmada Supabase प्रोजेक्ट से जुड़ी है। नीचे दिए बटन से सर्वर और डेटाबेस का लाइव कनेक्शन जाँचें। सुरक्षा के लिए Service Role Key वेबसाइट में नहीं रखी जाती।</p><div class="district"><div><strong>प्रोजेक्ट</strong><small>Narmada project</small></div><span class="badge">सेटअप</span></div><div class="district"><div><strong>Project ID</strong><small>rnhwinxaovoyhjmcgczd</small></div></div><div id="supabaseStatus" class="muted">कनेक्शन की जाँच अभी नहीं हुई है।</div><button id="checkSupabase">Supabase कनेक्शन जाँचें</button></section>`;
    $("checkSupabase").addEventListener("click", async () => {
      const b=$("checkSupabase"), s=$("supabaseStatus");
      b.disabled=true; b.textContent="जाँच हो रही है…"; s.textContent="Supabase सर्वर से संपर्क किया जा रहा है…";
      try { const result=await api("/health"); s.textContent=result.ok?"Supabase डेटाबेस से सफलतापूर्वक कनेक्शन हो गया है।":"कनेक्शन की पुष्टि नहीं हो सकी।"; }
      catch(e) { s.textContent="कनेक्शन असफल: "+e.message; }
      finally { b.disabled=false; b.textContent="दोबारा कनेक्शन जाँचें"; }
    });
  } else if (currentTab === "import") {
    panel.innerHTML = `<section class="import-box"><h3>Excel से गाँवों की सूची आयात करें</h3><p class="muted">“Villages” शीट चुनें। पहले पूर्वावलोकन जाँचें, फिर आयात करें। गाँवों का दोहराव और Excel का क्रम सुरक्षित रहेगा।</p><input id="excelFile" type="file" accept=".xlsx,.xls,.csv" /><div id="importStatus" class="muted"></div><div id="importPreview"></div><button id="confirmImport" disabled>पुष्टि करके आयात करें</button></section>`;
    const fileInput=$("excelFile");
    fileInput.addEventListener("change", async () => {
      const file=fileInput.files?.[0]; if(!file) return;
      $("importStatus").textContent="Excel पढ़ी जा रही है…"; $("confirmImport").disabled=true;
      try {
        const wb=XLSX.read(await file.arrayBuffer(),{type:"array"});
        const sheet=wb.Sheets[wb.SheetNames.includes("Villages")?"Villages":wb.SheetNames[0]];
        const matrix=XLSX.utils.sheet_to_json(sheet,{header:1,defval:"",blankrows:false});
        const headerIndex=matrix.findIndex(row=>row.some(v=>String(v).includes("जिला"))&&row.some(v=>String(v).includes("जनपद"))&&row.some(v=>String(v).includes("ग्राम")));
        if(headerIndex<0) throw new Error("जिला, जनपद और ग्राम वाले शीर्षक नहीं मिले।");
        const headers=matrix[headerIndex].map(v=>String(v||"").replace(/\n/g," ").trim().toLowerCase());
        const col=(tests)=>headers.findIndex(h=>tests.some(t=>h.includes(t)));
        const districtCol=col(["जिला"]), janpadCol=col(["जनपद"]), villageCol=col(["ग्राम"]);
        const distanceCol=col(["नदी से दूरी"]), historicalCol=col(["survey completed"]);
        window.narmadaImportRows=matrix.slice(headerIndex+1).map((r,i)=>{
          const distance=distanceCol>=0?Number(r[distanceCol]):NaN;
          const historical=historicalCol>=0?String(r[historicalCol]||"").trim().toLowerCase()==="yes":false;
          return {district:String(r[districtCol]||"").trim(),janpad:String(r[janpadCol]||"").trim(),village:String(r[villageCol]||"").trim(),distanceKm:Number.isFinite(distance)?distance:null,pdfPage:null,historical,sourceOrder:i+1};
        }).filter(r=>r.district&&r.janpad&&r.village);
        const rows=window.narmadaImportRows;
        $("importStatus").textContent=rows.length+" गाँव मिले; "+(matrix.length-headerIndex-1-rows.length)+" अधूरी पंक्तियाँ छोड़ दी गईं।";
        $("importPreview").innerHTML=`<div class="table-wrap"><table><thead><tr><th>क्रम</th><th>जिला</th><th>जनपद</th><th>गाँव</th><th>स्थिति</th></tr></thead><tbody>${rows.slice(0,12).map((r,i)=>`<tr><td>${i+1}</td><td>${escapeHtml(r.district)}</td><td>${escapeHtml(r.janpad)}</td><td>${escapeHtml(r.village)}</td><td>${r.historical?"पहले सर्वे":"नया"}</td></tr>`).join("")}</tbody></table></div>`;
        $("confirmImport").disabled=!rows.length;
      } catch(e) { $("importStatus").textContent="Excel पढ़ने में समस्या: "+e.message; }
    });
    $("confirmImport").addEventListener("click",async()=>{const b=$("confirmImport");b.disabled=true;b.textContent="आयात हो रहा है…";try{const out=await api("/import",{method:"POST",body:JSON.stringify({rows:window.narmadaImportRows||[]})});$("importStatus").textContent=out.inserted+" गाँव सफलतापूर्वक आयात हुए।";dashboardData=await api("/dashboard");}catch(e){$("importStatus").textContent="आयात असफल: "+e.message;}finally{b.disabled=false;b.textContent="पुष्टि करके आयात करें";}});
  }
}
function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

document.querySelectorAll(".tab").forEach(button => button.addEventListener("click", () => { currentTab = button.dataset.tab; renderTab(); }));
$("logoutBtn").addEventListener("click", () => { sessionToken = ""; sessionStorage.removeItem("narmada_session"); $("dashboard").classList.add("hidden"); $("login").classList.remove("hidden"); $("pin").value = ""; });
checkSystem();
if (sessionToken) showDashboard("admin", "Admin").catch(() => { sessionStorage.removeItem("narmada_session"); sessionToken = ""; });