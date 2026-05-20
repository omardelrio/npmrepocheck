import "./styles.css";

const form = document.querySelector("#scan-form");
const pathInput = document.querySelector("#project-path");
const registryToggle = document.querySelector("#registry-toggle");
const checksContainer = document.querySelector("#checks");
const toolsContainer = document.querySelector("#tools");
const categoryFilter = document.querySelector("#category-filter");
const score = document.querySelector("#score");
const counters = {
  pass: document.querySelector("#pass-count"),
  warn: document.querySelector("#warn-count"),
  fail: document.querySelector("#fail-count"),
  info: document.querySelector("#info-count")
};

let currentReport = null;

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  await analyze();
});

categoryFilter.addEventListener("change", () => renderChecks());

async function analyze() {
  setLoading(true);

  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        path: pathInput.value,
        includeRegistryMetadata: registryToggle.checked
      })
    });

    const body = await response.json();
    if (!response.ok) {
      throw new Error(body.error ?? "Analysis failed.");
    }

    currentReport = body;
    renderReport();
  } catch (error) {
    checksContainer.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
  } finally {
    setLoading(false);
  }
}

function renderReport() {
  score.textContent = `${currentReport.score.value}`;
  counters.pass.textContent = currentReport.score.pass;
  counters.warn.textContent = currentReport.score.warn;
  counters.fail.textContent = currentReport.score.fail;
  counters.info.textContent = currentReport.score.info;
  renderCategoryFilter();
  renderChecks();
  renderTools();
}

function renderCategoryFilter() {
  const categories = [...new Set(currentReport.checks.map((check) => check.category))].sort();
  const previous = categoryFilter.value;
  categoryFilter.innerHTML = `<option value="all">All categories</option>${categories
    .map((category) => `<option value="${category}">${label(category)}</option>`)
    .join("")}`;
  categoryFilter.value = categories.includes(previous) ? previous : "all";
}

function renderChecks() {
  if (!currentReport) return;
  const category = categoryFilter.value;
  const checks =
    category === "all" ? currentReport.checks : currentReport.checks.filter((check) => check.category === category);

  checksContainer.innerHTML = checks
    .map(
      (check) => `
    <article class="check-item ${check.status}">
      <div class="check-status">${check.status}</div>
      <div>
        <div class="check-title-row">
          <h3>${escapeHtml(check.title)}</h3>
          <span>${label(check.category)}</span>
        </div>
        <p>${escapeHtml(check.summary)}</p>
        ${check.recommendation ? `<p class="recommendation">${escapeHtml(check.recommendation)}</p>` : ""}
        ${check.evidence?.length ? `<ul>${check.evidence.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}
      </div>
    </article>
  `
    )
    .join("");
}

function renderTools() {
  toolsContainer.innerHTML = currentReport.tools
    .map(
      (tool) => `
    <article class="tool-item ${tool.present ? "present" : "missing"}">
      <div>
        <h3>${escapeHtml(tool.name)}</h3>
        <p>${escapeHtml(tool.purpose)}</p>
      </div>
      <span>${tool.present ? "present" : tool.priority}</span>
    </article>
  `
    )
    .join("");
}

function setLoading(loading) {
  form.querySelector("button").disabled = loading;
  form.querySelector("button").textContent = loading ? "Analyzing" : "Analyze";
}

function label(value) {
  return value.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

analyze();
