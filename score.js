// ボーラードの計算部分(画面とは切り離す)
// 保存するのは「各イニングで入れた数」の一覧だけ。得点は毎回ここで計算し直す。

// 台の状態:残っている球の数と、組みたて直後かどうか
function tableAfter(rolls) {
  let left = 10, fresh = true;
  for (const n of rolls) {
    if (n === left) { left = 10; fresh = true; }
    else { left -= n; fresh = false; }
  }
  return { left, fresh };
}

function frameDone(f, rolls) {
  if (f < 9) return rolls[0] === 10 || rolls.length === 2;
  if (rolls.length === 3) return true;
  return rolls.length === 2 && rolls[0] !== 10 && rolls[0] + rolls[1] < 10;
}

const currentFrame = (frames) => frames.findIndex((r, f) => !frameDone(f, r)); // -1 は終了

// フレームごとの累計点。ボーナス待ちのフレーム以降は null
function totals(frames) {
  const all = frames.flat();
  const out = Array(10).fill(null);
  let pos = 0, sum = 0;
  for (let f = 0; f < 10; f++) {
    const r = frames[f];
    if (!frameDone(f, r)) break;
    let s = r.reduce((a, b) => a + b, 0);
    if (f < 9 && s === 10) {
      const need = r.length === 1 ? 2 : 1;           // ストライクは次の2回、スペアは次の1回
      const next = all.slice(pos + r.length, pos + r.length + need);
      if (next.length < need) break;
      s += next.reduce((a, b) => a + b, 0);
    }
    sum += s;
    out[f] = sum;
    pos += r.length;
  }
  return out;
}

const confirmed = (frames) => totals(frames).reduce((a, v) => v ?? a, 0);

// これから全部入れた場合の最高点
function maxPossible(frames) {
  const sim = frames.map((r) => [...r]);
  sim.forEach((r, f) => { while (!frameDone(f, r)) r.push(tableAfter(r).left); });
  return totals(sim)[9];
}

// スコア表の記号
function marks(rolls) {
  return rolls.map((n, i) => {
    const t = tableAfter(rolls.slice(0, i));
    if (n === t.left) return t.fresh ? "X" : "/";
    return n === 0 ? "−" : String(n);
  });
}

// フレームごとに交代する。-1 は試合終了
function turnOf(g) {
  const order = g.players.length === 1 ? [0] : [g.first, 1 - g.first];
  let best = -1, frame = 10;
  for (const p of order) {
    const f = currentFrame(g.players[p].frames);
    if (f !== -1 && f < frame) { best = p; frame = f; }
  }
  return best;
}

function createGame({ mode, names, first = 0 }) {
  return {
    first: mode === 2 ? first : 0,
    players: names.slice(0, mode).map((name) => ({ name, frames: Array.from({ length: 10 }, () => []) })),
  };
}

// n 個入れた、という入力を1件反映する。無効な入力は元のまま返す
function apply(prev, n) {
  const p = turnOf(prev);
  if (p === -1 || !Number.isInteger(n) || n < 0) return prev;
  const f = currentFrame(prev.players[p].frames);
  if (n > tableAfter(prev.players[p].frames[f]).left) return prev;
  const g = structuredClone(prev);
  g.players[p].frames[f].push(n);
  return g;
}

const replay = (setup, rolls) => rolls.reduce(apply, createGame(setup));

if (typeof module !== "undefined")
  module.exports = { tableAfter, frameDone, currentFrame, totals, confirmed, maxPossible, marks, turnOf, createGame, apply, replay };
