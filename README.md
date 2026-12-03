# Pressed-Flora Solenoid

**Pressed-Flora Solenoid** is an 8-level Victorian botanical glass-conservatory 2D HTML5 Canvas platformer-puzzle game built with zero external dependencies using vanilla HTML, CSS, JavaScript, and synthesized Web Audio.

Traverse brass catwalks and glass ledges, align electromagnetic solenoid coils toward botanical pin-locks, complete timed rhythmic pulse sequences, outmaneuver two-second crumbling glass floor tiles, and survive cycling spore-drift contamination clouds to restore all 8 wings of the conservatory.

---

## Key Features

- **8 Distinct Playable Conservatory Wings** with bespoke palettes, layouts, architectural motifs, and pressed-flora specimens.
- **Responsive 16:9 HTML5 Canvas** with automatic high-DPI scaling that fits cleanly inside the viewport (`1280x720` logical coordinates).
- **Solenoid Alignment & Rhythmic Pulse Activation**: Rotate solenoid arrows to match their connected pin-lock, then strike timed pulses (`E` or mouse click) inside the beat sweet spot. Forgiving timing in Wing 01 scales smoothly in difficulty through Wing 08.
- **Botanical Pin-Lock Mechanisms**: Rotating brass pin tumblers, opening mechanical petals, glowing blossoms, and locked exit gates that open only when every required pin-lock is energized.
- **Two-Second Unstable Glass Tiles**: Stepping on fragile amber glass triggers a 2.0-second crack, shake, and warning countdown before crumbling and updating platform collisions immediately.
- **Cycling Spore-Drift Contamination**: Animated spore clouds transition smoothly through Safe, Warning (`SPORE SURGE`), and Toxic (`TOXIC`) cycles while raising your contamination meter toward 100%.
- **Unrecoverable Conservatory Sump Hazard**: Falling below the conservatory walkways into the thorny acid sump triggers immediate Game Over.
- **8-Level Sequential Progression & `localStorage` Save**: Starts with Wing 01 unlocked; completing each wing unlocks the next and saves unlocked, completed, and current-wing status across browser refreshes, with replay support for any unlocked wing.
- **Complete Menu, Instructions, HUD & Audio**: Play, Level Selection (showing names, descriptions, objectives, and locked/unlocked/completed status), Instructions modal, Reset Progress, Mute & Volume slider, Pause/Resume, Instant Restart (`Restart` / `R`), Win/Lose screens, and a Level 8 Flora Master Victory celebration.

---

## Controls

### Keyboard
- **`A` / `D` or `Left` / `Right`**: Move left / right
- **`W` / `Up` / `Space`**: Jump (with coyote time and jump buffering)
- **`E`**: Align nearby solenoid coil and perform rhythmic pulse beats
- **`1`–`8`**: Quick-load any unlocked Conservatory Wing (`01`–`08`)
- **`P` or `Esc`**: Pause / Resume gameplay (or exit Level Selection / Instructions to Main Menu)
- **`R`**: Instant restart of the active wing
- **`Enter`**: Confirm / start from Main Menu or Ready banner
- **`M`**: Return to Main Menu from Ready or Paused state

### Mouse
- **`Left Click` on a nearby Solenoid**: Align coil direction and trigger rhythmic pulse beats
- **UI & Audio Controls**: Click menu buttons, level cards, **Pause**, **Restart**, **Audio On/Off**, and drag the **Volume slider (`0%–100%`)**

---

## Conservatory Wings (Levels 1–8)

| Wing | Name | Flora Specimen | Key Mechanics & Targets |
| :--- | :--- | :--- | :--- |
| **Wing 01** | Botanical Basics | *Pressed Snowdrop* | Beginner tutorial (`1` solenoid, `1` pin-lock, `1` unstable tile, `1` gentle spore cloud) with step-by-step guides |
| **Wing 02** | Dual-Lane Conservatory | *Maidenhair Frond* | Split upper/lower brass catwalks (`2` solenoids, `2` pin-locks, `3` unstable tiles, `2` spore zones) |
| **Wing 03** | Crumbling Garden | *Crimson Camellia* | Wider platform spans and terraced jumps (`2` solenoids, `2` pin-locks, `4` unstable tiles, `2` spore zones) |
| **Wing 04** | Spore Drift Chamber | *Velvet Slipper Orchid* | Safe sanctuary zones amid `4` cycling spore clouds (`3` solenoids, `2` pin-locks, `2` unstable tiles) |
| **Wing 05** | Rhythm Flower Lab | *Harmonic Bellflower* | Varied 3-, 4-, and 5-beat pulse patterns with brisker timing (`3` solenoids, `3` pin-locks, `3` unstable tiles, `2` spore zones) |
| **Wing 06** | Twin Solenoid Vault | *Copperbell Lotus* | Dual symmetrical vault wings (`4` solenoids across `2` networks, `2` pin-locks, `4` unstable tiles, `3` spore zones) |
| **Wing 07** | Collapsing Glasshouse | *Golden Helianthus* | High-altitude fragile glass ledges and tight pulse timing (`3` solenoids, `3` pin-locks, `6` unstable tiles, `3` spore zones) |
| **Wing 08** | Flora Master Challenge | *Conservatory Crown Rose* | Grand finale uniting every mechanic (`5` solenoids including a 5-beat finale coil, `3` master pin-locks, `5` unstable tiles, `4` spore zones) + special victory sequence |

---

## Project Structure

```text
Flora solenoid/
├── index.html                   # App shell, HUD, Main Menu, Instructions, Wing Select & state overlays
├── style.css                    # Botanical brass & glass conservatory styling and responsive layout
├── game.js                      # Game engine, Canvas renderer, physics, audio synthesis, progression & 8 levels
├── README.md                    # Documentation, controls, level breakdown & local setup instructions
├── assets/
│   └── conservatory-emblem.svg  # Header emblem & favicon
├── sprites/
│   ├── pin-lock.svg             # Botanical pin-lock station sprite
│   ├── pressed-flora.svg        # Pressed-flora herbarium prop sprite
│   └── solenoid-coil.svg        # Solenoid coil sprite
└── audio/
    └── README.md                # Audio directory note (all game SFX synthesized via Web Audio API)
```

---

## Running the Game Locally

Because *Pressed-Flora Solenoid* uses vanilla HTML/CSS/JS with zero build steps or external packages, you can run it in either of two ways:

### Option 1: Local Static Web Server (Recommended)
Serving over HTTP guarantees full `localStorage` persistence and SVG asset loading across all browsers.

Using Python (if installed):
```bash
python -m http.server 8080
```
Then open `http://localhost:8080` in your browser.

Or using Node (`serve` / `npx`):
```bash
npx --yes serve .
```

### Option 2: Open Directly in a Browser
Double-click `index.html` (or open it via `File -> Open File...` in Chrome, Edge, or Firefox). All assets and Web Audio synthesis run directly over `file://` without requiring a backend.
