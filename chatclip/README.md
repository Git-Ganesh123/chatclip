# ChatClip

A Chrome extension to clip, save, and revisit ChatGPT conversations. Exports are auto-saved to your Downloads folder.

## Install (Developer Mode)

1. Open Chrome → `chrome://extensions/`
2. Toggle **Developer mode** on (top-right)
3. Click **Load unpacked** → select the `chatclip` folder
4. Go to [ChatGPT](https://chatgpt.com) — you'll see a clipboard icon in the bottom-right

## Usage

**Clip a chat:** Press `Cmd+Shift+P` (Mac) / `Ctrl+Shift+P` (Win/Linux), or click the floating clipboard button.

**Clip a selection:** Highlight text first, then clip — only the selected text is saved.

**View saved clips:** Click the ChatClip icon in the Chrome toolbar.

**Exports:** Every clip auto-downloads a clean, print-ready HTML file to `Downloads/ChatClip/`. Open the file and press `Cmd+P` / `Ctrl+P` to save as a true PDF.

**Re-export:** Hover any clip in the popup and click the download icon.

## Publishing to Chrome Web Store

1. Zip the entire `chatclip` folder
2. Go to the [Chrome Developer Dashboard](https://chrome.google.com/webstore/devconsole)
3. Pay the one-time \$5 developer fee
4. Click **New Item** → upload the zip
5. Fill in the listing details, screenshots, and privacy policy
6. Submit for review (typically 1–3 business days)

**Privacy policy note:** ChatClip stores all data locally via `chrome.storage.local`. No data is sent to external servers. You'll need a simple privacy policy page stating this — a GitHub Pages one-liner works.

## File Structure

```
chatclip/
├── manifest.json      # Manifest V3 config
├── content.js         # DOM extraction + floating button
├── content.css        # Button + toast styles
├── background.js      # Storage, export, shortcuts
├── popup.html         # Saved clips panel
├── popup.js           # Popup logic
├── popup.css          # Popup styles
├── offscreen.html     # Reserved for future PDF engine
├── pdf-worker.js      # Reserved for future PDF engine
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md
```
