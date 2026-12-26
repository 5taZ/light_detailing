import * as THREE from 'three';

/**
 * Real-time Hero mud-wipe polishing interaction matching Light Detailing references:
 * - Launches with rich mud coating + an iconic pre-wiped glossy swatch revealing crisp hex
 *   reflections and a spinning yellow rotary polishing pad parked right on the cleaning edge!
 * - On desktop: moving the pointer over the Mustang lifts the yellow pad and polishes live.
 * - On mobile: horizontal drag ("палец в сторону") wipes mud with the live yellow pad while
 *   vertical swipe up ("вверх листает страницу") passes through cleanly to the next scene.
 */
export class MudWiper {
  constructor({ wipeZone, hintEl, replayBtn, cursorEl, headlineMudEl, headlineMudDataUrl, onMudRatioChange }) {
    this.wipeZone = wipeZone;
    this.hintEl = hintEl;
    this.replayBtn = replayBtn;
    this.cursorEl = cursorEl;
    this.headlineMudEl = headlineMudEl;
    this.onMudRatioChange = onMudRatioChange;

    if (headlineMudEl && headlineMudDataUrl) {
      headlineMudEl.style.backgroundImage = `url("${headlineMudDataUrl}")`;
    }

    // Offscreen mask canvas: white (255) = muddy, black (0) = wiped spotless
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 512;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;

    this.isDirty = false;
    this.isCleaned = false;
    this.isHeroActive = true;
    this.hasInteracted = false;
    this.mudCoverage = 0;
    this.targetMudStrength = 0;
    this.currentMudStrength = 0;

    this.lastPt = null;
    this.padAngle = 0;
    this.cursorVisible = false;
    this.isRestingPad = false;
    this.sampleCounter = 0;
    this.isWipingHorizontal = false;

    this.clearMask(true);
    this._bindEvents();
    window.addEventListener('resize', () => {
      if (this.isDirty && this.isRestingPad && this.isHeroActive) {
        this._stampStarterSwatch();
        this._parkRestingPad();
      }
    });
  }

  /**
   * Triggers the signature mud splash-in with a crisp pre-wiped glossy hook swatch
   * and parks the yellow rotary polishing pad right on the wipe boundary.
   */
  splashMud() {
    this.isDirty = true;
    this.isCleaned = false;
    this.hasInteracted = false;
    this.isRestingPad = true;
    this.targetMudStrength = 1.0;
    this.lastPt = null;

    this._stampStarterSwatch();
    this._measureCoverage();

    this.wipeZone.classList.add('is-dirty');
    this.hintEl.classList.add('is-visible');
    if (this.replayBtn) this.replayBtn.hidden = true;
    this._parkRestingPad();
    this._syncHeadlineMud();
  }

  /**
   * Paints full mud mask, then carves the signature starter glossy swatch shown in
   * both desktop & mobile Hero references so frame 1 immediately showcases the
   * dramatic contrast between thick mud and mirror-black hex reflections!
   */
  _stampStarterSwatch() {
    const w = this.canvas.width;
    const h = this.canvas.height;
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillRect(0, 0, w, h);

    const isMob = window.innerWidth <= 820;
    const savedLast = this.lastPt;

    if (isMob) {
      // Mobile close-up: crisp polished glossy black swath across the upper front fender,
      // side hood edge & top of front wheel arch, ending right where the yellow pad rests!
      this.lastPt = null;
      const pts = [
        [w * 0.34, h * 0.64],
        [w * 0.56, h * 0.63],
        [w * 0.78, h * 0.64],
        [w * 0.94, h * 0.68],
        [w * 0.80, h * 0.73],
        [w * 0.52, h * 0.72],
        [w * 0.82, h * 0.73],
      ];
      for (const [px, py] of pts) {
        this._paintEraseStroke(px, py, 34);
      }
    } else {
      // Desktop side profile: bold wiped glossy swath across the driver door & side window
      // (framing "Проведите по кузову" on glossy black), ending at the yellow pad near rear wheel!
      this.lastPt = null;
      const pts = [
        [w * 0.43, h * 0.56],
        [w * 0.62, h * 0.56],
        [w * 0.69, h * 0.66],
        [w * 0.44, h * 0.67],
        [w * 0.46, h * 0.75],
        [w * 0.68, h * 0.74],
      ];
      for (const [px, py] of pts) {
        this._paintEraseStroke(px, py, 38);
      }
    }

    this.lastPt = savedLast;
    this.texture.needsUpdate = true;
  }

  _parkRestingPad() {
    if (!this.isDirty || !this.isHeroActive) return;
    const isMob = window.innerWidth <= 820;
    const x = isMob ? window.innerWidth * 0.83 : window.innerWidth * 0.695;
    const y = isMob ? window.innerHeight * 0.735 : window.innerHeight * 0.745;
    this.isRestingPad = true;
    this._showCursor(x, y);
  }

  clearMask(instant = false) {
    this.ctx.fillStyle = '#000000';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.texture.needsUpdate = true;
    this.mudCoverage = 0;
    this.isDirty = false;
    this.isCleaned = true;
    this.isRestingPad = false;
    this.targetMudStrength = 0;
    if (instant) {
      this.currentMudStrength = 0;
    }
    this.wipeZone.classList.remove('is-dirty');
    this.hintEl.classList.remove('is-visible');
    this._hideCursor();
    this._syncHeadlineMud();
  }

  setHeroActive(active) {
    const changed = this.isHeroActive !== active;
    this.isHeroActive = active;
    if (!active) {
      this._hideCursor();
    } else if (changed && this.isDirty && this.isRestingPad) {
      this._parkRestingPad();
    }
  }

  /**
   * Smoothly animates mud strength & gentle idle spin on the parked yellow rotary pad.
   */
  update(dt, heroVisibility) {
    const speed = this.targetMudStrength > this.currentMudStrength ? 4.2 : 5.2;
    const k = 1 - Math.exp(-speed * dt);
    this.currentMudStrength += (this.targetMudStrength - this.currentMudStrength) * k;
    if (Math.abs(this.targetMudStrength - this.currentMudStrength) < 0.003) {
      this.currentMudStrength = this.targetMudStrength;
    }

    if (this.isDirty && this.isHeroActive && this.isRestingPad && heroVisibility > 0.7) {
      this.padAngle += dt * 42;
      const isMob = window.innerWidth <= 820;
      const x = isMob ? window.innerWidth * 0.83 : window.innerWidth * 0.695;
      const y = isMob ? window.innerHeight * 0.735 : window.innerHeight * 0.745;
      this._showCursor(x, y);
    } else if (heroVisibility <= 0.7 && this.cursorVisible) {
      this._hideCursor();
    }

    this._syncHeadlineMud(heroVisibility);
    return this.currentMudStrength * heroVisibility;
  }

  _syncHeadlineMud(heroVisibility = 1) {
    if (!this.headlineMudEl) return;
    const op = Math.max(0, Math.min(1, this.currentMudStrength * Math.min(1, this.mudCoverage * 1.25) * heroVisibility));
    this.headlineMudEl.style.opacity = op.toFixed(3);
    if (this.onMudRatioChange) {
      this.onMudRatioChange(op);
    }
  }

  _bindEvents() {
    let activePointerId = null;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchMode = 'none'; // 'none' | 'wipe' | 'scroll'

    const performWipe = (clientX, clientY) => {
      if (!this.isDirty || !this.isHeroActive) return;

      this.isRestingPad = false;
      this._showCursor(clientX, clientY);

      if (!this.hasInteracted) {
        this.hasInteracted = true;
        this.hintEl.classList.remove('is-visible');
      }

      const cx = (clientX / window.innerWidth) * this.canvas.width;
      const cy = (clientY / window.innerHeight) * this.canvas.height;
      const isMob = window.innerWidth <= 820;
      const brushR = isMob ? 46 : Math.max(30, Math.min(44, (54 / window.innerWidth) * this.canvas.width + 26));
      this._paintEraseStroke(cx, cy, brushR);

      this.sampleCounter++;
      if (this.sampleCounter % 4 === 0) {
        this._measureCoverage();
      }
    };

    // Desktop mouse pointer hover & drag wiping
    this.wipeZone.addEventListener('pointerenter', (e) => {
      if (!this.isDirty || !this.isHeroActive || e.pointerType === 'touch') return;
      this.isRestingPad = false;
      this.lastPt = null;
      this._showCursor(e.clientX, e.clientY);
    });

    this.wipeZone.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      this.lastPt = null;
      if (this.isDirty && !this.hasInteracted) {
        this._parkRestingPad();
      } else {
        this._hideCursor();
      }
    });

    this.wipeZone.addEventListener('pointerdown', (e) => {
      if (!this.isDirty || !this.isHeroActive || e.pointerType === 'touch') return;
      activePointerId = e.pointerId;
      this.lastPt = null;
      performWipe(e.clientX, e.clientY);
    });

    this.wipeZone.addEventListener('pointermove', (e) => {
      if (!this.isDirty || !this.isHeroActive || e.pointerType === 'touch') return;
      performWipe(e.clientX, e.clientY);
    });

    this.wipeZone.addEventListener('pointerup', (e) => {
      if (e.pointerId === activePointerId) {
        activePointerId = null;
        this.lastPt = null;
      }
    });

    // Mobile dedicated touch handling:
    // "Палец в сторону моет машину, вверх листает страницу."
    this.wipeZone.addEventListener(
      'touchstart',
      (e) => {
        if (!this.isDirty || !this.isHeroActive || e.touches.length !== 1) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchMode = 'none';
        this.isWipingHorizontal = false;
        this.lastPt = null;
      },
      { passive: true }
    );

    this.wipeZone.addEventListener(
      'touchmove',
      (e) => {
        if (!this.isDirty || !this.isHeroActive || e.touches.length !== 1) return;
        const t = e.touches[0];
        const dx = t.clientX - touchStartX;
        const dy = t.clientY - touchStartY;

        if (touchMode === 'none') {
          if (Math.hypot(dx, dy) < 8) return;
          if (Math.abs(dx) >= Math.abs(dy) * 0.92) {
            touchMode = 'wipe';
            this.isWipingHorizontal = true;
            this.lastPt = null;
            performWipe(touchStartX, touchStartY);
          } else {
            touchMode = 'scroll';
            this.isWipingHorizontal = false;
            return;
          }
        }

        if (touchMode === 'wipe') {
          e.preventDefault();
          performWipe(t.clientX, t.clientY);
        }
      },
      { passive: false }
    );

    const endTouch = () => {
      if (touchMode === 'wipe') {
        this._measureCoverage();
        if (this.isDirty) {
          this._hideCursor();
        }
      }
      touchMode = 'none';
      this.lastPt = null;
      // Clear flag right after touchend bubbles so scene deck ignores wipe gestures
      setTimeout(() => {
        this.isWipingHorizontal = false;
      }, 0);
    };

    this.wipeZone.addEventListener('touchend', endTouch, { passive: true });
    this.wipeZone.addEventListener('touchcancel', endTouch, { passive: true });

    if (this.replayBtn) {
      this.replayBtn.addEventListener('click', () => {
        this.splashMud();
      });
    }
  }

  _autoPolishClean() {
    this.isCleaned = true;
    this.isDirty = false;
    this.isRestingPad = false;
    this.targetMudStrength = 0;
    this.mudCoverage = 0;
    this.wipeZone.classList.remove('is-dirty');
    this.hintEl.classList.remove('is-visible');
    this._hideCursor();
    if (this.replayBtn) {
      this.replayBtn.hidden = false;
    }
  }

  _paintEraseStroke(x, y, radius) {
    const ctx = this.ctx;
    const stamp = (px, py) => {
      const grad = ctx.createRadialGradient(px, py, radius * 0.72, px, py, radius);
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(0.86, 'rgba(0, 0, 0, 0.95)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    };

    if (this.lastPt) {
      const dx = x - this.lastPt.x;
      const dy = y - this.lastPt.y;
      const dist = Math.hypot(dx, dy);
      const step = Math.max(4, radius * 0.25);
      const steps = Math.max(1, Math.ceil(dist / step));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        stamp(this.lastPt.x + dx * t, this.lastPt.y + dy * t);
      }
      this.padAngle += dist * 2.4;
    } else {
      stamp(x, y);
    }

    this.lastPt = { x, y };
    this.texture.needsUpdate = true;
  }

  _measureCoverage() {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const isMob = window.innerWidth <= 820;

    // Sample strictly across the visible Mustang body band for accurate auto-polish completion!
    const x0 = Math.floor(w * (isMob ? 0.05 : 0.10));
    const y0 = Math.floor(h * (isMob ? 0.56 : 0.48));
    const sw = Math.floor(w * (isMob ? 0.90 : 0.80));
    const sh = Math.floor(h * (isMob ? 0.28 : 0.36));

    const img = this.ctx.getImageData(x0, y0, sw, sh).data;
    let sum = 0;
    let count = 0;
    for (let y = 0; y < sh; y += 8) {
      for (let x = 0; x < sw; x += 8) {
        const idx = (y * sw + x) * 4;
        sum += img[idx];
        count++;
      }
    }

    const ratio = count > 0 ? sum / (count * 255) : 0;
    this.mudCoverage = Math.max(0, Math.min(1, ratio));
    this._syncHeadlineMud();

    // Auto-finish glossy buff once >= 66% of the Mustang body is wiped clean
    if (this.mudCoverage < 0.34 && !this.isCleaned) {
      this._autoPolishClean();
    }
  }

  _showCursor(x, y) {
    if (!this.cursorEl) return;
    this.cursorVisible = true;
    this.cursorEl.classList.add('is-visible');
    this.cursorEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${this.padAngle.toFixed(1)}deg) scale(1)`;
  }

  _hideCursor() {
    if (!this.cursorEl || !this.cursorVisible) return;
    this.cursorVisible = false;
    this.cursorEl.classList.remove('is-visible');
  }
}
