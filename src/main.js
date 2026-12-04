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
  } else {
    panel.innerHTML = '<div class="empty">पहले से सर्वे किए गए गाँवों का रिकॉर्ड यहाँ दिखेगा।</div>';
  }
}
function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

document.querySelectorAll(".tab").forEach(button => button.addEventListener("click", () => { currentTab = button.dataset.tab; renderTab(); }));
$("logoutBtn").addEventListener("click", () => { sessionToken = ""; sessionStorage.removeItem("narmada_session"); $("dashboard").classList.add("hidden"); $("login").classList.remove("hidden"); $("pin").value = ""; });
checkSystem();
if (sessionToken) showDashboard("admin", "Admin").catch(() => { sessionStorage.removeItem("narmada_session"); sessionToken = ""; });