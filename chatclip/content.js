/**
 * ChatClip Content Script
 * Injected into ChatGPT pages. Handles:
 * - Floating clip button injection
 * - Chat DOM extraction (resilient to DOM changes)
 * - Communication with background script
 */

(() => {
  "use strict";

  // ─── Fallback selectors for resilience to ChatGPT DOM updates ─────
  const SELECTORS = {
    chatContainer: [
      '[class*="react-scroll-to-bottom"]',
      'main .flex.flex-col',
      'main',
    ],
    userMessage: [
      '[data-message-author-role="user"]',
    ],
    assistantMessage: [
      '[data-message-author-role="assistant"]',
    ],
    messageGroup: [
      '[data-message-author-role]',
      '[class*="group"]',
      'article',
    ],
    chatTitle: [
      'nav a.bg-token-sidebar-surface-secondary',
      'nav .bg-gray-800',
      'h1',
    ],
  };

  const CLIP_BUTTON_ID = "chatclip-floating-btn";
  const TOAST_ID = "chatclip-toast";

  // ─── Query helpers with fallback ──────────────────────────────────
  function queryFallback(selectors, ctx = document) {
    for (const sel of selectors) {
      const el = ctx.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function queryAllFallback(selectors, ctx = document) {
    for (const sel of selectors) {
      const els = ctx.querySelectorAll(sel);
      if (els.length > 0) return Array.from(els);
    }
    return [];
  }

  // ─── Toast notification ───────────────────────────────────────────
  function showToast(message, type = "success") {
    let toast = document.getElementById(TOAST_ID);
    if (toast) toast.remove();

    toast = document.createElement("div");
    toast.id = TOAST_ID;
    toast.className = `chatclip-toast chatclip-toast--${type}`;
    toast.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        ${type === "success"
          ? '<path d="M13.5 4.5L6.5 11.5L2.5 7.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>'
          : '<circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5"/><path d="M8 5v3.5M8 10.5v.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>'
        }
      </svg>
      <span>${message}</span>
    `;
    document.body.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add("chatclip-toast--visible"));
    setTimeout(() => {
      toast.classList.remove("chatclip-toast--visible");
      setTimeout(() => toast.remove(), 300);
    }, 2500);
  }

  // ─── Extract full chat ────────────────────────────────────────────
  function extractChat() {
    const messages = [];

    const userMsgs = queryAllFallback(SELECTORS.userMessage);
    const assistantMsgs = queryAllFallback(SELECTORS.assistantMessage);

    // Combine and sort by DOM position
    const allEls = [...userMsgs, ...assistantMsgs].sort((a, b) => {
      const pos = a.compareDocumentPosition(b);
      return pos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });

    if (allEls.length === 0) {
      // Fallback: generic message groups
      const groups = queryAllFallback(SELECTORS.messageGroup);
      groups.forEach((g) => {
        const role = g.getAttribute("data-message-author-role") || "unknown";
        const content = extractFormattedContent(g);
        if (content.trim()) {
          messages.push({ role, content, html: g.innerHTML });
        }
      });
    } else {
      allEls.forEach((el) => {
        const role = el.getAttribute("data-message-author-role") || "unknown";
        const content = extractFormattedContent(el);
        if (content.trim()) {
          messages.push({ role, content, html: el.innerHTML });
        }
      });
    }

    let title = "Untitled Chat";
    const titleEl = queryFallback(SELECTORS.chatTitle);
    if (titleEl && titleEl.textContent.trim()) {
      title = titleEl.textContent.trim();
    }

    return {
      id: generateId(),
      title,
      url: window.location.href,
      timestamp: Date.now(),
      date: new Date().toLocaleDateString("en-AU", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      messages,
      messageCount: messages.length,
    };
  }

  // ─── Extract content preserving code blocks ───────────────────────
  function extractFormattedContent(element) {
    const clone = element.cloneNode(true);
    clone.querySelectorAll("button").forEach((b) => b.remove());

    clone.querySelectorAll("pre code, pre").forEach((codeEl) => {
      const lang = codeEl.className?.match(/language-(\w+)/)?.[1] || "";
      const text = codeEl.textContent;
      const marker = document.createTextNode(
        `\n\`\`\`${lang}\n${text}\n\`\`\`\n`
      );
      const pre = codeEl.closest("pre");
      if (pre) pre.replaceWith(marker);
      else codeEl.replaceWith(marker);
    });

    return clone.textContent.trim();
  }

  // ─── Handle selected text clipping ────────────────────────────────
  function getSelectedContent() {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return null;

    const text = selection.toString().trim();
    if (!text) return null;

    return {
      id: generateId(),
      title: text.slice(0, 60) + (text.length > 60 ? "…" : ""),
      url: window.location.href,
      timestamp: Date.now(),
      date: new Date().toLocaleDateString("en-AU", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      messages: [{ role: "selection", content: text, html: "" }],
      messageCount: 1,
      isPartial: true,
    };
  }

  function generateId() {
    return `clip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  // ─── Main clip action ─────────────────────────────────────────────
  async function clipChat() {
    try {
      const selectedClip = getSelectedContent();
      const chatData = selectedClip || extractChat();

      if (!chatData.messages || chatData.messages.length === 0) {
        showToast("No chat content found", "error");
        return;
      }

      chrome.runtime.sendMessage(
        { action: "saveClip", data: chatData },
        (response) => {
          if (chrome.runtime.lastError) {
            showToast("Failed to save clip", "error");
            console.error("ChatClip error:", chrome.runtime.lastError);
            return;
          }
          if (response?.success) {
            showToast(
              selectedClip ? "Selection clipped!" : `Clipped: ${chatData.title}`
            );
          } else {
            showToast(response?.error || "Failed to save", "error");
          }
        }
      );
    } catch (err) {
      console.error("ChatClip extraction error:", err);
      showToast("Error clipping chat", "error");
    }
  }

  // ─── Inject floating button ───────────────────────────────────────
  function injectFloatingButton() {
    if (document.getElementById(CLIP_BUTTON_ID)) return;

    const btn = document.createElement("button");
    btn.id = CLIP_BUTTON_ID;
    btn.className = "chatclip-float-btn";
    btn.setAttribute("aria-label", "Clip this chat");
    btn.title = "Clip chat (⌘⇧P)";
    btn.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
           stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>
        <rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>
      </svg>
    `;
    btn.addEventListener("click", clipChat);
    document.body.appendChild(btn);
  }

  // ─── Listen for shortcut from background ──────────────────────────
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.action === "triggerClip") {
      clipChat();
      sendResponse({ ok: true });
    }
  });

  // ─── Init ─────────────────────────────────────────────────────────
  function init() {
    const observer = new MutationObserver(() => {
      if (queryFallback(SELECTORS.chatContainer)) {
        injectFloatingButton();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    if (queryFallback(SELECTORS.chatContainer)) {
      injectFloatingButton();
    }
  }

  init();
})();
