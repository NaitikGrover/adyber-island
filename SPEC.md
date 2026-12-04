# Adyber Island — Windows Dynamic Island Specification

## Main Home Screen
- Dedicated main home screen / dashboard hub (details being finalized).

## Core Shell & Modes
- **Top-Center Pill:** Frameless, transparent, always-on-top Windows overlay pinned at top-center (hidden from taskbar and Alt+Tab).
- **Two Primary Modes:**
  - **Closed Mode:** Compact Dynamic Island pill with glanceable live indicators.
  - **Open Mode:** Expanded brief/detailed card view.
- **Trigger Setting:** User-configurable in Settings to expand **on hover** or **on click**.
- **Header:** Displays current **time, date, and year** at the top.
- **Full Customization:** Themes, layouts, visible modules, trigger behavior, and eye personalities configurable by the user.

## Animated Eye
- Purely visual animated eye (no camera or screen-reading access) that reacts to cursor movement and system/AI states.
- **Expressive Eye Moods:** Happy, Normal, Angry, and activity-reactive styles.

## Right-Side & System Indicators
- **Connection Status Indicator:** Right-side indicator showing whether a target device/service is connected.
- **Adaptive Battery Indicator:**
  - Shows live battery percentage and charging status on laptops.
  - On desktop PCs (no battery), configurable to show **100% / AC**, swap to another metric (e.g., CPU/RAM/network), or hide.
- **Weather Widget:** Current temperature and conditions.
- **Volume HUD & Controls:** Pops up on volume up/down/mute changes and allows direct volume adjustment when expanded.
- **PC Health & System Diagnostics:** Real-time monitoring of **CPU**, **GPU**, **RAM** utilization, and live **internet/network speed** (upload/download).

## Productivity & Utilities
- **Timer & Stopwatch:** Running countdown timer and stopwatch visible in closed/open modes.
- **Focus Mode:** Configurable focus timer that triggers a pop-up alert when time is up.
- **Quick Calendar:** Built-in calendar view directly inside the expanded island.
- **Advanced Clipboard:** Clipboard history manager with pinning and quick-paste support.
- **Screen Capture:** Built-in options to take **screenshots** and start/stop **screen recordings**.
- **System-Wide Voice Typing:** Configurable global hotkey (e.g., `Fn`, `Alt`, `Shift` combinations) to dictate speech, transcribe it to text, and automatically paste/insert it at the active cursor position.

## Media Player (Detailed Tab)
- **Left:** Album/cover art, **Previous/Rewind**, **Play/Pause**, and **Next/Forward** controls.
- **Right:** Live/synced **lyrics** panel (plus weather/secondary widgets).
- **Status Ticker:** Shows active music playback in closed/activity state.

## AI Agent Integration
- Live status updates from AI tools (e.g., Claude): *working → editing → done*.
- Interactive **Approval Requests** rendered in the island (Approve / Reject actions when an AI agent requests permission).

## Notifications & Devices
- **App Notifications:** Surfaces incoming messages/alerts from apps such as **WhatsApp**.
- **Device Connection Pop-ups:** Alerts when peripherals/devices connect or disconnect.
- **Connected Devices Tab:** Dedicated tab showing connected peripherals (e.g., earphones) with **battery percentage**, **charging status**, and per-device **customization modes**.

## Plugins & Drag-and-Drop
- **Plugins System:** Connect external apps and cloud services (e.g., **Google Drive**).
- **Direct Drag-and-Drop:** Drag files from Windows directly onto the Dynamic Island to upload straight into connected plugins like Google Drive.
