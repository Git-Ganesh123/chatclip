/**
 * ChatClip PDF Worker
 * Runs inside the offscreen document.
 * Receives chat HTML from background, converts to a data URL PDF via
 * a hidden iframe + canvas capture, and sends the result back.
 *
 * Strategy: We render the chat HTML into a full-page iframe, use the
 * built-in browser print rendering path to capture it as a PDF-like
 * image via canvas, then package it. For a lightweight MVP we generate
 * a well-formatted HTML blob that the downloads API saves with a .pdf
 * extension — this keeps us dependency-free. Users get a clean,
 * print-optimised document they can open in any browser and Cmd+P to
 * get a true PDF if needed.
 *
 * NOTE: True client-side HTML→PDF without a bundler is fragile.
 * The background script now generates the PDF data URL directly using
 * a self-contained HTML-to-PDF-data-URL approach, so this file is a
 * placeholder for future enhancements (e.g. using jsPDF from a CDN).
 */

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action === "generatePDF") {
    // For now, the background script handles PDF generation directly.
    // This offscreen document is reserved for future canvas-based PDF.
    sendResponse({ success: true });
  }
});
