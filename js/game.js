// ============================================================
// 族語字卡作答遊戲（方案 B：題目作答模式）
// 看族語單字 → 從 4 個中文選項選出正確意思
// 2 分鐘倒數，答對 +1，答錯不扣分
// ============================================================

(function () {
  "use strict";

  const GAME_SECONDS = 120;     // 遊戲時間（秒）
  const DANGER_SECONDS = 10;    // 最後幾秒進入警告狀態
  const FEEDBACK_MS = 1000;     // 作答回饋停留時間
  const OPTION_COUNT = 4;       // 每題選項數

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const screens = {
    start: $("start-screen"),
    game: $("game-screen"),
    end: $("end-screen"),
  };
  const timerEl = $("timer");
  const scoreEl = $("score");
  const qnumEl = $("question-num");
  const wordEl = $("word");
  const optionsEl = $("options");
  const feedbackEl = $("feedback");
  const quizArea = $("quiz-area");

  $("start-lang-name").textContent = LANGUAGE_NAME;
  $("word-lang-name").textContent = LANGUAGE_NAME + "單字";

  // ---------- 遊戲狀態 ----------
  let score = 0;
  let answered = 0;      // 已作答題數
  let correct = 0;       // 答對題數
  let questionNo = 0;    // 目前題號
  let timeLeft = GAME_SECONDS;
  let timerId = null;
  let nextTimeoutId = null;
  let locked = false;    // 作答後鎖定選項
  let deck = [];         // 洗牌後的出題順序（用完重洗，避免短時間重複）
  let currentPair = null;

  // ---------- 工具 ----------
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function drawPair() {
    if (deck.length === 0) deck = shuffle(VOCAB);
    return deck.pop();
  }

  // 產生 4 個選項：1 個正解 + 3 個不同的干擾中文
  function buildOptions(pair) {
    const wrongs = shuffle(
      VOCAB.filter((v) => v.meaning !== pair.meaning)
    ).slice(0, OPTION_COUNT - 1);
    return shuffle([pair, ...wrongs].map((v) => v.meaning));
  }

  // ---------- 音效（Web Audio 合成，無外部音檔） ----------
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function beep(freq, startAt, duration, type, volume) {
    if (!audioCtx) return;
    const t = audioCtx.currentTime + startAt;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type || "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume || 0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + duration);
  }

  const sfx = {
    correct() { beep(660, 0, 0.12, "triangle"); beep(880, 0.1, 0.2, "triangle"); },
    wrong() { beep(220, 0, 0.18, "sawtooth", 0.12); beep(165, 0.15, 0.25, "sawtooth", 0.12); },
    tick() { beep(1000, 0, 0.05, "square", 0.06); },
    over() { beep(523, 0, 0.15, "triangle"); beep(659, 0.15, 0.15, "triangle"); beep(784, 0.3, 0.35, "triangle"); },
  };

  // ---------- 畫面切換 ----------
  function showScreen(name) {
    Object.values(screens).forEach((s) => s.classList.remove("active"));
    screens[name].classList.add("active");
  }

  // ---------- 計時器 ----------
  function renderTime() {
    const m = Math.floor(timeLeft / 60);
    const s = String(timeLeft % 60).padStart(2, "0");
    timerEl.textContent = m + ":" + s;
  }

  function startTimer() {
    renderTime();
    timerId = setInterval(() => {
      timeLeft--;
      renderTime();
      if (timeLeft <= DANGER_SECONDS && timeLeft > 0) {
        document.body.classList.add("danger");
        sfx.tick();
      }
      if (timeLeft <= 0) endGame();
    }, 1000);
  }

  // ---------- 出題 ----------
  function nextQuestion(withFade) {
    locked = false;
    questionNo++;
    qnumEl.textContent = "第 " + questionNo + " 題";
    feedbackEl.textContent = "";
    feedbackEl.className = "feedback";

    currentPair = drawPair();
    wordEl.textContent = currentPair.word;

    optionsEl.innerHTML = "";
    buildOptions(currentPair).forEach((meaning) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "opt-btn";
      btn.textContent = meaning;
      btn.addEventListener("click", () => answer(btn, meaning));
      optionsEl.appendChild(btn);
    });

    if (withFade) {
      quizArea.classList.remove("fade-out");
      quizArea.classList.add("fade-in");
      setTimeout(() => quizArea.classList.remove("fade-in"), 320);
    }
  }

  // ---------- 作答 ----------
  function answer(btn, meaning) {
    if (locked) return;
    locked = true;
    answered++;

    const buttons = optionsEl.querySelectorAll(".opt-btn");
    buttons.forEach((b) => (b.disabled = true));
    btn.classList.add("pressed");

    const isCorrect = meaning === currentPair.meaning;
    if (isCorrect) {
      correct++;
      score++;
      scoreEl.textContent = score;
      btn.classList.add("correct");
      feedbackEl.textContent = "✓ 正確";
      feedbackEl.classList.add("ok");
      sfx.correct();
    } else {
      btn.classList.add("wrong");
      buttons.forEach((b) => {
        if (b.textContent === currentPair.meaning) b.classList.add("reveal");
      });
      feedbackEl.textContent = "✗ 錯誤，正確答案是：" + currentPair.meaning;
      feedbackEl.classList.add("bad");
      sfx.wrong();
    }

    // 回饋停留 1 秒 → 淡出 → 下一題淡入
    nextTimeoutId = setTimeout(() => {
      if (timeLeft <= 0) return;
      quizArea.classList.add("fade-out");
      nextTimeoutId = setTimeout(() => nextQuestion(true), 220);
    }, FEEDBACK_MS);
  }

  // ---------- 開始 / 結束 ----------
  function startGame() {
    ensureAudio();
    score = 0; answered = 0; correct = 0; questionNo = 0;
    timeLeft = GAME_SECONDS;
    deck = shuffle(VOCAB);
    scoreEl.textContent = "0";
    document.body.classList.remove("danger");
    showScreen("game");
    nextQuestion(true);
    startTimer();
  }

  function endGame() {
    clearInterval(timerId);
    clearTimeout(nextTimeoutId);
    document.body.classList.remove("danger");
    sfx.over();

    const rate = answered > 0 ? Math.round((correct / answered) * 100) : 0;
    $("final-score").textContent = score;
    $("total-answered").textContent = answered;
    $("total-correct").textContent = correct;
    $("accuracy").textContent =
      answered > 0 ? correct + "/" + answered + " = " + rate + "%" : "—";

    let emoji, verdict;
    if (answered === 0) {
      emoji = "🙂"; verdict = "還沒作答就結束了，再玩一次吧！";
    } else if (rate >= 80) {
      emoji = "🌟"; verdict = "太棒了！你很認真學習！🌟";
    } else if (rate >= 60) {
      emoji = "💪"; verdict = "不錯喔！繼續加油！💪";
    } else {
      emoji = "📚"; verdict = "再練習一次吧！你可以做更好！📚";
    }
    $("end-emoji").textContent = emoji;
    $("verdict").textContent = verdict;
    showScreen("end");
  }

  $("start-btn").addEventListener("click", startGame);
  $("restart-btn").addEventListener("click", startGame);
})();
