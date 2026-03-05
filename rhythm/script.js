document.addEventListener('DOMContentLoaded', () => {
  const NOTE_COLORS = ['#e74c3c', '#3498db', '#2ecc71', '#f39c12', '#9b59b6', '#1abc9c'];

  // Parse URL param
  const urlParams = new URLSearchParams(window.location.search);
  const encodedLink = urlParams.get('link');
  const instructions = document.getElementById('instructions');

  if (!encodedLink) {
    instructions.innerHTML =
      'No link provided. Add <code>?link=BASE64_ENCODED_URL</code> or use the <a href="encode.html">encoder</a>.';
    return;
  }

  let originalLink;
  try {
    originalLink = atob(encodedLink);
  } catch (e) {
    instructions.textContent = 'Invalid base64 link. Use the encoder tool.';
    return;
  }

  // Config
  const TOTAL_SUBDIVISIONS = 256;
  const DISPLAY_SUBDIVISIONS = 32;
  const SUBDIVISION_SPEED = 10; // subdivisions per second
  const NOTE_SPEED_PX = 500; // pixels per second for display (derived from game area height / time)

  // DOM
  const scoreDisplay = document.getElementById('score-display');
  const feedbackEl = document.getElementById('feedback');
  const gameContainer = document.getElementById('game-container');
  const hitZone = document.getElementById('hit-zone');
  const startButton = document.getElementById('start-button');
  const linkContainer = document.getElementById('link-container');
  const hiddenLink = document.getElementById('hidden-link');

  // Game state
  let state = {
    score: 0,
    currentSubdivision: 0,
    previousSubdivision: 0,
    isRunning: false,
    gameCompleted: false,
    notes: [],
    lastFrameTime: 0,
  };

  // Seeded random
  function seededRandom(seed) {
    let s = Array.from(seed).reduce((acc, c) => acc + c.charCodeAt(0), 0);
    return () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  }

  // Generate note subdivisions from seed
  function generateRhythms(seed) {
    const random = seededRandom(seed);
    const density = 0.15 + seed.length / 1000;
    const pattern = [];
    for (let i = 0; i < TOTAL_SUBDIVISIONS; i++) {
      if (random() < density) pattern.push(i);
    }
    return pattern;
  }

  const rhythmPattern = generateRhythms(encodedLink);

  // Get hit zone Y position within game container
  function getHitZoneY() {
    return gameContainer.offsetHeight - 60; // matches CSS bottom: 60px
  }

  // Convert subdivision to Y pixel position
  function subdivisionToY(subdivision) {
    const hitY = getHitZoneY();
    const relativePosition = (subdivision - state.currentSubdivision) / DISPLAY_SUBDIVISIONS;
    // relativePosition 0 = at hit zone, 1 = at top (not yet visible)
    return hitY - relativePosition * hitY;
  }

  function noteColor(index) {
    return NOTE_COLORS[index % NOTE_COLORS.length];
  }

  function createNoteElement(color) {
    const el = document.createElement('div');
    el.className = 'note';
    el.style.backgroundColor = color;
    gameContainer.appendChild(el);
    return el;
  }

  function spawnInitialNotes() {
    state.notes = [];
    document.querySelectorAll('.note').forEach(n => n.remove());

    const visibleEnd = state.currentSubdivision + DISPLAY_SUBDIVISIONS;
    rhythmPattern
      .filter(s => s >= state.currentSubdivision && s < visibleEnd)
      .forEach((subdivision, i) => {
        const y = subdivisionToY(subdivision);
        const el = createNoteElement(noteColor(subdivision));
        el.style.top = y - 25 + 'px'; // center the circle on Y
        state.notes.push({ el, subdivision, hit: false, colorIndex: subdivision });
      });
  }

  function spawnNoteIfNeeded() {
    const nextSub = Math.floor(state.currentSubdivision + DISPLAY_SUBDIVISIONS);
    if (
      rhythmPattern.includes(nextSub) &&
      !state.notes.find(n => n.subdivision === nextSub)
    ) {
      const el = createNoteElement(noteColor(nextSub));
      el.style.top = '-55px';
      state.notes.push({ el, subdivision: nextSub, hit: false });
    }
  }

  function updateNotes() {
    const hitY = getHitZoneY();

    state.notes.forEach(note => {
      if (note.hit) return;

      const y = subdivisionToY(note.subdivision);
      note.el.style.top = (y - 25) + 'px';

      // Miss: note passed the hit zone
      if (y > hitY + 60) {
        note.hit = true;
        note.el.remove();
        updateScore(-1);
        showFeedback('Miss', 'red');
      }
    });

    state.notes = state.notes.filter(n => !n.hit);
  }

  function gameLoop(timestamp) {
    if (!state.isRunning) return;

    const delta = timestamp - state.lastFrameTime;
    state.lastFrameTime = timestamp;

    state.previousSubdivision = state.currentSubdivision;
    state.currentSubdivision += (delta / 1000) * SUBDIVISION_SPEED;

    // Spawn new notes as they enter the visible window
    const prevNext = Math.floor(state.previousSubdivision + DISPLAY_SUBDIVISIONS);
    const currNext = Math.floor(state.currentSubdivision + DISPLAY_SUBDIVISIONS);
    if (currNext > prevNext) spawnNoteIfNeeded();

    updateNotes();

    if (state.currentSubdivision >= TOTAL_SUBDIVISIONS && state.notes.length === 0) {
      endGame();
      return;
    }

    requestAnimationFrame(gameLoop);
  }

  function startGame() {
    state.score = 0;
    state.currentSubdivision = 0;
    state.previousSubdivision = 0;
    state.isRunning = true;
    state.gameCompleted = false;
    state.notes = [];

    scoreDisplay.textContent = 'Score: 0';
    linkContainer.style.display = 'none';
    instructions.style.visibility = 'hidden';

    spawnInitialNotes();

    state.lastFrameTime = performance.now();
    startButton.textContent = 'Restart';
    requestAnimationFrame(gameLoop);
  }

  function endGame() {
    state.isRunning = false;
    state.gameCompleted = true;
    instructions.style.visibility = 'visible';
    showFeedback(`Done! Score: ${state.score}`);

    if (state.score > 0) {
      setTimeout(() => {
        linkContainer.style.display = 'block';
        hiddenLink.href = originalLink;
        hiddenLink.textContent = originalLink;
      }, 800);
    }
  }

  function checkHit() {
    if (state.notes.length === 0) return;

    const hitY = getHitZoneY();
    let closest = null;
    let closestDist = Infinity;

    state.notes.forEach(note => {
      if (note.hit) return;
      const noteY = subdivisionToY(note.subdivision);
      const dist = Math.abs(noteY - hitY);
      if (dist < closestDist) {
        closest = note;
        closestDist = dist;
      }
    });

    const windowPx = 10;
    if (closest && closestDist < windowPx * 2) {
      closest.hit = true;
      const noteTop = closest.el.style.top;
      const noteBg = closest.el.style.backgroundColor;
      closest.el.remove();

      if (closestDist < windowPx) {
        updateScore(2);
        showFeedback('Perfect!', 'limegreen');
        spawnRipple(noteTop, noteBg);
      } else {
        updateScore(1);
        showFeedback('Good', '#f39c12');
        spawnRipple(noteTop, '#f39c12');
      }
    }
  }

  function spawnRipple(top, color) {
    const ripple = document.createElement('div');
    ripple.className = 'ripple';
    ripple.style.top = top;
    ripple.style.left = '50%';
    ripple.style.backgroundColor = color;
    gameContainer.appendChild(ripple);
    ripple.addEventListener('animationend', () => ripple.remove());
  }

  function updateScore(points) {
    state.score += points;
    scoreDisplay.textContent = `Score: ${state.score}`;
  }

  function showFeedback(text, color = '#333') {
    feedbackEl.textContent = text;
    feedbackEl.style.color = color;
    setTimeout(() => { feedbackEl.textContent = ''; }, 500);
  }

  startButton.addEventListener('click', startGame);

  document.addEventListener('keydown', e => {
    if (e.key === ' ' && state.isRunning) {
      e.preventDefault();
      checkHit();
    }
  });

  // Touch support
  gameContainer.addEventListener('touchstart', e => {
    if (state.isRunning) {
      e.preventDefault();
      checkHit();
    }
  }, { passive: false });
});
