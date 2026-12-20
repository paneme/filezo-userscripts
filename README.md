# Filezo userscripts

Userscripts for [Filezo](https://www.filezo.org/) — free browser-based file tools that process your files locally on your device.

## Send image to Filezo

Right-click any image on any website and choose **Send image to Filezo**. The script opens the Filezo homepage and fills the image into the homepage upload box, so you can pick any supported image tool (convert, compress, round corners, remove background, add dimension labels, and more).

### Install

1. Install a userscript manager such as [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
2. Open the raw script and confirm installation:

   https://raw.githubusercontent.com/paneme/filezo-userscripts/main/send-image-to-filezo.user.js

   Or install it from the [GitHub repository](https://github.com/paneme/filezo-userscripts).

3. Visit any website, right-click an image, and choose **Send image to Filezo**.

In Tampermonkey, make sure script menu commands are allowed in the page context menu (Settings → Configuration mode → Advanced → "Show menu commands in context menu", depending on your version).

### How it works

- The script remembers the image you last right-clicked (using the browser's loaded image URL, including `srcset`/`currentSrc`).
- Choosing **Send image to Filezo** stores that image reference for a short time and opens `https://www.filezo.org/`.
- On the Filezo homepage, the same script fetches the image, injects it into the homepage upload box, and triggers the normal file flow.
- Everything after that happens in your browser, exactly as if you had chosen the file manually. Filezo does not upload your file anywhere.

### Permissions and privacy

- `@match *://*/*` — needed so you can right-click an image on any site. The script only reads an image after you right-click it and click the menu command; it does not read or send page content.
- `GM_xmlhttpRequest` / `@connect *` — used only to fetch the image you selected into the Filezo page, because normal browser requests are blocked by cross-origin rules.
- `GM_setValue` / `GM_getValue` / `GM_deleteValue` — briefly stores the pending image reference (or small `blob:`/`data:` images) between the source tab and the Filezo tab. It is deleted as soon as the Filezo homepage reads it.
- No analytics, no tracking, no remote code loading, no third-party requests.

The script is open source under the MIT license. You can read every line in [`send-image-to-filezo.user.js`](./send-image-to-filezo.user.js).

### Known limitations

- Only images loaded as `<img>` elements are supported (not CSS background images, canvas, or images inside iframes).
- Images that require a login, block hotlinking, or are protected by the source site may fail to load; save the image and upload it manually as a fallback.
- Right-click is a desktop interaction; mobile browsers and touch-only devices are not supported.
- Sites that completely block the browser context menu may prevent the menu command from appearing.
- The menu command appears on every page because userscripts cannot add a native menu item only for images. If you click it without right-clicking an image first, a short hint is shown.

### Development

The script is a single dependency-free file:

- `send-image-to-filezo.user.js` — the userscript.

Tested with Tampermonkey and Violentmonkey on Chromium-based browsers. Issues and pull requests are welcome at https://github.com/paneme/filezo-userscripts/issues.

### License

MIT — see [LICENSE](./LICENSE).
