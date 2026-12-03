/**
 * Pressed-Flora Solenoid
 * Modular 2D HTML5 Canvas foundation supporting 8 botanical conservatory wings.
 * Renders the conservatory architecture, flora, metal/glass platforms,
 * solenoid machines, pin-lock stations, and HUD telemetry with responsive scaling.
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
    ASPECT_RATIO: 16 / 9,
    FIXED_DT: 1 / 60,
    MAX_FRAME_DT: 0.1,
    TOTAL_LEVELS: 8,
    STATES: Object.freeze({
      LOADING: "LOADING",
      MAIN_MENU: "MAIN_MENU",
      INSTRUCTIONS: "INSTRUCTIONS",
      LEVEL_SELECTION: "LEVEL_SELECTION",
      READY: "READY",
      PLAYING: "PLAYING",
      PAUSED: "PAUSED",
      LEVEL_COMPLETE: "LEVEL_COMPLETE",
      GAME_OVER: "GAME_OVER"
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
      return Promise.all(this.manifest.map((entry) => this._loadImage(entry.key, entry.src)));
    }

    _loadImage(key, src) {
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          this.images.set(key, img);
          resolve({ key, ok: true });
        };
        img.onerror = () => resolve({ key, ok: false });
        img.src = src;
      });
    }

    get(key) {
      return this.images.get(key) || null;
    }
  }

  /* -------------------------------------------------------------------------
   * 3. Audio Manager (Lightweight Synthesized Cues + Mute & Volume Control)
   * ---------------------------------------------------------------------- */
  class AudioManager {
    constructor(storageKey = "pressed_flora_solenoid_audio_v1") {
      this.storageKey = storageKey;
      this.muted = false;
      this.volume = 0.7;
      this.ctx = null;
      this.masterGain = null;
      this.tracks = Object.freeze({
        chime: "audio/conservatory-chime.ogg",
        solenoid: "audio/solenoid-click.wav",
        tumbler: "audio/pin-tumbler.wav"
      });
      this._loadSettings();
    }

    _loadSettings() {
      try {
        const raw = global.localStorage ? global.localStorage.getItem(this.storageKey) : null;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            if (typeof parsed.muted === "boolean") this.muted = parsed.muted;
            if (typeof parsed.volume === "number" && Number.isFinite(parsed.volume)) {
              this.volume = Math.max(0, Math.min(1, parsed.volume));
            }
          }
        }
      } catch (_err) {
        // Fallback cleanly if storage is restricted
      }
    }

    _saveSettings() {
      try {
        if (global.localStorage) {
          global.localStorage.setItem(
            this.storageKey,
            JSON.stringify({ muted: this.muted, volume: this.volume })
          );
        }
      } catch (_err) {
        // Ignore storage errors cleanly
      }
    }

    getVolumePercent() {
      return Math.round(this.volume * 100);
    }

    setVolume(normalizedVol) {
      const clamped = Math.max(0, Math.min(1, Number(normalizedVol) || 0));
      this.volume = clamped;
      if (clamped === 0) {
        this.muted = true;
      } else if (this.muted) {
        this.muted = false;
      }
      this._syncMasterGain();
      this._saveSettings();
      return this.volume;
    }

    toggleMute() {
      this.muted = !this.muted;
      if (!this.muted && this.volume === 0) {
        this.volume = 0.7;
      }
      this._syncMasterGain();
      this._saveSettings();
      if (!this.muted) {
        this._ensureContext();
        this.playCue("select");
      }
      return this.muted;
    }

    _syncMasterGain() {
      if (this.masterGain && this.ctx) {
        const target = this.muted ? 0 : this.volume;
        this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
      }
    }

    _ensureContext() {
      if (!this.ctx && (global.AudioContext || global.webkitAudioContext)) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    }

    _tone({ freq, endFreq = null, type = "sine", duration = 0.16, gain = 0.09, delay = 0 }) {
      if (!this.ctx || !this.masterGain) return;
      const start = this.ctx.currentTime + delay;
      const stop = start + duration;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(40, freq), start);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), stop);
      }

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(gain, start + Math.min(0.018, duration * 0.25));
      env.gain.exponentialRampToValueAtTime(0.0001, stop);

      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(start);
      osc.stop(stop + 0.015);
    }

    playCue(type, options = {}) {
      if (this.muted || this.volume <= 0) return;
      this._ensureContext();
      if (!this.ctx) return;

      switch (type) {
        case "step":
          this._tone({
            freq: options.parity ? 168 : 148,
            endFreq: 92,
            type: "triangle",
            duration: 0.055,
            gain: 0.045
          });
          break;
        case "land":
          this._tone({ freq: 185, endFreq: 86, type: "triangle", duration: 0.11, gain: 0.075 });
          break;
        case "jump":
          this._tone({ freq: 340, endFreq: 620, type: "sine", duration: 0.16, gain: 0.08 });
          this._tone({ freq: 520, endFreq: 780, type: "triangle", duration: 0.1, gain: 0.035 });
          break;
        case "aligned":
          this._tone({ freq: 659.25, endFreq: 987.77, type: "sine", duration: 0.18, gain: 0.085 });
          this._tone({ freq: 987.77, type: "triangle", duration: 0.14, gain: 0.04, delay: 0.07 });
          break;
        case "misaligned":
          this._tone({ freq: 215, endFreq: 145, type: "triangle", duration: 0.13, gain: 0.075 });
          break;
        case "pulseStart":
          this._tone({ freq: 523.25, type: "sine", duration: 0.12, gain: 0.065 });
          break;
        case "pulseBeat": {
          const step = Math.max(0, (options.step || 1) - 1);
          const root = 523.25 * Math.pow(1.12246, step);
          this._tone({ freq: root, type: "sine", duration: 0.17, gain: 0.095 });
          this._tone({ freq: root * 1.5, type: "triangle", duration: 0.12, gain: 0.035 });
          break;
        }
        case "pulseMiss":
          this._tone({ freq: 235, endFreq: 128, type: "sawtooth", duration: 0.18, gain: 0.055 });
          break;
        case "solenoid":
          this._tone({ freq: 220, endFreq: 277.18, type: "triangle", duration: 0.28, gain: 0.09 });
          this._tone({ freq: 554.37, type: "sine", duration: 0.25, gain: 0.065, delay: 0.04 });
          this._tone({ freq: 880, type: "sine", duration: 0.26, gain: 0.05, delay: 0.09 });
          break;
        case "tumbler":
          this._tone({ freq: 783.99, type: "triangle", duration: 0.12, gain: 0.08 });
          this._tone({ freq: 1046.5, type: "sine", duration: 0.26, gain: 0.085, delay: 0.065 });
          this._tone({ freq: 1318.5, type: "sine", duration: 0.28, gain: 0.045, delay: 0.12 });
          break;
        case "crack":
          this._tone({ freq: 940, endFreq: 390, type: "triangle", duration: 0.1, gain: 0.085 });
          this._tone({ freq: 620, endFreq: 260, type: "sine", duration: 0.08, gain: 0.04, delay: 0.03 });
          break;
        case "crumble":
          this._tone({ freq: 220, endFreq: 78, type: "triangle", duration: 0.24, gain: 0.1 });
          this._tone({ freq: 165, endFreq: 68, type: "sawtooth", duration: 0.22, gain: 0.045, delay: 0.05 });
          break;
        case "sporeWarn":
          this._tone({ freq: 392.0, type: "sine", duration: 0.14, gain: 0.07 });
          this._tone({ freq: 493.88, type: "sine", duration: 0.16, gain: 0.065, delay: 0.11 });
          break;
        case "sporeTick":
          this._tone({ freq: 311.13, endFreq: 261.63, type: "triangle", duration: 0.1, gain: 0.055 });
          break;
        case "alarm":
          this._tone({ freq: 196, endFreq: 130.81, type: "sawtooth", duration: 0.34, gain: 0.08 });
          this._tone({ freq: 146.83, endFreq: 98, type: "triangle", duration: 0.32, gain: 0.07, delay: 0.14 });
          break;
        case "chime":
          this._tone({ freq: 587.33, type: "sine", duration: 0.22, gain: 0.08 });
          this._tone({ freq: 739.99, type: "sine", duration: 0.24, gain: 0.08, delay: 0.09 });
          this._tone({ freq: 880.0, type: "sine", duration: 0.34, gain: 0.09, delay: 0.18 });
          break;
        case "select":
          this._tone({ freq: 466.16, endFreq: 523.25, type: "sine", duration: 0.1, gain: 0.06 });
          break;
        case "bump":
          this._tone({ freq: 160, endFreq: 118, type: "triangle", duration: 0.12, gain: 0.065 });
          break;
        case "interact":
        default:
          this._tone({ freq: 659.25, type: "sine", duration: 0.12, gain: 0.065 });
          break;
      }
    }

    playVictoryFanfare() {
      if (this.muted || this.volume <= 0) return;
      this._ensureContext();
      if (!this.ctx) return;

      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        this._tone({
          freq,
          type: "sine",
          duration: 0.45,
          gain: 0.095,
          delay: idx * 0.13
        });
      });
    }
  }

  /* -------------------------------------------------------------------------
   * 4. Input Manager (Movement, Jump, Interact, Pause & Level Shortcuts)
   * ---------------------------------------------------------------------- */
  class InputManager {
    constructor(onAction) {
      this.keysDown = new Set();
      this.jumpQueued = false;
      this.jumpReleased = false;
      this.onAction = onAction;
      this._handleKeyDown = this._handleKeyDown.bind(this);
      this._handleKeyUp = this._handleKeyUp.bind(this);
      this._handleBlur = this._handleBlur.bind(this);
    }

    attach() {
      global.addEventListener("keydown", this._handleKeyDown);
      global.addEventListener("keyup", this._handleKeyUp);
      global.addEventListener("blur", this._handleBlur);
    }

    isLeftDown() {
      return this.keysDown.has("ArrowLeft") || this.keysDown.has("KeyA");
    }

    isRightDown() {
      return this.keysDown.has("ArrowRight") || this.keysDown.has("KeyD");
    }

    isJumpDown() {
      return this.keysDown.has("Space") || this.keysDown.has("KeyW");
    }

    consumeJumpPressed() {
      const pressed = this.jumpQueued;
      this.jumpQueued = false;
      return pressed;
    }

    consumeJumpReleased() {
      const released = this.jumpReleased;
      this.jumpReleased = false;
      return released;
    }

    clearTransient() {
      this.jumpQueued = false;
      this.jumpReleased = false;
    }

    _handleBlur() {
      this.keysDown.clear();
      this.jumpQueued = false;
      this.jumpReleased = false;
    }

    _handleKeyDown(event) {
      if (["Space", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.code)) {
        event.preventDefault();
      }

      const isFreshPress = !this.keysDown.has(event.code);
      this.keysDown.add(event.code);

      if ((event.code === "Space" || event.code === "KeyW") && isFreshPress) {
        this.jumpQueued = true;
      }

      if (!isFreshPress) return;

      if (event.code === "Enter") {
        this.onAction("START_OR_CONFIRM");
      } else if (event.code === "KeyP" || event.code === "Escape") {
        this.onAction("TOGGLE_PAUSE");
      } else if (event.code === "KeyE") {
        this.onAction("INTERACT");
      } else if (event.code === "KeyM") {
        this.onAction("TOGGLE_MENU");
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
      if (event.code === "Space" || event.code === "KeyW") {
        this.jumpReleased = true;
      }
    }
  }

  /* -------------------------------------------------------------------------
   * 5. Reusable Platform Generation & Collision System
   * ---------------------------------------------------------------------- */
  class PlatformSystem {
    static createPlatform(spec, index = 0) {
      const kind = spec.kind || "stable";
      const defaultHeights = { landing: 36, stable: 24, elevated: 22 };
      const defaultMaterials = { landing: "planter", stable: "metal", elevated: "glass" };

      return {
        id: spec.id || `PLAT-${index + 1}`,
        kind,
        material: spec.material || defaultMaterials[kind] || "metal",
        x: spec.x,
        y: spec.y,
        w: spec.w,
        h: spec.h || defaultHeights[kind] || 24,
        solid: spec.solid !== false,
        unstable: Boolean(spec.unstable)
      };
    }

    static buildLayout(layoutConfig) {
      const raw = [];
      if (layoutConfig.landingStart) {
        raw.push({ ...layoutConfig.landingStart, kind: "landing" });
      }
      if (Array.isArray(layoutConfig.segments)) {
        for (const seg of layoutConfig.segments) {
          raw.push(seg);
        }
      }
      if (layoutConfig.landingExit) {
        raw.push({ ...layoutConfig.landingExit, kind: "landing" });
      }

      const platforms = raw.map((spec, idx) => PlatformSystem.createPlatform(spec, idx));
      const sorted = [...platforms].sort((a, b) => a.x - b.x);
      const gaps = [];
      for (let i = 0; i < sorted.length - 1; i += 1) {
        const currentEnd = sorted[i].x + sorted[i].w;
        const nextStart = sorted[i + 1].x;
        if (nextStart > currentEnd) {
          gaps.push({
            fromX: currentEnd,
            toX: nextStart,
            width: nextStart - currentEnd
          });
        }
      }

      return { platforms, gaps };
    }

    getActivePlatforms(runtimeLevel) {
      const collapsed = new Set(
        (runtimeLevel.unstableTiles || [])
          .filter((tile) => tile.status === "collapsed")
          .map((tile) => tile.platformIndex)
      );
      return runtimeLevel.blueprint.platforms.filter(
        (plat, index) => plat.solid !== false && !collapsed.has(index)
      );
    }

    overlaps(ax, ay, aw, ah, bx, by, bw, bh) {
      return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
    }

    resolveHorizontal(entity, platforms, bounds) {
      let collided = false;

      if (entity.x < bounds.leftWall) {
        entity.x = bounds.leftWall;
        entity.vx = 0;
        collided = true;
      } else if (entity.x + entity.w > bounds.rightWall) {
        entity.x = bounds.rightWall - entity.w;
        entity.vx = 0;
        collided = true;
      }

      for (const plat of platforms) {
        if (this.overlaps(entity.x, entity.y, entity.w, entity.h, plat.x, plat.y, plat.w, plat.h)) {
          if (entity.vx > 0) {
            entity.x = plat.x - entity.w;
            entity.vx = 0;
            collided = true;
          } else if (entity.vx < 0) {
            entity.x = plat.x + plat.w;
            entity.vx = 0;
            collided = true;
          }
        }
      }

      return collided;
    }

    resolveVertical(entity, platforms, bounds, prevBottom) {
      let grounded = false;
      let landedPlatform = null;

      if (entity.y < bounds.ceiling) {
        entity.y = bounds.ceiling;
        entity.vy = 0;
      }

      if (entity.y + entity.h >= bounds.floor) {
        entity.y = bounds.floor - entity.h;
        entity.vy = 0;
        grounded = true;
      }

      for (const plat of platforms) {
        if (this.overlaps(entity.x, entity.y, entity.w, entity.h, plat.x, plat.y, plat.w, plat.h)) {
          if (entity.vy >= 0 && prevBottom <= plat.y + 18) {
            entity.y = plat.y - entity.h;
            entity.vy = 0;
            grounded = true;
            landedPlatform = plat;
          } else if (entity.vy < 0) {
            entity.y = plat.y + plat.h;
            entity.vy = 0;
          } else if (entity.vy >= 0) {
            entity.y = plat.y - entity.h;
            entity.vy = 0;
            grounded = true;
            landedPlatform = plat;
          }
        }
      }

      entity.grounded = grounded;
      return { grounded, landedPlatform };
    }

    verifyLevelSolenoids(level) {
      return level.solenoids.every((sol) => {
        const sx = sol.x + 24;
        const sy = sol.y + 30;
        return level.platforms.some(
          (p) => sx >= p.x - 16 && sx <= p.x + p.w + 16 && Math.abs(sy - p.y) <= 20
        );
      });
    }
  }

  /* -------------------------------------------------------------------------
   * 6. Level Registry (Modular 8-Level Conservatory Wing Configurations)
   * ---------------------------------------------------------------------- */
  function createWingLevels() {
    const rawWings = [
      {
        id: 1,
        wingCode: "Wing 01",
        name: "Botanical Basics",
        floraSpecies: "Pressed Snowdrop",
        initialContamination: 0,
        isTutorial: true,
        sporeAnchors: [
          { x: 880, y: 420, rx: 66, ry: 38, driftX: 38, driftY: 20, speed: 0.4 }
        ],
        tutorialZones: [
          { x: 165, y: 500, text: "1. Move [A/D] & Jump [Space/W]" },
          { x: 552, y: 375, text: "2. Align & Pulse Solenoid [E]" },
          { x: 775, y: 465, text: "3. Unstable Tile (2s)" },
          { x: 1125, y: 410, text: "4. Pin-Lock & Exit" }
        ],
        palette: {
          skyTop: "#0c261e",
          skyBottom: "#1d4a3a",
          sunbeam: "rgba(244, 219, 147, 0.11)",
          glassTint: "rgba(183, 228, 199, 0.18)",
          vineColor: "#40916c"
        },
        spawn: { x: 140, y: 540 },
        exitGate: { x: 1125, y: 470 },
        platformLayout: {
          landingStart: { x: 56, y: 600, w: 340, h: 38, material: "planter" },
          segments: [
            { kind: "stable", x: 440, y: 550, w: 225, h: 24, material: "metal" },
            { kind: "elevated", x: 715, y: 525, w: 120, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 875, y: 500, w: 110, h: 24, material: "metal" }
          ],
          landingExit: { x: 1015, y: 550, w: 215, h: 38, material: "planter" }
        },
        vines: [
          { x: 190, y: 38, length: 215, phase: 0.2, blossoms: 3, planter: true },
          { x: 640, y: 24, length: 260, phase: 1.4, blossoms: 4, planter: false },
          { x: 980, y: 40, length: 190, phase: 2.3, blossoms: 2, planter: true }
        ],
        solenoids: [
          { x: 530, y: 514, currentDir: "up", targetDir: "right", targetLockId: "LOCK-01", energized: false, label: "SOL-A1" }
        ],
        pinLocks: [{ x: 1055, y: 488, pins: 1, activated: false, label: "LOCK-01" }],
        gauges: [{ x: 84, y: 495 }, { x: 920, y: 462 }],
        floraProps: [
          { x: 102, y: 565, kind: "fern", hue: "#52b788" },
          { x: 245, y: 565, kind: "bloom", hue: "#e9c46a" },
          { x: 355, y: 565, kind: "pressed", hue: "#f4a261" },
          { x: 895, y: 465, kind: "bloom", hue: "#e76f51" },
          { x: 1170, y: 515, kind: "fern", hue: "#74c69d" }
        ]
      },
      {
        id: 2,
        wingCode: "Wing 02",
        name: "Dual-Lane Conservatory",
        floraSpecies: "Maidenhair Frond",
        initialContamination: 15,
        palette: {
          skyTop: "#0a221d",
          skyBottom: "#173d33",
          sunbeam: "rgba(183, 228, 199, 0.11)",
          glassTint: "rgba(149, 213, 178, 0.19)",
          vineColor: "#2d6a4f"
        },
        spawn: { x: 115, y: 440 },
        exitGate: { x: 1130, y: 365 },
        sporeAnchors: [
          { x: 665, y: 265, rx: 68, ry: 38, driftX: 62, driftY: 20, speed: 0.56 },
          { x: 665, y: 525, rx: 72, ry: 40, driftX: 58, driftY: 22, speed: 0.52 }
        ],
        platformLayout: {
          landingStart: { x: 56, y: 500, w: 200, h: 32, material: "planter" },
          segments: [
            // Lower Conduit Lane
            { kind: "elevated", x: 280, y: 555, w: 92, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 395, y: 590, w: 225, h: 26, material: "metal" },
            { kind: "elevated", x: 645, y: 590, w: 90, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 760, y: 575, w: 215, h: 26, material: "planter" },
            // Lane Crossover Steps (Left & Right)
            { kind: "elevated", x: 265, y: 405, w: 120, h: 22, material: "glass" },
            { kind: "stable", x: 965, y: 515, w: 72, h: 22, material: "metal" },
            // Upper Canopy Lane
            { kind: "stable", x: 410, y: 325, w: 215, h: 24, material: "metal" },
            { kind: "elevated", x: 650, y: 325, w: 92, h: 22, material: "glass", unstable: true },
            { kind: "elevated", x: 765, y: 335, w: 200, h: 24, material: "glass" }
          ],
          landingExit: { x: 1015, y: 445, w: 210, h: 36, material: "planter" }
        },
        vines: [
          { x: 160, y: 34, length: 240, phase: 0.7, blossoms: 3, planter: true },
          { x: 490, y: 24, length: 215, phase: 1.9, blossoms: 4, planter: false },
          { x: 850, y: 32, length: 195, phase: 2.8, blossoms: 3, planter: true }
        ],
        solenoids: [
          { x: 470, y: 554, currentDir: "left", targetDir: "right", targetLockId: "LOCK-02A", energized: false, label: "SOL-B1" },
          { x: 495, y: 289, currentDir: "down", targetDir: "right", targetLockId: "LOCK-02B", energized: false, label: "SOL-B2" }
        ],
        pinLocks: [
          { x: 845, y: 513, pins: 2, activated: false, label: "LOCK-02A" },
          { x: 842, y: 273, pins: 3, activated: false, label: "LOCK-02B" }
        ],
        gauges: [{ x: 425, y: 552 }, { x: 438, y: 287 }],
        floraProps: [
          { x: 195, y: 465, kind: "bloom", hue: "#95d5b2" },
          { x: 565, y: 555, kind: "pressed", hue: "#e9c46a" },
          { x: 925, y: 540, kind: "fern", hue: "#40916c" },
          { x: 798, y: 300, kind: "bloom", hue: "#f4a261" },
          { x: 1185, y: 410, kind: "fern", hue: "#52b788" }
        ]
      },
      {
        id: 3,
        wingCode: "Wing 03",
        name: "Crumbling Garden",
        floraSpecies: "Crimson Camellia",
        initialContamination: 18,
        palette: {
          skyTop: "#132226",
          skyBottom: "#24423b",
          sunbeam: "rgba(233, 196, 106, 0.12)",
          glassTint: "rgba(216, 243, 220, 0.17)",
          vineColor: "#52b788"
        },
        spawn: { x: 115, y: 550 },
        exitGate: { x: 1145, y: 480 },
        sporeAnchors: [
          { x: 640, y: 310, rx: 68, ry: 38, driftX: 70, driftY: 20, speed: 0.46 },
          { x: 930, y: 475, rx: 66, ry: 38, driftX: 45, driftY: 22, speed: 0.5 }
        ],
        platformLayout: {
          landingStart: { x: 56, y: 610, w: 180, h: 36, material: "planter" },
          segments: [
            { kind: "elevated", x: 311, y: 555, w: 74, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 448, y: 505, w: 185, h: 24, material: "metal" },
            { kind: "elevated", x: 705, y: 445, w: 72, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 842, y: 390, w: 195, h: 24, material: "planter" },
            { kind: "elevated", x: 695, y: 575, w: 74, h: 22, material: "glass", unstable: true },
            { kind: "elevated", x: 845, y: 595, w: 74, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 1095, y: 465, w: 90, h: 22, material: "metal" }
          ],
          landingExit: { x: 1030, y: 560, w: 195, h: 36, material: "planter" }
        },
        vines: [
          { x: 310, y: 28, length: 200, phase: 0.5, blossoms: 3, planter: false },
          { x: 760, y: 24, length: 240, phase: 1.5, blossoms: 5, planter: true },
          { x: 1090, y: 32, length: 190, phase: 3.1, blossoms: 2, planter: false }
        ],
        solenoids: [
          { x: 505, y: 469, currentDir: "up", targetDir: "right", targetLockId: "LOCK-03A", energized: false, label: "SOL-C1" },
          { x: 960, y: 354, currentDir: "left", targetDir: "down", targetLockId: "LOCK-03B", energized: false, label: "SOL-C2" }
        ],
        pinLocks: [
          { x: 870, y: 328, pins: 2, activated: false, label: "LOCK-03A" },
          { x: 1045, y: 498, pins: 3, activated: false, label: "LOCK-03B" }
        ],
        gauges: [{ x: 472, y: 467 }],
        floraProps: [
          { x: 195, y: 575, kind: "pressed", hue: "#e76f51" },
          { x: 932, y: 355, kind: "pressed", hue: "#e9c46a" },
          { x: 1185, y: 525, kind: "bloom", hue: "#e76f51" },
          { x: 100, y: 575, kind: "fern", hue: "#52b788" }
        ]
      },
      {
        id: 4,
        wingCode: "Wing 04",
        name: "Spore Drift Chamber",
        floraSpecies: "Velvet Slipper Orchid",
        initialContamination: 20,
        palette: {
          skyTop: "#151f2b",
          skyBottom: "#254441",
          sunbeam: "rgba(244, 162, 97, 0.11)",
          glassTint: "rgba(199, 232, 224, 0.19)",
          vineColor: "#40916c"
        },
        spawn: { x: 115, y: 540 },
        exitGate: { x: 1120, y: 255 },
        sporeAnchors: [
          { x: 415, y: 495, rx: 74, ry: 44, driftX: 48, driftY: 22, speed: 0.62 },
          { x: 645, y: 435, rx: 74, ry: 42, driftX: 52, driftY: 20, speed: 0.66 },
          { x: 555, y: 285, rx: 72, ry: 40, driftX: 50, driftY: 18, speed: 0.68 },
          { x: 790, y: 255, rx: 70, ry: 40, driftX: 42, driftY: 18, speed: 0.72 }
        ],
        safeZones: [
          { x: 150, y: 562, label: "SAFE ZONE" },
          { x: 192, y: 348, label: "SAFE SANCTUARY" },
          { x: 1085, y: 298, label: "SAFE EXIT" }
        ],
        platformLayout: {
          landingStart: { x: 56, y: 600, w: 195, h: 36, material: "planter" },
          segments: [
            { kind: "stable", x: 320, y: 550, w: 185, h: 24, material: "metal" },
            { kind: "elevated", x: 565, y: 495, w: 190, h: 24, material: "glass" },
            { kind: "elevated", x: 315, y: 430, w: 110, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 110, y: 385, w: 165, h: 24, material: "planter" },
            { kind: "stable", x: 465, y: 360, w: 185, h: 24, material: "metal" },
            { kind: "elevated", x: 705, y: 305, w: 185, h: 24, material: "glass" },
            { kind: "elevated", x: 810, y: 465, w: 85, h: 22, material: "glass", unstable: true }
          ],
          landingExit: { x: 960, y: 335, w: 260, h: 36, material: "planter" }
        },
        vines: [
          { x: 250, y: 30, length: 225, phase: 1.0, blossoms: 4, planter: true },
          { x: 560, y: 22, length: 195, phase: 2.1, blossoms: 3, planter: false },
          { x: 890, y: 28, length: 245, phase: 0.4, blossoms: 4, planter: true }
        ],
        solenoids: [
          { x: 385, y: 514, currentDir: "down", targetDir: "up", targetLockId: "LOCK-04A", energized: false, label: "SOL-D1" },
          { x: 530, y: 324, currentDir: "up", targetDir: "right", targetLockId: "LOCK-04A", energized: false, label: "SOL-D2" },
          { x: 775, y: 269, currentDir: "left", targetDir: "right", targetLockId: "LOCK-04B", energized: false, label: "SOL-D3" }
        ],
        pinLocks: [
          { x: 635, y: 433, pins: 2, activated: false, label: "LOCK-04A" },
          { x: 995, y: 273, pins: 3, activated: false, label: "LOCK-04B" }
        ],
        gauges: [{ x: 345, y: 512 }, { x: 492, y: 322 }],
        floraProps: [
          { x: 195, y: 565, kind: "bloom", hue: "#f28482" },
          { x: 165, y: 350, kind: "pressed", hue: "#e9c46a" },
          { x: 1180, y: 300, kind: "bloom", hue: "#f6bd60" }
        ]
      },
      {
        id: 5,
        wingCode: "Wing 05",
        name: "Rhythm Flower Lab",
        floraSpecies: "Harmonic Bellflower",
        initialContamination: 22,
        bgMotif: "rhythmLab",
        palette: {
          skyTop: "#0e1628",
          skyBottom: "#1b4348",
          sunbeam: "rgba(218, 178, 255, 0.10)",
          glassTint: "rgba(163, 217, 210, 0.20)",
          vineColor: "#52b788"
        },
        spawn: { x: 115, y: 360 },
        exitGate: { x: 1155, y: 310 },
        sporeAnchors: [
          { x: 585, y: 350, rx: 68, ry: 38, driftX: 60, driftY: 20, speed: 0.52 },
          { x: 890, y: 325, rx: 66, ry: 38, driftX: 48, driftY: 22, speed: 0.56 }
        ],
        platformLayout: {
          landingStart: { x: 56, y: 420, w: 195, h: 28, material: "metal" },
          segments: [
            { kind: "elevated", x: 270, y: 465, w: 72, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 358, y: 500, w: 175, h: 24, material: "metal" },
            { kind: "elevated", x: 545, y: 535, w: 68, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 625, y: 560, w: 190, h: 26, material: "planter" },
            { kind: "elevated", x: 765, y: 440, w: 170, h: 24, material: "glass" },
            { kind: "elevated", x: 948, y: 415, w: 68, h: 22, material: "glass", unstable: true }
          ],
          landingExit: { x: 1028, y: 390, w: 196, h: 30, material: "planter" }
        },
        vines: [
          { x: 290, y: 22, length: 240, phase: 0.3, blossoms: 4, planter: true },
          { x: 520, y: 20, length: 270, phase: 1.7, blossoms: 5, planter: false },
          { x: 750, y: 20, length: 230, phase: 2.9, blossoms: 4, planter: true },
          { x: 960, y: 24, length: 200, phase: 0.9, blossoms: 3, planter: false }
        ],
        solenoids: [
          {
            x: 390,
            y: 464,
            currentDir: "up",
            targetDir: "right",
            targetLockId: "LOCK-05A",
            energized: false,
            label: "SOL-E1",
            pulsePattern: { requiredPulses: 3, beatPeriod: 1.08, windowHalf: 0.165, patternLabel: "3-Beat Waltz" }
          },
          {
            x: 655,
            y: 524,
            currentDir: "left",
            targetDir: "right",
            targetLockId: "LOCK-05B",
            energized: false,
            label: "SOL-E2",
            pulsePattern: { requiredPulses: 4, beatPeriod: 0.96, windowHalf: 0.155, patternLabel: "4-Beat Cascade" }
          },
          {
            x: 825,
            y: 404,
            currentDir: "down",
            targetDir: "right",
            targetLockId: "LOCK-05C",
            energized: false,
            label: "SOL-E3",
            pulsePattern: { requiredPulses: 5, beatPeriod: 1.02, windowHalf: 0.155, patternLabel: "5-Beat Bloom" }
          }
        ],
        pinLocks: [
          { x: 472, y: 438, pins: 2, activated: false, label: "LOCK-05A" },
          { x: 748, y: 498, pins: 3, activated: false, label: "LOCK-05B" },
          { x: 1042, y: 328, pins: 4, activated: false, label: "LOCK-05C" }
        ],
        gauges: [{ x: 215, y: 382 }, { x: 785, y: 402 }],
        floraProps: [
          { x: 155, y: 385, kind: "pressed", hue: "#c77dff" },
          { x: 635, y: 525, kind: "fern", hue: "#52b788" },
          { x: 795, y: 525, kind: "bloom", hue: "#f6bd60" },
          { x: 1110, y: 355, kind: "bloom", hue: "#c77dff" }
        ]
      },
      {
        id: 6,
        wingCode: "Wing 06",
        name: "Twin Solenoid Vault",
        floraSpecies: "Copperbell Lotus",
        initialContamination: 26,
        bgMotif: "twinVault",
        palette: {
          skyTop: "#1c1311",
          skyBottom: "#363c2a",
          sunbeam: "rgba(244, 162, 97, 0.13)",
          glassTint: "rgba(229, 203, 168, 0.17)",
          vineColor: "#4f772d"
        },
        spawn: { x: 640, y: 550 },
        exitGate: { x: 640, y: 195 },
        sporeAnchors: [
          { x: 275, y: 445, rx: 74, ry: 42, driftX: 48, driftY: 22, speed: 0.64 },
          { x: 1005, y: 445, rx: 74, ry: 42, driftX: 48, driftY: 22, speed: 0.64 },
          { x: 640, y: 360, rx: 72, ry: 40, driftX: 62, driftY: 18, speed: 0.7 }
        ],
        platformLayout: {
          landingStart: { x: 525, y: 610, w: 230, h: 34, material: "metal" },
          segments: [
            // Alpha Network (Left Vault Wing)
            { kind: "elevated", x: 405, y: 575, w: 80, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 145, y: 540, w: 225, h: 24, material: "metal" },
            { kind: "elevated", x: 70, y: 465, w: 72, h: 22, material: "glass", unstable: true },
            { kind: "elevated", x: 170, y: 400, w: 220, h: 24, material: "glass" },
            // Beta Network (Right Vault Wing)
            { kind: "elevated", x: 795, y: 575, w: 80, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 910, y: 540, w: 225, h: 24, material: "metal" },
            { kind: "elevated", x: 1138, y: 465, w: 72, h: 22, material: "glass", unstable: true },
            { kind: "elevated", x: 890, y: 400, w: 220, h: 24, material: "glass" }
          ],
          landingExit: { x: 505, y: 275, w: 270, h: 32, material: "planter" }
        },
        vines: [
          { x: 190, y: 24, length: 220, phase: 1.1, blossoms: 3, planter: true },
          { x: 640, y: 22, length: 140, phase: 2.2, blossoms: 4, planter: false },
          { x: 1090, y: 24, length: 220, phase: 0.6, blossoms: 3, planter: true }
        ],
        solenoids: [
          { x: 190, y: 504, currentDir: "left", targetDir: "right", targetLockId: "LOCK-06A", energized: false, label: "SOL-F1" },
          { x: 255, y: 364, currentDir: "up", targetDir: "down", targetLockId: "LOCK-06A", energized: false, label: "SOL-F2" },
          { x: 1045, y: 504, currentDir: "right", targetDir: "left", targetLockId: "LOCK-06B", energized: false, label: "SOL-F3" },
          { x: 975, y: 364, currentDir: "up", targetDir: "down", targetLockId: "LOCK-06B", energized: false, label: "SOL-F4" }
        ],
        pinLocks: [
          { x: 295, y: 478, pins: 3, activated: false, label: "LOCK-06A" },
          { x: 935, y: 478, pins: 4, activated: false, label: "LOCK-06B" }
        ],
        gauges: [{ x: 162, y: 502 }, { x: 1112, y: 502 }],
        floraProps: [
          { x: 560, y: 575, kind: "bloom", hue: "#e76f51" },
          { x: 720, y: 575, kind: "pressed", hue: "#f4a261" },
          { x: 545, y: 240, kind: "fern", hue: "#74c69d" },
          { x: 735, y: 240, kind: "bloom", hue: "#e9c46a" }
        ]
      },
      {
        id: 7,
        wingCode: "Wing 07",
        name: "Collapsing Glasshouse",
        floraSpecies: "Golden Helianthus",
        initialContamination: 30,
        bgMotif: "glasshouse",
        palette: {
          skyTop: "#142725",
          skyBottom: "#2a5649",
          sunbeam: "rgba(255, 224, 130, 0.14)",
          glassTint: "rgba(216, 243, 220, 0.20)",
          vineColor: "#52b788"
        },
        spawn: { x: 130, y: 560 },
        exitGate: { x: 645, y: 185 },
        sporeAnchors: [
          { x: 430, y: 455, rx: 72, ry: 40, driftX: 46, driftY: 22, speed: 0.66 },
          { x: 850, y: 455, rx: 72, ry: 40, driftX: 46, driftY: 22, speed: 0.66 },
          { x: 640, y: 315, rx: 74, ry: 40, driftX: 70, driftY: 18, speed: 0.72 }
        ],
        platformLayout: {
          landingStart: { x: 56, y: 620, w: 185, h: 36, material: "planter" },
          segments: [
            { kind: "elevated", x: 255, y: 570, w: 62, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 350, y: 520, w: 155, h: 22, material: "metal" },
            { kind: "elevated", x: 775, y: 520, w: 155, h: 22, material: "metal" },
            { kind: "elevated", x: 963, y: 570, w: 62, h: 22, material: "glass", unstable: true },
            { kind: "landing", x: 1038, y: 620, w: 185, h: 36, material: "planter" },
            { kind: "elevated", x: 355, y: 425, w: 66, h: 22, material: "glass", unstable: true },
            { kind: "elevated", x: 859, y: 425, w: 66, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 540, y: 390, w: 200, h: 22, material: "metal" },
            { kind: "elevated", x: 385, y: 330, w: 66, h: 22, material: "glass", unstable: true },
            { kind: "elevated", x: 830, y: 330, w: 66, h: 22, material: "glass", unstable: true }
          ],
          landingExit: { x: 530, y: 265, w: 220, h: 26, material: "glass" }
        },
        vines: [
          { x: 260, y: 34, length: 210, phase: 0.4, blossoms: 3, planter: true },
          { x: 640, y: 20, length: 135, phase: 1.6, blossoms: 5, planter: false },
          { x: 1020, y: 34, length: 210, phase: 2.7, blossoms: 3, planter: true }
        ],
        solenoids: [
          { x: 385, y: 484, currentDir: "down", targetDir: "right", targetLockId: "LOCK-07A", energized: false, label: "SOL-G1" },
          { x: 845, y: 484, currentDir: "right", targetDir: "left", targetLockId: "LOCK-07B", energized: false, label: "SOL-G2" },
          { x: 616, y: 354, currentDir: "left", targetDir: "up", targetLockId: "LOCK-07C", energized: false, label: "SOL-G3" }
        ],
        pinLocks: [
          { x: 452, y: 458, pins: 3, activated: false, label: "LOCK-07A" },
          { x: 782, y: 458, pins: 3, activated: false, label: "LOCK-07B" },
          { x: 555, y: 203, pins: 4, activated: false, label: "LOCK-07C" }
        ],
        gauges: [{ x: 556, y: 352 }],
        floraProps: [
          { x: 190, y: 585, kind: "bloom", hue: "#ffd166" },
          { x: 1090, y: 585, kind: "fern", hue: "#52b788" },
          { x: 715, y: 230, kind: "pressed", hue: "#f4a261" }
        ]
      },
      {
        id: 8,
        wingCode: "Wing 08",
        name: "Flora Master Challenge",
        floraSpecies: "Conservatory Crown Rose",
        initialContamination: 32,
        bgMotif: "masterCore",
        isFinalLevel: true,
        palette: {
          skyTop: "#0e1922",
          skyBottom: "#234b44",
          sunbeam: "rgba(233, 196, 106, 0.16)",
          glassTint: "rgba(216, 243, 220, 0.22)",
          vineColor: "#74c69d"
        },
        spawn: { x: 110, y: 560 },
        exitGate: { x: 725, y: 175 },
        sporeAnchors: [
          { x: 395, y: 480, rx: 70, ry: 40, driftX: 46, driftY: 20, speed: 0.68 },
          { x: 642, y: 415, rx: 72, ry: 40, driftX: 54, driftY: 20, speed: 0.72 },
          { x: 255, y: 280, rx: 68, ry: 38, driftX: 48, driftY: 18, speed: 0.7 },
          { x: 1015, y: 280, rx: 68, ry: 38, driftX: 48, driftY: 18, speed: 0.7 }
        ],
        platformLayout: {
          landingStart: { x: 56, y: 620, w: 170, h: 36, material: "metal" },
          segments: [
            { kind: "elevated", x: 245, y: 580, w: 62, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 325, y: 540, w: 140, h: 22, material: "metal" },
            { kind: "elevated", x: 475, y: 510, w: 62, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 550, y: 475, w: 185, h: 24, material: "planter" },
            { kind: "elevated", x: 745, y: 510, w: 62, h: 22, material: "glass", unstable: true },
            { kind: "stable", x: 825, y: 540, w: 155, h: 22, material: "metal" },
            { kind: "elevated", x: 370, y: 390, w: 64, h: 22, material: "glass", unstable: true },
            { kind: "elevated", x: 175, y: 348, w: 195, h: 24, material: "glass" },
            { kind: "elevated", x: 845, y: 390, w: 64, h: 22, material: "glass", unstable: true },
            { kind: "elevated", x: 910, y: 348, w: 195, h: 24, material: "glass" },
            { kind: "stable", x: 395, y: 290, w: 72, h: 20, material: "metal" },
            { kind: "stable", x: 810, y: 290, w: 72, h: 20, material: "metal" }
          ],
          landingExit: { x: 495, y: 255, w: 290, h: 28, material: "planter" }
        },
        vines: [
          { x: 190, y: 24, length: 245, phase: 0.2, blossoms: 4, planter: true },
          { x: 460, y: 20, length: 210, phase: 1.3, blossoms: 5, planter: false },
          { x: 820, y: 20, length: 210, phase: 2.5, blossoms: 4, planter: true },
          { x: 1090, y: 24, length: 180, phase: 3.4, blossoms: 3, planter: false }
        ],
        solenoids: [
          { x: 370, y: 504, currentDir: "up", targetDir: "right", targetLockId: "LOCK-08A", energized: false, label: "SOL-H1" },
          { x: 575, y: 439, currentDir: "down", targetDir: "right", targetLockId: "LOCK-08A", energized: false, label: "SOL-H2" },
          { x: 235, y: 312, currentDir: "left", targetDir: "down", targetLockId: "LOCK-08B", energized: false, label: "SOL-H3" },
          { x: 1000, y: 312, currentDir: "right", targetDir: "down", targetLockId: "LOCK-08B", energized: false, label: "SOL-H4" },
          {
            x: 525,
            y: 219,
            currentDir: "left",
            targetDir: "right",
            targetLockId: "LOCK-08C",
            energized: false,
            label: "SOL-H5",
            pulsePattern: { requiredPulses: 5, beatPeriod: 0.84, windowHalf: 0.125, patternLabel: "5-Beat Grand Finale" }
          }
        ],
        pinLocks: [
          { x: 660, y: 413, pins: 3, activated: false, label: "LOCK-08A" },
          { x: 880, y: 478, pins: 4, activated: false, label: "LOCK-08B" },
          { x: 615, y: 193, pins: 5, activated: false, label: "LOCK-08C" }
        ],
        gauges: [{ x: 185, y: 582 }, { x: 850, y: 502 }],
        floraProps: [
          { x: 145, y: 585, kind: "pressed", hue: "#ef476f" },
          { x: 615, y: 440, kind: "bloom", hue: "#e9c46a" },
          { x: 508, y: 220, kind: "bloom", hue: "#ef476f" },
          { x: 765, y: 220, kind: "fern", hue: "#74c69d" }
        ]
      }
    ];

    const descriptionsById = {
      1: "Guided conservatory entry teaching movement, solenoid alignment, rhythm pulses, 2s glass tiles, and gentle spore drift.",
      2: "Split twin-catwalk atrium requiring timed solenoid sequences across two brass lanes before the exit opens.",
      3: "Terraced glasshouse spans with wider platform gaps, 2-second crumbling tiles, and dual pin-lock puzzles.",
      4: "Four drifting spore-cloud zones weaving between safe conservatory platforms and energized brass relays.",
      5: "Experimental acoustic greenhouse introducing varied multi-beat rhythm patterns and brisker pulse timing.",
      6: "Twin-network brass vault demanding coordinated activation of linked solenoids amidst active spore hazards.",
      7: "High-elevation collapsing glasshouse combining narrow perches, rapid spore cycles, and tight pulse timing.",
      8: "Grand conservatory crown challenge uniting 5 solenoids, 3 master pin-locks, 2s glass tiles, and finale victory."
    };

    return rawWings.map((wing) => {
      const generated = PlatformSystem.buildLayout(wing.platformLayout);
      const unstableCount = (wing.platformLayout.segments || []).filter((s) => s.unstable).length;
      const sporeCount = (wing.sporeAnchors || []).length;
      const solLabel = `${wing.solenoids.length} solenoid${wing.solenoids.length === 1 ? "" : "s"}`;
      const lockLabel = `${wing.pinLocks.length} pin-lock${wing.pinLocks.length === 1 ? "" : "s"}`;
      const hazardBits = [];
      if (unstableCount > 0) hazardBits.push(`${unstableCount} unstable tile${unstableCount === 1 ? "" : "s"}`);
      if (sporeCount > 0) hazardBits.push(`${sporeCount} spore zone${sporeCount === 1 ? "" : "s"}`);
      const objectiveText = wing.isFinalLevel
        ? `Harmonize ${solLabel}, unlock ${lockLabel} & reach final arch`
        : `Align & pulse ${solLabel} to unlock ${lockLabel}${hazardBits.length ? ` (${hazardBits.join(", ")})` : ""} & exit`;
      return {
        ...wing,
        description: descriptionsById[wing.id] || objectiveText,
        objectiveText,
        platforms: generated.platforms,
        gaps: generated.gaps
      };
    });
  }

  class LevelRegistry {
    constructor(platformSystem) {
      this.platformSystem = platformSystem || new PlatformSystem();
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
          lvl.platforms.length > 0 &&
          Array.isArray(lvl.solenoids) &&
          Array.isArray(lvl.pinLocks) &&
          lvl.spawn &&
          lvl.exitGate &&
          this.platformSystem.verifyLevelSolenoids(lvl)
      );
      return validCount && allValid;
    }
  }

  /* -------------------------------------------------------------------------
   * 6. Canvas Renderer (Botanical Glass Conservatory Rendering Pipeline)
   * ---------------------------------------------------------------------- */
  class ConservatoryRenderer {
    constructor(canvas, stageWrapper, glassFrame, assetManager) {
      this.canvas = canvas;
      this.stageWrapper = stageWrapper;
      this.glassFrame = glassFrame;
      this.ctx = canvas.getContext("2d");
      this.assets = assetManager;
      this.motes = this._createPollenMotes(48);
      this.victoryPetals = [];
      this.displayWidth = GAME_CONFIG.LOGICAL_WIDTH;
      this.displayHeight = GAME_CONFIG.LOGICAL_HEIGHT;
      this.dpr = 1;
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
      const availW = Math.max(320, this.stageWrapper.clientWidth);
      const availH = Math.max(180, this.stageWrapper.clientHeight);

      let fitW = availW;
      let fitH = fitW / GAME_CONFIG.ASPECT_RATIO;
      if (fitH > availH) {
        fitH = availH;
        fitW = fitH * GAME_CONFIG.ASPECT_RATIO;
      }

      fitW = Math.floor(fitW);
      fitH = Math.floor(fitH);

      this.glassFrame.style.width = `${fitW}px`;
      this.glassFrame.style.height = `${fitH}px`;

      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const backingW = Math.max(1, Math.round(fitW * dpr));
      const backingH = Math.max(1, Math.round(fitH * dpr));

      if (this.canvas.width !== backingW || this.canvas.height !== backingH) {
        this.canvas.width = backingW;
        this.canvas.height = backingH;
      }

      this.displayWidth = fitW;
      this.displayHeight = fitH;
      this.dpr = dpr;

      const scaleX = backingW / GAME_CONFIG.LOGICAL_WIDTH;
      const scaleY = backingH / GAME_CONFIG.LOGICAL_HEIGHT;
      this.ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

      return { fitW, fitH, backingW, backingH, dpr };
    }

    updateMotes(dt) {
      for (const mote of this.motes) {
        mote.y += mote.speedY * dt;
        mote.x += Math.sin(mote.driftPhase + mote.y * 0.02) * 8 * dt;
        if (mote.y < -10) {
          mote.y = GAME_CONFIG.LOGICAL_HEIGHT + 10;
        }
      }

      for (const petal of this.victoryPetals) {
        petal.x += petal.vx * dt + Math.sin(petal.phase + petal.y * 0.03) * 18 * dt;
        petal.y += petal.vy * dt;
        petal.rot += petal.vrot * dt;
        if (petal.y > GAME_CONFIG.LOGICAL_HEIGHT + 20) {
          petal.y = -15;
          petal.x = (petal.x + 211) % GAME_CONFIG.LOGICAL_WIDTH;
        }
      }
    }

    spawnVictoryPetals() {
      const colors = ["#e9c46a", "#95d5b2", "#ef476f", "#ffd166", "#d8f3dc"];
      this.victoryPetals = [];
      for (let i = 0; i < 64; i += 1) {
        this.victoryPetals.push({
          x: (i * 89) % GAME_CONFIG.LOGICAL_WIDTH,
          y: -((i * 47) % 360),
          vx: ((i % 2 === 0 ? 1 : -1) * (12 + (i % 5) * 6)),
          vy: 55 + (i % 6) * 18,
          size: 4 + (i % 4) * 1.6,
          rot: i * 0.4,
          vrot: (i % 2 === 0 ? 1 : -1) * 2.8,
          phase: i * 0.6,
          color: colors[i % colors.length]
        });
      }
    }

    clearVictoryPetals() {
      this.victoryPetals = [];
    }

    render(runtimeLevel, elapsed, appState, nearestSolenoid = null) {
      const level = runtimeLevel.blueprint;
      const ctx = this.ctx;
      const W = GAME_CONFIG.LOGICAL_WIDTH;
      const H = GAME_CONFIG.LOGICAL_HEIGHT;

      ctx.clearRect(0, 0, W, H);

      this._drawConservatoryBackdrop(ctx, level, W, H);
      this._drawBackgroundBotanicalNave(ctx, level, W, H);
      this._drawGlassWallsAndDome(ctx, level, W, H);
      this._drawGlassReflections(ctx, W, H, elapsed);
      this._drawSunbeams(ctx, level, W, H, elapsed);
      this._drawConduitPipes(ctx, level.platforms, runtimeLevel.solenoids);
      this._drawSolenoidConnections(ctx, runtimeLevel.solenoids, runtimeLevel.pinLocks, elapsed);
      this._drawVines(ctx, level.vines, level.palette.vineColor, elapsed);
      this._drawPlatforms(ctx, level.platforms, level.palette.glassTint, runtimeLevel.unstableTiles);
      this._drawBottomHazard(ctx, W, H, elapsed);
      this._drawMechanicalGauges(ctx, level.gauges || [], elapsed);
      this._drawSafeZoneMarkers(ctx, level.safeZones || []);
      this._drawFloraProps(ctx, level.floraProps, elapsed);
      this._drawSolenoids(ctx, runtimeLevel.solenoids, elapsed, nearestSolenoid, appState);
      this._drawPinLocks(ctx, runtimeLevel.pinLocks, elapsed);
      this._drawExitArch(
        ctx,
        level.exitGate,
        elapsed,
        runtimeLevel.objectives.exitUnlocked,
        runtimeLevel.objectives
      );
      this._drawSpawnSpecimenMarker(ctx, runtimeLevel.player, elapsed, appState);
      this._drawSporeClouds(ctx, runtimeLevel.sporeState, elapsed);
      this._drawPollenMotes(ctx);
      this._drawSporeScreenEffects(ctx, runtimeLevel.contamination, elapsed, W, H, appState);
      this._drawTutorialGuide(ctx, runtimeLevel, elapsed, W, H, appState);
      this._drawVictoryPetals(ctx);
      this._drawConservatoryPerimeterFrame(ctx, W, H);
    }

    _drawConservatoryBackdrop(ctx, level, W, H) {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, level.palette.skyTop);
      grad.addColorStop(1, level.palette.skyBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    _drawBackgroundBotanicalNave(ctx, level, W, H) {
      ctx.save();
      // Distant recessed greenhouse dome & palm frond silhouettes
      ctx.strokeStyle = "rgba(183, 228, 199, 0.10)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(W * 0.5, 290, 380, Math.PI, 0);
      ctx.stroke();

      // Distant mezzanine catwalk silhouette
      ctx.fillStyle = "rgba(9, 25, 19, 0.42)";
      ctx.fillRect(0, 420, W, 8);
      for (let x = 20; x < W; x += 64) {
        ctx.fillRect(x, 396, 4, 24);
      }
      ctx.fillRect(0, 394, W, 3);

      // Decorative botanical foliage silhouettes along conservatory floor
      ctx.fillStyle = "rgba(11, 35, 26, 0.56)";
      for (let x = 30; x < W; x += 150) {
        for (let blade = -2; blade <= 2; blade += 1) {
          ctx.beginPath();
          ctx.ellipse(x + 48 + blade * 16, H - 18, 22, 68, blade * 0.28, Math.PI, 0);
          ctx.fill();
        }
      }

      // Unique wing architectural motifs
      if (level.bgMotif === "rhythmLab") {
        // Harmonic sine wave arcs & hanging glass bell-jars
        ctx.strokeStyle = "rgba(199, 125, 255, 0.16)";
        ctx.lineWidth = 2;
        for (let row = 0; row < 2; row += 1) {
          ctx.beginPath();
          for (let x = 40; x <= W - 40; x += 24) {
            const y = 175 + row * 70 + Math.sin(x * 0.015 + row * 1.4) * 26;
            if (x === 40) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(199, 125, 255, 0.07)";
        for (let bx = 220; bx <= 1060; bx += 280) {
          ctx.beginPath();
          ctx.arc(bx, 180, 34, Math.PI, 0);
          ctx.lineTo(bx + 34, 240);
          ctx.lineTo(bx - 34, 240);
          ctx.closePath();
          ctx.fill();
        }
      } else if (level.bgMotif === "twinVault") {
        // Twin giant brass vault-door gear silhouettes
        ctx.strokeStyle = "rgba(231, 156, 110, 0.14)";
        ctx.lineWidth = 3;
        for (const vx of [275, 1005]) {
          ctx.beginPath();
          ctx.arc(vx, 390, 125, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(vx, 390, 82, 0, Math.PI * 2);
          ctx.stroke();
          for (let g = 0; g < 8; g += 1) {
            const ga = (g / 8) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(vx + Math.cos(ga) * 82, 390 + Math.sin(ga) * 82);
            ctx.lineTo(vx + Math.cos(ga) * 134, 390 + Math.sin(ga) * 134);
            ctx.stroke();
          }
        }
      } else if (level.bgMotif === "glasshouse") {
        // Tall gothic peaked glasshouse spire ribs & fracture lines
        ctx.strokeStyle = "rgba(255, 209, 102, 0.15)";
        ctx.lineWidth = 2;
        for (let sx = 240; sx <= 1040; sx += 400) {
          ctx.beginPath();
          ctx.moveTo(sx - 130, 320);
          ctx.lineTo(sx, 70);
          ctx.lineTo(sx + 130, 320);
          ctx.stroke();
        }
      } else if (level.bgMotif === "masterCore") {
        // Celestial conservatory astrolabe rings & golden mandala
        ctx.strokeStyle = "rgba(233, 196, 106, 0.18)";
        ctx.lineWidth = 2;
        for (const r of [110, 175, 240]) {
          ctx.beginPath();
          ctx.arc(W * 0.5, 320, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        for (let m = 0; m < 12; m += 1) {
          const ma = (m / 12) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(W * 0.5 + Math.cos(ma) * 110, 320 + Math.sin(ma) * 110);
          ctx.lineTo(W * 0.5 + Math.cos(ma) * 240, 320 + Math.sin(ma) * 240);
          ctx.stroke();
        }
      }

      // Subtle conservatory floor grating
      ctx.fillStyle = "rgba(8, 20, 16, 0.72)";
      ctx.fillRect(0, H - 30, W, 30);
      ctx.strokeStyle = "rgba(207, 162, 85, 0.25)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, H - 30);
      ctx.lineTo(W, H - 30);
      ctx.stroke();
      ctx.restore();
    }

    _drawGlassWallsAndDome(ctx, level, W, H) {
      ctx.save();
      const bayWidth = 240;
      const archTop = 58;
      const startX = 40;

      for (let x = startX; x < W - 40; x += bayWidth) {
        const cx = x + bayWidth * 0.5;
        ctx.fillStyle = level.palette.glassTint;
        ctx.beginPath();
        ctx.moveTo(x + 10, H - 30);
        ctx.lineTo(x + 10, archTop + 84);
        ctx.arc(cx, archTop + 84, bayWidth * 0.5 - 10, Math.PI, 0, false);
        ctx.lineTo(x + bayWidth - 10, H - 30);
        ctx.closePath();
        ctx.fill();

        // Brass & wrought-iron greenhouse ribs
        ctx.strokeStyle = "rgba(212, 163, 89, 0.34)";
        ctx.lineWidth = 3;
        ctx.stroke();

        // Fanlight radial ribs inside arch
        ctx.strokeStyle = "rgba(183, 228, 199, 0.14)";
        ctx.lineWidth = 1.2;
        for (let a = 1; a <= 3; a += 1) {
          const angle = Math.PI + (a / 4) * Math.PI;
          ctx.beginPath();
          ctx.moveTo(cx, archTop + 84);
          ctx.lineTo(
            cx + Math.cos(angle) * (bayWidth * 0.5 - 10),
            archTop + 84 + Math.sin(angle) * (bayWidth * 0.5 - 10)
          );
          ctx.stroke();
        }

        // Horizontal window mullions
        for (let y = 215; y <= 575; y += 120) {
          ctx.beginPath();
          ctx.moveTo(x + 12, y);
          ctx.lineTo(x + bayWidth - 12, y);
          ctx.stroke();
        }
      }

      // Left & right side glass conservatory walls
      const wallW = 36;
      ctx.fillStyle = "rgba(183, 228, 199, 0.14)";
      ctx.fillRect(0, 0, wallW, H);
      ctx.fillRect(W - wallW, 0, wallW, H);

      ctx.strokeStyle = "rgba(212, 163, 89, 0.45)";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(1, 1, wallW, H - 2);
      ctx.strokeRect(W - wallW - 1, 1, wallW, H - 2);
      for (let y = 90; y < H; y += 90) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(wallW, y);
        ctx.moveTo(W - wallW, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawGlassReflections(ctx, W, H, elapsed) {
      ctx.save();
      const shift = Math.sin(elapsed * 0.28) * 32;
      ctx.fillStyle = "rgba(224, 248, 236, 0.055)";
      for (let i = 0; i < 4; i += 1) {
        const x = 90 + i * 290 + shift * (i % 2 === 0 ? 1 : -0.7);
        ctx.beginPath();
        ctx.moveTo(x, 66);
        ctx.lineTo(x + 34, 66);
        ctx.lineTo(x - 110, H - 36);
        ctx.lineTo(x - 144, H - 36);
        ctx.closePath();
        ctx.fill();
      }

      // Shimmering specular glints along upper conservatory arch rims
      ctx.strokeStyle = `rgba(255, 248, 214, ${0.12 + Math.sin(elapsed * 1.4) * 0.05})`;
      ctx.lineWidth = 1.6;
      for (let x = 40; x < W - 40; x += 240) {
        const cx = x + 120;
        ctx.beginPath();
        ctx.arc(cx, 142, 108, Math.PI * 1.12, Math.PI * 1.38);
        ctx.stroke();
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
        ctx.lineTo(baseX + 130, 0);
        ctx.lineTo(baseX + 320, H);
        ctx.lineTo(baseX + 140, H);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    _drawConduitPipes(ctx, platforms, solenoids) {
      ctx.save();
      // Vertical support stanchions under platforms
      ctx.strokeStyle = "rgba(180, 134, 67, 0.32)";
      ctx.lineWidth = 5;
      for (const p of platforms) {
        const leftX = p.x + 18;
        const rightX = p.x + p.w - 18;
        ctx.beginPath();
        ctx.moveTo(leftX, p.y + p.h);
        ctx.lineTo(leftX, GAME_CONFIG.LOGICAL_HEIGHT - 30);
        ctx.moveTo(rightX, p.y + p.h);
        ctx.lineTo(rightX, GAME_CONFIG.LOGICAL_HEIGHT - 30);
        ctx.stroke();
      }

      // Copper power conduit linking solenoids downwards
      ctx.strokeStyle = "rgba(201, 111, 59, 0.55)";
      ctx.lineWidth = 3;
      for (const sol of solenoids) {
        ctx.beginPath();
        ctx.moveTo(sol.x + 24, sol.y + 30);
        ctx.lineTo(sol.x + 24, sol.y + 52);
        ctx.lineTo(sol.x + 52, sol.y + 52);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawVines(ctx, vines, vineColor, elapsed) {
      ctx.save();
      for (const vine of vines) {
        const sway = Math.sin(elapsed * 1.4 + vine.phase) * 14;
        const endX = vine.x + sway;
        const endY = vine.y + vine.length;

        if (vine.planter) {
          // Hanging brass & terracotta conservatory planter basket
          ctx.strokeStyle = "rgba(233, 196, 106, 0.55)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(vine.x - 14, 12);
          ctx.lineTo(vine.x - 8, vine.y + 12);
          ctx.moveTo(vine.x + 14, 12);
          ctx.lineTo(vine.x + 8, vine.y + 12);
          ctx.stroke();

          ctx.fillStyle = "#5c3d2e";
          ctx.strokeStyle = "#d4a359";
          ctx.beginPath();
          ctx.moveTo(vine.x - 18, vine.y + 8);
          ctx.lineTo(vine.x + 18, vine.y + 8);
          ctx.lineTo(vine.x + 12, vine.y + 24);
          ctx.lineTo(vine.x - 12, vine.y + 24);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        ctx.strokeStyle = vineColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(vine.x, vine.y + (vine.planter ? 20 : 0));
        ctx.quadraticCurveTo(vine.x + sway * 0.45, vine.y + vine.length * 0.55, endX, endY);
        ctx.stroke();

        const segments = 6;
        for (let i = 1; i <= segments; i += 1) {
          const t = i / (segments + 1);
          const lx = vine.x + sway * t * t;
          const ly = vine.y + vine.length * t;
          const side = i % 2 === 0 ? 1 : -1;

          ctx.fillStyle = "#74c69d";
          ctx.beginPath();
          ctx.ellipse(lx + side * 8, ly, 8.5, 4, side * 0.5, 0, Math.PI * 2);
          ctx.fill();

          if (i <= vine.blossoms) {
            const bloomR = 3.2 + Math.sin(elapsed * 2.3 + vine.phase + i) * 0.55;
            ctx.fillStyle = "#f4a261";
            ctx.beginPath();
            ctx.arc(lx - side * 5, ly + 2, bloomR, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "rgba(255, 243, 176, 0.7)";
            ctx.beginPath();
            ctx.arc(lx - side * 5, ly + 2, 1.3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }

    _drawPlatforms(ctx, platforms, glassTint, unstableTiles = []) {
      ctx.save();
      const unstableByIndex = new Map(unstableTiles.map((tile) => [tile.platformIndex, tile]));
      platforms.forEach((p, idx) => {
        if (p.material === "glass") {
          const tileState = unstableByIndex.get(idx);
          if (tileState && tileState.status === "collapsed") {
            // Tile has crumbled & disappeared; draw falling glass shards only
            for (const shard of tileState.crumbleParticles || []) {
              if (shard.life <= 0) continue;
              ctx.save();
              ctx.globalAlpha = Math.max(0, shard.life / 0.9);
              ctx.translate(shard.x, shard.y);
              ctx.rotate(shard.rot);
              ctx.fillStyle = "#f4a261";
              ctx.fillRect(-shard.size * 0.5, -shard.size * 0.5, shard.size, shard.size * 0.7);
              ctx.restore();
            }
            return;
          }

          const isCracking = tileState && tileState.status === "cracking";
          const shakeX = isCracking ? tileState.shakeOffsetX : 0;
          const shakeY = isCracking ? tileState.shakeOffsetY : 0;
          const drawX = p.x + shakeX;
          const drawY = p.y + shakeY;
          const progress = isCracking
            ? Math.min(1, 1 - tileState.countdown / tileState.maxCountdown)
            : 0;

          ctx.fillStyle = "rgba(4, 12, 9, 0.35)";
          ctx.fillRect(drawX + 4, drawY + p.h, p.w - 8, 5);

          // Change appearance during countdown (amber -> coral stressed glass)
          if (isCracking) {
            const redMix = Math.round(162 - progress * 51);
            ctx.fillStyle = `rgba(238, ${redMix}, 84, ${0.32 + progress * 0.28})`;
          } else if (p.unstable) {
            ctx.fillStyle = "rgba(233, 196, 106, 0.16)";
          } else {
            ctx.fillStyle = glassTint;
          }
          ctx.fillRect(drawX, drawY, p.w, p.h);

          ctx.strokeStyle = isCracking
            ? progress > 0.55
              ? "#e76f51"
              : "#f4a261"
            : p.unstable
              ? "#e9c46a"
              : "#b7e4c7";
          ctx.lineWidth = isCracking ? 2.4 : 2;
          ctx.strokeRect(drawX, drawY, p.w, p.h);

          // Crisp top footing rim
          ctx.fillStyle = isCracking
            ? "rgba(255, 190, 140, 0.92)"
            : p.unstable
              ? "rgba(244, 219, 147, 0.85)"
              : "rgba(216, 243, 220, 0.85)";
          ctx.fillRect(drawX + 8, drawY, p.w - 16, 2.5);

          // Brass end-caps
          ctx.fillStyle = isCracking ? "#e76f51" : "#cfa255";
          ctx.fillRect(drawX - 2, drawY - 1, 10, p.h + 2);
          ctx.fillRect(drawX + p.w - 8, drawY - 1, 10, p.h + 2);

          // Subtle hairline cue on intact unstable tiles; growing branching cracks during countdown
          if (p.unstable && !isCracking) {
            ctx.strokeStyle = "rgba(233, 196, 106, 0.45)";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(drawX + p.w * 0.35, drawY + 2);
            ctx.lineTo(drawX + p.w * 0.42, drawY + p.h * 0.55);
            ctx.lineTo(drawX + p.w * 0.38, drawY + p.h - 2);
            ctx.stroke();
          } else if (isCracking) {
            ctx.strokeStyle = "#fff3b0";
            ctx.lineWidth = 1.6 + progress * 0.8;
            const cx = drawX + p.w * 0.5;
            ctx.beginPath();
            // Primary fracture
            ctx.moveTo(cx - 10, drawY + 2);
            ctx.lineTo(cx - 2, drawY + p.h * 0.52);
            ctx.lineTo(cx - 8, drawY + p.h - 2);
            // Secondary branches appear as countdown progresses
            if (progress > 0.25) {
              ctx.moveTo(cx - 2, drawY + p.h * 0.52);
              ctx.lineTo(cx + 14, drawY + p.h * 0.35);
              ctx.lineTo(cx + 22, drawY + p.h - 2);
            }
            if (progress > 0.6) {
              ctx.moveTo(drawX + 18, drawY + 2);
              ctx.lineTo(drawX + 26, drawY + p.h * 0.65);
              ctx.lineTo(drawX + 20, drawY + p.h - 2);
              ctx.moveTo(drawX + p.w - 22, drawY + 2);
              ctx.lineTo(drawX + p.w - 28, drawY + p.h * 0.6);
            }
            ctx.stroke();

            // Visual warning indicator & exact countdown above shaking tile
            const warnW = 74;
            const warnX = drawX + p.w * 0.5 - warnW * 0.5;
            const warnY = drawY - 26;
            ctx.fillStyle = "rgba(58, 22, 18, 0.94)";
            ctx.strokeStyle = progress > 0.6 ? "#e76f51" : "#f4a261";
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.roundRect(warnX, warnY, warnW, 20, 4);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = "#ffd6cc";
            ctx.font = "700 9.5px ui-monospace, SFMono-Regular, Consolas, monospace";
            ctx.textAlign = "center";
            ctx.fillText(`⚠ ${tileState.countdown.toFixed(1)}s`, drawX + p.w * 0.5, warnY + 12);

            // Mini depletion bar inside warning tag
            ctx.fillStyle = progress > 0.6 ? "#e76f51" : "#f4a261";
            ctx.fillRect(warnX + 4, warnY + 15, (warnW - 8) * (1 - progress), 2.5);
          } else {
            ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(drawX + 20, drawY + 5);
            ctx.lineTo(drawX + 44, drawY + p.h - 4);
            ctx.stroke();
          }
        } else if (p.material === "metal") {
          ctx.fillStyle = "rgba(4, 12, 9, 0.42)";
          ctx.fillRect(p.x + 4, p.y + p.h, p.w - 8, 6);

          const metalGrad = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
          metalGrad.addColorStop(0, "#d4a359");
          metalGrad.addColorStop(0.45, "#8b6331");
          metalGrad.addColorStop(1, "#4e371b");
          ctx.fillStyle = metalGrad;
          ctx.fillRect(p.x, p.y, p.w, p.h);

          ctx.fillStyle = "#fff3b0";
          ctx.fillRect(p.x + 2, p.y, p.w - 4, 2);

          // Mechanical truss notches & rivets
          ctx.strokeStyle = "#f3d27d";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(p.x, p.y, p.w, p.h);

          ctx.fillStyle = "#f4d993";
          for (let rx = p.x + 12; rx < p.x + p.w - 8; rx += 26) {
            ctx.beginPath();
            ctx.arc(rx, p.y + p.h * 0.5, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // Botanical soil planter bed / landing area with moss cap & brass frame
          ctx.fillStyle = "rgba(4, 12, 9, 0.45)";
          ctx.fillRect(p.x + 4, p.y + p.h, p.w - 8, 6);

          ctx.fillStyle = "#263830";
          ctx.fillRect(p.x, p.y, p.w, p.h);
          ctx.fillStyle = "#40916c";
          ctx.fillRect(p.x, p.y, p.w, 8);
          ctx.fillStyle = "#95d5b2";
          ctx.fillRect(p.x, p.y, p.w, 3);
          ctx.strokeStyle = "#cfa255";
          ctx.lineWidth = 2;
          ctx.strokeRect(p.x, p.y, p.w, p.h);
        }

        // Landing pad corner bollards
        if (p.kind === "landing") {
          ctx.fillStyle = "#e9c46a";
          ctx.fillRect(p.x + 2, p.y - 6, 5, 6);
          ctx.fillRect(p.x + p.w - 7, p.y - 6, 5, 6);
        }
      });
      ctx.restore();
    }

    _drawBottomHazard(ctx, W, H, elapsed) {
      const hazardY = H - 44;
      ctx.save();
      // Unrecoverable conservatory acid/bramble sump trench along bottom edge
      ctx.fillStyle = "rgba(18, 44, 24, 0.88)";
      ctx.fillRect(36, hazardY, W - 72, 16);

      const glowAlpha = 0.28 + Math.sin(elapsed * 4.2) * 0.1;
      ctx.fillStyle = `rgba(105, 219, 124, ${glowAlpha})`;
      ctx.fillRect(36, hazardY, W - 72, 6);

      ctx.strokeStyle = "#e76f51";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(36, hazardY);
      ctx.lineTo(W - 36, hazardY);
      ctx.stroke();

      // Lightweight thorn / glass shard teeth across the sump rim
      ctx.fillStyle = "#95d5b2";
      for (let x = 44; x < W - 44; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, hazardY + 8);
        ctx.lineTo(x + 7, hazardY - 3);
        ctx.lineTo(x + 14, hazardY + 8);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    _drawMechanicalGauges(ctx, gauges, elapsed) {
      ctx.save();
      for (const g of gauges) {
        ctx.fillStyle = "#182c25";
        ctx.strokeStyle = "#d4a359";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(g.x, g.y, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const needleAngle = -Math.PI * 0.75 + Math.sin(elapsed * 2.1 + g.x) * 0.65;
        ctx.strokeStyle = "#e76f51";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(g.x, g.y);
        ctx.lineTo(g.x + Math.cos(needleAngle) * 9, g.y + Math.sin(needleAngle) * 9);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawFloraProps(ctx, props, elapsed) {
      const sprite = this.assets.get("pressedFlora");
      ctx.save();
      for (const prop of props) {
        if (prop.kind === "pressed" && sprite) {
          const swayAngle = Math.sin(elapsed * 1.35 + prop.x * 0.02) * 0.045;
          ctx.save();
          ctx.translate(prop.x, prop.y + 18);
          ctx.rotate(swayAngle);
          ctx.drawImage(sprite, -22, -44, 44, 44);
          ctx.restore();
        } else if (prop.kind === "fern") {
          for (let f = -2; f <= 2; f += 1) {
            const sway = Math.sin(elapsed * 1.7 + prop.x * 0.02 + f * 0.85) * 3.2;
            ctx.strokeStyle = prop.hue;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.moveTo(prop.x, prop.y + 32);
            ctx.quadraticCurveTo(
              prop.x + f * 8 + sway,
              prop.y + 10,
              prop.x + f * 15 + sway,
              prop.y - 4 + Math.abs(f) * 3
            );
            ctx.stroke();
          }
        } else {
          const sway = Math.sin(elapsed * 1.8 + prop.x * 0.03) * 2.8;
          const bloomBreath = 1 + Math.sin(elapsed * 2.5 + prop.x * 0.04) * 0.09;
          ctx.strokeStyle = "#52b788";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(prop.x, prop.y + 32);
          ctx.quadraticCurveTo(prop.x + sway, prop.y + 8, prop.x + sway, prop.y - 6);
          ctx.stroke();

          ctx.fillStyle = prop.hue;
          for (let a = 0; a < 5; a += 1) {
            const angle = (a / 5) * Math.PI * 2 + elapsed * 0.3;
            const px = prop.x + sway + Math.cos(angle) * 6.5 * bloomBreath;
            const py = prop.y - 8 + Math.sin(angle) * 6.5 * bloomBreath;
            ctx.beginPath();
            ctx.arc(px, py, 4.4 * bloomBreath, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = "#fff3b0";
          ctx.beginPath();
          ctx.arc(prop.x + sway, prop.y - 8, 3.2, 0, Math.PI * 2);
          ctx.fill();

          // Rising golden pollen glint above blooming flower
          const drift = ((elapsed * 0.5 + prop.x * 0.01) % 1);
          ctx.fillStyle = `rgba(255, 243, 176, ${(1 - drift) * 0.65})`;
          ctx.beginPath();
          ctx.arc(prop.x + sway + Math.sin(elapsed * 3 + prop.x) * 4, prop.y - 14 - drift * 14, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    _drawSolenoidConnections(ctx, solenoids, pinLocks, elapsed) {
      const lockById = new Map(pinLocks.map((lock) => [lock.id, lock]));
      ctx.save();
      for (const sol of solenoids) {
        const lock = lockById.get(sol.targetLockId);
        if (!lock) continue;

        const sx = sol.x + 24;
        const sy = sol.y + 15;
        const lx = lock.x + 23;
        const ly = lock.y + 30;
        const midX = (sx + lx) * 0.5;
        const midY = Math.max(sy, ly) + 32;

        ctx.strokeStyle = sol.activated
          ? "rgba(82, 183, 136, 0.72)"
          : sol.aligned
            ? "rgba(233, 196, 106, 0.55)"
            : "rgba(201, 111, 59, 0.35)";
        ctx.lineWidth = sol.activated ? 3 : 2;
        ctx.setLineDash(sol.activated ? [] : [6, 6]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(midX, midY, lx, ly);
        ctx.stroke();
        ctx.setLineDash([]);

        if (sol.activated) {
          const t = (elapsed * 0.85) % 1;
          const inv = 1 - t;
          const px = inv * inv * sx + 2 * inv * t * midX + t * t * lx;
          const py = inv * inv * sy + 2 * inv * t * midY + t * t * ly;
          ctx.fillStyle = "#d8f3dc";
          ctx.beginPath();
          ctx.arc(px, py, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    _drawSolenoids(ctx, solenoids, elapsed, nearestSolenoid = null, appState = null) {
      const sprite = this.assets.get("solenoid");
      const dirAngles = { up: -Math.PI / 2, right: 0, down: Math.PI / 2, left: Math.PI };
      const dirArrows = { up: "↑", right: "→", down: "↓", left: "←" };

      ctx.save();
      for (const sol of solenoids) {
        const cx = sol.x + 24;
        const cy = sol.y + 15;
        const isNearby =
          nearestSolenoid &&
          nearestSolenoid.id === sol.id &&
          appState === GAME_CONFIG.STATES.PLAYING;

        if (sol.activated || sol.aligned) {
          const pulse = 0.45 + Math.sin(elapsed * 4.5) * 0.25;
          ctx.fillStyle = sol.activated
            ? `rgba(82, 183, 136, ${pulse * 0.34})`
            : `rgba(233, 196, 106, ${pulse * 0.26})`;
          ctx.beginPath();
          ctx.arc(cx, cy, 40, 0, Math.PI * 2);
          ctx.fill();

          // Lightweight rotating flux arcs around glowing coil
          const rot = elapsed * (sol.activated ? 1.8 : 1.1);
          ctx.strokeStyle = sol.activated
            ? "rgba(149, 213, 178, 0.55)"
            : "rgba(233, 196, 106, 0.45)";
          ctx.lineWidth = 1.6;
          for (let k = 0; k < 2; k += 1) {
            const a0 = rot + k * Math.PI;
            ctx.beginPath();
            ctx.arc(cx, cy, 34, a0, a0 + 0.95);
            ctx.stroke();
          }
        }

        if (sprite) {
          ctx.drawImage(sprite, sol.x - 10, sol.y - 8, 68, 46);
        } else {
          ctx.fillStyle = "#243a33";
          ctx.strokeStyle = "#d4a359";
          ctx.lineWidth = 2;
          ctx.fillRect(sol.x, sol.y, 48, 30);
          ctx.strokeRect(sol.x, sol.y, 48, 30);
        }

        // Directional Alignment Dial mounted above the solenoid coil
        const dialX = cx;
        const dialY = sol.y - 18;
        const dialR = 13;

        ctx.fillStyle = "#0e211b";
        ctx.strokeStyle = sol.activated
          ? "#52b788"
          : sol.aligned
            ? "#95d5b2"
            : "#e9c46a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(dialX, dialY, dialR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Target alignment chevron indicator on outer dial rim
        const targetAngle = dirAngles[sol.targetDir] ?? 0;
        const tx = dialX + Math.cos(targetAngle) * (dialR + 4);
        const ty = dialY + Math.sin(targetAngle) * (dialR + 4);
        ctx.fillStyle = sol.aligned ? "#52b788" : "#ffd166";
        ctx.beginPath();
        ctx.arc(tx, ty, 3.6, 0, Math.PI * 2);
        ctx.fill();

      const curAngle = dirAngles[sol.currentDir] ?? -Math.PI / 2;
      ctx.strokeStyle = sol.activated
        ? "#95d5b2"
        : sol.aligned
          ? "#52b788"
          : "#e76f51";
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(dialX, dialY);
      ctx.lineTo(
        dialX + Math.cos(curAngle) * (dialR - 3),
        dialY + Math.sin(curAngle) * (dialR - 3)
      );
      ctx.stroke();

      // Successful pulse ripple animation & completion burst rings
      const ps = sol.pulseSession;
      if (ps && ps.hitFlash > 0) {
        const pProg = 1 - ps.hitFlash / 0.42;
        ctx.strokeStyle = `rgba(116, 198, 157, ${1 - pProg})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 24 + pProg * 36, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (ps && ps.completionBurst > 0) {
        const cProg = 1 - ps.completionBurst / 0.9;
        ctx.strokeStyle = `rgba(233, 196, 106, ${1 - cProg})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(cx, cy, 26 + cProg * 62, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(149, 213, 178, ${(1 - cProg) * 0.85})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 18 + cProg * 44, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Solenoid label tag below coil
      ctx.fillStyle = "rgba(10, 24, 19, 0.88)";
      ctx.fillRect(sol.x - 2, sol.y + 30, 52, 13);
      ctx.fillStyle = sol.activated ? "#95d5b2" : sol.aligned ? "#e9c46a" : "#9eb9ab";
      ctx.font = "600 9px ui-monospace, SFMono-Regular, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(sol.id || sol.label || "SOL", cx, sol.y + 39);

      // Active Pulse-Driven Rhythm HUD above solenoid
      const isPulseActive = ps && ps.active && !sol.activated;
      if (isPulseActive) {
        const barW = 148;
        const barH = 14;
        const shakeX = ps.missFlash > 0 ? Math.sin(elapsed * 55) * 4 : 0;
        const barX = cx - barW * 0.5 + shakeX;
        const barY = dialY - 40;

        // 1. Rhythm sequence indicators (pip dots per required pulse)
        const pipSpacing = 18;
        const pipsStartX = cx - ((ps.requiredPulses - 1) * pipSpacing) * 0.5;
        const pipY = barY - 14;
        for (let i = 0; i < ps.requiredPulses; i += 1) {
          const px = pipsStartX + i * pipSpacing;
          const isDone = i < ps.completedPulses;
          const isNext = i === ps.completedPulses;

          ctx.fillStyle = ps.missFlash > 0
            ? "#e76f51"
            : isDone
              ? "#52b788"
              : isNext
                ? "#e9c46a"
                : "#182c25";
          ctx.strokeStyle = isDone ? "#d8f3dc" : isNext ? "#fff3b0" : "#7d5622";
          ctx.lineWidth = isNext ? 2 : 1.4;
          ctx.beginPath();
          ctx.arc(px, pipY, isNext ? 5.5 : 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // 2. Visible Timing Indicator track + sweet-spot target zone
        ctx.fillStyle = ps.missFlash > 0 ? "rgba(72, 24, 20, 0.94)" : "rgba(10, 24, 19, 0.94)";
        ctx.strokeStyle = ps.missFlash > 0 ? "#e76f51" : ps.hitFlash > 0 ? "#74c69d" : "#cfa255";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW, barH, 4);
        ctx.fill();
        ctx.stroke();

        // Target sweet-spot zone centered at 0.5
        const zoneW = ps.windowHalf * 2 * barW;
        const zoneX = barX + barW * 0.5 - zoneW * 0.5;
        ctx.fillStyle = ps.hitFlash > 0 ? "rgba(116, 198, 157, 0.72)" : "rgba(82, 183, 136, 0.42)";
        ctx.fillRect(zoneX, barY + 2, zoneW, barH - 4);

        // Center beat tick line
        ctx.strokeStyle = "#d8f3dc";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(barX + barW * 0.5, barY + 1);
        ctx.lineTo(barX + barW * 0.5, barY + barH - 1);
        ctx.stroke();

        // Moving timing cursor
        const cursorX = barX + 4 + ps.cursorPos * (barW - 8);
        const inZone = Math.abs(ps.cursorPos - 0.5) <= ps.windowHalf;
        ctx.fillStyle = ps.missFlash > 0 ? "#ff9b85" : inZone ? "#fff3b0" : "#e9c46a";
        ctx.fillRect(cursorX - 2.5, barY - 2, 5, barH + 4);

        // 3. Pulse Progress Bar directly under timing bar
        const progY = barY + barH + 4;
        const progH = 6;
        const ratio = Math.min(1, ps.completedPulses / ps.requiredPulses);
        ctx.fillStyle = "rgba(10, 24, 19, 0.9)";
        ctx.fillRect(barX, progY, barW, progH);
        const progGrad = ctx.createLinearGradient(barX, progY, barX + barW, progY);
        progGrad.addColorStop(0, "#52b788");
        progGrad.addColorStop(1, "#e9c46a");
        ctx.fillStyle = progGrad;
        ctx.fillRect(barX + 1, progY + 1, (barW - 2) * ratio, progH - 2);
        ctx.strokeStyle = "rgba(207, 162, 85, 0.5)";
        ctx.lineWidth = 1;
        ctx.strokeRect(barX, progY, barW, progH);

        // Compact prompt label above pips
        ctx.fillStyle = "#edf7f1";
        ctx.font = "600 9.5px ui-monospace, SFMono-Regular, Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(
          ps.patternLabel ? `${ps.patternLabel} · [E]/Click` : "[E] / Click on Green Zone",
          cx,
          pipY - 10
        );
      }

      // Feedback banner (aligned / misaligned / pulse hit / miss / completion)
      if (sol.feedback && sol.feedback.timer > 0) {
        const palette = {
          aligned: { bg: "rgba(16, 48, 36, 0.95)", border: "#52b788", text: "#d8f3dc" },
          misaligned: { bg: "rgba(56, 26, 20, 0.95)", border: "#e76f51", text: "#ffd6cc" },
          activated: { bg: "rgba(18, 52, 34, 0.96)", border: "#e9c46a", text: "#fff3b0" }
        }[sol.feedback.type] || { bg: "rgba(10, 24, 19, 0.92)", border: "#e9c46a", text: "#edf7f1" };

        ctx.font = "700 10.5px ui-monospace, SFMono-Regular, Consolas, monospace";
        const textW = Math.max(120, ctx.measureText(sol.feedback.text).width + 18);
        const bx = cx - textW * 0.5;
        const by = isPulseActive ? dialY - 86 : dialY - 40;

        ctx.fillStyle = palette.bg;
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(bx, by, textW, 20, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = palette.text;
        ctx.textAlign = "center";
        ctx.fillText(sol.feedback.text, cx, by + 13.5);
      } else if (isNearby && !sol.activated && !isPulseActive) {
        // Interaction prompt when player approaches a solenoid
        const pulseDesc = ps && ps.patternLabel ? ps.patternLabel : `${ps ? ps.requiredPulses : 2} Beats`;
        const promptText = sol.aligned
          ? `[E] / Click · Start ${pulseDesc}`
          : `[E] / Click · Align (${dirArrows[sol.currentDir]} → ${dirArrows[sol.targetDir]})`;

        ctx.font = "600 10.5px ui-monospace, SFMono-Regular, Consolas, monospace";
        const pw = Math.max(148, ctx.measureText(promptText).width + 18);
        const px = cx - pw * 0.5;
        const py = dialY - 40;

        ctx.fillStyle = "rgba(11, 27, 22, 0.94)";
        ctx.strokeStyle = sol.aligned ? "#52b788" : "#e9c46a";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(px, py, pw, 20, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = sol.aligned ? "#b7e4c7" : "#f3d27d";
        ctx.textAlign = "center";
        ctx.fillText(promptText, cx, py + 13.5);
      }
    }
    ctx.restore();
  }

    _drawPinLocks(ctx, pinLocks, elapsed) {
      ctx.save();
      for (const lock of pinLocks) {
        const lx = lock.x + 23;
        const ly = lock.y + 30;
        const u = lock.unlockProgress || 0;
        const pinAngle = lock.pinAngle || 0;

        // Ambient floral/brass aura
        if (lock.activated) {
          const glowPulse = 0.28 + Math.sin(elapsed * 3.5 + lock.x) * 0.1;
          const aura = ctx.createRadialGradient(lx, ly, 4, lx, ly, 44);
          aura.addColorStop(0, `rgba(149, 213, 178, ${glowPulse + 0.25})`);
          aura.addColorStop(0.6, `rgba(233, 196, 106, ${glowPulse * 0.65})`);
          aura.addColorStop(1, "rgba(82, 183, 136, 0)");
          ctx.fillStyle = aura;
          ctx.beginPath();
          ctx.arc(lx, ly, 44, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const beaconAlpha = 0.16 + Math.sin(elapsed * 3 + lock.x) * 0.08;
          ctx.strokeStyle = `rgba(233, 196, 106, ${beaconAlpha + 0.25})`;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(lx, ly, 34, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Brass lock pedestal housing
        ctx.fillStyle = lock.activated ? "#18362a" : "#22332d";
        ctx.strokeStyle = lock.activated ? "#74c69d" : "#cfa255";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(lock.x - 2, lock.y + 2, 50, 56, 8);
        ctx.fill();
        ctx.stroke();

        // Top vertical tumbler pins rising to shear line on unlock
        const pinCount = Math.max(1, lock.pins || 1);
        const pinSpan = 28;
        const pinStartX = lx - pinSpan * 0.5;
        const pinStep = pinCount > 1 ? pinSpan / (pinCount - 1) : 0;
        for (let i = 0; i < pinCount; i += 1) {
          const px = pinCount === 1 ? lx : pinStartX + i * pinStep;
          const lift = u * 7;
          ctx.fillStyle = lock.activated ? "#95d5b2" : "#e9c46a";
          ctx.fillRect(px - 2, lock.y + 7 - lift * 0.5, 4, 10);
        }

        // Rotating pin gear ring around lock core
        const ringY = ly + 6;
        ctx.save();
        ctx.translate(lx, ringY);
        ctx.rotate(pinAngle);
        ctx.strokeStyle = lock.activated ? "#95d5b2" : "#d4a359";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.stroke();

        for (let p = 0; p < pinCount; p += 1) {
          const a = (p / pinCount) * Math.PI * 2;
          const rx = Math.cos(a) * 17;
          const ry = Math.sin(a) * 17;
          ctx.fillStyle = lock.activated ? "#d8f3dc" : "#e9c46a";
          ctx.beginPath();
          ctx.arc(rx, ry, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Opening mechanical petals (6 brass-rimmed leaves hinged around core)
        const mechPetalCount = 6;
        const openSpread = 0.22 + u * 0.9;
        for (let m = 0; m < mechPetalCount; m += 1) {
          const baseAngle = (m / mechPetalCount) * Math.PI * 2 - Math.PI / 2;
          ctx.save();
          ctx.translate(lx, ringY);
          ctx.rotate(baseAngle + (1 - u) * 0.2);
          ctx.fillStyle = lock.activated ? "#52b788" : "#6c522c";
          ctx.strokeStyle = lock.activated ? "#e9c46a" : "#b08444";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(0, -6 - openSpread * 9, 4.2, 7.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Glowing inner conservatory flower (blooms brightly when unlocked)
        const flowerScale = 0.32 + u * 0.72;
        ctx.save();
        ctx.translate(lx, ringY);
        ctx.scale(flowerScale, flowerScale);
        const blossomColor = lock.activated ? "#b7e4c7" : "#4d6b5e";
        for (let b = 0; b < 5; b += 1) {
          const ba = (b / 5) * Math.PI * 2 + elapsed * (lock.activated ? 0.45 : 0);
          ctx.fillStyle = blossomColor;
          ctx.beginPath();
          ctx.arc(Math.cos(ba) * 6.5, Math.sin(ba) * 6.5, 4.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = lock.activated ? "#fff3b0" : "#9eb9ab";
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();
        if (lock.activated) {
          ctx.strokeStyle = `rgba(255, 243, 176, ${0.4 + Math.sin(elapsed * 4 + lock.x) * 0.25})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(0, 0, 11.5, elapsed * 1.4, elapsed * 1.4 + 1.4);
          ctx.stroke();
        }
        ctx.restore();

        // Pin-lock location label badge
        ctx.fillStyle = "rgba(10, 24, 19, 0.94)";
        ctx.strokeStyle = lock.activated ? "#52b788" : "#e9c46a";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.roundRect(lock.x - 14, lock.y - 22, 74, 16, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = lock.activated ? "#b7e4c7" : "#e9c46a";
        ctx.font = "600 9.5px ui-monospace, SFMono-Regular, Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(`${lock.pins}-PIN ${lock.activated ? "OPEN" : "LOCKED"}`, lx, lock.y - 11);

        // Fresh unlock celebration banner
        if (lock.justUnlockedTimer > 0) {
          ctx.fillStyle = "rgba(18, 52, 34, 0.96)";
          ctx.strokeStyle = "#e9c46a";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(lx - 58, lock.y - 44, 116, 18, 5);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = "#fff3b0";
          ctx.font = "700 9.5px ui-monospace, SFMono-Regular, Consolas, monospace";
          ctx.fillText("PIN-LOCK ACTIVATED!", lx, lock.y - 32);
        }
      }
      ctx.restore();
    }

    _drawExitArch(ctx, exitGate, elapsed, exitUnlocked = false, objectives = null) {
      ctx.save();
      const glow = (exitUnlocked ? 0.42 : 0.14) + Math.sin(elapsed * 2.4) * 0.08;
      ctx.fillStyle = exitUnlocked
        ? `rgba(82, 183, 136, ${glow})`
        : `rgba(183, 228, 199, ${glow})`;
      ctx.beginPath();
      ctx.arc(exitGate.x, exitGate.y + 30, 42, Math.PI, 0);
      ctx.lineTo(exitGate.x + 42, exitGate.y + 80);
      ctx.lineTo(exitGate.x - 42, exitGate.y + 80);
      ctx.closePath();
      ctx.fill();

      // Locked brass barrier bars when exitUnlocked is false
      if (!exitUnlocked) {
        ctx.strokeStyle = "rgba(207, 162, 85, 0.72)";
        ctx.lineWidth = 3;
        for (let bx = -22; bx <= 22; bx += 22) {
          ctx.beginPath();
          ctx.moveTo(exitGate.x + bx, exitGate.y + 4);
          ctx.lineTo(exitGate.x + bx, exitGate.y + 78);
          ctx.stroke();
        }
      }

      ctx.strokeStyle = exitUnlocked ? "#74c69d" : "#e9c46a";
      ctx.lineWidth = 3;
      ctx.stroke();

      const lockProgress = objectives
        ? ` (${objectives.pinLocksActivated}/${objectives.totalPinLocks})`
        : "";
      ctx.fillStyle = exitUnlocked ? "#b7e4c7" : "#f3d27d";
      ctx.font = "600 11px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText(
        exitUnlocked ? "EXIT OPEN" : `EXIT LOCKED${lockProgress}`,
        exitGate.x,
        exitGate.y - 18
      );
      ctx.restore();
    }

    _drawSpawnSpecimenMarker(ctx, player, elapsed, appState) {
      ctx.save();

      const w = player.w || 28;
      const h = player.h || 42;
      const cx = player.x + w * 0.5;
      const bottomY = player.y + h;
      const facing = player.facing || 1;
      const anim = player.animState || "idle";
      const t = player.animTime || elapsed;

      // Soft botanical aura under feet when grounded or near spawn
      ctx.fillStyle = "rgba(82, 183, 136, 0.20)";
      ctx.beginPath();
      ctx.ellipse(cx, bottomY, 16, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Interact pulse ring on E press
      if (player.interactPulse > 0) {
        const progress = 1 - player.interactPulse / 0.45;
        ctx.strokeStyle = `rgba(233, 196, 106, ${1 - progress})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, player.y + h * 0.5, 18 + progress * 34, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Compute squash & stretch + posture per animation state
      let scaleX = 1;
      let scaleY = 1;
      let bobY = 0;
      let tilt = 0;
      let stride = 0;
      let armAngle = 0;
      let leafSweep = 0;

      if (anim === "walking") {
        stride = Math.sin(t * 14);
        bobY = -Math.abs(Math.cos(t * 14)) * 2.5;
        tilt = facing * 0.06;
        armAngle = stride * 0.55;
        leafSweep = -facing * 0.25 + stride * 0.12;
      } else if (anim === "jumping") {
        scaleX = 0.9;
        scaleY = 1.1;
        armAngle = -0.75;
        stride = 0.45;
        leafSweep = -facing * 0.35;
      } else if (anim === "falling") {
        scaleX = 1.06;
        scaleY = 0.95;
        armAngle = -1.1;
        stride = -0.35;
        leafSweep = -0.5;
      } else {
        // Idle breathing
        bobY = Math.sin(elapsed * 2.6) * 1.5;
        leafSweep = Math.sin(elapsed * 2.1) * 0.12;
      }

      if (player.landingSquash > 0) {
        const sq = player.landingSquash / 0.14;
        scaleX = 1 + 0.16 * sq;
        scaleY = 1 - 0.15 * sq;
      }

      ctx.translate(cx, bottomY + bobY);
      ctx.rotate(tilt);
      ctx.scale(scaleX, scaleY);

      // Articulated brass legs/boots
      ctx.strokeStyle = "#cfa255";
      ctx.lineWidth = 3.5;
      ctx.lineCap = "round";
      const leftHipX = -5;
      const rightHipX = 5;
      const legSwing = anim === "walking" ? stride * 7 : anim === "jumping" ? 3 : anim === "falling" ? -3 : 0;

      ctx.beginPath();
      ctx.moveTo(leftHipX, -11);
      ctx.lineTo(leftHipX - legSwing, -1);
      ctx.moveTo(rightHipX, -11);
      ctx.lineTo(rightHipX + legSwing, -1);
      ctx.stroke();

      // Brass boots
      ctx.fillStyle = "#e9c46a";
      ctx.fillRect(leftHipX - legSwing - 3.5, -3, 7, 3.5);
      ctx.fillRect(rightHipX + legSwing - 3.5, -3, 7, 3.5);

      // Copper coil backpack behind torso
      ctx.fillStyle = "#c96f3b";
      ctx.strokeStyle = "#7f3c18";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-facing * 14 - 4, -30, 8, 16, 2);
      ctx.fill();
      ctx.stroke();

      // Main glass-and-brass terrarium torso
      ctx.fillStyle = "#16382b";
      ctx.strokeStyle = "#e9c46a";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-12, -35, 24, 25, 6);
      ctx.fill();
      ctx.stroke();

      // Glowing pressed-flora core inside glass chamber
      ctx.fillStyle = anim === "jumping" ? "#d8f3dc" : "#74c69d";
      ctx.beginPath();
      ctx.arc(facing * 2, -23, 5.5, 0, Math.PI * 2);
      ctx.fill();

      // Visor eye glint indicating facing direction
      ctx.fillStyle = "#fff3b0";
      ctx.beginPath();
      ctx.arc(facing * 6, -28, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Articulated brass arm
      ctx.save();
      ctx.translate(facing * 3, -24);
      ctx.rotate(armAngle);
      ctx.strokeStyle = "#e9c46a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(facing * 7, 9);
      ctx.stroke();
      ctx.restore();

      // Botanical sprout antenna on crown
      ctx.save();
      ctx.translate(0, -35);
      ctx.rotate(leafSweep);
      ctx.strokeStyle = "#52b788";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -8);
      ctx.stroke();

      ctx.fillStyle = "#95d5b2";
      ctx.beginPath();
      ctx.ellipse(-4, -9, 5, 2.6, -0.4, 0, Math.PI * 2);
      ctx.ellipse(4, -10, 5, 2.6, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();

      if (appState === GAME_CONFIG.STATES.READY) {
        ctx.save();
        ctx.fillStyle = "rgba(237, 247, 241, 0.9)";
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText("AUTOMATON READY", cx, player.y - 12);
        ctx.restore();
      }
    }

    _drawSporeClouds(ctx, sporeState, elapsed) {
      if (!sporeState || !Array.isArray(sporeState.clouds)) return;

      ctx.save();
      for (const cloud of sporeState.clouds) {
        const isDanger = cloud.phase === "danger";
        const isWarning = cloud.phase === "warning";

        // Multi-puff radial green/amber haze
        const hazeColor = isDanger
          ? "64, 214, 104"
          : isWarning
            ? "224, 210, 88"
            : "149, 213, 178";
        const hazeAlpha = isDanger
          ? 0.36 + Math.sin(elapsed * 6) * 0.08
          : isWarning
            ? 0.24 + Math.sin(elapsed * 8) * 0.07
            : 0.14;

        const puffOffsets = [
          { dx: 0, dy: 0, s: 1.0 },
          { dx: -cloud.rx * 0.42, dy: 6, s: 0.72 },
          { dx: cloud.rx * 0.44, dy: -4, s: 0.74 }
        ];

        for (const puff of puffOffsets) {
          const px = cloud.x + puff.dx;
          const py = cloud.y + puff.dy;
          const rad = Math.max(cloud.rx, cloud.ry) * puff.s;
          const grad = ctx.createRadialGradient(px, py, 6, px, py, rad);
          grad.addColorStop(0, `rgba(${hazeColor}, ${hazeAlpha})`);
          grad.addColorStop(0.6, `rgba(${hazeColor}, ${hazeAlpha * 0.55})`);
          grad.addColorStop(1, `rgba(${hazeColor}, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(px, py, cloud.rx * puff.s, cloud.ry * puff.s, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Animated floating spore particles inside cloud
        for (const pt of cloud.particles) {
          const ptx = cloud.x + Math.cos(pt.angle) * cloud.rx * pt.distFrac;
          const pty = cloud.y + Math.sin(pt.angle * 1.15) * cloud.ry * pt.distFrac;
          ctx.fillStyle = isDanger
            ? "rgba(155, 255, 145, 0.9)"
            : isWarning
              ? "rgba(255, 243, 176, 0.85)"
              : "rgba(183, 228, 199, 0.6)";
          ctx.beginPath();
          ctx.arc(ptx, pty, isDanger ? pt.radius * 1.25 : pt.radius, 0, Math.PI * 2);
          ctx.fill();
        }

        // Phase perimeter & warning indicator before spores turn dangerous
        if (isWarning) {
          ctx.strokeStyle = "rgba(244, 196, 78, 0.82)";
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 5]);
          ctx.beginPath();
          ctx.ellipse(cloud.x, cloud.y, cloud.rx, cloud.ry, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = "rgba(54, 42, 14, 0.92)";
          ctx.strokeStyle = "#ffd166";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(cloud.x - 56, cloud.y - cloud.ry - 22, 112, 18, 5);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = "#fff3b0";
          ctx.font = "700 9.5px ui-monospace, SFMono-Regular, Consolas, monospace";
          ctx.textAlign = "center";
          ctx.fillText(`⚠ SPORE SURGE ${cloud.phaseRemaining.toFixed(1)}s`, cloud.x, cloud.y - cloud.ry - 10);
        } else if (isDanger) {
          ctx.strokeStyle = "rgba(105, 219, 124, 0.75)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(cloud.x, cloud.y, cloud.rx, cloud.ry, 0, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = "rgba(14, 44, 22, 0.92)";
          ctx.strokeStyle = "#69db7c";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(cloud.x - 48, cloud.y - cloud.ry - 22, 96, 18, 5);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = "#b2f2bb";
          ctx.font = "700 9.5px ui-monospace, SFMono-Regular, Consolas, monospace";
          ctx.textAlign = "center";
          ctx.fillText(`☠ TOXIC ${cloud.phaseRemaining.toFixed(1)}s`, cloud.x, cloud.y - cloud.ry - 10);
        }
      }
      ctx.restore();
    }

    _drawSporeScreenEffects(ctx, contamination, elapsed, W, H, appState) {
      if (!contamination || appState !== GAME_CONFIG.STATES.PLAYING) return;
      const ratio = contamination.current / contamination.max;
      if (!contamination.inDanger && ratio < 0.65) return;

      ctx.save();
      const pulse = 0.5 + Math.sin(elapsed * 7) * 0.25;
      const edgeAlpha = contamination.inDanger
        ? 0.22 + pulse * 0.14
        : (ratio - 0.65) * 0.45;

      const vignette = ctx.createRadialGradient(
        W * 0.5,
        H * 0.5,
        W * 0.26,
        W * 0.5,
        H * 0.5,
        W * 0.68
      );
      vignette.addColorStop(0, "rgba(64, 192, 87, 0)");
      vignette.addColorStop(1, `rgba(64, 192, 87, ${edgeAlpha})`);
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, W, H);

      if (contamination.inDanger) {
        ctx.fillStyle = "rgba(18, 48, 24, 0.92)";
        ctx.strokeStyle = "#69db7c";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(W * 0.5 - 140, 18, 280, 24, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#d8f5a2";
        ctx.font = "700 11px ui-monospace, SFMono-Regular, Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText("⚠ SPORE EXPOSURE · CONTAMINATION RISING", W * 0.5, 34);
      }
      ctx.restore();
    }

    _drawTutorialGuide(ctx, runtimeLevel, elapsed, W, H, appState) {
      const level = runtimeLevel.blueprint;
      if (!level.isTutorial || appState !== GAME_CONFIG.STATES.PLAYING) return;

      ctx.save();

      // Subtle in-world conservatory zone signposts
      for (const zone of level.tutorialZones || []) {
        ctx.font = "600 9.5px ui-monospace, SFMono-Regular, Consolas, monospace";
        const w = ctx.measureText(zone.text).width + 16;
        const x = zone.x - w * 0.5;
        const y = zone.y;

        ctx.fillStyle = "rgba(10, 26, 20, 0.80)";
        ctx.strokeStyle = "rgba(207, 162, 85, 0.45)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(x, y, w, 18, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#d8f3dc";
        ctx.textAlign = "center";
        ctx.fillText(zone.text, zone.x, y + 12.5);
      }

      // Context-aware guided instruction banner at bottom-center of floor frame
      const player = runtimeLevel.player;
      const sol = runtimeLevel.solenoids[0];
      let guideText =
        "Step 1/5 · Use [A]/[D] or [←]/[→] to walk, and [Space]/[W] to jump onto the platform.";

      if (runtimeLevel.objectives.exitUnlocked) {
        guideText =
          "Step 5/5 · Pin-Lock Open! Cross the 2s glass tile, watch the spore drift, and enter EXIT OPEN.";
      } else if (sol && sol.pulseSession && sol.pulseSession.active) {
        guideText =
          "Step 4/5 · Press [E] or Click when the cursor hits the green center zone (2 beats).";
      } else if (sol && sol.aligned && !sol.activated) {
        guideText =
          "Step 3/5 · Aligned! Press [E] or Click SOL-A1 to begin the 2-beat rhythmic pulse.";
      } else if (player.x + player.w > 410) {
        guideText =
          "Step 2/5 · Approach SOL-A1 and press [E] or Click to aim the coil arrow (→) at the Pin-Lock.";
      }

      ctx.font = "600 11px ui-monospace, SFMono-Regular, Consolas, monospace";
      const boxW = Math.min(W - 120, ctx.measureText(guideText).width + 28);
      const boxX = W * 0.5 - boxW * 0.5;
      const boxY = H - 30;

      ctx.fillStyle = "rgba(9, 23, 18, 0.92)";
      ctx.strokeStyle = "#e9c46a";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, 24, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fff3b0";
      ctx.textAlign = "center";
      ctx.fillText(guideText, W * 0.5, boxY + 15.5);

      ctx.restore();
    }

    _drawSafeZoneMarkers(ctx, safeZones) {
      if (!safeZones || safeZones.length === 0) return;
      ctx.save();
      for (const zone of safeZones) {
        ctx.font = "700 9px ui-monospace, SFMono-Regular, Consolas, monospace";
        const w = ctx.measureText(zone.label).width + 16;
        const x = zone.x - w * 0.5;
        const y = zone.y;

        ctx.fillStyle = "rgba(13, 42, 31, 0.88)";
        ctx.strokeStyle = "#74c69d";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(x, y, w, 16, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#b7e4c7";
        ctx.textAlign = "center";
        ctx.fillText(zone.label, zone.x, y + 11);
      }
      ctx.restore();
    }

    _drawPollenMotes(ctx) {
      ctx.save();
      ctx.fillStyle = "rgba(244, 219, 147, 0.58)";
      for (const mote of this.motes) {
        ctx.beginPath();
        ctx.arc(mote.x, mote.y, mote.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawVictoryPetals(ctx) {
      if (!this.victoryPetals || this.victoryPetals.length === 0) return;
      ctx.save();
      for (const petal of this.victoryPetals) {
        ctx.save();
        ctx.translate(petal.x, petal.y);
        ctx.rotate(petal.rot);
        ctx.fillStyle = petal.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, petal.size, petal.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    _drawConservatoryPerimeterFrame(ctx, W, H) {
      ctx.save();
      ctx.strokeStyle = "rgba(233, 196, 106, 0.38)";
      ctx.lineWidth = 2;
      ctx.strokeRect(6, 6, W - 12, H - 12);
      ctx.restore();
    }
  }

  /* -------------------------------------------------------------------------
   * 7. Centralized Game State Manager
   * ---------------------------------------------------------------------- */
  class GameStateManager {
    constructor(levelRegistry) {
      this.levelRegistry = levelRegistry;
      this.validStates = new Set(Object.values(GAME_CONFIG.STATES));
      this.currentState = GAME_CONFIG.STATES.LOADING;
      this.previousState = null;
      this.activeLevelId = 1;
      this.statePayload = {};
      this.subscribers = new Set();
      this.runtimeLevel = this.resetLevelState(1);
    }

    subscribe(listener) {
      this.subscribers.add(listener);
      return () => this.subscribers.delete(listener);
    }

    getState() {
      return this.currentState;
    }

    getRuntimeLevel() {
      return this.runtimeLevel;
    }

    /**
     * Separate function dedicated to changing the active game state.
     */
    changeState(nextState, payload = {}) {
      if (!this.validStates.has(nextState)) {
        throw new Error(`Invalid game state: ${String(nextState)}`);
      }
      const prevState = this.currentState;
      this.previousState = prevState;
      this.currentState = nextState;
      this.statePayload = { ...payload };

      if (this.runtimeLevel && this.runtimeLevel.player) {
        const statusByState = {
          [GAME_CONFIG.STATES.READY]: "Nominal · Ready",
          [GAME_CONFIG.STATES.PLAYING]: "Nominal · Active",
          [GAME_CONFIG.STATES.PAUSED]: "Suspended · Paused",
          [GAME_CONFIG.STATES.LEVEL_COMPLETE]: "Specimen Secured",
          [GAME_CONFIG.STATES.GAME_OVER]: payload.statusLabel || "Contaminated · Offline"
        };
        if (statusByState[nextState]) {
          this.runtimeLevel.player.status = statusByState[nextState];
        }
      }

      this._notify(prevState, nextState);
      return this.currentState;
    }

    /**
     * Separate function dedicated to resetting game & level state cleanly.
     */
    resetState(targetState = GAME_CONFIG.STATES.MAIN_MENU, levelId = null) {
      const targetLevelId = levelId !== null ? levelId : this.activeLevelId;
      this.resetLevelState(targetLevelId);
      this.statePayload = {};
      return this.changeState(targetState);
    }

    /**
     * Builds a fresh, isolated runtime snapshot for any of the 8 levels.
     */
    resetLevelState(levelId = this.activeLevelId) {
      const blueprint = this.levelRegistry.getById(levelId);
      this.activeLevelId = blueprint.id;

      const freshSolenoids = blueprint.solenoids.map((sol, index) => {
        const currentDir = sol.currentDir || "up";
        const targetDir = sol.targetDir || "right";
        const basePulseCfg = SolenoidSystem.getPulseConfig(blueprint.id);
        const pulseCfg = sol.pulsePattern ? { ...basePulseCfg, ...sol.pulsePattern } : basePulseCfg;
        return {
          ...sol,
          id: sol.label || `SOL-${blueprint.id}-${index + 1}`,
          currentDir,
          targetDir,
          targetLockId: sol.targetLockId || null,
          aligned: currentDir === targetDir,
          activated: false,
          energized: false,
          initialEnergized: false,
          plungerOffset: 0,
          cooldown: 0,
          feedback: null,
          pulseSession: {
            active: false,
            completedPulses: 0,
            requiredPulses: pulseCfg.requiredPulses,
            beatPeriod: pulseCfg.beatPeriod,
            windowHalf: pulseCfg.windowHalf,
            patternLabel: pulseCfg.patternLabel || null,
            timer: 0,
            cursorPos: 0,
            lastHitSweep: -1,
            hitFlash: 0,
            missFlash: 0,
            completionBurst: 0
          }
        };
      });

      const freshPinLocks = blueprint.pinLocks.map((lock, index) => ({
        ...lock,
        id: lock.label || `LOCK-${blueprint.id}-${index + 1}`,
        activated: false,
        unlockProgress: 0,
        pinAngle: index * 0.6,
        bloomGlow: 0,
        justUnlockedTimer: 0
      }));

      const freshUnstableTiles = blueprint.platforms
        .map((platform, platformIndex) => ({ platform, platformIndex }))
        .filter(({ platform }) => platform.unstable)
        .map(({ platform, platformIndex }, idx) => ({
          id: `TILE-${blueprint.id}-${idx + 1}`,
          platformIndex,
          x: platform.x,
          y: platform.y,
          w: platform.w,
          h: platform.h,
          integrity: 100,
          status: "intact",
          countdown: 2.0,
          maxCountdown: 2.0,
          shakeOffsetX: 0,
          shakeOffsetY: 0,
          crumbleParticles: []
        }));

      this.runtimeLevel = {
        id: blueprint.id,
        blueprint,
        player: {
          x: blueprint.spawn.x - 14,
          y: blueprint.spawn.y,
          w: 28,
          h: 42,
          vx: 0,
          vy: 0,
          facing: 1,
          grounded: false,
          coyoteTimer: 0,
          jumpBufferTimer: 0,
          animState: "idle",
          animTime: 0,
          landingSquash: 0,
          interactPulse: 0,
          stepTimer: 0,
          stepParity: 0,
          status: "Nominal · Ready"
        },
        objectives: {
          pinLocksActivated: 0,
          totalPinLocks: freshPinLocks.length,
          exitUnlocked: freshPinLocks.length === 0,
          floraSpecimen: blueprint.floraSpecies,
          completed: false
        },
        solenoids: freshSolenoids,
        pinLocks: freshPinLocks,
        contamination: {
          current: blueprint.initialContamination,
          initial: blueprint.initialContamination,
          max: 100,
          inDanger: false
        },
        unstableTiles: freshUnstableTiles,
        sporeState: SporeSystem.createInitialSporeState(blueprint)
      };

      return this.runtimeLevel;
    }

    _notify(previousState, currentState) {
      const snapshot = {
        previousState,
        currentState,
        payload: this.statePayload,
        runtimeLevel: this.runtimeLevel
      };
      for (const listener of this.subscribers) {
        listener(snapshot);
      }
    }
  }

  /* -------------------------------------------------------------------------
   * 8. Player Controller (Smooth Easy-Difficulty Movement, Jump & Collisions)
   * ---------------------------------------------------------------------- */
  class PlayerController {
    constructor(audioManager, platformSystem) {
      this.audio = audioManager;
      this.platformSystem = platformSystem || new PlatformSystem();
      this.bounds = Object.freeze({
        leftWall: 36,
        rightWall: GAME_CONFIG.LOGICAL_WIDTH - 36,
        ceiling: 12,
        floor: GAME_CONFIG.LOGICAL_HEIGHT - 30,
        hazardY: GAME_CONFIG.LOGICAL_HEIGHT - 44
      });
      this.physics = Object.freeze({
        moveSpeed: 295,
        groundAccel: 2400,
        groundDecel: 2200,
        airAccel: 1850,
        airDecel: 950,
        gravity: 1350,
        jumpVelocity: -640,
        maxFallSpeed: 760,
        coyoteTime: 0.12,
        jumpBufferTime: 0.12
      });
    }

    _moveToward(current, target, maxDelta) {
      if (Math.abs(target - current) <= maxDelta) return target;
      return current + Math.sign(target - current) * maxDelta;
    }

    update(runtimeLevel, input, dt) {
      const player = runtimeLevel.player;
      const p = this.physics;
      const b = this.bounds;

      // 1. Horizontal input & smooth velocity interpolation
      const moveDir = (input.isRightDown() ? 1 : 0) - (input.isLeftDown() ? 1 : 0);
      if (moveDir !== 0) {
        player.facing = moveDir;
      }

      const targetVx = moveDir * p.moveSpeed;
      const accel = player.grounded
        ? moveDir !== 0
          ? p.groundAccel
          : p.groundDecel
        : moveDir !== 0
          ? p.airAccel
          : p.airDecel;
      player.vx = this._moveToward(player.vx, targetVx, accel * dt);

      // 2. Coyote time & jump buffering for forgiving Easy-difficulty jumping
      player.coyoteTimer = player.grounded
        ? p.coyoteTime
        : Math.max(0, player.coyoteTimer - dt);

      if (input.consumeJumpPressed()) {
        player.jumpBufferTimer = p.jumpBufferTime;
      } else {
        player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
      }

      if (player.jumpBufferTimer > 0 && player.coyoteTimer > 0) {
        player.vy = p.jumpVelocity;
        player.grounded = false;
        player.coyoteTimer = 0;
        player.jumpBufferTimer = 0;
        this.audio.playCue("jump");
      }

      if (input.consumeJumpReleased() && player.vy < -220) {
        player.vy *= 0.68;
      }

      // 3. Gravity
      player.vy = Math.min(p.maxFallSpeed, player.vy + p.gravity * dt);

      const solids = this.platformSystem.getActivePlatforms(runtimeLevel);

      // 4. Horizontal movement + wall & solid platform collision
      player.x += player.vx * dt;
      this.platformSystem.resolveHorizontal(player, solids, b);

      // 5. Vertical movement + ground detection & solid platform collision
      const wasGrounded = player.grounded;
      const prevVy = player.vy;
      const prevBottom = player.y + player.h;
      player.y += player.vy * dt;
      this.platformSystem.resolveVertical(player, solids, b, prevBottom);

      if (!wasGrounded && player.grounded) {
        player.landingSquash = 0.14;
        if (prevVy > 130) {
          this.audio.playCue("land");
        }
      }

      // 6. Animation state, movement footstep cues & timers
      player.animTime += dt;
      player.landingSquash = Math.max(0, player.landingSquash - dt);
      player.interactPulse = Math.max(0, player.interactPulse - dt);

      if (player.grounded && Math.abs(player.vx) > 55) {
        player.stepTimer = (player.stepTimer || 0) - dt;
        if (player.stepTimer <= 0) {
          player.stepParity = player.stepParity ? 0 : 1;
          this.audio.playCue("step", { parity: player.stepParity });
          player.stepTimer = 0.24;
        }
      } else {
        player.stepTimer = 0.06;
      }

      if (!player.grounded) {
        player.animState = player.vy < 0 ? "jumping" : "falling";
      } else if (Math.abs(player.vx) > 18) {
        player.animState = "walking";
      } else {
        player.animState = "idle";
      }

      const statusLabels = {
        idle: "Nominal · Idle",
        walking: "Nominal · Walking",
        jumping: "Nominal · Jumping",
        falling: "Nominal · Falling"
      };
      player.status = statusLabels[player.animState];

      return {
        fellIntoHazard: player.y + player.h >= b.hazardY
      };
    }

    interact(runtimeLevel) {
      const player = runtimeLevel.player;
      player.interactPulse = 0.45;
      this.audio.playCue("interact");

      const px = player.x + player.w * 0.5;
      const py = player.y + player.h * 0.5;
      const range = 76;

      for (const sol of runtimeLevel.solenoids) {
        const dx = sol.x + 24 - px;
        const dy = sol.y + 15 - py;
        if (Math.hypot(dx, dy) <= range) {
          sol.energized = !sol.energized;
          this.audio.playCue("solenoid");
          return { type: "solenoid", target: sol };
        }
      }

      return { type: "pulse" };
    }
  }

  /* -------------------------------------------------------------------------
   * 9. Pressed-Flora Solenoid & Pin-Lock Alignment System
   * ---------------------------------------------------------------------- */
  class SolenoidSystem {
    static getPulseConfig(levelId) {
      const table = [
        { requiredPulses: 2, beatPeriod: 1.4, windowHalf: 0.22 },
        { requiredPulses: 3, beatPeriod: 1.24, windowHalf: 0.19 },
        { requiredPulses: 3, beatPeriod: 1.2, windowHalf: 0.185 },
        { requiredPulses: 3, beatPeriod: 1.12, windowHalf: 0.17 },
        { requiredPulses: 4, beatPeriod: 1.06, windowHalf: 0.155 },
        { requiredPulses: 4, beatPeriod: 0.98, windowHalf: 0.145 },
        { requiredPulses: 4, beatPeriod: 0.9, windowHalf: 0.135 },
        { requiredPulses: 5, beatPeriod: 0.84, windowHalf: 0.125 }
      ];
      const idx = Math.max(0, Math.min(table.length - 1, (levelId || 1) - 1));
      return table[idx];
    }

    constructor(audioManager, pinLockSystem) {
      this.audio = audioManager;
      this.pinLockSystem = pinLockSystem || new PinLockSystem(audioManager);
      this.directions = ["up", "right", "down", "left"];
      this.dirArrows = Object.freeze({ up: "↑", right: "→", down: "↓", left: "←" });
      this.interactRange = 98;
    }

    getNearestSolenoid(runtimeLevel, maxRange = this.interactRange) {
      const player = runtimeLevel.player;
      const px = player.x + player.w * 0.5;
      const py = player.y + player.h * 0.5;
      let best = null;
      let bestDist = maxRange;

      for (const sol of runtimeLevel.solenoids) {
        const dist = Math.hypot(sol.x + 24 - px, sol.y + 15 - py);
        if (dist <= bestDist) {
          bestDist = dist;
          best = sol;
        }
      }
      return best;
    }

    findSolenoidAtPoint(runtimeLevel, worldX, worldY) {
      for (const sol of runtimeLevel.solenoids) {
        // Covers coil body, directional dial, timing bar, and sequence pips
        if (
          worldX >= sol.x - 54 &&
          worldX <= sol.x + 102 &&
          worldY >= sol.y - 108 &&
          worldY <= sol.y + 46
        ) {
          return sol;
        }
      }
      return null;
    }

    interact(runtimeLevel, explicitSolenoid = null) {
      const player = runtimeLevel.player;
      const px = player.x + player.w * 0.5;
      const py = player.y + player.h * 0.5;

      const sol = explicitSolenoid || this.getNearestSolenoid(runtimeLevel);
      if (!sol) {
        return { handled: false, reason: "none_in_range" };
      }

      const dist = Math.hypot(sol.x + 24 - px, sol.y + 15 - py);
      if (dist > this.interactRange + 24) {
        sol.feedback = {
          type: "misaligned",
          text: "Move closer to align",
          timer: 1.3
        };
        this.audio.playCue("misaligned");
        return { handled: false, reason: "out_of_range", target: sol };
      }

      player.interactPulse = 0.45;

      if (sol.activated) {
        sol.feedback = {
          type: "activated",
          text: `${sol.id} Active ✓`,
          timer: 1.2
        };
        this.audio.playCue("interact");
        return { handled: true, outcome: "already_active", target: sol };
      }

      // Step 1: Rotate solenoid coil if not yet aligned with targetDir
      if (sol.currentDir !== sol.targetDir) {
        const idx = this.directions.indexOf(sol.currentDir);
        sol.currentDir = this.directions[(idx + 1) % this.directions.length];
        sol.aligned = sol.currentDir === sol.targetDir;

        if (sol.aligned) {
          sol.feedback = {
            type: "aligned",
            text: `ALIGNED ${this.dirArrows[sol.targetDir]} · Press E / Click to Pulse`,
            timer: 2.0
          };
          this.audio.playCue("aligned");
          return { handled: true, outcome: "aligned", target: sol };
        }

        sol.feedback = {
          type: "misaligned",
          text: `Misaligned (${this.dirArrows[sol.currentDir]}) · Aim ${this.dirArrows[sol.targetDir]}`,
          timer: 1.4
        };
        this.audio.playCue("misaligned");
        return { handled: true, outcome: "misaligned", target: sol };
      }

      // Step 2: Aligned -> Start pulse-driven rhythmic sequence if not active yet
      const ps = sol.pulseSession;
      if (!ps.active) {
        ps.active = true;
        ps.completedPulses = 0;
        ps.timer = 0;
        ps.cursorPos = 0;
        ps.lastHitSweep = -1;
        ps.hitFlash = 0;
        ps.missFlash = 0;
        sol.feedback = {
          type: "aligned",
          text: `Pulse Sequence Started (${ps.requiredPulses} Beats)`,
          timer: 1.3
        };
        this.audio.playCue("pulseStart");
        return { handled: true, outcome: "pulse_started", target: sol };
      }

      // Step 3: Evaluate rhythmic pulse timing against sweet spot
      const sweepIndex = Math.floor(ps.timer / ps.beatPeriod);
      if (sweepIndex === ps.lastHitSweep && ps.hitFlash > 0) {
        return { handled: true, outcome: "duplicate_beat_ignored", target: sol };
      }

      const inSweetSpot = Math.abs(ps.cursorPos - 0.5) <= ps.windowHalf;
      if (inSweetSpot) {
        ps.completedPulses += 1;
        ps.lastHitSweep = sweepIndex;
        ps.hitFlash = 0.42;

        if (ps.completedPulses >= ps.requiredPulses) {
          // Sequence complete -> Activate solenoid & unlock connected pin-lock
          ps.active = false;
          ps.completionBurst = 0.9;
          sol.activated = true;
          sol.energized = true;
          sol.aligned = true;
          sol.plungerOffset = 1;
          sol.feedback = {
            type: "activated",
            text: `${sol.id} SEQUENCE COMPLETE!`,
            timer: 2.5
          };
          this.audio.playCue("solenoid");

          const unlockedCount = this._syncConnectedPinLocks(runtimeLevel);
          if (unlockedCount > 0) {
            this.audio.playCue("tumbler");
          }

          return { handled: true, outcome: "activated", target: sol, unlockedCount };
        }

        sol.feedback = {
          type: "aligned",
          text: `PULSE ${ps.completedPulses}/${ps.requiredPulses} ✓`,
          timer: 0.75
        };
        this.audio.playCue("pulseBeat", { step: ps.completedPulses });
        return { handled: true, outcome: "pulse_hit", target: sol };
      }

      // Incorrect timing feedback -> reset pulse progress fairly with fresh lead-in
      const movingRight = ((ps.timer / ps.beatPeriod) % 2) <= 1;
      const isEarly = movingRight ? ps.cursorPos < 0.5 : ps.cursorPos > 0.5;
      ps.missFlash = 0.48;
      ps.completedPulses = 0;
      ps.lastHitSweep = -1;
      ps.timer = 0;
      ps.cursorPos = 0;
      sol.feedback = {
        type: "misaligned",
        text: `${isEarly ? "TOO EARLY" : "TOO LATE"} · Sequence Reset`,
        timer: 1.25
      };
      this.audio.playCue("pulseMiss");
      return { handled: true, outcome: "pulse_miss", target: sol };
    }

    _syncConnectedPinLocks(runtimeLevel) {
      return this.pinLockSystem.evaluateConnections(runtimeLevel);
    }

    update(runtimeLevel, dt) {
      const player = runtimeLevel.player;
      const px = player.x + player.w * 0.5;
      const py = player.y + player.h * 0.5;

      for (const sol of runtimeLevel.solenoids) {
        if (sol.feedback && sol.feedback.timer > 0) {
          sol.feedback.timer = Math.max(0, sol.feedback.timer - dt);
          if (sol.feedback.timer === 0) {
            sol.feedback = null;
          }
        }

        const ps = sol.pulseSession;
        if (!ps) continue;

        ps.hitFlash = Math.max(0, ps.hitFlash - dt);
        ps.missFlash = Math.max(0, ps.missFlash - dt);
        ps.completionBurst = Math.max(0, ps.completionBurst - dt);

        if (ps.active && !sol.activated) {
          const dist = Math.hypot(sol.x + 24 - px, sol.y + 15 - py);
          if (dist > this.interactRange + 36) {
            ps.active = false;
            ps.completedPulses = 0;
            ps.timer = 0;
            ps.cursorPos = 0;
            ps.lastHitSweep = -1;
            continue;
          }

          ps.timer += dt;
          const phase = (ps.timer / ps.beatPeriod) % 2;
          ps.cursorPos = phase <= 1 ? phase : 2 - phase;

          const currentSweep = Math.floor(ps.timer / ps.beatPeriod);
          if (ps.completedPulses > 0 && currentSweep > ps.lastHitSweep + 1) {
            ps.missFlash = 0.48;
            ps.completedPulses = 0;
            ps.lastHitSweep = -1;
            ps.timer = 0;
            ps.cursorPos = 0;
            sol.feedback = {
              type: "misaligned",
              text: "MISSED BEAT · Sequence Reset",
              timer: 1.25
            };
            this.audio.playCue("pulseMiss");
          }
        }
      }

      if (!runtimeLevel.objectives.exitUnlocked) {
        return false;
      }

      const gate = runtimeLevel.blueprint.exitGate;
      return Math.abs(px - gate.x) <= 40 && py >= gate.y && py <= gate.y + 88;
    }
  }

  /* -------------------------------------------------------------------------
   * 10. Botanical Pin-Lock System (Tracking, Petal & Pin Animations)
   * ---------------------------------------------------------------------- */
  class PinLockSystem {
    constructor(audioManager) {
      this.audio = audioManager;
    }

    evaluateConnections(runtimeLevel) {
      let newlyUnlocked = 0;

      for (const lock of runtimeLevel.pinLocks) {
        const linked = runtimeLevel.solenoids.filter((sol) => sol.targetLockId === lock.id);
        const allActive = linked.length > 0 && linked.every((sol) => sol.activated);
        if (allActive && !lock.activated) {
          lock.activated = true;
          lock.justUnlockedTimer = 2.2;
          newlyUnlocked += 1;
        }
      }

      const activeTotal = runtimeLevel.pinLocks.filter((l) => l.activated).length;
      runtimeLevel.objectives.pinLocksActivated = activeTotal;
      runtimeLevel.objectives.exitUnlocked =
        activeTotal >= runtimeLevel.objectives.totalPinLocks;

      return newlyUnlocked;
    }

    getStats(runtimeLevel) {
      return {
        activated: runtimeLevel.objectives.pinLocksActivated,
        total: runtimeLevel.objectives.totalPinLocks,
        exitUnlocked: runtimeLevel.objectives.exitUnlocked
      };
    }

    update(runtimeLevel, dt) {
      for (const lock of runtimeLevel.pinLocks) {
        if (lock.activated) {
          lock.unlockProgress = Math.min(1, lock.unlockProgress + dt * 1.45);
          lock.pinAngle += (1 - lock.unlockProgress) * dt * 8.0;
          lock.bloomGlow = Math.min(1, lock.bloomGlow + dt * 1.6);
          lock.justUnlockedTimer = Math.max(0, lock.justUnlockedTimer - dt);
        } else {
          lock.pinAngle = (lock.pinAngle + dt * 0.45) % (Math.PI * 2);
          lock.unlockProgress = Math.max(0, lock.unlockProgress - dt * 2.0);
        }
      }
    }
  }

  /* -------------------------------------------------------------------------
   * 11. Unstable Floor Tile System (Exact 2s Countdown, Shake & Crumble)
   * ---------------------------------------------------------------------- */
  class UnstableTileSystem {
    constructor(audioManager) {
      this.audio = audioManager;
      this.countdownSeconds = 2.0;
    }

    _isPlayerStandingOn(player, tile) {
      if (!player.grounded) return false;
      const feetY = player.y + player.h;
      const horizontalOverlap =
        player.x + player.w > tile.x + 2 && player.x < tile.x + tile.w - 2;
      return horizontalOverlap && Math.abs(feetY - tile.y) <= 2;
    }

    _spawnCrumbleShards(tile) {
      const shards = [];
      const count = 12;
      for (let i = 0; i < count; i += 1) {
        const frac = (i + 0.5) / count;
        shards.push({
          x: tile.x + tile.w * frac,
          y: tile.y + tile.h * 0.5,
          vx: ((i % 2 === 0 ? 1 : -1) * (25 + (i % 4) * 18)),
          vy: -40 - (i % 3) * 35,
          size: 5 + (i % 4) * 2,
          rot: i * 0.7,
          vrot: (i % 2 === 0 ? 1 : -1) * 5.5,
          life: 0.9
        });
      }
      tile.crumbleParticles = shards;
    }

    update(runtimeLevel, dt, elapsed) {
      const player = runtimeLevel.player;

      for (const tile of runtimeLevel.unstableTiles || []) {
        if (tile.status === "intact") {
          if (this._isPlayerStandingOn(player, tile)) {
            tile.status = "cracking";
            tile.countdown = this.countdownSeconds;
            tile.maxCountdown = this.countdownSeconds;
            this.audio.playCue("crack");
          }
        } else if (tile.status === "cracking") {
          tile.countdown = Math.max(0, tile.countdown - dt);
          const progress = 1 - tile.countdown / tile.maxCountdown;
          tile.shakeOffsetX = Math.sin(elapsed * 58) * (1.4 + progress * 4.2);
          tile.shakeOffsetY = Math.cos(elapsed * 44) * (0.6 + progress * 1.8);

          if (tile.countdown <= 0) {
            const wasStanding = this._isPlayerStandingOn(player, tile);
            tile.status = "collapsed";
            tile.countdown = 0;
            tile.shakeOffsetX = 0;
            tile.shakeOffsetY = 0;
            this._spawnCrumbleShards(tile);
            this.audio.playCue("crumble");

            // Immediate collision state update when tile disappears
            if (wasStanding) {
              player.grounded = false;
            }
          }
        } else if (tile.status === "collapsed") {
          for (const shard of tile.crumbleParticles) {
            if (shard.life <= 0) continue;
            shard.vy += 900 * dt;
            shard.x += shard.vx * dt;
            shard.y += shard.vy * dt;
            shard.rot += shard.vrot * dt;
            shard.life = Math.max(0, shard.life - dt);
          }
        }
      }
    }
  }

  /* -------------------------------------------------------------------------
   * 12. Spore-Drift Contamination System (Safe/Warn/Danger Cycles)
   * ---------------------------------------------------------------------- */
  class SporeSystem {
    static getConfig(levelId) {
      const table = [
        { cloudCount: 1, safeDuration: 5.5, warningDuration: 2.4, dangerDuration: 2.8, ratePerSec: 7 },
        { cloudCount: 2, safeDuration: 3.8, warningDuration: 1.8, dangerDuration: 3.6, ratePerSec: 12 },
        { cloudCount: 2, safeDuration: 4.4, warningDuration: 2.0, dangerDuration: 3.4, ratePerSec: 12 },
        { cloudCount: 4, safeDuration: 2.5, warningDuration: 1.5, dangerDuration: 3.4, ratePerSec: 17 },
        { cloudCount: 3, safeDuration: 3.6, warningDuration: 1.7, dangerDuration: 4.2, ratePerSec: 17 },
        { cloudCount: 3, safeDuration: 3.3, warningDuration: 1.6, dangerDuration: 4.4, ratePerSec: 19 },
        { cloudCount: 3, safeDuration: 2.7, warningDuration: 1.4, dangerDuration: 4.2, ratePerSec: 21 },
        { cloudCount: 4, safeDuration: 2.4, warningDuration: 1.3, dangerDuration: 4.5, ratePerSec: 24 }
      ];
      const idx = Math.max(0, Math.min(table.length - 1, (levelId || 1) - 1));
      return table[idx];
    }

    static createInitialSporeState(blueprint) {
      const cfg = SporeSystem.getConfig(blueprint.id);
      const anchors = Array.isArray(blueprint.sporeAnchors) && blueprint.sporeAnchors.length > 0
        ? blueprint.sporeAnchors
        : [
            { x: 620, y: 430, rx: 78, ry: 46, driftX: 65, driftY: 28, speed: 0.48 },
            { x: 370, y: 470, rx: 72, ry: 44, driftX: 52, driftY: 32, speed: 0.56 },
            { x: 890, y: 390, rx: 74, ry: 45, driftX: 58, driftY: 30, speed: 0.52 },
            { x: 640, y: 270, rx: 70, ry: 42, driftX: 85, driftY: 26, speed: 0.62 }
          ];

      const clouds = [];
      for (let i = 0; i < cfg.cloudCount; i += 1) {
        const a = anchors[i % anchors.length];
        const particles = [];
        for (let p = 0; p < 16; p += 1) {
          const angle = (p / 16) * Math.PI * 2;
          particles.push({
            angle,
            distFrac: 0.25 + ((p * 37) % 65) / 100,
            radius: 1.8 + (p % 3) * 0.9,
            speed: 0.4 + (p % 4) * 0.22
          });
        }

        clouds.push({
          id: `SPORE-${blueprint.id}-${i + 1}`,
          baseX: a.x,
          baseY: a.y,
          x: a.x,
          y: a.y,
          rx: a.rx,
          ry: a.ry,
          driftX: a.driftX,
          driftY: a.driftY,
          driftSpeed: a.speed,
          driftTime: i * 1.4,
          cycleTimer: i * 2.1,
          phase: "safe",
          phaseRemaining: cfg.safeDuration,
          particles
        });
      }

      return {
        config: cfg,
        clouds,
        exposeSoundTimer: 0
      };
    }

    constructor(audioManager) {
      this.audio = audioManager;
    }

    _playerOverlapsCloud(player, cloud) {
      const px = player.x + player.w * 0.5;
      const py = player.y + player.h * 0.5;
      const dx = (px - cloud.x) / (cloud.rx + player.w * 0.35);
      const dy = (py - cloud.y) / (cloud.ry + player.h * 0.35);
      return dx * dx + dy * dy <= 1;
    }

    update(runtimeLevel, dt) {
      const sporeState = runtimeLevel.sporeState;
      if (!sporeState) {
        return { exposed: false, gameOver: false };
      }

      const cfg = sporeState.config;
      const totalCycle = cfg.safeDuration + cfg.warningDuration + cfg.dangerDuration;
      const player = runtimeLevel.player;
      let exposed = false;

      for (const cloud of sporeState.clouds) {
        cloud.driftTime += dt * cloud.driftSpeed;
        cloud.x = cloud.baseX + Math.sin(cloud.driftTime) * cloud.driftX;
        cloud.y = cloud.baseY + Math.sin(cloud.driftTime * 1.4) * cloud.driftY;

        for (const pt of cloud.particles) {
          const speedMult = cloud.phase === "danger" ? 2.1 : cloud.phase === "warning" ? 1.5 : 0.7;
          pt.angle += pt.speed * speedMult * dt;
        }

        const prevPhase = cloud.phase;
        cloud.cycleTimer = (cloud.cycleTimer + dt) % totalCycle;

        if (cloud.cycleTimer < cfg.safeDuration) {
          cloud.phase = "safe";
          cloud.phaseRemaining = cfg.safeDuration - cloud.cycleTimer;
        } else if (cloud.cycleTimer < cfg.safeDuration + cfg.warningDuration) {
          cloud.phase = "warning";
          cloud.phaseRemaining = cfg.safeDuration + cfg.warningDuration - cloud.cycleTimer;
          if (prevPhase !== "warning") {
            this.audio.playCue("sporeWarn");
          }
        } else {
          cloud.phase = "danger";
          cloud.phaseRemaining = totalCycle - cloud.cycleTimer;
        }

        if (cloud.phase === "danger" && this._playerOverlapsCloud(player, cloud)) {
          exposed = true;
        }
      }

      runtimeLevel.contamination.inDanger = exposed;
      if (exposed) {
        runtimeLevel.contamination.current = Math.min(
          runtimeLevel.contamination.max,
          runtimeLevel.contamination.current + cfg.ratePerSec * dt
        );
        sporeState.exposeSoundTimer = (sporeState.exposeSoundTimer || 0) - dt;
        if (sporeState.exposeSoundTimer <= 0) {
          this.audio.playCue("sporeTick");
          sporeState.exposeSoundTimer = 0.65;
        }
      } else {
        sporeState.exposeSoundTimer = 0;
      }

      return {
        exposed,
        gameOver: runtimeLevel.contamination.current >= runtimeLevel.contamination.max
      };
    }
  }

  /* -------------------------------------------------------------------------
   * 13. Level Progression & LocalStorage Persistence Manager
   * ---------------------------------------------------------------------- */
  class ProgressionManager {
    constructor(
      totalLevels = GAME_CONFIG.TOTAL_LEVELS,
      storageKey = "pressed_flora_solenoid_progress_v1"
    ) {
      this.totalLevels = totalLevels;
      this.storageKey = storageKey;
      this.unlockedLevels = new Set([1]);
      this.completedLevels = new Set();
      this.currentLevelId = 1;
      this._load();
    }

    _normalize() {
      const validIds = (set) =>
        [...set].filter((id) => Number.isInteger(id) && id >= 1 && id <= this.totalLevels);

      const cleanCompleted = new Set(validIds(this.completedLevels));
      const cleanUnlocked = new Set([1, ...validIds(this.unlockedLevels)]);

      for (let id = 1; id < this.totalLevels; id += 1) {
        if (cleanCompleted.has(id)) {
          cleanUnlocked.add(id + 1);
        }
      }

      this.completedLevels = cleanCompleted;
      this.unlockedLevels = cleanUnlocked;

      if (!Number.isInteger(this.currentLevelId) || !this.unlockedLevels.has(this.currentLevelId)) {
        this.currentLevelId = this.getHighestUnlocked();
      }
    }

    _load() {
      try {
        const raw = global.localStorage ? global.localStorage.getItem(this.storageKey) : null;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            if (Array.isArray(parsed.unlockedLevels)) {
              this.unlockedLevels = new Set(parsed.unlockedLevels.map(Number));
            }
            if (Array.isArray(parsed.completedLevels)) {
              this.completedLevels = new Set(parsed.completedLevels.map(Number));
            }
            if (typeof parsed.currentLevelId === "number") {
              this.currentLevelId = parsed.currentLevelId;
            }
          }
        }
      } catch (_err) {
        // Fallback cleanly to default progress when storage is unavailable
      }
      this._normalize();
    }

    _save() {
      this._normalize();
      const payload = {
        version: 1,
        currentLevelId: this.currentLevelId,
        unlockedLevels: [...this.unlockedLevels].sort((a, b) => a - b),
        completedLevels: [...this.completedLevels].sort((a, b) => a - b)
      };
      try {
        if (global.localStorage) {
          global.localStorage.setItem(this.storageKey, JSON.stringify(payload));
        }
      } catch (_err) {
        // Ignore storage write errors in restricted browsing modes
      }
    }

    isUnlocked(levelId) {
      return this.unlockedLevels.has(Number(levelId));
    }

    isCompleted(levelId) {
      return this.completedLevels.has(Number(levelId));
    }

    setCurrentLevel(levelId) {
      const id = Number(levelId);
      if (!this.isUnlocked(id)) return false;
      this.currentLevelId = id;
      this._save();
      return true;
    }

    completeLevel(levelId) {
      const id = Number(levelId);
      if (!Number.isInteger(id) || id < 1 || id > this.totalLevels) {
        return { newlyUnlocked: null };
      }
      this.completedLevels.add(id);
      let newlyUnlocked = null;
      if (id < this.totalLevels) {
        const nextId = id + 1;
        if (!this.unlockedLevels.has(nextId)) {
          newlyUnlocked = nextId;
          this.currentLevelId = nextId;
        }
        this.unlockedLevels.add(nextId);
      } else {
        this.currentLevelId = id;
      }
      this._save();
      return { newlyUnlocked };
    }

    getHighestUnlocked() {
      let highest = 1;
      for (const id of this.unlockedLevels) {
        if (id > highest && id <= this.totalLevels) {
          highest = id;
        }
      }
      return highest;
    }

    getSummary(activeLevelId = this.currentLevelId) {
      return {
        currentLevelId: activeLevelId,
        unlockedCount: this.unlockedLevels.size,
        completedCount: this.completedLevels.size,
        lockedCount: Math.max(0, this.totalLevels - this.unlockedLevels.size),
        totalLevels: this.totalLevels,
        highestUnlocked: this.getHighestUnlocked(),
        unlockedLevels: [...this.unlockedLevels].sort((a, b) => a - b),
        completedLevels: [...this.completedLevels].sort((a, b) => a - b)
      };
    }

    resetProgress() {
      this.unlockedLevels = new Set([1]);
      this.completedLevels = new Set();
      this.currentLevelId = 1;
      this._save();
    }
  }

  /* -------------------------------------------------------------------------
   * 14. Game Engine & HUD Coordinator
   * ---------------------------------------------------------------------- */
  class GameEngine {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.stageWrapper = document.getElementById("stage-wrapper");
      this.glassFrame = document.getElementById("glass-frame");
      this.statusBadge = document.getElementById("status-badge");
      this.viewportReadout = document.getElementById("viewport-readout");
      this.fpsReadout = document.getElementById("fps-readout");

      this.overlays = {
        [GAME_CONFIG.STATES.LOADING]: document.getElementById("overlay-loading"),
        [GAME_CONFIG.STATES.MAIN_MENU]: document.getElementById("overlay-title"),
        [GAME_CONFIG.STATES.INSTRUCTIONS]: document.getElementById("overlay-instructions"),
        [GAME_CONFIG.STATES.LEVEL_SELECTION]: document.getElementById("overlay-wings"),
        [GAME_CONFIG.STATES.READY]: document.getElementById("overlay-ready"),
        [GAME_CONFIG.STATES.PAUSED]: document.getElementById("overlay-paused"),
        [GAME_CONFIG.STATES.LEVEL_COMPLETE]: document.getElementById("overlay-complete"),
        [GAME_CONFIG.STATES.GAME_OVER]: document.getElementById("overlay-gameover")
      };

      this.wingGrid = document.getElementById("wing-grid");
      this.readyWingKicker = document.getElementById("ready-wing-kicker");
      this.readyWingTitle = document.getElementById("ready-wing-title");
      this.readyWingObjectives = document.getElementById("ready-wing-objectives");
      this.completeCard = document.getElementById("complete-card");
      this.completeKicker = document.getElementById("complete-kicker");
      this.completeTitle = document.getElementById("complete-title");
      this.completeSummary = document.getElementById("complete-summary");
      this.gameoverReason = document.getElementById("gameover-reason");
      this.btnPause = document.getElementById("btn-pause");
      this.btnRestartHud = document.getElementById("btn-restart-hud");
      this.btnNextWing = document.getElementById("btn-next-wing");

      // HUD elements
      this.hudLevel = document.getElementById("hud-level");
      this.hudObjective = document.getElementById("hud-objective");
      this.hudCompletionStatus = document.getElementById("hud-completion-status");
      this.hudContaminationValue = document.getElementById("hud-contamination-value");
      this.hudContaminationFill = document.getElementById("hud-contamination-fill");
      this.hudContaminationWrap = document.getElementById("hud-contamination-bar-wrap");
      this.hudPinLocksValue = document.getElementById("hud-pinlocks-value");
      this.hudPinLocksPips = document.getElementById("hud-pinlocks-pips");
      this.hudPulseValue = document.getElementById("hud-pulse-value");
      this.hudPulseFill = document.getElementById("hud-pulse-fill");
      this.hudPulseWrap = document.getElementById("hud-pulse-bar-wrap");
      this.hudPlayerStatus = document.getElementById("hud-player-status");

      this.btnEnterConservatory = document.getElementById("btn-enter-conservatory");
      this.menuProgressSummary = document.getElementById("menu-progress-summary");
      this.wingsProgressSummary = document.getElementById("wings-progress-summary");
      this.btnResetProgress = document.getElementById("btn-reset-progress");
      this.btnMenuResetProgress = document.getElementById("btn-menu-reset-progress");

      this.btnAudio = document.getElementById("btn-audio");
      this.audioVolumeSlider = document.getElementById("audio-volume-slider");
      this.audioVolumeValue = document.getElementById("audio-volume-value");

      this.assets = new AssetManager();
      this.audio = new AudioManager();
      this.platformSystem = new PlatformSystem();
      this.levels = new LevelRegistry(this.platformSystem);
      this.progression = new ProgressionManager(GAME_CONFIG.TOTAL_LEVELS);
      this.stateManager = new GameStateManager(this.levels);
      this.playerController = new PlayerController(this.audio, this.platformSystem);
      this.pinLockSystem = new PinLockSystem(this.audio);
      this.solenoidSystem = new SolenoidSystem(this.audio, this.pinLockSystem);
      this.unstableTileSystem = new UnstableTileSystem(this.audio);
      this.sporeSystem = new SporeSystem(this.audio);
      this.renderer = new ConservatoryRenderer(
        this.canvas,
        this.stageWrapper,
        this.glassFrame,
        this.assets
      );
      this.input = new InputManager(this._handleInputAction.bind(this));

      this.elapsed = 0;
      this.accumulator = 0;
      this.lastTimestamp = 0;
      this.fpsFrames = 0;
      this.fpsTimer = 0;
      this.rafId = null;
    }

    async init() {
      this.stateManager.subscribe((event) => this._onStateChanged(event));
      this.stateManager.changeState(GAME_CONFIG.STATES.LOADING);

      await this.assets.preloadAll();

      if (!this.levels.validateAll()) {
        this._setStatus("Level Schema Validation Failed");
        return;
      }

      this._buildWingSelectorCards();
      this._bindUIEvents();
      this.input.attach();
      this._observeResize();

      this._handleResize();
      this.stateManager.resetState(GAME_CONFIG.STATES.MAIN_MENU, this.progression.currentLevelId);
      this._syncProgressionUI();
      this._syncAudioUI();
      this._startLoop();
    }

    _observeResize() {
      global.addEventListener("resize", () => this._handleResize());
      if (typeof global.ResizeObserver === "function") {
        const ro = new global.ResizeObserver(() => this._handleResize());
        ro.observe(this.stageWrapper);
      }
    }

    _handleResize() {
      const dims = this.renderer.resize();
      if (this.viewportReadout && dims) {
        this.viewportReadout.textContent = `Logical 1280×720 · Fit ${dims.fitW}×${dims.fitH}px (${dims.dpr}x DPR)`;
      }
    }

    _bindUIEvents() {
      this.btnEnterConservatory.addEventListener("click", () => {
        this.loadWing(this.progression.currentLevelId);
      });

      this.btnMenuResetProgress.addEventListener("click", () => {
        this.audio.playCue("select");
        this.progression.resetProgress();
        this._buildWingSelectorCards();
        this._syncProgressionUI();
        this.stateManager.resetState(GAME_CONFIG.STATES.MAIN_MENU, 1);
        this._setStatus("Progress Reset · Wing 01 Ready");
      });

      this.btnResetProgress.addEventListener("click", () => {
        this.audio.playCue("select");
        this.progression.resetProgress();
        this._buildWingSelectorCards();
        this._syncProgressionUI();
        this.stateManager.resetState(GAME_CONFIG.STATES.LEVEL_SELECTION, 1);
        this._setStatus("Progression Reset · Wing 01 Unlocked");
      });

      document.getElementById("btn-open-wing-select").addEventListener("click", () => {
        this.audio.playCue("select");
        this.stateManager.changeState(GAME_CONFIG.STATES.LEVEL_SELECTION);
      });

      document.getElementById("btn-open-instructions").addEventListener("click", () => {
        this.audio.playCue("select");
        this.stateManager.changeState(GAME_CONFIG.STATES.INSTRUCTIONS);
      });

      document.getElementById("btn-close-instructions").addEventListener("click", () => {
        this.audio.playCue("select");
        this.stateManager.changeState(GAME_CONFIG.STATES.MAIN_MENU);
      });

      document.getElementById("btn-instructions-play").addEventListener("click", () => {
        this.loadWing(this.progression.currentLevelId);
      });

      document.getElementById("btn-wings").addEventListener("click", () => {
        if (this.stateManager.getState() === GAME_CONFIG.STATES.LEVEL_SELECTION) {
          this.stateManager.changeState(GAME_CONFIG.STATES.READY);
        } else {
          this.stateManager.changeState(GAME_CONFIG.STATES.LEVEL_SELECTION);
        }
      });

      document.getElementById("btn-close-wings").addEventListener("click", () => {
        const fallback = this.stateManager.previousState === GAME_CONFIG.STATES.MAIN_MENU
          ? GAME_CONFIG.STATES.MAIN_MENU
          : GAME_CONFIG.STATES.READY;
        this.stateManager.changeState(fallback);
      });

      document.getElementById("btn-start-playing").addEventListener("click", () => {
        this.stateManager.changeState(GAME_CONFIG.STATES.PLAYING);
      });

      document.getElementById("btn-reset-ready").addEventListener("click", () => {
        this.stateManager.resetState(GAME_CONFIG.STATES.READY);
      });

      this.btnPause.addEventListener("click", () => this.togglePause());
      this.btnRestartHud.addEventListener("click", () => this.restartWing());

      document.getElementById("btn-resume").addEventListener("click", () => {
        this.audio.playCue("select");
        this.stateManager.changeState(GAME_CONFIG.STATES.PLAYING);
      });

      document.getElementById("btn-restart-paused").addEventListener("click", () => {
        this.restartWing();
      });

      document.getElementById("btn-menu-paused").addEventListener("click", () => {
        this.stateManager.resetState(GAME_CONFIG.STATES.MAIN_MENU, this.progression.currentLevelId);
      });

      this.btnNextWing.addEventListener("click", () => {
        const nextId = this.stateManager.activeLevelId + 1;
        if (nextId <= GAME_CONFIG.TOTAL_LEVELS) {
          this.loadWing(nextId);
        } else {
          this.stateManager.resetState(GAME_CONFIG.STATES.MAIN_MENU, this.progression.currentLevelId);
        }
      });

      document.getElementById("btn-replay-wing").addEventListener("click", () => {
        this.restartWing();
      });

      document.getElementById("btn-menu-complete").addEventListener("click", () => {
        this.stateManager.resetState(GAME_CONFIG.STATES.MAIN_MENU, this.progression.currentLevelId);
      });

      document.getElementById("btn-retry-wing").addEventListener("click", () => {
        this.restartWing();
      });

      document.getElementById("btn-wings-gameover").addEventListener("click", () => {
        this.stateManager.changeState(GAME_CONFIG.STATES.LEVEL_SELECTION);
      });

      document.getElementById("btn-menu-gameover").addEventListener("click", () => {
        this.stateManager.resetState(GAME_CONFIG.STATES.MAIN_MENU, this.progression.currentLevelId);
      });

      this.btnAudio.addEventListener("click", () => {
        this.audio.toggleMute();
        this._syncAudioUI();
      });

      this.audioVolumeSlider.addEventListener("input", (event) => {
        const pct = Number(event.target.value);
        this.audio.setVolume(pct / 100);
        this._syncAudioUI();
      });

      this.canvas.addEventListener("click", (event) => {
        if (this.stateManager.getState() !== GAME_CONFIG.STATES.PLAYING) return;
        const rect = this.canvas.getBoundingClientRect();
        const worldX = ((event.clientX - rect.left) / rect.width) * GAME_CONFIG.LOGICAL_WIDTH;
        const worldY = ((event.clientY - rect.top) / rect.height) * GAME_CONFIG.LOGICAL_HEIGHT;
        const runtimeLevel = this.stateManager.getRuntimeLevel();
        const clickedSolenoid = this.solenoidSystem.findSolenoidAtPoint(runtimeLevel, worldX, worldY);
        if (clickedSolenoid) {
          this.solenoidSystem.interact(runtimeLevel, clickedSolenoid);
          this._syncHUD(runtimeLevel);
        }
      });

      this.canvas.addEventListener("mousemove", (event) => {
        if (this.stateManager.getState() !== GAME_CONFIG.STATES.PLAYING) {
          this.canvas.style.cursor = "default";
          return;
        }
        const rect = this.canvas.getBoundingClientRect();
        const worldX = ((event.clientX - rect.left) / rect.width) * GAME_CONFIG.LOGICAL_WIDTH;
        const worldY = ((event.clientY - rect.top) / rect.height) * GAME_CONFIG.LOGICAL_HEIGHT;
        const hovered = this.solenoidSystem.findSolenoidAtPoint(
          this.stateManager.getRuntimeLevel(),
          worldX,
          worldY
        );
        this.canvas.style.cursor = hovered ? "pointer" : "default";
      });
    }

    _buildWingSelectorCards() {
      this.wingGrid.innerHTML = "";
      const activeId = this.stateManager.activeLevelId;
      for (const level of this.levels.getAll()) {
        const unlocked = this.progression.isUnlocked(level.id);
        const completed = this.progression.isCompleted(level.id);
        const isCurrent = level.id === activeId;

        const card = document.createElement("button");
        card.type = "button";
        card.className = "wing-card";
        card.dataset.levelId = String(level.id);
        card.disabled = !unlocked;
        if (!unlocked) card.classList.add("is-locked");
        if (completed) card.classList.add("is-completed");
        if (isCurrent) card.classList.add("is-active");
        card.setAttribute("aria-disabled", String(!unlocked));

        const badges = [];
        if (isCurrent) {
          badges.push('<span class="wing-badge wing-badge--current">Current</span>');
        }
        if (completed) {
          badges.push('<span class="wing-badge wing-badge--completed">Completed &#10003;</span>');
        } else if (unlocked) {
          badges.push('<span class="wing-badge wing-badge--unlocked">Unlocked</span>');
        } else {
          badges.push('<span class="wing-badge wing-badge--locked">Locked</span>');
        }

        const actionMeta = completed
          ? "Replay Available"
          : unlocked
          ? "Ready to Play"
          : `Complete Wing 0${level.id - 1} to Unlock`;

        card.innerHTML = `
          <div class="wing-card-top">
            <span class="wing-card-code">${level.wingCode} &middot; ${level.floraSpecies}</span>
            <span class="wing-card-badges">${badges.join("")}</span>
          </div>
          <span class="wing-card-name">${level.name}</span>
          <span class="wing-card-desc">${level.description}</span>
          <span class="wing-card-objective">${level.objectiveText}</span>
          <span class="wing-card-meta">${actionMeta}</span>
        `;

        card.addEventListener("click", () => {
          if (this.progression.isUnlocked(level.id)) {
            this.loadWing(level.id);
          }
        });
        this.wingGrid.appendChild(card);
      }
      this._syncProgressionUI();
    }

    _highlightActiveWingCard() {
      this._buildWingSelectorCards();
    }

    _syncAudioUI() {
      const muted = this.audio.muted || this.audio.volume <= 0;
      const pct = this.audio.getVolumePercent();
      if (this.btnAudio) {
        this.btnAudio.textContent = muted ? "Audio: Off" : "Audio: On";
        this.btnAudio.setAttribute("aria-pressed", String(!muted));
      }
      if (this.audioVolumeSlider) {
        this.audioVolumeSlider.value = String(pct);
      }
      if (this.audioVolumeValue) {
        this.audioVolumeValue.textContent = muted ? "Muted" : `${pct}%`;
      }
    }

    _syncProgressionUI() {
      const summary = this.progression.getSummary(this.stateManager.activeLevelId);
      const currentBp = this.levels.getById(summary.currentLevelId);
      const continueBp = this.levels.getById(this.progression.currentLevelId);

      if (this.btnEnterConservatory) {
        const hasProgress = summary.completedCount > 0 || this.progression.currentLevelId > 1;
        this.btnEnterConservatory.textContent = hasProgress
          ? `Play · Continue ${continueBp.wingCode}`
          : "Play · Wing 01";
      }

      const summaryText =
        `Current: ${currentBp.wingCode} · ` +
        `Unlocked: ${summary.unlockedCount} / ${summary.totalLevels} · ` +
        `Completed: ${summary.completedCount} / ${summary.totalLevels} · ` +
        `Locked: ${summary.lockedCount}`;

      if (this.menuProgressSummary) {
        this.menuProgressSummary.textContent = summaryText;
      }
      if (this.wingsProgressSummary) {
        this.wingsProgressSummary.textContent = summaryText;
      }
    }

    _handleInputAction(action, payload) {
      const current = this.stateManager.getState();

      if (action === "START_OR_CONFIRM") {
        if (current === GAME_CONFIG.STATES.MAIN_MENU) {
          this.loadWing(this.progression.currentLevelId);
        } else if (current === GAME_CONFIG.STATES.READY) {
          this.stateManager.changeState(GAME_CONFIG.STATES.PLAYING);
        }
      } else if (action === "TOGGLE_PAUSE") {
        if (current === GAME_CONFIG.STATES.PLAYING || current === GAME_CONFIG.STATES.PAUSED) {
          this.togglePause();
        } else if (
          current === GAME_CONFIG.STATES.LEVEL_SELECTION ||
          current === GAME_CONFIG.STATES.INSTRUCTIONS
        ) {
          this.stateManager.changeState(GAME_CONFIG.STATES.MAIN_MENU);
        }
      } else if (action === "INTERACT") {
        if (current === GAME_CONFIG.STATES.PLAYING) {
          const runtimeLevel = this.stateManager.getRuntimeLevel();
          const result = this.solenoidSystem.interact(runtimeLevel);
          if (!result.handled && result.reason === "none_in_range") {
            this.playerController.interact(runtimeLevel);
          }
          this._syncHUD(runtimeLevel);
        }
      } else if (action === "TOGGLE_MENU") {
        if (current === GAME_CONFIG.STATES.READY || current === GAME_CONFIG.STATES.PAUSED) {
          this.stateManager.resetState(GAME_CONFIG.STATES.MAIN_MENU, this.progression.currentLevelId);
        }
      } else if (action === "REINIT_WING") {
        if (
          current === GAME_CONFIG.STATES.PLAYING ||
          current === GAME_CONFIG.STATES.PAUSED ||
          current === GAME_CONFIG.STATES.READY ||
          current === GAME_CONFIG.STATES.LEVEL_COMPLETE ||
          current === GAME_CONFIG.STATES.GAME_OVER
        ) {
          this.restartWing();
        }
      } else if (action === "SELECT_WING" && typeof payload === "number") {
        this.loadWing(payload);
      }
    }

    togglePause() {
      const current = this.stateManager.getState();
      if (current === GAME_CONFIG.STATES.PLAYING) {
        this.audio.playCue("select");
        this.stateManager.changeState(GAME_CONFIG.STATES.PAUSED);
      } else if (current === GAME_CONFIG.STATES.PAUSED) {
        this.audio.playCue("select");
        this.stateManager.changeState(GAME_CONFIG.STATES.PLAYING);
      }
    }

    restartWing() {
      const activeId = this.stateManager.activeLevelId;
      if (!this.progression.isUnlocked(activeId)) return false;
      this.audio.playCue("select");
      this.stateManager.resetState(GAME_CONFIG.STATES.PLAYING, activeId);
      return true;
    }

    loadWing(levelId) {
      if (!this.progression.isUnlocked(levelId)) {
        this.audio.playCue("bump");
        this._setStatus(`Wing 0${levelId} Locked · Complete Wing 0${levelId - 1} First`);
        return false;
      }
      this.progression.setCurrentLevel(levelId);
      this.audio.playCue("select");
      this.stateManager.resetState(GAME_CONFIG.STATES.READY, levelId);
      return true;
    }

    _onStateChanged({ currentState, payload, runtimeLevel }) {
      Object.entries(this.overlays).forEach(([stateKey, el]) => {
        if (el) {
          el.classList.toggle("is-hidden", stateKey !== currentState);
        }
      });

      const showPauseBtn =
        currentState === GAME_CONFIG.STATES.PLAYING || currentState === GAME_CONFIG.STATES.PAUSED;
      this.btnPause.classList.toggle("is-hidden", !showPauseBtn);
      this.btnPause.textContent = currentState === GAME_CONFIG.STATES.PAUSED ? "Resume" : "Pause";
      if (this.btnRestartHud) {
        this.btnRestartHud.classList.toggle("is-hidden", !showPauseBtn);
      }

      if (currentState !== GAME_CONFIG.STATES.LEVEL_COMPLETE) {
        this.renderer.clearVictoryPetals();
      }

      const bp = runtimeLevel.blueprint;
      if (currentState === GAME_CONFIG.STATES.READY) {
        const alreadyCompleted = this.progression.isCompleted(bp.id);
        this.readyWingKicker.textContent = `${bp.wingCode} · ${bp.floraSpecies} · ${alreadyCompleted ? "Completed (Replay)" : "Unlocked"}`;
        this.readyWingTitle.textContent = bp.name;
        this.readyWingObjectives.textContent = `Objective: ${bp.objectiveText}.`;
      } else if (currentState === GAME_CONFIG.STATES.LEVEL_COMPLETE) {
        const isFinalVictory = Boolean(bp.isFinalLevel);
        this.completeCard.classList.toggle("is-victory", isFinalVictory);
        if (isFinalVictory) {
          this.completeKicker.textContent = "Grand Conservatory Restored · Final Achievement";
          this.completeTitle.textContent = "Flora Master Victory!";
          this.completeSummary.textContent =
            `You mastered all 8 wings and harmonized all ${runtimeLevel.solenoids.length} solenoids ` +
            `& ${runtimeLevel.objectives.totalPinLocks} master pin-locks with ` +
            `${Math.round(runtimeLevel.contamination.current)}% contamination!`;
          this.btnNextWing.textContent = "Return to Main Menu";
        } else {
          this.completeKicker.textContent = "Specimen Preserved";
          this.completeTitle.textContent = `${bp.wingCode} Complete`;
          this.completeSummary.textContent =
            payload.summary || `${bp.floraSpecies} preserved with ${Math.round(runtimeLevel.contamination.current)}% contamination.`;
          this.btnNextWing.textContent = `Enter Wing 0${bp.id + 1}`;
        }
      } else if (currentState === GAME_CONFIG.STATES.GAME_OVER) {
        this.gameoverReason.textContent =
          payload.reason || `Contamination reached critical levels in ${bp.wingCode}.`;
      }

      if (currentState === GAME_CONFIG.STATES.PLAYING) {
        this.input.clearTransient();
      }

      this._syncHUD(runtimeLevel);
      this._highlightActiveWingCard();

      const statusLabels = {
        [GAME_CONFIG.STATES.LOADING]: "Loading Conservatory Assets...",
        [GAME_CONFIG.STATES.MAIN_MENU]: "Main Menu · 8 Wings Registered",
        [GAME_CONFIG.STATES.INSTRUCTIONS]: "Field Manual · Controls & Systems",
        [GAME_CONFIG.STATES.LEVEL_SELECTION]: "Level Selection · Wings 1–8",
        [GAME_CONFIG.STATES.READY]: `${bp.wingCode} Ready · Fresh State`,
        [GAME_CONFIG.STATES.PLAYING]: `${bp.wingCode} Active · Playing`,
        [GAME_CONFIG.STATES.PAUSED]: `${bp.wingCode} Paused`,
        [GAME_CONFIG.STATES.LEVEL_COMPLETE]: `${bp.wingCode} Complete`,
        [GAME_CONFIG.STATES.GAME_OVER]: `${bp.wingCode} Game Over`
      };
      this._setStatus(statusLabels[currentState] || "Ready");
    }

    _syncHUD(runtimeLevel) {
      const bp = runtimeLevel.blueprint;
      this.hudLevel.textContent = `${bp.wingCode} · ${bp.name}`;

      const activatedCount = runtimeLevel.objectives.pinLocksActivated;
      const totalLocks = runtimeLevel.objectives.totalPinLocks;
      const energizedCount = runtimeLevel.solenoids.filter((sol) => sol.energized).length;

      if (this.hudObjective) {
        this.hudObjective.textContent = runtimeLevel.objectives.exitUnlocked
          ? bp.isFinalLevel
            ? "Exit Unlocked · Reach Final Arch"
            : "Exit Unlocked · Enter Wing Gate"
          : `Pin-Locks ${activatedCount}/${totalLocks} · Solenoids ${energizedCount}/${runtimeLevel.solenoids.length}`;
      }

      if (this.hudCompletionStatus) {
        const isCompleted = this.progression.isCompleted(bp.id);
        this.hudCompletionStatus.classList.toggle("is-completed", isCompleted);
        if (isCompleted) {
          this.hudCompletionStatus.textContent =
            this.stateManager.getState() === GAME_CONFIG.STATES.LEVEL_COMPLETE
              ? "Completed ✓"
              : "Completed ✓ · Replay";
        } else {
          this.hudCompletionStatus.textContent = "Unlocked · Incomplete";
        }
      }

      const contam = Math.round(runtimeLevel.contamination.current);
      this.hudContaminationValue.textContent = `${contam}%`;
      this.hudContaminationFill.style.width = `${contam}%`;
      this.hudContaminationWrap.setAttribute("aria-valuenow", String(contam));
      this.hudContaminationWrap.classList.toggle(
        "is-danger",
        Boolean(runtimeLevel.contamination.inDanger || contam >= 75)
      );

      this.hudPinLocksValue.textContent = `${activatedCount} / ${totalLocks}`;

      this.hudPinLocksPips.innerHTML = "";
      for (const lock of runtimeLevel.pinLocks) {
        const pip = document.createElement("span");
        pip.className = `pin-pip${lock.activated ? " is-active" : ""}`;
        pip.title = `${lock.id} (${lock.pins}-pin)`;
        this.hudPinLocksPips.appendChild(pip);
      }

      if (this.hudPulseValue && this.hudPulseFill && this.hudPulseWrap) {
        const activePulseSol = runtimeLevel.solenoids.find(
          (sol) => !sol.activated && sol.pulseSession && sol.pulseSession.active
        );
        const nearestSol = this.solenoidSystem.getNearestSolenoid(runtimeLevel);
        let pulseText = `${energizedCount} / ${runtimeLevel.solenoids.length} Active`;
        let pulsePct = runtimeLevel.solenoids.length
          ? Math.round((energizedCount / runtimeLevel.solenoids.length) * 100)
          : 100;
        let pulseBarActive = energizedCount === runtimeLevel.solenoids.length;

        if (activePulseSol) {
          const ps = activePulseSol.pulseSession;
          pulsePct = Math.round((ps.completedPulses / ps.requiredPulses) * 100);
          pulseText = `${activePulseSol.id} · ${ps.completedPulses}/${ps.requiredPulses} Beats`;
          pulseBarActive = true;
        } else if (nearestSol && !nearestSol.activated) {
          pulseText = nearestSol.aligned
            ? `${nearestSol.id} · Aligned [E/Click]`
            : `${nearestSol.id} · Rotate [E/Click]`;
          pulsePct = 0;
          pulseBarActive = nearestSol.aligned;
        }

        this.hudPulseValue.textContent = pulseText;
        this.hudPulseFill.style.width = `${pulsePct}%`;
        this.hudPulseWrap.setAttribute("aria-valuenow", String(pulsePct));
        this.hudPulseWrap.classList.toggle("is-active", pulseBarActive);
      }

      this.hudPlayerStatus.textContent = runtimeLevel.player.status;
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

        const runtimeLevel = this.stateManager.getRuntimeLevel();
        const state = this.stateManager.getState();
        const nearestSolenoid =
          state === GAME_CONFIG.STATES.PLAYING
            ? this.solenoidSystem.getNearestSolenoid(runtimeLevel)
            : null;
        this.renderer.render(runtimeLevel, this.elapsed, state, nearestSolenoid);

        this._updateFps(rawDt);
        this.rafId = global.requestAnimationFrame(tick);
      };

      this.rafId = global.requestAnimationFrame(tick);
    }

    _fixedUpdate(dt) {
      const state = this.stateManager.getState();
      if (state === GAME_CONFIG.STATES.PAUSED) {
        return;
      }
      this.elapsed += dt;
      this.renderer.updateMotes(dt);

      if (state === GAME_CONFIG.STATES.PLAYING) {
        const runtimeLevel = this.stateManager.getRuntimeLevel();
        const prevStatus = runtimeLevel.player.status;
        const prevContamRounded = Math.round(runtimeLevel.contamination.current);
        const prevDanger = runtimeLevel.contamination.inDanger;
        const prevPulseKey = this._getPulseHudKey(runtimeLevel);

        this.unstableTileSystem.update(runtimeLevel, dt, this.elapsed);
        const playerResult = this.playerController.update(runtimeLevel, this.input, dt);
        this.pinLockSystem.update(runtimeLevel, dt);
        const sporeResult = this.sporeSystem.update(runtimeLevel, dt);
        const reachedExit = this.solenoidSystem.update(runtimeLevel, dt);

        if (sporeResult.exposed) {
          runtimeLevel.player.status = "Exposed · Contaminated!";
        }

        if (
          runtimeLevel.player.status !== prevStatus ||
          Math.round(runtimeLevel.contamination.current) !== prevContamRounded ||
          runtimeLevel.contamination.inDanger !== prevDanger ||
          this._getPulseHudKey(runtimeLevel) !== prevPulseKey
        ) {
          this._syncHUD(runtimeLevel);
        }

        if (playerResult && playerResult.fellIntoHazard) {
          this.audio.playCue("alarm");
          this.stateManager.changeState(GAME_CONFIG.STATES.GAME_OVER, {
            reason: `Fell into the unrecoverable conservatory sump in ${runtimeLevel.blueprint.wingCode}.`,
            statusLabel: "Hazard · Offline"
          });
          return;
        }

        if (sporeResult.gameOver) {
          this.audio.playCue("alarm");
          this.stateManager.changeState(GAME_CONFIG.STATES.GAME_OVER, {
            reason: `Spore-drift contamination reached 100% in ${runtimeLevel.blueprint.wingCode}.`,
            statusLabel: "Contaminated · Offline"
          });
          return;
        }

        if (reachedExit) {
          const { newlyUnlocked } = this.progression.completeLevel(runtimeLevel.id);
          this._buildWingSelectorCards();
          if (runtimeLevel.blueprint.isFinalLevel) {
            this.audio.playVictoryFanfare();
            this.renderer.spawnVictoryPetals();
          } else {
            this.audio.playCue("chime");
          }
          const unlockNote = newlyUnlocked ? ` · Wing 0${newlyUnlocked} Unlocked!` : "";
          this.stateManager.changeState(GAME_CONFIG.STATES.LEVEL_COMPLETE, {
            summary: `${runtimeLevel.blueprint.floraSpecies} preserved · All ${runtimeLevel.objectives.totalPinLocks} pin-lock(s) energized${unlockNote}`
          });
        }
      }
    }

    _getPulseHudKey(runtimeLevel) {
      const nearest = this.solenoidSystem.getNearestSolenoid(runtimeLevel);
      const activePulse = runtimeLevel.solenoids.find(
        (sol) => !sol.activated && sol.pulseSession && sol.pulseSession.active
      );
      const energized = runtimeLevel.solenoids.filter((sol) => sol.energized).length;
      const activeKey = activePulse
        ? `${activePulse.id}:${activePulse.pulseSession.completedPulses}/${activePulse.pulseSession.requiredPulses}`
        : "";
      const nearestKey = nearest ? `${nearest.id}:${nearest.aligned}:${nearest.activated}` : "";
      return `${energized}|${activeKey}|${nearestKey}`;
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
   * 9. Bootstrap on DOMContentLoaded
   * ---------------------------------------------------------------------- */
  global.addEventListener("DOMContentLoaded", () => {
    const engine = new GameEngine();
    global.PressedFloraSolenoid = {
      engine,
      progression: engine.progression,
      stateManager: engine.stateManager,
      platformSystem: engine.platformSystem,
      playerController: engine.playerController,
      pinLockSystem: engine.pinLockSystem,
      solenoidSystem: engine.solenoidSystem,
      unstableTileSystem: engine.unstableTileSystem,
      sporeSystem: engine.sporeSystem,
      config: GAME_CONFIG
    };
    engine.init();
  });
})(window);
