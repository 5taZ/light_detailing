import { SERVICES, CARS, PPF_PACKAGES, YANDEX_REVIEWS, formatBYN } from './data/content.js';
import { MustangStage } from './scene/MustangStage.js';
import { MudWiper } from './scene/MudWiper.js';

const DOM = {
  canvas: document.getElementById('webgl-canvas'),
  loader: document.getElementById('loader'),
  loaderBar: document.getElementById('loader-bar'),

  heroHeadlineMud: document.getElementById('hero-headline-mud'),
  wipeZone: document.getElementById('wipe-zone'),
  wipeHint: document.getElementById('wipe-hint'),
  mudReplayBtn: document.getElementById('mud-replay-btn'),
  polisherCursor: document.getElementById('polisher-cursor'),

  servicesSticky: document.querySelector('.services-sticky'),
  servicesList: document.getElementById('services-list'),
  serviceLeaders: document.getElementById('service-leaders'),

  ppfPackages: document.getElementById('ppf-packages'),
  ppfDescription: document.getElementById('ppf-description'),
  ppfPriceValue: document.getElementById('ppf-price-value'),
  ppfBookBtn: document.getElementById('ppf-book-btn'),
  ppfBookMobileLabel: document.getElementById('ppf-book-mobile-label'),
  ppfOrbitZone: document.getElementById('ppf-orbit-zone'),
  carSwitcher: document.getElementById('car-switcher'),
  carSwitcherThumb: document.getElementById('car-switcher-thumb'),

  worksTrackLanes: Array.from(document.querySelectorAll('.works-track-lane')),
  worksQuote: document.getElementById('works-quote'),
  worksAuthor: document.getElementById('works-author'),
  reviewPrev: document.getElementById('review-prev'),
  reviewNext: document.getElementById('review-next'),
  reviewCounter: document.getElementById('review-counter'),

  mobileMenuDialog: document.getElementById('mobile-menu-dialog'),
  bookingDialog: document.getElementById('booking-dialog'),
  bookingSummary: document.getElementById('booking-summary'),
  bookingForm: document.getElementById('booking-form'),
  bookingCarInput: document.getElementById('booking-car-input'),
  bookingContactInput: document.getElementById('booking-contact-input'),
  bookingError: document.getElementById('booking-error'),
  bookingSuccess: document.getElementById('booking-success'),
  bookingTgLink: document.getElementById('booking-tg-link'),
};

const SCENE_IDS = ['hero', 'services', 'ppf', 'works', 'contacts'];
const sceneEls = SCENE_IDS.map((id) => document.getElementById(id));
const navLinks = Array.from(document.querySelectorAll('.nav-link[data-scroll-target]'));
const progressDots = Array.from(document.querySelectorAll('.progress-dot'));

const state = {
  activeScene: 0,
  visibleScene: 0,
  selectedCar: 'mustang',
  selectedPkgIndex: 3, // Default: "Максимальный" (3 000 BYN) matching visual references!
  activeServiceId: null,
  ready: false,
};

/* ============================================================
   1. SERVICES LIST & 3D-PROJECTED SVG LEADER CALLOUTS
   ============================================================ */

const serviceGroupEls = new Map();
const leaderEls = new Map();

function buildServicesUI() {
  DOM.servicesList.innerHTML = '';
  DOM.serviceLeaders.innerHTML = '';
  const svgNS = 'http://www.w3.org/2000/svg';

  for (const svc of SERVICES) {
    const groupEl = document.createElement('div');
    groupEl.className = 'service-group';
    groupEl.dataset.serviceId = svc.id;

    const titleEl = document.createElement('h3');
    titleEl.className = 'service-group-title';
    titleEl.textContent = svc.title;

    const rowsEl = document.createElement('div');
    rowsEl.className = 'service-rows';

    for (const item of svc.items) {
      const row = document.createElement('div');
      row.className = 'service-row';
      row.innerHTML = `
        <span class="service-row-name">
          <span class="svc-name-desktop">${item.name}</span>
          <span class="svc-name-mobile">${item.mobileName || item.name}</span>
        </span>
        <span class="service-row-dots" aria-hidden="true"></span>
        <span class="service-row-price"><span class="price-prefix">от</span><span class="price-num">${item.price}</span></span>
      `;
      rowsEl.appendChild(row);
    }

    groupEl.append(titleEl, rowsEl);
    DOM.servicesList.appendChild(groupEl);
    serviceGroupEls.set(svc.id, { groupEl, titleEl, svc });

    const g = document.createElementNS(svgNS, 'g');
    g.setAttribute('class', 'leader-group');
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('class', 'leader-path');
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('class', 'leader-dot');
    dot.setAttribute('r', '4.2');
    g.append(path, dot);
    DOM.serviceLeaders.appendChild(g);
    leaderEls.set(svc.id, { g, path, dot });

    const setHover = (active) => {
      state.activeServiceId = active ? svc.id : null;
      groupEl.classList.toggle('is-active', active);
      g.classList.toggle('is-active', active);
    };

    groupEl.addEventListener('pointerenter', () => setHover(true));
    groupEl.addEventListener('pointerleave', () => setHover(false));
  }
}

function updateServiceLeaders(stage, show) {
  if (window.innerWidth <= 820 || !show) {
    DOM.serviceLeaders.style.opacity = '0';
    return;
  }

  DOM.serviceLeaders.style.opacity = '1';
  const stickyRect = DOM.servicesSticky.getBoundingClientRect();

  for (const svc of SERVICES) {
    const entry = serviceGroupEls.get(svc.id);
    const leader = leaderEls.get(svc.id);
    if (!entry || !leader) continue;

    const carPt = stage.projectCarPoint(svc.anchor);
    const ax = carPt.x - stickyRect.left;
    const ay = carPt.y - stickyRect.top;

    const titleRect = entry.titleEl.getBoundingClientRect();
    const tx = titleRect.left - stickyRect.left - 16;
    const ty = titleRect.top - stickyRect.top + titleRect.height * 0.52;

    const elbowX = Math.max(ax + 34, tx - 38);
    const d = `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${elbowX.toFixed(1)} ${ay.toFixed(1)} L ${tx.toFixed(1)} ${ty.toFixed(1)}`;
    leader.path.setAttribute('d', d);
    leader.dot.setAttribute('cx', ax.toFixed(1));
    leader.dot.setAttribute('cy', ay.toFixed(1));
  }
}

/* ============================================================
   2. PPF CONFIGURATOR & CAR CLASS SWITCHER
   ============================================================ */

let ppfButtons = [];

function getPackagePrice(pkg) {
  const mult = CARS[state.selectedCar]?.multiplier ?? 1.0;
  return pkg.basePrice * mult;
}

function refreshPpfCopyAndPrices() {
  const isMob = window.innerWidth <= 820;
  PPF_PACKAGES.forEach((pkg, idx) => {
    const priceEl = ppfButtons[idx]?.querySelector('.ppf-pkg-price');
    if (priceEl) {
      priceEl.textContent = formatBYN(getPackagePrice(pkg));
    }
  });
  const current = PPF_PACKAGES[state.selectedPkgIndex];
  const formatted = formatBYN(getPackagePrice(current));
  DOM.ppfPriceValue.textContent = formatted;
  if (DOM.ppfBookMobileLabel) {
    DOM.ppfBookMobileLabel.textContent = `Записаться, ${formatted} BYN`;
  }
  DOM.ppfDescription.textContent = isMob && current.mobileDescription ? current.mobileDescription : current.description;
}

function selectPackage(index, stage) {
  state.selectedPkgIndex = index;

  ppfButtons.forEach((btn, idx) => {
    const active = idx === index;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });

  refreshPpfCopyAndPrices();
  stage.setPpfPackageIndex(index);
}

function layoutCarThumb() {
  if (window.innerWidth <= 820) return;
  const active = DOM.carSwitcher?.querySelector('.car-tab.is-active');
  if (!active || !DOM.carSwitcherThumb) return;
  const tabRect = active.getBoundingClientRect();
  const parentRect = DOM.carSwitcher.getBoundingClientRect();
  if (tabRect.width === 0) return;
  DOM.carSwitcherThumb.style.width = `${tabRect.width}px`;
  DOM.carSwitcherThumb.style.transform = `translate3d(${tabRect.left - parentRect.left - 4}px, 0, 0)`;
}

function buildPpfUI(stage) {
  DOM.ppfPackages.innerHTML = '';
  ppfButtons = [];

  PPF_PACKAGES.forEach((pkg, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ppf-pkg-btn';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(idx === state.selectedPkgIndex));
    btn.dataset.index = String(idx);
    btn.innerHTML = `
      <span class="ppf-pkg-name">${pkg.name}</span>
      <span class="ppf-pkg-price"></span>
    `;
    btn.addEventListener('click', () => selectPackage(idx, stage));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        const next = (idx + 1) % PPF_PACKAGES.length;
        selectPackage(next, stage);
        ppfButtons[next].focus();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = (idx - 1 + PPF_PACKAGES.length) % PPF_PACKAGES.length;
        selectPackage(prev, stage);
        ppfButtons[prev].focus();
      }
    });
    DOM.ppfPackages.appendChild(btn);
    ppfButtons.push(btn);
  });

  const carTabs = Array.from(DOM.carSwitcher.querySelectorAll('.car-tab'));
  carTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const carKey = tab.dataset.car;
      if (!CARS[carKey]) return;
      state.selectedCar = carKey;
      carTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      });
      layoutCarThumb();
      stage.setCarClassYaw(CARS[carKey].yawOffset);
      refreshPpfCopyAndPrices();
    });
  });

  requestAnimationFrame(layoutCarThumb);
  window.addEventListener('resize', () => {
    layoutCarThumb();
    refreshPpfCopyAndPrices();
  });

  // Horizontal drag-orbit on the PPF 3D Mustang
  let dragging = false;
  let lastX = 0;
  DOM.ppfOrbitZone.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    DOM.ppfOrbitZone.setPointerCapture(e.pointerId);
  });
  DOM.ppfOrbitZone.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    stage.addOrbitDrag(dx);
  });
  const endDrag = () => {
    dragging = false;
  };
  DOM.ppfOrbitZone.addEventListener('pointerup', endDrag);
  DOM.ppfOrbitZone.addEventListener('pointercancel', endDrag);

  selectPackage(state.selectedPkgIndex, stage);
}

/* ============================================================
   3. DISCRETE 5-SCENE CONTROLLER (ZERO MID-SCROLL LIMBO!)
   ============================================================ */

function isModalOpen() {
  return Boolean(DOM.bookingDialog.open || DOM.mobileMenuDialog?.open);
}

function setVisibleSceneUI(sceneIndex) {
  state.visibleScene = sceneIndex;
  sceneEls.forEach((el, idx) => {
    const active = idx === sceneIndex;
    el.classList.toggle('is-active', active);
    el.setAttribute('aria-hidden', String(!active));
  });
  if (sceneIndex >= 0 && SCENE_IDS[sceneIndex]) {
    document.body.dataset.scene = SCENE_IDS[sceneIndex];
  }
  if (sceneIndex === 2) {
    requestAnimationFrame(layoutCarThumb);
  }
}

function updateNavIndicators(sceneIndex) {
  const activeId = SCENE_IDS[sceneIndex];
  navLinks.forEach((link) => {
    link.classList.toggle('is-active', link.dataset.scrollTarget === activeId);
  });
  progressDots.forEach((dot, idx) => {
    dot.classList.toggle('is-active', idx === sceneIndex);
  });
}

function createSceneDeck(stage, getWiper) {
  let lockUntil = 0;
  let wheelAccum = 0;
  let wheelResetTimer = null;

  const maxScene = SCENE_IDS.length - 1;

  const navigate = (targetIndex, instant = false) => {
    const clamped = Math.max(0, Math.min(maxScene, Math.round(targetIndex)));
    if (clamped === state.activeScene && !instant) return;

    state.activeScene = clamped;
    document.body.dataset.scene = SCENE_IDS[clamped];
    updateNavIndicators(clamped);

    if (!instant) {
      setVisibleSceneUI(-1);
    } else {
      setVisibleSceneUI(clamped);
    }

    stage.goToScene(clamped, instant);
    lockUntil = performance.now() + (instant ? 120 : 820);
    wheelAccum = 0;
  };

  let lastInnerScrollAt = 0;

  const getScrollableSheet = (targetEl) => {
    const scroller = targetEl?.closest?.('.services-panel, .ppf-controls, .works-content');
    if (!scroller) return null;
    const style = getComputedStyle(scroller);
    if (style.overflowY !== 'auto' && style.overflowY !== 'scroll') return null;
    if (scroller.scrollHeight <= scroller.clientHeight + 2) return null;
    return scroller;
  };

  const isAtEdge = (scroller, dir) => {
    if (dir > 0) return scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
    return scroller.scrollTop <= 2;
  };

  document.querySelectorAll('.services-panel, .ppf-controls, .works-content').forEach((el) => {
    el.addEventListener(
      'scroll',
      () => {
        lastInnerScrollAt = performance.now();
      },
      { passive: true }
    );
  });

  // 1. Mouse wheel & trackpad
  window.addEventListener(
    'wheel',
    (e) => {
      if (isModalOpen()) return;
      const dir = e.deltaY > 0 ? 1 : e.deltaY < 0 ? -1 : 0;
      if (!dir) return;

      const sheet = getScrollableSheet(e.target);
      if (sheet) {
        if (!isAtEdge(sheet, dir)) {
          lastInnerScrollAt = performance.now();
          wheelAccum = 0;
          return;
        }
        if (performance.now() - lastInnerScrollAt < 450) {
          wheelAccum = 0;
          return;
        }
      }

      e.preventDefault();
      const now = performance.now();
      if (now < lockUntil || stage.isTransitioning) {
        wheelAccum = 0;
        return;
      }

      wheelAccum += e.deltaY;
      clearTimeout(wheelResetTimer);
      wheelResetTimer = setTimeout(() => {
        wheelAccum = 0;
      }, 140);

      if (Math.abs(wheelAccum) >= 38) {
        navigate(state.activeScene + (wheelAccum > 0 ? 1 : -1));
      }
    },
    { passive: false }
  );

  // 2. Touch vertical swipe between the 5 scenes
  //    Protects both inner-sheet scrolling AND horizontal mud-wiping on Hero!
  let touchStartX = 0;
  let touchStartY = 0;
  let touchSheet = null;
  let touchStartScrollTop = 0;
  let touchAtTopAtStart = true;
  let touchAtBottomAtStart = true;
  let touchActive = false;

  window.addEventListener(
    'touchstart',
    (e) => {
      if (isModalOpen() || e.touches.length !== 1) return;
      touchActive = true;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchSheet = getScrollableSheet(e.target);
      if (touchSheet) {
        touchStartScrollTop = touchSheet.scrollTop;
        touchAtTopAtStart = touchSheet.scrollTop <= 2;
        touchAtBottomAtStart =
          touchSheet.scrollTop + touchSheet.clientHeight >= touchSheet.scrollHeight - 2;
      } else {
        touchStartScrollTop = 0;
        touchAtTopAtStart = true;
        touchAtBottomAtStart = true;
      }
    },
    { passive: true }
  );

  window.addEventListener(
    'touchend',
    (e) => {
      if (!touchActive || isModalOpen() || !e.changedTouches.length) return;
      touchActive = false;
      const wiper = getWiper();
      if (wiper?.isWipingHorizontal) return;

      const now = performance.now();
      if (now < lockUntil || stage.isTransitioning) return;

      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;

      if (Math.abs(dy) < 52 || Math.abs(dy) < Math.abs(dx) * 1.3) return;

      const dir = dy < 0 ? 1 : -1;

      if (touchSheet) {
        if (Math.abs(touchSheet.scrollTop - touchStartScrollTop) > 2) return;
        if (dir > 0 && !touchAtBottomAtStart) return;
        if (dir < 0 && !touchAtTopAtStart) return;
        if (Math.abs(dy) < 68) return;
      }

      navigate(state.activeScene + dir);
    },
    { passive: true }
  );

  // 3. Keyboard navigation
  window.addEventListener('keydown', (e) => {
    if (isModalOpen()) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (document.activeElement?.closest?.('#ppf-packages') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      return;
    }

    if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
      e.preventDefault();
      navigate(state.activeScene + 1);
    } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
      e.preventDefault();
      navigate(state.activeScene - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      navigate(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      navigate(maxScene);
    }
  });

  // 4. Navbar & progress rail clicks
  document.querySelectorAll('[data-scroll-target]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const idx = SCENE_IDS.indexOf(el.dataset.scrollTarget);
      if (idx !== -1) navigate(idx);
    });
  });

  return { navigate };
}

/* ============================================================
   4. MODALS (BOOKING + MOBILE MENU)
   ============================================================ */

function bindModals(deck) {
  const openBooking = (contextText = '') => {
    const car = CARS[state.selectedCar];
    const pkg = PPF_PACKAGES[state.selectedPkgIndex];
    const price = formatBYN(getPackagePrice(pkg));

    DOM.bookingForm.hidden = false;
    DOM.bookingSuccess.hidden = true;
    DOM.bookingError.hidden = true;

    if (contextText === 'ppf') {
      DOM.bookingSummary.textContent = `Пакет «${pkg.name}» (${price} BYN) для ${car.fullName}. Плёнка Spectroll Premium, 210 мкм.`;
      DOM.bookingCarInput.value = car.fullName;
      const msg = encodeURIComponent(
        `Здравствуйте! Хочу записаться в Light Detailing: пакет «${pkg.name}» (${price} BYN), авто ${car.fullName}.`
      );
      DOM.bookingTgLink.href = `https://t.me/+375293979899?text=${msg}`;
    } else {
      DOM.bookingSummary.textContent =
        'Оставьте номер или откройте чат в Telegram — согласуем удобное время осмотра на ул. Щётовка, 35.';
      DOM.bookingCarInput.value = '';
      DOM.bookingTgLink.href = 'https://t.me/+375293979899';
    }

    DOM.bookingDialog.showModal();
  };

  document.querySelectorAll('[data-open-booking]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const isPpf = btn.id === 'ppf-book-btn';
      openBooking(isPpf ? 'ppf' : btn.dataset.bookingContext || '');
    });
  });

  document.querySelectorAll('[data-open-menu]').forEach((btn) => {
    btn.addEventListener('click', () => {
      DOM.mobileMenuDialog?.showModal();
    });
  });

  document.querySelectorAll('[data-menu-scene]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = SCENE_IDS.indexOf(btn.dataset.menuScene);
      DOM.mobileMenuDialog?.close();
      if (idx !== -1) deck.navigate(idx);
    });
  });

  document.querySelectorAll('[data-menu-booking]').forEach((btn) => {
    btn.addEventListener('click', () => {
      DOM.mobileMenuDialog?.close();
      openBooking('Запись из меню');
    });
  });

  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.closest('dialog')?.close();
    });
  });

  [DOM.bookingDialog, DOM.mobileMenuDialog].filter(Boolean).forEach((dialog) => {
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close();
    });
  });

  DOM.bookingForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const carVal = DOM.bookingCarInput.value.trim();
    const contactVal = DOM.bookingContactInput.value.trim();

    if (!carVal) {
      DOM.bookingError.textContent = 'Укажите марку и модель автомобиля, чтобы мастер рассчитал время и стоимость.';
      DOM.bookingError.hidden = false;
      DOM.bookingCarInput.focus();
      return;
    }
    if (contactVal.length < 5) {
      DOM.bookingError.textContent = 'Введите номер телефона (например, +375 29 …) или ник в Telegram для обратной связи.';
      DOM.bookingError.hidden = false;
      DOM.bookingContactInput.focus();
      return;
    }

    DOM.bookingError.hidden = true;
    DOM.bookingForm.hidden = true;
    DOM.bookingSuccess.hidden = false;
  });
}

function bindWorksReviews() {
  if (!DOM.worksQuote || !DOM.worksAuthor || !YANDEX_REVIEWS.length) return;
  let idx = 0;

  const renderReview = (nextIdx) => {
    idx = (nextIdx + YANDEX_REVIEWS.length) % YANDEX_REVIEWS.length;
    const rev = YANDEX_REVIEWS[idx];
    DOM.worksQuote.textContent = rev.quote;
    DOM.worksAuthor.textContent = `${rev.author}, ${rev.date}`;
    if (DOM.reviewCounter) {
      DOM.reviewCounter.textContent = `${idx + 1} / ${YANDEX_REVIEWS.length}`;
    }
  };

  DOM.reviewPrev?.addEventListener('click', () => renderReview(idx - 1));
  DOM.reviewNext?.addEventListener('click', () => renderReview(idx + 1));
  renderReview(0);
}

/* ============================================================
   5. BOOTSTRAP 3D STAGE, MUD WIPER & RENDER LOOP
   ============================================================ */

function init() {
  buildServicesUI();
  bindWorksReviews();

  let wiper = null;

  const stage = new MustangStage({
    canvas: DOM.canvas,
    onProgress: (p) => {
      DOM.loaderBar.style.width = `${Math.max(12, Math.round(p * 100))}%`;
    },
    onReady: () => {
      state.ready = true;
      DOM.loaderBar.style.width = '100%';
      setTimeout(() => {
        DOM.loader.classList.add('is-hidden');
        setTimeout(() => {
          if (wiper && state.activeScene === 0) {
            wiper.splashMud();
          }
        }, 280);
      }, 150);
    },
  });

  // Apply crisp sport tire tread texture to left vertical tracks on Scene 3 ("Сделано на Щётовке")
  if (stage.tireTrackDataUrl) {
    DOM.worksTrackLanes.forEach((lane) => {
      lane.style.backgroundImage = `url("${stage.tireTrackDataUrl}")`;
    });
  }

  wiper = new MudWiper({
    wipeZone: DOM.wipeZone,
    hintEl: DOM.wipeHint,
    replayBtn: DOM.mudReplayBtn,
    cursorEl: DOM.polisherCursor,
    headlineMudEl: DOM.heroHeadlineMud,
    headlineMudDataUrl: stage.headlineMudDataUrl,
  });

  stage.initUniforms(wiper.texture);
  buildPpfUI(stage);
  const deck = createSceneDeck(stage, () => wiper);
  bindModals(deck);

  setVisibleSceneUI(0);
  updateNavIndicators(0);

  // Debug / automated QA API
  window.__LIGHT_DETAILING__ = {
    stage,
    wiper,
    goToScene: (idx, instant = false) => deck.navigate(idx, instant),
    selectPackage: (idx) => selectPackage(idx, stage),
    setClean: () => wiper.clearMask(true),
    setDirty: () => {
      wiper.splashMud();
      wiper.currentMudStrength = 1;
    },
  };

  let lastTime = performance.now();

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    const heroMudMask = state.activeScene === 0 && stage.anim.timeline < 0.25
      ? Math.max(0, 1 - stage.anim.timeline * 4.5)
      : 0;
    wiper.setHeroActive(state.activeScene === 0 && stage.anim.progress >= 0.85);
    const mudStrength = wiper.update(dt, heroMudMask);

    const frame = stage.render(dt, mudStrength);

    if (frame.progress >= 0.68 && state.visibleScene !== frame.toScene) {
      setVisibleSceneUI(frame.toScene);
    }

    updateServiceLeaders(stage, state.visibleScene === 1 && frame.progress >= 0.72);
  }

  requestAnimationFrame(tick);
}

init();
