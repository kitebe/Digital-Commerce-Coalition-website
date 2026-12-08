const dccReports = [];

const createReportCard = (report) => {
  const article = document.createElement("article");
  article.className = "publication-card report-card";

  const media = document.createElement("div");
  media.className = "publication-card-media";

  const image = document.createElement("img");
  image.className = "report-card-image";
  image.src = report.coverImage;
  image.alt = "";
  media.append(image);

  const body = document.createElement("div");
  body.className = "publication-card-body";

  const meta = document.createElement("p");
  meta.className = "publication-meta";
  meta.textContent = `${report.type} · ${report.date}`;

  const title = document.createElement("h2");
  title.textContent = report.title;

  const description = document.createElement("p");
  description.className = "publication-card-description";
  description.innerHTML = report.description;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "report-card-read-more";
  toggle.hidden = true;
  toggle.setAttribute("aria-expanded", "false");
  toggle.textContent = "Read more";
  toggle.addEventListener("click", () => {
    const expanded = description.classList.toggle("is-expanded");
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.textContent = expanded ? "Show less" : "Read more";
  });

  const actions = document.createElement("div");
  actions.className = "publication-card-actions report-card-actions";

  const download = document.createElement("a");
  download.className = "report-download-link";
  download.href = `/reports/${encodeURIComponent(report.slug)}`;
  download.setAttribute("aria-label", `View ${report.title}`);
  download.innerHTML =
    '<span>View report</span><span class="report-download-icon" aria-hidden="true">→</span>';

  actions.append(download);
  body.append(meta, title, description, toggle, actions);
  article.append(media, body);
  return article;
};

const syncReportDescriptionToggles = () => {
  document.querySelectorAll("#report-list .report-card").forEach((card) => {
    const description = card.querySelector(".publication-card-description");
    const toggle = card.querySelector(".report-card-read-more");
    if (!description || !toggle) return;
    if (description.classList.contains("is-expanded")) {
      toggle.hidden = false;
      return;
    }
    toggle.hidden = description.scrollHeight <= description.clientHeight + 2;
  });
};

const renderReports = () => {
  const list = document.querySelector("#report-list");
  if (!list) return;

  const fragment = document.createDocumentFragment();
  dccReports.forEach((report) => fragment.append(createReportCard(report)));
  list.replaceChildren(fragment);

  window.requestAnimationFrame(syncReportDescriptionToggles);
  document.fonts?.ready?.then(syncReportDescriptionToggles);
  window.addEventListener("resize", syncReportDescriptionToggles);
};

renderReports();
