# Adyber Island

A Dynamic Island Control Center, Quick Launcher, File Shelf, Screen Recorder, Media HUD, and Productivity Notch for Windows.

## Features
- **Notch & Pill Modes**: Top-attached Notch or floating Pill with **Apple Liquid Glass UI**, Dark, White, System, and custom color themes.
- **Closed Pill & Extended Menu Customization**: Drag-and-drop reordering for Closed Pill widgets (Avatar, Clock/Timer, Weather, Music) and Extended Menu tabs, with per-item toggles.
- **Quick Command (`Alt+Shift`)**: Launch installed Windows & Store apps with icons, open folders/recent files, evaluate math & unit conversions, run terminal commands (`> cmd`), save URL history, and execute system/power actions.
- **Drag-and-Drop File Shelf**: Drop local files or browser images onto the closed pill or shelf and drag them out into any Windows app.
- **Clipboard History**: Searchable history with pinning, image previews, relative timestamps, and native drag-and-drop.
- **Tools & PC Booster**: Screen Recorder (Screen, Window, or Custom Area), Snipping Tool, Full Screen capture, Screen Text (OCR), Color Picker, QR Scanner, and safe PC Booster (temp/cache cleanup, Recycle Bin, DNS flush, idle RAM trim).
- **Media, Calendar, Timer & Notepad**: Live media controls & synced lyrics, calendar with countdown timer & stopwatch, and rich-text Notepad with sidebar notes & checklists.

## Default Global Shortcuts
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

## Development

```bash
npm install
npm run dev
```

## Build Windows Installer

```bash
npm run dist:win
```

The NSIS installer `.exe` is output to `release/`.

## License
[ISC](LICENSE)
