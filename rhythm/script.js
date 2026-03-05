document.addEventListener('DOMContentLoaded', () => {
  // Get base64 link from URL
  const linkData = getBase64LinkFromURL();
  if (!linkData) return;

  // Store original link for later reveal
  const originalLink = linkData.decoded;

  // Set background color based on encoded link
  setBackgroundColor(linkData.encoded);

  // Game configuration - use encoded link to influence rhythm patterns
  const config = {
    totalSubdivisions: 256, // Total number of subdivisions in the song
    displaySubdivisions: 32, // Number of subdivisions to display on screen at once
    noteSpeed: 100, // pixels per second
    hitWindow: {
      perfect: 100, // milliseconds
      good: 300     // milliseconds
    },
    keyToPress: ' ', // space bar
    visibleSubdivisions: 256 // Total number of subdivisions to load
  };

  // Game state
  let gameState = {
    score: 0,
    currentSubdivision: 0,
    isRunning: false,
    notes: [],
    lastFrameTime: 0,
    noteWidth: 50,
    gameCompleted: false
  };

  // DOM elements
  const scoreDisplay = document.getElementById('score-display');
  const feedback = document.getElementById('feedback');
  const gameContainer = document.getElementById('game-container');
  const track = document.getElementById('track');
  const hitZone = document.getElementById('hit-zone');
  const keyIndicator = document.getElementById('key-indicator');
  const startButton = document.getElementById('start-button');
  const linkContainer = document.getElementById('link-container');
  const hiddenLink = document.getElementById('hidden-link');
  const instructions = document.getElementById('instructions');

  // Get hit zone position for calculations - wait for CSS to apply
  let gameContainerRect;

  // Ensure all layouts are properly initialized after the DOM is fully loaded
  setTimeout(() => {
    gameContainerRect = gameContainer.getBoundingClientRect();
    initialiseGame();
  }, 100);

  // Parse and decode the base64 link from URL
  function getBase64LinkFromURL() {
    const urlParams = new URLSearchParams(window.location.search);
    const encodedLink = urlParams.get('link');

    if (!encodedLink) {
      // If no link parameter, show instructions for creating a link
      document.getElementById('instructions').innerHTML =
        'No link provided! Add a base64-encoded link as a URL parameter: <br>' +
        '<code>?link=BASE64_ENCODED_LINK</code><br>' +
        'Or use the <a href="encode.html">encoder tool</a>.';
      return null;
    }

    try {
      const decodedLink = atob(encodedLink);
      return {
        encoded: encodedLink,
        decoded: decodedLink
      };
    } catch (e) {
      document.getElementById('instructions').innerHTML =
        'Invalid base64 encoded link provided! Use the <a href="encode.html">encoder tool</a>.';
      return null;
    }
  }

  // Set background color based on the encoded link
  function setBackgroundColor(encodedLink) {
    if (!encodedLink) return;

    // Generate a deterministic color based on the encoded link
    let hueSum = 0;
    for (let i = 0; i < encodedLink.length; i++) {
      hueSum += encodedLink.charCodeAt(i);
    }

    // Calculate hue (0-360), saturation (85-95%), and lightness (92-98%)
    const hue = hueSum % 360;
    const saturation = 15 + (hueSum % 10); // 15-25% saturation (subtle)
    const lightness = 25 + (hueSum % 10);   // darker for rhythm game theme

    // Apply the background color to the body
    document.body.style.backgroundColor = `hsl(${hue}, ${saturation}%, ${lightness}%)`;

    // Add subtle gradient to make it more interesting
    const complementaryHue = (hue + 30) % 360;
    document.body.style.backgroundImage = `
            linear-gradient(135deg, 
            hsl(${hue}, ${saturation}%, ${lightness}%) 0%, 
            hsl(${complementaryHue}, ${saturation}%, ${lightness}%) 100%)
        `;

    return {
      hue,
      saturation,
      lightness,
      cssColor: `hsl(${hue}, ${saturation}%, ${lightness}%)`
    };
  }

  // Seeded random number generator based on the encoded link
  function seededRandom(seed) {
    let state = Array.from(seed).reduce((acc, char) => acc + char.charCodeAt(0), 0);

    return function () {
      state = (state * 9301 + 49297) % 233280;
      return state / 233280;
    };
  }

  // Generate rhythm patterns based on the encoded link
  function generateRhythms(seed) {
    const random = seededRandom(seed);
    const rhythmPattern = [];

    // Determine note density (how frequently notes appear)
    const noteDensity = 0.15 + (seed.length / 1000); // Adjust based on seed

    // Generate notes throughout the entire subdivision range
    for (let subdivision = 0; subdivision < config.totalSubdivisions; subdivision++) {
      // Create patterns based on seed
      if (random() < noteDensity) {
        // Add the subdivision to our pattern
        rhythmPattern.push(subdivision);

        // 25% chance to add the next subdivision if it's not the last one
        // if (random() < 0.25 && subdivision < config.totalSubdivisions - 1) {
        //   subdivision++;
        //   rhythmPattern.push(subdivision);
        // }
      }
    }

    // Ensure we have at least some minimum number of notes
    // const minimumNotes = config.totalSubdivisions / 16;
    // if (rhythmPattern.length < minimumNotes) {
    //   const additionalNotes = minimumNotes - rhythmPattern.length;
    //   for (let i = 0; i < additionalNotes; i++) {
    //     const subdivision = Math.floor(random() * config.totalSubdivisions);
    //     if (!rhythmPattern.includes(subdivision)) {
    //       rhythmPattern.push(subdivision);
    //     }
    //   }
    //   // Sort the pattern after adding notes
    //   rhythmPattern.sort((a, b) => a - b);
    // }

    console.log("Generated rhythm pattern:", rhythmPattern);
    return rhythmPattern;
  }

  // Calculate perspective scale based on Y position
  function calculatePerspectiveScale(y, horizonY, bottomY) {
    // If note is above horizon, make it tiny
    if (y < horizonY) return 0.1;

    // Scale gradually from 0.2 at horizon to 1.0 at bottom
    const normalizedPosition = (y - horizonY) / (bottomY - horizonY);
    return 0.2 + normalizedPosition * 0.8;
  }

  // Calculate perspective x-offset based on Y position
  function calculatePerspectiveXOffset(y, horizonY, bottomY) {
    // No offset at the horizon or above
    if (y <= horizonY) return 0;

    // Calculate normalized position (0 at horizon, 1 at bottom)
    const normalizedPosition = (y - horizonY) / (bottomY - horizonY);

    // No offset at horizon, slight side-to-side movement as note approaches
    // This creates a subtle "swinging" effect simulating 3D motion
    return Math.sin(normalizedPosition * 3) * 10 * normalizedPosition;
  }

  // Create a note element
  function createNoteElement(y) {
    const note = document.createElement('div');
    note.classList.add('note');
    note.style.top = `${y}px`;

    // Calculate scale based on position (smaller at top, larger at bottom)
    const horizonY = gameContainerRect.height * 0.2; // 20% from top
    const bottomY = gameContainerRect.height;
    const scale = calculatePerspectiveScale(y, horizonY, bottomY);
    note.style.setProperty('--scale', scale);

    // Calculate x-offset for 3D effect
    const xOffset = calculatePerspectiveXOffset(y, horizonY, bottomY);
    note.style.setProperty('--x-offset', `${xOffset}px`);

    gameContainer.appendChild(note);
    return note;
  }

  // Spawn initial notes based on the rhythm pattern
  function spawnInitialNotes(rhythmPattern) {
    // Start at the horizon line (20% from top)
    const startY = gameContainerRect.height * 0.2;
    const playableAreaHeight = gameContainerRect.height * 0.6; // Area between horizon and hit zone

    // Clear existing notes
    gameState.notes = [];
    document.querySelectorAll('.note').forEach(note => note.remove());

    // Define the visible window of subdivisions (only show displaySubdivisions at a time)
    const visibleStart = gameState.currentSubdivision;
    const visibleEnd = Math.min(visibleStart + config.displaySubdivisions, config.totalSubdivisions);

    // Filter rhythm pattern to get only upcoming notes within the visible range
    const upcomingNotes = rhythmPattern.filter(subdivision =>
      subdivision >= visibleStart &&
      subdivision < visibleEnd
    );

    upcomingNotes.forEach(subdivision => {
      // Calculate how far along the note should be based on current subdivision
      const progress = (subdivision - visibleStart) / config.displaySubdivisions;

      // Calculate position - map from 0-1 progress to horizon-hitZone
      const y = startY + (progress * playableAreaHeight);

      // Only create notes that are within the visible area
      if (progress >= 0 && progress <= 1) {
        const noteElement = createNoteElement(y);

        gameState.notes.push({
          element: noteElement,
          y: y,
          hit: false,
          subdivision: subdivision,
          initialY: y // Store initial Y position for movement calculation
        });
      }
    });

    console.log(`Spawned ${gameState.notes.length} notes from subdivision ${visibleStart} to ${visibleEnd - 1}`);
  }

  // Spawn a single new note if needed
  function spawnNewNoteIfNeeded(rhythmPattern) {
    // Get the next subdivision that would enter the visible range
    const nextVisibleSubdivision = gameState.currentSubdivision + config.displaySubdivisions;

    // Check if this subdivision has a note
    if (rhythmPattern.includes(nextVisibleSubdivision)) {
      // Start at the horizon line (20% from top)
      const startY = gameContainerRect.height * 0.2;

      // Position at the horizon (top of playable area)
      const y = startY;
      const noteElement = createNoteElement(y);

      // Add the new note to the game state
      gameState.notes.push({
        element: noteElement,
        y: y,
        hit: false,
        subdivision: nextVisibleSubdivision,
        initialY: y // Store initial Y position for movement calculation
      });

      console.log(`Spawned new note at subdivision ${nextVisibleSubdivision}`);
    }
  }

  // Update note positions
  function updateNotes(deltaTime) {
    const speed = config.noteSpeed * (deltaTime / 1000);
    const hitZoneY = hitZone.getBoundingClientRect().top - gameContainerRect.top;
    const horizonY = gameContainerRect.height * 0.2; // 20% from top
    const bottomY = gameContainerRect.height;
    const playableAreaHeight = gameContainerRect.height * 0.6;

    gameState.notes.forEach(note => {
      if (note.hit) return;

      // Calculate the note's position relative to the current subdivision window
      const relativePosition = note.subdivision - gameState.currentSubdivision;
      const progress = relativePosition / config.displaySubdivisions;

      // Calculate position - map from 0-1 progress to horizon-hitZone
      const targetY = horizonY + (progress * playableAreaHeight);

      // Move note toward its target position
      note.y = targetY;
      note.element.style.top = `${note.y}px`;

      // Update scale for perspective effect
      const scale = calculatePerspectiveScale(note.y, horizonY, bottomY);
      note.element.style.setProperty('--scale', scale);

      // Update x-offset for perspective effect
      const xOffset = calculatePerspectiveXOffset(note.y, horizonY, bottomY);
      note.element.style.setProperty('--x-offset', `${xOffset}px`);

      // Remove notes that have gone off screen or are past the hit zone
      if (note.y > gameContainerRect.height + gameState.noteWidth || progress < 0) {
        if (!note.hit && progress < 0) {
          updateScore(-1);
          showFeedback("Miss!");
        }
        note.element.remove();
        note.hit = true;
      }
    });

    // Remove hit notes from the array
    gameState.notes = gameState.notes.filter(note => !note.hit);
  }

  // Game loop
  function gameLoop(timestamp) {
    if (!gameState.isRunning) return;

    const deltaTime = timestamp - gameState.lastFrameTime;
    gameState.lastFrameTime = timestamp;

    // Advance the current subdivision by a small increment based on time
    // This creates smooth scrolling through the subdivisions
    const subdivisionSpeed = 10; // Adjust this value to control how fast subdivisions scroll (subdivisions per second)
    const subdivisionAdvance = (deltaTime / 1000) * subdivisionSpeed;

    // Advance subdivision position
    gameState.currentSubdivision += subdivisionAdvance;

    // Check if we need to spawn a new note
    if (Math.floor(gameState.currentSubdivision + config.displaySubdivisions) >
      Math.floor(gameState.previousSubdivision + config.displaySubdivisions)) {
      spawnNewNoteIfNeeded(rhythmPattern);
    }

    // Store current subdivision for next frame comparison
    gameState.previousSubdivision = gameState.currentSubdivision;

    // Update note positions
    updateNotes(deltaTime);

    // Check if game is complete
    if (gameState.currentSubdivision >= config.totalSubdivisions && gameState.notes.length === 0) {
      endGame();
      return;
    }

    requestAnimationFrame(gameLoop);
  }

  // Start game - spawn notes and begin game loop
  function startGame() {
    if (gameState.gameCompleted) {
      // If game was completed, reinitialize
      initialiseGame();
    }

    // Clear existing notes and generate new ones
    gameState.notes = [];
    document.querySelectorAll('.note').forEach(note => note.remove());

    // Initialize subdivision tracking
    gameState.currentSubdivision = 0;
    gameState.previousSubdivision = 0;

    // Generate the first set of visible notes
    spawnInitialNotes(rhythmPattern);

    // Start the game loop
    gameState.isRunning = true;
    gameState.lastFrameTime = performance.now();
    showFeedback("Game started!");
    requestAnimationFrame(gameLoop);

    startButton.textContent = "Restart";
  }

  // Animate link reveal with a typewriter effect
  function animateLinkReveal() {
    // Create a smooth transition to reveal the link container
    linkContainer.style.display = 'block';
    setTimeout(() => {
      linkContainer.classList.remove('hidden');
    }, 10);

    // Set link href
    hiddenLink.href = originalLink;
    hiddenLink.textContent = originalLink;
  }

  // Play a success sound
  function playSuccessSound() {
    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();

      // Create success sound
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      // Set up a cheerful sound
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(523.25, audioContext.currentTime); // C5
      gainNode.gain.setValueAtTime(0.2, audioContext.currentTime);

      // Play rising notes
      oscillator.start();
      oscillator.frequency.setValueAtTime(587.33, audioContext.currentTime + 0.1); // D5
      oscillator.frequency.setValueAtTime(659.25, audioContext.currentTime + 0.2); // E5
      oscillator.frequency.setValueAtTime(698.46, audioContext.currentTime + 0.3); // F5
      gainNode.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.8);
      oscillator.stop(audioContext.currentTime + 0.8);
    } catch (e) {
      // Ignore if audio isn't supported
      console.log("Audio not supported in this browser");
    }
  }

  // End game
  function endGame() {
    gameState.isRunning = false;
    gameState.gameCompleted = true;

    showFeedback(`Game Over! Final Score: ${gameState.score}`);

    // If score is good enough, reveal the link
    if (gameState.score > 0) {
      // Hide instructions
      instructions.style.opacity = '0';
      setTimeout(() => {
        instructions.style.display = 'none';
      }, 300);

      // Play success sound
      playSuccessSound();

      // Reveal link with animation
      setTimeout(() => {
        animateLinkReveal();
      }, 1000);
    }
  }

  // Event listeners
  startButton.addEventListener('click', startGame);
  document.addEventListener('keydown', handleKeyPress);

  // Handle user input
  function handleKeyPress(event) {
    if (!gameState.isRunning || gameState.gameCompleted) return;

    if (event.key === config.keyToPress) {
      keyIndicator.style.backgroundColor = '#4CAF50';
      checkHit();
      setTimeout(() => {
        keyIndicator.style.backgroundColor = '#555';
      }, 100);
    }
  }

  // Check if there's a note to hit
  function checkHit() {
    if (gameState.notes.length === 0) return;

    const perfectY = hitZone.getBoundingClientRect().top + (hitZone.getBoundingClientRect().height / 2) - gameContainerRect.top;
    let closestNote = null;
    let closestDistance = Infinity;

    // Find the closest unhit note
    gameState.notes.forEach(note => {
      if (!note.hit) {
        const noteCenterY = note.y + (gameState.noteWidth / 2);
        const distance = Math.abs(noteCenterY - perfectY);

        if (distance < closestDistance) {
          closestNote = note;
          closestDistance = distance;
        }
      }
    });

    // Adjust hit window based on speed and subdivisions
    const pixelsPerMillisecond = config.noteSpeed / 1000;
    const perfectWindowPixels = config.hitWindow.perfect * pixelsPerMillisecond;
    const goodWindowPixels = config.hitWindow.good * pixelsPerMillisecond;

    if (closestNote && closestDistance < goodWindowPixels) {
      closestNote.hit = true;

      // Score based on accuracy
      if (closestDistance < perfectWindowPixels) {
        closestNote.element.style.backgroundColor = '#4CAF50'; // Green for perfect
        updateScore(2);
        showFeedback("Perfect!");
      } else {
        closestNote.element.style.backgroundColor = '#FFC107'; // Amber for good
        updateScore(1);
        showFeedback("Good!");
      }

      // Remove the note after a brief visual feedback
      setTimeout(() => {
        if (closestNote.element) {
          closestNote.element.remove();
        }
      }, 100);

      console.log(`Hit note at subdivision ${closestNote.subdivision}`);
    }
  }

  // Update score display
  function updateScore(points) {
    gameState.score += points;
    scoreDisplay.textContent = `Score: ${gameState.score}`;
  }

  // Show feedback text
  function showFeedback(text) {
    feedback.textContent = text;
    setTimeout(() => {
      feedback.textContent = '';
    }, 500);
  }

  // Generate rhythm patterns for the game based on the encoded link
  const rhythmPattern = generateRhythms(linkData.encoded);

  // Initialize the game when the page loads
  initialiseGame();

  // Set up the game container dimensions on load
  function setupGameDimensions() {
    // Update the game container rect reference
    gameContainerRect = gameContainer.getBoundingClientRect();

    // Add horizon line
    const horizon = document.createElement('div');
    horizon.id = 'horizon';
    gameContainer.appendChild(horizon);

    // Add vanishing point
    const vanishingPoint = document.createElement('div');
    vanishingPoint.id = 'vanishing-point';
    gameContainer.appendChild(vanishingPoint);

    // Position the hit zone - 80% from the top
    const hitZoneY = gameContainerRect.height * 0.8;
    hitZone.style.bottom = `${gameContainerRect.height - hitZoneY}px`;

    // Position the perfect line
    const perfectLineY = hitZoneY + hitZone.offsetHeight / 2;
    document.getElementById('perfect-line').style.bottom = `${gameContainerRect.height - perfectLineY}px`;

    // Add perspective track lines
    const trackLines = 20;
    for (let i = 1; i <= trackLines; i++) {
      const trackLine = document.createElement('div');
      trackLine.className = 'track-line';

      // Position from bottom with increasing spacing for perspective
      const position = Math.pow(i / trackLines, 1.5) * 100;
      trackLine.style.bottom = `${position}%`;

      // Make lines slightly curved for additional perspective
      const scaleX = 1 - ((trackLines - i) / trackLines) * 0.2;
      trackLine.style.transform = `scaleX(${scaleX})`;

      track.appendChild(trackLine);
    }
  }

  // Initialize the game when the page loads
  function initialiseGame() {
    // Reset game state
    gameState.score = 0;
    gameState.currentSubdivision = 0;
    gameState.isRunning = false;
    gameState.gameCompleted = false;
    gameState.notes = [];

    // Set up game dimensions
    setupGameDimensions();

    // Clear any existing notes
    document.querySelectorAll('.note').forEach(note => note.remove());

    // Log rhythm pattern
    console.log('Total notes in rhythm pattern:', rhythmPattern.length);

    // Update score display
    updateScore(0);

    // Reset UI elements
    instructions.style.display = 'block';
    instructions.style.opacity = '1';
    linkContainer.style.display = 'none';
    linkContainer.classList.add('hidden');
    startButton.textContent = "Start Game";
  }
}); 