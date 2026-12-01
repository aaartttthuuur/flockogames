'use strict';

const VALUES = { A:14, K:13, Q:12, J:11, '10':10, '9':9, '8':8, '7':7, '6':6, '5':5, '4':4, '3':3, '2':2 };

function rankFive(cards) {
  const values = cards.map(c => VALUES[c.r]).sort((a,b) => b-a);
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  const groups = [...counts.entries()].sort((a,b) => b[1]-a[1] || b[0]-a[0]);
  const flush = cards.every(c => c.s === cards[0].s);
  const unique = [...new Set(values)];
  if (unique.includes(14)) unique.push(1);
  let straightHigh = 0;
  for (let i=0;i<=unique.length-5;i++) {
    if (unique[i]-unique[i+4] === 4) { straightHigh = unique[i]; break; }
  }
  if (flush && straightHigh) return [8, straightHigh];
  if (groups[0][1] === 4) return [7, groups[0][0], groups[1][0]];
  if (groups[0][1] === 3 && groups[1][1] === 2) return [6, groups[0][0], groups[1][0]];
  if (flush) return [5, ...values];
  if (straightHigh) return [4, straightHigh];
  if (groups[0][1] === 3) return [3, groups[0][0], ...groups.slice(1).map(g=>g[0]).sort((a,b)=>b-a)];
  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const pairs = [groups[0][0], groups[1][0]].sort((a,b)=>b-a);
    return [2, ...pairs, groups[2][0]];
  }
  if (groups[0][1] === 2) return [1, groups[0][0], ...groups.slice(1).map(g=>g[0]).sort((a,b)=>b-a)];
  return [0, ...values];
}

function compareRank(a,b) {
  for (let i=0;i<Math.max(a.length,b.length);i++) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

function combinations(cards, size=5) {
  const out=[];
  const pick=[];
  function walk(start) {
    if (pick.length===size) { out.push(pick.slice()); return; }
    for (let i=start;i<=cards.length-(size-pick.length);i++) {
      pick.push(cards[i]); walk(i+1); pick.pop();
    }
  }
  walk(0);
  return out;
}

function bestHand(cards) {
  if (!Array.isArray(cards) || cards.length < 5) throw new Error('Il faut au moins cinq cartes.');
  let best=null;
  for (const combo of combinations(cards)) {
    const rank=rankFive(combo);
    if (!best || compareRank(rank,best)>0) best=rank;
  }
  return best;
}

module.exports = { rankFive, compareRank, bestHand };
