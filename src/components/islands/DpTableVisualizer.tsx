import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './DpTableVisualizer.css';

type PId = 'climb' | 'grid' | 'knap' | 'coin' | 'lcs' | 'edit';
type Cell = [number, number];
type Kind = 'base' | 'fill' | 'answer' | 'trace';

type Step = {
  kind: Kind;
  sets: [number, number, number][];
  cur?: Cell;
  deps?: Cell[];
  win?: Cell[];
  text: string;
  calc?: string;
  line: number;
  path?: Cell[];
};

type Built = {
  rows: string[]; cols: string[]; corner: string;
  steps: Step[]; answer: Cell;
  code: string[]; codeNote?: string;
  recurrence: string[]; complexity: string; fillOrder: string;
  fmt: (v: number) => string;
  result: string;
};

const INF = 1_000_000_000;
const fmtPlain = (v: number) => String(v);
const fmtInf = (v: number) => (v >= INF ? '∞' : String(v));

type Inputs = {
  n: string; m: string; w: string; v: string; cap: string; coins: string; amount: string; s1: string; s2: string;
};
const DEFAULTS: Record<PId, Partial<Inputs>> = {
  climb: { n: '4' },
  grid: { n: '3', m: '3' },
  knap: { w: '1, 3, 4, 5', v: '1, 4, 5, 7', cap: '7' },
  coin: { coins: '1, 2, 5', amount: '11' },
  lcs: { s1: 'abcde', s2: 'ace' },
  edit: { s1: 'horse', s2: 'ros' },
};
const LABEL: Record<PId, string> = {
  climb: 'Climbing Stairs',
  grid: 'Grid Unique Paths',
  knap: '0/1 Knapsack',
  coin: 'Coin Change (min coins)',
  lcs: 'Longest Common Subsequence',
  edit: 'Edit Distance',
};
const BLURB: Record<PId, string> = {
  climb: 'Count the ways to climb n steps taking 1 or 2 at a time.',
  grid: 'Count right/down paths from the top-left to the bottom-right of an m x n grid.',
  knap: 'Maximize value with capacity W, each item used at most once.',
  coin: 'Fewest coins (unlimited supply of each) that sum to the amount, or -1.',
  lcs: 'Length of the longest subsequence common to both strings, plus the traceback.',
  edit: 'Fewest insert / delete / replace operations to turn s1 into s2.',
};

const parseList = (s: string, lo: number, hi: number, max: number): number[] | null => {
  const parts = s.split(/[\s,;]+/).filter(Boolean);
  if (!parts.length || parts.length > max) return null;
  const out = parts.map(Number);
  if (out.some((x) => !Number.isInteger(x) || x < lo || x > hi)) return null;
  return out;
};
const parseInt1 = (s: string, lo: number, hi: number): number | null => {
  const x = Number(s);
  return s.trim() !== '' && Number.isInteger(x) && x >= lo && x <= hi ? x : null;
};

// ---------------------------------------------------------------- builders
function buildClimb(nS: string): Built | string {
  const n = parseInt1(nS, 1, 20);
  if (n === null) return 'n must be a whole number from 1 to 20.';
  const dp: number[] = [];
  const steps: Step[] = [];
  dp[0] = 1; dp[1] = 1;
  steps.push({ kind: 'base', sets: [[0, 0, 1], [0, 1, 1]], line: 3, text: 'Base cases: dp[0] = dp[1] = 1 - there is exactly one way to stand on step 0 or step 1.' });
  for (let i = 2; i <= n; i++) {
    dp[i] = dp[i - 1] + dp[i - 2];
    steps.push({
      kind: 'fill', sets: [[0, i, dp[i]]], cur: [0, i], deps: [[0, i - 1], [0, i - 2]], win: [[0, i - 1], [0, i - 2]], line: 4,
      text: `ways(${i}): the last move came from step ${i - 1} (a 1-step) or from step ${i - 2} (a 2-step). These cases are disjoint and exhaustive, so add them.`,
      calc: `dp[${i}] = dp[${i - 1}] + dp[${i - 2}] = ${dp[i - 1]} + ${dp[i - 2]} = ${dp[i]}`,
    });
  }
  steps.push({ kind: 'answer', sets: [], cur: [0, n], line: 5, text: `Answer: dp[${n}] = ${dp[n]} distinct ways. This recurrence is the Fibonacci sequence. Each cell needs only the previous two, so rolling variables give O(1) space.` });
  return {
    rows: ['dp'], cols: Array.from({ length: n + 1 }, (_, k) => String(k)), corner: 'step',
    steps, answer: [0, n], fmt: fmtPlain,
    code: [
      'public int climbStairs(int n) {',
      '    if (n == 0) return 1;',
      '    int[] dp = new int[n + 1];',
      '    dp[0] = 1; dp[1] = 1;',
      '    for (int i = 2; i <= n; i++) dp[i] = dp[i - 1] + dp[i - 2];',
      '    return dp[n];',
      '}',
    ],
    recurrence: ['ways(i) = ways(i-1) + ways(i-2)', 'ways(0) = ways(1) = 1'],
    complexity: 'Time O(n); space O(n) as a table, O(1) with two rolling variables.',
    fillOrder: 'Left to right.',
    result: `${dp[n]} ways`,
  };
}

function buildGrid(mS: string, nS: string): Built | string {
  const m = parseInt1(mS, 1, 8), n = parseInt1(nS, 1, 8);
  if (m === null || n === null) return 'm and n must be whole numbers from 1 to 8.';
  const dp: number[][] = Array.from({ length: m }, () => Array(n).fill(0));
  const steps: Step[] = [];
  dp[0][0] = 1;
  steps.push({ kind: 'base', sets: [[0, 0, 1]], line: 4, text: 'Base case: the start cell has exactly 1 path (stand still).' });
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
    if (i === 0 && j === 0) continue;
    const deps: Cell[] = [];
    const up = i > 0 ? dp[i - 1][j] : 0, left = j > 0 ? dp[i][j - 1] : 0;
    if (i > 0) deps.push([i - 1, j]);
    if (j > 0) deps.push([i, j - 1]);
    dp[i][j] = up + left;
    steps.push({
      kind: 'fill', sets: [[i, j, dp[i][j]]], cur: [i, j], deps, win: deps, line: 8,
      text: i === 0 || j === 0
        ? `Cell (${i},${j}) is on the ${i === 0 ? 'first row' : 'first column'}: it can only be reached ${i === 0 ? 'from its left neighbor' : 'from the cell above'} (the other direction is off the grid and counts 0), so it keeps 1 path.`
        : `Cell (${i},${j}) is reached either from directly above or directly left - the two disjoint last moves - so the paths add.`,
      calc: `dp[${i}][${j}] = up + left = ${up} + ${left} = ${dp[i][j]}`,
    });
  }
  steps.push({ kind: 'answer', sets: [], cur: [m - 1, n - 1], line: 11, text: `Answer: dp[${m - 1}][${n - 1}] = ${dp[m - 1][n - 1]} distinct paths. Each row only needs the row above, so a single rolling row of length n gives O(n) space.` });
  return {
    rows: Array.from({ length: m }, (_, k) => String(k)), cols: Array.from({ length: n }, (_, k) => String(k)), corner: 'i \\ j',
    steps, answer: [m - 1, n - 1], fmt: fmtPlain,
    code: [
      'public int uniquePaths(int m, int n) {',
      '    int[][] dp = new int[m][n];',
      '    for (int i = 0; i < m; i++)',
      '        for (int j = 0; j < n; j++) {',
      '            if (i == 0 && j == 0) dp[i][j] = 1;',
      '            else {',
      '                int up = i > 0 ? dp[i - 1][j] : 0;',
      '                int left = j > 0 ? dp[i][j - 1] : 0;',
      '                dp[i][j] = up + left;',
      '            }',
      '        }',
      '    return dp[m - 1][n - 1];',
      '}',
    ],
    recurrence: ['paths(i,j) = paths(i-1,j) + paths(i,j-1)', 'paths(0,0) = 1; off-grid neighbors count 0'],
    complexity: 'Time O(m*n); space O(m*n) as a table, O(n) with a rolling row.',
    fillOrder: 'Row by row, left to right.',
    result: `${dp[m - 1][n - 1]} paths`,
  };
}

function buildKnap(wS: string, vS: string, capS: string): Built | string {
  const wt = parseList(wS, 1, 20, 6), val = parseList(vS, 0, 99, 6), W = parseInt1(capS, 1, 16);
  if (!wt) return 'Weights: 1 to 6 whole numbers between 1 and 20, comma separated.';
  if (!val) return 'Values: 1 to 6 whole numbers between 0 and 99, comma separated.';
  if (wt.length !== val.length) return `Need the same number of weights (${wt.length}) and values (${val.length}).`;
  if (W === null) return 'Capacity W must be a whole number from 1 to 16.';
  const n = wt.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array(W + 1).fill(0));
  const steps: Step[] = [];
  steps.push({ kind: 'base', sets: Array.from({ length: W + 1 }, (_, c) => [0, c, 0] as [number, number, number]), line: 2, text: 'Base row: with no items the best value is 0 for every capacity.' });
  for (let i = 1; i <= n; i++) for (let c = 0; c <= W; c++) {
    const w = wt[i - 1], v = val[i - 1];
    const notTake = dp[i - 1][c];
    const deps: Cell[] = [[i - 1, c]];
    let best = notTake, calc: string, text: string, win: Cell[] = [[i - 1, c]];
    if (w <= c) {
      const take = v + dp[i - 1][c - w];
      deps.push([i - 1, c - w]);
      best = Math.max(notTake, take);
      win = [];
      if (notTake === best) win.push([i - 1, c]);
      if (take === best) win.push([i - 1, c - w]);
      calc = `dp[${i}][${c}] = max(not take ${notTake}, take ${v} + dp[${i - 1}][${c - w}] = ${v} + ${dp[i - 1][c - w]} = ${take}) = ${best}`;
      text = `Item ${i} (weight ${w}, value ${v}) fits in capacity ${c}. Not-take keeps the best of the previous row; take adds its value to the best of the PREVIOUS row at capacity ${c - w}. Moving to the previous row is what enforces "at most once".`;
    } else {
      calc = `dp[${i}][${c}] = dp[${i - 1}][${c}] = ${notTake}   (weight ${w} > capacity ${c})`;
      text = `Item ${i} (weight ${w}) is heavier than capacity ${c}, so it cannot be taken: copy the cell above.`;
    }
    dp[i][c] = best;
    steps.push({ kind: 'fill', sets: [[i, c, best]], cur: [i, c], deps, win, line: w <= c ? 7 : 5, text, calc });
  }
  steps.push({ kind: 'answer', sets: [], cur: [n, W], line: 10, text: `Answer: dp[${n}][${W}] = ${dp[n][W]} is the best total value. Now trace back to find which items make it.` });
  // traceback
  const path: Cell[] = [];
  const taken: number[] = [];
  let c = W;
  for (let i = n; i >= 1; i--) {
    path.push([i, c]);
    if (dp[i][c] !== dp[i - 1][c]) {
      taken.push(i);
      steps.push({ kind: 'trace', sets: [], cur: [i, c], path: path.slice(), line: 10, text: `Row ${i}: dp[${i}][${c}] = ${dp[i][c]} differs from the cell above (${dp[i - 1][c]}), so item ${i} (weight ${wt[i - 1]}, value ${val[i - 1]}) was TAKEN. Move up and left by its weight: capacity ${c} → ${c - wt[i - 1]}.` });
      c -= wt[i - 1];
    } else {
      steps.push({ kind: 'trace', sets: [], cur: [i, c], path: path.slice(), line: 10, text: `Row ${i}: dp[${i}][${c}] = ${dp[i][c]} equals the cell above, so item ${i} was NOT needed. Move straight up.` });
    }
  }
  taken.reverse();
  const totW = taken.reduce((s, k) => s + wt[k - 1], 0);
  const result = `${dp[n][W]}  (items ${taken.length ? taken.join(', ') : 'none'}; total weight ${totW})`;
  steps.push({ kind: 'trace', sets: [], cur: [0, c], path: path.concat([[0, c]]), line: 10, text: `Reached row 0. Chosen items: ${taken.length ? taken.map((k) => `#${k} (w=${wt[k - 1]}, v=${val[k - 1]})`).join(', ') : 'none'} → value ${dp[n][W]}, weight ${totW} ≤ ${W}.` });
  return {
    rows: ['no items', ...wt.map((w, k) => `#${k + 1}  w${w} v${val[k]}`)], cols: Array.from({ length: W + 1 }, (_, k) => String(k)), corner: 'item \\ cap',
    steps, answer: [n, W], fmt: fmtPlain,
    code: [
      'int knapsack(int[] wt, int[] val, int W) {',
      '    int n = wt.length;',
      '    int[][] dp = new int[n + 1][W + 1];   // row 0: no items -> 0',
      '    for (int i = 1; i <= n; i++)',
      '        for (int cap = 0; cap <= W; cap++) {',
      '            dp[i][cap] = dp[i - 1][cap];                 // not take',
      '            if (wt[i - 1] <= cap)                        // take (once)',
      '                dp[i][cap] = Math.max(dp[i][cap],',
      '                        val[i - 1] + dp[i - 1][cap - wt[i - 1]]);',
      '        }',
      '    return dp[n][W];',
      '}',
    ],
    codeNote: 'Full-table form of the recurrence. The page collapses it into one array and sweeps capacity DOWNWARD so each item counts once (upward would reuse items = unbounded knapsack).',
    recurrence: ['best(i,cap) = max( best(i-1,cap), val[i] + best(i-1,cap-wt[i]) )', 'take only if wt[i] <= cap; "take" uses the previous row'],
    complexity: 'Time O(n*W); space O(n*W) as a table, O(W) with one array (cap swept downward).',
    fillOrder: 'Row by row (item by item), capacity left to right.',
    result,
  };
}

function buildCoin(cS: string, aS: string): Built | string {
  const coins = parseList(cS, 1, 30, 4), amount = parseInt1(aS, 1, 30);
  if (!coins) return 'Coins: 1 to 4 whole numbers between 1 and 30, comma separated.';
  if (amount === null) return 'Amount must be a whole number from 1 to 30.';
  const K = coins.length;
  const dp: number[][] = Array.from({ length: K + 1 }, () => Array(amount + 1).fill(INF));
  dp[0][0] = 0;
  const steps: Step[] = [];
  steps.push({ kind: 'base', sets: Array.from({ length: amount + 1 }, (_, a) => [0, a, a === 0 ? 0 : INF] as [number, number, number]), line: 4, text: 'Base row: with no coins yet only amount 0 is reachable (0 coins). Every other amount is "impossible" - the large sentinel INF, shown as ∞.' });
  for (let k = 1; k <= K; k++) for (let a = 0; a <= amount; a++) {
    const coin = coins[k - 1];
    const notTake = dp[k - 1][a];
    const deps: Cell[] = [[k - 1, a]];
    let best = notTake, calc: string, text: string, win: Cell[] = [[k - 1, a]];
    if (a >= coin) {
      const takeBase = dp[k][a - coin];
      const take = Math.min(INF, takeBase + 1);
      deps.push([k, a - coin]);
      best = Math.min(notTake, take);
      win = [];
      if (notTake === best) win.push([k - 1, a]);
      if (take === best) win.push([k, a - coin]);
      calc = `dp[${k}][${a}] = min(not take ${fmtInf(notTake)}, 1 + dp[${k}][${a - coin}] = 1 + ${fmtInf(takeBase)} = ${fmtInf(take)}) = ${fmtInf(best)}`;
      text = `Coin ${coin}: not-take copies the cell above (previous coins only). Take adds one ${coin}-coin to the cell ${coin} to the LEFT in the SAME row - same row, because a coin may be reused. Keep the smaller.`;
    } else {
      calc = `dp[${k}][${a}] = dp[${k - 1}][${a}] = ${fmtInf(notTake)}   (coin ${coin} > amount ${a})`;
      text = `Coin ${coin} is larger than ${a}, so it cannot be used: copy the cell above.`;
    }
    dp[k][a] = best;
    steps.push({ kind: 'fill', sets: [[k, a, best]], cur: [k, a], deps, win, line: a >= coin ? 9 : 7, text, calc });
  }
  const ans = dp[K][amount];
  steps.push({ kind: 'answer', sets: [], cur: [K, amount], line: 11, text: ans >= INF ? `dp[${K}][${amount}] is still ∞ → the amount cannot be made, return -1.` : `Answer: dp[${K}][${amount}] = ${ans} coins minimum. Trace back to see which coins.` });
  let result = '-1 (impossible)';
  if (ans < INF) {
    const path: Cell[] = [];
    const used: number[] = [];
    let k = K, a = amount;
    while (k > 0) {
      path.push([k, a]);
      if (dp[k][a] === dp[k - 1][a]) {
        steps.push({ kind: 'trace', sets: [], cur: [k, a], path: path.slice(), line: 11, text: `dp[${k}][${a}] = ${dp[k][a]} equals the cell above, so coin ${coins[k - 1]} is not needed here. Move up.` });
        k--;
      } else {
        used.push(coins[k - 1]);
        steps.push({ kind: 'trace', sets: [], cur: [k, a], path: path.slice(), line: 11, text: `dp[${k}][${a}] = ${dp[k][a]} differs from the cell above, so one coin of ${coins[k - 1]} was used. Move left by ${coins[k - 1]} (stay in row ${k}: it can be used again).` });
        a -= coins[k - 1];
      }
    }
    path.push([0, a]);
    steps.push({ kind: 'trace', sets: [], cur: [0, a], path: path.slice(), line: 11, text: `Reached dp[0][${a}] = 0. Coins used: ${used.join(' + ')} = ${amount}.` });
    result = `${ans} coins  (${used.join(' + ')} = ${amount})`;
  }
  return {
    rows: ['no coins', ...coins.map((c) => `coin ${c}`)], cols: Array.from({ length: amount + 1 }, (_, k) => String(k)), corner: 'coin \\ amt',
    steps, answer: [K, amount], fmt: fmtInf,
    code: [
      'int coinChange(int[] coins, int amount) {',
      '    final int INF = 1_000_000_000;',
      '    int K = coins.length;',
      '    int[][] dp = new int[K + 1][amount + 1];',
      '    Arrays.fill(dp[0], INF); dp[0][0] = 0;     // no coins: only 0 reachable',
      '    for (int k = 1; k <= K; k++)',
      '        for (int amt = 0; amt <= amount; amt++) {',
      '            dp[k][amt] = dp[k - 1][amt];                // not take',
      '            if (amt >= coins[k - 1])                    // take: SAME row',
      '                dp[k][amt] = Math.min(dp[k][amt], 1 + dp[k][amt - coins[k - 1]]);',
      '        }',
      '    return dp[K][amount] >= INF ? -1 : dp[K][amount];',
      '}',
    ],
    codeNote: 'Row k = "after considering the first k coins". The page keeps only one array (coin loop outside, amount swept UPWARD so a coin can be reused).',
    recurrence: ['minCoins(k,amt) = min( minCoins(k-1,amt), 1 + minCoins(k,amt-coin[k]) )', 'take stays on the SAME coin (unbounded); amount 0 needs 0 coins; impossible = INF'],
    complexity: 'Time O(amount*coins); space O(amount) with one array.',
    fillOrder: 'Row by row (coin by coin), amount left to right.',
    result,
  };
}

function buildLcs(s1: string, s2: string): Built | string {
  if (s1.length < 1 || s1.length > 8 || s2.length < 1 || s2.length > 8) return 'Each string needs 1 to 8 characters.';
  const n = s1.length, m = s2.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  const steps: Step[] = [];
  const sets: [number, number, number][] = [];
  for (let j = 0; j <= m; j++) sets.push([0, j, 0]);
  for (let i = 1; i <= n; i++) sets.push([i, 0, 0]);
  steps.push({ kind: 'base', sets, line: 2, text: 'Base: row 0 and column 0 stand for an empty prefix, and the LCS with an empty string is 0.' });
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const a = s1[i - 1], b = s2[j - 1];
    if (a === b) {
      dp[i][j] = 1 + dp[i - 1][j - 1];
      steps.push({ kind: 'fill', sets: [[i, j, dp[i][j]]], cur: [i, j], deps: [[i - 1, j - 1]], win: [[i - 1, j - 1]], line: 6, text: `s1[${i - 1}] = '${a}' equals s2[${j - 1}] = '${b}': they match, so consume the pair and add 1 to the diagonal cell.`, calc: `dp[${i}][${j}] = 1 + dp[${i - 1}][${j - 1}] = 1 + ${dp[i - 1][j - 1]} = ${dp[i][j]}` });
    } else {
      const up = dp[i - 1][j], left = dp[i][j - 1];
      dp[i][j] = Math.max(up, left);
      const win: Cell[] = [];
      if (up === dp[i][j]) win.push([i - 1, j]);
      if (left === dp[i][j]) win.push([i, j - 1]);
      steps.push({ kind: 'fill', sets: [[i, j, dp[i][j]]], cur: [i, j], deps: [[i - 1, j], [i, j - 1]], win, line: 7, text: `s1[${i - 1}] = '${a}' differs from s2[${j - 1}] = '${b}': drop one character from either side and keep the better result.`, calc: `dp[${i}][${j}] = max(up ${up}, left ${left}) = ${dp[i][j]}` });
    }
  }
  steps.push({ kind: 'answer', sets: [], cur: [n, m], line: 8, text: `Answer: dp[${n}][${m}] = ${dp[n][m]} is the LCS length. To print the subsequence we trace back from here, so the full table is needed (no rolling rows).` });
  const path: Cell[] = [];
  const chars: string[] = [];
  let i = n, j = m;
  while (i > 0 && j > 0) {
    path.push([i, j]);
    if (s1[i - 1] === s2[j - 1]) {
      chars.push(s1[i - 1]);
      steps.push({ kind: 'trace', sets: [], cur: [i, j], path: path.slice(), line: 11, text: `'${s1[i - 1]}' = '${s2[j - 1]}': this character is part of the LCS - prepend it and move diagonally to (${i - 1}, ${j - 1}). Collected so far (reading back to front): ${chars.join('')}.` });
      i--; j--;
    } else if (dp[i - 1][j] > dp[i][j - 1]) {
      steps.push({ kind: 'trace', sets: [], cur: [i, j], path: path.slice(), line: 12, text: `No match. The cell above (${dp[i - 1][j]}) is larger than the cell to the left (${dp[i][j - 1]}), so walk up (i--) - the way the forward DP got its value.` });
      i--;
    } else {
      steps.push({ kind: 'trace', sets: [], cur: [i, j], path: path.slice(), line: 13, text: `No match. Left (${dp[i][j - 1]}) is at least as large as up (${dp[i - 1][j]}), so walk left (j--). Ties may give a different but equally long LCS.` });
      j--;
    }
  }
  const lcs = chars.reverse().join('');
  steps.push({ kind: 'trace', sets: [], cur: path.length ? path[path.length - 1] : [n, m], path: path.slice(), line: 15, text: `Hit an empty prefix. The characters came out back to front, so reverse them: LCS = "${lcs}" (length ${lcs.length}).` });
  return {
    rows: ['∅', ...s1.split('')], cols: ['∅', ...s2.split('')], corner: 's1 \\ s2',
    steps, answer: [n, m], fmt: fmtPlain,
    code: [
      'String printLCS(String s1, String s2) {',
      '    int n = s1.length(), m = s2.length();',
      '    int[][] dp = new int[n + 1][m + 1];   // row/col 0 = empty prefix',
      '    for (int i = 1; i <= n; i++)',
      '        for (int j = 1; j <= m; j++)',
      '            dp[i][j] = (s1.charAt(i - 1) == s2.charAt(j - 1))',
      '                ? 1 + dp[i - 1][j - 1]',
      '                : Math.max(dp[i - 1][j], dp[i][j - 1]);',
      '    StringBuilder res = new StringBuilder();',
      '    int i = n, j = m;',
      '    while (i > 0 && j > 0) {',
      '        if (s1.charAt(i - 1) == s2.charAt(j - 1)) { res.append(s1.charAt(i - 1)); i--; j--; }',
      '        else if (dp[i - 1][j] > dp[i][j - 1]) i--;',
      '        else j--;',
      '    }',
      '    return res.reverse().toString();',
      '}',
    ],
    recurrence: ['lcs(i,j) = 1 + lcs(i-1,j-1)                 if s1[i-1] == s2[j-1]', 'lcs(i,j) = max( lcs(i-1,j), lcs(i,j-1) )  otherwise'],
    complexity: 'Time O(n*m); space O(m) with two rolling rows for the length only, O(n*m) when printing the subsequence.',
    fillOrder: 'Row by row, left to right.',
    result: `length ${lcs.length}, "${lcs}"`,
  };
}

function buildEdit(s1: string, s2: string): Built | string {
  if (s1.length < 1 || s1.length > 8 || s2.length < 1 || s2.length > 8) return 'Each string needs 1 to 8 characters.';
  const n = s1.length, m = s2.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  const steps: Step[] = [];
  const sets: [number, number, number][] = [];
  for (let j = 0; j <= m; j++) { dp[0][j] = j; sets.push([0, j, j]); }
  for (let i = 1; i <= n; i++) { dp[i][0] = i; sets.push([i, 0, i]); }
  steps.push({ kind: 'base', sets, line: 3, text: 'Base: turning "" into the first j characters of s2 takes j inserts (row 0); turning the first i characters of s1 into "" takes i deletes (column 0).' });
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const a = s1[i - 1], b = s2[j - 1];
    if (a === b) {
      dp[i][j] = dp[i - 1][j - 1];
      steps.push({ kind: 'fill', sets: [[i, j, dp[i][j]]], cur: [i, j], deps: [[i - 1, j - 1]], win: [[i - 1, j - 1]], line: 8, text: `'${a}' = '${b}': the characters already match, so no operation is needed - copy the diagonal.`, calc: `dp[${i}][${j}] = dp[${i - 1}][${j - 1}] = ${dp[i][j]}` });
    } else {
      const rep = dp[i - 1][j - 1], del = dp[i - 1][j], ins = dp[i][j - 1];
      const mn = Math.min(rep, del, ins);
      dp[i][j] = 1 + mn;
      const win: Cell[] = [];
      if (rep === mn) win.push([i - 1, j - 1]);
      if (del === mn) win.push([i - 1, j]);
      if (ins === mn) win.push([i, j - 1]);
      steps.push({ kind: 'fill', sets: [[i, j, dp[i][j]]], cur: [i, j], deps: [[i - 1, j - 1], [i - 1, j], [i, j - 1]], win, line: 10, text: `'${a}' ≠ '${b}': one operation is needed on top of the cheapest of three moves - replace (diagonal), delete from s1 (up), insert into s1 (left).`, calc: `dp[${i}][${j}] = 1 + min(replace ${rep}, delete ${del}, insert ${ins}) = 1 + ${mn} = ${dp[i][j]}` });
    }
  }
  steps.push({ kind: 'answer', sets: [], cur: [n, m], line: 12, text: `Answer: dp[${n}][${m}] = ${dp[n][m]} operations minimum. Trace back to recover the actual edits.` });
  const path: Cell[] = [];
  const ops: { op: 'match' | 'replace' | 'delete' | 'insert'; ch?: string; from?: string }[] = [];
  let i = n, j = m;
  const say = (t: string) => steps.push({ kind: 'trace', sets: [], cur: [i, j], path: path.slice(), line: 12, text: t });
  while (i > 0 || j > 0) {
    path.push([i, j]);
    if (i > 0 && j > 0 && s1[i - 1] === s2[j - 1] && dp[i][j] === dp[i - 1][j - 1]) {
      ops.push({ op: 'match', ch: s1[i - 1] }); say(`'${s1[i - 1]}' matches: keep it (free). Move diagonally.`); i--; j--;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      ops.push({ op: 'replace', ch: s2[j - 1], from: s1[i - 1] }); say(`Value came from the diagonal + 1: replace '${s1[i - 1]}' with '${s2[j - 1]}'.`); i--; j--;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      ops.push({ op: 'delete', from: s1[i - 1] }); say(`Value came from the cell above + 1: delete '${s1[i - 1]}' from s1.`); i--;
    } else {
      ops.push({ op: 'insert', ch: s2[j - 1] }); say(`Value came from the cell to the left + 1: insert '${s2[j - 1]}'.`); j--;
    }
  }
  ops.reverse();
  // replay forward for the intermediate words
  let cur = s1.split(''); let p = 0; const words: string[] = [s1];
  for (const o of ops) {
    if (o.op === 'match') p++;
    else if (o.op === 'replace') { cur[p] = o.ch as string; p++; words.push(cur.join('')); }
    else if (o.op === 'delete') { cur.splice(p, 1); words.push(cur.join('')); }
    else { cur.splice(p, 0, o.ch as string); p++; words.push(cur.join('')); }
  }
  path.push([0, 0]);
  steps.push({ kind: 'trace', sets: [], cur: [0, 0], path: path.slice(), line: 12, text: `Reached (0,0). Edit script, start to end: ${words.join(' → ')} (${dp[n][m]} operation${dp[n][m] === 1 ? '' : 's'}).` });
  return {
    rows: ['∅', ...s1.split('')], cols: ['∅', ...s2.split('')], corner: 's1 \\ s2',
    steps, answer: [n, m], fmt: fmtPlain,
    code: [
      'int editDistance(String s1, String s2) {',
      '    int n = s1.length(), m = s2.length();',
      '    int[][] dp = new int[n + 1][m + 1];',
      '    for (int j = 0; j <= m; j++) dp[0][j] = j;   // "" -> s2 prefix',
      '    for (int i = 0; i <= n; i++) dp[i][0] = i;   // s1 prefix -> ""',
      '    for (int i = 1; i <= n; i++)',
      '        for (int j = 1; j <= m; j++)',
      '            if (s1.charAt(i - 1) == s2.charAt(j - 1))',
      '                dp[i][j] = dp[i - 1][j - 1];',
      '            else',
      '                dp[i][j] = 1 + Math.min(dp[i - 1][j - 1],            // replace',
      '                        Math.min(dp[i - 1][j], dp[i][j - 1]));        // delete / insert',
      '    return dp[n][m];',
      '}',
    ],
    codeNote: 'Full-table form of the Levenshtein recurrence; the page space-optimizes it to two rolling rows. Recovering the edits (the traceback) needs the full table.',
    recurrence: ['dist(i,j) = dist(i-1,j-1)                         if s1[i-1] == s2[j-1]', 'dist(i,j) = 1 + min( dist(i,j-1) insert, dist(i-1,j) delete, dist(i-1,j-1) replace )', 'dist(i,0) = i, dist(0,j) = j'],
    complexity: 'Time O(n*m); space O(m) with two rolling rows, O(n*m) to recover the edits.',
    fillOrder: 'Row by row, left to right.',
    result: `${dp[n][m]} operation${dp[n][m] === 1 ? '' : 's'}  (${words.join(' → ')})`,
  };
}

function build(p: PId, x: Inputs): Built | string {
  if (p === 'climb') return buildClimb(x.n);
  if (p === 'grid') return buildGrid(x.m, x.n);
  if (p === 'knap') return buildKnap(x.w, x.v, x.cap);
  if (p === 'coin') return buildCoin(x.coins, x.amount);
  if (p === 'lcs') return buildLcs(x.s1, x.s2);
  return buildEdit(x.s1, x.s2);
}

const blank: Inputs = { n: '', m: '', w: '', v: '', cap: '', coins: '', amount: '', s1: '', s2: '' };
const T = '︎';

const arrowFor = (dep: Cell, cur: Cell): string => {
  const dr = cur[0] - dep[0], dc = cur[1] - dep[1];
  if (dr === 0 && dc > 0) return '→';
  if (dc === 0 && dr > 0) return '↓';
  if (dr > 0 && dc > 0) return '↘';
  if (dr > 0 && dc < 0) return '↙';
  return '•';
};

export default function DpTableVisualizer() {
  const [pid, setPid] = useState<PId>('knap');
  const [inputs, setInputs] = useState<Record<PId, Inputs>>(() => {
    const o = {} as Record<PId, Inputs>;
    (Object.keys(DEFAULTS) as PId[]).forEach((k) => { o[k] = { ...blank, ...DEFAULTS[k] } as Inputs; });
    return o;
  });
  const x = inputs[pid];
  const setX = (patch: Partial<Inputs>) => setInputs({ ...inputs, [pid]: { ...x, ...patch } });
  const lastGood = useRef<Record<string, Built>>({});
  const res = useMemo(() => build(pid, x), [pid, x]);
  const error = typeof res === 'string' ? res : '';
  if (typeof res !== 'string') lastGood.current[pid] = res;
  const B = typeof res === 'string' ? lastGood.current[pid] : res;
  const sig = typeof res === 'string' ? '' : JSON.stringify(x);

  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  useEffect(() => { setI(0); setPlaying(false); }, [pid, sig]);

  const count = B ? B.steps.length : 1;
  const fi = Math.min(i, count - 1);
  useEffect(() => {
    if (!playing) return;
    if (i >= count - 1) { setPlaying(false); return; }
    const st = B?.steps[i + 1];
    const t = setTimeout(() => setI((v) => Math.min(count - 1, v + 1)), (st && st.kind === 'trace' ? 1500 : 800) / speed);
    return () => clearTimeout(t);
  }, [playing, i, count, speed, B]);

  const cols = B ? B.cols.length : 0;

  const view = useMemo(() => {
    const vals = new Map<number, number>();
    if (!B) return { vals, step: null as Step | null, path: [] as Cell[] };
    let path: Cell[] = [];
    for (let k = 0; k <= fi; k++) {
      const s = B.steps[k];
      for (const [r, c, v] of s.sets) vals.set(r * B.cols.length + c, v);
      if (s.path) path = s.path;
    }
    return { vals, step: B.steps[fi], path };
  }, [B, fi]);

  if (!B) {
    return <div class="dp-table-visualizer"><p class="dp-table-visualizer-err" role="alert">{error}</p></div>;
  }

  const st = view.step as Step;
  const key = (r: number, c: number) => r * cols + c;
  const depSet = new Map<number, boolean>();
  (st.deps || []).forEach(([r, c]) => depSet.set(key(r, c), (st.win || []).some(([a, b]) => a === r && b === c)));
  const pathSet = new Set(view.path.map(([r, c]) => key(r, c)));
  const showAns = st.kind === 'answer' || st.kind === 'trace';
  const atEnd = fi >= count - 1;

  const prev = () => { setPlaying(false); setI((v) => Math.max(0, v - 1)); };
  const next = () => { setPlaying(false); setI((v) => Math.min(count - 1, v + 1)); };
  const toggle = () => { if (playing) setPlaying(false); else { if (atEnd) setI(0); setPlaying(true); } };
  const reset = () => { setPlaying(false); setI(0); };
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'SELECT' || tag === 'INPUT') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
  };

  const field = (label: string, k: keyof Inputs, opts: { wide?: boolean; mono?: boolean; numeric?: boolean; max?: number } = {}) => (
    <label class={opts.wide ? 'wide' : ''}>
      <span>{label}</span>
      <input
        value={x[k]} spellcheck={false} autocomplete="off"
        inputMode={opts.numeric ? 'numeric' : undefined}
        maxLength={opts.max}
        aria-invalid={error ? 'true' : undefined}
        onInput={(e) => setX({ [k]: (e.currentTarget as HTMLInputElement).value } as Partial<Inputs>)}
      />
    </label>
  );

  return (
    <div class="dp-table-visualizer" onKeyDown={onKey}>
      <div class="dp-table-visualizer-top">
        <label class="pick">
          <span>Problem</span>
          <select value={pid} onChange={(e) => setPid((e.currentTarget as HTMLSelectElement).value as PId)}>
            {(Object.keys(LABEL) as PId[]).map((k) => <option key={k} value={k}>{LABEL[k]}</option>)}
          </select>
        </label>
        <p class="blurb">{BLURB[pid]}</p>
      </div>

      <div class="dp-table-visualizer-form">
        {pid === 'climb' && field('n (steps, 1-20)', 'n', { numeric: true, max: 2 })}
        {pid === 'grid' && <>{field('m (rows, 1-8)', 'm', { numeric: true, max: 1 })}{field('n (cols, 1-8)', 'n', { numeric: true, max: 1 })}</>}
        {pid === 'knap' && <>{field('Weights (up to 6)', 'w', { wide: true })}{field('Values (same count)', 'v', { wide: true })}{field('Capacity W (1-16)', 'cap', { numeric: true, max: 2 })}</>}
        {pid === 'coin' && <>{field('Coins (up to 4)', 'coins', { wide: true })}{field('Amount (1-30)', 'amount', { numeric: true, max: 2 })}</>}
        {(pid === 'lcs' || pid === 'edit') && <>{field('s1 (1-8 chars)', 's1', { max: 8 })}{field('s2 (1-8 chars)', 's2', { max: 8 })}</>}
        <button type="button" onClick={() => setInputs({ ...inputs, [pid]: { ...blank, ...DEFAULTS[pid] } as Inputs })}>Lecture example</button>
      </div>
      {error && <p class="dp-table-visualizer-err" role="alert">{error} (showing the last valid input)</p>}

      <div class="dp-table-visualizer-tablewrap" tabIndex={0} role="region" aria-label="DP table (scrollable)">
        <table class="dp-table-visualizer-table">
          <thead>
            <tr>
              <th class="corner" scope="col">{B.corner}</th>
              {B.cols.map((c, k) => <th key={k} scope="col" class={st.cur && st.cur[1] === k ? 'is-hl' : ''}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {B.rows.map((rl, r) => (
              <tr key={r}>
                <th scope="row" class={st.cur && st.cur[0] === r ? 'is-hl' : ''}>{rl}</th>
                {B.cols.map((_, c) => {
                  const k = key(r, c);
                  const has = view.vals.has(k);
                  const isCur = !!st.cur && st.cur[0] === r && st.cur[1] === c;
                  const dep = depSet.has(k);
                  const win = depSet.get(k);
                  const cls = [
                    'cell',
                    has ? 'is-filled' : '',
                    isCur ? 'is-cur' : '',
                    dep ? (win ? 'is-win' : 'is-dep') : '',
                    pathSet.has(k) ? 'is-path' : '',
                    showAns && B.answer[0] === r && B.answer[1] === c ? 'is-answer' : '',
                  ].join(' ');
                  return (
                    <td key={c} class={cls}>
                      <span class="v">{has ? B.fmt(view.vals.get(k) as number) : ''}</span>
                      {dep && st.cur && <span class="arr" aria-hidden="true">{arrowFor([r, c], st.cur)}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div class="dp-table-visualizer-legend" aria-hidden="true">
        <span><i class="k-cur" />cell being computed</span>
        <span><i class="k-win" />dependency used</span>
        <span><i class="k-dep" />other candidate</span>
        <span><i class="k-path" />traceback path</span>
        <span>arrow = direction the value flows</span>
      </div>

      <div class="dp-table-visualizer-narration" aria-live="polite">
        <b>Step {fi + 1}/{count}{st.kind === 'trace' ? ' (traceback)' : st.kind === 'base' ? ' (base cases)' : st.kind === 'answer' ? ' (answer)' : ''}.</b> {st.text}
        {st.calc && <code class="calc">{st.calc}</code>}
      </div>

      {showAns && (
        <p class="dp-table-visualizer-result">
          {atEnd || st.kind === 'trace' || st.kind === 'answer' ? <>Result: <b>{atEnd ? B.result : `dp at the answer cell = ${B.fmt(view.vals.get(key(B.answer[0], B.answer[1])) as number)}`}</b></> : null}
        </p>
      )}

      <div class="dp-table-visualizer-grid">
        <div class="dp-table-visualizer-side">
          <div class="dp-table-visualizer-rec">
            <h4>Recurrence</h4>
            <pre>{B.recurrence.join('\n')}</pre>
            <p class="muted"><b>Fill order:</b> {B.fillOrder} {B.complexity}</p>
          </div>
        </div>
        <div>
          <pre class="dp-table-visualizer-code" aria-label="Java code">
            {B.code.map((l, k) => <div key={k} class={k === st.line ? 'is-line' : ''}>{l || ' '}</div>)}
          </pre>
          {B.codeNote && <p class="muted">{B.codeNote}</p>}
        </div>
      </div>

      <div class="dp-table-visualizer-controls" role="group" aria-label="Animation controls">
        <button type="button" onClick={prev} disabled={fi === 0} aria-label="Previous step">◀{T}</button>
        <button type="button" class="is-primary" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚ Pause' : `▶${T} Play`}</button>
        <button type="button" onClick={next} disabled={atEnd} aria-label="Next step">▶{T}</button>
        <button type="button" onClick={reset}>↺ Reset</button>
        <button type="button" onClick={() => { setPlaying(false); setI(count - 1); }} disabled={atEnd}>⏭{T} End</button>
        <label class="dp-table-visualizer-speed">
          Speed
          <select value={String(speed)} onChange={(e) => setSpeed(Number((e.currentTarget as HTMLSelectElement).value))}>
            <option value="0.5">0.5×</option>
            <option value="1">1×</option>
            <option value="2">2×</option>
            <option value="5">5×</option>
          </select>
        </label>
        <input class="dp-table-visualizer-scrub" type="range" min={0} max={count - 1} value={fi} aria-label="Step position"
          onInput={(e) => { setPlaying(false); setI(Number((e.currentTarget as HTMLInputElement).value)); }} />
      </div>
    </div>
  );
}
