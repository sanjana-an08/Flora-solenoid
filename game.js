/**
 * Pressed-Flora Solenoid
 * Modular 2D HTML5 Canvas foundation supporting 8 botanical conservatory levels.
 * Full gameplay mechanics (physics, collision, solenoid actuation, lock-picking)
 * are intentionally deferred to subsequent milestones.
 */
(function (global) {
  "use strict";

  /* -------------------------------------------------------------------------
   * 1. Configuration & State Constants
   * ---------------------------------------------------------------------- */
  const GAME_CONFIG = Object.freeze({
    TITLE: "Pressed-Flora Solenoid",
    LOGICAL_WIDTH: 1280,
    LOGICAL_HEIGHT: 720,
    FIXED_DT: 1 / 60,
    MAX_FRAME_DT: 0.1,
    TOTAL_LEVELS: 8,
    STATES: Object.freeze({
      BOOTING: "BOOTING",
      TITLE: "TITLE",
      LEVEL_SELECT: "LEVEL_SELECT",
      WING_PREVIEW: "WING_PREVIEW"
    })
  });

  /* -------------------------------------------------------------------------
   * 2. Asset Manager (Preloads sprites/ and assets/ safely over file:// & http)
   * ---------------------------------------------------------------------- */
  class AssetManager {
    constructor() {
      this.images = new Map();
      this.manifest = [
        { key: "emblem", src: "assets/conservatory-emblem.svg" },
        { key: "solenoid", src: "sprites/solenoid-coil.svg" },
        { key: "pinLock", src: "sprites/pin-lock.svg" },
        { key: "pressedFlora", src: "sprites/pressed-flora.svg" }
      ];
    }

    preloadAll() {
      const loaders = this.manifest.map((entry) => this._loadImage(entry.key, entry.src));
      return Promise.all(loaders);
    }

    _loadImage(key, src) {
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          this.images.set(key, img);
          resolve({ key, ok: true });
        };
        img.onerror = () => {
          // Non-fatal fallback: procedural Canvas vector rendering covers missing sprites.
          resolve({ key, ok: false });
        };
        img.src = src;
      });
    }

    get(key) {
      return this.images.get(key) || null;
    }
  }

  /* -------------------------------------------------------------------------
   * 3. Audio Manager Stub (Ready for audio/ assets + safe Web Audio cues)
   * ---------------------------------------------------------------------- */
  class AudioManager {
    constructor() {
      this.muted = true;
      this.ctx = null;
      this.tracks = Object.freeze({
        chime: "audio/conservatory-chime.ogg",
        solenoid: "audio/solenoid-click.wav",
        tumbler: "audio/pin-tumbler.wav"
      });
    }

    toggleMute() {
      this.muted = !this.muted;
      if (!this.muted) {
        this._ensureContext();
        this.playCue("chime");
      }
      return this.muted;
    }

    _ensureContext() {
      if (!this.ctx && (global.AudioContext || global.webkitAudioContext)) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    }

    playCue(type) {
      if (this.muted) return;
      this._ensureContext();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      const freqMap = {
        chime: 587.33,
        select: 440.0,
        solenoid: 220.0
      };

      osc.type = type === "solenoid" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freqMap[type] || 523.25, now);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  }

  /* -------------------------------------------------------------------------
   * 4. Input Manager (Scaffolded keyboard listener for UI & level switching)
   * ---------------------------------------------------------------------- */
  class InputManager {
    constructor(onAction) {
      this.keysDown = new Set();
      this.onAction = onAction;
      this._handleKeyDown = this._handleKeyDown.bind(this);
      this._handleKeyUp = this._handleKeyUp.bind(this);
    }

    attach() {
      global.addEventListener("keydown", this._handleKeyDown);
      global.addEventListener("keyup", this._handleKeyUp);
    }

    detach() {
      global.removeEventListener("keydown", this._handleKeyDown);
      global.removeEventListener("keyup", this._handleKeyUp);
    }

    _handleKeyDown(event) {
      this.keysDown.add(event.code);

      if (event.code === "Enter") {
        this.onAction("START_OR_CONFIRM");
      } else if (event.code === "Escape" || event.code === "KeyM") {
        this.onAction("TOGGLE_WINGS_OR_TITLE");
      } else if (event.code === "KeyR") {
        this.onAction("REINIT_WING");
      } else if (event.code.startsWith("Digit")) {
        const digit = Number(event.code.replace("Digit", ""));
        if (digit >= 1 && digit <= GAME_CONFIG.TOTAL_LEVELS) {
          this.onAction("SELECT_WING", digit);
        }
      }
    }

    _handleKeyUp(event) {
      this.keysDown.delete(event.code);
    }
  }

  /* -------------------------------------------------------------------------
   * 5. Level Registry (Modular 8-Level Conservatory Wing Definitions)
   * ---------------------------------------------------------------------- */
  function createWingLevels() {
    return [
      {
        id: 1,
        wingCode: "WING 01",
        name: "Atrium of First Sprouts",
        subtitle: "Sunlit glass terraces & starter brass solenoid bridge",
        floraSpecies: "Pressed Snowdrop",
        palette: {
          skyTop: "#0e2820",
          skyBottom: "#1d4a3a",
          sunbeam: "rgba(244, 219, 147, 0.10)",
          glassTint: "rgba(183, 228, 199, 0.20)",
          vineColor: "#40916c",
          flowerHue: "#f4a261"
        },
        spawn: { x: 140, y: 540 },
        exitGate: { x: 1120, y: 470 },
        platforms: [
          { x: 60, y: 600, w: 360, h: 36, material: "planter" },
          { x: 470, y: 550, w: 230, h: 24, material: "glass" },
          { x: 750, y: 500, w: 200, h: 24, material: "brass" },
          { x: 990, y: 550, w: 230, h: 36, material: "planter" }
        ],
        vines: [
          { x: 210, y: 30, length: 210, phase: 0.2, blossoms: 3 },
          { x: 640, y: 20, length: 260, phase: 1.4, blossoms: 4 },
          { x: 980, y: 35, length: 185, phase: 2.3, blossoms: 2 }
        ],
        solenoids: [{ x: 555, y: 514, orientation: "up", stroke: 42, energized: false }],
        pinLocks: [{ x: 1055, y: 492, pins: 1, locked: true }],
        floraProps: [
          { x: 110, y: 562, kind: "bloom", hue: "#e9c46a" },
          { x: 350, y: 562, kind: "pressed", hue: "#f4a261" },
          { x: 850, y: 462, kind: "bloom", hue: "#e76f51" }
        ]
      },
      {
        id: 2,
        wingCode: "WING 02",
        name: "Fernery Coilway",
        subtitle: "Suspended fern walkways & twin spring-return solenoids",
        floraSpecies: "Maidenhair Frond",
        palette: {
          skyTop: "#0a221d",
          skyBottom: "#173d33",
          sunbeam: "rgba(183, 228, 199, 0.11)",
          glassTint: "rgba(149, 213, 178, 0.20)",
          vineColor: "#2d6a4f",
          flowerHue: "#e9c46a"
        },
        spawn: { x: 125, y: 560 },
        exitGate: { x: 1135, y: 290 },
        platforms: [
          { x: 60, y: 620, w: 290, h: 36, material: "planter" },
          { x: 380, y: 530, w: 210, h: 24, material: "glass" },
          { x: 640, y: 440, w: 210, h: 24, material: "brass" },
          { x: 900, y: 370, w: 310, h: 28, material: "glass" }
        ],
        vines: [
          { x: 160, y: 20, length: 240, phase: 0.7, blossoms: 3 },
          { x: 490, y: 25, length: 290, phase: 1.9, blossoms: 4 },
          { x: 830, y: 20, length: 220, phase: 2.8, blossoms: 3 }
        ],
        solenoids: [
          { x: 465, y: 494, orientation: "up", stroke: 46, energized: true },
          { x: 725, y: 404, orientation: "up", stroke: 46, energized: false }
        ],
        pinLocks: [{ x: 1030, y: 312, pins: 2, locked: true }],
        floraProps: [
          { x: 250, y: 582, kind: "bloom", hue: "#95d5b2" },
          { x: 550, y: 492, kind: "pressed", hue: "#e9c46a" },
          { x: 960, y: 332, kind: "bloom", hue: "#f4a261" }
        ]
      },
      {
        id: 3,
        wingCode: "WING 03",
        name: "Herbarium Pin-Vault",
        subtitle: "Pressed-flora specimen frames guarding a dual-tumbler lock",
        floraSpecies: "Crimson Camellia",
        palette: {
          skyTop: "#132226",
          skyBottom: "#24423b",
          sunbeam: "rgba(233, 196, 106, 0.12)",
          glassTint: "rgba(216, 243, 220, 0.18)",
          vineColor: "#52b788",
          flowerHue: "#e76f51"
        },
        spawn: { x: 130, y: 540 },
        exitGate: { x: 1120, y: 520 },
        platforms: [
          { x: 60, y: 600, w: 300, h: 36, material: "brass" },
          { x: 410, y: 470, w: 190, h: 24, material: "glass" },
          { x: 650, y: 380, w: 220, h: 24, material: "glass" },
          { x: 920, y: 600, w: 300, h: 36, material: "planter" }
        ],
        vines: [
          { x: 310, y: 20, length: 200, phase: 0.5, blossoms: 3 },
          { x: 760, y: 15, length: 240, phase: 1.5, blossoms: 5 },
          { x: 1090, y: 25, length: 190, phase: 3.1, blossoms: 2 }
        ],
        solenoids: [{ x: 735, y: 344, orientation: "right", stroke: 40, energized: false }],
        pinLocks: [
          { x: 495, y: 412, pins: 2, locked: true },
          { x: 1015, y: 542, pins: 3, locked: true }
        ],
        floraProps: [
          { x: 190, y: 562, kind: "pressed", hue: "#e76f51" },
          { x: 700, y: 342, kind: "pressed", hue: "#e9c46a" },
          { x: 970, y: 562, kind: "bloom", hue: "#e76f51" }
        ]
      },
      {
        id: 4,
        wingCode: "WING 04",
        name: "Orchid Mezzanine",
        subtitle: "Multi-tier glass catwalks & alternating electromagnetic lifts",
        floraSpecies: "Velvet Slipper Orchid",
        palette: {
          skyTop: "#151f2b",
          skyBottom: "#254441",
          sunbeam: "rgba(244, 162, 97, 0.11)",
          glassTint: "rgba(199, 232, 224, 0.20)",
          vineColor: "#40916c",
          flowerHue: "#f28482"
        },
        spawn: { x: 140, y: 560 },
        exitGate: { x: 1110, y: 230 },
        platforms: [
          { x: 70, y: 620, w: 260, h: 34, material: "planter" },
          { x: 360, y: 540, w: 180, h: 22, material: "brass" },
          { x: 600, y: 450, w: 200, h: 22, material: "glass" },
          { x: 340, y: 340, w: 190, h: 22, material: "glass" },
          { x: 640, y: 270, w: 220, h: 22, material: "brass" },
          { x: 940, y: 310, w: 260, h: 30, material: "planter" }
        ],
        vines: [
          { x: 250, y: 25, length: 225, phase: 1.0, blossoms: 4 },
          { x: 560, y: 18, length: 195, phase: 2.1, blossoms: 3 },
          { x: 890, y: 22, length: 245, phase: 0.4, blossoms: 4 }
        ],
        solenoids: [
          { x: 430, y: 504, orientation: "up", stroke: 44, energized: true },
          { x: 710, y: 234, orientation: "right", stroke: 44, energized: false }
        ],
        pinLocks: [{ x: 1020, y: 252, pins: 3, locked: true }],
        floraProps: [
          { x: 180, y: 582, kind: "bloom", hue: "#f28482" },
          { x: 420, y: 302, kind: "pressed", hue: "#e9c46a" },
          { x: 980, y: 272, kind: "bloom", hue: "#f6bd60" }
        ]
      },
      {
        id: 5,
        wingCode: "WING 05",
        name: "Ivy Pendulum Gallery",
        subtitle: "Vine-draped iron rafters & synchronized pin-lock tumblers",
        floraSpecies: "Silverleaf Ivy",
        palette: {
          skyTop: "#0c1f1c",
          skyBottom: "#1e453e",
          sunbeam: "rgba(216, 243, 220, 0.11)",
          glassTint: "rgba(163, 217, 185, 0.21)",
          vineColor: "#52b788",
          flowerHue: "#f6bd60"
        },
        spawn: { x: 130, y: 350 },
        exitGate: { x: 1120, y: 350 },
        platforms: [
          { x: 60, y: 410, w: 220, h: 28, material: "brass" },
          { x: 340, y: 500, w: 180, h: 22, material: "glass" },
          { x: 570, y: 560, w: 170, h: 22, material: "planter" },
          { x: 790, y: 490, w: 180, h: 22, material: "glass" },
          { x: 1010, y: 430, w: 210, h: 28, material: "brass" }
        ],
        vines: [
          { x: 290, y: 15, length: 300, phase: 0.3, blossoms: 4 },
          { x: 520, y: 15, length: 340, phase: 1.7, blossoms: 5 },
          { x: 750, y: 15, length: 310, phase: 2.9, blossoms: 4 },
          { x: 960, y: 15, length: 260, phase: 0.9, blossoms: 3 }
        ],
        solenoids: [
          { x: 405, y: 464, orientation: "up", stroke: 40, energized: false },
          { x: 860, y: 454, orientation: "up", stroke: 40, energized: true }
        ],
        pinLocks: [
          { x: 635, y: 502, pins: 2, locked: true },
          { x: 1065, y: 372, pins: 3, locked: true }
        ],
        floraProps: [
          { x: 140, y: 372, kind: "pressed", hue: "#95d5b2" },
          { x: 660, y: 522, kind: "bloom", hue: "#f6bd60" }
        ]
      },
      {
        id: 6,
        wingCode: "WING 06",
        name: "Copper-Root Conservatory",
        subtitle: "Sub-floor coil conduits & magnetic latch relays",
        floraSpecies: "Copperbell Lotus",
        palette: {
          skyTop: "#1a1c19",
          skyBottom: "#2f4034",
          sunbeam: "rgba(231, 156, 110, 0.12)",
          glassTint: "rgba(229, 203, 168, 0.18)",
          vineColor: "#4f772d",
          flowerHue: "#e76f51"
        },
        spawn: { x: 120, y: 560 },
        exitGate: { x: 1130, y: 550 },
        platforms: [
          { x: 60, y: 620, w: 240, h: 36, material: "brass" },
          { x: 350, y: 570, w: 200, h: 24, material: "brass" },
          { x: 600, y: 490, w: 190, h: 24, material: "glass" },
          { x: 820, y: 570, w: 180, h: 24, material: "brass" },
          { x: 1030, y: 630, w: 190, h: 36, material: "planter" }
        ],
        vines: [
          { x: 220, y: 20, length: 240, phase: 1.1, blossoms: 3 },
          { x: 690, y: 20, length: 260, phase: 2.2, blossoms: 4 },
          { x: 960, y: 20, length: 230, phase: 0.6, blossoms: 3 }
        ],
        solenoids: [
          { x: 420, y: 534, orientation: "right", stroke: 46, energized: true },
          { x: 675, y: 454, orientation: "up", stroke: 46, energized: false },
          { x: 890, y: 534, orientation: "left", stroke: 46, energized: true }
        ],
        pinLocks: [
          { x: 510, y: 512, pins: 3, locked: true },
          { x: 1090, y: 572, pins: 4, locked: true }
        ],
        floraProps: [
          { x: 190, y: 582, kind: "bloom", hue: "#e76f51" },
          { x: 640, y: 452, kind: "pressed", hue: "#f4a261" },
          { x: 1170, y: 592, kind: "bloom", hue: "#e9c46a" }
        ]
      },
      {
        id: 7,
        wingCode: "WING 07",
        name: "Sun-Dome Rotunda",
        subtitle: "Curved glass ribs, vertical solenoid catapults & 4-pin master lock",
        floraSpecies: "Golden Helianthus",
        palette: {
          skyTop: "#142725",
          skyBottom: "#2a5649",
          sunbeam: "rgba(255, 224, 130, 0.14)",
          glassTint: "rgba(216, 243, 220, 0.22)",
          vineColor: "#52b788",
          flowerHue: "#ffd166"
        },
        spawn: { x: 140, y: 560 },
        exitGate: { x: 640, y: 175 },
        platforms: [
          { x: 80, y: 620, w: 260, h: 34, material: "planter" },
          { x: 940, y: 620, w: 260, h: 34, material: "planter" },
          { x: 370, y: 520, w: 180, h: 22, material: "glass" },
          { x: 730, y: 520, w: 180, h: 22, material: "glass" },
          { x: 520, y: 390, w: 240, h: 22, material: "brass" },
          { x: 510, y: 255, w: 260, h: 26, material: "glass" }
        ],
        vines: [
          { x: 260, y: 30, length: 210, phase: 0.4, blossoms: 3 },
          { x: 640, y: 15, length: 140, phase: 1.6, blossoms: 5 },
          { x: 1020, y: 30, length: 210, phase: 2.7, blossoms: 3 }
        ],
        solenoids: [
          { x: 440, y: 484, orientation: "up", stroke: 48, energized: true },
          { x: 800, y: 484, orientation: "up", stroke: 48, energized: true },
          { x: 620, y: 354, orientation: "up", stroke: 48, energized: false }
        ],
        pinLocks: [{ x: 565, y: 197, pins: 4, locked: true }],
        floraProps: [
          { x: 190, y: 582, kind: "bloom", hue: "#ffd166" },
          { x: 1080, y: 582, kind: "bloom", hue: "#ffd166" },
          { x: 700, y: 217, kind: "pressed", hue: "#f4a261" }
        ]
      },
      {
        id: 8,
        wingCode: "WING 08",
        name: "Grand Pressed-Flora Core",
        subtitle: "Apex clockwork conservatory uniting chained solenoids & master pin-locks",
        floraSpecies: "Conservatory Crown Rose",
        palette: {
          skyTop: "#0e1922",
          skyBottom: "#234b44",
          sunbeam: "rgba(233, 196, 106, 0.15)",
          glassTint: "rgba(216, 243, 220, 0.24)",
          vineColor: "#74c69d",
          flowerHue: "#ef476f"
        },
        spawn: { x: 120, y: 560 },
        exitGate: { x: 1135, y: 210 },
        platforms: [
          { x: 55, y: 620, w: 230, h: 36, material: "brass" },
          { x: 325, y: 540, w: 170, h: 22, material: "glass" },
          { x: 540, y: 460, w: 185, h: 22, material: "brass" },
          { x: 770, y: 380, w: 185, h: 22, material: "glass" },
          { x: 1000, y: 290, w: 225, h: 30, material: "planter" }
        ],
        vines: [
          { x: 190, y: 18, length: 245, phase: 0.2, blossoms: 4 },
          { x: 460, y: 15, length: 270, phase: 1.3, blossoms: 5 },
          { x: 740, y: 15, length: 230, phase: 2.5, blossoms: 4 },
          { x: 960, y: 18, length: 180, phase: 3.4, blossoms: 3 }
        ],
        solenoids: [
          { x: 390, y: 504, orientation: "up", stroke: 46, energized: true },
          { x: 615, y: 424, orientation: "right", stroke: 46, energized: false },
          { x: 840, y: 344, orientation: "up", stroke: 46, energized: true }
        ],
        pinLocks: [
          { x: 465, y: 482, pins: 3, locked: true },
          { x: 690, y: 402, pins: 4, locked: true },
          { x: 1065, y: 232, pins: 5, locked: true }
        ],
        floraProps: [
          { x: 175, y: 582, kind: "pressed", hue: "#ef476f" },
          { x: 580, y: 422, kind: "bloom", hue: "#e9c46a" },
          { x: 1040, y: 252, kind: "bloom", hue: "#ef476f" }
        ]
      }
    ];
  }

  class LevelRegistry {
    constructor() {
      this.levels = createWingLevels();
    }

    getAll() {
      return this.levels;
    }

    getById(id) {
      return this.levels.find((lvl) => lvl.id === id) || this.levels[0];
    }

    validateAll() {
      const validCount = this.levels.length === GAME_CONFIG.TOTAL_LEVELS;
      const allValid = this.levels.every(
        (lvl) =>
          typeof lvl.id === "number" &&
          typeof lvl.name === "string" &&
          Array.isArray(lvl.platforms) &&
          Array.isArray(lvl.solenoids) &&
          Array.isArray(lvl.pinLocks) &&
          lvl.spawn &&
          lvl.exitGate
      );
      return validCount && allValid;
    }
  }

  /* -------------------------------------------------------------------------
   * 6. Canvas Renderer (Botanical Glass Conservatory Rendering Pipeline)
   * ---------------------------------------------------------------------- */
  class ConservatoryRenderer {
    constructor(canvas, assetManager) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.assets = assetManager;
      this.motes = this._createPollenMotes(42);
      this.resize();
    }

    _createPollenMotes(count) {
      const motes = [];
      for (let i = 0; i < count; i += 1) {
        motes.push({
          x: (i * 197) % GAME_CONFIG.LOGICAL_WIDTH,
          y: (i * 113) % GAME_CONFIG.LOGICAL_HEIGHT,
          radius: 1.2 + (i % 3) * 0.85,
          speedY: -7 - (i % 5) * 3.5,
          driftPhase: i * 0.65
        });
      }
      return motes;
    }

    resize() {
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const targetW = Math.round(GAME_CONFIG.LOGICAL_WIDTH * dpr);
      const targetH = Math.round(GAME_CONFIG.LOGICAL_HEIGHT * dpr);

      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    updateMotes(dt) {
      for (const mote of this.motes) {
        mote.y += mote.speedY * dt;
        mote.x += Math.sin(mote.driftPhase + mote.y * 0.02) * 8 * dt;
        if (mote.y < -10) {
          mote.y = GAME_CONFIG.LOGICAL_HEIGHT + 10;
        }
      }
    }

    render(level, elapsed, appState) {
      const ctx = this.ctx;
      const W = GAME_CONFIG.LOGICAL_WIDTH;
      const H = GAME_CONFIG.LOGICAL_HEIGHT;

      ctx.clearRect(0, 0, W, H);

      this._drawConservatoryBackdrop(ctx, level, W, H, elapsed);
      this._drawGlassArches(ctx, level, W, H);
      this._drawSunbeams(ctx, level, W, H, elapsed);
      this._drawDistantFloraSilhouettes(ctx, W, H);
      this._drawVines(ctx, level.vines, level.palette.vineColor, elapsed);
      this._drawPlatforms(ctx, level.platforms, level.palette.glassTint);
      this._drawFloraProps(ctx, level.floraProps, elapsed);
      this._drawSolenoids(ctx, level.solenoids, elapsed);
      this._drawPinLocks(ctx, level.pinLocks, elapsed);
      this._drawExitArch(ctx, level.exitGate, elapsed);
      this._drawSpawnSpecimenMarker(ctx, level.spawn, elapsed, appState);
      this._drawPollenMotes(ctx, elapsed);
      this._drawBrassViewportTrim(ctx, W, H);
    }

    _drawConservatoryBackdrop(ctx, level, W, H) {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, level.palette.skyTop);
      grad.addColorStop(1, level.palette.skyBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    _drawGlassArches(ctx, level, W, H) {
      ctx.save();
      const bayWidth = 256;
      const archTop = 76;

      for (let x = 0; x < W; x += bayWidth) {
        const cx = x + bayWidth * 0.5;
        // Frosted glass panel tint
        ctx.fillStyle = level.palette.glassTint;
        ctx.beginPath();
        ctx.moveTo(x + 12, H);
        ctx.lineTo(x + 12, archTop + 80);
        ctx.arc(cx, archTop + 80, bayWidth * 0.5 - 12, Math.PI, 0, false);
        ctx.lineTo(x + bayWidth - 12, H);
        ctx.closePath();
        ctx.fill();

        // Ironwork & brass ribs
        ctx.strokeStyle = "rgba(212, 163, 89, 0.30)";
        ctx.lineWidth = 3;
        ctx.stroke();

        // Horizontal mullion bars
        ctx.strokeStyle = "rgba(183, 228, 199, 0.14)";
        ctx.lineWidth = 1.5;
        for (let y = 210; y <= 570; y += 120) {
          ctx.beginPath();
          ctx.moveTo(x + 14, y);
          ctx.lineTo(x + bayWidth - 14, y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawSunbeams(ctx, level, W, H, elapsed) {
      ctx.save();
      ctx.fillStyle = level.palette.sunbeam;
      const sway = Math.sin(elapsed * 0.35) * 18;

      for (let i = 0; i < 3; i += 1) {
        const baseX = 180 + i * 380 + sway;
        ctx.beginPath();
        ctx.moveTo(baseX, 0);
        ctx.lineTo(baseX + 125, 0);
        ctx.lineTo(baseX + 310, H);
        ctx.lineTo(baseX + 135, H);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    _drawDistantFloraSilhouettes(ctx, W, H) {
      ctx.save();
      ctx.fillStyle = "rgba(11, 33, 25, 0.45)";
      for (let x = 40; x < W; x += 180) {
        ctx.beginPath();
        ctx.ellipse(x + 40, H - 18, 85, 65, -0.2, Math.PI, 0);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawVines(ctx, vines, vineColor, elapsed) {
      ctx.save();
      for (const vine of vines) {
        const sway = Math.sin(elapsed * 1.4 + vine.phase) * 14;
        const endX = vine.x + sway;
        const endY = vine.y + vine.length;

        ctx.strokeStyle = vineColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(vine.x, vine.y);
        ctx.quadraticCurveTo(vine.x + sway * 0.45, vine.y + vine.length * 0.55, endX, endY);
        ctx.stroke();

        // Leaves along vine
        const segments = 6;
        for (let i = 1; i <= segments; i += 1) {
          const t = i / (segments + 1);
          const lx = vine.x + sway * t * t;
          const ly = vine.y + vine.length * t;
          const side = i % 2 === 0 ? 1 : -1;

          ctx.fillStyle = "#74c69d";
          ctx.beginPath();
          ctx.ellipse(lx + side * 8, ly, 8, 4, side * 0.5, 0, Math.PI * 2);
          ctx.fill();

          if (i <= vine.blossoms) {
            ctx.fillStyle = "#f4a261";
            ctx.beginPath();
            ctx.arc(lx - side * 5, ly + 2, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }

    _drawPlatforms(ctx, platforms, glassTint) {
      ctx.save();
      for (const p of platforms) {
        if (p.material === "glass") {
          ctx.fillStyle = glassTint;
          ctx.fillRect(p.x, p.y, p.w, p.h);
          ctx.strokeStyle = "#b7e4c7";
          ctx.lineWidth = 2;
          ctx.strokeRect(p.x, p.y, p.w, p.h);

          // Diagonal glass specular sheen
          ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(p.x + 12, p.y + 4);
          ctx.lineTo(p.x + 36, p.y + p.h - 4);
          ctx.stroke();
        } else if (p.material === "brass") {
          const brassGrad = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
          brassGrad.addColorStop(0, "#d4a359");
          brassGrad.addColorStop(1, "#7c5321");
          ctx.fillStyle = brassGrad;
          ctx.fillRect(p.x, p.y, p.w, p.h);
          ctx.strokeStyle = "#f3d27d";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(p.x, p.y, p.w, p.h);
        } else {
          // Botanical planter bed
          ctx.fillStyle = "#2b3d35";
          ctx.fillRect(p.x, p.y, p.w, p.h);
          ctx.fillStyle = "#52b788";
          ctx.fillRect(p.x, p.y, p.w, 6);
          ctx.strokeStyle = "#cfa255";
          ctx.lineWidth = 2;
          ctx.strokeRect(p.x, p.y, p.w, p.h);
        }
      }
      ctx.restore();
    }

    _drawFloraProps(ctx, props, elapsed) {
      const sprite = this.assets.get("pressedFlora");
      ctx.save();
      for (const prop of props) {
        if (prop.kind === "pressed" && sprite) {
          ctx.drawImage(sprite, prop.x - 22, prop.y - 26, 44, 44);
        } else {
          // Procedural conservatory blossom
          const sway = Math.sin(elapsed * 1.8 + prop.x * 0.03) * 2.5;
          ctx.strokeStyle = "#52b788";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(prop.x, prop.y + 20);
          ctx.quadraticCurveTo(prop.x + sway, prop.y + 5, prop.x + sway, prop.y - 8);
          ctx.stroke();

          ctx.fillStyle = prop.hue;
          for (let a = 0; a < 5; a += 1) {
            const angle = (a / 5) * Math.PI * 2 + elapsed * 0.25;
            const px = prop.x + sway + Math.cos(angle) * 6;
            const py = prop.y - 10 + Math.sin(angle) * 6;
            ctx.beginPath();
            ctx.arc(px, py, 4.2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = "#fff3b0";
          ctx.beginPath();
          ctx.arc(prop.x + sway, prop.y - 10, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    _drawSolenoids(ctx, solenoids, elapsed) {
      const sprite = this.assets.get("solenoid");
      ctx.save();
      for (const sol of solenoids) {
        const pulse = sol.energized ? 0.55 + Math.sin(elapsed * 5) * 0.35 : 0.15;

        if (sol.energized) {
          ctx.fillStyle = `rgba(231, 111, 81, ${pulse * 0.32})`;
          ctx.beginPath();
          ctx.arc(sol.x + 24, sol.y + 16, 36, 0, Math.PI * 2);
          ctx.fill();
        }

        if (sprite) {
          ctx.drawImage(sprite, sol.x - 10, sol.y - 8, 68, 46);
        } else {
          ctx.fillStyle = "#243a33";
          ctx.strokeStyle = "#d4a359";
          ctx.lineWidth = 2;
          ctx.fillRect(sol.x, sol.y, 48, 30);
          ctx.strokeRect(sol.x, sol.y, 48, 30);

          ctx.fillStyle = "#c96f3b";
          for (let i = 0; i < 4; i += 1) {
            ctx.fillRect(sol.x + 6 + i * 9, sol.y + 4, 6, 22);
          }
        }
      }
      ctx.restore();
    }

    _drawPinLocks(ctx, pinLocks, elapsed) {
      const sprite = this.assets.get("pinLock");
      ctx.save();
      for (const lock of pinLocks) {
        if (sprite) {
          ctx.drawImage(sprite, lock.x, lock.y, 46, 58);
        } else {
          ctx.fillStyle = "#2b3d37";
          ctx.strokeStyle = "#d4a359";
          ctx.lineWidth = 2;
          ctx.fillRect(lock.x, lock.y, 40, 56);
          ctx.strokeRect(lock.x, lock.y, 40, 56);
        }

        // Tumbler pin count badge
        ctx.fillStyle = "rgba(13, 30, 24, 0.9)";
        ctx.strokeStyle = "#e9c46a";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(lock.x - 4, lock.y - 18, 54, 16, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#e9c46a";
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(`${lock.pins}-PIN`, lock.x + 23, lock.y - 6);

        // Subtle shimmer on lock shear line
        const alpha = 0.35 + Math.sin(elapsed * 2.6 + lock.x) * 0.2;
        ctx.fillStyle = `rgba(142, 202, 230, ${alpha})`;
        ctx.fillRect(lock.x + 8, lock.y + 30, 30, 2);
      }
      ctx.restore();
    }

    _drawExitArch(ctx, exitGate, elapsed) {
      ctx.save();
      const glow = 0.25 + Math.sin(elapsed * 2.2) * 0.1;
      ctx.fillStyle = `rgba(183, 228, 199, ${glow})`;
      ctx.beginPath();
      ctx.arc(exitGate.x, exitGate.y + 30, 42, Math.PI, 0);
      ctx.lineTo(exitGate.x + 42, exitGate.y + 80);
      ctx.lineTo(exitGate.x - 42, exitGate.y + 80);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#e9c46a";
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = "#d8f3dc";
      ctx.font = "600 11px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText("EXIT", exitGate.x, exitGate.y - 18);
      ctx.restore();
    }

    _drawSpawnSpecimenMarker(ctx, spawn, elapsed, appState) {
      ctx.save();
      const bob = Math.sin(elapsed * 2.5) * 4;
      const cx = spawn.x;
      const cy = spawn.y + bob;

      // Placeholder botanical automaton / pressed-flora avatar marker (no gameplay physics yet)
      ctx.fillStyle = "rgba(82, 183, 136, 0.22)";
      ctx.beginPath();
      ctx.arc(cx, cy + 20, 24, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#1b4332";
      ctx.strokeStyle = "#e9c46a";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(cx - 14, cy, 28, 40, 8);
      ctx.fill();
      ctx.stroke();

      // Glowing glass core inside placeholder specimen
      ctx.fillStyle = "#b7e4c7";
      ctx.beginPath();
      ctx.arc(cx, cy + 16, 6, 0, Math.PI * 2);
      ctx.fill();

      if (appState === GAME_CONFIG.STATES.WING_PREVIEW) {
        ctx.fillStyle = "rgba(237, 247, 241, 0.85)";
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText("SPAWN", cx, cy - 10);
      }
      ctx.restore();
    }

    _drawPollenMotes(ctx) {
      ctx.save();
      ctx.fillStyle = "rgba(244, 219, 147, 0.55)";
      for (const mote of this.motes) {
        ctx.beginPath();
        ctx.arc(mote.x, mote.y, mote.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawBrassViewportTrim(ctx, W, H) {
      ctx.save();
      ctx.strokeStyle = "rgba(233, 196, 106, 0.35)";
      ctx.lineWidth = 2;
      ctx.strokeRect(8, 8, W - 16, H - 16);
      ctx.restore();
    }
  }

  /* -------------------------------------------------------------------------
   * 7. Game Engine & UI Coordinator
   * ---------------------------------------------------------------------- */
  class GameEngine {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.statusBadge = document.getElementById("status-badge");
      this.fpsReadout = document.getElementById("fps-readout");
      this.overlayTitle = document.getElementById("overlay-title");
      this.overlayWings = document.getElementById("overlay-wings");
      this.wingGrid = document.getElementById("wing-grid");
      this.hudBar = document.getElementById("hud-bar");
      this.hudWingCode = document.getElementById("hud-wing-code");
      this.hudWingName = document.getElementById("hud-wing-name");
      this.hudSolenoids = document.getElementById("hud-solenoids");
      this.hudPinLocks = document.getElementById("hud-pinlocks");
      this.btnAudio = document.getElementById("btn-audio");

      this.assets = new AssetManager();
      this.audio = new AudioManager();
      this.levels = new LevelRegistry();
      this.renderer = new ConservatoryRenderer(this.canvas, this.assets);
      this.input = new InputManager(this._handleInputAction.bind(this));

      this.state = GAME_CONFIG.STATES.BOOTING;
      this.activeLevelId = 1;
      this.elapsed = 0;
      this.accumulator = 0;
      this.lastTimestamp = 0;
      this.fpsFrames = 0;
      this.fpsTimer = 0;
      this.rafId = null;
    }

    async init() {
      this._setStatus("Loading Assets");
      await this.assets.preloadAll();

      if (!this.levels.validateAll()) {
        this._setStatus("Level Schema Error");
        return;
      }

      this._buildWingSelectorCards();
      this._bindUIEvents();
      this.input.attach();
      global.addEventListener("resize", () => this.renderer.resize());

      this.setState(GAME_CONFIG.STATES.TITLE);
      this._startLoop();
    }

    _bindUIEvents() {
      document.getElementById("btn-enter-conservatory").addEventListener("click", () => {
        this.loadWing(1);
      });

      document.getElementById("btn-open-wing-select").addEventListener("click", () => {
        this.setState(GAME_CONFIG.STATES.LEVEL_SELECT);
      });

      document.getElementById("btn-wings").addEventListener("click", () => {
        if (this.state === GAME_CONFIG.STATES.LEVEL_SELECT) {
          this.setState(GAME_CONFIG.STATES.WING_PREVIEW);
        } else {
          this.setState(GAME_CONFIG.STATES.LEVEL_SELECT);
        }
      });

      document.getElementById("btn-close-wings").addEventListener("click", () => {
        this.setState(GAME_CONFIG.STATES.WING_PREVIEW);
      });

      this.btnAudio.addEventListener("click", () => {
        const muted = this.audio.toggleMute();
        this.btnAudio.textContent = muted ? "Audio: Muted" : "Audio: On";
        this.btnAudio.setAttribute("aria-pressed", String(!muted));
      });
    }

    _buildWingSelectorCards() {
      this.wingGrid.innerHTML = "";
      for (const level of this.levels.getAll()) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "wing-card";
        card.dataset.levelId = String(level.id);
        card.innerHTML = `
          <span class="wing-card-code">${level.wingCode} &middot; ${level.floraSpecies}</span>
          <span class="wing-card-name">${level.name}</span>
          <span class="wing-card-meta">${level.solenoids.length} Solenoid(s) &middot; ${level.pinLocks.length} Pin-Lock(s)</span>
        `;
        card.addEventListener("click", () => this.loadWing(level.id));
        this.wingGrid.appendChild(card);
      }
      this._highlightActiveWingCard();
    }

    _highlightActiveWingCard() {
      const cards = this.wingGrid.querySelectorAll(".wing-card");
      cards.forEach((card) => {
        card.classList.toggle("is-active", Number(card.dataset.levelId) === this.activeLevelId);
      });
    }

    _handleInputAction(action, payload) {
      if (action === "START_OR_CONFIRM") {
        if (this.state === GAME_CONFIG.STATES.TITLE) {
          this.loadWing(this.activeLevelId);
        }
      } else if (action === "TOGGLE_WINGS_OR_TITLE") {
        if (this.state === GAME_CONFIG.STATES.LEVEL_SELECT) {
          this.setState(GAME_CONFIG.STATES.WING_PREVIEW);
        } else if (this.state === GAME_CONFIG.STATES.WING_PREVIEW) {
          this.setState(GAME_CONFIG.STATES.TITLE);
        }
      } else if (action === "REINIT_WING") {
        this.loadWing(this.activeLevelId);
      } else if (action === "SELECT_WING" && typeof payload === "number") {
        this.loadWing(payload);
      }
    }

    loadWing(levelId) {
      const level = this.levels.getById(levelId);
      this.activeLevelId = level.id;
      this.audio.playCue("select");

      this.hudWingCode.textContent = level.wingCode;
      this.hudWingName.textContent = `${level.name} — ${level.floraSpecies}`;
      this.hudSolenoids.textContent = `Solenoids: ${level.solenoids.length}`;
      this.hudPinLocks.textContent = `Pin-Locks: ${level.pinLocks.length}`;

      this._highlightActiveWingCard();
      this.setState(GAME_CONFIG.STATES.WING_PREVIEW);
    }

    setState(nextState) {
      this.state = nextState;

      this.overlayTitle.classList.toggle("is-hidden", nextState !== GAME_CONFIG.STATES.TITLE);
      this.overlayWings.classList.toggle("is-hidden", nextState !== GAME_CONFIG.STATES.LEVEL_SELECT);
      this.hudBar.classList.toggle("is-hidden", nextState !== GAME_CONFIG.STATES.WING_PREVIEW);

      const statusLabels = {
        [GAME_CONFIG.STATES.BOOTING]: "Initializing",
        [GAME_CONFIG.STATES.TITLE]: "Title Ready",
        [GAME_CONFIG.STATES.LEVEL_SELECT]: "8-Wing Index",
        [GAME_CONFIG.STATES.WING_PREVIEW]: `Wing 0${this.activeLevelId} Initialized`
      };
      this._setStatus(statusLabels[nextState] || "Ready");
    }

    _setStatus(text) {
      this.statusBadge.textContent = text;
    }

    _startLoop() {
      const tick = (timestamp) => {
        if (!this.lastTimestamp) {
          this.lastTimestamp = timestamp;
        }
        const rawDt = Math.min((timestamp - this.lastTimestamp) / 1000, GAME_CONFIG.MAX_FRAME_DT);
        this.lastTimestamp = timestamp;

        this.accumulator += rawDt;
        while (this.accumulator >= GAME_CONFIG.FIXED_DT) {
          this._fixedUpdate(GAME_CONFIG.FIXED_DT);
          this.accumulator -= GAME_CONFIG.FIXED_DT;
        }

        const activeLevel = this.levels.getById(this.activeLevelId);
        this.renderer.render(activeLevel, this.elapsed, this.state);

        this._updateFps(rawDt);
        this.rafId = global.requestAnimationFrame(tick);
      };

      this.rafId = global.requestAnimationFrame(tick);
    }

    _fixedUpdate(dt) {
      this.elapsed += dt;
      this.renderer.updateMotes(dt);
    }

    _updateFps(dt) {
      this.fpsFrames += 1;
      this.fpsTimer += dt;
      if (this.fpsTimer >= 0.5) {
        const fps = Math.round(this.fpsFrames / this.fpsTimer);
        this.fpsReadout.textContent = `FPS: ${fps}`;
        this.fpsFrames = 0;
        this.fpsTimer = 0;
      }
    }
  }

  /* -------------------------------------------------------------------------
   * 8. Bootstrap on DOMContentLoaded
   * ---------------------------------------------------------------------- */
  global.addEventListener("DOMContentLoaded", () => {
    const engine = new GameEngine();
    global.PressedFloraSolenoid = {
      engine,
      config: GAME_CONFIG
    };
    engine.init();
  });
})(window);
