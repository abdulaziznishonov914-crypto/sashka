// ==========================================
// SASHKA (SHASHKA) 8x8 O'YIN MANTIQI
// ==========================================

const BOARD_SIZE = 8;

const state = {
  board: [],
  turn: "white",
  mode: "pvp",
  selected: null,
  validMoves: [],
  lockedPiece: null,
  whiteCaptured: 0,
  blackCaptured: 0,
  history: [],
  soundEnabled: true,
  isGameOver: false,
  aiTimer: null
};

let audioCtx = null;
function playTone(freq, duration = 0.09, type = "triangle", volume = 0.08) {
  if (!state.soundEnabled) return;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  } catch (_) {}
}

const boardEl = document.getElementById("board");
const turnDotEl = document.getElementById("turnDot");
const turnTextEl = document.getElementById("turnText");
const ruleHintEl = document.getElementById("ruleHint");
const whiteRemainingEl = document.getElementById("whiteRemaining");
const blackRemainingEl = document.getElementById("blackRemaining");
const whiteCapturedEl = document.getElementById("whiteCaptured");
const blackCapturedEl = document.getElementById("blackCaptured");
const blackLabelEl = document.getElementById("blackLabel");
const moveCountBadgeEl = document.getElementById("moveCountBadge");
const moveHistoryEl = document.getElementById("moveHistory");

const modePvpBtn = document.getElementById("modePvpBtn");
const modeAiBtn = document.getElementById("modeAiBtn");
const soundBtn = document.getElementById("soundBtn");
const restartBtn = document.getElementById("restartBtn");

const gameOverModalEl = document.getElementById("gameOverModal");
const modalIconEl = document.getElementById("modalIcon");
const modalTitleEl = document.getElementById("modalTitle");
const modalMessageEl = document.getElementById("modalMessage");
const modalRestartBtn = document.getElementById("modalRestartBtn");

function createInitialBoard() {
  const grid = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if ((r + c) % 2 === 1) {
        if (r < 3) {
          grid[r][c] = { color: "black", king: false };
        } else if (r > 4) {
          grid[r][c] = { color: "white", king: false };
        }
      }
    }
  }
  return grid;
}

function inBounds(r, c) {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

function getCaptureMovesForPiece(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const moves = [];
  const allDirs = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1]
  ];

  if (!piece.king) {
    for (const [dr, dc] of allDirs) {
      const midR = r + dr;
      const midC = c + dc;
      const landR = r + dr * 2;
      const landC = c + dc * 2;
      if (
        inBounds(midR, midC) &&
        inBounds(landR, landC) &&
        board[midR][midC] &&
        board[midR][midC].color !== piece.color &&
        !board[landR][landC]
      ) {
        moves.push({ r: landR, c: landC, capture: { r: midR, c: midC } });
      }
    }
  } else {
    for (const [dr, dc] of allDirs) {
      let curR = r + dr;
      let curC = c + dc;
      let enemyPos = null;

      while (inBounds(curR, curC)) {
        const cell = board[curR][curC];
        if (!cell) {
          if (enemyPos) {
            moves.push({ r: curR, c: curC, capture: { r: enemyPos.r, c: enemyPos.c } });
          }
        } else {
          if (cell.color === piece.color || enemyPos) {
            break;
          }
          enemyPos = { r: curR, c: curC };
        }
        curR += dr;
        curC += dc;
      }
    }
  }

  return moves;
}

function getSimpleMovesForPiece(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const moves = [];

  if (!piece.king) {
    const dirR = piece.color === "white" ? -1 : 1;
    for (const dc of [-1, 1]) {
      const nr = r + dirR;
      const nc = c + dc;
      if (inBounds(nr, nc) && !board[nr][nc]) {
        moves.push({ r: nr, c: nc, capture: null });
      }
    }
  } else {
    const dirs = [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1]
    ];
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc) && !board[nr][nc]) {
        moves.push({ r: nr, c: nc, capture: null });
        nr += dr;
        nc += dc;
      }
    }
  }

  return moves;
}

function getAllLegalMovesForColor(board, color, lockedPiece = null) {
  if (lockedPiece) {
    const capOnly = getCaptureMovesForPiece(board, lockedPiece.r, lockedPiece.c);
    return capOnly.map((m) => ({ from: { r: lockedPiece.r, c: lockedPiece.c }, ...m }));
  }

  const captureMoves = [];
  const simpleMoves = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== color) continue;

      const caps = getCaptureMovesForPiece(board, r, c);
      for (const m of caps) {
        captureMoves.push({ from: { r, c }, ...m });
      }

      const simples = getSimpleMovesForPiece(board, r, c);
      for (const m of simples) {
        simpleMoves.push({ from: { r, c }, ...m });
      }
    }
  }

  return captureMoves.length > 0 ? captureMoves : simpleMoves;
}

function formatCoord(r, c) {
  const colLetter = String.fromCharCode(65 + c);
  const rowNum = BOARD_SIZE - r;
  return `${colLetter}${rowNum}`;
}

function executeMove(move) {
  const { from, r: toR, c: toC, capture } = move;
  const piece = state.board[from.r][from.c];
  if (!piece) return;

  state.board[from.r][from.c] = null;
  state.board[toR][toC] = piece;

  let capturedText = "";
  if (capture) {
    const capturedPiece = state.board[capture.r][capture.c];
    state.board[capture.r][capture.c] = null;
    if (capturedPiece && capturedPiece.color === "black") {
      state.whiteCaptured += 1;
    } else if (capturedPiece && capturedPiece.color === "white") {
      state.blackCaptured += 1;
    }
    capturedText = ` ×${formatCoord(capture.r, capture.c)}`;
    playTone(540, 0.11, "sawtooth", 0.07);
  } else {
    playTone(360, 0.08, "triangle", 0.07);
  }

  let promoted = false;
  if (!piece.king) {
    if ((piece.color === "white" && toR === 0) || (piece.color === "black" && toR === BOARD_SIZE - 1)) {
      piece.king = true;
      promoted = true;
      playTone(740, 0.16, "sine", 0.09);
    }
  }

  const sideLabel = piece.color === "white" ? "Oq" : "Qora";
  state.history.push(
    `${sideLabel}: ${formatCoord(from.r, from.c)} → ${formatCoord(toR, toC)}${capturedText}${promoted ? " (👑)" : ""}`
  );

  if (capture) {
    const followUpCaptures = getCaptureMovesForPiece(state.board, toR, toC);
    if (followUpCaptures.length > 0) {
      state.lockedPiece = { r: toR, c: toC };
      state.selected = { r: toR, c: toC };
      state.validMoves = followUpCaptures;
      renderAll();
      if (state.mode === "ai" && state.turn === "black" && !state.isGameOver) {
        scheduleAiMove();
      }
      return;
    }
  }

  state.lockedPiece = null;
  state.selected = null;
  state.validMoves = [];
  state.turn = state.turn === "white" ? "black" : "white";

  checkGameOver();
  renderAll();

  if (!state.isGameOver && state.mode === "ai" && state.turn === "black") {
    scheduleAiMove();
  }
}

function checkGameOver() {
  let whiteCount = 0;
  let blackCount = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      if (p.color === "white") whiteCount += 1;
      else blackCount += 1;
    }
  }

  const nextMoves = getAllLegalMovesForColor(state.board, state.turn, state.lockedPiece);

  if (blackCount === 0 || (state.turn === "black" && nextMoves.length === 0)) {
    state.isGameOver = true;
    showEndModal("🏆", "Oqlar G'olib Bo'ldi!", "Barcha qora donalar olindi yoki yurish imkoni qolmadi.");
    return;
  }

  if (whiteCount === 0 || (state.turn === "white" && nextMoves.length === 0)) {
    state.isGameOver = true;
    showEndModal(
      state.mode === "ai" ? "🤖" : "🏆",
      state.mode === "ai" ? "Kompyuter Yutdi!" : "Qoralar G'olib Bo'ldi!",
      "Barcha oq donalar olindi yoki yurish imkoni qolmadi."
    );
  }
}

function showEndModal(icon, title, message) {
  modalIconEl.textContent = icon;
  modalTitleEl.textContent = title;
  modalMessageEl.textContent = message;
  gameOverModalEl.classList.remove("hidden");
}

function scheduleAiMove() {
  clearTimeout(state.aiTimer);
  state.aiTimer = setTimeout(() => {
    if (state.isGameOver || state.mode !== "ai" || state.turn !== "black") return;
    const moves = getAllLegalMovesForColor(state.board, "black", state.lockedPiece);
    if (moves.length === 0) {
      checkGameOver();
      renderAll();
      return;
    }

    const scored = moves.map((m) => {
      let score = Math.random() * 2;
      if (m.capture) score += 10;
      if (m.r === BOARD_SIZE - 1) score += 5;
      return { move: m, score };
    });
    scored.sort((a, b) => b.score - a.score);
    executeMove(scored[0].move);
  }, 420);
}

function handleSquareClick(r, c) {
  if (state.isGameOver) return;
  if (state.mode === "ai" && state.turn === "black") return;

  const chosenMove = state.validMoves.find((m) => m.r === r && m.c === c);
  if (chosenMove && state.selected) {
    executeMove({ from: state.selected, ...chosenMove });
    return;
  }

  if (state.lockedPiece) {
    if (state.lockedPiece.r === r && state.lockedPiece.c === c) {
      state.selected = { r, c };
      state.validMoves = getCaptureMovesForPiece(state.board, r, c);
      renderAll();
    }
    return;
  }

  const piece = state.board[r][c];
  if (piece && piece.color === state.turn) {
    const legalMoves = getAllLegalMovesForColor(state.board, state.turn, null);
    const pieceMoves = legalMoves.filter((m) => m.from.r === r && m.from.c === c);

    if (pieceMoves.length > 0) {
      state.selected = { r, c };
      state.validMoves = pieceMoves.map(({ r: mr, c: mc, capture }) => ({ r: mr, c: mc, capture }));
      playTone(290, 0.05, "sine", 0.05);
    } else {
      state.selected = null;
      state.validMoves = [];
    }
    renderAll();
  }
}

function renderBoard() {
  boardEl.innerHTML = "";
  const legalMoves = getAllLegalMovesForColor(state.board, state.turn, state.lockedPiece);
  const movableCoords = new Set(legalMoves.map((m) => `${m.from.r},${m.from.c}`));
  const validMap = new Map(state.validMoves.map((m) => [`${m.r},${m.c}`, m]));

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const sq = document.createElement("button");
      sq.type = "button";
      const isDark = (r + c) % 2 === 1;
      sq.className = `square ${isDark ? "dark" : "light"}`;
      sq.setAttribute("role", "gridcell");
      sq.setAttribute("aria-label", `${formatCoord(r, c)} katak`);

      const isSelected = state.selected && state.selected.r === r && state.selected.c === c;
      if (isSelected) sq.classList.add("selected");

      const validInfo = validMap.get(`${r},${c}`);
      if (validInfo) {
        sq.classList.add(validInfo.capture ? "valid-capture" : "valid-move");
      }

      const piece = state.board[r][c];
      const canSelectThis =
        !state.isGameOver &&
        !(state.mode === "ai" && state.turn === "black") &&
        piece &&
        piece.color === state.turn &&
        movableCoords.has(`${r},${c}`);

      if (canSelectThis) {
        sq.classList.add("selectable");
      }

      if (piece) {
        const pieceEl = document.createElement("span");
        pieceEl.className = `piece ${piece.color}${piece.king ? " king" : ""}`;
        sq.appendChild(pieceEl);
      }

      sq.addEventListener("click", () => handleSquareClick(r, c));
      boardEl.appendChild(sq);
    }
  }
}

function renderSidebarAndBanner() {
  let whiteRem = 0;
  let blackRem = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      if (p.color === "white") whiteRem += 1;
      else blackRem += 1;
    }
  }

  whiteRemainingEl.textContent = String(whiteRem);
  blackRemainingEl.textContent = String(blackRem);
  whiteCapturedEl.textContent = String(state.whiteCaptured);
  blackCapturedEl.textContent = String(state.blackCaptured);
  blackLabelEl.textContent = state.mode === "ai" ? "Qoralar (Kompyuter)" : "Qoralar (2-o'yinchi)";

  turnDotEl.className = `turn-dot ${state.turn === "white" ? "white-turn" : "black-turn"}`;
  if (state.turn === "white") {
    turnTextEl.textContent = "Oq donalar navbati";
  } else {
    turnTextEl.textContent = state.mode === "ai" ? "Kompyuter o'ylamoqda..." : "Qora donalar navbati";
  }

  const legalMoves = getAllLegalMovesForColor(state.board, state.turn, state.lockedPiece);
  const hasMandatoryCapture = legalMoves.some((m) => Boolean(m.capture));

  if (state.lockedPiece) {
    ruleHintEl.textContent = "Ketma-ket urish: shu dona bilan urishni davom ettiring!";
  } else if (hasMandatoryCapture) {
    ruleHintEl.textContent = "Majburiy urish: raqib donasini urish shart!";
  } else {
    ruleHintEl.textContent = "Donani tanlang va yorqin katakka yuring";
  }

  moveCountBadgeEl.textContent = `${state.history.length} yurish`;
  if (state.history.length === 0) {
    moveHistoryEl.innerHTML = '<li class="empty-history">Hali yurish qilinmadi.</li>';
  } else {
    moveHistoryEl.innerHTML = state.history
      .slice()
      .reverse()
      .map((item) => `<li>${item}</li>`)
      .join("");
  }
}

function renderAll() {
  renderBoard();
  renderSidebarAndBanner();
}

function resetGame() {
  clearTimeout(state.aiTimer);
  state.board = createInitialBoard();
  state.turn = "white";
  state.selected = null;
  state.validMoves = [];
  state.lockedPiece = null;
  state.whiteCaptured = 0;
  state.blackCaptured = 0;
  state.history = [];
  state.isGameOver = false;
  gameOverModalEl.classList.add("hidden");
  renderAll();
}

modePvpBtn.addEventListener("click", () => {
  state.mode = "pvp";
  modePvpBtn.classList.add("active");
  modeAiBtn.classList.remove("active");
  resetGame();
});

modeAiBtn.addEventListener("click", () => {
  state.mode = "ai";
  modeAiBtn.classList.add("active");
  modePvpBtn.classList.remove("active");
  resetGame();
});

soundBtn.addEventListener("click", () => {
  state.soundEnabled = !state.soundEnabled;
  soundBtn.textContent = state.soundEnabled ? "🔊 Ovoz: Yoqiq" : "🔇 Ovoz: O'chiq";
});

restartBtn.addEventListener("click", resetGame);
modalRestartBtn.addEventListener("click", resetGame);

resetGame();
