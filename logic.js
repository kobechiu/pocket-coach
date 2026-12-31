(function (root) {
  const LVM = { low: 0.6, mid: 1, high: 1.4 };

  const fmtW = w => Number.isInteger(+w) ? String(+w) : String(+(+w).toFixed(2));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const LB = 2.20462;                       // 1 公斤＝2.20462 磅
  // 重量文字：內部一律用公斤，使用者把某個動作改用磅（e.lb 為 true）時顯示成磅
  const wTxt = (e, w) => e.lb ? `${Math.round(w * LB * 2) / 2} 磅` : `${fmtW(w)} kg`;

  function minW(e) {
    if (e.stack) return e.stack[0];
    return e.eq.includes('barbell') ? 20 : (e.inc || 2.5);
  }

  // 對齊到機器上真的有的重量：有配重片數字表 e.stack（公斤，由小到大）就取最接近的一格，否則對齊加重單位 e.inc
  function snapW(e, w) {
    if (e.stack) return e.stack.reduce((a, b) => Math.abs(b - w) < Math.abs(a - w) ? b : a);
    return e.inc ? +(Math.round(w / e.inc) * e.inc).toFixed(3) : w;
  }

  // 往上（d=1）或往下（d=-1）一格
  function stepW(e, w, d) {
    if (e.stack) {
      const near = d > 0 ? e.stack.filter(x => x > w + 1e-6)[0] : e.stack.filter(x => x < w - 1e-6).pop();
      return near == null ? e.stack[d > 0 ? e.stack.length - 1 : 0] : near;
    }
    // 自己填的重量比最輕的還輕（例如用較輕的槓）時，減重量不能反而變重
    const floor = w < minW(e) - 1e-6 ? Math.min(w, e.inc || 0) : minW(e);
    return +Math.max(floor, w + d * e.inc).toFixed(2);
  }

  // 性別係數 [上半身, 下半身]：Miller 等人 1993 發現女性上半身力量約為男性 52%、下半身約 66%。
  // 動作的中等起始重量 e.st 以男性為準；不想回答或沒填用男女中間值（比較保守）。
  const UPPER = ['chest', 'back', 'shoulders', 'biceps', 'triceps'];
  const SEXM = { m: [1, 1], f: [0.55, 0.7], na: [0.78, 0.85] };
  // 年齡係數：50 歲以後肌力每年約降 1.5–5%（Keller & Engelhardt 2014 整理），取保守的每年 1.5%。
  const AGEM = { a18: 1, a30: 1, a50: 0.9, a65: 0.75 };

  function whoM(e, who) {
    const p = who || {};
    const s = SEXM[p.sex] || SEXM.na;
    return s[UPPER.includes(e.m) ? 0 : 1] * (AGEM[p.age] || 1);
  }

  function startW(e, lvl, bodyWeight, who) {
    const bw = +(bodyWeight || 0);
    const sc = bw ? clamp(bw / 65, 0.8, 1.25) : 1;
    const raw = e.st * LVM[lvl] * sc * whoM(e, who);
    if (e.stack) return snapW(e, raw);
    const step = e.inc || 2.5;
    const w = Math.round(raw / step) * step;
    return +Math.max(minW(e), w).toFixed(2);
  }

  function rx(e, profile) {
    const p = profile || {};
    const g = p.goal;
    if (e.unit === 'sec') return { sets: 3, lo: 20, hi: 40, rest: 60 };
    if (g === 'str') {
      if (p.exp === 'none') return e.comp ? { sets: 3, lo: 6, hi: 8, rest: 120 } : { sets: 3, lo: 8, hi: 12, rest: 75 };
      return e.comp ? { sets: 4, lo: 4, hi: 6, rest: 180 } : { sets: 3, lo: 8, hi: 12, rest: 90 };
    }
    if (g === 'fat') return e.comp ? { sets: 3, lo: 12, hi: 15, rest: 60 } : { sets: 3, lo: 15, hi: 20, rest: 45 };
    if (g === 'health') return e.comp ? { sets: 3, lo: 10, hi: 12, rest: 75 } : { sets: 2, lo: 12, hi: 15, rest: 60 };
    return e.comp ? { sets: 3, lo: 8, hi: 12, rest: 90 } : { sets: 3, lo: 10, hi: 15, rest: 60 };
  }

  // RPE 換成三段感覺：6 以下還有很多餘力 → 太輕；10 已到極限 → 太重；7–9 是適合的強度
  const rpeFeel = n => n <= 6 ? 'light' : n >= 10 ? 'heavy' : 'ok';

  // 做完一組並回報感覺後，後面的組怎麼調：{w, reps（null 表示次數不變）, cls, txt}；剛好就回傳 null
  function afterSet(e, r, s) {
    const d = s.f === 'light' ? 1 : s.f === 'heavy' ? -1 : 0;
    if (!d) return null;
    const cls = d > 0 ? 'up' : 'down', feel = d > 0 ? '太輕' : '太重', n = +s.r || r.lo;
    if (e.unit === 'bw' || e.unit === 'sec') {
      const sec = e.unit === 'sec', reps = Math.max(sec ? 5 : 1, n + d * (sec ? 5 : 2));
      return { w: 0, reps, cls, why: `剛才那組${feel}`, txt: `剛才那組${feel}，接下來改成 ${reps} ${sec ? '秒' : '下'}。` };
    }
    const w0 = +s.w || minW(e);
    let w = stepW(e, w0, d);
    if (d < 0 && n <= r.lo - 3) w = stepW(e, w, -1);   // 離目標次數差 3 下以上，一次降兩格
    if (d > 0 ? w <= w0 : w >= w0) {                    // 已經是最輕或最重，改調次數
      const reps = d > 0 ? n + 2 : Math.min(n, Math.max(3, n - 2));
      return { w: w0, reps, cls, txt: d > 0
        ? `已經是最重的 ${wTxt(e, w0)}，接下來改做 ${reps} 下。`
        : reps < n ? `已經是最輕的 ${wTxt(e, w0)}，接下來改做 ${reps} 下；還是太重就換一個動作。`
        : `已經是最輕的 ${wTxt(e, w0)}，建議換一個比較輕鬆的動作。` };
    }
    return { w, reps: null, cls, why: `剛才那組${feel}`, txt: `剛才那組${feel}，接下來改成 ${wTxt(e, w)}。` };
  }

  // why 是短的理由，給動作卡片用（站在「今天要練」的角度：上次…）；txt 是完整的一句話，給訓練完成頁用（這次…，下次…）
  function suggest(e, r, lvl, last, bodyWeight, who) {
    const u = e.unit === 'sec' ? '秒' : '下';
    const bw = e.unit === 'bw' || e.unit === 'sec';
    if (!last) {
      if (bw) return { w: 0, reps: r.lo, cls: '', first: true, why: '第一次做，動作穩定最重要', txt: `第一次做：先做 ${r.lo} ${u}，動作穩定最重要。` };
      if (e.custom) return { w: null, reps: r.lo, cls: '', first: true, why: '第一次記錄，先填你用的重量', txt: '第一次記錄：先填你用的重量，之後會依每組的感覺建議。' };
      const w = startW(e, lvl, bodyWeight, who);
      const p = who || {};
      const by = [p.sex === 'm' || p.sex === 'f' ? '性別' : '', AGEM[p.age] ? '年齡' : ''].filter(Boolean).join('、');
      return { w, reps: r.lo, cls: '', first: true, why: '第一次做的估計值，每組會依感覺調整', txt: `第一次做：依你的力量${by ? '、' + by : ''}估算，建議從 ${wTxt(e, w)} 開始。每組做完告訴我們感覺，會自動調整。` };
    }
    const top = Math.max(...last.sets.map(s => s.r));
    const w0 = Math.max(...last.sets.map(s => s.w || 0));
    const w = snapW(e, w0);   // 對齊到機器上真的有的重量（換地點、換機器後的舊紀錄也會對齊）
    const fs = last.sets.map(s => s.f).filter(Boolean);
    const light = fs.filter(f => f === 'light').length;
    const heavy = fs.filter(f => f === 'heavy').length;
    const allTop = last.sets.length >= 2 && last.sets.every(s => s.r >= r.hi);

    if (bw) {
      if (heavy > fs.length / 2) return { w: 0, reps: Math.max(r.lo - 2, 3), cls: 'down', why: '上次覺得太吃力', txt: `這次覺得太吃力，下次先做 ${Math.max(r.lo - 2, 3)} ${u}。` };
      return { w: 0, reps: Math.min(top + 1, r.hi + 5), cls: allTop || light ? 'up' : '', why: `上次最多 ${top} ${u}`, txt: `這次最多 ${top} ${u}，下次試著多 1 ${u}。` };
    }
    if (heavy) {
      const hw = Math.min(...last.sets.filter(s => s.f === 'heavy').map(s => s.w || 0));   // 覺得太重的重量裡最輕的
      const every = last.sets.filter(s => (s.w || 0) >= hw).every(s => s.f === 'heavy');    // 這個重量以上每組都太重
      if (every || heavy > fs.length / 2) {
        // 太重之後有降下來做的，就用那個重量；沒有就從太重的重量往下一格
        const later = last.sets.slice(last.sets.map(s => s.f).lastIndexOf('heavy') + 1).filter(s => s.w && s.w < hw);
        const nw = later.length ? snapW(e, Math.max(...later.map(s => s.w))) : stepW(e, snapW(e, hw), -1);
        if (nw >= hw) {
          const reps = Math.max(3, r.lo - 2);
          return { w: nw, reps, cls: 'down', why: '上次太重，但這已經是最輕的；還是太重就換一個', txt: `這次覺得太重，但 ${wTxt(e, nw)} 已經是最輕的，下次先做 ${reps} 下；還是太重就換一個動作。` };
        }
        return { w: nw, reps: r.lo, cls: 'down', why: `上次 ${wTxt(e, hw)} 覺得太重`, txt: `這次 ${wTxt(e, hw)} 覺得太重，下次用 ${wTxt(e, nw)}，先把動作做穩。` };
      }
    }
    if (allTop || (fs.length && light > fs.length / 2)) {
      const nw = stepW(e, w, 1);
      return { w: nw, reps: r.lo, cls: 'up', why: allTop ? `上次每組都做到 ${r.hi} 下` : '上次覺得太輕', txt: `這次${allTop ? `每組都做到 ${r.hi} 下` : '多數組覺得太輕'}，下次加到 ${wTxt(e, nw)}。` };
    }
    return { w, reps: Math.min(r.hi, top), cls: '', why: `上次最多 ${top} 下，這次試著多 1 下`, txt: `下次維持 ${wTxt(e, w)}，每組試著多做 1 下（這次最多 ${top} 下）。` };
  }

  function recoveryStatus(hoursAgo) {
    return hoursAgo < 48 ? 'fresh' : hoursAgo < 72 ? 'mid' : 'ready';
  }

  // 該不該休息：pool 是今天輪到的部位，last 是各部位上次練的時間，至少要 need 個部位恢復才建議練。
  // 回傳可以再練的時間；不用休息就回傳 null。用 42 小時而不是 48，隔兩天在差不多時間來練才不會被擋
  const REST_H = 42;
  function restUntil(pool, last, now, need) {
    const at = pool.map(m => last[m] ? last[m] + REST_H * 36e5 : 0).sort((a, b) => a - b)[need - 1] || 0;
    return at > now ? at : null;
  }

  /* ───── 統計：history 是訓練紀錄，byId 是動作資料 ───── */
  // 這一天所屬那週的星期一 0 點
  function weekStart(t) {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    return d.getTime();
  }

  // 估計最大重量（1RM），Epley 公式；有 RPE 時把「還能再做幾下」加進次數。超過 12 下估不準，回傳 null
  function e1rm(w, reps, rpe) {
    const n = reps + (rpe ? 10 - rpe : 0);
    if (!w || n < 1 || n > 12) return null;
    return n === 1 ? w : w * (1 + n / 30);
  }

  // 最近 n 週，由舊到新：{t: 星期一, n: 次數, sets: 組數, vol: 總量 kg, ms: {部位: 組數}}
  function weekStats(history, byId, now, n) {
    const out = [], base = new Date(weekStart(now));
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(base);
      d.setDate(d.getDate() - 7 * i);
      out.push({ t: d.getTime(), n: 0, sets: 0, vol: 0, ms: {} });
    }
    for (const h of history) {
      const w = out.find(x => x.t === weekStart(h.t));
      if (!w) continue;
      w.n++;
      for (const en of h.entries) {
        const e = byId[en.id];
        for (const s of en.sets) {
          w.sets++;
          w.vol += (s.w || 0) * s.r;
          if (e) w.ms[e.m] = (w.ms[e.m] || 0) + 1;
        }
      }
    }
    return out;
  }

  // 兩組比較：先比重量，一樣重再比次數
  const better = (a, b) => !b || (a.w || 0) > (b.w || 0) || ((a.w || 0) === (b.w || 0) && a.r > b.r);
  const bestSet = sets => sets.reduce((b, s) => better(s, b) ? s : b, null);

  // 一個動作每次訓練的最重一組與估計 1RM，由舊到新
  function exSeries(history, id) {
    return [...history].sort((a, b) => a.t - b.t).flatMap(h => {
      const sets = h.entries.filter(en => en.id === id).flatMap(en => en.sets);
      if (!sets.length) return [];
      const b = bestSet(sets), e1 = Math.max(0, ...sets.map(s => e1rm(s.w, s.r, s.rpe) || 0));
      return [{ t: h.t, w: b.w || 0, r: b.r, e1: e1 || null }];
    });
  }

  // 每個動作的最佳紀錄 {id: {w, r, t}}；一樣好的話保留最早那次
  function prs(history) {
    const out = {};
    for (const h of [...history].sort((a, b) => a.t - b.t)) {
      for (const en of h.entries) {
        const b = bestSet(en.sets);
        if (b && better(b, out[en.id])) out[en.id] = { w: b.w || 0, r: b.r, t: h.t };
      }
    }
    return out;
  }

  // 一個動作（exSeries 的結果）最近一次和約 4 週前比；不到 4 週就和第一次比。bw 是只比次數或秒數的動作
  // k：first 只做過一次、w 重量不同（bw 是次數不同）、r 重量一樣但多做了幾下、same 一樣（同重量少做幾下也算）
  function change(ps, bw) {
    const now = ps[ps.length - 1];
    if (ps.length < 2) return { k: 'first', now };
    const old = [...ps].reverse().find(p => p !== now && now.t - p.t >= 26 * 864e5) || ps[0];
    if (bw) return { k: now.r === old.r ? 'same' : 'w', now, old };
    return { k: now.w !== old.w ? 'w' : now.r > old.r ? 'r' : 'same', now, old };
  }

  // 連續幾週有練；這週還沒練的話從上週往回數
  function weekStreak(history, now) {
    const has = new Set(history.map(h => weekStart(h.t))), d = new Date(weekStart(now));
    if (!has.has(d.getTime())) d.setDate(d.getDate() - 7);
    let n = 0;
    while (has.has(d.getTime())) { n++; d.setDate(d.getDate() - 7); }
    return n;
  }

  // 這次訓練刷新了哪些動作的紀錄；第一次做的不算
  function newPrs(history, rec) {
    const old = prs(history.filter(h => h.t < rec.t)), now = prs([rec]);
    return Object.keys(now).filter(id => old[id] && better(now[id], old[id]));
  }

  // 上次備份之後又練了幾次（at 沒有值代表從來沒備份過）
  const unsaved = (history, at) => history.filter(h => (h.end || h.t) > (at || 0)).length;

  const Logic = { unsaved, rx, minW, snapW, stepW, startW, whoM, suggest, rpeFeel, afterSet, recoveryStatus, REST_H, restUntil, weekStart, e1rm, weekStats, exSeries, change, weekStreak, prs, newPrs, wTxt, LB };
  if (typeof module !== 'undefined') module.exports = Logic; // 給 Node.js 測試用
  else root.Logic = Logic;                                   // 給瀏覽器用
})(this);