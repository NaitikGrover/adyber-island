<div align="center">

<img src="build/icon.png" alt="Adyber Island Icon" width="84" height="84" />

# Adyber Island

**Dynamic Island Control Center, Quick Launcher, File Shelf & Media HUD for Windows.**

[![Version v1.0.5](https://img.shields.io/badge/Version-v1.0.5-0b0b0e?style=for-the-badge&labelColor=141419&logo=github&logoColor=ffffff)](https://github.com/NaitikGrover/adyber-island/releases)
[![License: Freeware](https://img.shields.io/badge/License-Freeware-0b0b0e?style=for-the-badge&labelColor=141419&logo=opensourceinitiative&logoColor=ffffff)](LICENSE)
[![Platform: Windows 10/11](https://img.shields.io/badge/Windows-10%20%2F%2011-0b0b0e?style=for-the-badge&labelColor=141419&logo=windows&logoColor=ffffff)](https://github.com/NaitikGrover/adyber-island/releases)
[![Electron 45](https://img.shields.io/badge/Electron-45-0b0b0e?style=for-the-badge&labelColor=141419&logo=electron&logoColor=ffffff)](https://www.electronjs.org/)
[![React 19](https://img.shields.io/badge/React-19-0b0b0e?style=for-the-badge&labelColor=141419&logo=react&logoColor=ffffff)](https://react.dev/)

<br /><br />

<img src="build/banner.jpg" alt="Adyber Island Banner" width="100%" />

</div>

---

## What It Does

<table>
<tr>
<td width="50%">

### Notch, Pill & Liquid Glass
Switch between top-edge **Notch** or floating **Pill** with **Apple Liquid Glass UI**, Dark, White, or custom colors. Drag-and-drop to customize both the **Closed Pill** and **Extended Menu**.

</td>
<td width="50%">

### Quick Command (`Alt + Shift`)
Launch any Windows app, open folders, calculate math (`15% of 200`), convert units (`5 km to miles`), run `> terminal` commands, or trigger power & theme actions.

</td>
</tr>
<tr>
<td width="50%">

### Drag-and-Drop File Shelf
Drop local files, folders, or **browser images** straight onto the notch to hold them across apps—then drag single files or **Drag All** anywhere.

</td>
<td width="50%">

### Screen Recorder & Tools
Record **Screen**, **Window**, or **Custom Area** (with Mic), snip screenshots, extract **OCR Screen Text**, pick **HEX colors**, scan **QR codes**, and run **PC Booster**.

</td>
</tr>
<tr>
<td width="50%">

### Clipboard & Notepad
Searchable clipboard history with pinning, image previews, and drag-and-drop—plus a multi-note rich-text **Notepad** with checklists.

</td>
<td width="50%">

### Media HUD & Timers
Album art, playback & seek controls, live **synced lyrics**, monthly/yearly **Calendar**, countdown **Timer**, and **Stopwatch**.

</td>
</tr>
</table>

---

## Quick Start

1. Download **`Adyber Island Setup 1.0.5.exe`** from [**Releases**](https://github.com/NaitikGrover/adyber-island/releases)
2. Run the installer and pick your **Shape**, **Theme**, and **Permissions** in onboarding
3. Tap **`Alt + Shift`** anytime for Quick Command, or hover the top notch

---

<details>
<summary><b>Keyboard Shortcuts</b> (customizable in Settings → Hotkeys)</summary>

<br />

| Action | Shortcut |
| :--- | :--- |
| Toggle Island | `Alt + Space` |
| Quick Command | `Alt + Shift` or `Ctrl + Shift + Space` |
| Open Clipboard | `Ctrl + Shift + V` |
| Write a Note | `Ctrl + Shift + N` |
| Take Snip / Screenshot | `Ctrl + Shift + S` |
| Start Screen Recording | `Ctrl + Shift + R` |
| Color Picker | `Ctrl + Shift + C` |
| Screen Text (OCR) | `Ctrl + Shift + T` |
| QR Scanner | `Ctrl + Shift + Q` |
| Play / Pause Media | `Alt + P` |

</details>

<details>
<summary><b>Build from Source</b> (Node.js 20+ & Windows 10/11)</summary>

<br />

```bash
npm install
npm run dev       # Vite + Electron dev mode
npm run build     # TypeScript + Vite production bundle
npm run dist:win  # Build Windows NSIS installer into release/
```

</details>

---

<div align="center">

Contributions & bug reports welcome · [Report a Bug](https://github.com/NaitikGrover/adyber-island/issues) · Free to use, no modification or resale ([LICENSE](LICENSE))

</div>
