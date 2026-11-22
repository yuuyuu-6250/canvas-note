'use strict';
/* =========================================================
   構造式（app.js の後に読み込む。S, $, uid, placeTemplate などを使う）
   SMILES・英語名・よく使う日本語名から骨格構造式を作り、ふつうの線としてキャンバスに置く
   （置いたあとは手で書いた線と同じ：動かす・回す・色を変える・テンプレートに保存できる）
   - 原子の並べ方は SmilesDrawer（js/vendor/、MIT）に任せ、結合の線と原子記号はここで描く
   - 英語名は PubChem で SMILES に変える（ネットが必要）
   ========================================================= */
const CHEM_BOND = 40; // 結合1本の長さ（置くときの画面px）

// よく使う日本語名 → SMILES（入力欄の候補にも出す。先頭の CHEM_QUICK 個はボタンにする）
const CHEM_NAMES = new Map([
  ['ベンゼン', 'c1ccccc1'], ['トルエン', 'Cc1ccccc1'], ['フェノール', 'Oc1ccccc1'], ['安息香酸', 'OC(=O)c1ccccc1'],
  ['アニリン', 'Nc1ccccc1'], ['ナフタレン', 'c1ccc2ccccc2c1'], ['エタノール', 'CCO'], ['酢酸', 'CC(=O)O'],
  ['アセトン', 'CC(C)=O'], ['酢酸エチル', 'CCOC(C)=O'], ['シクロヘキサン', 'C1CCCCC1'], ['アスピリン', 'CC(=O)Oc1ccccc1C(=O)O'],
  ['メタン', 'C'], ['エタン', 'CC'], ['プロパン', 'CCC'], ['ブタン', 'CCCC'], ['エチレン', 'C=C'], ['プロペン', 'CC=C'],
  ['アセチレン', 'C#C'], ['メタノール', 'CO'], ['1-プロパノール', 'CCCO'], ['2-プロパノール', 'CC(C)O'],
  ['ジエチルエーテル', 'CCOCC'], ['ホルムアルデヒド', 'C=O'], ['アセトアルデヒド', 'CC=O'], ['ギ酸', 'OC=O'],
  ['シュウ酸', 'OC(=O)C(=O)O'], ['乳酸', 'CC(O)C(=O)O'], ['グリセリン', 'OCC(O)CO'], ['エチレングリコール', 'OCCO'],
  ['マレイン酸', 'OC(=O)/C=C\\C(=O)O'], ['フマル酸', 'OC(=O)/C=C/C(=O)O'], ['アジピン酸', 'OC(=O)CCCCC(=O)O'],
  ['スチレン', 'C=Cc1ccccc1'], ['クメン', 'CC(C)c1ccccc1'], ['o-キシレン', 'Cc1ccccc1C'], ['m-キシレン', 'Cc1cccc(C)c1'],
  ['p-キシレン', 'Cc1ccc(C)cc1'], ['クロロベンゼン', 'Clc1ccccc1'], ['ニトロベンゼン', '[O-][N+](=O)c1ccccc1'],
  ['ベンゼンスルホン酸', 'OS(=O)(=O)c1ccccc1'], ['ベンズアルデヒド', 'O=Cc1ccccc1'], ['ベンジルアルコール', 'OCc1ccccc1'],
  ['サリチル酸', 'OC(=O)c1ccccc1O'], ['サリチル酸メチル', 'COC(=O)c1ccccc1O'], ['アセトアニリド', 'CC(=O)Nc1ccccc1'],
  ['フタル酸', 'OC(=O)c1ccccc1C(=O)O'], ['テレフタル酸', 'OC(=O)c1ccc(cc1)C(=O)O'], ['無水フタル酸', 'O=C1OC(=O)c2ccccc12'],
  ['ピクリン酸', 'Oc1c(cc(cc1[N+]([O-])=O)[N+]([O-])=O)[N+]([O-])=O'], ['クレゾール', 'Cc1ccccc1O'],
  ['アントラセン', 'c1ccc2cc3ccccc3cc2c1'], ['ピリジン', 'c1ccncc1'], ['ピロール', 'c1cc[nH]c1'], ['フラン', 'c1ccoc1'],
  ['チオフェン', 'c1ccsc1'], ['グリシン', 'NCC(=O)O'], ['アラニン', 'CC(N)C(=O)O'], ['尿素', 'NC(N)=O'],
  ['グルコース', 'OCC1OC(O)C(O)C(O)C1O'], ['カフェイン', 'Cn1cnc2c1c(=O)n(C)c(=O)n2C'],
]);
const CHEM_QUICK = 12;

/* ---------- SmilesDrawer（使うときに読み込む） ---------- */
let sdLoading = null;
function loadSmilesDrawer() {
  if (window.SmilesDrawer) return Promise.resolve();
  return sdLoading || (sdLoading = new Promise((ok, ng) => {
    const s = document.createElement('script');
    s.src = 'js/vendor/smiles-drawer.min.js?v=2.1.7';
    s.onload = ok;
    s.onerror = () => { sdLoading = null; s.remove(); ng(new Error('構造式の部品を読み込めませんでした（ネットにつないでもう一度）')); };
    document.head.appendChild(s);
  }));
}
const parseSmiles = smi => new Promise((ok, ng) => SmilesDrawer.parse(smi, ok, () => ng(new Error('SMILES として読めませんでした'))));

// 入力（日本語名・SMILES・英語名）を SMILES にする
async function toSmiles(q) {
  if (CHEM_NAMES.has(q)) return CHEM_NAMES.get(q);
  try { await parseSmiles(q); return q; } catch {}
  if (!/^[A-Za-z0-9 ,'()\-+[\]]+$/.test(q)) throw new Error(`「${q}」は SMILES として読めず、名前も見つかりませんでした`);
  let r;
  try { r = await fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(q)}/property/SMILES/TXT`); }
  catch { throw new Error('ネットにつながらないので、名前を調べられませんでした（SMILES なら使えます）'); }
  if (r.status === 404) throw new Error(`「${q}」が見つかりませんでした（英語名か SMILES で入力してください）`);
  if (!r.ok) throw new Error('PubChem に問い合わせできませんでした');
  return (await r.text()).trim().split('\n')[0];
}

/* ---------- 分子の形（原子の位置・結合の次数） ---------- */
function molecule(tree) {
  const pre = new SmilesDrawer.SvgDrawer({ compactDrawing: false }).preprocessor;
  pre.initDraw(tree, 'light', true, []);
  pre.processGraph();
  const V = pre.graph.vertices;
  const atoms = V.map((v, i) => ({ i, x: v.position.x, y: v.position.y, el: v.value.element, br: v.value.bracket, nb: [], extraH: 0 }));
  const bonds = pre.graph.edges.filter(e => e.bondType !== '.').map(e => ({ // 「.」は別々の分子（線を引かない）
    a: e.sourceId, b: e.targetId, ar: e.isPartOfAromaticRing,
    o: e.bondType === '=' ? 2 : e.bondType === '#' ? 3 : e.bondType === '$' ? 4 : 1,
  }));
  // 描かない水素（[C@H] などの H）は、つながっている原子の H の数に足す
  V.forEach((v, i) => { if (v.value.element === 'H' && !v.value.isDrawn) atoms[i].hide = true; });
  for (const b of bonds) {
    const A = atoms[b.a], B = atoms[b.b];
    if (A.hide) B.extraH++; else if (B.hide) A.extraH++;
    else { A.nb.push(b); B.nb.push(b); }
  }
  kekulize(atoms, bonds);
  const len = pre.opts.bondLength || 30;
  spreadParts(atoms, len);
  return { atoms, bonds, rings: pre.rings.map(r => r.members), len };
}
// 「.」で分かれた分子どうしが重ならないよう、左から順に並べ直す
function spreadParts(atoms, len) {
  const part = new Array(atoms.length).fill(-1);
  let n = 0;
  atoms.forEach((a, i) => {
    if (a.hide || part[i] >= 0) return;
    const stack = [i];
    part[i] = n;
    while (stack.length) for (const b of atoms[stack.pop()].nb) for (const j of [b.a, b.b]) if (part[j] < 0) { part[j] = n; stack.push(j); }
    n++;
  });
  if (n < 2) return;
  let x = 0;
  for (let k = 0; k < n; k++) {
    const as = atoms.filter((a, i) => part[i] === k);
    const x0 = Math.min(...as.map(a => a.x)), x1 = Math.max(...as.map(a => a.x));
    const y0 = Math.min(...as.map(a => a.y)), y1 = Math.max(...as.map(a => a.y));
    for (const a of as) { a.x += x - x0; a.y -= (y0 + y1) / 2; }
    x += x1 - x0 + len * 1.6;
  }
}

// 芳香環（c1ccccc1 のような小文字）を、単結合と二重結合が交互の形にする
function kekulize(atoms, bonds) {
  const ar = bonds.filter(b => b.ar && b.o === 1 && !atoms[b.a].hide && !atoms[b.b].hide);
  if (!ar.length) return;
  const need = new Set();
  for (const b of ar) { need.add(b.a); need.add(b.b); }
  for (const i of [...need]) {
    const a = atoms[i];
    // 環の外に二重結合がある・H を持つ N（ピロールの [nH]）・O や S（フラン・チオフェン）は二重結合を持たない
    if (a.nb.some(b => b.o >= 2) || (a.br && a.br.hcount > 0 && a.el !== 'C') || /^(O|S|Se|Te)$/.test(a.el)) need.delete(i);
  }
  const order = [...need], used = new Set();
  let steps = 0;
  const pick = k => {
    if (k === order.length) return true;
    if (++steps > 200000) return false;
    const i = order[k];
    if (used.has(i)) return pick(k + 1);
    for (const b of ar) {
      if (b.a !== i && b.b !== i) continue;
      const j = b.a === i ? b.b : b.a;
      if (!need.has(j) || used.has(j)) continue;
      used.add(i); used.add(j); b.o = 2;
      if (pick(k + 1)) return true;
      used.delete(i); used.delete(j); b.o = 1;
    }
    return false;
  };
  if (!pick(0)) for (const b of ar) b.o = 1; // 決められなければ単結合のまま
}

// 書かれていない H の数（ふつうの原子価から結合の数を引く）。[NH3+] のような書き方はそのまま
const VALENCE = { B: [3], C: [4], N: [3, 5], O: [2], P: [3, 5], S: [2, 4, 6], F: [1], Cl: [1], Br: [1], I: [1] };
function hCount(a) {
  if (a.br) return (a.br.hcount || 0) + a.extraH;
  const sum = a.nb.reduce((n, b) => n + b.o, 0), v = (VALENCE[a.el] || []).find(v => v >= sum);
  return (v === undefined ? 0 : v - sum) + a.extraH;
}

/* ---------- 原子記号の字（幅 w、高さ 1、上が 0）。s：なめらかな線（角を立てない） ---------- */
const ell = (cx, cy, rx, ry, a0, a1, n = 18) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180;
  return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
});
const GLYPHS = {
  C: { w: .74, p: [{ s: 1, d: ell(.42, .5, .37, .5, -40, -320) }] },
  O: { w: .8, p: [{ s: 1, d: ell(.4, .5, .36, .5, 0, 360, 24) }] },
  H: { w: .72, p: [{ d: [[.1, 0], [.1, 1]] }, { d: [[.62, 0], [.62, 1]] }, { d: [[.1, .5], [.62, .5]] }] },
  N: { w: .74, p: [{ d: [[.1, 1], [.1, 0], [.64, 1], [.64, 0]] }] },
  S: { w: .68, p: [{ s: 1, d: [[.6, .12], [.45, .01], [.25, .02], [.1, .14], [.1, .32], [.25, .44], [.45, .54], [.6, .66], [.6, .86], [.45, .99], [.22, .99], [.06, .86]] }] },
  P: { w: .66, p: [{ d: [[.1, 1], [.1, 0]] }, { s: 1, d: [[.1, 0], [.4, 0], [.58, .08], [.62, .25], [.58, .42], [.4, .5], [.1, .5]] }] },
  F: { w: .6, p: [{ d: [[.55, 0], [.1, 0], [.1, 1]] }, { d: [[.1, .48], [.45, .48]] }] },
  B: { w: .66, p: [{ d: [[.1, 0], [.1, 1]] }, { s: 1, d: [[.1, 0], [.38, 0], [.55, .07], [.58, .24], [.5, .4], [.35, .47], [.1, .47]] }, { s: 1, d: [[.35, .47], [.55, .53], [.62, .72], [.55, .92], [.38, 1], [.1, 1]] }] },
  I: { w: .3, p: [{ d: [[.15, 0], [.15, 1]] }] },
  l: { w: .25, p: [{ d: [[.12, 0], [.12, 1]] }] },
  r: { w: .45, p: [{ d: [[.1, .42], [.1, 1]] }, { s: 1, d: [[.1, .65], [.2, .48], [.35, .42], [.45, .43]] }] },
  i: { w: .25, p: [{ d: [[.12, .42], [.12, 1]] }, { d: [[.12, .14], [.12, .18]] }] },
  e: { w: .52, p: [{ s: 1, d: [[.06, .7], [.46, .7], [.44, .54], [.3, .43], [.14, .47], [.06, .65], [.08, .87], [.24, 1], [.44, .94]] }] },
  0: { w: .6, p: [{ s: 1, d: ell(.3, .5, .25, .5, 0, 360, 20) }] },
  1: { w: .45, p: [{ d: [[.08, .2], [.3, 0], [.3, 1]] }] },
  2: { w: .6, p: [{ s: 1, d: [[.06, .22], [.18, .05], [.33, 0], [.48, .06], [.54, .22], [.48, .4]] }, { d: [[.48, .4], [.06, 1], [.56, 1]] }] },
  3: { w: .6, p: [{ s: 1, d: [[.06, .12], [.25, 0], [.45, .04], [.52, .2], [.44, .38], [.25, .46]] }, { s: 1, d: [[.25, .46], [.48, .53], [.56, .73], [.48, .93], [.27, 1], [.05, .9]] }] },
  4: { w: .6, p: [{ d: [[.42, 1], [.42, 0], [.04, .68], [.58, .68]] }] },
  5: { w: .6, p: [{ d: [[.52, 0], [.12, 0], [.08, .44]] }, { s: 1, d: [[.08, .44], [.28, .38], [.48, .45], [.56, .66], [.5, .88], [.3, 1], [.06, .92]] }] },
  6: { w: .6, p: [{ s: 1, d: [[.5, .06], [.3, 0], [.12, .15], [.06, .45], [.08, .75], [.25, 1], [.45, .96], [.55, .78], [.5, .58], [.3, .5], [.12, .58], [.07, .7]] }] },
  7: { w: .6, p: [{ d: [[.05, 0], [.56, 0], [.24, 1]] }] },
  8: { w: .6, p: [{ s: 1, d: ell(.3, .25, .21, .25, 0, 360, 16) }, { s: 1, d: ell(.3, .74, .25, .26, 0, 360, 16) }] },
  9: { w: .6, p: [{ s: 1, d: ell(.28, .3, .22, .3, 0, 360, 16) }, { s: 1, d: [[.5, .3], [.48, .7], [.36, .95], [.1, .98]] }] },
  '+': { w: .6, p: [{ d: [[.3, .2], [.3, .8]] }, { d: [[0, .5], [.6, .5]] }] },
  '-': { w: .6, p: [{ d: [[0, .5], [.6, .5]] }] },
};
const BOX = { w: .6, p: [{ d: [[.05, 0], [.55, 0], [.55, 1], [.05, 1], [.05, 0]] }] }; // 字が無いとき

// 原子記号の並び：[字, 'n'（ふつう）| 'sub'（下付き）| 'sup'（上付き）, 元素記号か]
function labelTokens(a, hLeft) {
  const el = [...a.el].map(ch => [ch, 'n', true]), hc = a.hc;
  const h = hc ? [['H', 'n'], ...(hc > 1 ? [...String(hc)].map(ch => [ch, 'sub']) : [])] : [];
  const q = a.br && a.br.charge ? a.br.charge : 0;
  const charge = q ? [...(Math.abs(q) > 1 ? String(Math.abs(q)) : ''), q > 0 ? '+' : '-'].map(ch => [ch, 'sup']) : [];
  return hLeft ? [...h, ...el, ...charge] : [...el, ...h, ...charge];
}
// 並びを線にする。元素記号の真ん中が (x, y) に来るように置く。返り値：線と元素記号の幅
function layoutLabel(toks, x, y, size) {
  const SC = { n: 1, sub: .6, sup: .55 }, TOP = { n: 0, sub: .62, sup: -.2 };
  let cx = 0, e0 = Infinity, e1 = -Infinity;
  const placed = toks.map(([ch, kind, isEl]) => {
    const g = GLYPHS[ch] || BOX, k = SC[kind], w = g.w * k * size;
    const item = { g, k, x: cx, top: TOP[kind] * size };
    if (isEl) { e0 = Math.min(e0, cx); e1 = Math.max(e1, cx + w); }
    cx += w + .08 * size * k;
    return item;
  });
  const ox = x - (e0 + e1) / 2, oy = y - size / 2, lines = [];
  for (const it of placed) for (const part of it.g.p) {
    lines.push({ s: part.s, d: part.d.map(([px, py]) => [ox + it.x + px * it.k * size, oy + it.top + py * it.k * size]), text: true });
  }
  return { lines, elW: e1 - e0 };
}

/* ---------- 線にする ---------- */
function chemLines(m) {
  const { atoms, bonds, rings, len } = m, size = len * .45, lines = [];
  for (const a of atoms) {
    a.r = 0;
    if (a.hide) continue;
    a.hc = hCount(a);
    const show = a.el !== 'C' || !a.nb.length || (a.br && (a.br.charge || a.br.isotope));
    if (!show) continue;
    // H の向き（0 右・1 左・2 下・3 上）。端の原子は横書き（結合が右から来れば HO-、H2N- のように左へ）。
    // 結合が2本以上なら、結合の無い向き（右 → 左 → 下 → 上の順に優先。環の N の下の H など）
    const dirs = a.nb.map(b => { const o = atoms[b.a === a.i ? b.b : b.a], L = Math.hypot(o.x - a.x, o.y - a.y) || 1; return [(o.x - a.x) / L, (o.y - a.y) / L]; });
    const side = !a.hc ? 0 : dirs.length < 2 ? (dirs.length && dirs[0][0] > .3 ? 1 : 0) : [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map((v, k) => ({ k, score: Math.max(-1, ...dirs.map(d => d[0] * v[0] + d[1] * v[1])) + k * .01 }))
      .sort((p, q) => p.score - q.score)[0].k;
    const toks = labelTokens(a, side === 1);
    const { lines: ls, elW } = layoutLabel(side >= 2 ? toks.filter(t => t[2] || t[1] === 'sup') : toks, a.x, a.y, size);
    lines.push(...ls);
    if (side >= 2) { // H を元素記号の下・上に
      const ht = toks.filter(t => !t[2] && t[1] !== 'sup').map(([ch, kind]) => [ch, kind, kind === 'n']);
      lines.push(...layoutLabel(ht, a.x, a.y + (side === 2 ? 1 : -1) * size * 1.1, size).lines);
    }
    a.r = Math.max(.62 * size, elW / 2 + .22 * size); // 結合の線をここで止める
  }
  const d = len * .17, cut = len * .14;
  for (const b of bonds) {
    const A = atoms[b.a], B = atoms[b.b];
    if (A.hide || B.hide) continue;
    const L = Math.hypot(B.x - A.x, B.y - A.y) || 1, ux = (B.x - A.x) / L, uy = (B.y - A.y) / L, nx = -uy, ny = ux;
    const seg = (off, s0 = 0, s1 = 0) => lines.push({ d: [
      [A.x + ux * (A.r + s0) + nx * off, A.y + uy * (A.r + s0) + ny * off],
      [B.x - ux * (B.r + s1) + nx * off, B.y - uy * (B.r + s1) + ny * off],
    ] });
    if (b.o === 1) seg(0);
    else if (b.o === 2) {
      const side = doubleSide(m, b, A, B, nx, ny);
      if (side) { seg(0); seg(side * d, A.r ? 0 : cut, B.r ? 0 : cut); } // 環の内側（片側）に短い線
      else { seg(d / 2); seg(-d / 2); }                                // 端の C=O などは真ん中にそろえる
    } else { seg(0); seg(d); seg(-d); }
  }
  return lines;
}
// 二重結合の2本目をどちら側に引くか（1 / -1）。0 なら2本を真ん中にそろえる
function doubleSide(m, b, A, B, nx, ny) {
  const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, sgn = v => (v >= 0 ? 1 : -1);
  const ring = m.rings.find(r => r.includes(b.a) && r.includes(b.b));
  if (ring) {
    const cx = ring.reduce((n, i) => n + m.atoms[i].x, 0) / ring.length, cy = ring.reduce((n, i) => n + m.atoms[i].y, 0) / ring.length;
    return sgn((cx - mx) * nx + (cy - my) * ny);
  }
  if (A.r || B.r || A.nb.length < 2 || B.nb.length < 2) return 0;
  let s = 0;
  for (const X of [A, B]) for (const o of X.nb) {
    if (o === b) continue;
    const Y = m.atoms[o.a === X.i ? o.b : o.a];
    s += (Y.x - mx) * nx + (Y.y - my) * ny;
  }
  return sgn(s);
}

// 線を、キャンバスの線（ストローク）にする。角は点を重ねてとがらせる（なめらかにつながないように）
function chemStrokes(m) {
  const k = CHEM_BOND / S.view.s / m.len, w = S.pen.width;
  return chemLines(m).map(l => {
    const p = [];
    l.d.forEach(([x, y], i) => {
      p.push(x * k, y * k, .5);
      if (!l.s && i > 0 && i < l.d.length - 1) p.push(x * k, y * k, .5);
    });
    return { t: 'pen', c: S.pen.color, w: l.text ? Math.min(w, CHEM_BOND * .45 * .12 / S.view.s) : w, pr: false, p };
  });
}

/* ---------- 画面 ---------- */
async function insertChem(q) {
  q = q.trim();
  if (!q) return;
  const go = $('#chem-go');
  go.disabled = true; go.textContent = '…';
  try {
    await loadSmilesDrawer();
    const smi = await toSmiles(q);
    placeTemplate({ strokes: chemStrokes(molecule(await parseSmiles(smi))) }); // テンプレートと同じく真ん中に置いて選ぶ
  } catch (err) {
    toast(err.message || String(err));
  } finally {
    go.disabled = false; go.textContent = '置く';
  }
}
$('#chem-names').innerHTML = [...CHEM_NAMES.keys()].map(n => `<option value="${n}">`).join('');
$('#chem-ex').innerHTML = [...CHEM_NAMES.keys()].slice(0, CHEM_QUICK).map(n => `<button>${n}</button>`).join('');
$('#chem-ex').onclick = e => { const b = e.target.closest('button'); if (b) { $('#chem-q').value = b.textContent; insertChem(b.textContent); } };
$('#chem-go').onclick = () => insertChem($('#chem-q').value);
$('#chem-q').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) insertChem($('#chem-q').value); };
$('#btn-chem').onclick = e => {
  openPop($('#pop-chem'), e.currentTarget);
  if ($('#pop-chem').hidden) return;
  loadSmilesDrawer().catch(() => {});
  if (matchMedia('(pointer: fine)').matches) $('#chem-q').focus(); // タブレットでは勝手にキーボードを出さない
};
