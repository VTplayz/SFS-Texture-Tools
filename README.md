# VTplayz Texture Tools

VTplayz Texture Tools is a browser-based toolkit for creating and merging Spaceflight Simulator texture packs. It includes a texture package creator, a texture pack merger, and built-in documentation, all designed to run locally in a modern browser without a backend.

## Features

### Texture Package Creator

- Upload images
- Automatic texture generation
- Automatic TXT generation
- Rename textures
- High quality mode
- Custom TXT editing
- Duplicate textures
- Delete textures
- Reorder textures
- Download individual texture packages
- Continue directly to the merger

### Texture Pack Merger

- Import generated texture packages
- Automatic duplicate-name conflict handling
- Automatic TXT updates when conflicts occur
- Reordering
- Pack metadata editor
- Final Spaceflight Simulator texture pack export

### Documentation

- Built-in usage guide
- Frequently asked questions

## Privacy

All processing happens locally in the browser.

- Images are never uploaded to a server.
- ZIP generation happens locally.
- No backend is required.

## Getting Started

You can run the project without any build step.

### Option 1: Open `index.html`

Open `index.html` directly in a browser for a quick local preview.

### Option 2: Serve using nginx

Place the project files in your nginx static root and open the site in your browser.

Example:

```text
/var/www/html/vtplayz-texture-tools/
```

### Option 3: Serve using a simple local HTTP server

Any static server works. Example commands:

```bash
python -m http.server 8080
```

```bash
npx serve .
```

Then open the shown local URL in your browser.

## How It Works

### Step 1: Create texture packages

Image -> PNG + TXT -> Package ZIP

```text
Image
  -> Texture Package Creator
  -> PNG + TXT
  -> Package ZIP
```

### Step 2: Merge texture packages

Multiple Package ZIPs -> Final Texture Pack ZIP

```text
Package ZIP + Package ZIP + Package ZIP
  -> Texture Pack Merger
  -> Final Texture Pack ZIP
```

## Generated Package Format

Each package ZIP contains one PNG and one TXT file:

```text
Package.zip
├─ Texture.png
└─ Texture.txt
```

## Generated Texture Pack Format

The merger exports a final pack ZIP with this structure:

```text
TexturePack.zip
├─ pack_info.txt
├─ Color Textures/
├─ Shadow Textures/
├─ Shape Textures/
└─ Textures/
```

`Shadow Textures/` and `Shape Textures/` are intentionally created even when they are empty so the exported pack keeps a consistent structure.

## Browser Support

Recommended browsers:

- Chrome
- Edge
- Firefox

Modern browser APIs are required, including file input handling, canvas-based image processing, ZIP generation, and IndexedDB for creator-to-merger handoff.

## Known Limitations

- Very large images may consume significant memory.
- Mobile browsers may have lower limits than desktop browsers.
- Generated packs target supported Spaceflight Simulator texture-pack formats.

## Contributing

Contributions are welcome.

- Bug reports help identify issues in the creator, merger, or documentation pages.
- Feature requests help guide future workflow improvements.
- Pull requests are welcome for focused fixes or enhancements.

## Video Tutorials

If you create a YouTube tutorial showing how to use VTplayz Texture Tools, you are welcome to send the video link to:

[vtplayz@vtserverz.com](mailto:vtplayz@vtserverz.com)

Tutorials may be featured in the documentation or project page.

Submission does not guarantee inclusion.

## Disclaimer

- This project is an independent utility.
- Users are responsible for ensuring they have permission to use any artwork, images, logos, or other content included in their texture packs.
- The author is not responsible for user-generated content.

## License

License: MIT.
