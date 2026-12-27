'use strict';
/* =========================================================================
 * Crimson Fury — AI: искусственный интеллект для одиночной игры
 *
 * ВАЖНО: decide() возвращает объект в ТОЙ ЖЕ схеме имён действий, что
 * MK.Input.state (left/right/up/down/armHi/armLo/legHi/legLo/lshift1/
 * lshift2/rshift1/weapon/breaker/throw/super). Раньше ИИ возвращал {blkL, blkR,
 * LP, MP, HP, H, L, K, special} — Fighter такие поля не читал, поэтому
 * компьютер не ходил, не бился и не блокировал.
 * ========================================================================= */

MK.AI = (function () {

  /* Уровни сложности */
  const DIFFICULTY = {
    easy: {
      reaction: 45,       // кадров реакции
      aggression: 0.35,   // вероятность атаки
      blockChance: 0.3,   // вероятность блока
      comboChance: 0.2,   // вероятность комбо
      superChance: 0.15,  // вероятность супера
      throwChance: 0.1,
      breakerChance: 0.2,
      finisherChance: 0.1
    },
    normal: {
      reaction: 25,
      aggression: 0.55,
      blockChance: 0.55,
      comboChance: 0.45,
      superChance: 0.35,
      throwChance: 0.2,
      breakerChance: 0.45,
      finisherChance: 0.25
    },
    hard: {
      reaction: 12,
      aggression: 0.75,
      blockChance: 0.75,
      comboChance: 0.7,
      superChance: 0.55,
      throwChance: 0.3,
      breakerChance: 0.75,
      finisherChance: 0.4
    }
  };

  function blankInput() {
    return {
      left: false, right: false, up: false, down: false,
      armHi: false, armLo: false, legHi: false, legLo: false,
      lshift1: false, lshift2: false, rshift1: false, weapon: false, breaker: false,
      throw: false, throwForward: false, throwOver: false, super: false
    };
  }

  let difficulty = 'normal';
  let aiInput = blankInput();
  let inputTimer = 0;
  let nextDecision = 0;

  function setDifficulty(d) {
    if (DIFFICULTY[d]) difficulty = d;
  }

  function reset() {
    aiInput = blankInput();
    inputTimer = 0;
    nextDecision = 0;
  }

  /* Проверка: можно ли действовать */
  function canAct(f) {
    return f.state === 'idle' || f.state === 'walk' || f.state === 'run' || (f.state === 'jump' && f.y < MK.GROUND - 5);
  }

  /* Расстояние до противника */
  function dist(f, opp) {
    return Math.abs(f.x - opp.x);
  }

  /* Противник присел */
  function oppLow(opp) {
    return opp.state === 'crouch' || (opp.state === 'attack' && opp.currentAttack && opp.currentAttack.heightRange === 'low');
  }

  /* Противник в воздухе */
  function oppAir(opp) {
    return opp.y < MK.GROUND - 10;
  }

  function hasRanged(fighter) {
    const atks = fighter.char.attacks || {};
    return ['weaponPoint', 'weaponRise', 'weaponLow', 'weaponTurn'].some(function (id) {
      return atks[id] && atks[id].projectile;
    });
  }

  function fireWeapon(result, fighter, opponent) {
    result.weapon = true;
    if (oppAir(opponent)) {
      result.armHi = true;                 // верхний залп
    } else if (oppLow(opponent)) {
      result.legLo = true;                 // нижний залп в присевшего
    } else {
      const r = Math.random();
      if (r < 0.4) result.armLo = true;    // в корпус
      else if (r < 0.7) result.legLo = true;
      else result.armHi = true;            // в голову
    }
  }

  function incomingProjectile(fighter, opponent) {
    if (!MK.Game || !MK.Game.getProjectiles) return null;
    const list = MK.Game.getProjectiles();
    for (const p of list) {
      if (p.ownerKey !== opponent.inputKey) continue;
      if (Math.abs(p.x - fighter.x) > 260) continue;
      if (p.vx > 0 && p.x > fighter.x) continue;
      if (p.vx < 0 && p.x < fighter.x) continue;
      return p;
    }
    return null;
  }

  /* Можно активировать супер (у персонажей шкала в char.supS) */
  function canSuper(f) {
    return f.meter >= f.char.superCost && !!f.char.supS;
  }

  /* Противник на низком здоровье */
  function canFinisher(f, opp) {
    return opp.health > 0 && opp.health / opp.maxHealth <= (f.char.finisher.healthThreshold || 0.25);
  }

  /* Шаг к противнику */
  function approach(result, fighter) {
    result[fighter.facing === 1 ? 'right' : 'left'] = true;
  }

  /* Шаг назад (блок) */
  function retreat(result, fighter) {
    result[fighter.facing === 1 ? 'left' : 'right'] = true;
  }

  /* Главное решение ИИ */
  function decide(fighter, opponent) {
    const diff = DIFFICULTY[difficulty] || DIFFICULTY.normal;
    const d = dist(fighter, opponent);
    const result = blankInput();

    /* --- комбо-брейкер: если нас комбят и хватает стамины --- */
    if (fighter.state === 'hitstun' && opponent.comboCount >= MK.BREAKER_MIN_COMBO &&
        fighter.stamina >= MK.BREAKER_COST &&
        Math.random() < diff.breakerChance) {
      result.breaker = true;
      return result;
    }

    /* --- если в состоянии, где нельзя действовать --- */
    if (!canAct(fighter)) {
      return result;
    }

    /* --- добивание (низкое здоровье противника) --- */
    if (canFinisher(fighter, opponent) && Math.random() < diff.finisherChance) {
      const ranged = !!(fighter.char.finisher && fighter.char.finisher.rangedFinisher);
      if (d > 80 && !ranged) approach(result, fighter);
      else result.armHi = true;
      return result;
    }

    /* --- супер --- */
    if (canSuper(fighter) && d < 120 && Math.random() < diff.superChance) {
      result.super = true;
      return result;
    }

    /* --- если противник атакует — блокируем или контратакуем --- */
    if (opponent.state === 'attack' && opponent.currentAttack) {
      const oppAtk = opponent.currentAttack;
      const oppInStartup = opponent.attackFrame < oppAtk.startup;

      if (oppInStartup && Math.random() < diff.blockChance) {
        // низкие атаки блокируем присев
        if (oppAtk.heightRange === 'low') result.down = true;
        retreat(result, fighter);
        return result;
      }

      // контратака после блока
      if (!oppInStartup && Math.random() < diff.aggression * 0.5) {
        if (d < 70) result.armLo = true;
        else if (d < 120) result.armHi = true;
        return result;
      }
    }

    /* --- если противник в воздухе — антиэйр --- */
    if (oppAir(opponent) && d < 100 && Math.random() < diff.aggression) {
      result.down = true; result.armHi = true; // апперкот
      return result;
    }

    /* --- если противник присел — подсечка --- */
    if (oppLow(opponent) && d < 90 && Math.random() < diff.aggression) {
      retreat(result, fighter); result.legLo = true;
      return result;
    }

    /* --- бросок (близко): часть бросков — через себя (toss) --- */
    if (d < fighter.char.grabRange && Math.random() < diff.throwChance) {
      if (Math.random() < 0.4) result.throwOver = true;
      else result.throwForward = true;
      return result;
    }

    /* --- подкат: низкий рывок вперёд, если противник не в воздухе --- */
    if (!oppAir(opponent) && d > 55 && d < 120 && Math.random() < 0.12) {
      result.down = true;
      retreat(result, fighter);
      result.legLo = true;
      return result;
    }

    /* --- дальняя стрельба: оружие летит через весь экран --- */
    if (d > 130 && hasRanged(fighter) && Math.random() < diff.aggression * 0.9) {
      fireWeapon(result, fighter, opponent);
      return result;
    }

    /* --- далеко — приближаемся или прыгаем --- */
    if (d > 150) {
      if (Math.random() < 0.3) result.up = true;
      else approach(result, fighter);
      return result;
    }

    /* --- вблизи — атака --- */
    if (Math.random() < diff.aggression) {
      const r = Math.random();
      if (d < 60) {
        // очень близко — быстрые удары
        if (r < 0.15) { result.weapon = true; result.armHi = true; }
        else if (r < 0.4) result.armLo = true;
        else if (r < 0.7) result.rshift1 = true;
        else result.armHi = true;
      } else if (d < 100) {
        // среднее расстояние
        if (r < 0.15) { result.weapon = true; result.legHi = true; }
        else if (r < 0.3) result.armHi = true;
        else if (r < 0.45) result.lshift2 = true;
        else if (r < 0.65) { if(r < 0.55) approach(result,fighter); result.legLo = true; }
        else result.legHi = true;
      } else {
        // дальняя дистанция в зоне атаки
        if (r < 0.4) result.lshift2 = true;
        else if (r < 0.7) result.legHi = true;
        else result.lshift1 = true;
      }
      return result;
    }

    /* --- не атакует — ждём или блокируем --- */
    if (Math.random() < diff.blockChance * 0.5) {
      retreat(result, fighter);
    }
    return result;
  }

  /* Обновление ИИ (вызывается каждый кадр) */
  function update(fighter, opponent, frameCount) {
    inputTimer++;

    /* Снаряд летит быстро: уклоняемся каждый кадр, не дожидаясь
       очередного решения ИИ. Верхний — приседом, нижний — прыжком,
       средний — блоком. */
    const threat = incomingProjectile(fighter, opponent);
    const grounded = !fighter.airborne && fighter.y >= MK.GROUND - 0.5;
    if (threat && grounded &&
        (fighter.state === 'idle' || fighter.state === 'walk' || fighter.state === 'run')) {
      const dodge = blankInput();
      if (threat.heightRange === 'high') dodge.down = true;
      else if (threat.heightRange === 'low') dodge.up = true;
      else retreat(dodge, fighter);
      aiInput = dodge;
      nextDecision = 0;
      return aiInput;
    }

    if (inputTimer >= nextDecision) {
      const diff = DIFFICULTY[difficulty] || DIFFICULTY.normal;
      nextDecision = inputTimer + diff.reaction + Math.floor(Math.random() * 10);
      aiInput = decide(fighter, opponent);
    }

    // атаки — коротким импульсом, чтобы ИИ не залипал на зажатой кнопке
    if (aiInput.armHi || aiInput.armLo || aiInput.legHi || aiInput.legLo ||
        aiInput.lshift1 || aiInput.lshift2 || aiInput.rshift1 ||
        aiInput.breaker) {
      if (inputTimer % 3 === 0) {
        aiInput.armHi = false; aiInput.armLo = false;
        aiInput.legHi = false; aiInput.legLo = false;
        aiInput.lshift1 = false; aiInput.lshift2 = false;
        aiInput.rshift1 = false;
        aiInput.weapon = false;
        aiInput.breaker = false;
      }
    }

    return aiInput;
  }

  return {
    setDifficulty: setDifficulty,
    reset: reset,
    update: update,
    DIFFICULTY: DIFFICULTY
  };
})();
