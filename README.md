<div align="center">

<img src="build/icon.png" alt="Adyber Island Icon" width="84" height="84" />

# Adyber Island

**Dynamic Island Control Center, Quick Launcher, File Shelf & Media HUD for Windows.**

[![Version v1.0.3](https://img.shields.io/badge/Version-v1.0.3-0b0b0e?style=for-the-badge&labelColor=141419&logo=github&logoColor=ffffff)](https://github.com/NaitikGrover/adyber-island/releases)
[![License: ISC](https://img.shields.io/badge/License-ISC-0b0b0e?style=for-the-badge&labelColor=141419&logo=opensourceinitiative&logoColor=ffffff)](LICENSE)
[![Platform: Windows 10/11](https://img.shields.io/badge/Windows-10%20%2F%2011-0b0b0e?style=for-the-badge&labelColor=141419&logo=windows&logoColor=ffffff)](https://github.com/NaitikGrover/adyber-island/releases)
[![Electron 45](https://img.shields.io/badge/Electron-45-0b0b0e?style=for-the-badge&labelColor=141419&logo=electron&logoColor=ffffff)](https://www.electronjs.org/)
[![React 19](https://img.shields.io/badge/React-19-0b0b0e?style=for-the-badge&labelColor=141419&logo=react&logoColor=ffffff)](https://react.dev/)

<br /><br />

<img src="build/banner.jpg" alt="Adyber Island Banner" width="100%" />

</div>

---

## Features

### Notch & Pill Customization
- **Notch or Pill Shape**: Attach flush to the top screen edge with curved ears (**Notch**) or float cleanly below it (**Pill**).
- **Apple Liquid Glass UI**: Frosted translucent surface with `backdrop-filter` blur, saturation boost, and specular edge highlights — alongside **Dark**, **White**, **System**, and custom color themes.
- **Closed Pill Editor**: Drag-and-drop to reorder **Avatar / Eyes**, **Clock / Timer**, **Music Badge**, and **Weather** (`--°` / cloud chip), with per-item toggles.
- **Extended Menu Editor**: Drag-and-drop to reorder tabs and toggle visibility (with **Pin** and **Settings** locked on the right).
- **Smart Auto-Hide**: Automatically tucks into an 8px hover strip during fullscreen apps, chosen processes (e.g. `photoshop.exe`), or idle auto-hide — hover the top edge to reveal anytime.

### Quick Command (`Alt + Shift`)
- **App & Folder Launcher**: Indexes Windows Start Apps (`Get-StartApps`), Registry `App Paths` (Chrome, etc.), Start Menu shortcuts, and user folders with real Windows icons.
- **Math, Units & Colors**: Instant expression evaluation (`12*34`, `15% of 200`), unit conversions (`5 km to miles`), and `#HEX` swatches.
- **Terminal & Web**: Run shell commands with `> ipconfig`, open URLs with persistent **Saved URL** history, or search Google.
- **System Controls**: Shutdown, Restart, Sleep, Sign Out, Lock, Volume/Brightness (`vol 50`, `bright 80`), separate Windows & Island Dark/Light toggles, Empty Recycle Bin, Timer (`timer 10m`), Stopwatch, Quick Note (`note buy milk`), and Clear Clipboard.

### Drag-and-Drop File Shelf
- Drop local files, folders, or **undownloaded browser images** directly onto the closed pill or **File Shelf** tab.
- Drag any item—or **Drag All**—straight out of the Island into Chrome, Explorer, Discord, Figma, or any Windows app.

### Tools & PC Booster
- **Screen Recorder**: Record **Entire Screen**, any **Application Window**, or a **Custom Area** (with optional Mic audio) to `.webm`, automatically saved to `Videos\Adyber Captures` and added to your File Shelf.
- **Snipping Tool & Full Screen**: Capture regions or full displays with an annotation editor and instant folder/clipboard toast.
- **Screen Text (OCR)**: Select any area on screen and copy text via Windows OCR.
- **Color Picker & QR Scanner**: Pick any screen pixel HEX or scan QR codes directly.
- **PC Booster**: Safely clears temp/crash caches, empties the Recycle Bin, flushes DNS, and trims idle background memory without closing open apps.

### Clipboard, Media, Calendar & Notepad
- **Clipboard History**: Searchable history with pinning, wide image previews, relative timestamps, and native drag-and-drop.
- **Media HUD & Lyrics**: Album art, playback controls, seek bar, and synced live lyrics.
- **Calendar, Timer & Stopwatch**: Monthly/yearly calendar, countdown timer ring, and stopwatch.
- **Notepad**: Rich-text formatting, checklists, and a sidebar for managing & renaming multiple saved notes.

---

## Default Keyboard Shortcuts

| Action | Shortcut |
| --- | --- |
| Toggle Island | `Alt + Space` |
| Quick Command | `Alt + Shift` (tap) or `Ctrl + Shift + Space` |
| Open Clipboard | `Ctrl + Shift + V` |
| Write a Note | `Ctrl + Shift + N` |
| Take Snip / Screenshot | `Ctrl + Shift + S` |
| Start Screen Recording | `Ctrl + Shift + R` |
| Color Picker | `Ctrl + Shift + C` |
| Screen Text (OCR) | `Ctrl + Shift + T` |
| QR Scanner | `Ctrl + Shift + Q` |
| Play / Pause Media | `Alt + P` |

All global shortcuts can be customized in **Settings → Hotkeys**.

---

## Installation

1. Download the latest **`Adyber Island Setup X.X.X.exe`** from the [Releases](https://github.com/NaitikGrover/adyber-island/releases) page.
2. Run the installer and complete the first-launch onboarding (Shape, Theme, and Permissions).

---

## Development & Building from Source

### Prerequisites
- **Windows 10 / 11**
- **Node.js 20+** and **npm**

### Commands

```bash
# Install dependencies
npm install

# Run in development mode (Vite + Electron)
npm run dev

# Type-check and build production bundles
npm run build

# Package Windows NSIS installer (.exe) into release/
npm run dist:win
```

---

## Project Structure

```text
adyber-island/
├── build/                 # App icon assets (icon.png)
├── electron/
│   ├── main.ts            # Electron main process, windows, hotkeys, IPC & capture
│   ├── preload.ts         # ContextBridge IPC API
│   └── windows-bridge.ps1 # Native Windows media, telemetry, OCR, apps & icon bridge
├── src/
│   ├── App.tsx            # Island shell, Closed Pill, Media, Clipboard, Tools & Booster
│   ├── CommandPanel.tsx   # Alt+Shift Quick Command launcher
│   ├── FileShelfPanel.tsx # Drag-and-drop File Shelf
│   ├── ScreenRecorderPanel.tsx # Screen/Window/Area recorder picker
│   ├── CalendarTimerPanel.tsx  # Calendar, Timer & Stopwatch
│   ├── NotepadPanel.tsx   # Rich-text multi-note pad
│   ├── SettingsPage.tsx   # Dedicated Settings window
│   ├── OnboardingPage.tsx # First-launch onboarding flow
│   └── index.css          # Theme, Glass UI & component styles
└── themes/                # Bundled JSON themes
```

---

## Contributing

Contributions, bug reports, and feature ideas are welcome!
1. Fork the repository
2. Create a feature branch (`git checkout -b feat/my-feature`)
3. Commit your changes (`git commit -m "feat: add my feature"`)
4. Push to your fork and open a Pull Request

---

## License

Licensed under the [ISC License](LICENSE).
