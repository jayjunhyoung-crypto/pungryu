/* bot: plays the story from a new character with quest auto-travel and auto-hunt, stepping the clock fast.
   node bot.js [gameSeconds] [shotEverySeconds] */
const { open, newChar, W, D } = require('./lib');
const secs = +(process.argv[2] || 240), shotEvery = +(process.argv[3] || 30);
(async () => {
  const { browser, page, errs } = await open();
  await newChar(page);
  await D(page, () => { __dbg.FROZEN = true; });
  let t = 0, nextShot = 0, log = [];
  const t0 = Date.now();
  while (t < secs) {
    const st = await D(page, () => {
      const D = __dbg, S = D.S, G = D.G;
      const out = { map: G.map, lv: S.lv, hp: S.hp, mhp: D.ST.mhp, deaths: S.stat ? S.stat.deaths || 0 : 0, nav: D.NAV.q, auto: D.AUTO.on, win: D.WIN && D.WIN.name, kills: S.kills };
      if (D.P && D.P.dead) { D.revive(); out.revived = 1; }
      if (D.WIN && D.WIN.name === 'talk') {
        const nid = D.WIN.npc || (D.G.near && D.G.near.id);
        for (const q of D.QUESTS) if (D.qReady(q) && (!nid || q.end === nid)) { const r = D.qFinish(q); out.fin = (out.fin || []).concat(q.id + (r ? ':' + r : '')); }
        for (const q of D.QUESTS) if (D.qAvail(q) && (!nid || q.npc === nid) && (q.main || !q.rep)) { D.qAccept(q); out.acc = (out.acc || []).concat(q.id); }
        D.closeWin();
      } else if (D.WIN) D.closeWin();
      /* the 전직 choice: the bot takes the job given in the address, or the first one */
      if (D.S.lv >= 10 && D.curJob().tier === 0 && D.WIN == null && D.G.near && D.NPCS[D.G.near.id] && D.NPCS[D.G.near.id].mentor) { D.advanceTo(window.__botJob || D.JOBS_OF(D.NPCS[D.G.near.id].mentor)[0]); out.adv = D.S.job; }
      if (!D.NAV.q && !D.AUTO.fromQ) {
        const q = D.QUESTS.find(q => q.main && D.qOn(q) && D.questGoal(q));
        const nm = D.nextMain();
        if (q) { D.navToggle(q.id); out.navTo = q.id; }
        else if (nm && D.qAvail(nm)) { D.navToggle('_npc:' + nm.npc); out.navTo = 'npc:' + nm.npc; }
        else if (nm && D.S.lv < nm.lv) { D.navToggle('_hunt'); out.navTo = 'hunt'; }
      }
      if (!D.AUTO.on) D.setAuto(true, true);
      /* spend points the simple way */
      if (S.ap > 0 && D.apAdd) { try { D.apAdd(D.mainStat ? D.mainStat() : 'str', S.ap); } catch (e) {} }
      D.stepFrames(60, 1 / 60, true);
      return out;
    });
    t += 1;
    if (st.fin || st.acc || st.revived || st.adv) log.push(`[${t}s] ${st.map} lv${st.lv} ${st.fin ? 'fin ' + st.fin : ''} ${st.acc ? 'acc ' + st.acc : ''} ${st.navTo ? 'nav ' + st.navTo : ''} ${st.revived ? 'REVIVED' : ''} ${st.adv ? 'ADV ' + st.adv : ''}`);
    if (t >= nextShot) { nextShot += shotEvery; await page.screenshot({ path: `/tmp/bot_${String(t).padStart(4, '0')}.png` }); log.push(`[${t}s] shot ${st.map} lv${st.lv} hp ${Math.round(st.hp)}/${st.mhp} kills ${st.kills} nav ${st.nav}`); }
  }
  console.log(log.join('\n'));
  console.log('real seconds', Math.round((Date.now() - t0) / 1000));
  console.log('errs', errs.slice(0, 10));
  await browser.close();
})();
