/**
 * ChatClip Background Service Worker
 * - Clip storage (chrome.storage.local)
 * - PDF generation via downloadable HTML (print-optimised)
 * - Keyboard shortcut relay
 */

// ─── Keyboard shortcut ─────────────────────────────────────────────
chrome.commands.onCommand.addListener((command) => {
  if (command === "clip-chat") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, { action: "triggerClip" });
      }
    });
  }
});

// ─── Message router ─────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  switch (msg.action) {
    case "saveClip":
      handleSaveClip(msg.data)
        .then((r) => sendResponse(r))
        .catch((e) => sendResponse({ success: false, error: e.message }));
      return true;

    case "getClips":
      handleGetClips()
        .then((clips) => sendResponse({ success: true, clips }))
        .catch((e) => sendResponse({ success: false, error: e.message }));
      return true;

    case "deleteClip":
      handleDeleteClip(msg.id)
        .then(() => sendResponse({ success: true }))
        .catch((e) => sendResponse({ success: false, error: e.message }));
      return true;

    case "searchClips":
      handleSearchClips(msg.query)
        .then((clips) => sendResponse({ success: true, clips }))
        .catch((e) => sendResponse({ success: false, error: e.message }));
      return true;

    case "exportPDF":
      handleExportPDF(msg.id)
        .then(() => sendResponse({ success: true }))
        .catch((e) => sendResponse({ success: false, error: e.message }));
      return true;
  }
});

// ─── Save clip ──────────────────────────────────────────────────────
async function handleSaveClip(clipData) {
  const storage = await chrome.storage.local.get(["chatclip_clips"]);
  const clips = storage.chatclip_clips || [];

  // Duplicate guard: same URL within 5 seconds
  const isDupe = clips.some(
    (c) =>
      c.url === clipData.url &&
      Math.abs(c.timestamp - clipData.timestamp) < 5000
  );
  if (isDupe) {
    return { success: false, error: "Chat already clipped" };
  }

  clips.unshift(clipData);
  if (clips.length > 500) clips.length = 500;

  await chrome.storage.local.set({ chatclip_clips: clips });

  // Auto-export PDF
  try {
    await exportPDF(clipData);
  } catch (err) {
    console.warn("ChatClip: PDF export failed, clip still saved.", err);
  }

  return { success: true, id: clipData.id };
}

// ─── Get all clips ──────────────────────────────────────────────────
async function handleGetClips() {
  const storage = await chrome.storage.local.get(["chatclip_clips"]);
  return storage.chatclip_clips || [];
}

// ─── Delete clip ────────────────────────────────────────────────────
async function handleDeleteClip(clipId) {
  const storage = await chrome.storage.local.get(["chatclip_clips"]);
  const clips = (storage.chatclip_clips || []).filter((c) => c.id !== clipId);
  await chrome.storage.local.set({ chatclip_clips: clips });
}

// ─── Search clips ───────────────────────────────────────────────────
async function handleSearchClips(query) {
  const storage = await chrome.storage.local.get(["chatclip_clips"]);
  const clips = storage.chatclip_clips || [];
  const q = query.toLowerCase().trim();
  if (!q) return clips;

  return clips.filter(
    (c) =>
      c.title.toLowerCase().includes(q) ||
      c.messages.some((m) => m.content.toLowerCase().includes(q))
  );
}

// ─── Re-export PDF for existing clip ────────────────────────────────
async function handleExportPDF(clipId) {
  const storage = await chrome.storage.local.get(["chatclip_clips"]);
  const clip = (storage.chatclip_clips || []).find((c) => c.id === clipId);
  if (!clip) throw new Error("Clip not found");
  await exportPDF(clip);
}

// ─── PDF export ─────────────────────────────────────────────────────
// Generates a clean, print-optimised HTML document and downloads it.
// The file is saved as .html so it opens correctly in any browser —
// users can then use File → Print → Save as PDF for a true PDF.
//
// We intentionally avoid bundling jsPDF/html2pdf to keep the extension
// lightweight and Chrome Web Store-friendly (no eval, no remote code).
async function exportPDF(clipData) {
  const htmlContent = buildExportHTML(clipData);
  const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
  const dataUrl = await blobToDataUrl(blob);

  const safeName = clipData.title
    .replace(/[^a-zA-Z0-9\s\-]/g, "")
    .replace(/\s+/g, "_")
    .slice(0, 50);

  const dateStr = new Date(clipData.timestamp).toISOString().slice(0, 10);

  await chrome.downloads.download({
    url: dataUrl,
    filename: `ChatClip/${safeName}_${dateStr}.html`,
    saveAs: false,
    conflictAction: "uniquify",
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// ─── Build export HTML ──────────────────────────────────────────────
function buildExportHTML(clip) {
  const messagesHtml = clip.messages
    .map((msg) => {
      const isUser = msg.role === "user";
      const label =
        msg.role === "selection"
          ? "Selection"
          : isUser
            ? "You"
            : "ChatGPT";
      const roleClass = isUser ? "user" : "assistant";

      let formatted = escapeHtml(msg.content);

      // Code blocks
      formatted = formatted.replace(
        /```(\w*)\n([\s\S]*?)```/g,
        (_m, lang, code) =>
          `<pre class="code-block"><code>${code}</code></pre>`
      );
      // Inline code
      formatted = formatted.replace(
        /`([^`]+)`/g,
        '<code class="inline-code">$1</code>'
      );
      // Line breaks
      formatted = formatted.replace(/\n/g, "<br>");

      return `
      <div class="message message--${roleClass}">
        <div class="message__role">${label}</div>
        <div class="message__content">${formatted}</div>
      </div>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(clip.title)} — ChatClip Export</title>
<style>
  @page { margin: 1.5cm; }

  * { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", sans-serif;
    max-width: 740px;
    margin: 0 auto;
    padding: 48px 28px;
    background: #fff;
    color: #1a1a1a;
    font-size: 15px;
    line-height: 1.65;
    -webkit-font-smoothing: antialiased;
  }

  /* Header */
  .export-header {
    margin-bottom: 36px;
    padding-bottom: 20px;
    border-bottom: 2px solid #1a1a1a;
  }
  .export-header h1 {
    font-size: 22px;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.3;
  }
  .export-header .meta {
    font-size: 13px;
    color: #777;
    margin-top: 6px;
  }
  .export-header .source {
    font-size: 12px;
    color: #aaa;
    margin-top: 4px;
    word-break: break-all;
  }
  .export-header .source a { color: inherit; }

  /* Messages */
  .message {
    margin-bottom: 20px;
    padding: 16px 20px;
    border-radius: 10px;
    background: #f8f9fa;
    border: 1px solid #eaeaea;
    page-break-inside: avoid;
  }
  .message--user {
    border-left: 3px solid #2563eb;
    background: #f0f4ff;
    border-color: #d4e0ff;
    border-left-color: #2563eb;
  }
  .message--assistant {
    border-left: 3px solid #059669;
    background: #f0fdf7;
    border-color: #d1f5e8;
    border-left-color: #059669;
  }
  .message__role {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    margin-bottom: 8px;
  }
  .message--user .message__role { color: #2563eb; }
  .message--assistant .message__role { color: #059669; }
  .message__content { font-size: 15px; line-height: 1.7; }

  /* Code */
  .code-block {
    background: #1e1e2e;
    color: #cdd6f4;
    padding: 16px;
    border-radius: 8px;
    overflow-x: auto;
    font-size: 13px;
    line-height: 1.55;
    margin: 12px 0;
    page-break-inside: avoid;
  }
  .code-block code {
    font-family: "SF Mono", "Fira Code", "Consolas", monospace;
  }
  .inline-code {
    background: #e8ecf1;
    padding: 2px 6px;
    border-radius: 4px;
    font-size: 13px;
    font-family: "SF Mono", "Fira Code", "Consolas", monospace;
  }

  /* Footer */
  .export-footer {
    margin-top: 48px;
    padding-top: 16px;
    border-top: 1px solid #eaeaea;
    font-size: 11px;
    color: #bbb;
    text-align: center;
  }

  /* Print hint banner — hidden when printing */
  .print-hint {
    position: fixed;
    top: 0; left: 0; right: 0;
    background: #2563eb;
    color: #fff;
    text-align: center;
    padding: 10px 16px;
    font-size: 13px;
    font-weight: 500;
    z-index: 9999;
  }
  .print-hint kbd {
    display: inline-block;
    background: rgba(255,255,255,0.2);
    padding: 2px 6px;
    border-radius: 4px;
    font-family: inherit;
    font-weight: 600;
  }
  @media print {
    .print-hint { display: none; }
    body { padding: 0; }
  }

  /* Dark mode */
  @media (prefers-color-scheme: dark) {
    body { background: #1a1a1a; color: #e8e8e8; }
    .export-header { border-color: #e8e8e8; }
    .message { background: #242424; border-color: #333; }
    .message--user { background: #1a2340; border-color: #2a3560; border-left-color: #60a5fa; }
    .message--assistant { background: #0f2920; border-color: #1a4030; border-left-color: #34d399; }
    .message--user .message__role { color: #60a5fa; }
    .message--assistant .message__role { color: #34d399; }
    .inline-code { background: #333; color: #e8e8e8; }
    .export-footer { border-color: #333; }
    .print-hint { background: #60a5fa; color: #000; }
  }
</style>
</head>
<body>
  <div class="print-hint">
    Press <kbd>${navigator?.platform?.includes?.("Mac") ? "⌘P" : "Ctrl+P"}</kbd> to save as PDF
  </div>

  <div class="export-header">
    <h1>${escapeHtml(clip.title)}</h1>
    <div class="meta">
      ${clip.date} · ${clip.messageCount} message${clip.messageCount !== 1 ? "s" : ""}${clip.isPartial ? " · Partial clip" : ""}
    </div>
    <div class="source">
      <a href="${escapeHtml(clip.url)}">${escapeHtml(clip.url)}</a>
    </div>
  </div>

  ${messagesHtml}

  <div class="export-footer">
    Exported by ChatClip · ${clip.date}
  </div>
</body>
</html>`;
}

function escapeHtml(str) {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
