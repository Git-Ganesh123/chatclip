/**
 * ChatClip Popup Script
 * Renders saved clips, search, open, delete, re-export.
 */

(() => {
  "use strict";

  const clipListEl = document.getElementById("clipList");
  const emptyStateEl = document.getElementById("emptyState");
  const emptyTextEl = document.getElementById("emptyText");
  const clipCountEl = document.getElementById("clipCount");
  const searchInput = document.getElementById("searchInput");

  let allClips = [];
  let searchTimeout = null;

  // ─── Init ─────────────────────────────────────────────────────────
  async function init() {
    await loadClips();
    searchInput.addEventListener("input", onSearch);
    searchInput.focus();
  }

  async function loadClips(query = "") {
    return new Promise((resolve) => {
      const msg = query
        ? { action: "searchClips", query }
        : { action: "getClips" };

      chrome.runtime.sendMessage(msg, (response) => {
        allClips = response?.success ? response.clips || [] : [];
        render();
        resolve();
      });
    });
  }

  function onSearch() {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      loadClips(searchInput.value.trim());
    }, 200);
  }

  // ─── Render ───────────────────────────────────────────────────────
  function render() {
    clipCountEl.textContent = allClips.length;

    if (allClips.length === 0) {
      clipListEl.style.display = "none";
      emptyStateEl.style.display = "flex";
      emptyTextEl.textContent = searchInput.value.trim()
        ? "No matching clips"
        : "No clips yet";
      return;
    }

    emptyStateEl.style.display = "none";
    clipListEl.style.display = "block";
    clipListEl.innerHTML = allClips.map(buildCard).join("");

    // Event delegation
    clipListEl.querySelectorAll("[data-action='open']").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openClip(btn.dataset.id);
      })
    );
    clipListEl.querySelectorAll("[data-action='export']").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        reExport(btn.dataset.id);
      })
    );
    clipListEl.querySelectorAll("[data-action='delete']").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteClip(btn.dataset.id);
      })
    );
    clipListEl.querySelectorAll(".clip").forEach((card) =>
      card.addEventListener("click", () => openClip(card.dataset.id))
    );
  }

  function buildCard(clip) {
    const preview = clip.messages[0]?.content?.slice(0, 100) || "";
    const msgLabel = `${clip.messageCount} msg${clip.messageCount !== 1 ? "s" : ""}`;

    return `
      <div class="clip" data-id="${clip.id}">
        <div class="clip__body">
          <div class="clip__title">${esc(clip.title)}</div>
          <div class="clip__meta">
            <span>${clip.date}</span>
            <span class="clip__dot"></span>
            <span>${msgLabel}</span>
            ${clip.isPartial ? '<span class="clip__partial">Partial</span>' : ""}
          </div>
          ${preview ? `<div class="clip__preview">${esc(preview)}</div>` : ""}
        </div>
        <div class="clip__actions">
          <button class="clip__action-btn" data-action="open" data-id="${clip.id}" title="Open original chat">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
              <polyline points="15 3 21 3 21 9"/>
              <line x1="10" y1="14" x2="21" y2="3"/>
            </svg>
          </button>
          <button class="clip__action-btn" data-action="export" data-id="${clip.id}" title="Re-export file">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
          </button>
          <button class="clip__action-btn clip__action-btn--danger" data-action="delete"
                  data-id="${clip.id}" title="Delete clip">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
          </button>
        </div>
      </div>`;
  }

  // ─── Actions ──────────────────────────────────────────────────────
  function openClip(clipId) {
    const clip = allClips.find((c) => c.id === clipId);
    if (!clip) return;

    if (clip.url && clip.url.includes("chat")) {
      chrome.tabs.create({ url: clip.url });
    } else {
      // Open rendered view
      const html = buildViewHtml(clip);
      const blob = new Blob([html], { type: "text/html" });
      const url = URL.createObjectURL(blob);
      chrome.tabs.create({ url });
    }
  }

  function reExport(clipId) {
    chrome.runtime.sendMessage({ action: "exportPDF", id: clipId });
  }

  function deleteClip(clipId) {
    chrome.runtime.sendMessage({ action: "deleteClip", id: clipId }, (res) => {
      if (res?.success) {
        allClips = allClips.filter((c) => c.id !== clipId);
        render();
      }
    });
  }

  // ─── Rendered view HTML ───────────────────────────────────────────
  function buildViewHtml(clip) {
    const msgs = clip.messages
      .map((msg) => {
        const isUser = msg.role === "user";
        const label = msg.role === "selection" ? "Selection" : isUser ? "You" : "ChatGPT";
        let formatted = esc(msg.content)
          .replace(/```(\w*)\n([\s\S]*?)```/g, "<pre><code>$2</code></pre>")
          .replace(/`([^`]+)`/g, "<code>$1</code>")
          .replace(/\n/g, "<br>");

        return `<div style="margin:0 0 20px;padding:16px;border-radius:10px;background:${isUser ? "#f0f4ff" : "#f0fdf7"};border-left:3px solid ${isUser ? "#2563eb" : "#059669"}">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:8px;color:${isUser ? "#2563eb" : "#059669"}">${label}</div>
          <div style="font-size:15px;line-height:1.7">${formatted}</div>
        </div>`;
      })
      .join("");

    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(clip.title)}</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;max-width:740px;margin:0 auto;padding:48px 28px;background:#fff;color:#1a1a1a}
pre{background:#1e1e2e;color:#cdd6f4;padding:16px;border-radius:8px;overflow-x:auto;margin:12px 0;font-size:13px}code{font-family:"SF Mono","Fira Code",monospace}:not(pre)>code{background:#e8ecf1;padding:2px 6px;border-radius:4px;font-size:13px}
@media(prefers-color-scheme:dark){body{background:#1a1a1a;color:#e8e8e8}}</style></head>
<body><div style="margin-bottom:32px;padding-bottom:20px;border-bottom:2px solid #1a1a1a">
<h1 style="font-size:22px;font-weight:700">${esc(clip.title)}</h1>
<div style="font-size:13px;color:#777;margin-top:6px">${clip.date} · ${clip.messageCount} message${clip.messageCount !== 1 ? "s" : ""}</div>
<div style="font-size:12px;color:#aaa;margin-top:4px"><a href="${esc(clip.url)}" style="color:inherit">${esc(clip.url)}</a></div>
</div>${msgs}</body></html>`;
  }

  function esc(str) {
    const d = document.createElement("div");
    d.textContent = str || "";
    return d.innerHTML;
  }

  init();
})();
