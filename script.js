// ============================================================
// CONFIG
// ============================================================
const BACKEND_URL = "http://localhost:3000"; // change if you deploy the backend elsewhere
const GROQ_MODEL = "openai/gpt-oss-120b";     // fast, current general-purpose Groq model (llama-3.3-70b-versatile is deprecated)

// ============================================================
// STATE
// ============================================================
let lastResumeData = null; // holds the most recent AI-generated resume JSON, used for PDF export

// ============================================================
// INIT
// ============================================================
document.addEventListener("DOMContentLoaded", () => {
  restoreApiKey();

  document.getElementById("addExperience").addEventListener("click", () => addRepeatBlock("experienceTemplate", "experienceList"));
  document.getElementById("addEducation").addEventListener("click", () => addRepeatBlock("educationTemplate", "educationList"));
  document.getElementById("addProject").addEventListener("click", () => addRepeatBlock("projectTemplate", "projectsList"));

  document.getElementById("generateBtn").addEventListener("click", handleGenerate);
  document.getElementById("regenerateBtn").addEventListener("click", handleGenerate);
  document.getElementById("downloadBtn").addEventListener("click", handleDownloadPdf);

  document.getElementById("rememberKey").addEventListener("change", (e) => {
    if (!e.target.checked) localStorage.removeItem("resumeBuilderApiKey_groq");
  });

  // start with one experience and one education row so the form isn't empty
  addRepeatBlock("experienceTemplate", "experienceList");
  addRepeatBlock("educationTemplate", "educationList");
});

function restoreApiKey() {
  const saved = localStorage.getItem("resumeBuilderApiKey_groq");
  if (saved) {
    document.getElementById("apiKey").value = saved;
    document.getElementById("rememberKey").checked = true;
  }
}

// ============================================================
// DYNAMIC REPEATING BLOCKS (experience / education / projects)
// ============================================================
function addRepeatBlock(templateId, listId) {
  const template = document.getElementById(templateId);
  const list = document.getElementById(listId);
  const clone = template.content.cloneNode(true);
  clone.querySelector(".remove-btn").addEventListener("click", (e) => {
    e.target.closest(".repeat-block").remove();
  });
  list.appendChild(clone);
}

// ============================================================
// GATHER FORM DATA
// ============================================================
function gatherFormData() {
  const experience = Array.from(document.querySelectorAll('#experienceList .repeat-block')).map(block => ({
    title: block.querySelector(".exp-title").value.trim(),
    company: block.querySelector(".exp-company").value.trim(),
    location: block.querySelector(".exp-location").value.trim(),
    startDate: block.querySelector(".exp-start").value.trim(),
    endDate: block.querySelector(".exp-end").value.trim(),
    notes: block.querySelector(".exp-notes").value.trim(),
  })).filter(e => e.title || e.company || e.notes);

  const education = Array.from(document.querySelectorAll('#educationList .repeat-block')).map(block => ({
    degree: block.querySelector(".edu-degree").value.trim(),
    school: block.querySelector(".edu-school").value.trim(),
    location: block.querySelector(".edu-location").value.trim(),
    date: block.querySelector(".edu-date").value.trim(),
  })).filter(e => e.degree || e.school);

  const projects = Array.from(document.querySelectorAll('#projectsList .repeat-block')).map(block => ({
    name: block.querySelector(".proj-name").value.trim(),
    notes: block.querySelector(".proj-notes").value.trim(),
  })).filter(p => p.name || p.notes);

  return {
    apiKey: document.getElementById("apiKey").value.trim(),
    fullName: document.getElementById("fullName").value.trim(),
    jobTitle: document.getElementById("jobTitle").value.trim(),
    email: document.getElementById("email").value.trim(),
    phone: document.getElementById("phone").value.trim(),
    location: document.getElementById("location").value.trim(),
    linkedin: document.getElementById("linkedin").value.trim(),
    website: document.getElementById("website").value.trim(),
    jobDescription: document.getElementById("jobDescription").value.trim(),
    rawSummary: document.getElementById("rawSummary").value.trim(),
    skills: document.getElementById("skills").value.trim(),
    certifications: document.getElementById("certifications").value.trim(),
    experience,
    education,
    projects,
  };
}

function validateFormData(data) {
  const errors = [];
  if (!data.apiKey) errors.push("Groq API key is required.");
  if (!data.fullName) errors.push("Full name is required.");
  if (!data.jobTitle) errors.push("Target job title is required.");
  if (!data.email) errors.push("Email is required.");
  if (data.experience.length === 0) errors.push("Add at least one work experience entry.");
  return errors;
}

// ============================================================
// AI GENERATION (direct browser call — BYOK prototype pattern)
// ============================================================
async function handleGenerate() {
  const data = gatherFormData();
  const errors = validateFormData(data);
  const statusEl = document.getElementById("statusMsg");
  const generateBtn = document.getElementById("generateBtn");
  const regenerateBtn = document.getElementById("regenerateBtn");

  if (errors.length > 0) {
    setStatus(errors.join(" "), "error");
    return;
  }

  if (document.getElementById("rememberKey").checked) {
    localStorage.setItem("resumeBuilderApiKey_groq", data.apiKey);
  }

  setStatus("Contacting AI and drafting your resume…", "");
  generateBtn.disabled = true;
  regenerateBtn.disabled = true;

  try {
    const resumeJson = await callAIForResume(data);
    lastResumeData = resumeJson;
    renderPreview(resumeJson);
    document.getElementById("previewCard").classList.remove("hidden");
    document.getElementById("previewCard").scrollIntoView({ behavior: "smooth" });
    setStatus("Resume generated. Review it below, then download the PDF.", "ok");
  } catch (err) {
    console.error(err);
    setStatus("Generation failed: " + err.message, "error");
  } finally {
    generateBtn.disabled = false;
    regenerateBtn.disabled = false;
  }
}

function setStatus(msg, kind) {
  const el = document.getElementById("statusMsg");
  el.textContent = msg;
  el.className = "status-msg" + (kind ? " " + kind : "");
}

function buildPrompt(data) {
  return `You are an expert professional resume writer. Write a HYBRID resume (combines a skills-focused summary section with a standard reverse-chronological work history) for the candidate below.

Rewrite everything in polished, concise, achievement-oriented professional language. Use strong action verbs. Quantify impact where the raw notes hint at numbers, but never invent specific numbers, employers, dates, or facts that were not provided or reasonably implied.

${data.jobDescription ? `Tailor the resume toward this target job description:\n"""\n${data.jobDescription}\n"""\n` : ""}

CANDIDATE RAW INPUT:
Name: ${data.fullName}
Target title: ${data.jobTitle}
Email: ${data.email}
Phone: ${data.phone}
Location: ${data.location}
LinkedIn: ${data.linkedin}
Website: ${data.website}

Background notes: ${data.rawSummary || "(none provided)"}

Skills (raw list): ${data.skills || "(none provided)"}

Work experience (raw notes):
${data.experience.map((e, i) => `${i + 1}. ${e.title} at ${e.company} (${e.location}), ${e.startDate} - ${e.endDate}\n   Notes: ${e.notes}`).join("\n")}

Education:
${data.education.map((e, i) => `${i + 1}. ${e.degree}, ${e.school} (${e.location}), ${e.date}`).join("\n") || "(none provided)"}

Certifications (raw): ${data.certifications || "(none)"}

Projects (raw):
${data.projects.map((p, i) => `${i + 1}. ${p.name}: ${p.notes}`).join("\n") || "(none)"}

Respond with ONLY valid JSON (no markdown fences, no commentary) matching exactly this shape:
{
  "name": string,
  "title": string,
  "contact": { "email": string, "phone": string, "location": string, "linkedin": string, "website": string },
  "summary": string,
  "skills": string[],
  "experience": [ { "title": string, "company": string, "location": string, "startDate": string, "endDate": string, "bullets": string[] } ],
  "education": [ { "degree": string, "school": string, "location": string, "date": string } ],
  "certifications": string[],
  "projects": [ { "name": string, "bullets": string[] } ]
}
Omit empty sections by returning empty arrays, but always include every key.`;
}

function cleanJsonText(text) {
  return text.trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "");
}

function parseResumeJson(cleaned) {
  try {
    return JSON.parse(cleaned);
  } catch (e) {
    throw new Error("Could not parse the AI response as JSON. Try regenerating.");
  }
}

async function callAIForResume(data) {
  const prompt = buildPrompt(data);

  // Groq exposes an OpenAI-compatible Chat Completions endpoint that supports direct
  // browser calls (their own SDK's `dangerouslyAllowBrowser` flag exists for this exact
  // BYOK pattern) — no extra CORS opt-in header needed, just a standard Bearer token.
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "authorization": `Bearer ${data.apiKey}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [
        { role: "system", content: "You always respond with only valid JSON, no markdown fences, no commentary." },
        { role: "user", content: prompt },
      ],
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`Groq API error ${response.status}: ${errBody.slice(0, 300)}`);
  }

  const result = await response.json();
  const text = result.choices?.[0]?.message?.content;
  if (!text) throw new Error("No text content returned by the model.");

  return parseResumeJson(cleanJsonText(text));
}

// ============================================================
// PREVIEW RENDERING
// ============================================================
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

function renderPreview(r) {
  document.getElementById("resumePreview").innerHTML = resumeToHtml(r);
}

// Shared by both the in-page preview and the PDF (backend re-renders from the same JSON).
function resumeToHtml(r) {
  const contactParts = [r.contact?.email, r.contact?.phone, r.contact?.location, r.contact?.linkedin, r.contact?.website]
    .filter(Boolean).map(escapeHtml).join("  •  ");

  const skillsHtml = (r.skills || []).length
    ? `<div class="r-skills">${r.skills.map(s => `<span class="r-skill-pill">${escapeHtml(s)}</span>`).join("")}</div>`
    : "";

  const expHtml = (r.experience || []).map(e => `
    <div class="r-exp-item">
      <div class="r-exp-head"><span>${escapeHtml(e.title)}${e.company ? " — " + escapeHtml(e.company) : ""}</span><span>${escapeHtml(e.startDate)} – ${escapeHtml(e.endDate)}</span></div>
      <div class="r-exp-sub">${escapeHtml(e.location || "")}</div>
      <ul>${(e.bullets || []).map(b => `<li>${escapeHtml(b)}</li>`).join("")}</ul>
    </div>`).join("");

  const eduHtml = (r.education || []).map(e => `
    <div class="r-edu-item">
      <div class="r-exp-head"><span>${escapeHtml(e.degree)}${e.school ? ", " + escapeHtml(e.school) : ""}</span><span>${escapeHtml(e.date)}</span></div>
      <div class="r-exp-sub">${escapeHtml(e.location || "")}</div>
    </div>`).join("");

  const certHtml = (r.certifications || []).length
    ? `<h3>Certifications</h3><ul>${r.certifications.map(c => `<li>${escapeHtml(c)}</li>`).join("")}</ul>` : "";

  const projHtml = (r.projects || []).length
    ? `<h3>Projects</h3>${r.projects.map(p => `
        <div class="r-proj-item">
          <div class="r-exp-head"><span>${escapeHtml(p.name)}</span></div>
          <ul>${(p.bullets || []).map(b => `<li>${escapeHtml(b)}</li>`).join("")}</ul>
        </div>`).join("")}` : "";

  return `
    <div class="resume-doc">
      <p class="r-name">${escapeHtml(r.name)}</p>
      <p class="r-title">${escapeHtml(r.title)}</p>
      <p class="r-contact">${contactParts}</p>

      <h3>Summary</h3>
      <p class="r-summary">${escapeHtml(r.summary)}</p>

      <h3>Skills</h3>
      ${skillsHtml}

      <h3>Experience</h3>
      ${expHtml}

      <h3>Education</h3>
      ${eduHtml}

      ${certHtml}
      ${projHtml}
    </div>
  `;
}

// ============================================================
// PDF DOWNLOAD (server-side rendering via backend)
// ============================================================
async function handleDownloadPdf() {
  if (!lastResumeData) {
    setStatus("Generate a resume first.", "error");
    return;
  }

  setStatus("Rendering PDF…", "");
  const downloadBtn = document.getElementById("downloadBtn");
  downloadBtn.disabled = true;

  try {
    const response = await fetch(`${BACKEND_URL}/generate-pdf`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ resume: lastResumeData }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Server error ${response.status}: ${errText.slice(0, 300)}`);
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeName = (lastResumeData.name || "resume").replace(/[^a-z0-9]+/gi, "_");
    a.download = `${safeName}_resume.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatus("PDF downloaded.", "ok");
  } catch (err) {
    console.error(err);
    setStatus("PDF download failed: " + err.message + " — is the backend server running?", "error");
  } finally {
    downloadBtn.disabled = false;
  }
}
