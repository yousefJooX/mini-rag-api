const byId = (id) => document.getElementById(id);
const number = new Intl.NumberFormat("ar-EG");
const projectPattern = /^[\p{L}\p{N}]{1,64}$/u;
const savedProject = localStorage.getItem("meezan.project");
let project = projectPattern.test(savedProject ?? "") ? savedProject : "familylegal";
let activeRequests = 0;
let uploadedFileId = null;

const researchView = byId("research-view");
const libraryView = byId("library-view");
const sourcesPanel = byId("source-content");
const sourcePlaceholder = sourcesPanel.firstElementChild.cloneNode(true);
const dialog = byId("settings-dialog");
const settingsButton = byId("settings-button");
const question = byId("question");
const fileInput = byId("document");
const themeButton = byId("theme-button");

function updateTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  themeButton.setAttribute("aria-pressed", String(dark));
  themeButton.querySelector("use").setAttribute("href", dark ? "#sun" : "#moon");
  document.querySelector('meta[name="theme-color"]').content = dark ? "#101312" : "#15382e";
}

themeButton.addEventListener("click", () => {
  const dark = themeButton.getAttribute("aria-pressed") !== "true";
  updateTheme(dark);
  try {
    localStorage.setItem("meezan.theme", dark ? "dark" : "light");
  } catch {
    // Keep the selected appearance for this page when browser storage is unavailable.
  }
});
updateTheme(document.documentElement.dataset.theme === "dark");

function updateNavigation(focusHeading = false) {
  const library = location.hash === "#library";
  researchView.hidden = library;
  libraryView.hidden = !library;
  byId("section-name").textContent = library ? "إدارة المستندات" : "مساحة البحث";
  document.querySelectorAll("[data-tab]").forEach((link) => {
    if (link.dataset.tab === (library ? "library" : "research")) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
  if (focusHeading) byId(library ? "library-title" : "main").focus();
}

window.addEventListener("hashchange", (event) => {
  const next = new URL(event.newURL).hash;
  if (!next || next === "#library" || next === "#research") updateNavigation(true);
});
updateNavigation();
showProject();

function showProject() {
  document.querySelectorAll(".project-name").forEach((element) => {
    element.textContent = project;
  });
}

function setBusy(buttons, busy) {
  activeRequests += busy ? 1 : -1;
  for (const button of buttons) button.disabled = busy;
  settingsButton.disabled = activeRequests > 0;
}

function setStatus(id, message = "", { error = false, busy = false } = {}) {
  const element = byId(id);
  element.textContent = message;
  element.dataset.error = error;
  element.dataset.busy = busy;
}

async function api(path, body) {
  const request = body === undefined ? {} : { method: "POST" };
  if (body instanceof FormData) {
    request.body = body;
  } else if (body !== undefined) {
    request.headers = { "Content-Type": "application/json" };
    request.body = JSON.stringify(body);
  }
  const response = await fetch(`/api/v1/${path}/${encodeURIComponent(project)}`, request);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error();
    error.status = response.status;
    error.payload = payload;
    throw error;
  }
  return payload;
}

function explain(error) {
  const detail = error.payload?.detail;
  const signal = detail?.signal ?? error.payload?.signal;
  if (signal === "project_not_found") return "المشروع مش موجود. راجع معرّفه من الإعدادات أو ارفع أول مستند في المكتبة.";
  if (signal === "project_index_not_found") return "المشروع لسه مفيش له فهرس. جهّز مستنداته وافهرسه من المكتبة.";
  if (signal === "embedding_backend_not_configured") return "نموذج البحث مش متضبط. اضبط إعدادات الـAPI وشغّله من جديد.";
  if (typeof detail === "string" && detail.includes("generation backend")) return "نموذج الإجابة مش متضبط. اختر «بحث في النصوص» أو اضبط إعدادات الـAPI.";
  if (signal === "file_has_no_text") return "الملف ده صور أو فاضي ومفيهوش نص. ارفع PDF نصه بيتحدد ويتنسخ، أو ملف TXT.";
  if (error.status === 409) return "إعدادات نموذج البحث مختلفة عن الفهرس الحالي. راجع إعدادات المشروع قبل إعادة الفهرسة.";
  if (error.status === 429) return "نموذج البحث أو الإجابة مشغول. استنى شوية وحاول تاني.";
  if (error.status === 504) return "النموذج أخد وقت أطول من المتوقع. حاول تاني بعد شوية.";
  if (error.status === 503) return "خدمة البحث أو الإجابة مش متاحة دلوقتي. راجع إعدادات النموذج وحاول تاني.";
  if (error.status === 400 && /maximum allowed size/i.test(signal ?? "")) {
    const limit = signal.match(/\d+(?= MB)/)?.[0];
    return limit ? `الملف أكبر من الحد المسموح وهو ${number.format(limit)} ميجابايت.` : "الملف أكبر من حد الرفع في إعدادات المشروع.";
  }
  if (error.status === 400) return "العملية ما كملتش. اتأكد إن نوع الملف PDF أو TXT وإن فيه نص قابل للاستخراج.";
  if (error.status) return "الطلب ما كملش. حاول تاني وراجع سجل الـAPI لو المشكلة مستمرة.";
  return "الاتصال بالـAPI انقطع. اتأكد إن الخدمة شغّالة وحاول تاني.";
}

function clearResult() {
  byId("result").hidden = true;
  byId("answer-text").replaceChildren();
  byId("source-count").hidden = true;
  sourcesPanel.replaceChildren(sourcePlaceholder.cloneNode(true));
}

function sourceLabel(source, index) {
  const metadata = source.metadata ?? {};
  const article = metadata.label || metadata.article;
  const parts = [article ? `المادة ${article}` : `المقتطف ${number.format(index + 1)}`];
  if (metadata.law_name) parts.push(metadata.law_name);
  if (Number.isInteger(metadata.page) && metadata.page >= 0) {
    parts.push(`الصفحة ${number.format(metadata.page + 1)}`);
  }
  return parts.join("، ");
}

function renderSources(sources, demo) {
  const count = byId("source-count");
  count.hidden = sources.length === 0;
  count.textContent = number.format(sources.length);
  if (!sources.length) {
    const empty = sourcePlaceholder.cloneNode(true);
    empty.querySelector("strong").textContent = "مفيش مقتطفات للعرض";
    empty.querySelector("p").textContent = "جرّب صياغة تانية أو راجع المستندات المفهرسة.";
    sourcesPanel.replaceChildren(empty);
    return;
  }

  const note = document.createElement("p");
  note.className = "source-note";
  note.textContent = demo ? "بيانات توضيحية للواجهة." : "النص كما رجع من الفهرس.";
  const items = sources.map((source, index) => {
    const details = document.createElement("details");
    details.className = "source-item";
    details.id = `source-${index + 1}`;
    const summary = document.createElement("summary");
    summary.textContent = sourceLabel(source, index);
    const text = document.createElement("p");
    text.dir = "auto";
    text.textContent = source.text;
    details.append(summary, text);
    return details;
  });
  sourcesPanel.replaceChildren(note, ...items);
}

function renderAnswer(text, count) {
  const answer = byId("answer-text");
  answer.replaceChildren();
  let offset = 0;
  for (const match of text.matchAll(/\[(\d+)\]/g)) {
    const index = Number(match[1]);
    if (index < 1 || index > count) continue;
    answer.append(text.slice(offset, match.index));
    const citation = document.createElement("a");
    citation.href = `#source-${index}`;
    citation.className = "citation";
    citation.textContent = `[${number.format(index)}]`;
    citation.setAttribute("aria-label", `افتح المقتطف ${number.format(index)}`);
    citation.addEventListener("click", (event) => {
      event.preventDefault();
      const detail = byId(`source-${index}`);
      detail.open = true;
      detail.querySelector("summary").focus();
      detail.scrollIntoView({ block: "nearest" });
    });
    answer.append(citation);
    offset = match.index + match[0].length;
  }
  answer.append(text.slice(offset));
}

function showResult({ answer, sources, mode, text, demo = false }) {
  const result = byId("result");
  const title = byId("answer-title");
  title.textContent = demo ? "مثال توضيحي" : mode === "answer" ? "الإجابة" : "نتائج البحث";
  byId("result-context").textContent = text;
  const fallback = mode === "answer"
    ? "مفيش إجابة مسندة في المقتطفات المتاحة."
    : sources.length
      ? `لقينا ${number.format(sources.length)} مقتطفات. افتح أي نتيجة عشان تقرأ النص.`
      : "مفيش مقتطفات مطابقة في فهرس المشروع.";
  renderSources(sources, demo);
  renderAnswer(answer?.trim() || fallback, sources.length);
  result.hidden = false;
  if (!researchView.hidden) title.focus();
}

document.querySelectorAll("[data-question]").forEach((button) => {
  button.addEventListener("click", () => {
    question.value = button.dataset.question;
    question.focus();
  });
});

byId("demo-button").addEventListener("click", () => {
  setStatus("search-status");
  showResult({
    demo: true,
    mode: "answer",
    text: "إزاي أراجع مصدر الإجابة؟",
    answer: "رقم المقتطف جنب الجملة بيفتح النص اللي استندت إليه [1].",
    sources: [{ text: "ده نص تعليمي لتجربة فتح المقتطف، ومش مادة قانونية." }],
  });
});

byId("question-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = question.value.trim();
  if (!text) {
    setStatus("search-status", "اكتب سؤالًا قبل البحث.", { error: true });
    question.focus();
    return;
  }
  const mode = new FormData(event.currentTarget).get("mode");
  const buttons = [byId("submit-question"), byId("demo-button")];
  const body = mode === "answer" ? { text, limit: 5, language: "ar" } : { text, limit: 5 };
  setBusy(buttons, true);
  clearResult();
  setStatus("search-status", "جاري البحث في فهرس المشروع…", { busy: true });
  try {
    const response = await api(`nlp/index/${mode}`, body);
    const sources = mode === "answer" ? response.sources : response.results;
    setStatus("search-status");
    showResult({ answer: response.answer, sources: sources ?? [], mode, text });
  } catch (error) {
    setStatus("search-status", explain(error), { error: true });
  } finally {
    setBusy(buttons, false);
  }
});

fileInput.addEventListener("change", () => {
  uploadedFileId = null;
  resetPreview();
  setStatus("upload-status");
});

function resetPreview() {
  byId("preview").hidden = true;
  byId("preview").open = false;
  byId("preview-text").replaceChildren();
}

function renderPreview(chunks) {
  const items = chunks.map((chunk, index) => {
    const entry = document.createElement("div");
    entry.className = "preview-excerpt";
    const label = document.createElement("small");
    label.textContent = sourceLabel(chunk, index);
    const excerpt = document.createElement("p");
    excerpt.dir = "auto";
    excerpt.textContent = chunk.page_content;
    entry.append(label, excerpt);
    return entry;
  });
  byId("preview-text").replaceChildren(...items);
  byId("preview").hidden = !items.length;
}

byId("upload-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = fileInput.files[0];
  if (!file) return;
  if (!/\.(pdf|txt)$/i.test(file.name)) {
    setStatus("upload-status", "اختار ملف PDF أو TXT.", { error: true });
    fileInput.focus();
    return;
  }
  const buttons = [byId("upload-button"), fileInput, byId("index-button"), byId("check-index")];
  setBusy(buttons, true);
  resetPreview();
  try {
    if (!uploadedFileId) {
      setStatus("upload-status", "جاري رفع الملف…", { busy: true });
      const form = new FormData();
      form.set("file", file);
      const upload = await api("data/upload", form);
      uploadedFileId = upload.file_id;
    }
    setStatus("upload-status", "جاري استخراج النص…", { busy: true });
    const result = await api(
      "data/process",
      { file_id: uploadedFileId, chunk_size: 900, overlap_size: 120 },
    );
    renderPreview(result.chunks ?? []);
    setStatus("upload-status", `تم تجهيز ${number.format(result.inserted_chunks)} مقتطفات. راجعها قبل الفهرسة.`);
    fileInput.value = "";
    uploadedFileId = null;
  } catch (error) {
    setStatus("upload-status", explain(error), { error: true });
  } finally {
    setBusy(buttons, false);
  }
});

async function indexAction(publish) {
  const buttons = [byId("index-button"), byId("check-index"), byId("upload-button")];
  setBusy(buttons, true);
  setStatus("index-status", publish ? "جاري فهرسة المقتطفات…"
    : "جاري التحقق من الفهرس…", { busy: true });
  try {
    if (publish) {
      const result = await api("nlp/index/push", { do_reset: false });
      setStatus("index-status", `الفهرس جاهز للبحث وفيه ${number.format(result.inserted_items_count)} مقتطفات.`);
    } else {
      await api("nlp/index/info");
      setStatus("index-status", "الفهرس موجود وجاهز للبحث.");
    }
  } catch (error) {
    const hint = publish && error.status === 400
      ? "مفيش مقتطفات جاهزة للفهرسة. ارفع مستند واستخرج نصه الأول."
      : explain(error);
    setStatus("index-status", hint, { error: true });
  } finally {
    setBusy(buttons, false);
  }
}

byId("index-button").addEventListener("click", () => indexAction(true));
byId("check-index").addEventListener("click", () => indexAction(false));

settingsButton.addEventListener("click", () => {
  byId("project").value = project;
  dialog.showModal();
});
byId("close-settings").addEventListener("click", () => dialog.close());
byId("settings-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const next = byId("project").value;
  if (next !== project) {
    project = next;
    localStorage.setItem("meezan.project", next);
    showProject();
    clearResult();
    resetPreview();
    uploadedFileId = null;
    for (const id of ["search-status", "upload-status", "index-status"]) setStatus(id);
  }
  dialog.close();
});
