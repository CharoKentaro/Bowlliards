// 画面の操作・保存・表示(計算は score.js)
const KEY = "charo-bowlard"; // 14-1とは別の保存名(既存互換維持)
const $ = (s) => document.querySelector(s);
const fresh = () => ({ setup: { mode: 1, names: ["ちゃろ", "相手"], first: 0, target: 100 }, rolls: [] });

let data, game;
try {
  data = JSON.parse(localStorage.getItem(KEY)) || fresh();
  game = replay(data.setup, data.rolls);
} catch {
  data = fresh();
  game = replay(data.setup, data.rolls);
}

// 入力ボタンの二重タップ防止(180ms)と、お祝い画面の誤タップ防止を分離
let inputLockedUntil = 0;
const lockInput = (ms = 180) => { inputLockedUntil = Math.max(inputLockedUntil, Date.now() + ms); };
const isInputLocked = () => Date.now() < inputLockedUntil;

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); }
  catch { alert("保存できませんでした。このまま使えますが、閉じると消えます。"); }
}

// textContentを使うので、名前に記号があっても安全
function el(tag, text, className) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

const score = (p) => confirmed(game.players[p].frames);

function input(n) {
  if (isInputLocked()) return;
  const p = turnOf(game);
  if (p === -1) return;
  const before = game.players.map((_, i) => score(i));
  const next = apply(game, n);
  if (next === game) return;
  lockInput();
  game = next;
  data.rolls.push(n);
  save();
  render();

  const t = data.setup.target;
  const reached = game.players.map((_, i) => i).filter((i) => t && before[i] < t && score(i) >= t);
  if (turnOf(game) === -1) showResult(true);
  else if (reached.length) showTarget(reached);
}

// Undoは入力ロックを待たずに即反応できるようにする
function undo() {
  if (!data.rolls.length) return;
  lockInput(150);
  data.rolls.pop();
  game = replay(data.setup, data.rolls);
  closeWin();
  save();
  render();
}

function render() {
  const p = turnOf(game);
  const t = data.setup.target;

  $("#scores").className = "n" + game.players.length;
  $("#scores").replaceChildren(...game.players.map((pl, i) => {
    const s = score(i);
    const max = maxPossible(pl.frames);
    const card = el("div", undefined, "player" + (i === p ? " active" : ""));
    card.append(
      el("span", pl.name, "name"),
      el("strong", s),
      el("span", currentFrame(pl.frames) === -1 ? "10フレーム終了" : `最高 ${max}点まで可能`, "sub")
    );
    const goal = !t ? "目標なし" : s >= t ? `🏆目標${t}点 達成` : max < t ? `目標${t}点は届きません` : `目標${t}・あと${t - s}`;
    card.append(el("span", goal, t && s >= t ? "goal done" : "goal"));
    return card;
  }));

  $("#goalBtn").textContent = t ? `🎯 目標: ${t}点（変更）` : "🎯 目標点数: なし（設定）";

  const rolls = p === -1 ? [] : game.players[p].frames[currentFrame(game.players[p].frames)];
  const table = tableAfter(rolls);
  if (p === -1) {
    $("#turn").textContent = "試合終了";
    $("#guide").textContent = "⚙から新しい試合を始められます";
  } else {
    const f = currentFrame(game.players[p].frames);
    $("#turn").textContent = `${game.players[p].name}　第${f + 1}フレーム ${rolls.length + 1}回目`;
    if (f === 9 && rolls.length > 0 && table.fresh) {
      $("#guide").textContent = "10個組み直し（再ラック）。何個入れましたか？";
    } else {
      $("#guide").textContent = (table.fresh ? `ラックの頂点は${f + 1}番。` : `台の残り${table.left}個。`) + "何個入れましたか？";
    }
  }

  // 残球10球ビジュアルインジケーター
  const activeLeft = p === -1 ? 0 : table.left;
  $("#balls").replaceChildren(...Array.from({ length: 10 }, (_, idx) => {
    const num = idx + 1;
    const isRemaining = p !== -1 && idx < activeLeft;
    return el("span", num, "ball" + (isRemaining ? "" : " off"));
  }));

  // 数字ボタンは位置を変えず、押せない数は薄くする
  [...$("#pad").children].forEach((b, n) => {
    b.disabled = p === -1 || n > table.left;
    const clears = p !== -1 && n === table.left;
    b.classList.toggle("clear", clears);
    b.replaceChildren(el("b", n), el("small", clears ? (table.fresh ? "X" : "/") : n === 0 ? "−" : "\u00a0"));
  });

  $("#sheets").replaceChildren(...game.players.map((pl, i) => {
    const sheet = el("section", undefined, "panel" + (i === p ? " turn-sheet" : ""));
    sheet.append(el("h2", pl.name));
    const grid = el("div", undefined, "sheet");
    const sums = totals(pl.frames);
    const now = currentFrame(pl.frames);
    pl.frames.forEach((r, f) => {
      const cell = el("div", undefined, "frame" + (i === p && f === now ? " now" : ""));
      const m = marks(r);
      if (f < 9 && m[0] === "X") m.unshift("");
      const boxes = el("div", undefined, "boxes");
      for (let k = 0; k < (f < 9 ? 2 : 3); k++) {
        const ch = m[k] ?? "";
        const sp = el("span", ch, ch === "X" ? "mark-x" : ch === "/" ? "mark-sp" : undefined);
        boxes.append(sp);
      }
      const doneWaiting = frameDone(f, r) && sums[f] === null;
      const totalEl = el("b", sums[f] ?? (doneWaiting ? "…" : "\u00a0"), doneWaiting ? "pending" : undefined);
      cell.append(el("small", f + 1), boxes, totalEl);
      grid.append(cell);
    });
    sheet.append(grid);
    return sheet;
  }));

  $("#undoBtn").disabled = !data.rolls.length;
}

let winTimer = null;
function showWin({ title, winner, detail, party, canContinue }) {
  const box = $("#win");
  box.querySelector(".congrats").textContent = title;
  box.querySelector(".winner").textContent = winner;
  $("#final").textContent = detail;
  $("#contBtn").hidden = !canContinue;
  $("#againBtn").hidden = $("#winClose").hidden = canContinue;
  box.hidden = false;

  // お祝い出現直後の指あたり誤操作だけ防ぐ（0.8秒）
  const buttons = box.querySelectorAll("button");
  buttons.forEach((b) => (b.disabled = true));
  clearTimeout(winTimer);
  winTimer = setTimeout(() => buttons.forEach((b) => (b.disabled = false)), 800);
  if (party) confetti();
}

function showTarget(list) {
  showWin({
    title: "Congratulations!",
    winner: `${list.map((i) => game.players[i].name).join("・")} 目標達成！`,
    detail: `目標 ${data.setup.target}点を突破（現在 ${list.map(score).join("・")}点）`,
    party: true, canContinue: true,
  });
}

function showResult(party) {
  const t = data.setup.target;
  const s = game.players.map((_, i) => score(i));
  const names = game.players.map((p) => p.name);
  let title, winner, detail;
  if (s.length === 1) {
    const ok = t && s[0] >= t;
    title = s[0] === 300 ? "Perfect Game!" : ok ? "Congratulations!" : "Game Set";
    winner = `${names[0]}　${s[0]}点`;
    detail = !t ? "おつかれさまでした" : ok ? `目標${t}点を達成しました` : `目標${t}点まで、あと${t - s[0]}点`;
    party = party && (ok || s[0] === 300);
  } else {
    const w = s[0] === s[1] ? -1 : s[0] > s[1] ? 0 : 1;
    title = w === -1 ? "Draw!" : s[w] === 300 ? "Perfect Game!" : "Congratulations!";
    winner = w === -1 ? "引き分け" : `WINNER　${names[w]}`;
    detail = `${names[0]} ${s[0]}　－　${names[1]} ${s[1]}`;
    if (w !== -1) detail += `（${Math.abs(s[0] - s[1])}点差）`;
  }
  showWin({ title, winner, detail, party, canContinue: false });
}

function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const colors = ["#d4af37", "#fff3c4", "#ff6b6b", "#4dabf7", "#51cf66", "#f783ac"];
  for (let i = 0; i < 180; i++) {
    const isStar = i % 4 === 0;
    const s = el("i", undefined, "confetti" + (isStar ? " star" : ""));
    s.style.left = Math.random() * 100 + "vw";
    s.style.color = s.style.background = colors[i % colors.length];
    s.style.setProperty("--drift", ((Math.random() - 0.5) * 90).toFixed(0) + "px");
    s.style.animationDelay = (Math.random() * 1.8).toFixed(2) + "s";
    $("#win").append(s);
    setTimeout(() => s.remove(), 5500);
  }
}

function closeWin() {
  clearTimeout(winTimer);
  $("#win").hidden = true;
  document.querySelectorAll(".confetti").forEach((c) => c.remove());
}

// 設定
const showTwo = () => { $("#two").hidden = $("#mode").value !== "2"; };
function openSettings(focusTarget = false) {
  const s = data.setup;
  $("#mode").value = s.mode;
  $("#name0").value = s.names[0];
  $("#name1").value = s.names[1];
  $("#first").value = s.first;
  $("#target").value = s.target || "";
  showTwo();
  $("#settings").showModal();
  if (focusTarget) $("#target").focus();
}

// 入力内容を読む。目標点がおかしければ null
function readSetup() {
  const v = $("#target").value;
  const target = v === "" ? 0 : Number(v);
  if ($("#target").validity.badInput || !Number.isInteger(target) || (v !== "" && (target < 1 || target > 300))) {
    alert("目標点数は1〜300の整数か、空欄にしてください。");
    return null;
  }
  return {
    mode: Number($("#mode").value),
    names: [0, 1].map((i) => $("#name" + i).value.trim() || `プレイヤー${i + 1}`),
    first: Number($("#first").value),
    target,
  };
}

function newGame(setup) {
  lockInput(250);
  data = { setup, rolls: [] };
  game = replay(setup, []);
  closeWin();
  save();
  render();
}

// ボタンの準備
for (let n = 0; n <= 10; n++) {
  const b = el("button");
  b.onclick = () => input(n);
  $("#pad").append(b);
}
for (const v of ["", 50, 100, 150, 200]) {
  const b = el("button", v || "なし");
  b.type = "button";
  b.onclick = () => { $("#target").value = v; };
  $("#presets").append(b);
}
$("#undoBtn").onclick = undo;
$("#winUndo").onclick = undo;
$("#setBtn").onclick = () => openSettings(false);
$("#goalBtn").onclick = () => openSettings(true);
$("#mode").onchange = showTwo;
$("#closeBtn").onclick = () => $("#settings").close();
const toggleHelp = () => {
  const open = $("#help").hidden;
  $("#help").hidden = !open;
  $("#helpBtn").setAttribute("aria-expanded", String(open));
};
$("#helpBtn").onclick = toggleHelp;
$("#helpCloseBtn").onclick = toggleHelp;

$("#keepBtn").onclick = () => {
  const s = readSetup();
  if (!s) return;
  if (s.mode !== data.setup.mode || (s.mode === 2 && s.first !== data.setup.first)) {
    alert("人数と先攻の変更は「新しい試合を始める（リセット）」を押してください。");
    return;
  }
  data.setup = s;
  game = replay(s, data.rolls);
  save();
  render();
  $("#settings").close();
};
$("#newBtn").onclick = () => {
  const s = readSetup();
  if (!s) return;
  if (data.rolls.length && turnOf(game) !== -1 && !confirm("今の試合を消して、新しく始めますか？")) return;
  newGame(s);
  $("#settings").close();
};
$("#contBtn").onclick = () => { closeWin(); lockInput(250); };
$("#winClose").onclick = () => { closeWin(); lockInput(250); $("#sheets").scrollIntoView({ behavior: "smooth", block: "nearest" }); };
$("#againBtn").onclick = () => {
  if (confirm("この試合の記録を消して、もう1ゲーム始めますか？")) newGame(data.setup);
};

// 別のタブで記録が変わったら読み直す
window.addEventListener("storage", (e) => { if (e.key === KEY) location.reload(); });

render();
if (data.rolls.length && turnOf(game) === -1) showResult(false);
