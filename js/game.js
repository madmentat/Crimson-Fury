'use strict';
/* =========================================================================
 * Crimson Fury — Game: главный цикл, меню, логика боёв, связывание систем
 * ========================================================================= */

MK.Game = (function () {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  MK.Renderer.init(canvas);

  /* -------------------- состояние игры -------------------- */
  let gameState = 'menu'; // menu, secret, select, fight, finish, roundEnd, gameOver, keybind, settings
  let frameCount = 0;
  const ROUND_SECONDS = 99;
  let roundTimer = ROUND_SECONDS;
  let roundTimerFrame = 0;
  let round = 1;
  /* Смещение часов ритуала на число пройденных раундов: тела копятся весь
     матч. Фиксируется на старте раунда (initFight/resetFighters), а не
     берётся из live round — иначе на экране roundEnd число тел прыгало бы
     вперёд и откатывалось назад. */
  let ritualBase = 0;
  let p1Wins = 0, p2Wins = 0;
  let announceText = '';
  /* Итоговая плашка фаталити: появляется ПОСЛЕ сцены (roundEnd/
     gameOver) и объясняет, что только что произошло. */
  let fatalityCaption = null;
  let announceAlpha = 0;
  let announceTimer = 0;
  let finishState = null; // пост-нокаутная фаза Finish Him / Fatality
  let projectiles = [];   // летящие снаряды (оружие/суперы)
  let copies = [], plasmaWaves = [], obsidianRings = [];
  const judgementHalfWidth=40;
  const plasmaReach=420, plasmaSpeed=24;
  const faithStrike=Atk({name:'Молния веры',dmg:8,unblockable:true,hitstun:13,pushX:2,auxiliary:true,faithCounter:true});
  const copyStrike=Atk({name:'Удар мини-Бостона',dmg:4,hitstun:7,pushX:1,auxiliary:true});
  const circleCounter=Atk({name:'Ответ жертвенного круга',dmg:24,knockdown:true,
    isSuper:true,unblockable:true,pushX:9,hitstun:28,ability:'circleImpact'});
  const jaguarFatality={grip:14,pivot:37,impact:57,run:65,leap:88,bite:103,
    raise:151,sit:176,rope:185,wash:195,end:255};
  const jaguarBites=[106,117,129,141];
  const jaguarInspect={sniff:110,turn:146,sit:175,wash:188};
  const ravenFinishDuration=211;
  const ravenShocks=[88,101];
  const ravenFallTicks=35;
  let fallenRavens=null;
  /* Ягуар остаётся на арене после сцены фаталити: сидится у добычи
     до рестарта раунда или до конца матча (до выбора бойцов). */
  let jaguarRemains=null;
  const shieldRepel=Atk({name:'Круг щита',dmg:7,isSuper:true,unblockable:true,pushX:9,
    hitstun:14,auxiliary:true});
  let valkyrieRush=null;
  /* Секретный режим: включается кодом в главном меню и действует только
     до перезапуска страницы (нигде не сохраняется). */
  let simpleFinisher = false;
  let secretCode = [];
  let secretCodeLastFrame = -999;
  let prevGameState = 'menu';

  /* Приложение (Chrome --app) или браузер? В браузере кнопки «ВЫХОД» нет. */
  const IS_APP = (function () {
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
      if (navigator.standalone === true) return true;
      if (/crimsonfury/i.test(navigator.userAgent)) return true;
    } catch (e) { }
    return false;
  })();

  /* Состояние меню настроек */
  let settingsCursor = 0;

  /* -------------------- бойцы -------------------- */
  let player1 = null, player2 = null;
  const previousPositions = new Map();
  let selectedP1 = -1, selectedP2 = -1;
  let chosenLooks = [null,null];
  let menuCursor = 0;
  let menuPhase = 'p1'; // p1, p2
  /* Выбор бойцов в режиме 2P: два независимых курсора и блокировки.
     selectDual включается, если второй геймпад подключён на входе. */
  let selectDual = false;
  let selectCursorP1 = 0, selectCursorP2 = 1;
  let selectLockedP1 = false, selectLockedP2 = false;

  /* -------------------- режим -------------------- */
  let vsMode = 'ai'; // 'ai' | '2p'
  let aiDifficulty = 'normal';

  /* -------------------- арена (сцена) -------------------- */
  /* stageMode: 'auto' — арена меняется каждый бой; иначе конкретная
     сцена из scenes/catalog.js. stageIndex — индекс в каталоге. */
  let stageMode = 'auto';
  let stageIndex = 0;
  let stageList = [];
  let matchLoad = null;

  /* -------------------- комбо-трекинг -------------------- */
  let comboDisplay = { text: '', sub: '', alpha: 0, x: 0, y: 0, breaker: false };
  /* Счётчики успешных брейкеров, уже показанных игроку. */
  let seenBreakerP1 = 0, seenBreakerP2 = 0;

  /* -------------------- меню выбора арены -------------------- */
  let stageCursor = 0;

  /* -------------------- key binding menu -------------------- */
  let keybindMode = false;
  let keybindAction = null;
  let keybindCursor = 0;
  let keybindWaitRelease = false;
  const KEYBIND_ACTIONS = ['up', 'down', 'left', 'right', 'armHi', 'armLo', 'legHi', 'legLo',
    'rshift1', 'lshift1', 'lshift2', 'weapon', 'breaker', 'throwForward', 'throwOver', 'super'];
  const ACTION_NAMES = {
    'up': 'Вверх', 'down': 'Вниз', 'left': 'Влево', 'right': 'Вправо',
    'armHi': 'Прямой / ↓ апперкот (□ / I)', 'armLo': 'В корпус (✕ / K)',
    'legHi': 'Нога вверх (△ / O)', 'legLo': 'Лоу-кик / назад + подсечка (◯ / L)',
    'lshift1': 'Обратный удар (назад+R1 / U)', 'lshift2': 'Удар с разворота (Share / J)',
    'rshift1': 'Средний удар (R1 / P)',
    'weapon': 'Оружие: удерживать (L1 / ;)',
    'breaker': 'Комбо-брейкер (L1+R1 / R)',
    'throwForward': 'Бросок вперёд (R2 / Space)',
    'throwOver': 'Бросок через себя (L2 / V или ;+Space)',
    'super': 'Супер (L1+R1 / R3 / Enter)'
  };

  /* -------------------- выбор арены -------------------- */
  function refreshStageList() {
    if (!MK.Stages) return;
    /* Сначала синхронно (каталог уже встроен), затем асинхронно (fetch). */
    const sync = MK.Stages.list();
    if (sync && sync.length) {
      stageList = sync;
      if (stageIndex >= stageList.length) stageIndex = 0;
    }
    if (MK.Stages.loadCatalog) {
      MK.Stages.loadCatalog().then(function (arr) {
        if (!arr || !arr.length) return;
        stageList = arr;
        if (stageIndex >= stageList.length) stageIndex = 0;
      });
    }
  }

  function nextStage() {
    return stageMode === 'auto' ? (stageIndex + 1) % Math.max(1,stageList.length) : stageIndex;
  }

  function applyStage(index) {
    if (!MK.Stages) return;
    stageIndex = index;
    const scene = stageList[stageIndex] || null;
    MK.Stages.set(scene ? scene.scene_id : null);
    MK.Stages.resetTime();
  }

  function stageName() {
    const s = stageList[stageIndex];
    return s ? s.name : '';
  }

  /* -------------------- вспомогательные функции боя/меню -------------------- */
  function clearComboDisplay() {
    comboDisplay.text = '';
    comboDisplay.sub = '';
    comboDisplay.alpha = 0;
    comboDisplay.breaker = false;
  }

  function padBackPressed() {
    return !!(MK.Input.padPressed && MK.Input.padPressed.padBack);
  }

  /* Назад в меню: ◯ на DualSense. В приложении — Esc, в браузере — Backspace
     (Esc в браузере занят системой для выхода из полноэкранного режима). */
  function backRequested() {
    if (padBackPressed()) return true;
    return IS_APP ? MK.Input.isKeyDown('Escape') : MK.Input.isKeyDown('Backspace');
  }

  /* Меню общие для обоих геймпадов: любой пад может навигировать,
     подтверждать и отменять. Если оба нажали в одном кадре, приоритет
     у первого пада; если один нажал раньше — его edge обработается раньше. */
  function menuPressed() {
    const a = MK.Input.pressed.p1, b = MK.Input.pressed.p2;
    if (!b) return a;
    const out = {};
    for (const k in a) out[k] = !!(a[k] || b[k]);
    return out;
  }
  function menuDirection() {
    function dirOf(p) {
      if (!p) return 0;
      if (p.up || p.left) return -1;
      if (p.down || p.right) return 1;
      return 0;
    }
    return dirOf(MK.Input.pressed.p1) || dirOf(MK.Input.pressed.p2);
  }
  function menuBackRequested() {
    return backRequested() ||
      !!(MK.Input.padPressedP2 && MK.Input.padPressedP2.padBack);
  }

  function attackIdFor(attacker, atk) {
    const atks = attacker.char.attacks || {};
    for (const k in atks) if (atks[k] === atk) return k;
    const sups = attacker.char.supS || {};
    for (const k in sups) if (sups[k] && sups[k].atk === atk) return k;
    return null;
  }

  /* Именованное комбо засчитывается, если его последовательность
     совпадает с концом уже нанесённой серии. Это позволяет начинать
     серию с любого удара, а не только с первого кадра комбо. */
  function matchComboSuffix(attacker, seq) {
    const combos = attacker.char.combos || {};
    for (const key in combos) {
      const c = combos[key];
      if (!c.seq || c.seq.length > seq.length) continue;
      let ok = true;
      const offset = seq.length - c.seq.length;
      for (let i = 0; i < c.seq.length; i++) {
        if (seq[offset + i] !== c.seq[i]) { ok = false; break; }
      }
      if (ok) return { key: key, combo: c };
    }
    return null;
  }

  function hitsWord(n) {
    const m = n % 10, h = n % 100;
    if (m === 1 && h !== 11) return 'УДАР';
    if (m >= 2 && m <= 4 && (h < 12 || h > 14)) return 'УДАРА';
    return 'УДАРОВ';
  }

  function showBreaker(f) {
    comboDisplay.text = 'БРЕЙКЕР!';
    comboDisplay.sub = 'СТАМИНА -' + MK.BREAKER_COST;
    comboDisplay.alpha = 1.5;
    comboDisplay.x = MK.W / 2;
    comboDisplay.y = 115;
    comboDisplay.breaker = true;
  }

  /* -------------------- инициализация боя -------------------- */
  function matchVariants(ids, chosen=[], mode=vsMode) {
    const mirror = ids[0] === ids[1];
    const hasLooks = id => !!MK.Sprites?.appearance?.(id,1);
    const variants = [0, mirror ? 1 : 0];
    if (!mirror && (mode==='2p' || mode==='net') && hasLooks(ids[1])) variants[1]=1;
    for (let i=0; i<ids.length; i++) {
      if (hasLooks(ids[i]) && (chosen[i]===0 || chosen[i]===1)) variants[i]=chosen[i];
    }
    if (mirror && hasLooks(ids[0]) && (chosen[0]==null) !== (chosen[1]==null)) {
      const auto = chosen[0]==null ? 0 : 1;
      variants[auto] = 1-variants[1-auto];
    }
    return variants;
  }

  function selectFighters() {
    return selectDual ? [selectCursorP1,selectCursorP2] :
      menuPhase==='p1' ? [menuCursor,-1] : [selectedP1,menuCursor];
  }

  function selectVariants() {
    return matchVariants(selectFighters().map(index=>MK.CHARACTERS[index]?.id),chosenLooks);
  }

  function toggleLook(side) {
    const fighter=MK.CHARACTERS[selectFighters()[side]];
    if (!MK.Sprites?.appearance?.(fighter?.id,1)) return;
    chosenLooks[side]=1-selectVariants()[side];
    MK.Audio.ui();
  }

  function initFight(index, variants) {
    const c1 = MK.CHARACTERS[selectedP1];
    const c2 = MK.CHARACTERS[selectedP2];
    player1 = new Fighter(c1, 1, 'p1');
    player2 = new Fighter(c2, -1, 'p2');
    player1.variant = variants[0];
    player2.variant = variants[1];
    player1.x = 250;
    player2.x = MK.W - 250;
    roundTimer = ROUND_SECONDS;
    roundTimerFrame = 0;
    ritualBase = (round - 1) * ROUND_SECONDS;
    fallenRavens=null;
    jaguarRemains=null;
    MK.Effects.clear();
    clearProjectiles();
    clearComboDisplay();
    seenBreakerP1 = 0;
    seenBreakerP2 = 0;
    finishState = null;
    fatalityCaption = null;
    MK.AI.reset();
    MK.AI.setDifficulty(aiDifficulty);
    /* Новый бой — пол чист: лужи прошлого боя не переезжают сюда. */
    if (MK.BloodFX) MK.BloodFX.reset();
    applyStage(index);
    announceText = 'РАУНД ' + round;
    announceAlpha = 1.5;
    announceTimer = 90;
    MK.Sound?.round(round, p1Wins === 1 && p2Wins === 1);
  }

  function prepareFight(ids, onReady, signal, index=nextStage(), variants=matchVariants(ids)) {
    if (!MK.Sprites?.lazy) return Promise.resolve();
    return Promise.all([
      MK.Sprites.preload(ids,onReady,variants),
      MK.Stages.preload(stageList[index],onReady,signal)
    ]);
  }

  function enterFight(index, opts) {
    initFight(index,opts.variants);
    menuReturnState = null;
    if (opts.dist != null) debugPlace(opts.dist);
    if (opts.nicks) {
      player1.onlineNick=opts.nicks[0];
      player2.onlineNick=opts.nicks[1];
    }
    gameState='fight';
    if (opts.finish) debugForceFinish(opts);
  }

  function loadFight(opts={}, index=nextStage()) {
    matchLoad?.controller.abort();
    const fighters=[MK.CHARACTERS[selectedP1],MK.CHARACTERS[selectedP2]];
    const ids=fighters.map(ch=>ch.id), scene=stageList[index];
    const variants=matchVariants(ids,opts.looks ?? chosenLooks);
    opts={...opts,variants};
    if (!MK.Sprites?.lazy) {
      enterFight(index,opts);
      return;
    }
    const load=matchLoad={
      fighters,scene,index,opts,done:0,
      total:new Set(ids.map((id,i)=>MK.Sprites.assetKey(id,variants[i]))).size+MK.Stages.preloadCount(scene),
      start:performance.now(),controller:new AbortController()
    };
    gameState='versus';
    MK.Sprites.retain(ids);
    MK.Stages.retain(scene?.scene_id);
    prepareFight(ids,()=>{load.done++;},load.controller.signal,index,variants)
      .then(()=>{load.ready=true;})
      .catch(error=>{
        load.controller.abort();
        load.error=true;
        if(matchLoad===load)console.warn('Crimson Fury: ошибка загрузки боя',error);
      });
  }

  function updateVersus() {
    const load=matchLoad;
    if ((!load.opts.nicks || load.error) && (menuBackRequested() || MK.Input.padPressed?.padMenu)) {
      load.controller.abort();
      matchLoad=null;
      gameState=load.opts.nicks?'menu':'select';
      return;
    }
    const elapsed=performance.now()-load.start;
    if (!load.ready && elapsed>45000) {
      load.error=true;
      load.controller.abort();
    }
    if (load.error) {
      if (!load.opts.nicks && (menuPressed().armLo || menuPressed().throwForward))
        loadFight(load.opts,load.index);
      return;
    }
    if (load.ready && elapsed>=650) {
      enterFight(load.index,load.opts);
      MK.Stages.warm();
      matchLoad=null;
    }
  }

  function resetFighters() {
    previousPositions.clear();
    player1.spriteWinner = player2.spriteWinner = false;
    player1.reset(250);
    player2.reset(MK.W - 250);
    roundTimer = ROUND_SECONDS;
    roundTimerFrame = 0;
    ritualBase = (round - 1) * ROUND_SECONDS;
    fallenRavens=null;
    jaguarRemains=null;
    MK.Effects.clear();
    clearProjectiles();
    clearComboDisplay();
    seenBreakerP1 = 0;
    seenBreakerP2 = 0;
    finishState = null;
    fatalityCaption = null;
    MK.AI.reset();
    /* Кровавые пятна живут до конца раунда — на новом раунде пол чист. */
    if (MK.BloodFX) MK.BloodFX.reset();
  }

  /* -------------------- проверка попаданий -------------------- */
  /* Блок в стиле MK3: защитник должен УГАДАТЬ направление атаки.
     high — блок стоя (назад), low — блок присев (назад+вниз),
     mid — любой блок. В воздухе блок не работает.
     Бросок (throw) НЕ блокируется вообще: он всегда проходит сквозь блок —
     именно поэтому в MK3 бросок — ответ на пассивного защитника. */
  function isBlockCorrect(defender, atk) {
    if (!defender.blocking) return false;
    if (defender.airborne || defender.y < MK.GROUND) return false;
    if (defender.state === 'hitstun' || defender.state === 'knockdown' ||
        defender.state === 'throw' || defender.state === 'thrown') return false;
    if (atk.heightRange === 'high') return defender.blockHigh;
    if (atk.heightRange === 'low') return defender.blockLow;
    return true; // mid — любой блок
  }

  /* Общая часть попадания: ближний удар и летящий снаряд используют её. */
  function applyAttackHit(attacker, defender, atk, atkRect, attackId, fromProjectile, direction, contact) {
    if (defender.isDead || defender.invulnTimer > 0) return;
    if (defender.absorbFaith(attacker,!atk.faithCounter)) {
      if (!fromProjectile && !atk.auxiliary) attacker.hasHit = true;
      return;
    }
    if (atk.ability!=='circleImpact' && defender.armCircleCounter(attacker)) {
      if (!fromProjectile && !atk.auxiliary) attacker.hasHit=true;
      return;
    }
    const sourceX=fromProjectile ? defender.x-direction*defender.char.bodyW : attacker.x;
    if (defender.shieldGuards(sourceX)) {
      if (!fromProjectile && !atk.auxiliary) attacker.hasHit=true;
      MK.Effects.addHitSpark(defender.x+defender.superCast.direction*36,defender.y-69);
      MK.Audio.block();
      return;
    }
    const defRect = defender.bodyRect();

    /* Комбо-серия теперь ведётся и через блок: серия определяется окном
       comboTimer атакующего, а не hitstun защитника. Это позволяет
       распознать финальный удар полностью заблокированной связки —
       он пробивает блок. Финальный удар комбо усилен (bonusDmg). */
    const inComboWindow = attacker.comboTimer > 0 && (attacker.comboSeq || []).length > 0;
    let seq = inComboWindow ? (attacker.comboSeq || []).slice() : [];
    let matched = null;
    if (attackId) {
      seq.push(attackId);
      matched = matchComboSuffix(attacker, seq);
    }
    const appliedMap = inComboWindow ? (attacker.comboApplied || {}) : {};
    const already = !!(matched && appliedMap[matched.key]);
    const bonus = (matched && !already) ? (matched.combo.bonusDmg || 0) : 0;
    const blocked = !atk.unblockable && isBlockCorrect(defender, atk);
    if (blocked && atk.spear && attacker.isWeighed() && !atk.guardChip) atk={...atk,guardChip:5};
    const guardBreak = !!(matched && !already) || !!atk.guardCrush || !!atk.guardChip;
    const hitX = contact?.x ?? (atkRect.x + atkRect.w / 2 + defRect.x + defRect.w / 2) / 2;
    const hitY = contact?.y ?? ((atk.facePunch || atk.bodyPunch || atk.legContact)
      ? atkRect.y + atkRect.h / 2 : (defRect.y + defRect.h / 2 + atkRect.y + atkRect.h / 2) / 2);
    if (atk.auxiliary) {
      defender.takeHit(atk,attacker,blocked);
      MK.Effects.addHitSpark(hitX,hitY);
      return;
    }
    if (atk.airRush && !blocked) {
      startValkyrieRush(attacker,defender,atk,hitX,hitY);
      return;
    }

    /* Обычный блок (не финальный удар комбо): кропалика + blockstun.
       Серия через блок продолжается (окно сохраняется), но без бонуса. */
    if (blocked && !guardBreak) {
      defender.takeHit(atk, attacker, true);
      if (!fromProjectile) attacker.hasHit = true;
      attacker.punchChain = 0; // блок рвёт серию прямых
      attacker.addMeter(7);
      MK.Effects.addHitSpark(hitX, hitY);
      MK.Effects.shake(2);
      if (!inComboWindow) {
        attacker.comboCount = 0;
        attacker.comboList = [];
        attacker.comboSeq = [];
        attacker.comboApplied = {};
        attacker.comboName = '';
      }
      if (!attacker.comboApplied) attacker.comboApplied = {};
      if (attackId) {
        attacker.comboSeq = seq;
        attacker.comboCount = seq.length;
      } else {
        attacker.comboCount++;
      }
      attacker.comboTimer = 90;
      attacker.comboList.push(atk.name);
      return;
    }

    /* Попадание: не заблокировано ИЛИ пробитие блока финальным ударом
       комбо. Для пробития урон уменьшен (кропалика + 40%), см. takeHit. */
    const chip = atk.chipDmg > 0
      ? atk.chipDmg
      : (atk.isSuper ? MK.CHIP_DAMAGE_SUPER : MK.CHIP_DAMAGE);
    const totalDmg = blocked && atk.guardChip ? atk.guardChip :
      atk.healthPct && !blocked ? Math.round(defender.maxHealth*atk.healthPct*attacker.damageFactor(atk)) : Math.round(((blocked && guardBreak)
      ? chip + (atk.dmg + bonus) * MK.GUARD_BREAK_RATIO
      : (atk.dmg + bonus) * MK.damageScale(attacker.mass)) * MK.DAMAGE_SCALE*attacker.damageFactor(atk));

    defender.takeHit(atk, attacker, blocked, bonus, guardBreak);
    if (!fromProjectile) attacker.hasHit = true;
    /* Шкала супера копится быстрее: дешёвый супер (50) собирается за ~3-4
       чистых попадания — к трети первого раунда приём уже готов. */
    attacker.addMeter(atk.isSuper ? 20 : 16);
    defender.addMeter(9);

    if (defender.char.oil) {
      MK.Effects.addOilSpray(hitX, hitY, direction || attacker.facing, totalDmg > 12 ? 12 : 6, totalDmg / 15);
    } else {
      MK.Effects.addBloodSpray(hitX, hitY, direction || attacker.facing, totalDmg > 12 ? 12 : 6, totalDmg / 15);
    }
    /* Сигрюн бьёт размашисто: к обычному спрею — дополнительный фонтан,
       на тяжёлых ударах сгустки. Кровищи валькирии поверх общего спрея. */
    if (attacker.char.id === 'sigrun' && !defender.char.oil) {
      MK.Effects.addBloodSpray(hitX, hitY, direction || attacker.facing, totalDmg > 12 ? 8 : 4, totalDmg / 12);
      if (totalDmg > 14) MK.Effects.addGore(hitX, hitY, 6);
    }
    MK.Effects.addHitSpark(hitX, hitY);
    MK.Effects.shake(totalDmg > 15 ? 6 : 3);

    /*Oil overlay: у робота — чёрные потёки + искры, у остальных — красные. */
    defender.addBlood(totalDmg / 100);
    if (MK.BloodFX) MK.BloodFX.hit(defender, totalDmg, hitX, hitY);
    if (defender.char.oil) MK.Effects.addRobotSparks(hitX, hitY, totalDmg > 15 ? 8 : 4);

    // комбо-трекинг
    if (!inComboWindow) {
      attacker.comboCount = 0;
      attacker.comboList = [];
      attacker.comboSeq = [];
      attacker.comboApplied = {};
      attacker.comboName = '';
      attacker.punchChain = 0;
    }
    if (!attacker.comboApplied) attacker.comboApplied = {};
    if (attackId) {
      attacker.comboSeq = seq;
      attacker.comboCount = seq.length;
      if (matched && !already) {
        attacker.comboApplied[matched.key] = true;
        attacker.comboName = matched.combo.name;
      }
    } else {
      attacker.comboCount++;
    }
    attacker.comboTimer = 90;
    attacker.comboList.push(atk.name);

    /* Замок комбо: пока серия продолжается, hitstun защитника продлевается,
       чтобы он не шевельнулся между хитами. Выход — только комбо-брейкер. */
    if (inComboWindow && defender.state === 'hitstun') {
      defender.stateTimer = Math.max(defender.stateTimer || 0, MK.COMBO_LOCK_MIN);
      /* Комбо-лок: цель не уезжает откатом между хитами — длинные
         связки достают следующему удару. */
      defender.vx *= 0.35;
    }

    /* MK3 high punch trick: четыре стоячих прямых подряд складываются
       в серию, затем цель отлетает в stumble-отбросе, а пятый прямой
       на короткий миг блокируется. Блок/присед — контрмера. */
    if (atk.facePunch || atk.bodyPunch) {
      attacker.punchChain = (inComboWindow ? (attacker.punchChain || 0) : 0) + 1;
      if (attacker.punchChain >= 4) {
        defender.vx *= 2.6;
        defender.stateTimer = Math.max(defender.stateTimer || 0, 18);
        if (defender.hitBy) defender.hitBy.stumble = true;
        attacker.punchLock = 16;
        attacker.punchChain = 0;
        attacker.attackBuffer = null;
        attacker.attackBufferTimer = 0;
      }
    } else {
      attacker.punchChain = 0;
    }

    if (attacker.comboCount >= 2 || (matched && !already)) {
      comboDisplay.breaker = false;
      if (attacker.comboName) {
        comboDisplay.text = attacker.comboName.toUpperCase();
        comboDisplay.sub = attacker.comboCount + ' ' + hitsWord(attacker.comboCount);
      } else {
        comboDisplay.text = attacker.comboCount + ' ' + hitsWord(attacker.comboCount) + '!';
        comboDisplay.sub = '';
      }
      comboDisplay.alpha = 1.5;
      comboDisplay.x = MK.W / 2;
      comboDisplay.y = 115;
    }

  }

  // Clip the weapon's line against the target, with room for blade thickness.
  function weaponContact(edge,body) {
    const {ax,ay,bx,by,radius}=edge;
    let first=0,last=1;
    for (const [origin,delta,min,max] of [[ax,bx-ax,body.x,body.x+body.w],
      [ay,by-ay,body.y,body.y+body.h]]) {
      if (Math.abs(delta)<1e-6) {
        if (origin<min-radius || origin>max+radius) return null;
        continue;
      }
      const a=(min-radius-origin)/delta,b=(max+radius-origin)/delta;
      first=Math.max(first,Math.min(a,b));
      last=Math.min(last,Math.max(a,b));
      if(first>last) return null;
    }
    return {
      x:MK.clamp(MK.lerp(ax,bx,first),body.x,body.x+body.w),
      y:MK.clamp(MK.lerp(ay,by,first),body.y,body.y+body.h)
    };
  }

  /* Ближний удар: проверяет активную фазу и контакт с телом цели. */
  function checkHits(attacker, defender) {
    if ((attacker.state !== 'attack' && attacker.state !== 'super') || !attacker.currentAttack) return;
    if (attacker.hasHit) return;
    if (defender.isDead || defender.invulnTimer > 0 || defender.state === 'breaker') return;

    const atk = attacker.currentAttack;
    if (atk.projectile || atk.ability || attacker.aerialPose || defender.aerialPose ||
        (atk.avoidCrouch && MK.isCrouching(defender))) return;
    const atkFrame = attacker.attackFrame;
    if (atkFrame < atk.startup || atkFrame >= atk.startup + atk.active) return;
    const atkRect = attacker.attackRect();
    if (!atkRect) return;
    const body=defender.bodyRect();
    if (!MK.overlap(atkRect,body)) return;
    const contact=atkRect.edge ? weaponContact(atkRect.edge,body) : null;
    if (atkRect.edge && !contact) return;
    applyAttackHit(attacker, defender, atk, atkRect, attackIdFor(attacker, atk), false, attacker.facing, contact);
  }

  function clearProjectiles() {
    projectiles = [];
    copies = [];
    plasmaWaves = [];
    obsidianRings = [];
    valkyrieRush=null;
  }

  function specialHit(owner,target,atk,x,y) {
    applyAttackHit(owner,target,atk,{x,y,w:1,h:1},null,true,Math.sign(target.x-owner.x)||owner.facing,{x,y});
  }

  function startSuperEffect(owner, target) {
    if (owner.state!=='super') return;
    const atk=owner.currentAttack, cast=owner.superCast;
    if (!atk || !cast || owner.aerialPose) return;
    if (atk.airRush && !owner.hasHit && !cast.fired && owner.attackFrame>=atk.startup+atk.active) {
      cast.fired=true;
      const x=MK.clamp(owner.x+owner.facing*38,MK.STAGE_LEFT,MK.STAGE_RIGHT);
      owner.spearRecall={age:0,due:90,x,y:MK.GROUND-4,fixed:true};
      return;
    }
    if (atk.ability==='shieldCircle' && owner.shieldGuards(target.x) && !cast.touched &&
        Math.abs(target.x-owner.x)<77 && target.y>MK.GROUND-85) {
      cast.touched=true;
      specialHit(owner,target,shieldRepel,target.x,target.y-target.char.bodyH*.50);
      return;
    }
    if (!cast || !atk.ability || atk.ability==='faith') return;
    if (atk.ability==='obsidianCircle') {
      if (cast.fired || owner.attackFrame<atk.startup) return;
      if (owner.attackFrame===atk.startup) {
        obsidianRings.push({x:owner.x,radius:atk.counterRadius,age:0});
      }
      const victim=cast.counterTarget || target;
      const inRing=Math.abs(victim.x-owner.x)<=atk.counterRadius && victim.y>=MK.GROUND-atk.counterHeight;
      if (!cast.counterTarget && owner.attackFrame<atk.startup+atk.active && !(victim.airborne && inRing)) return;
      cast.fired=true;
      if (inRing) {
        const hit=cast.counterTarget ? circleCounter : atk;
        specialHit(owner,victim,hit,victim.x,victim.y-victim.char.bodyH*.50);
      }
      return;
    }
    if (atk.ability==='judgement' && cast.targetX==null) cast.targetX=target.x;
    if (cast.fired || owner.attackFrame<atk.startup) return;
    cast.fired=true;
    if (atk.ability==='judgement') {
      const x=cast.targetX;
      MK.Effects.addLightning(x,-8,x,MK.GROUND,'judgement');
      MK.Effects.shake(12);
      if (Math.abs(target.x-x)<judgementHalfWidth+target.char.bodyW*.5) {
        specialHit(owner,target,atk,x,target.y-target.char.bodyH*.76);
      }
    } else if (atk.ability==='copy') {
      const hit=Math.max(1,Math.round(owner.char.attacks.LP.dmg*MK.DAMAGE_SCALE));
      copies=copies.filter(bot=>bot.owner!==owner);
      copies.push({owner,target,x:MK.clamp(owner.x-owner.facing*45,MK.STAGE_LEFT,MK.STAGE_RIGHT),
        facing:owner.facing,life:360,age:0,rest:16,windup:0,pose:'ready',next:'shock',
        shock:Atk({name:'Разряд мини-Бостона',fixedDamage:hit*.08,shockFrames:120,auxiliary:true})});
    } else if (atk.ability==='overload') {
      owner.overheatTimer=150;
      plasmaWaves.push({owner,target,atk,x:owner.x,radius:0,resolved:false});
      MK.Effects.shake(9);
    }
  }

  function updateWeighing(owner,target,previousX) {
    const rule=owner.char.weighing;
    if (!rule) return;
    const defensive=['shieldCircle','faith','obsidianCircle'];
    const action=target.state==='attack' || target.state==='throw' ||
      (target.state==='super' && !defensive.includes(target.currentAttack?.ability));
    const retreat=(target.x-previousX)*Math.sign(target.x-owner.x)>.35 &&
      ['walk','run','jump'].includes(target.state);
    const gain=action?-3.2:target.blocking || retreat ? 1.15 : -.08;
    owner.weighed=MK.clamp(owner.weighed+gain,0,rule.limit);
  }

  function updateSpearRecall(owner) {
    const recall=owner.spearRecall;
    if (!recall) return;
    recall.age++;
    if (!recall.fixed && recall.age===recall.due-22) {
      recall.fromX=recall.x;
      recall.fromY=recall.y;
      recall.toX=owner.x+owner.facing*18;
      recall.toY=owner.y-68;
      for (let i=projectiles.length-1;i>=0;i--) {
        if (projectiles[i].owner===owner && projectiles[i].atk.recall) projectiles.splice(i,1);
      }
      recall.flying=false;
    }
    if (!recall.fixed && recall.fromX!==undefined && recall.age<=recall.due) {
      const t=MK.clamp((recall.age-recall.due+22)/22,0,1);
      recall.x=MK.lerp(recall.fromX,recall.toX,t);
      recall.y=MK.lerp(recall.fromY,recall.toY,t)-32*Math.sin(Math.PI*t);
    }
    if (recall.age<recall.due) return;
    const free=!owner.airborne && ['idle','walk','run','crouch'].includes(owner.state);
    if (recall.fixed || recall.age>=recall.due+34 || (free && Math.abs(recall.x-owner.x)<43)) {
      owner.spearRecall=null;
      owner.spearCatch=12;
      MK.Effects.addHitSpark(owner.x+owner.facing*17,owner.y-69);
      return;
    }
    recall.y=Math.min(MK.GROUND-4,recall.y+6);
  }

  function startValkyrieRush(owner,target,atk,x,y) {
    owner.hasHit=true;
    owner.vx=owner.vy=target.vx=target.vy=0;
    target.state='finisher';
    target.currentAttack=null;
    target.clearCombo();
    target.blocking=false;
    target.aerialPose='rise';
    owner.aerialPose='apex';
    owner.addMeter(20);
    target.addMeter(9);
    const dir=owner.superCast.direction;
    const origin=MK.clamp(owner.x,MK.STAGE_LEFT+79,MK.STAGE_RIGHT-79);
    valkyrieRush={owner,target,dir,origin,initialY:target.y,age:0,
      remaining:Math.round(target.maxHealth*atk.healthPct*owner.damageFactor(atk))};
    MK.Effects.addHitSpark(x,y);
    MK.Effects.shake(6);
    MK.Audio.hit(true);
  }

  function updateValkyrieRush() {
    if (!valkyrieRush) return;
    const rush=valkyrieRush, {owner,target,dir,origin,initialY}=rush;
    const t=++rush.age;
    owner.x=origin;
    target.x=origin+dir*(t<42?59:71);
    const lift=148*Math.min(1,t/13)*Math.min(1,(54-t)/12);
    owner.y=MK.GROUND-lift*.69;
    target.y=MK.lerp(initialY,MK.GROUND,Math.min(1,t/12))-lift;
    owner.airborne=target.airborne=true;
    owner.aerialPose=t<12?'apex':t<41?(t%10<6?'air_spear':'apex'):'slam';
    target.aerialPose=t<12?'rise':t<42?'hit_face':'fall_back';
    const x=target.x-dir*10,y=target.y-target.char.bodyH*.58;
    if ([14,24,34].includes(t)) {
      const amount=Math.max(0,Math.min(target.health-1,Math.round(rush.remaining/(t===14?5:t===24?4:3))));
      target.receiveDamage(amount,owner);
      rush.remaining-=amount;
      target.flashTimer=5;
      MK.Effects.addHitSpark(x,y);
      MK.Audio.hit(false);
    }
    if (t===54) {
      owner.aerialPose=target.aerialPose=null;
      owner.airborne=target.airborne=false;
      owner.stateTimer=24;
      target.takeHit(Atk({name:'Выбор Валькирии',exactDamage:rush.remaining,
        hitstun:30,pushX:7,knockdown:true,isSuper:true}),owner,false);
      MK.Effects.addHitSpark(x,MK.GROUND-12);
      MK.Effects.shake(9);
      valkyrieRush=null;
    }
  }

  function updateCopies() {
    copies=copies.filter(bot=>--bot.life>0 && !bot.owner.isDead && !bot.target.isDead);
    for (const bot of copies) {
      const target=bot.target;
      const dx=target.x-bot.x, range=Math.abs(dx);
      bot.facing=Math.sign(dx)||bot.facing;
      bot.age++;
      if (bot.windup>0) {
        bot.windup--;
        if (bot.windup!==0) continue;
        const shot=bot.next==='shock';
        bot.pose=shot?'blast':'cross';
        bot.rest=shot?45:37;
        bot.next=shot?'punch':'shock';
        if (range>(shot?170:54) || (!shot && target.y<MK.GROUND-35)) continue;
        const y=target.y-target.char.bodyH*.48;
        if (shot) MK.Effects.addLightning(bot.x+bot.facing*28,MK.GROUND-51,target.x,y,'arc');
        specialHit(bot.owner,target,shot?bot.shock:copyStrike,target.x,y);
        continue;
      }
      if (bot.rest>0) bot.rest--;
      if (bot.rest===0 && (bot.next==='shock'?range<142:range<45)) {
        bot.windup=bot.next==='shock'?9:5;
        bot.pose=bot.next==='shock'?'charge':'windup';
      } else if (bot.rest<31 && range>38) {
        bot.x=MK.clamp(bot.x+bot.facing*Math.min(5.4,range-38),MK.STAGE_LEFT,MK.STAGE_RIGHT);
        bot.pose=Math.floor(bot.age/4)%2?'run_1':'run_2';
      } else if (bot.rest<31) bot.pose='idle';
    }
  }

  function updatePlasmaWaves() {
    for (const wave of plasmaWaves) {
      const prev=wave.radius;
      wave.radius+=plasmaSpeed;
      const target=wave.target, distance=Math.abs(target.x-wave.x), half=target.char.bodyW*.5;
      if (!wave.resolved && distance-half<=Math.min(wave.radius,plasmaReach) && distance+half>=prev) {
        wave.resolved=true;
        if (target.y>=MK.GROUND-75) specialHit(wave.owner,target,wave.atk,target.x,target.y-46);
      }
    }
    plasmaWaves=plasmaWaves.filter(wave=>wave.radius<=plasmaReach+plasmaSpeed);
  }

  function resolveFaithCounters() {
    for (const owner of [player1,player2]) {
      const target=owner.faithCounter;
      owner.faithCounter=null;
      if (!target || target.isDead) continue;
      MK.Effects.addLightning(target.x-17,-8,target.x,target.y-target.char.bodyH*.77,'faith');
      specialHit(owner,target,faithStrike,target.x,target.y-target.char.bodyH*.77);
    }
  }

  function drawSuperField(camera, positions) {
    ctx.save();
    for (const [i,f] of [player1,player2].entries()) {
      if (f.state==='attack' && f.currentAttack?.glide) {
        const {x,y}=positions[i];
        const tail=f.currentAttack.startup+f.currentAttack.active+9;
        const fade=MK.clamp(Math.min(f.attackFrame/6,(tail-f.attackFrame)/8),0,1);
        if (fade>0) {
          ctx.globalAlpha=fade;
          const light=ctx.createRadialGradient(x-f.facing*11,y-34,2,x-f.facing*11,y-34,82);
          light.addColorStop(0,'rgba(136,220,255,.35)');
          light.addColorStop(.55,'rgba(99,184,235,.16)');
          light.addColorStop(1,'rgba(83,156,215,0)');
          ctx.fillStyle=light;
          ctx.fillRect(x-95,y-116,190,133);
          ctx.fillStyle='rgba(153,227,255,.24)';
          ctx.beginPath();
          ctx.ellipse(x-f.facing*26,y+1,60,8,0,0,Math.PI*2);
          ctx.fill();
          ctx.globalAlpha=1;
        }
      }
      const cast=f.state==='super' && f.superCast;
      if (cast && f.currentAttack.ability==='judgement' && !cast.fired && cast.targetX!=null) {
        const x=cast.targetX, charge=f.attackFrame/f.currentAttack.startup;
        ctx.fillStyle='rgba(12,9,25,'+(.18+charge*.47)+')';
        ctx.fillRect(camera,0,MK.W,MK.H);
        const column=ctx.createLinearGradient(x,0,x,MK.GROUND);
        column.addColorStop(0,'rgba(255,215,147,.02)');
        column.addColorStop(1,'rgba(255,194,88,'+(.10+charge*.28)+')');
        ctx.fillStyle=column;
        ctx.fillRect(x-judgementHalfWidth,0,judgementHalfWidth*2,MK.GROUND);
        ctx.beginPath();
        ctx.ellipse(x,MK.GROUND,judgementHalfWidth,9,0,0,Math.PI*2);
        ctx.strokeStyle='#ffcb70';ctx.lineWidth=2;ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(x,MK.GROUND,8+27*charge,2+5*charge,0,0,Math.PI*2);
        ctx.strokeStyle='#fff4c4';ctx.lineWidth=1;ctx.stroke();
      }

      if (f.faithTimer>0) {
        const {x,y}=positions[i];
        const alpha=Math.min(1,f.faithTimer/15,(153-f.faithTimer)/10);
        ctx.globalAlpha=alpha;
        const glow=ctx.createRadialGradient(x,y-14,4,x,y-14,69);
        glow.addColorStop(0,'rgba(255,204,82,.48)');
        glow.addColorStop(1,'rgba(255,106,14,0)');
        ctx.fillStyle=glow;
        ctx.fillRect(x-69,y-83,138,138);
        ctx.beginPath();
        ctx.ellipse(x,y,47,10,0,0,Math.PI*2);
        ctx.strokeStyle='#ffba61';ctx.lineWidth=1.5;ctx.stroke();
        ctx.globalAlpha=1;
      }
    }

    for (const bot of copies) {
      ctx.globalAlpha=Math.min(1,bot.life/18,bot.age/8);
      ctx.fillStyle='rgba(8,27,23,.64)';
      ctx.beginPath();
      ctx.ellipse(bot.x,MK.GROUND+1,19,4,0,0,Math.PI*2);
      ctx.fill();
      MK.Sprites.drawPart(ctx,'robot',bot.pose,bot.x,MK.GROUND,0,72,bot.facing,2);
    }
    ctx.restore();
    drawObsidianRings(false);
  }

  function drawObsidianRings(front) {
    ctx.save();
    for (const ring of obsidianRings) {
      const decay=Math.min(1,ring.age/4,(25-ring.age)/10);
      ctx.globalAlpha=decay;
      ctx.beginPath();
      ctx.ellipse(ring.x,MK.GROUND,ring.radius,16,0,front?0:Math.PI,front?Math.PI:Math.PI*2);
      ctx.strokeStyle='rgba(236,161,96,.8)';ctx.lineWidth=2;ctx.stroke();
      for (let i=front?0:7;i<(front?7:14);i++) {
        const a=i/14*Math.PI*2;
        const x=ring.x+Math.cos(a)*ring.radius*.95, y=MK.GROUND+Math.sin(a)*16;
        const h=(39+(i*19)%85)*decay;
        const tip=x+Math.cos(a)*16, edge=x+2+Math.cos(a)*6;
        ctx.beginPath();
        ctx.moveTo(x-13,y);ctx.lineTo(x-9,y-h*.46);ctx.lineTo(tip,y-h);
        ctx.lineTo(x+12,y-4);ctx.closePath();
        ctx.fillStyle='#1f1b30';ctx.fill();
        ctx.beginPath();
        ctx.moveTo(tip,y-h);ctx.lineTo(edge,y-h*.41);ctx.lineTo(x+3,y-1);
        ctx.lineTo(x+12,y-4);ctx.closePath();
        ctx.fillStyle=i%2?'#584b62':'#655267';ctx.fill();
        ctx.beginPath();
        ctx.moveTo(tip,y-h);ctx.lineTo(x-9,y-h*.46);ctx.lineTo(x-13,y);
        ctx.strokeStyle='#a18ba0';ctx.lineWidth=1.3;ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawSuperFront(positions, subtick) {
    drawObsidianRings(true);
    ctx.save();
    for (const wave of plasmaWaves) {
      const radius=Math.min(wave.radius,plasmaReach);
      ctx.globalAlpha=Math.max(0,1-wave.radius/520);
      ctx.beginPath();
      ctx.ellipse(wave.x,MK.GROUND-4,radius,Math.min(22,radius*.19),0,0,Math.PI*2);
      ctx.strokeStyle='#4982ff';ctx.lineWidth=17;ctx.stroke();
      ctx.strokeStyle='#7ce9ff';ctx.lineWidth=8;ctx.stroke();
      ctx.strokeStyle='#e1ffff';ctx.lineWidth=2;ctx.stroke();
      ctx.globalAlpha=1;
    }

    for (const [j,f] of [player1,player2].entries()) {
      const {x:bodyX,y:bodyY}=positions[j];
      if (f.faithTimer>0) {
        const fade=Math.min(1,f.faithTimer/15,(153-f.faithTimer)/12);
        for (let i=0;i<8;i++) {
          const phase=(frameCount+subtick+i*9)%41/41;
          const x=bodyX+(i-3.5)*12;
          const height=42+Math.abs(i-3.5)*12;
          const y=bodyY-(5+27*phase), h=height*Math.sin(Math.PI*phase)+5;
          ctx.globalAlpha=fade*(1-phase)*.75;
          ctx.fillStyle=i%2?'#ff8b38':'#ffd66e';
          ctx.beginPath();
          ctx.moveTo(x-5,y);
          ctx.quadraticCurveTo(x-9,y-h*.45,x+6*Math.sin(i+phase*6),y-h);
          ctx.quadraticCurveTo(x+2,y-h*.52,x+5,y);
          ctx.fill();
        }
        ctx.globalAlpha=1;
      }

      const atk=f.state==='super' && f.currentAttack;
      if (atk?.spearArc && f.attackFrame>=atk.startup && f.attackFrame<atk.startup+atk.active) {
        ctx.save();
        ctx.translate(bodyX,bodyY-87);
        ctx.scale(f.facing,1);
        ctx.globalAlpha=.78-(f.attackFrame-atk.startup)*.09;
        ctx.beginPath();
        ctx.ellipse(76,0,66,19,-.12,-.45,Math.PI*.83);
        ctx.strokeStyle='#8fd5ea';ctx.lineWidth=5;ctx.stroke();
        ctx.strokeStyle='#e2f5fd';ctx.lineWidth=1.5;ctx.stroke();
        ctx.restore();
      }
      if (atk?.projectileStyle==='sigrunLightning' && f.attackFrame<atk.startup) {
        drawSpearCharge(bodyX+f.facing*65,bodyY-100,f.facing,frameCount+subtick);
      }
      if (f.spearRecall && !f.spearRecall.flying) {
        const r=f.spearRecall;
        const standing=r.fixed || r.age>r.due;
        /* Наконечник смотрит в сторону броска, а не разворачивается
           к хозяйке: копьё возвращается к ней древком вперёд. */
        const dir=standing ? -.82 : (r.dir===-1?Math.PI:0);
        const y=standing ? r.y-35 : r.y;
        MK.Sprites.drawSpear(ctx,{angle:dir,size:.79,broad:true},r.x,y);
        if (r.lightning && !standing) drawSpearCharge(r.x,r.y,f.x>=r.x?1:-1,frameCount);
      }
      if (atk?.ability==='shieldCircle' && f.shieldGuards(f.x)) {
        const dir=f.superCast.direction, dx=bodyX+dir*56, y=bodyY-61;
        ctx.fillStyle='rgba(104,203,224,.25)';
        ctx.strokeStyle='#a5e3e7';ctx.lineWidth=3;
        ctx.beginPath();ctx.ellipse(dx,y,26,54,dir*.15,0,Math.PI*2);ctx.fill();ctx.stroke();
        ctx.beginPath();ctx.ellipse(bodyX+dir*36,bodyY-3,56,10,0,0,Math.PI*2);ctx.stroke();
        if (!f.spearRecall) MK.Sprites.drawSpear(ctx,{angle:-1.6,size:.78,broad:true},bodyX-dir*34,bodyY-42);
      }
      if (atk?.airRush && f.attackFrame<atk.startup && !f.aerialPose) {
        const glow=ctx.createRadialGradient(f.x,f.y-64,11,f.x,f.y-64,89);
        glow.addColorStop(0,'rgba(219,248,255,.55)');glow.addColorStop(1,'rgba(147,196,255,0)');
        ctx.fillStyle=glow;ctx.fillRect(f.x-89,f.y-153,178,178);
      }
      if (atk?.dashSpeed && !f.hasHit && f.attackFrame>=atk.startup && f.attackFrame<atk.startup+atk.active) {
        const dir=f.superCast.direction;
        for (let i=0;i<6;i++) {
          const x=f.x-dir*(19+i%3*13), y=f.y-26-i*9;
          ctx.strokeStyle=i%2?'#ff9b55':'#f6dfc2';
          ctx.globalAlpha=.32+(i%3)*.10;ctx.lineWidth=2;
          ctx.beginPath();
          ctx.moveTo(x,y);ctx.lineTo(x-dir*(42+i*10),y+3);ctx.stroke();
        }
        ctx.globalAlpha=1;
      }

      if (f.overheatTimer || (atk?.ability==='overload' && !f.superCast.fired)) {
        const heat=f.overheatTimer ? 1 : f.attackFrame/atk.startup;
        for (let i=0;i<6;i++) {
          const phase=(frameCount+i*10)%38/38;
          const ox=Math.cos(i*2.7+phase)*21;
          ctx.globalAlpha=(1-phase)*heat*.8;
          ctx.fillStyle=f.overheatTimer?'#ff823a':'#77caff';
          ctx.beginPath();
          ctx.arc(f.x+ox,f.y-f.char.bodyH*.64-phase*39,2.4-phase,0,Math.PI*2);
          ctx.fill();
        }
        ctx.globalAlpha=1;
      }
      if (f.shockTimer) {
        const offset=Math.sin(frameCount*.55)*4;
        ctx.strokeStyle='rgba(111,255,194,.57)';ctx.lineWidth=1.5;
        ctx.beginPath();
        ctx.ellipse(f.x,f.y-4,26+offset,5,0,0,Math.PI*2);
        ctx.stroke();
      }
      if (f.shackleTimer>0) {
        ctx.strokeStyle='rgba(255,176,77,.65)';ctx.lineWidth=1.8;
        ctx.beginPath();
        ctx.ellipse(f.x,f.y-1,31+3*Math.sin(frameCount*.1),6,0,0,Math.PI*2);
        ctx.stroke();
      }
      if (atk?.projectileStyle==='jaguar' && f.attackFrame<24) {
        const t=f.attackFrame/23;
        const x=f.x-(f.superCast.direction)*(12+64*t), y=f.y-116*t*(1-t);
        ctx.globalAlpha=1-t;
        ctx.fillStyle='#4d4446';
        ctx.fillRect(x-4,y-8,8,7);
        ctx.strokeStyle='#d2a976';ctx.lineWidth=1.6;
        ctx.beginPath();ctx.moveTo(x,y-6);ctx.lineTo(x+f.superCast.direction*15,y-2);ctx.stroke();
        ctx.globalAlpha=1;
      }
    }
    ctx.restore();
  }

  function drawSpearCharge(x,y,dir,t) {
    ctx.save();
    ctx.strokeStyle='#acddff';
    ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(x-dir*32,y+4);
    ctx.lineTo(x-dir*11,y-7-Math.sin(t*.8)*4);ctx.lineTo(x+dir*5,y+5);
    ctx.lineTo(x+dir*27,y-5);ctx.stroke();
    ctx.restore();
  }

  /* Снаряд запускается в начале активной фазы удара. */
  function maybeSpawnProjectile(attacker, defender) {
    const atk = attacker.currentAttack;
    if (!atk || !atk.projectile || attacker.projectileSpawned) return;
    if (attacker.state !== 'attack' && attacker.state !== 'super') return;
    if (attacker.attackFrame < atk.startup || attacker.attackFrame >= atk.startup + atk.active) return;
    attacker.projectileSpawned = true;
    const dir = attacker.facing;
    const laneY = atk.heightRange === 'high'
      ? MK.GROUND - 105
      : (atk.heightRange === 'low' ? MK.GROUND - 18 : MK.GROUND - 65);
    const muzzle=atk.weapon ? MK.Sprites?.muzzle?.(attacker) : null;
    const p = {
      owner: attacker,
      target: defender,
      atk: atk,
      attackId: attackIdFor(attacker, atk),
      x: muzzle?.x ?? attacker.x + dir * (atk.boxX || 40),
      y: laneY,
      muzzleY: muzzle?.y,
      firstX: muzzle ? attacker.x + dir*(attacker.char.bodyW||56)*.5 : undefined,
      w: atk.boxW || 20,
      h: atk.boxH || 16,
      vx: dir * (atk.projectileSpeed || 12),
      style: atk.projectileStyle || 'bullet',
      heightRange: atk.heightRange,
      direction: dir,
      age: 0
    };
    if (atk.maxTravel) p.endAge=Math.ceil(atk.maxTravel/Math.abs(p.vx));
    if (atk.recall) attacker.spearRecall={age:0,due:atk.recall,x:p.x,y:p.y,flying:true,
      dir:p.direction,lightning:atk.projectileStyle==='sigrunLightning'};
    projectiles.push(p);
    MK.Effects.addHitSpark(p.x, muzzle?.y ?? p.y);
  }

  function projectileHits(p, target, previousX) {
    if (!target || target.isDead || target.invulnTimer > 0 || target.state === 'breaker' || target.aerialPose) return false;
    const targetW = target.char.bodyW || 56;
    const left=Math.min(p.x,previousX),right=Math.max(p.x,previousX);
    const reach=targetW*.5+p.w*.5;
    if (target.x<left-reach || target.x>right+reach) return false;
    const grounded = !target.airborne && target.y >= MK.GROUND - 0.5;
    const projRect = { x:left-p.w/2, y:p.y-p.h/2, w:right-left+p.w, h:p.h };
    const defRect = target.bodyRect();
    if (p.heightRange === 'high') {
      if (!grounded) return MK.overlap(projRect, defRect);
      return defRect.h >= (target.char.bodyH || 120) * 0.9; // присед уходит под верхний выстрел
    }
    if (p.heightRange === 'low') {
      return grounded; // прыжок перелетает нижний выстрел
    }
    if (p.heightRange === 'mid') {
      return grounded || MK.overlap(projRect, defRect);
    }
    return MK.overlap(projRect, defRect);
  }

  function updateProjectiles() {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      const previousX=p.firstX??p.x;
      p.x += p.vx;
      p.age++;
      p.firstX=undefined;
      const recall=p.atk.recall && p.owner.spearRecall;
      if (recall) {
        p.y=MK.GROUND-106-(recall.lightning?26*Math.sin(Math.PI*Math.min(1,p.age/39)):0);
        recall.x=p.x;recall.y=p.y;
      }
      if ((p.endAge && p.age>p.endAge) || p.x < MK.STAGE_LEFT - 150 || p.x > MK.STAGE_RIGHT + 150) {
        if (recall) {
          recall.x=MK.clamp(p.x,MK.STAGE_LEFT,MK.STAGE_RIGHT);
          recall.flying=false;
        }
        projectiles.splice(i, 1);
        continue;
      }
      const swept=recall || p.muzzleY!=null || ['jaguar','dart','obsidian'].includes(p.style);
      if (p.target && projectileHits(p, p.target, swept ? previousX : p.x)) {
        const rect = { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h };
        applyAttackHit(p.owner, p.target, p.atk, rect, p.attackId, true, p.direction);
        if (recall) recall.flying=false;
        projectiles.splice(i, 1);
      }
    }
  }

  /* Снаряды рисуются в мировых координатах, поэтому направление задаётся
     зеркалированием самой фигуры, а не всей сцены. */
  function drawProjectiles() {
    /* На слабом клиенте (governor/low quality) shadowBlur — самый дорогой
     * эффект на мобильных GPU: отключаем свечение, оставляем сам снаряд. */
    const LOW = (MK.Renderer && MK.Renderer.lowPerf) ? MK.Renderer.lowPerf() : false;
    for (const p of projectiles) {
      if (p.style==='jaguar') {
        const pose=p.age<=6?'jaguar_leap':p.age%8<4?'jaguar_run':'jaguar_gather';
        MK.Sprites.drawPart(ctx,'tlauikol',pose,p.x-p.direction*101,p.y+52,0,214,p.direction);
        continue;
      }
      if (p.atk.recall) {
        const x=p.x-p.direction*54;
        MK.Sprites.drawSpear(ctx,{angle:p.direction===1?0:Math.PI,size:.92,broad:true},x,p.y);
        if (p.style==='sigrunLightning') drawSpearCharge(p.x,p.y,p.direction,frameCount);
        continue;
      }
      ctx.save();
      ctx.translate(p.x,p.muzzleY==null ? p.y : MK.lerp(p.muzzleY,p.y,Math.min(1,p.age/4)));
      ctx.scale(p.direction, 1);
      if (p.style==='dart' || p.style==='obsidian') {
        const dart=p.style==='dart';
        const lift=dart?0:Math.sin(Math.PI*Math.min(1,p.age/40))*7;
        ctx.translate(0,-lift);
        ctx.strokeStyle=dart?'#e4b780':'#bdabc8';ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(dart?-17:-10,0);ctx.lineTo(9,0);ctx.stroke();
        ctx.fillStyle=dart?'#403441':'#33283c';
        ctx.beginPath();ctx.moveTo(-2,dart?-3:-7);ctx.lineTo(14,0);ctx.lineTo(0,dart?3:6);
        ctx.closePath();ctx.fill();ctx.stroke();
      } else if (p.style === 'bullet') {
        ctx.shadowColor = '#ffb347';
        ctx.shadowBlur = LOW ? 0 : 12;
        ctx.fillStyle = '#ffd36b';
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.fillStyle = '#fff6c8';
        ctx.fillRect(-p.w / 2 - 9, -2, 9, 4);
      } else if (p.style === 'plasma') {
        ctx.shadowColor = '#39d5ff';
        ctx.shadowBlur = LOW ? 0 : 18;
        ctx.fillStyle = 'rgba(57,213,255,0.28)';
        ctx.beginPath();
        ctx.arc(0, 0, p.w * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#bff4ff';
        ctx.beginPath();
        ctx.arc(0, 0, p.w * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(102,204,255,0.45)';
        ctx.fillRect(-p.w / 2 - 12, -2, 12, 4);
      } else if (p.style === 'lightning') {
        ctx.shadowColor = '#b58cff';
        ctx.shadowBlur = LOW ? 0 : 18;
        ctx.strokeStyle = '#f1e6ff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-p.w / 2, 0);
        ctx.lineTo(-p.w / 4, -p.h / 2);
        ctx.lineTo(0, p.h / 2);
        ctx.lineTo(p.w / 4, -p.h / 2);
        ctx.lineTo(p.w / 2, 0);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(181,140,255,0.55)';
        ctx.lineWidth = 7;
        ctx.stroke();
      } else if (p.style === 'sunDisc') {
        ctx.shadowColor = '#ffd76a';
        ctx.shadowBlur = LOW ? 0 : 20;
        ctx.strokeStyle = '#ffe38a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, p.w * 0.42, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,214,106,0.35)';
        ctx.beginPath();
        ctx.arc(0, 0, p.w * 0.3, 0, Math.PI * 2);
        ctx.fill();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * p.w * 0.48, Math.sin(a) * p.w * 0.48);
          ctx.lineTo(Math.cos(a) * p.w * 0.7, Math.sin(a) * p.w * 0.7);
          ctx.stroke();
        }
      } else if (p.style === 'judgementWave' || p.style === 'earthWave') {
        const col = p.style === 'judgementWave' ? '#b066ff' : '#ffc94d';
        ctx.shadowColor = col;
        ctx.shadowBlur = LOW ? 0 : 16;
        ctx.strokeStyle = col;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.w * 0.55, p.h * 0.55, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = p.style === 'judgementWave' ? 'rgba(176,102,255,0.25)' : 'rgba(255,201,77,0.25)';
        ctx.beginPath();
        ctx.ellipse(0, p.h * 0.12, p.w * 0.55, p.h * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#ffd36b';
        ctx.beginPath();
        ctx.arc(0, 0, p.w * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* -------------------- Finish Him / Fatality -------------------- */
  function finishPoseFor(loser) {
    const hb = loser.hitBy || {};
    /* Нокдаун (ЛЕЖАЧКОМ на полу) — только от вертушки/апперкота и только
     * когда противник был «на соплях» (HP ≤ 25% от максимума) до удара.
     * Бросок — физическое падение, остаётся как было. Прочие
     * launch/knockdown-удары в фазе добивания оставляют на коленях. */
    const lowHp = loser.finishPreHealth >= 0 &&
      loser.finishPreHealth <= loser.maxHealth * 0.25;
    if (hb.thrown || hb.backFall) return 'lie';
    if ((hb.launch || hb.knockdown) && hb.heavy && lowHp) return 'lie';
    if (hb.launch || hb.knockdown) return 'kneel';
    if (hb.heightRange === 'low' || hb.punch === 'hit_torso') return 'kneel';
    return 'stand';
  }

  function finishRange(f) {
    const minDist = (f.winner.char.bodyW + f.loser.char.bodyW) * 0.45;
    return minDist + MK.FINISH_RANGE_BONUS;
  }

  function finishInRange(f) {
    if (f.winner.char.finisher && f.winner.char.finisher.rangedFinisher) return true;
    return Math.abs(f.winner.x - f.loser.x) <= finishRange(f);
  }

  function pairedFinisherFor(char) {
    if (!MK.Sprites || !MK.Sprites.packs) return null;
    const pack = MK.Sprites.packs.get(char.id);
    const data = pack?.data || (char.id === 'monk' && MK.localSprites?.characters?.monk);
    const clip = data?.animations?.finisher;
    if (!clip || !clip.paired) return null;
    return {
      clip: clip,
      duration: clip.frames.reduce(function (sum, frame) { return sum + (frame.ticks || 0); }, 0)
    };
  }

  function finishInputHint(f) {
    const w = f.winner, dirs = [], btns = [];
    for (let i = 0; i < f.sequence.length; i++) {
      const t = f.sequence[i];
      if (t === 'forward') dirs.push(w.facing === 1 ? '→' : '←');
      else if (t === 'back') dirs.push(w.facing === 1 ? '←' : '→');
      else if (t === 'down') dirs.push('↓');
      else if (t === 'up') dirs.push('↑');
      else if (t === 'armHi') btns.push('□/I');
      else if (t === 'armLo') btns.push('✕/K');
      else if (t === 'legHi') btns.push('△/O');
      else if (t === 'legLo') btns.push('◯/L');
    }
    let out = dirs.join(' ');
    if (btns.length) out += (out ? ' + ' : '') + btns.join(' + ');
    return out;
  }

  function finishOverlayData() {
    /* Итоговая надпись: не во время фаталити, а после него — как
       подпись к тому, что уже произошло. */
    if (fatalityCaption && (gameState === 'roundEnd' || gameState === 'gameOver')) {
      return { title: 'ФАТАЛИТИ!', sub: fatalityCaption.sub, hint: '', timer: '', color: '#ff2a2a' };
    }
    if (!finishState) return null;
    const f = finishState;
    if (f.phase === 'fatality') {
      return null;
    }
    const secs = Math.max(0, f.timer / 60).toFixed(1);
    if (!f.allow) {
      return {
        title: 'НОКАУТ', sub: 'ПРОТИВНИК ЛЕЖИТ · ФАТАЛИТИ НЕДОСТУПНО',
        hint: '', timer: secs, color: '#b9b9b9'
      };
    }
    const normalHint = finishInputHint(f);
    const hint = 'Ввод: ' + normalHint;
    if (!f.human) {
      return {
        title: 'ДОБЕЙ!', sub: 'СОПЕРНИК ГОТОВИТ ФАТАЛИТИ',
        hint: '', timer: secs, color: '#ffcc33'
      };
    }
    if (f.winner.char.id === 'monk') {
      const keys = f.winner.inputKey === 'p2' ? MK.Input.getP2Bindings() : MK.Input.getCurrentBindings();
      const armKey = Object.keys(keys).find(key => keys[key] === 'armHi');
      const arm = armKey ? ' / ' + armKey.replace(/^Key/, '').replace(/^Numpad/, 'Num ') : '';
      return { title: 'ДОБЕЙ!', sub: f.fatalityName + ' · ЛЮБАЯ ДИСТАНЦИЯ',
        hint: '↑  ↑  затем □' + arm + (simpleFinisher ? '   или   L2+R2' : ''),
        timer: secs, color: '#ffcc33' };
    }
    if (simpleFinisher) {
      const simple = 'L2+R2 / V+Space — ПРОСТОЕ ДОБИВАНИЕ';
      if (!finishInRange(f) && !f.pairedPossible) {
        return { title: 'ДОБЕЙ!', sub: 'ПОДОЙДИ БЛИЖЕ', hint: simple, timer: secs, color: '#ffcc33' };
      }
      return { title: 'ДОБЕЙ!', sub: simple, hint: 'или ' + normalHint, timer: secs, color: '#ffcc33' };
    }
    if (!finishInRange(f) && !f.pairedPossible) {
      return { title: 'ДОБЕЙ!', sub: 'ПОДОЙДИ БЛИЖЕ', hint: hint, timer: secs, color: '#ffcc33' };
    }
    return { title: 'ДОБЕЙ!', sub: hint, hint: '', timer: secs, color: '#ffcc33' };
  }

  /* Начало пост-нокаутной фазы. Автоматической расчленёнки больше нет:
     сначала противник стоит/шатается, стоит на коленях или лежит. */
  function beginFinish() {
    if (finishState) return false;
    if (player1.isDead && player2.isDead) return false;
    clearProjectiles();
    let loser = null, winner = null;
    if (player1.isDead) { loser = player1; winner = player2; }
    else if (player2.isDead) { loser = player2; winner = player1; }
    if (!loser || !winner) return false;

    const pose = finishPoseFor(loser);
    loser.finishPose = pose;
    loser.finisherActive = false;
    loser.state = 'finishWait';
    loser.stateTimer = 0;
    loser.airborne = false;
    loser.launched = false;
    loser.vx = 0;
    loser.vy = 0;
    loser.y = MK.GROUND;
    loser.currentAttack = null;
    loser.attackFrame = 0;
    loser.hasHit = false;
    loser.attackBuffer = null;
    loser.attackBufferTimer = 0;
    loser.punchWindow = 0;
    loser.punchLock = 0;
    loser.blocking = false;
    loser.blockHigh = false;
    loser.blockLow = false;
    loser.health = 0;

    const allow = pose !== 'lie';
    const human = !(vsMode === 'ai' && winner === player2);
    const seq = (winner.char.finisher && winner.char.finisher.input)
      ? winner.char.finisher.input.slice() : ['back', 'back', 'armHi'];
    finishState = {
      winner: winner,
      loser: loser,
      winnerIndex: winner === player1 ? 1 : 2,
      pose: pose,
      allow: allow,
      human: human,
      sequence: seq,
      timer: allow ? MK.FINISH_WINDOW : MK.FINISH_LIE_WINDOW,
      phase: 'wait',
      inputLog: [],
      inputLastFrame: -999,
      fatalityElapsed: 0,
      cutDone: false,
      bloodFrames: 0,
      pairedFinisher: null,
      pairedDuration: 0,
      pairedMirror: false,
      sunImpactTick: 0,
      /* Парный клип хореографирован относительно середины между бойцами,
       * поэтому расстояние до него не имеет значения — разрешаем запуск
       * с любой дистанции (и ИИ, и простому режиму). */
      pairedPossible: !!pairedFinisherFor(winner.char),
      fatalityName: (winner.char.finisher && winner.char.finisher.name) || '',
      ai: !human,
      aiDelay: 24
    };
    gameState = 'finish';
    comboDisplay.alpha = 0;
    comboDisplay.text = '';
    comboDisplay.sub = '';
    comboDisplay.breaker = false;
    announceTimer = 0;
    announceAlpha = 0;
    MK.Sound?.call(!allow ? 'ko' : loser.char.id === 'yumi' ? 'her' : 'him');
    return true;
  }

  function finishInputMovement(src) {
    if (!src) return null;
    return {
      left: !!src.left, right: !!src.right,
      up: !!src.up, down: !!src.down
    };
  }

  function finishAiMovement(f) {
    if (!f.allow || f.phase !== 'wait' || !f.ai) return null;
    const w = f.winner, l = f.loser;
    /* Парному клипу близость не нужна — ИИ может добивать и издалека. */
    if (!finishInRange(f) && !f.pairedPossible) {
      return { left: w.x > l.x, right: w.x < l.x };
    }
    return null;
  }

  function recordFinishToken(f, token) {
    if (frameCount - f.inputLastFrame > 60) f.inputLog = [];
    f.inputLog.push(token);
    if (f.inputLog.length > f.sequence.length) f.inputLog.shift();
    f.inputLastFrame = frameCount;
  }

  /* Ввод фаталити: направления относительно взгляда + верхняя рука. */
  function feedFinishInput(f) {
    if (!f.human || f.phase !== 'wait') return false;
    const p = MK.Input.pressed[f.winner.inputKey];
    if (!p) return false;
    const raw = [];
    if (p.left) raw.push(f.winner.facing === 1 ? 'back' : 'forward');
    if (p.right) raw.push(f.winner.facing === 1 ? 'forward' : 'back');
    if (p.down) raw.push('down');
    if (p.up) raw.push('up');
    if (p.armHi) raw.push('armHi');
    if (p.armLo) raw.push('armLo');
    if (p.legHi) raw.push('legHi');
    if (p.legLo) raw.push('legLo');
    let added = false;
    for (let i = 0; i < raw.length; i++) {
      if (f.sequence.indexOf(raw[i]) < 0) continue; // лишние кнопки не ломают ввод
      recordFinishToken(f, raw[i]);
      added = true;
    }
    if (!added) return false;
    if (f.inputLog.length !== f.sequence.length) return false;
    for (let i = 0; i < f.sequence.length; i++) {
      if (f.inputLog[i] !== f.sequence[i]) return false;
    }
    /* Последовательность введена. Запускаем, если можно добивать и боец
       достаточно близко. Парный клип (например, «Последний звон») работает
       с любого расстояния. Иначе очищаем и даём повторить. */
    if (f.allow && !f.winner.airborne && (finishInRange(f) || f.pairedPossible)) {
      f.inputLog = [];
      startFatality(f);
    } else {
      f.inputLog = [];
      f.inputLastFrame = -999;
    }
    return true;
  }

  function startFatality(f) {
    if (!f || f.phase !== 'wait' || !f.allow) return false;
    const w = f.winner, l = f.loser;
    const paired = pairedFinisherFor(w.char);
    const jaguar=w.char.id==='tlauikol';
    const ravens=w.char.id==='sigrun';
    const robot=l.char.id==='robot';
    const duration = jaguar ? jaguarFatality.end : ravens ? ravenFinishDuration : paired ? paired.duration : MK.FATALITY_DURATION;
    f.phase = 'fatality';
    f.fatalityElapsed = 0;
    f.cutDone = false;
    f.bloodFrames = 0;
    f.pairedFinisher = paired;
    f.pairedDuration = paired ? paired.duration : 0;
    f.pairedMirror = w.x > l.x;
    if (jaguar) {
      const direction=Math.sign(l.x-w.x)||w.facing;
      const gripX=l.x-direction*46;
      const winnerX=direction*MK.clamp(direction*gripX,
        Math.min(direction*MK.STAGE_LEFT,direction*MK.STAGE_RIGHT)+475,
        Math.max(direction*MK.STAGE_LEFT,direction*MK.STAGE_RIGHT)-67);
      const impact=winnerX-direction*153;
      const neckX=impact-direction*l.char.bodyH*.34;
      const catX=neckX-direction*(robot?119:105);
      f.jaguarScene={direction,gripX,impact,winnerX,neckX,catX,robot,originX:w.x,victimX:l.x};
      f.jaguarBloodRain=0;
      l.finishPose='stand';
    }
    if (ravens) {
      const direction=Math.sign(l.x-w.x)||w.facing;
      /* Призыв на любом расстоянии: Сигрюн не подходит к жертве и не
         трогает её — вороны слетаются к месту, где она пала. */
      const centre=MK.clamp(l.x,MK.STAGE_LEFT+43,MK.STAGE_RIGHT-43);
      const birds=robot ? ravenShocks.map((strike,i)=>{
        const side=i===0?-1:1, x=centre+side*22;
        const endX=MK.clamp(x+side*(i===0?94:104),MK.STAGE_LEFT+38,MK.STAGE_RIGHT-38);
        return {side,x,endX,strike,y:MK.GROUND-31-i*3};
      }) : null;
      f.ravenScene={direction,victimX:l.x,birds};
      w.spearRecall=null;
      l.finishPose='lie';
      l.devourAlpha=1;
    }
    if (paired && w.char.id === 'monk') {
      let tick = 0;
      for (const frame of paired.clip.frames) {
        if (frame.sun === 'impact') f.sunImpactTick = tick;
        if (frame.sun === 'burst') f.sunBurstTick = tick;
        tick += frame.ticks;
      }
    }
    f.timer = duration;
    f.inputLog = [];
    w.state = 'fatality';
    w.stateTimer = duration;
    w.currentAttack = null;
    w.attackFrame = 0;
    w.hasHit = false;
    w.attackBuffer = null;
    w.attackBufferTimer = 0;
    w.punchWindow = 0;
    w.punchLock = 0;
    w.jumpBuffer = 0;
    w.vx = 0;
    w.vy = 0;
    w.airborne = false;
    w.launched = false;
    w.y = MK.GROUND;
    w.running = false;
    w.blocking = false;
    w.blockHigh = false;
    w.blockLow = false;
    if (paired) l.finishPose = 'lie';
    if (w.x !== l.x) w.facing = Math.sign(l.x - w.x);
    MK.Audio.announce();
    return true;
  }

  function simpleFinisherHeld(winner) {
    const s = MK.Input.state[winner.inputKey];
    return !!(s && s.throwOver && s.throwForward);
  }

  function finishKeepApart(f) {
    const w = f.winner, l = f.loser;
    const minDist = (w.char.bodyW + l.char.bodyW) * 0.45;
    const dx = l.x - w.x;
    if (Math.abs(dx) < minDist) {
      const dir = dx >= 0 ? 1 : -1;
      w.x = MK.clamp(l.x - dir * minDist, MK.STAGE_LEFT, MK.STAGE_RIGHT);
    }
    if (w.x !== l.x) w.facing = Math.sign(l.x - w.x);
  }

  // Координаты воротника берём из текущей позы, включая зеркальный разворот.
  function collarPosition(l) {
    const data=MK.Sprites?.packs?.get(l.char.id)?.data;
    const frames=data?.animations?.beheaded_body?.frames;
    const neck=frames && MK.Sprites.frameAt(frames,l.collapseTick)?.neck;
    if(!neck) return [l.x,l.y-l.char.bodyH*(l.collapseTick>=30?.13:l.collapseTick>=8?.54:.78)];
    const scale=l.char.bodyH/data.height;
    return [l.x+l.facing*neck[0]*scale,l.y-neck[1]*scale];
  }

  function severHead(f) {
    const w = f.winner, l = f.loser;
    l.collapseTick = l.finishPose==='kneel' ? 8 : 0;
    l.finishPose = 'beheaded';
    const dir = w.facing;
    const [neckX,neckY] = collarPosition(l);
    const headY = neckY - l.char.bodyH * .08;
    /* Как именно досталась голова, имеет значение: плазменный заряд
     * робота («фугас 20 мм») рвёт голову в ошметки — она исчезает
     * вовсе. Веер-нож Юми, катана Кенджи и пуля Макарова Коляна
     * отсекают голову — она остаётся лежать рядом на полу; от веера
     * улетает чуть дальше, чем от меча, пуля — быстрее и настильнее. */
    if (w.char.id === 'robot') {
      MK.Effects.addHeadBurst(l.x, headY, dir, l.char.id, l.char.bodyH);
    } else {
      const headVx = w.char.id === 'yumi' ? 3.6 : w.char.id === 'gopnik' ? 3.0 : 2.2;
      MK.Effects.addSeveredHead(l.x, headY, dir * headVx, -8.5, l.char.id, l.char.bodyH, l.facing,false,l.variant);
    }
    if (l.char.oil) {
      MK.Effects.addOilFountain(neckX, neckY, dir, 90, 2.2);
      MK.Effects.addRobotGore(neckX, neckY, 26);
    } else {
      MK.Effects.addBloodFountain(neckX, neckY, dir, 90, 2.2);
      MK.Effects.addGore(neckX, neckY, 26);
    }
    MK.Effects.shake(14);
    MK.Audio.finisher();
    l.addBlood(1.0);
    if (MK.BloodFX) MK.BloodFX.burst(l);
    f.bloodFrames = MK.FATALITY_BLOOD_FRAMES;
    f.cutDone = true;
  }

  function finishTimeout() {
    const f = finishState;
    if (!f) return;
    /* Если игрок не провёл фаталити, стоящий/коленопреклонённый
       противник заваливается. Лежачий уже лежит. Заваливание играется
       клипом падения (sprites.js select: 'finish' у монх/священника —
       dizzy->kneel->sit->down_flat, 'finisher' у остальных) — иначе тело
       телепортировалось из стоячей позы сразу в лежачую. */
    if (f.loser.finishPose === 'stand' || f.loser.finishPose === 'kneel') {
      f.loser.collapsing = true;
    }
    finishState = null;
    endRound(f.winnerIndex);
  }

  function resolveFatality() {
    const f = finishState;
    if (!f) return;
    /* Сцена закончилась — оставляем итоговую подпись. */
    fatalityCaption = { sub: f.fatalityName || '', timer: 90 };
    /* Ягуар не исчезает вместе со сценой: его финальная поза
       фиксируется и рисуется до рестарта раунда или конца матча. */
    if (f.jaguarScene) captureJaguarRemains(f);
    finishState = null;
    endRound(f.winnerIndex);
  }

  /* Финальная поза ягуара на конец сцены: против живого бойца он
     садится у добычи (jaguar_sit), против Бостона — отворачивается
     и умывается (jaguar_clean_sit). */
  function captureJaguarRemains(f) {
    const { direction, catX, robot } = f.jaguarScene;
    if (robot) {
      jaguarRemains = { frame: 'jaguar_clean_sit', x: catX - direction * 44,
        facing: -direction, variant: 0 };
    } else {
      jaguarRemains = { frame: 'jaguar_sit', x: catX, facing: direction,
        variant: f.loser.char.oil ? 2 : 0 };
    }
  }

  function drawJaguarRemains() {
    const r = jaguarRemains;
    MK.Sprites.drawPart(ctx, 'tlauikol', r.frame, r.x, MK.GROUND, 0, 191,
      r.facing, r.variant);
  }

  function updateJaguarFatality(f) {
    const {winner:w,loser:l,fatalityElapsed:t,jaguarScene:scene}=f;
    const {direction,gripX,impact,winnerX,originX,victimX}=scene;
    const {grip,pivot,impact:land,rope,end}=jaguarFatality;
    w.update(l,null);
    l.update(w,null);
    w.facing=!scene.robot && t>=rope-11 && t<rope+18 ? -direction : direction;
    if (t<=grip) {
      w.x=MK.lerp(originX,gripX,t/grip);
    } else if (t<=pivot) {
      const move=(t-grip)/(pivot-grip);
      const eased=move*move*(3-2*move);
      w.x=MK.lerp(gripX,winnerX,eased);
      l.x=w.x+direction*MK.lerp(46,27,eased);
      l.y=MK.GROUND-16*Math.sin(move*Math.PI/2);
    } else if (t<=land) {
      const travel=(t-pivot)/(land-pivot);
      l.x=MK.lerp(winnerX+direction*27,impact,travel);
      l.y=MK.GROUND-16*(1-travel)-78*Math.sin(travel*Math.PI);
      if (travel>=.52) {
        l.finishPose='lie';
        l.facing=direction;
      }
    } else {
      l.x=impact;
      const lastBite=jaguarBites.findLast(beat=>beat<=t);
      if (!scene.robot && lastBite!==undefined && t-lastBite<5) {
        l.y-=Math.sin((t-lastBite+1)/6*Math.PI)*7;
      }
    }
    if (t===land) {
      MK.Effects.shake(7);
      MK.Audio.throwSfx();
    }
    if (scene.robot) {
      const {sniff,turn,sit}=jaguarInspect;
      if (t>land) w.aerialPose=t<sniff?'call':'victory';
      if (t===sniff+4 || t===sniff+21) MK.Audio.sniff();
      if (t===turn+5) MK.Audio.whiff();
      if (t===sit) MK.Sound?.call('fatality');
    } else {
      updateJaguarFeast(f);
    }
    MK.Effects.updateParticles();
    MK.Effects.updateShake();
    if (t>=end) resolveFatality();
  }

  function updateJaguarFeast(f) {
    const {loser:l,fatalityElapsed:t,jaguarScene:{direction,impact,neckX}}=f;
    const {bite,raise,rope}=jaguarFatality;
    if (t===bite) MK.Audio.land();
    /* Тарантино: первый укус — артериальный фонтан, дальше эскалация;
       пока ягуар ест, кровь течёт; после последнего укуса — дождь. */
    const oil=!!l.char.oil;
    if (jaguarBites.includes(t)) {
      const idx=jaguarBites.indexOf(t);
      const last=idx===jaguarBites.length-1;
      const y=MK.GROUND-23;
      MK.Effects[oil?'addOilSpray':'addBloodSpray'](neckX,y,direction,14+idx*5,1.3+idx*.3);
      MK.Effects[oil?'addOilFountain':'addBloodFountain'](neckX,y,direction,
        last?84:40+idx*10,last?2.4:1.9+idx*.2);
      MK.Effects[oil?'addRobotGore':'addGore'](neckX,y,last?22:9+idx*3);
      MK.BloodFX?.hit(l,12+idx*4,neckX,y);
      l.addBlood(last?.4:.26);
      MK.Effects.shake(last?11:6+idx*2);
      if (idx===0) MK.BloodFX?.addGroundStain(impact,16,true,oil?'oil':'blood');
      if (last) f.jaguarBloodRain=46;
    }
    /* Кровь течёт, пока ягуар жрёт: капли стекают с шеи вниз. */
    if (t>bite && t<raise && (t-bite)%5===0) {
      for (let i=0;i<2;i++) MK.Effects.addParticle(neckX+(Math.random()-.5)*26,
        MK.GROUND-24,(Math.random()-.5)*1.4,.6+Math.random()*1.4,
        1.5+Math.random()*2.5,34+Math.random()*30,
        oil?'#1a1a1a':'#aa0000','blood');
    }
    /* Тарантино-дождь: кровь обваливается после последнего фонтана. */
    if (f.jaguarBloodRain>0) {
      f.jaguarBloodRain--;
      MK.Effects.addBloodRain(neckX,MK.GROUND-72,5,12);
    }
    if (t===raise) {
      MK.Sound?.call('fatality');
      /* Кульминация: ягуар поднимает окровавленную морду — фонтан,
         сгустки, лужа и полностью пропитанное тело жертвы. */
      MK.Effects[oil?'addOilFountain':'addBloodFountain'](impact,MK.GROUND-30,direction,70,2.2);
      MK.Effects[oil?'addRobotGore':'addGore'](impact,MK.GROUND-30,18);
      l.addBlood(1);
      if (MK.BloodFX) MK.BloodFX.burst(l);
      MK.Effects.shake(9);
    }
    if (t===rope) MK.Audio.whiff();
  }

  function drawJaguarInspect(t,catX,direction) {
    const {run,end}=jaguarFatality;
    const {sniff,turn,sit,wash}=jaguarInspect;
    let frame, x=catX, facing=direction;
    if (t<sniff) {
      const close=MK.clamp((t-run)/(sniff-run),0,1);
      x-=direction*235*(1-close)*(1-close);
      frame=close>.84?'jaguar_sniff_up':t%14<7?'jaguar_stalk':'jaguar_land';
    } else if (t<turn) {
      const beat=(t-sniff)%17;
      x+=direction*4*Math.sin(Math.PI*beat/17);
      frame=beat<5?'jaguar_sniff_up':'jaguar_sniff_low';
    } else {
      const move=MK.clamp((t-turn)/24,0,1);
      x-=direction*44*move*move*(3-2*move);
      if (t<turn+9) {
        frame='jaguar_turn';
      } else {
        facing=-direction;
        if (t<sit) frame=t%14<7?'jaguar_stalk':'jaguar_land';
        else if (t<wash || t>=end-8) frame='jaguar_clean_sit';
        else frame=(t-wash)%17<7?'jaguar_clean_paw':'jaguar_clean_lick';
      }
    }
    ctx.globalAlpha=Math.min(1,(t-run+1)/7);
    MK.Sprites.drawPart(ctx,'tlauikol',frame,x,MK.GROUND,0,191,facing);
  }

  function drawJaguarFeast(t,catX,direction,oil) {
    const {run,leap,bite,raise,sit,wash,end}=jaguarFatality;
    let frame,x=catX,y=MK.GROUND;
    if (t<leap) {
      x=catX-direction*MK.lerp(310,105,(t-run)/(leap-run));
      frame=(t-run)%8<4?'jaguar_gather':'jaguar_run';
    } else if (t<bite) {
      const progress=(t-leap)/(bite-leap);
      x=catX-direction*105*(1-progress);
      y-=Math.sin(progress*Math.PI)*48;
      frame=progress>.78?'jaguar_land':'jaguar_leap';
    } else if (t<raise) {
      const lastBite=jaguarBites.findLast(beat=>beat<=t);
      frame=lastBite!==undefined && t-lastBite<5?'jaguar_bite_tug':'jaguar_bite_low';
    } else if (t<sit) {
      frame='jaguar_bloodied';
    } else if (t<wash || t>=end-9) {
      frame='jaguar_sit';
    } else {
      const lick=(t-wash)%16;
      frame=lick>=5 && lick<12?'jaguar_lick':'jaguar_paw';
    }
    ctx.globalAlpha=Math.min(1,(t-run+1)/7);
    const variant=oil && t>=bite?2:0;
    if (!MK.Sprites.drawPart(ctx,'tlauikol',frame,x,y,0,191,direction,variant) && t>=bite) {
      MK.Sprites.drawPart(ctx,'tlauikol','jaguar_feed',x,y,0,191,direction,variant);
    }
  }

  function drawJaguarFatality(f,camera,foreground) {
    const t=f.fatalityElapsed, {impact,direction,winnerX,catX,robot}=f.jaguarScene;
    const {impact:land,run,rope,end}=jaguarFatality;
    ctx.save();
    if (!foreground) {
      const shadow=MK.clamp((t-land)/19,0,1)*MK.clamp((end-t)/24,0,1);
      ctx.fillStyle='rgba(16,12,26,'+shadow*.55+')';
      ctx.fillRect(camera,0,MK.W,MK.H);
    } else {
      if (t>=run) {
        if (robot) drawJaguarInspect(t,catX,direction);
        else drawJaguarFeast(t,catX,direction,f.loser.char.oil);
        ctx.globalAlpha=1;
      }
      if (!robot && t>=rope) {
        const progress=MK.clamp((t-rope)/18,0,1);
        const x=MK.lerp(winnerX,impact,progress);
        const y=MK.GROUND-9-Math.sin(progress*Math.PI)*52-(1-progress)*31;
        ctx.strokeStyle='#c19b75';ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(x-8,y+5);ctx.quadraticCurveTo(x-3,y-9,x+9,y);ctx.stroke();
      }
    }
    ctx.restore();
  }

  function updateRavenFatality(f) {
    const {winner:w,loser:l,fatalityElapsed:t,ravenScene:scene}=f;
    const {direction:dir,victimX}=scene;
    w.update(l,null);
    l.update(w,null);
    w.facing=dir;
    /* Сигрюн стоит на месте: позвавшая стойка, затем триумф. */
    w.aerialPose=t<24?'plant':'victory';
    l.x=victimX;
    l.y=MK.GROUND;
    l.finishPose='lie';
    if (scene.birds) updateRobotRavens(f);
    else updateRavenFeast(f);
    MK.Effects.updateParticles();
    MK.Effects.updateShake();
    if (t>=ravenFinishDuration) {
      w.aerialPose=null;
      if (scene.birds) {
        fallenRavens={victimX,birds:scene.birds.map(bird=>robotRavenPose(t,bird))};
      }
      resolveFatality();
    }
  }

  function updateRavenFeast(f) {
    const {loser:l,fatalityElapsed:t,ravenScene:{direction:dir}}=f;
    /* Вороны сжирают жертву: тело постепенно тает. */
    /* Тело исчезает РЕЗКО, а не тает: последний клюв — и на полу
       скелет. Плавное растворение выглядело как тающий воск. */
    l.devourAlpha=t<140?1:0;
    if (t===140) MK.Effects.showSkeleton(l,'lie');
    const RAVEN_PECKS=[87,99,112,124,136];
    if (RAVEN_PECKS.includes(t)) {
      const idx=RAVEN_PECKS.indexOf(t);
      const hy=MK.GROUND-20;
      if (l.char.oil) MK.Effects.addOilSpray(l.x,hy,dir,8+idx*2,1+idx*.15);
      else {
        MK.Effects.addBloodSpray(l.x,hy,dir,10+idx*3,1+idx*.2);
        MK.Effects.addBloodFountain(l.x,hy,dir,26+idx*8,1.5+idx*.18);
        if (idx>=2) MK.Effects.addGore(l.x,hy,8);
        MK.BloodFX?.addGroundStain(l.x,10+idx*3,false,'blood');
      }
      l.addBlood(.2);
      MK.Effects.shake(3+idx);
    }
    /* Кровь стекает с поваленного тела и скапливается под ним. */
    if (t>50 && t<155 && (t-50)%6===0) {
      for (let i=0;i<2;i++) MK.Effects.addParticle(l.x+(Math.random()-.5)*20,
        MK.GROUND-16,(Math.random()-.5)*1.2,.8+Math.random()*1.4,1.5+Math.random()*2.5,
        40+Math.random()*30,l.char.oil?'#1a1a1a':'#aa0000','blood');
    }
    if (t===155) {
      /* Кульминация: последний клюв — фонтан, сгустки, лужи,
         полностью пропитанное тело. */
      MK.Effects.shake(12);
      MK.Audio.finisher();
      MK.Sound?.call('fatality');
      MK.Effects[l.char.oil?'addOilFountain':'addBloodFountain'](l.x,MK.GROUND-24,dir,80,2.3);
      MK.Effects[l.char.oil?'addRobotGore':'addGore'](l.x,MK.GROUND-24,24);
      l.addBlood(1);
      if (MK.BloodFX) { MK.BloodFX.burst(l); MK.BloodFX.addGroundStain(l.x,20,true,l.char.oil?'oil':'blood'); }
    }
  }

  function updateRobotRavens(f) {
    const {ravenScene:{birds,victimX},fatalityElapsed:t}=f;
    for (const bird of birds) {
      const age=t-bird.strike;
      if (age===0 || age===5) {
        const pose=robotRavenPose(t,bird);
        const contactX=victimX+MK.clamp((bird.x-victimX)*.53,-26,26);
        MK.Effects.addLightning(contactX,MK.GROUND-21,pose.x,pose.y-17,'machine');
        if (age===0) {
          MK.Effects.addRobotSparks(pose.x,pose.y-14,6);
          MK.Effects.addFeatherBurst(pose.x,pose.y-14,bird.side);
          MK.Effects.shake(5);
          MK.Audio.zap();
        }
      }
      if (age===ravenFallTicks) {
        MK.Audio.land();
        if (bird.side===1) MK.Sound?.call('fatality');
      }
    }
  }

  function ravenApproach(t,launch,x,y,side) {
    const progress=(t-launch)/42;
    return {
      x:MK.lerp(x+side*265,x,progress),
      y:MK.lerp(28,y,progress)-18*Math.sin(Math.PI*progress),
      frame:['raven_up','raven_level','raven_down','raven_level'][Math.floor(t/3)%4]
    };
  }

  function robotRavenPose(t,bird) {
    const {x,y,endX,side,strike}=bird;
    const age=t-strike;
    const launch=side===-1?20:28;
    if (t<launch) return null;
    if (t<launch+42) return {...ravenApproach(t,launch,x,y,side),angle:0,facing:-side};
    if (age<0) return {x,y,angle:0,facing:-side,frame:age>=-8?'raven_peck':'raven_perch'};
    const dead=side===-1?'raven_dead_side':'raven_dead_back';
    if (age>=ravenFallTicks) return {x:endX,y:MK.GROUND,angle:0,facing:-side,frame:dead};
    const p=age/ravenFallTicks;
    const xray=age<7 || (age>=10 && age<19);
    return {
      x:MK.lerp(x,endX,p*(2-p)),
      y:MK.lerp(y,MK.GROUND,p)-78*Math.sin(p*Math.PI),
      angle:side*.86*Math.sin(p*Math.PI),
      facing:-side,xray,
      frame:xray?(age<9?'raven_skeleton_spread':'raven_skeleton_bent'):dead
    };
  }

  function drawRobotRaven(pose) {
    if (!pose) return;
    if (pose.xray) {
      const glow=ctx.createRadialGradient(pose.x,pose.y-20,1,pose.x,pose.y-20,44);
      glow.addColorStop(0,'rgba(87,173,255,.4)');
      glow.addColorStop(1,'rgba(43,115,250,0)');
      ctx.fillStyle=glow;
      ctx.fillRect(pose.x-44,pose.y-64,88,88);
    }
    MK.Sprites.drawPart(ctx,'sigrun',pose.frame,pose.x,pose.y,pose.angle,110,pose.facing);
  }

  function drawRavenFatality(f,camera,foreground) {
    const t=f.fatalityElapsed, {loser:l,ravenScene:{direction:dir,birds}}=f;
    ctx.save();
    if (!foreground) {
      const shade=MK.clamp(t/35,0,1)*MK.clamp((ravenFinishDuration-t)/18,0,1);
      ctx.fillStyle='rgba(13,25,48,'+shade*.51+')';
      ctx.fillRect(camera,0,MK.W,MK.H);
      /* Копьё не дублируется: поза plant/victory уже рисует своё. */
    } else if (birds) {
      for (const bird of birds) drawRobotRaven(robotRavenPose(t,bird));
    } else {
      for (let i=0;i<2;i++) {
        /* Вороны слетаются к поваленной жертве с любого расстояния. */
        const launch=20+i*8, arrival=launch+42, leave=151+i*6;
        if (t<launch || t>=ravenFinishDuration-6) continue;
        const side=i===0?-1:1, destX=l.x+side*24;
        let bx=destX, by=MK.GROUND-30;
        let pose='raven_perch';
        if (t<arrival) {
          ({x:bx,y:by,frame:pose}=ravenApproach(t,launch,destX,by,side));
        } else if (t<leave) {
          if ((t+i*6)%12<5) pose='raven_peck';
        } else {
          const flight=t-leave;
          bx=l.x+dir*66+side*(24+flight*3.1);
          by=MK.GROUND-130-flight*4.4;
          pose=['raven_up','raven_level','raven_down'][Math.floor(t/3)%3];
          ctx.globalAlpha=MK.clamp((ravenFinishDuration-t)/25,0,1);
          ctx.fillStyle='rgba(187,221,255,.54)';
          ctx.beginPath();ctx.ellipse(bx-side*12,by+15,6,12,side*.4,0,Math.PI*2);ctx.fill();
        }
        MK.Sprites.drawPart(ctx,'sigrun',pose,bx,by,0,110,t<leave?-side:side);
        ctx.globalAlpha=1;
      }
    }
    ctx.restore();
  }

  function drawFightActor(f, opponent, position, partnerPosition, subtick) {
    const scene=finishState?.ravenScene;
    if (!scene || f!==finishState.loser || f.devourAlpha==null || f.devourAlpha>=1) {
      return MK.Renderer.drawFighter(f,opponent,frameCount,position,partnerPosition,subtick);
    }
    if (f.devourAlpha<=0) {
      /* Тело исчезло: рисуем скелет (если атлас загружен), иначе пустоту. */
      if (MK.Effects?.hasSkeleton?.(f)) {
        /* Скелет лежит на земле: пока тело ещё в полёте
           (смена раунда, перенос камеры) скелет не рисуем,
           чтобы он не висел в воздухе. */
        if (f.y < MK.GROUND-2) return true;
        return MK.Renderer.drawFighter(f,opponent,frameCount,position,partnerPosition,subtick);
      }
      return true;
    }
    /* Жертву сжирают: тело тает до полного исчезновения. */
    ctx.save();
    ctx.globalAlpha=f.devourAlpha;
    const drawn=MK.Renderer.drawFighter(f,opponent,frameCount,position,partnerPosition,subtick);
    ctx.restore();
    return drawn;
  }

  function updateFinishPhase() {
    const f = finishState;
    if (!f) { gameState = 'fight'; return; }

    if (f.phase === 'fatality') {
      f.fatalityElapsed++;
      if (f.jaguarScene) {
        updateJaguarFatality(f);
        return;
      }
      if (f.ravenScene) {
        updateRavenFatality(f);
        return;
      }
      const paired = !!f.pairedFinisher;
      const duration = paired ? f.pairedDuration : MK.FATALITY_DURATION;
      if (f.fatalityElapsed === MK.FATALITY_CUT_FRAME + 24) MK.Sound?.call('fatality');
      /* Небольшой довод к цели на замахе, чтобы клинок/веер попал по шее. */
      if (!paired && !(f.winner.char.finisher && f.winner.char.finisher.rangedFinisher) && f.fatalityElapsed <= 16) {
        const w = f.winner, l = f.loser;
        const near = (w.char.bodyW + l.char.bodyW) * 0.45 + 4;
        const dx = l.x - w.x;
        if (Math.abs(dx) > near) {
          const dir = Math.sign(dx);
          w.x += dir * 4;
          if (Math.abs(l.x - w.x) < near) w.x = l.x - dir * near;
        }
      }
      f.winner.update(f.loser, null);
      f.loser.update(f.winner, null);
      if (paired && f.fatalityElapsed === f.sunImpactTick) {
        /* Момент удара диска: тряска экрана и золотые искры по цели. */
        const lx = f.loser.x, ly = f.loser.y - f.loser.char.bodyH * .45;
        MK.Effects.shake(4);
        for (let i = 0; i < 10; i++) {
          MK.Effects.addParticle(lx, ly,
            (Math.random() * 2 - 1) * 3.2, -Math.random() * 3.4,
            2.5 + Math.random() * 2, 34 + (i % 4) * 6, '#ffd27a', 'spray');
        }
      }
      if (paired && f.fatalityElapsed === f.sunBurstTick) {
        const victim = f.loser, x = victim.x, y = victim.y - victim.char.bodyH * .45;
        victim.finishPose = 'lotus';
        if (victim.char.oil) MK.Effects.addRobotGore(x, y, 48);
        else {
          MK.Effects.addGore(x, y, 12);
          for (let i = 0; i < 36; i++) {
            const angle = (i + Math.random()) * Math.PI / 18;
            const speed = 3 + Math.random() * 8;
            MK.Effects.addParticle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed - 3,
              1.8 + Math.random() * 2.8, 24 + Math.random() * 24,
              i % 3 ? '#9a132c' : '#dc3546', i % 4 ? 'spray' : 'shard');
          }
        }
        MK.Effects.shake(11);
        MK.Audio.finisher();
      }
      if (!paired) {
        finishKeepApart(f);
        if (f.cutDone) f.loser.collapseTick++;
        if (!f.cutDone && f.fatalityElapsed >= MK.FATALITY_CUT_FRAME) severHead(f);
        if (f.bloodFrames > 0) {
          f.bloodFrames--;
          const [neckX,neckY] = collarPosition(f.loser);
          if (f.loser.char.oil) {
            MK.Effects.addOilFountain(neckX, neckY, f.winner.facing, 5, 1.25);
          } else {
            MK.Effects.addBloodFountain(neckX, neckY, f.winner.facing, 5, 1.25);
          }
        }
      }
      MK.Effects.updateParticles();
      MK.Effects.updateShake();
      if (f.fatalityElapsed >= duration) resolveFatality();
      return;
    }

    /* ---- ожидание добивания ---- */
    /* Секретный простой режим: L2+R2 (клавиатура V+Space) запускает
       фаталити без комбинации, если цель уже в зоне добивания. */
    if (f.human && f.phase === 'wait' && simpleFinisher && f.allow &&
        !f.winner.airborne && (finishInRange(f) || f.pairedPossible) &&
        simpleFinisherHeld(f.winner)) {
      startFatality(f);
    } else if (f.human) {
      feedFinishInput(f);
    }
    let winnerInput = null;
    if (f.phase === 'wait') {
      if (f.human) {
        winnerInput = finishInputMovement(MK.Input.state[f.winner.inputKey]);
        // «Вверх» в команде добивания регистрируется до обработки перемещения.
        if (winnerInput && f.allow && f.sequence.includes('up')) winnerInput.up = false;
      } else if (f.allow) {
        const aiMove = finishAiMovement(f);
        if (aiMove) {
          winnerInput = aiMove;
        } else {
          f.aiDelay--;
          if (f.aiDelay <= 0) startFatality(f);
        }
      }
    }
    f.winner.update(f.loser, winnerInput);
    f.loser.update(f.winner, null);
    if (f.winner.state === 'throw' && f.winner.throwMotion) f.winner.stepThrow(f.loser);
    finishKeepApart(f);
    MK.Effects.updateParticles();
    MK.Effects.updateShake();
    if (f.phase === 'wait') {
      f.timer--;
      if (f.timer <= 0) finishTimeout();
    }
  }
  /* -------------------- столкновения бойцов -------------------- */
  function pushApart() {
    /* В воздухе и во время броска не расталкиваем бойцов по горизонтали.
       Иначе цель не может перелететь через бросающего: pushApart
       каждый кадр возвращает её на исходную сторону. Заодно это даёт
       корректный cross-up прыжком. */
    const airborne = player1.airborne || player2.airborne ||
      player1.y < MK.GROUND - 2 || player2.y < MK.GROUND - 2;
    const inThrow = player1.state === 'throw' || player2.state === 'throw' ||
      player1.state === 'thrown' || player2.state === 'thrown';
    if (!airborne && !inThrow) {
      const dx = player2.x - player1.x;
      const minDist = (player1.char.bodyW + player2.char.bodyW) * 0.45;
      if (Math.abs(dx) < minDist) {
        const overlap = minDist - Math.abs(dx);
        const m1 = player1.mass || MK.MASS_DEFAULT;
        const m2 = player2.mass || MK.MASS_DEFAULT;
        const totalMass = m1 + m2;
        const push1 = overlap * (m2 / totalMass); // лёгкий отодвигается сильнее
        const push2 = overlap * (m1 / totalMass);
        const dir = dx > 0 ? 1 : -1;
        player1.x -= dir * push1;
        player2.x += dir * push2;
      }
    }
    player1.x = MK.clamp(player1.x, MK.STAGE_LEFT, MK.STAGE_RIGHT);
    player2.x = MK.clamp(player2.x, MK.STAGE_LEFT, MK.STAGE_RIGHT);
  }

  /* -------------------- конец раунда -------------------- */
  /* Живой проигравший в конце раунда (время вышло, HP меньше, но боец
   * не добит) — возвращается в обычную боевую стойку: сбрасываем dizzy,
   * хитстан, атаку, блок. Мёртвого (нокаут) не трогаем — его позу
   * контролирует фаза добивания (dizzy -> kneel/lie). Победителю позу
   * даёт spriteWinner. В воздухе — не телепортируем: физика доведёт. */
  function settleRoundPose(f, isWinner) {
    if (isWinner || f.isDead) return;
    if (f.airborne || f.y < MK.GROUND - 2) return;
    f.dizzyTimer = 0;
    f.state = 'idle';
    f.stateTimer = 0;
    f.vx = 0;
    f.blocking = false;
    f.blockHigh = false;
    f.blockLow = false;
    f.currentAttack = null;
    f.attackFrame = 0;
    f.attackBuffer = null;
    f.attackBufferTimer = 0;
  }

  function endRound(winner) {
    clearProjectiles();
    // Тайм-аут может прийти до выпуска. Захват не наносит урон после подведения итогов.
    for (const f of [player1,player2]) {
      f.clearSuperEffects();
      if (f.state === 'throw') {
        f.state = 'idle';
        f.throwMotion = null;
      } else if (f.state === 'thrown') {
        f.grabbed = false;
        f.grabbedBy = null;
        f.state = f.airborne ? 'knockdown' : 'idle';
        f.stateTimer = f.airborne ? 20 : 0;
      }
    }
    if (!winner) MK.Sound?.call('draw');
    else if (roundTimer <= 0) MK.Sound?.call('time');
    else if (player1.finishPose !== 'beheaded' && player2.finishPose !== 'beheaded') MK.Sound?.call('victory');

    if (winner === 1) p1Wins++;
    else if (winner === 2) p2Wins++;
    const matchOver = p1Wins >= 2 || p2Wins >= 2;

    /* Победная поза — ОДИН раз за матч, в конце матча. В конце раунда
       победитель возвращается в боевую стойку: иначе стойка показывалась
       дважды за матч («сядет — встанет — опять сядет»). */
    player1.spriteWinner = matchOver && winner === 1;
    player2.spriteWinner = matchOver && winner === 2;
    settleRoundPose(player1, matchOver && winner === 1);
    settleRoundPose(player2, matchOver && winner === 2);
    /* Приземление после боя: победитель в стойке и проигравший в своей
       финишной позе стоят на полу арены — без «висения» в воздухе,
       даже если нокаут застал бойца прыжком. */
    for (const f of [player1, player2]) {
      f.y = MK.GROUND;
      f.vy = 0;
      f.airborne = false;
    }

    const timeUp = roundTimer <= 0;
    if (matchOver) {
      gameState = 'gameOver';
      announceText = (timeUp ? 'ВРЕМЯ ВЫШЛО! ' : '') +
        (winner === 1 ? 'ИГРОК 1 ПОБЕЖДАЕТ!' : (vsMode === 'ai' ? 'КОМПЬЮТЕР ПОБЕЖДАЕТ!' : 'ИГРОК 2 ПОБЕЖДАЕТ!'));
      announceAlpha = 2.5;
      announceTimer = 180;
      if (vsMode === 'net' && MK.Online && MK.Online.reportResult) {
        MK.Online.reportResult(winner === 1 ? 'p1' : 'p2');
      }
    } else {
      round++;
      gameState = 'roundEnd';
      announceText = (timeUp ? 'ВРЕМЯ ВЫШЛО! ' : '') +
        (winner === 1 ? 'РАУНД ЗА ИГРОКОМ 1!' : (winner === 2 ? 'РАУНД ЗА ' + (vsMode === 'ai' ? 'КОМПЬЮТЕРОМ' : 'ИГРОКОМ 2') + '!' : 'НИЧЬЯ!'));
      announceAlpha = 2.0;
      announceTimer = 120;
    }
  }

  /* -------------------- обновление игры -------------------- */
  /* Служебные кнопки геймпада: Options/Menu или PS/Home — главное меню,
     L3 — сброс боя. Работают по edge, а не по удержанию. */
  function openMenuFromPlay() {
    /* Запоминаем, откуда открыли меню: повторное нажатие Menu
       (или «назад») из меню должно вернуть именно в этот бой. */
    menuReturnState = gameState;
    if (gameState === 'finish') finishState = null;
    gameState = 'menu';
    menuPhase = 'p1';
    menuCursor = 0;
    MK.Audio.ui();
  }
  /* Меню, открытое в бою: Menu/назад возвращают в бой, а не в титул. */
  let menuReturnState = null;
  function resumeFromMenu() {
    const back = (menuReturnState && menuReturnState !== 'finish')
      ? menuReturnState : 'fight';
    menuReturnState = null;
    gameState = back;
    MK.Audio.ui();
  }
  /* Клавиатура: Backspace (в приложении Escape) из боя открывает меню —
     иначе с клавиатуры из боя не выйти. Только по edge: удержание в
     меню ничего не делает, цикла «меню-бой» не возникает. */
  let prevBackKey = false;
  function backKeyEdge() {
    const down = IS_APP ? MK.Input.isKeyDown('Escape') : MK.Input.isKeyDown('Backspace');
    const edge = down && !prevBackKey;
    prevBackKey = down;
    return edge;
  }
  function updatePadSystem() {
    const press = MK.Input.padPressed;
    if (!press) return;
    if (press.padMenu) {
      if (gameState === 'fight' || gameState === 'finish' ||
          gameState === 'roundEnd' || gameState === 'gameOver') {
        openMenuFromPlay();
      } else if (gameState === 'select' || gameState === 'keybind' || gameState === 'stage' || gameState === 'secret' || gameState === 'settings' || gameState === 'gamepads') {
        gameState = 'menu';
        menuCursor = 0;
        MK.Audio.ui();
      } else if (gameState === 'menu' && menuReturnState) {
        resumeFromMenu();
      }
    }
    if (backKeyEdge()) {
      if (gameState === 'fight' || gameState === 'finish' ||
          gameState === 'roundEnd' || gameState === 'gameOver') {
        openMenuFromPlay();
      } else if (gameState === 'menu' && menuReturnState) {
        /* Тот же edge: повторное нажатие из меню, открытого в бою,
           возвращает в бой (edge потребляет только это место). */
        resumeFromMenu();
      }
    }
    if (press.padReset && gameState === 'fight') {
      resetFighters();
      announceText = 'РАУНД ' + round;
      announceAlpha = 1.5;
      announceTimer = 90;
      MK.Sound?.round(round, p1Wins === 1 && p2Wins === 1);
    }
  }

  function update() {
    frameCount++;
    MK.Input.tick();
    if (MK.Sound && MK.Input.padState?.connected && (Object.values(MK.Input.pressed.p1).some(Boolean) || Object.values(MK.Input.padPressed).some(Boolean))) MK.Sound.unlock();
    /* Открыто окно онлайн-системы (вход/лобби/аккаунт): экран принадлежит
       оверлею — геймпад и клавиатура за ним не переключают пункты меню. */
    if (MK.Online && MK.Online.isOpen() &&
        (gameState === 'menu' || gameState === 'settings' ||
         gameState === 'roundEnd' || gameState === 'gameOver')) return;
    updatePadSystem();

    /* Если мы зашли в главное меню из другого экрана, обнуляем недобранный
       секретный код. Настройка simpleFinisher при этом остаётся в памяти
       сессии — она сбрасывается только перезапуском страницы. */
    if (gameState === 'menu' && prevGameState !== 'menu') {
      secretCode = [];
      secretCodeLastFrame = -999;
    }
    prevGameState = gameState;

    if (gameState === 'menu') {
      updateMenu();
      return;
    }

    if (gameState === 'secret') {
      updateSecretMenu();
      return;
    }

    if (gameState === 'select') {
      updateSelect();
      return;
    }

    if (gameState === 'versus') {
      updateVersus();
      return;
    }

    if (gameState === 'stage') {
      updateStageMenu();
      return;
    }

    if (gameState === 'keybind') {
      updateKeybind();
      return;
    }

    if (gameState === 'settings') {
      updateSettings();
      return;
    }

    if (gameState === 'gamepads') {
      updateGamepadsMenu();
      return;
    }

    if (gameState === 'finish') {
      MK.Stages?.step(1/60);
      updateFinishPhase();
      return;
    }

    if (gameState === 'fight') {
      MK.Stages?.step(1/60);
      updateFight();
      return;
    }

    if (gameState === 'roundEnd' || gameState === 'gameOver') {
      MK.Stages?.step(1/60);
      if (fatalityCaption && --fatalityCaption.timer <= 0) fatalityCaption = null;
      announceTimer--;
      if (announceTimer <= 0) {
        if (gameState === 'roundEnd') {
          resetFighters();
          gameState = 'fight';
          announceText = 'РАУНД ' + round;
          announceAlpha = 1.5;
          announceTimer = 90;
          MK.Sound?.round(round, p1Wins === 1 && p2Wins === 1);
        } else {
          /* После окончания битвы — не главное меню, а страница
             выбора бойцов в том же режиме, что и закончившийся бой. */
          jaguarRemains = null;
          beginSelect(vsMode);
          menuReturnState = null;
        }
      }
      // всё равно обновляем бойцов (падают)
      if (player1 && player2) stepFighters(null, null);
      MK.Effects.updateParticles();
      MK.Effects.updateShake();
      return;
    }
  }

  /* Секретный код из главного меню: ↑ ↑ ↓ ↓ ← → ◯.
     Это не сохраняется между запусками: после перезагрузки страницы код
     нужно ввести заново. */
  const SECRET_CODE = ['up', 'up', 'down', 'down', 'left', 'right', 'legLo'];

  function feedSecretCode() {
    if (secretCode.length && frameCount - secretCodeLastFrame > 180) secretCode = [];
    const p = menuPressed();
    let token = null;
    if (p.up) token = 'up';
    else if (p.down) token = 'down';
    else if (p.left) token = 'left';
    else if (p.right) token = 'right';
    else if (p.legLo) token = 'legLo';
    if (!token) return false;

    secretCode.push(token);
    if (secretCode.length > SECRET_CODE.length) secretCode.shift();
    secretCodeLastFrame = frameCount;
    if (secretCode.length !== SECRET_CODE.length) return false;
    for (let i = 0; i < SECRET_CODE.length; i++) {
      if (secretCode[i] !== SECRET_CODE[i]) return false;
    }

    simpleFinisher = true;
    secretCode = [];
    secretCodeLastFrame = -999;
    menuCursor = 0;
    gameState = 'secret';
    MK.Audio.announce();
    return true;
  }

  function updateSecretMenu() {
    if (menuBackRequested()) {
      gameState = 'menu';
      menuCursor = 0;
      MK.Audio.ui();
      return;
    }
    const p = menuPressed();
    if (p.left || p.right || p.armLo || p.throw || p.throwForward) {
      simpleFinisher = !simpleFinisher;
      MK.Audio.ui();
    }
  }

  /* Пункты меню настроек (порядок фиксирован). */
  const SETTINGS_ITEMS = ['account', 'quality', 'resolution', 'fullscreen', 'music', 'calls', 'voices', 'blood', 'keybind', 'reset'];

  /* Главный меню: динамический список. «СЕТЕВАЯ ИГРА» появляется сверху
     только после регистрации по почте (см. НАСТРОЙКИ → АККАУНТ). */
  const MENU_TEXT = {
    online: 'СЕТЕВАЯ ИГРА', ai: 'ПРОТИВ КОМПЬЮТЕРА', '2p': '2 ИГРОКА',
    stage: 'ВЫБОР АРЕНЫ', settings: 'НАСТРОЙКИ', keybind: 'НАЗНАЧЕНИЕ КЛАВИШ',
    gamepads: 'ГЕЙМПАДЫ', exit: 'ВЫХОД'
  };
  function menuItemList() {
    const items = [];
    if (MK.Online && MK.Online.isRegistered()) items.push('online');
    items.push('ai', '2p');
    items.push('stage', 'settings', 'keybind', 'gamepads');
    if (IS_APP) items.push('exit');
    return items;
  }
  function menuIndexOf(id) {
    const i = menuItemList().indexOf(id);
    return i >= 0 ? i : 0;
  }

  function isAppMode() { return IS_APP; }

  function menuItemCount() { return menuItemList().length; }

  function beginSelect(mode) {
    vsMode = mode;
    selectedP1 = -1;
    selectedP2 = -1;
    chosenLooks = [null,null];
    menuCursor = 0;
    selectCursorP1 = 0;
    selectCursorP2 = 1;
    selectLockedP1 = false;
    selectLockedP2 = false;
    selectDual = (mode === '2p') && !!(MK.Input.padState && MK.Input.padState.p2Connected);
    menuPhase = selectDual ? 'both' : 'p1';
    gameState = 'select';
  }

  function updateMenu() {
    if (feedSecretCode()) return;
    /* Меню, открытое в бою: ◯ возвращает в бой (клавиатурный edge
       обрабатывает updatePadSystem, иначе edge съедается раньше). */
    if (menuReturnState && padBackPressed()) {
      resumeFromMenu();
      return;
    }

    // навигация: вверх/влево — назад, вниз/вправо — вперёд
    const dir = menuDirection();
    if (dir !== 0) {
      // AI, 2P, Арена, Настройки, Keybind [, Exit только в приложении]
      menuCursor = (menuCursor + dir + menuItemCount()) % menuItemCount();
      MK.Audio.ui();
    }

    // подтвердить: ✕ (K на клавиатуре), Space, Enter или L2 на геймпаде
    const mp = menuPressed();
    if (mp.armLo || mp.throw || mp.throwForward || mp.super) {
      const id = menuItemList()[menuCursor];
      if (id === 'online') {
        if (MK.Online && MK.Online.openLobby) MK.Online.openLobby();
        MK.Audio.ui();
      } else if (id === 'ai') {
        beginSelect('ai');
        MK.Audio.ui();
      } else if (id === '2p') {
        beginSelect('2p');
        MK.Audio.ui();
      } else if (id === 'stage') {
        gameState = 'stage';
        stageCursor = stageIndex;
        MK.Audio.ui();
      } else if (id === 'settings') {
        gameState = 'settings';
        settingsCursor = 0;
        MK.Audio.ui();
      } else if (id === 'keybind') {
        gameState = 'keybind';
        keybindCursor = 0;
        keybindMode = false;
        keybindAction = null;
        keybindWaitRelease = false;
        MK.Audio.ui();
      } else if (id === 'gamepads') {
        gameState = 'gamepads';
        MK.Audio.ui();
      } else if (id === 'exit') {
        // выход: пробуем закрыть окно (в Chrome --app-режиме работает)
        try { if (window.close) window.close(); } catch (e) { }
        gameState = 'menu';
        menuReturnState = null;
        MK.Audio.ui();
      }
    }
  }

  /* -------------------- меню настроек -------------------- */
  function cycleSetting(key, dir) {
    const S = (typeof MK.Settings !== 'undefined') ? MK.Settings : null;
    if (!S) return;
    if (key === 'quality') {
      const opts = S.QUALITY_OPTIONS.map(o => o.id);
      let i = opts.indexOf(S.get('quality'));
      if (i < 0) i = 0;
      i = (i + dir + opts.length) % opts.length;
      S.set('quality', opts[i]);
    } else if (key === 'resolution') {
      const opts = S.RES_OPTIONS.map(o => o.id);
      let i = opts.indexOf(S.get('resolution'));
      if (i < 0) i = 0;
      i = (i + dir + opts.length) % opts.length;
      S.set('resolution', opts[i]);
    } else if (key === 'fullscreen' || key === 'music' || key === 'calls' || key === 'voices' ||
        key === 'blood') {
      S.set(key, !S.get(key));
    }
  }

  function updateSettings() {
    const S = (typeof MK.Settings !== 'undefined') ? MK.Settings : null;
    if (!S) { gameState = 'menu'; menuCursor = menuIndexOf('settings'); return; }

    // назад: ◯ / Esc (приложение) / Backspace (браузер)
    if (menuBackRequested()) {
      gameState = 'menu';
      menuCursor = menuIndexOf('settings');
      MK.Audio.ui();
      return;
    }

    // навигация
    const dir = menuDirection();
    if (dir !== 0) {
      settingsCursor = (settingsCursor + dir + SETTINGS_ITEMS.length) % SETTINGS_ITEMS.length;
      MK.Audio.ui();
    }

    // подтвердить: ✕ (K), Space, Enter или L2
    const mp = menuPressed();
    if (mp.armLo || mp.throw || mp.throwForward || mp.super) {
      const key = SETTINGS_ITEMS[settingsCursor];
      if (key === 'account') {
        if (MK.Online && MK.Online.openAuth) MK.Online.openAuth();
        MK.Audio.ui();
        return;
      } else if (key === 'keybind') {
        gameState = 'keybind';
        keybindCursor = 0;
        keybindMode = false;
        keybindAction = null;
        keybindWaitRelease = false;
        MK.Audio.ui();
        return;
      } else if (key === 'reset') {
        S.reset();
        MK.Audio.ui();
        return;
      } else {
        cycleSetting(key, 1);
        MK.Audio.ui();
        return;
      }
    }
  }

  function updateGamepadsMenu() {
    if (menuBackRequested()) {
      gameState = 'menu';
      menuCursor = menuIndexOf('gamepads');
      MK.Audio.ui();
    }
  }

  function moveSelectCursor(idx, p) {
    const chars = MK.CHARACTERS;
    const cols = 3, total = chars.length, rows = Math.ceil(total / cols);
    if (p.left || p.right) {
      const row = Math.floor(idx / cols), col = idx % cols;
      const rowSize=Math.min(cols,total-row*cols);
      idx = row * cols + (col + (p.right ? 1 : -1) + rowSize) % rowSize;
    }
    if (p.up || p.down) {
      const row = Math.floor(idx / cols), col = idx % cols;
      const nextRow = (row + (p.down ? 1 : -1) + rows) % rows;
      idx = nextRow * cols + col;
      if (idx >= total) idx = total - 1;
    }
    return idx;
  }

  function finishSelect() {
    round = 1;
    p1Wins = 0;
    p2Wins = 0;
    loadFight();
    MK.Audio.ui();
  }

  function updateSelectDual() {
    const p1 = MK.Input.pressed.p1;
    const p2 = MK.Input.pressed.p2;
    const p1Back = backRequested();
    const p2Back = !!(MK.Input.padPressedP2 && MK.Input.padPressedP2.padBack);

    /* Каждый игрок отменяет только свою блокировку; если он ещё не
       выбрал — возврат в главное меню. */
    if (p1Back) {
      if (selectLockedP1) {
        selectLockedP1 = false;
        selectedP1 = -1;
        MK.Audio.ui();
      } else {
        gameState = 'menu';
        menuCursor = 0;
        MK.Audio.ui();
      }
      return;
    }
    if (p2Back) {
      if (selectLockedP2) {
        selectLockedP2 = false;
        selectedP2 = -1;
        MK.Audio.ui();
      } else {
        gameState = 'menu';
        menuCursor = 0;
        MK.Audio.ui();
      }
      return;
    }

    if (!selectLockedP1) {
      const idx1 = moveSelectCursor(selectCursorP1, p1);
      if (idx1 !== selectCursorP1) {
        selectCursorP1 = idx1;
        MK.Audio.ui();
      }
    }
    if (!selectLockedP2) {
      const idx2 = moveSelectCursor(selectCursorP2, p2);
      if (idx2 !== selectCursorP2) {
        selectCursorP2 = idx2;
        MK.Audio.ui();
      }
    }

    if (p1.armHi) toggleLook(0);
    if (p2.armHi) toggleLook(1);

    if (!selectLockedP1 && (p1.armLo || p1.throw || p1.throwForward)) {
      selectedP1 = selectCursorP1;
      selectLockedP1 = true;
      MK.Audio.ui();
    }
    if (!selectLockedP2 && (p2.armLo || p2.throw || p2.throwForward)) {
      selectedP2 = selectCursorP2;
      selectLockedP2 = true;
      MK.Audio.ui();
    }
    if (selectLockedP1 && selectLockedP2) finishSelect();
  }

  function updateSelect() {
    if (selectDual) {
      updateSelectDual();
      return;
    }
    const p = menuPressed();
    /* Назад: ◯ / Esc (приложение) / Backspace (браузер). Если уже выбираем
       второго бойца — возвращаемся к выбору первого, а не выкидываем из меню. */
    if (menuBackRequested()) {
      if (menuPhase === 'p2') {
        menuPhase = 'p1';
        menuCursor = selectedP1 >= 0 ? selectedP1 : 0;
      } else {
        gameState = 'menu';
        menuCursor = 0;
      }
      MK.Audio.ui();
      return;
    }

    /* Влево/вправо меняют
       колонку, вверх/вниз — ряд; курсор всегда остаётся внутри ростера. */
    const idx = moveSelectCursor(menuCursor, p);
    if (idx !== menuCursor) {
      menuCursor = idx;
      MK.Audio.ui();
    }

    if (p.armHi) toggleLook(menuPhase==='p1' ? 0 : 1);

    // подтвердить: ✕ (K), Space или L2
    if (p.armLo || p.throw || p.throwForward) {
      if (menuPhase === 'p1') {
        selectedP1 = menuCursor;
        menuPhase = 'p2';
        /* По умолчанию предлагаем следующего бойца, чтобы старый сценарий
           «ЮМИ против КЕНДЗИ» по-прежнему выбирался одним нажатием. */
        menuCursor = (selectedP1 + 1) % MK.CHARACTERS.length;
        MK.Audio.ui();
      } else if (menuPhase === 'p2') {
        selectedP2 = menuCursor;
        finishSelect();
      }
    }
  }

  function updateStageMenu() {
    // Назад без выбора: ◯ / Esc (приложение) / Backspace (браузер)
    if (menuBackRequested()) {
      gameState = 'menu';
      menuCursor = 2;
      MK.Audio.ui();
      return;
    }

    // навигация по списку арен
    const n = Math.max(1, stageList.length);
    const dir = menuDirection();
    if (dir < 0) {
      stageCursor = (stageCursor - 1 + n) % n;
      MK.Audio.ui();
    } else if (dir > 0) {
      stageCursor = (stageCursor + 1) % n;
      MK.Audio.ui();
    }
    // подтвердить: выбрать арену и выйти в меню
    const mp = menuPressed();
    if (mp.armLo || mp.throw || mp.throwForward || mp.super) {
      stageIndex = stageCursor;
      stageMode = 'fixed';
      MK.Stages.set(stageList[stageIndex] ? stageList[stageIndex].scene_id : null);
      MK.Stages.resetTime();
      gameState = 'menu';
      menuCursor = 2;
      MK.Audio.ui();
    }
  }

  function updateKeybind() {
    /* Назад/отмена: ◯; Esc в приложении, Backspace в браузере.
       В режиме назначения это отменяет ожидание клавиши, иначе выходит
       в главное меню. */
    if (menuBackRequested()) {
      if (keybindMode) {
        keybindMode = false;
        keybindAction = null;
        keybindWaitRelease = false;
      } else {
        gameState = 'menu';
        menuCursor = menuIndexOf('keybind');
        keybindMode = false;
        keybindAction = null;
        keybindWaitRelease = false;
      }
      MK.Audio.ui();
      return;
    }

    // навигация по списку действий
    const dir = menuDirection();
    if (dir < 0) {
      keybindCursor = (keybindCursor - 1 + KEYBIND_ACTIONS.length) % KEYBIND_ACTIONS.length;
      MK.Audio.ui();
    } else if (dir > 0) {
      keybindCursor = (keybindCursor + 1) % KEYBIND_ACTIONS.length;
      MK.Audio.ui();
    }

    // ✕ (armLo) — назначить клавишу для выбранного действия / отмена
    if (menuPressed().armLo) {
      if (keybindMode) {
        // отмена
        keybindMode = false;
        keybindAction = null;
        keybindWaitRelease = false;
        MK.Audio.ui();
      } else {
        keybindMode = true;
        keybindAction = KEYBIND_ACTIONS[keybindCursor];
        // ждём отпускания клавиш: иначе K, которой вошли в режим
        // назначения, тут же забиндится на действие
        keybindWaitRelease = true;
        MK.Audio.ui();
      }
    }

    let keyWasBound = false;

    // если ждём нажатие клавиши для назначения
    if (keybindMode && keybindAction) {
      // проверяем все клавиши
      const allKeys = ['KeyA', 'KeyB', 'KeyC', 'KeyD', 'KeyE', 'KeyF', 'KeyG', 'KeyH', 'KeyI', 'KeyJ', 'KeyK', 'KeyL', 'KeyM',
                       'KeyN', 'KeyO', 'KeyP', 'KeyQ', 'KeyR', 'KeyS', 'KeyT', 'KeyU', 'KeyV', 'KeyW', 'KeyX', 'KeyY', 'KeyZ',
                       'Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9',
                       'Space', 'Enter', 'Escape', 'Backspace', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
                       'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Semicolon', 'Quote', 'Comma', 'Period', 'Slash'];

      if (keybindWaitRelease) {
        // сначала дожидаемся, пока игрок отпустит все клавиши
        let anyDown = false;
        for (const code of allKeys) {
          if (MK.Input.isKeyDown(code)) { anyDown = true; break; }
        }
        if (!anyDown) keybindWaitRelease = false;
      } else {
        for (const code of allKeys) {
          if (MK.Input.isKeyDown(code)) {
            MK.Input.setKeyBinding(keybindAction, code);
            keybindMode = false;
            keybindAction = null;
            keybindWaitRelease = false;
            keyWasBound = true;
            MK.Audio.ui();
            break;
          }
        }
      }
    }

    // R1 (rshift1) — сбросить все привязки
    if (menuPressed().rshift1) {
      MK.Input.resetBindings();
      MK.Audio.ui();
    }

    /* Если в этом кадре назначили клавишу, не выходим из меню
       случайно (например, если назначили Enter или Options). */
    if (keyWasBound) return;

    // Enter / Options (super) — возврат в меню
    if (menuPressed().super) {
      gameState = 'menu';
      menuCursor = menuIndexOf('keybind'); // возврат к пункту "Назначение клавиш"
      keybindMode = false;
      keybindAction = null;
      keybindWaitRelease = false;
      MK.Audio.ui();
    }
  }

  function stepFighters(inputs1, inputs2) {
    const thrower = player1.state === 'throw' ? player1 : player2.state === 'throw' ? player2 : null;
    player1.update(player2, inputs1);
    player2.update(player1, inputs2);
    if (thrower?.state === 'throw' && thrower.throwMotion) {
      thrower.stepThrow(thrower === player1 ? player2 : player1);
    }
  }

  function updateFight() {
    /* --- таймер раунда --- */
    roundTimerFrame++;
    if (roundTimerFrame >= 60) {
      roundTimerFrame = 0;
      roundTimer--;
      if (roundTimer <= 0) {
        // время вышло — побеждает тот, у кого больше здоровья
        if (player1.health > player2.health) endRound(1);
        else if (player2.health > player1.health) endRound(2);
        else endRound(0);
        return;
      }
    }

    /* --- ввод (блокируется на время анонса «РАУНД N», чтобы нажатие,
           подтвердившее выбор бойцов, не «выстреливало» ударом в первый кадр) --- */
    let inputs1 = null, inputs2 = null;

    /* Сетевой бой (lockstep): каждый кадр берём маски вводов из онлайн-модуля.
       Во время анонса ввода нет — как и в локальных режимах. */
    let netInputs = null;
    if (vsMode === 'net' && MK.Online && MK.Online.active()) netInputs = MK.Online.stepFrame();

    if (announceTimer <= 0) {
      if (vsMode === 'net' && netInputs) {
        inputs1 = netInputs.inputs1;
        inputs2 = netInputs.inputs2;
      } else if (vsMode === 'ai') {
        inputs1 = MK.Input.state.p1;
        inputs2 = MK.AI.update(player2, player1, frameCount);
      } else {
        inputs1 = MK.Input.state.p1;
        inputs2 = MK.Input.state.p2;
      }
    }

    /* --- обновление бойцов --- */
    const previousX1 = player1.x;
    const previousX2 = player2.x;
    stepFighters(inputs1, inputs2);
    updateWeighing(player1,player2,previousX2);
    updateWeighing(player2,player1,previousX1);

    /* --- отталкивание --- */
    pushApart();
    // At opposite screen edges, stop only movement that opens the gap.
    const direction = Math.sign(player2.x - player1.x);
    const excess = Math.abs(player2.x - player1.x) - (MK.W - 2 * MK.ARENA_MARGIN);
    if (excess > 0) {
      const firstOut = Math.max(0, direction * (previousX1 - player1.x));
      const secondOut = Math.max(0, direction * (player2.x - previousX2));
      const firstShare = firstOut + secondOut ? firstOut / (firstOut + secondOut) : .5;
      player1.x += direction * excess * firstShare;
      player2.x -= direction * excess * (1 - firstShare);
    }
    // Общая ориентация спрайтов и зон попадания после пересечения.
    if (player1.x !== player2.x) {
      const facing = Math.sign(player2.x - player1.x);
      if (player1.state !== 'throw' && !(player1.state==='attack' && player1.currentAttack?.glide)) player1.facing = facing;
      if (player2.state !== 'throw' && !(player2.state==='attack' && player2.currentAttack?.glide)) player2.facing = -facing;
    }

    /* --- проверки попаданий --- */
    if (player1.breakerSerial !== seenBreakerP1) {
      seenBreakerP1 = player1.breakerSerial;
      showBreaker(player1);
    }
    if (player2.breakerSerial !== seenBreakerP2) {
      seenBreakerP2 = player2.breakerSerial;
      showBreaker(player2);
    }
    maybeSpawnProjectile(player1, player2);
    maybeSpawnProjectile(player2, player1);
    checkHits(player1, player2);
    checkHits(player2, player1);
    updateProjectiles();
    startSuperEffect(player1,player2);
    startSuperEffect(player2,player1);
    updateCopies();
    updatePlasmaWaves();
    updateSpearRecall(player1);
    updateSpearRecall(player2);
    updateValkyrieRush();
    obsidianRings=obsidianRings.filter(ring=>++ring.age<25);
    resolveFaithCounters();

    /* --- эффекты --- */
    MK.Effects.updateParticles();
    MK.Effects.updateShake();

    /* --- аннонсы --- */
    if (announceTimer > 0) {
      announceTimer--;
      if (announceTimer === 8) MK.Sound?.call('fight');
      if (announceTimer < 30) announceAlpha = announceTimer / 30;
    }
    if (comboDisplay.alpha > 0) {
      comboDisplay.alpha -= 0.02;
      comboDisplay.y -= 0.5;
    }

    /* --- конец боя: переходим в Finish Him, а не запускаем добивание сразу --- */
    if (player1.isDead || player2.isDead) {
      if (player1.isDead && player2.isDead) {
        endRound(0);
      } else {
        const dead = player1.isDead ? player1 : player2;
        if ((dead.hitBy?.thrown || dead.hitBy?.backFall) && dead.airborne) return;
        /* Чистый нокаут: последний удар увёл противника глубоко в минус
         * (оверкилл глубже 20% от самого мощного удара) — фазы
         * «Finish Him» нет, раунд завершается сразу. */
        if (dead.cleanKo) endRound(dead === player1 ? 2 : 1);
        else beginFinish();
      }
      return;
    }
  }

  /* -------------------- отрисовка -------------------- */
  let lastStaticFrame=null;
  function render(blend=1) {
    const revision=MK.Renderer.paintVersion();
    const padSig=(MK.Input&&MK.Input.padState)
      ? [MK.Input.padState.count,MK.Input.padState.p2Connected?1:0].join(':')
      : '';
    const staticFrame=gameState==='menu'
      ? ['menu',menuCursor,simpleFinisher,menuItemCount(),padSig,revision].join('|')
      : gameState==='versus'
        ? ['versus',matchLoad.start,matchLoad.done,matchLoad.error,revision].join('|') : null;
    if (staticFrame && staticFrame===lastStaticFrame && !MK.Debug?.isEnabled?.()) return;
    lastStaticFrame=staticFrame;
    /* Каждый кадр чистим весь буфер: поля letterbox'а и края при тряске
       не остаются со старым кадром (серые полосы на планшете). */
    if (MK.Renderer.clearBuffer) MK.Renderer.clearBuffer();
    const shake = MK.Effects.getShakeOffset();
    ctx.save();
    ctx.translate(shake.x, shake.y);

    if (gameState === 'menu') {
      MK.Renderer.drawMainMenu(menuCursor, simpleFinisher, IS_APP);
      ctx.restore();
      return;
    }

    if (gameState === 'secret') {
      MK.Renderer.drawSecretMenu(simpleFinisher);
      ctx.restore();
      return;
    }

    if (gameState === 'select') {
      const looks={indices:selectFighters(),variants:selectVariants()};
      if (selectDual) {
        MK.Renderer.drawSelectScreen(selectedP1, selectedP2, selectCursorP1, 'both', vsMode, {
          dual: true,
          p1Cursor: selectCursorP1,
          p2Cursor: selectCursorP2,
          p1Locked: selectLockedP1,
          p2Locked: selectLockedP2,
          looks
        });
      } else {
        MK.Renderer.drawSelectScreen(selectedP1, selectedP2, menuCursor, menuPhase, vsMode, {looks});
      }
      ctx.restore();
      return;
    }

    if (gameState === 'versus') {
      const {fighters,scene,done,total,error,opts}=matchLoad;
      MK.Renderer.drawVersus(fighters,scene,done/total,error,!!opts.nicks,opts.variants);
      ctx.restore();
      return;
    }

    if (gameState === 'stage') {
      MK.Renderer.drawStageMenu(stageList, stageCursor, stageIndex);
      ctx.restore();
      return;
    }

    if (gameState === 'keybind') {
      MK.Renderer.drawKeybindMenu(KEYBIND_ACTIONS, ACTION_NAMES, keybindCursor, keybindMode, keybindAction);
      ctx.restore();
      return;
    }

    if (gameState === 'settings') {
      MK.Renderer.drawSettings(settingsCursor);
      ctx.restore();
      return;
    }

    if (gameState === 'gamepads') {
      MK.Renderer.drawGamepadsMenu();
      ctx.restore();
      return;
    }

    /* --- бой --- */
    const positions=[drawPosition(player1,blend),drawPosition(player2,blend)];
    const [p1,p2]=positions;
    const subtick=blend-1;
    let camera = p1 && p2 ? MK.cameraFor(p1.x,p2.x) : 0;
    if (finishState?.jaguarScene) {
      const {winnerX,catX}=finishState.jaguarScene;
      const wide=MK.clamp((finishState.fatalityElapsed-jaguarFatality.grip)/
        (jaguarFatality.run-jaguarFatality.grip),0,1);
      camera=MK.lerp(camera,MK.cameraFor(winnerX,catX),wide*wide*(3-2*wide));
    }
    const ravenScene=finishState?.ravenScene;
    const birdFocus=ravenScene?.birds ? ravenScene : fallenRavens;
    if (birdFocus) {
      const centre=birdFocus.victimX;
      const focus=MK.clamp(MK.clamp(camera,centre-MK.W+190,centre-190),
        -MK.ARENA_EXTENSION,MK.ARENA_EXTENSION);
      const settle=ravenScene ? MK.clamp((finishState.fatalityElapsed-20)/42,0,1) : 1;
      camera=MK.lerp(camera,focus,settle*settle*(3-2*settle));
    }
    const sun = finishState?.winner.char.id === 'monk' && finishState.allow && typeof StillSun !== 'undefined';
    if (sun) {
      const {winner, loser, pairedFinisher, fatalityElapsed} = finishState;
      // Pan only when the two fighters cannot fit comfortably in one view.
      const margin = 96;
      const follow = x => Math.max(-MK.ARENA_EXTENSION, Math.min(MK.ARENA_EXTENSION,
        MK.clamp(camera, x - MK.W + margin, x - margin)));
      const travel = pairedFinisher ? StillSun.sample(pairedFinisher.clip.frames, fatalityElapsed).travel : 0;
      camera = follow(winner.x) * (1 - travel) + follow(loser.x) * travel;
    }
    const flower = player1?.finishPose === 'lotus' ? player1 : player2?.finishPose === 'lotus' ? player2 : null;
    if (!sun && flower) {
      camera = MK.clamp(MK.clamp(camera, flower.x - MK.W + 96, flower.x - 96),
        -MK.ARENA_EXTENSION, MK.ARENA_EXTENSION);
    }
    const roundElapsed = Math.min(ROUND_SECONDS - 1/60,
      ROUND_SECONDS - roundTimer + roundTimerFrame/60);
    /* Часы ритуала сквозные через раунды: тела, упавшие в прошлых раундах,
       остаются на площади и копятся весь матч. 99 с = ровно 11 ритуальных
       циклов, поэтому фаза ритуала на границе раундов не прыгает. */
    MK.Renderer.drawStage(camera, roundElapsed + ritualBase);
    ctx.save();
    ctx.translate(-camera, 0);
    /* Кровавые лужи на полу — под бойцами, поверх пола арены. */
    if (MK.BloodFX) MK.BloodFX.drawGround(ctx);
    MK.Effects.drawAshGround?.(ctx);
    if (gameState==='fight') drawSuperField(camera,positions);
    if (finishState?.jaguarScene) drawJaguarFatality(finishState,camera,false);
    if (finishState?.ravenScene) drawRavenFatality(finishState,camera,false);
    let drewPairedFinisher = false;
    if (finishState && finishState.phase === 'fatality' && finishState.pairedFinisher &&
        MK.Sprites && MK.Sprites.drawFinisher) {
      drewPairedFinisher = MK.Sprites.drawFinisher(
        ctx, finishState.winner, finishState.loser, finishState.fatalityElapsed,
        finishState.pairedDuration, finishState.pairedMirror, subtick
      );
    }
    if (!drewPairedFinisher) {
      const p2Throws=player2.state==='throw' && player1.grabbedBy===player2;
      if (p2Throws) {
        if (!drawFightActor(player2,player1,p2,p1,subtick)) drawFightActor(player1,player2,p1,p2,subtick);
      } else if (!drawFightActor(player1,player2,p1,p2,subtick)) {
        drawFightActor(player2,player1,p2,p1,subtick);
      }
    }
    /* Пятна на теле поверх спрайта: тёмные на одежде, красные на коже.
       Тик передаётся — offscreen перерисовывает текущий кадр спрайта. */
    if (MK.BloodFX) {
      if (player1) MK.BloodFX.drawFighterStains(ctx,player1,frameCount,p1,subtick);
      if (player2) MK.BloodFX.drawFighterStains(ctx,player2,frameCount,p2,subtick);
    }
    drawProjectiles();
    if (gameState==='fight') drawSuperFront(positions,subtick);
    if (finishState?.jaguarScene) drawJaguarFatality(finishState,camera,true);
    /* Сцена ягуара окончена, но кот всё ещё на арене: он сидит
       у добычи, пока не начнётся новый раунд или не окончится матч. */
    if (jaguarRemains && !finishState) drawJaguarRemains();
    if (finishState?.ravenScene) drawRavenFatality(finishState,camera,true);
    if (fallenRavens) for (const bird of fallenRavens.birds) drawRobotRaven(bird);
    MK.Effects.drawLightning(ctx);
    /* Старый закешированный effects.js может не иметь новых эффектов;
       не даём одному отсутствующему методу заморозить весь кадр. */
    if (MK.Effects.drawHeads) MK.Effects.drawHeads(ctx);
    MK.Effects.drawAshAir?.(ctx);
    MK.Effects.drawParticles(ctx);
    ctx.restore();
    MK.Renderer.drawHUD(player1, player2, roundTimer, round);

    /* --- Finish Him / Fatality: во время сцены — только подсказки
       ввода; плашка «ФАТАЛИТИ!» появляется уже после сцены. --- */
    if ((gameState === 'finish' || gameState === 'roundEnd' ||
         gameState === 'gameOver') && MK.Renderer.drawFinishPrompt) {
      MK.Renderer.drawFinishPrompt(finishOverlayData());
    }

    /* --- комбо --- */
    if (comboDisplay.alpha > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, comboDisplay.alpha);
      ctx.font = 'bold 24px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = comboDisplay.breaker ? '#55ffff' : '#ffff00';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 3;
      ctx.strokeText(comboDisplay.text, comboDisplay.x, comboDisplay.y);
      ctx.fillText(comboDisplay.text, comboDisplay.x, comboDisplay.y);
      if (comboDisplay.sub) {
        ctx.font = 'bold 14px monospace';
        ctx.fillStyle = comboDisplay.breaker ? '#ffffff' : '#ffd700';
        ctx.strokeText(comboDisplay.sub, comboDisplay.x, comboDisplay.y + 20);
        ctx.fillText(comboDisplay.sub, comboDisplay.x, comboDisplay.y + 20);
      }
      ctx.restore();
    }

    /* --- аннонсы --- */
    if (announceTimer > 0 && announceAlpha > 0) {
      MK.Renderer.drawAnnounce(announceText, Math.min(1, announceAlpha), '#ffd700');
    }

    /* --- управление (подсказка) --- */
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fillRect(0, MK.H - 38, MK.W, 38);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(235,235,235,0.78)';
    const hint1 = 'P1: WASD ход · 2×вперёд бег · 2×вперёд+L выкат-пинок · 2×вперёд+O прокат с копьём · I прямой · S+I апперкот · L лоу-кик · назад+L подсечка · назад+O вертушка · назад+вниз+L подкат · ;+атака оружие · R брейк · Space вперёд · V / ;+Space через себя · Enter супер · Backspace меню';
    const hint2 = 'DualSense: стик ход/прыжок · 2×вперёд бег · 2×вперёд+◯ выкат-пинок · 2×вперёд+△ прокат с копьём · □ прямой · ↓+□ апперкот · ◯ лоу-кик · назад+◯ подсечка · назад+△ вертушка · назад+вниз+◯ подкат · L1+атака оружие · L1+R1 брейк/супер · L2 через себя · R2 вперёд · Options меню';
    /* Автоподгонка: подсказки не должны обрезаться у правого края,
       даже если список команд станет длиннее. */
    let hintSize = 9;
    ctx.font = hintSize + 'px monospace';
    const maxHintW = MK.W - 16;
    while (hintSize > 7 &&
           (ctx.measureText(hint1).width > maxHintW || ctx.measureText(hint2).width > maxHintW)) {
      hintSize -= 0.5;
      ctx.font = hintSize + 'px monospace';
    }
    ctx.fillText(hint1, 8, MK.H - 23);
    ctx.fillText(hint2, 8, MK.H - 8);

    ctx.restore();
  }

  /* -------------------- главный цикл -------------------- */
  const simStep=1000/60;
  let lastLoopMs=0,lastPaint=null,simTime=0;
  let paintPeriod=simStep, highRefresh=false;
  function localCombat() {
    return vsMode!=='net' && ['fight','finish','roundEnd','gameOver'].includes(gameState);
  }
  function rememberPositions() {
    for (const fighter of [player1,player2]) {
      previousPositions.set(fighter,{x:fighter.x,y:fighter.y,facing:fighter.facing});
    }
  }
  function drawPosition(fighter,blend) {
    if (blend===1 || !fighter || finishState?.pairedFinisher) return fighter;
    const previous=previousPositions.get(fighter);
    // Keep camera cuts, side switches and the first foot contact on their original tick.
    if (!previous || previous.facing!==fighter.facing || fighter.landLag===MK.LAND_LAG ||
        Math.abs(previous.x-fighter.x)>48 || Math.abs(previous.y-fighter.y)>48) return fighter;
    return {x:MK.lerp(previous.x,fighter.x,blend),y:MK.lerp(previous.y,fighter.y,blend)};
  }
  function loop(timestamp) {
    /* Дебаг-режим (js/debug.js) может заморозить кадр и прокручивать его
     * по одному для покадровых скриншотов. */
    const gate = (MK.Debug && MK.Debug.frameGate) ? MK.Debug.frameGate() : 'run';
    const timed=typeof performance!=='undefined' && Number.isFinite(timestamp) &&
      Math.abs(performance.now()-timestamp)<5000;
    const interpolate=gate==='run' && timed && lastPaint!==null && localCombat();
    if (interpolate) {
      const elapsed=Math.max(0,timestamp-lastPaint);
      paintPeriod=MK.lerp(paintPeriod,Math.min(2*simStep,elapsed),.28);
      // Fill the extra display frames without adding a tick of visual latency at 60 Hz.
      highRefresh=paintPeriod<simStep*(highRefresh ? .98 : .92);
      simTime=Math.min(4*simStep,simTime+elapsed);
      while (simTime>=simStep-.1 && localCombat()) {
        simTime-=simStep;
        rememberPositions();
        update();
      }
    } else {
      simTime=0;
      paintPeriod=simStep;
      highRefresh=false;
      previousPositions.clear();
      if (gate!=='hold') update();
    }
    lastPaint=timed?timestamp:null;
    /* Замер длительности кадра для governor'а плотности рендера
     * (MK.Renderer.noteFrame): на слабых клиентах снижает DPR. */
    const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if ((gameState==='fight'||gameState==='finish') && MK.Renderer?.noteFrame)
      MK.Renderer.noteFrame(nowMs-lastLoopMs);
    lastLoopMs = nowMs;
    if (gameState === 'menu') MK.Sound?.scene('menu');
    MK.Install?.show(gameState==='menu'&&!MK.Online?.isOpen());
    render(interpolate && highRefresh ? MK.clamp(simTime/simStep,0,1) : 1);
    if (MK.Renderer && MK.Renderer.drawVersionTag) MK.Renderer.drawVersionTag();
    if (MK.Debug && MK.Debug.draw) MK.Debug.draw();
    requestAnimationFrame(loop);
  }

  /* -------------------- запуск -------------------- */
  function start() {
    gameState = 'menu';
    simpleFinisher = false;
    secretCode = [];
    secretCodeLastFrame = -999;
    prevGameState = 'menu';
    refreshStageList();
    /* Применяем сохранённые настройки (качество, разрешение, звук, управление). */
    if (typeof MK.Settings !== 'undefined') {
      MK.Settings.load();
      MK.Settings.applyAll();
    }
    loop();
  }

  /* -------------------- отладочный спавн (использует js/debug.js) -------------------- */
  /* spawn: бой с любыми персонажами в обход меню. finish: сразу фаза
   * фаталити с выбранным победителем. dist: дистанция между бойцами. */
  function debugSpawn(aId, bId, opts) {
    opts = opts || {};
    const ia = MK.CHARACTERS.findIndex(function (c) { return c.id === aId; });
    const ib = MK.CHARACTERS.findIndex(function (c) { return c.id === bId; });
    if (ia < 0 || ib < 0) return false;
    selectedP1 = ia;
    selectedP2 = ib;
    chosenLooks = [null,null];
    vsMode = (opts.vs === 'ai' || opts.vs === 'net') ? opts.vs : '2p';
    round = opts.round || 1;
    p1Wins = 0; p2Wins = 0;
    loadFight(opts);
    return true;
  }
  function debugPlace(dist) {
    previousPositions.clear();
    const cx = MK.W / 2;
    player1.x = cx - dist / 2;
    player2.x = cx + dist / 2;
    player1.y = MK.GROUND;
    player2.y = MK.GROUND;
    player1.vx = player1.vy = 0;
    player2.vx = player2.vy = 0;
  }
  function debugForceFinish(opts) {
    opts = opts || {};
    const winIdx = opts.winner === 2 ? 2 : 1;
    const win = winIdx === 1 ? player1 : player2;
    const lose = winIdx === 1 ? player2 : player1;
    if (opts.dist != null) debugPlace(opts.dist);
    lose.health = 0;
    lose.isDead = true;
    win.health = Math.max(win.health, 1);
    win.isDead = false;
    if (!beginFinish()) return false;
    startFatality(finishState);
    return true;
  }

  return {
    start: start,
    prepareFight: prepareFight,
    matchVariants: matchVariants,
    /* отладка / автотесты */
    getState: function () { return gameState; },
    getFighters: function () { return { p1: player1, p2: player2 }; },
    getMode: function () { return { vsMode: vsMode, round: round, p1Wins: p1Wins, p2Wins: p2Wins }; },
    menuItemsText: function () {
      return menuItemList().map(function (id) { return MENU_TEXT[id]; });
    },
    getUI: function () {
      return {
        menuCursor: menuCursor, menuPhase: menuPhase, stageCursor: stageCursor,
        keybindCursor: keybindCursor, keybindMode: keybindMode,
        settingsCursor: settingsCursor,
        simpleFinisher: simpleFinisher,
        selectedP1: selectedP1, selectedP2: selectedP2,
        p1Cursor: selectCursorP1, p2Cursor: selectCursorP2,
        p1Locked: selectLockedP1, p2Locked: selectLockedP2,
        dualSelect: selectDual,
        charCount: MK.CHARACTERS.length,
        comboText: comboDisplay.text, comboSub: comboDisplay.sub,
        comboAlpha: comboDisplay.alpha, comboBreaker: comboDisplay.breaker,
        announceTimer: announceTimer,
        finishOverlay: finishOverlayData(),
        projectiles: projectiles.length,
        finish: finishState ? {
          phase: finishState.phase,
          pose: finishState.pose,
          allow: finishState.allow,
          human: finishState.human,
          timer: finishState.timer,
          winnerIndex: finishState.winnerIndex,
          inputLog: finishState.inputLog.slice(),
          sequence: finishState.sequence.slice(),
          fatalityElapsed: finishState.fatalityElapsed,
          cutDone: finishState.cutDone,
          inRange: finishInRange(finishState),
          ranged: !!(finishState.winner.char.finisher && finishState.winner.char.finisher.rangedFinisher),
          paired: !!finishState.pairedFinisher,
          pairedDuration: finishState.pairedDuration,
          heads: MK.Effects.heads.length
        } : null
      };
    },
    getProjectiles: function () {
      return projectiles.map(function (p) {
        return { x: p.x, y: p.y, w: p.w, h: p.h, vx: p.vx,
                 heightRange: p.heightRange, style: p.style,
                 ownerKey: p.owner && p.owner.inputKey,
                 targetKey: p.target && p.target.inputKey };
      });
    },
    getStage: function () {
      return { mode: stageMode, index: stageIndex, cursor: stageCursor,
               list: stageList, name: stageName(),
               active: (MK.Stages && MK.Stages.get) ? MK.Stages.get() : null };
    },
    /* хуки для js/debug.js: спавн боя/фаталити, живой finishState */
    debugApi: {
      spawn: debugSpawn,
      place: debugPlace,
      finish: debugForceFinish,
      getFinish: function () { return finishState; },
      remains: function () { return jaguarRemains; },
      setWins: function (a, b) { p1Wins = a; p2Wins = b; }
    }
  };
})();

/* -------------------- запуск при загрузке -------------------- */
window.addEventListener('DOMContentLoaded', function () {
  MK.Game.start();
});
