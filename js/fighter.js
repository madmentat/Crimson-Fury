'use strict';
/* =========================================================================
 * Crimson Fury — Fighter: состояния, физика, удары, хитбоксы, комбо
 * ========================================================================= */

function Fighter(charDef, side, inputKey) {
  this.char = charDef;
  this.physics = charDef.physics || {};
  this.side = side;            // 1 = левый, -1 = правый
  this.inputKey = inputKey;    // 'p1'
  this.health = charDef.maxHealth || 100;
  this.maxHealth = charDef.maxHealth || 100;
  this.mass = (charDef.mass != null) ? charDef.mass : MK.MASS_DEFAULT;
  this.meter = 0;
  this.maxMeter = 100;
  this.stamina = MK.STAMINA_MAX;
  this.maxStamina = MK.STAMINA_MAX;
  this.staminaRegenDelay = 0;

  // позиция и физика
  this.x = side === 1 ? 200 : MK.W - 200;
  this.y = MK.GROUND;
  this.vx = 0;
  this.vy = 0;
  this.facing = side === 1 ? 1 : -1;

  // прыжок (стиль MK3): горизонталь задаётся в момент прыжка,
  // в воздухе сохраняется инерция (слабый air control)
  this.airborne = false;          // боец реально в воздухе
  this.jumpBuffer = 0;            // буфер нажатия «вверх» перед приземлением
  this.jumpDir = 0;               // направление прыжка, зафиксированное в момент отрыва
  this.jumpKind = 'neutral';      // 'neutral' | 'forward' | 'back' | 'hop'
  this.launched = false;          // подброшен чужой атакой (juggle)
  this.landLag = 0;               // кадры восстановления после жёсткого приземления
  this.jumpSpeed = 0;

  // состояние
  this.state = 'idle';
  this.stateTimer = 0;
  this.animFrame = 0;
  this.animTimer = 0;

  // бой
  this.currentAttack = null;
  this.linkedFrom = null;
  this.attackFrame = 0;
  this.hasHit = false;
  this.projectileSpawned = false;
  this.comboCount = 0;
  this.comboTimer = 0;
  this.comboList = [];
  this.comboSeq = [];
  this.comboName = '';
  this.comboApplied = {};
  this.punchWindow = 0;
  this.punchChain = 0;             // сколько прямых подряд попало (лимит MK3 — 4)
  this.punchLock = 0;              // после 4-го прямого — короткий запрет на новый
  this.blockThrowBuffer = null;    // буфер броска, нажатого во время blockstun
  this.blockThrowBufferTimer = 0;
  this.attackBuffer = null;
  this.attackBufferTimer = 0;
  this.edges = {};
  this.lastInputs = {};

  // блок
  this.blocking = false;
  this.blockHigh = false;
  this.blockLow = false;
  this.blockStunLow = false;        // блок пришёл из сидячего блока

  // супер / добивание
  this.superFlash = 0;
  this.roundSupers = new Set();
  this.matchSupers = new Set();
  this.clearSuperEffects();
  this.finisherActive = false;
  this.finisherFrame = 0;
  this.finishPose = null;          // 'stand' | 'kneel' | 'lie' | 'beheaded'
  this.collapsing = false;         // заваливание после истечения окна добивания

  // бросок
  this.grabbed = false;
  this.grabbedBy = null;
  this.throwKind = 'throw';       // 'throw' — вперёд (R2) | 'toss' — через себя (L2)
  this.throwMotion = null;
  this.throwImpactPending = false;
  this.throwPhase = 0;            // фаза броска для парной анимации:
                                  // 0 — захват, 1 — вылет/бросок, 2 — завершение
  this.throwDuration = 0;         // полная длительность броска (кадры)
  this.throwRelease = 0;          // кадр, на котором схваченный отпускается
  this.running = false;           // бежит (двойное нажатие направления вперёд)
  this.runDir = 0;                // направление бега (мигает для анимации)
  this.runTapTimer = 0;           // оставшееся окно после первого тапа вперёд
  this.dblFwdTimer = 0;           // буфер «дабл-тап вперёд» для выкат-пинка
  this.runTimer = MK.RUN_MAX_FRAMES; // запас кадров бега

  // комбо-брейкер и неуязвимость
  this.breakerSerial = 0;           // счётчик успешных брейков (для UI/тестов)
  this.breakerFlash = 0;
  this.invulnTimer = 0;

  // dizzy
  this.dizzyTimer = 0;

  // визуал
  this.flashTimer = 0;
  this.bloodOverlay = 0;
  this.isDead = false;
  /* Палитровый вариант: 0 — обычная одежда, 1 — альтернативная
   * (второй игрок при бое одного персонажа против такого же).
   * В reset() не сбрасывается — вариант живёт столько же, сколько бой. */
  this.variant = 0;
  /* Правила добивания: cleanKo — чистый нокаут (оверкилл глубже 20%
   * от самого мощного удара, фаза «Finish Him» не открывается). */
  this.cleanKo = false;
  this.finishOverkill = 0;
  this.finishPreHealth = -1;

  // для ИИ
  this.aiTimer = 0;
  this.aiDecision = null;
}

Fighter.prototype.reset = function (x) {
  this.roundSupers.clear();
  this.clearSuperEffects();
  this.punchWindow = 0;
  this.punchChain = 0;
  this.punchLock = 0;
  this.blockThrowBuffer = null;
  this.blockThrowBufferTimer = 0;
  this.health = this.maxHealth;
  this.mass = (this.char.mass != null) ? this.char.mass : MK.MASS_DEFAULT;
  this.meter = 0;
  this.stamina = this.maxStamina = MK.STAMINA_MAX;
  this.staminaRegenDelay = 0;
  this.x = x || (this.side === 1 ? 200 : MK.W - 200);
  this.y = MK.GROUND;
  this.vx = 0; this.vy = 0;
  this.state = 'idle';
  this.stateTimer = 0;
  this.currentAttack = null;
  this.linkedFrom = null;
  this.attackFrame = 0;
  this.projectileSpawned = false;
  this.hasHit = false;
  this.comboCount = 0;
  this.comboTimer = 0;
  this.comboList = [];
  this.comboSeq = [];
  this.comboName = '';
  this.comboApplied = {};
  this.attackBuffer = null;
  this.attackBufferTimer = 0;
  this.edges = {};
  this.lastInputs = {};
  this.blocking = false;
  this.blockHigh = false;
  this.blockLow = false;
  this.blockStunLow = false;
  this.grabbed = false;
  this.grabbedBy = null;
  this.dizzyTimer = 0;
  this.flashTimer = 0;
  this.bloodOverlay = 0;
  this.isDead = false;
  this.superFlash = 0;
  this.finisherActive = false;
  this.finisherFrame = 0;
  this.finishPose = null;
  this.collapsing = false;
  this.hitBy = null;
  this.cleanKo = false;
  this.finishOverkill = 0;
  this.finishPreHealth = -1;
  this.airborne = false;
  this.jumpBuffer = 0;
  this.jumpDir = 0;
  this.jumpKind = 'neutral';
  this.launched = false;
  this.landLag = 0;
  this.jumpSpeed = 0;
  this.throwKind = 'throw';
  this.throwPhase = 0;
  this.throwMotion = null;
  this.throwImpactPending = false;
  this.throwDuration = 0;
  this.throwRelease = 0;
  this.running = false;
  this.runDir = 0;
  this.runTapTimer = 0;
  this.dblFwdTimer = 0;
  this.runTimer = MK.RUN_MAX_FRAMES;
  this.breakerSerial = 0;
  this.breakerFlash = 0;
  this.invulnTimer = 0;
};

Fighter.prototype.clearSuperEffects = function () {
  this.faithTimer = 0;
  this.faithCounter = null;
  this.shockTimer = 0;
  this.overheatTimer = 0;
  this.superCast = null;
  this.shackleSegments = 0;
  this.shackleTimer = 0;
  this.weighed = 0;
  this.spearRecall = null;
  this.spearCatch = 0;
  this.aerialPose = null;
};

Fighter.prototype.absorbFaith = function (attacker, retaliate = true) {
  if (!this.faithTimer) return false;
  if (retaliate && attacker && !attacker.isDead && !this.faithCounter) {
    this.faithCounter = attacker;
  }
  return true;
};

Fighter.prototype.movementFactor = function () {
  return (this.shockTimer > 0 ? .94 : 1) * (this.overheatTimer > 0 ? .78 : 1) *
    (this.shackleTimer > 0 ? 1.15 : 1);
};

Fighter.prototype.weakenShackles = function () {
  const rule=this.char.shackles;
  if (!rule || this.shackleTimer || this.isDead || this.health<=0) return;
  if (++this.shackleSegments === rule.segments) this.shackleTimer=rule.duration;
};

Fighter.prototype.receiveDamage = function (amount, attacker) {
  this.health -= amount;
  if (amount>0) {
    this.weakenShackles();
    attacker?.weakenShackles?.();
    if (this.char.weighing) this.weighed=Math.max(0,this.weighed-38);
  }
};

Fighter.prototype.isWeighed = function () {
  return !!this.char.weighing && this.weighed>=this.char.weighing.threshold;
};

Fighter.prototype.damageFactor = function (atk) {
  return (this.shackleTimer>0 ? 1.10 : 1) * (atk?.isSuper && this.isWeighed() ? 1.15 : 1);
};

Fighter.prototype.shieldGuards = function (sourceX) {
  const a=this.currentAttack;
  return this.state==='super' && a?.ability==='shieldCircle' &&
    this.attackFrame>=a.startup && this.attackFrame<a.startup+a.active &&
    (sourceX-this.x)*(this.superCast?.direction||this.facing)>=-this.char.bodyW*.15;
};

Fighter.prototype.armCircleCounter = function (attacker) {
  const a=this.currentAttack, cast=this.superCast;
  if (this.state!=='super' || a?.ability!=='obsidianCircle' || !cast || cast.fired || cast.counterTarget ||
      this.attackFrame<a.startup || this.attackFrame>=a.startup+a.active ||
      !attacker || attacker.isDead || Math.abs(attacker.x-this.x)>a.counterRadius ||
      attacker.y<MK.GROUND-a.counterHeight) return false;
  cast.counterTarget=attacker;
  return true;
};

/* ==================== edge-детект кнопок ====================
 * Атаки в MK срабатывают по нажатию, а не по удержанию: иначе боец
 * бесконечно повторяет удар, пока зажата кнопка. Направления при этом
 * остаются «удерживаемыми» (ходьба, блок, присед).
 * lastInputs хранит прошлый кадр и для клавиатуры, и для ИИ. */
const FIGHTER_INPUT_KEYS = ['left', 'right', 'up', 'down', 'armHi', 'armLo', 'legHi', 'legLo',
  'lshift1', 'lshift2', 'rshift1', 'weapon', 'breaker', 'throw', 'throwForward', 'throwOver', 'super'];

Fighter.prototype.readEdges = function (inputs) {
  if (!this.edges) this.edges = {};
  for (let i = 0; i < FIGHTER_INPUT_KEYS.length; i++) {
    const k = FIGHTER_INPUT_KEYS[i];
    const now = !!(inputs && inputs[k]);
    this.edges[k] = now && !this.lastInputs[k];
    this.lastInputs[k] = now;
  }
};

/* Какой удар вызван текущим нажатием на земле.
 * Порядок важен: команды (оружие, подкат, вперёд+рука) проверяются
 * раньше простых кнопок. Возвращает имя атаки в char.attacks или null. */
Fighter.prototype.resolveGroundAttack = function (inputs) {
  if (!inputs) return null;
  const e = this.edges, atks = this.char.attacks;
  const fwd = this.facing === 1 ? !!inputs.right : !!inputs.left;
  const back = this.facing === 1 ? !!inputs.left : !!inputs.right;
  const down = !!inputs.down;

  /* Оружие (L1 / ;): удерживайте модификатор и нажмите удар. */
  if (inputs.weapon) {
    if (e.armLo && atks.weaponPoint) return 'weaponPoint';
    if (e.armHi && atks.weaponRise) return 'weaponRise';
    if (e.legLo && atks.weaponLow) return 'weaponLow';
    if (e.legHi && atks.weaponTurn) return 'weaponTurn';
    return null;
  }

  /* НАЗАД + ВНИЗ + НОГА ВПЕРЁД — подкат. */
  if (e.legLo && down && back && atks.slide) return 'slide';

  if (e.legLo && down && atks.crouchKick) return 'crouchKick';
  if (e.legLo && back && atks.L) return 'L';
  if (e.legHi && back && atks.K) return 'K';

  if (e.legHi && !down && atks.spearGlide && !this.spearRecall && this.dblFwdTimer>0)
    return 'spearGlide';

  /* ВПЕРЁД + ВПЕРЁД (дабл-тап) + НОГА ВНИЗ — выкат-пинок (MK3):
   * боец катится вперёд на одной ноге, позади остаётся турбулентный
   * вихрь, удар сильнее обычного пинка. Срабатывает и во время бега. */
  if (e.legLo && atks.rollKick && (this.dblFwdTimer > 0 || this.running)) {
    this.dblFwdTimer = 0;
    return 'rollKick';
  }

  if (e.legLo && fwd && atks.driveKick) return 'driveKick';

  /* Командные нормалы. */
  if (this.char.singleHandStrikes && this.state==='attack') {
    const current=this.currentAttack;
    if (e.armHi && back && this.canCancelTo(current,'leftFist')) return 'leftFist';
    if (e.armHi && this.canCancelTo(current,'HP')) return 'HP';
    if (e.armLo && !down && this.canCancelTo(current,'LP')) return 'LP';
  }
  if (e.armLo && fwd && atks.kickLegs) return 'kickLegs';
  if (e.armHi && fwd && atks.bellyPunch) return 'bellyPunch';
  if (e.armHi && down && atks.HP) return 'HP';
  if (e.rshift1 && back && atks.special) return 'special';

  /* После четвёртого прямого подряд (MK3 high punch trick) — короткий
     «стоп-кадр» на новые прямые: цель отлетает, серия сбрасывается. */
  if (this.punchLock > 0 && (e.armHi || e.armLo)) return null;
  if (e.armHi) {
    // Средний удар сохраняет переход в апперкот в именованных сериях.
    if (this.state === 'attack' && !this.currentAttack.facePunch && !this.currentAttack.bodyPunch &&
        this.canCancelTo(this.currentAttack, 'HP')) return 'HP';
    if (this.char.singleHandStrikes) return 'faceLead';
    if (!atks.faceLead || !atks.faceRear) return atks.HP ? 'HP' : null;
    return this.punchWindow > 0 && this.lastLead ? 'faceRear' : 'faceLead';
  }
  if (e.legHi) return atks.H ? 'H' : null;
  if (e.armLo && down && atks.crouchPunch) return 'crouchPunch';
  if (e.armLo) return atks.LP ? 'LP' : null;
  if (e.legLo) return atks.lowKick ? 'lowKick' : (atks.L ? 'L' : null);
  if (e.rshift1) return atks.MP ? 'MP' : null;
  if (e.lshift1) return atks.special ? 'special' : null;
  if (e.lshift2) return atks.K ? 'K' : null;
  return null;
};

/* Воздушные атаки проще: только четыре базовых удара и кик с разворота.
 * Оружие в воздухе не используется, чтобы не смешивать наземные и
 * воздушные серии. */
Fighter.prototype.resolveAirAttack = function () {
  const e = this.edges, atks = this.char.attacks;
  if (e.armHi && atks.HP) return 'HP';
  if (e.armLo && atks.LP) return 'LP';
  if (e.legHi && atks.H) return 'H';
  if (e.legLo && atks.L) return 'L';
  if (e.rshift1 && atks.MP) return 'MP';
  if (e.lshift2 && atks.K) return 'K';
  if (e.lshift1 && atks.special) return 'special';
  return null;
};

Fighter.prototype.canCancelTo = function (current, nextId) {
  if (!current || !nextId) return false;
  if (current.cancelOnlyAfter && this.linkedFrom!==this.char.attacks[current.cancelOnlyAfter]) return false;
  const list = current.cancelInto || [];
  for (let i = 0; i < list.length; i++) if (list[i] === nextId) return true;
  return false;
};

Fighter.prototype.clearCombo = function () {
  this.comboCount = 0;
  this.comboTimer = 0;
  this.comboList = [];
  this.comboSeq = [];
  this.comboName = '';
  this.comboApplied = {};
  this.punchChain = 0;
};

/* ==================== комбо-брейкер ====================
 * Доступен только в hitstun, когда по бойцу уже прошло минимум
 * два удара подряд. Стоит половину стамины. Прерывает атакующего,
 * разводит бойцов и даёт короткую неуязвимость. */
Fighter.prototype.canBreak = function (opponent) {
  if (this.state !== 'hitstun' || this.isDead) return false;
  if (this.stamina < MK.BREAKER_COST) return false;
  if (!opponent || opponent.comboCount < MK.BREAKER_MIN_COMBO) return false;
  return true;
};

Fighter.prototype.tryBreaker = function (opponent) {
  if (!this.canBreak(opponent)) return false;

  this.stamina = Math.max(0, this.stamina - MK.BREAKER_COST);
  this.staminaRegenDelay = MK.STAMINA_REGEN_DELAY + 30;

  const dir = opponent.x >= this.x ? 1 : -1; // от защитника к атакующему
  this.state = 'breaker';
  this.stateTimer = 20;
  this.currentAttack = null;
  this.attackFrame = 0;
  this.hasHit = false;
  this.blocking = false;
  this.blockHigh = false;
  this.blockLow = false;
  this.attackBuffer = null;
  this.attackBufferTimer = 0;
  this.y = MK.GROUND;
  this.vy = 0;
  this.airborne = false;
  this.launched = false;
  this.vx = -dir * 3.2;
  this.invulnTimer = MK.BREAKER_INVULN;
  this.breakerSerial++;
  this.breakerFlash = 24;

  /* Атакующий прерывается и тоже получает короткий стан — это не урон,
   * а окно, чтобы брейкер не превращался в мгновенную контратаку. */
  opponent.currentAttack = null;
  opponent.attackFrame = 0;
  opponent.hasHit = false;
  opponent.state = 'hitstun';
  opponent.stateTimer = 18;
  opponent.vx = dir * 3.6;
  opponent.comboTimer = 0;
  opponent.comboCount = 0;
  opponent.comboList = [];
  opponent.comboSeq = [];
  opponent.comboName = '';
  opponent.comboApplied = {};

  if (MK.Audio && MK.Audio.breaker) MK.Audio.breaker();
  if (MK.Effects && MK.Effects.addHitSpark) MK.Effects.addHitSpark(this.x, this.y - 70);
  if (MK.Effects && MK.Effects.shake) MK.Effects.shake(6);
  MK.vibrate(this.inputKey, 200, 0.9, 0.7);
  return true;
};

/* Хитбокс бойца (тело) */
Fighter.prototype.bodyRect = function () {
  const w = this.char.bodyW || 56;
  const h = this.char.bodyH || 120;
  /* Присед должен опускать голову ниже лица: с высоким ростом (Колян
     142, Робот/Кенджи 134) коэффициент 0.65 оставлял макушку в траектории
     прямого в лицо. 0.55 — присед уходит из-под любого face-удара. */
  const hh = MK.isCrouching(this) ? h * 0.55 : h;
  return { x: this.x - w / 2, y: this.y - hh, w: w, h: hh };
};

/* Хитбокс атаки */
Fighter.prototype.attackRect = function () {
  if (!this.currentAttack || this.attackFrame < this.currentAttack.startup) return null;
  const a = this.currentAttack;
  if (this.attackFrame >= a.startup + a.active) return null;
  if (a.hitbox) return a.hitbox(this);
  if (!a.projectile && (a.weapon || a.isSuper || a.spriteContact)) {
    const contact=MK.Sprites?.contactRect?.(this);
    if (contact) return contact;
  }
  const bx = this.x + this.facing * a.boxX;
  const by = this.y - (this.char.bodyH || 120) * 0.5 + a.boxY;
  return { x: bx - a.boxW / 2, y: by - a.boxH / 2, w: a.boxW, h: a.boxH };
};

/* Начало атаки */
Fighter.prototype.startAttack = function (atkDef, linkedFrom=null) {
  if (!atkDef) return false;
  if (this.spearRecall && atkDef.spear) {
    atkDef=this.char.attacks[atkDef.withoutSpear];
    if (!atkDef) return false;
  }
  if (this.state === 'hitstun' || this.state === 'blockstun' || this.state === 'knockdown' ||
      this.state === 'getup' || this.state === 'thrown' || this.state === 'finisher' ||
      this.state === 'dizzy' || this.state === 'super' || this.state === 'throw' ||
      this.state === 'breaker' || this.state === 'fatality') return false;
  /* Выстрел стоит стамины: пустая шкала гасит спам-стрельбу — атака
     просто не начинается, пока стамины меньше стоимости. */
  if (atkDef.staminaCost && this.stamina < atkDef.staminaCost) return false;
  // Общая очередь рук для лица и корпуса. Меняем руку при старте, не при вводе.
  const body = atkDef.bodyPunch && !this.airborne;
  this.lastLead = body ? !(this.punchWindow > 0 && this.lastLead) : atkDef === this.char.attacks.faceLead;
  this.punchWindow = body || atkDef.facePunch ? 32 : 0;
  this.currentAttack = atkDef;
  this.linkedFrom = linkedFrom;
  MK.Sound?.voice(this, 'attack');
  this.attackFrame = 0;
  this.hasHit = false;
  this.projectileSpawned = false;
  this.state = 'attack';
  this.running = false;
  this.blocking = false;
  this.blockHigh = false;
  this.blockLow = false;
  this.attackBuffer = null;
  this.attackBufferTimer = 0;
  this.jumpBuffer = 0;
  this.runTapTimer = 0;
  this.dblFwdTimer = 0;
  if (atkDef.staminaCost) {
    this.stamina = Math.max(0, this.stamina - atkDef.staminaCost);
    /* Выстрел дополнительно блокирует восстановление на 24 кадра:
       без паузы спам стрельбы снова стал бы бесплатным. */
    this.staminaRegenDelay = MK.STAMINA_REGEN_DELAY + (atkDef.projectile ? 24 : 0);
  }
  return true;
};

/* Смерть от удара/броска: единая анимация падения. */
Fighter.prototype.markDead = function () {
  this.health = 0;
  this.isDead = true;
  this.state = 'knockdown';
  this.stateTimer = 60;
  if (!this.hitBy?.backFall) {
    this.vy = -6;
    this.vx = this.facing * -4;
  }
  this.airborne = true;
  this.launched = false;
};

/* Получить урон */
Fighter.prototype.takeHit = function (atk, attacker, blocked, bonus, guardBreak) {
  if (this.isDead || this.invulnTimer > 0 || this.absorbFaith(attacker,!atk.faithCounter)) return;
  blocked = blocked && !atk.unblockable;
  if (atk.shockFrames) {
    if (blocked) return;
    this.shockTimer = Math.max(this.shockTimer,atk.shockFrames);
    this.finishPreHealth = this.health;
    this.receiveDamage(atk.fixedDamage,attacker);
    this.flashTimer = 4;
    if (this.health <= 0) {
      this.cleanKo = false;
      this.finishOverkill = Math.max(0,-this.health);
      this.hitBy = {heightRange:'mid'};
      this.markDead();
    }
    return;
  }
  this.punchWindow = 0;
  this.throwImpactPending = false;
  if (this.state === 'thrown') {
    this.grabbed = false;
    this.grabbedBy = null;
  }
  this.throwMotion = null;
  /* Пробитие блока финальным ударом комбо (guardBreak) идёт через ветку
   * непокрытого попадания ниже: уменьшенный урон + сбивание в hitstun.
   * Обычный блок — кропалика + blockstun. */
  if (blocked && !guardBreak) {
    /* Через блок проходят только «кропалики»: 1 HP за обычный удар
       и 2 HP за супер (конкретный удар может переопределить chipDmg). */
    const preHealth = this.health;
    this.receiveDamage(atk.chipDmg > 0
      ? atk.chipDmg
      : (atk.isSuper ? MK.CHIP_DAMAGE_SUPER : MK.CHIP_DAMAGE),attacker);
    // чип-урон может добить — раньше это вечно висело с health <= 0
    if (this.health <= 0) {
      this.finishPreHealth = preHealth;
      this.finishOverkill = Math.max(0, -this.health);
      this.cleanKo = this.finishOverkill > MK.FINISH_OVERKILL_MAX;
      this.hitBy = {
        heightRange: atk.heightRange, launch: 0, knockdown: false,
        punch: atk.facePunch ? 'hit_face' : (atk.bodyPunch ? 'hit_torso' : null),
        blocked: true, heavy: !!atk.heavyFinisher
      };
      this.markDead();
      MK.Audio.hit(false);
      MK.Sound?.voice(this, 'heavy');
      return;
    }
    this.state = 'blockstun';
    this.stateTimer = atk.blockstun || 8;
    /* Блок держит место: раньше отблокированный удар отбрасывал vx
       и персонаж «ехал» назад всё время blockstun. */
    this.vx = 0;
    /* Сидячий блок остаётся сидячим: позы blockstun и восстановление
       берут low_block/присед, чтобы персонаж не вскакивал на урон. */
    this.blockStunLow = this.blockLow;
    this.blocking = false;
    MK.Audio.block();
    return;
  }
  let dmg = (atk.dmg || 0) + (bonus || 0);
  if (blocked && guardBreak) {
    /* Пробитие блока финальным ударом комбо: кропалика плюс 40% урона
     * удара. противник сбивается в hitstun (обычная ветка ниже). */
    const chip = atk.chipDmg > 0
      ? atk.chipDmg
      : (atk.isSuper ? MK.CHIP_DAMAGE_SUPER : MK.CHIP_DAMAGE);
    dmg = chip + Math.round(dmg * MK.GUARD_BREAK_RATIO);
  }
  /* Пропорциональный масштаб всех ударов: бои длиннее (MK.DAMAGE_SCALE). */
  const damageFactor=attacker?.damageFactor?.(atk) ?? 1;
  dmg = atk.exactDamage ?? (blocked && guardBreak && atk.guardChip ? atk.guardChip
    : atk.healthPct ? Math.round(this.maxHealth*atk.healthPct*damageFactor)
    : Math.max(1, Math.round(dmg*MK.DAMAGE_SCALE*damageFactor)));
  const preHealth = this.health;
  this.receiveDamage(dmg,attacker);
  this.flashTimer = 12;
  MK.Audio.hit(dmg > 15);
  MK.Sound?.voice(this, dmg > 15 || this.health <= 0 ? 'heavy' : 'hurt');
  MK.vibrate(this.inputKey, 80, 0.7, 0.3);
  this.clearCombo();
  this.currentAttack = null;
  this.attackFrame = 0;
  this.hasHit = false;
  this.attackBuffer = null;
  this.attackBufferTimer = 0;
  this.blockThrowBuffer = null;
  this.blockThrowBufferTimer = 0;

  const weight=MK.massRatio(attacker?.mass,this.mass);
  this.vx = -this.facing*(atk.pushX || 3)*weight;
  this.state = 'hitstun';
  this.stateTimer = atk.hitstun;
  // У подбросов, подсечек и подкатов своя траектория. Сильные
  // горизонтальные попадания валят на спину, если хватает импульса.
  const hardHit=atk.vortex || atk.knockdown || (atk.dmg>=16 && atk.pushX>=6 && !atk.guardCrush);
  const backForce=(!atk.launch && !atk.sweep && !atk.slide && !atk.projectile)
    ? (atk.knockback ?? (hardHit ? (atk.pushX || 3) : 0)) : 0;
  const impulse=backForce*weight;
  const backFall=weight>=.55 && impulse>=4.2;
  /* сохраняем инфу об атаке для выбора анимации hitstun */
  this.hitBy = {
    heightRange: atk.heightRange, launch: atk.launch || 0, dmg: dmg,
    punch: atk.facePunch ? 'hit_face' : atk.bodyPunch && !attacker?.airborne ? 'hit_torso' : null,
    legContact: !!atk.legContact, knockdown: backFall || (!!atk.knockdown && !backForce),
    sweep: !!atk.sweep, slide: !!atk.slide, backFall,
    heavy: backFall || !!atk.heavyFinisher
  };
  if (atk.launch) {
    /* Дальность/высота подброса зависит от массы атакующего и цели:
     * тяжёлый робот швыряет лёгкую Юми далеко и высоко. */
    const ls = MK.launchScale ? MK.launchScale(attacker && attacker.mass, this.mass) : 1;
    this.vy = atk.launch * ls;
    // подброс = полёт: launched разрешает juggle (повторный подброс в воздухе)
    if (this.vy < 0) { this.airborne = true; this.launched = true; }
  } else if (backFall) {
    const away=Math.sign(this.x-(attacker?.x??this.x)) || -this.facing;
    this.state = 'knockdown';
    this.stateTimer = 34;
    this.vy = -MK.clamp(2+impulse*.38,3.8,7.6);
    this.vx = away*MK.clamp(impulse*1.24,5.2,19);
    this.airborne = true;
    this.launched = false;
  } else if (atk.knockdown && !backForce) {
    /* Подсечка/подкат: цель падает, затем встаёт. */
    this.state = 'knockdown';
    this.stateTimer = 34;
    this.vy = atk.sweep ? -6 : -4.5;
    this.vx *= 1.6;
    this.airborne = true;
    this.launched = false;
  }

  if (this.health <= 0) {
    /* Правило «на соплях»: оверкилл в минус не глубже 20% от урона
     * самого мощного удара — открывается фаза добивания; глубже —
     * чистый нокаут (game.js смотрит cleanKo и завершает раунд). */
    this.finishPreHealth = preHealth;
    this.finishOverkill = Math.max(0, -this.health);
    this.cleanKo = this.finishOverkill > MK.FINISH_OVERKILL_MAX;
    this.markDead();
  }
};

/* R2 оставляет соперника впереди, L2 перебрасывает через плечо. */
Fighter.prototype.tryGrab = function (opponent, kind) {
  if (!opponent || this.airborne || this.landLag > 0 || this.state === 'hitstun' || this.state === 'knockdown' ||
      this.state === 'thrown' || this.state === 'throw' || opponent.isDead || opponent.airborne ||
      opponent.invulnTimer || ['thrown','throw','hitstun','knockdown','getup'].includes(opponent.state)) return false;
  const dx = opponent.x - this.x;
  if (Math.abs(dx) >= (this.char.grabRange || 70) || Math.abs(opponent.y - this.y) >= 40) return false;
  if (opponent.absorbFaith(this) || opponent.armCircleCounter(this) || opponent.shieldGuards(this.x)) return false;

  this.throwKind = kind === 'toss' ? 'toss' : 'throw';
  const style = this.throwKind === 'toss' ? 'toss' :
    this.spearRecall ? 'trip' : (this.char.forwardThrow || 'trip');
  const move = MK.THROW_MOVES[style];
  this.facing = Math.sign(dx) || this.facing;
  this.throwMotion = {style, dir:this.facing, startX:this.x, gap:Math.abs(dx)};
  this.throwRelease = move.release;
  this.throwDuration = this.stateTimer = move.total;
  this.throwPhase = 0;
  this.clearCombo();
  this.state = 'throw';
  this.currentAttack = null;
  this.running = false;
  this.vx = this.vy = 0;
  this.attackBuffer = null;
  this.attackBufferTimer = 0;

  opponent.grabbed = true;
  opponent.grabbedBy = this;
  opponent.state = 'thrown';
  opponent.stateTimer = move.release;
  opponent.throwKind = this.throwKind;
  opponent.currentAttack = null;
  opponent.attackFrame = 0;
  opponent.hasHit = false;
  opponent.attackBuffer = null;
  opponent.attackBufferTimer = 0;
  opponent.blockThrowBuffer = null;
  opponent.blockThrowBufferTimer = 0;
  opponent.blocking = opponent.blockHigh = opponent.blockLow = false;
  opponent.launched = false;
  opponent.throwImpactPending = false;
  opponent.vx = opponent.vy = 0;
  MK.Audio.throwSfx();
  MK.Sound?.voice(this, 'throw');
  return true;
};

/* Один шаг на пару после обновления ввода и движения обоих бойцов. */
Fighter.prototype.stepThrow = function (victim) {
  const motion = this.throwMotion;
  const move = MK.THROW_MOVES[motion.style];
  this.stateTimer--;
  const elapsed = this.throwDuration - this.stateTimer;
  if (elapsed <= move.release && victim.grabbedBy === this && victim.state === 'thrown') {
    const next = move.pose.findIndex(p => p[0] >= elapsed);
    const [frameA, stepA, gapA, liftA] = move.pose[next-1];
    const [frameB, stepB, gapB, liftB] = move.pose[next];
    const f = (elapsed-frameA)/(frameB-frameA);
    const blend = f*f*(3-2*f);
    const lerp = (a,b) => a+(b-a)*blend;
    const width = this.char.bodyW + victim.char.bodyW;
    const grip = motion.dir * lerp(gapA === null ? motion.gap : width*gapA, width*gapB);
    const advance = motion.dir * lerp(stepA,stepB);
    this.x = MK.clamp(motion.startX + advance,
      MK.STAGE_LEFT - Math.min(0,grip), MK.STAGE_RIGHT - Math.max(0,grip));
    this.y = MK.GROUND;
    victim.x = this.x + grip;
    victim.y = MK.GROUND - lerp(liftA,liftB);
    victim.airborne = victim.y < MK.GROUND;
    victim.stateTimer = move.release - elapsed;
    if (elapsed === move.release) this.releaseThrow(victim, move);
  } else if (elapsed <= move.release) {
    this.stateTimer = Math.min(this.stateTimer, 5);
  }
  if (this.stateTimer <= 0) {
    this.state = 'idle';
    this.throwPhase = 2;
    this.throwMotion = null;
  }
};

Fighter.prototype.releaseThrow = function (victim, move) {
  const {style,dir} = this.throwMotion;
  this.throwPhase = 1;
  victim.grabbed = false;
  victim.grabbedBy = null;
  victim.clearCombo();
  const baseDamage = (this.throwKind === 'toss' ? this.char.tossDmg : this.char.throwDmg)
    ?? (move.juggle ? 14 : 11);
  const dmg = Math.round(baseDamage*this.damageFactor());
  victim.finishPreHealth = victim.health;
  victim.finishOverkill = Math.max(0, dmg-victim.health);
  victim.receiveDamage(dmg,this);
  victim.health = Math.max(0,victim.health);
  victim.isDead = victim.health === 0;
  victim.cleanKo = false;

  const weight = MK.massRatio(this.mass,victim.mass);
  const launch = MK.launchScale(this.mass,victim.mass);
  victim.vx = dir * move.vx * weight;
  const vertical = move.juggle ? MK.clamp(Math.sqrt(launch),.53,1.08)
    : move.bounce ? 1 : MK.clamp(.72 + .28*weight,.76,1.3);
  victim.vy = move.vy * vertical;
  victim.airborne = true;
  victim.launched = !!move.juggle && !victim.isDead;
  victim.state = victim.launched ? 'hitstun' : 'knockdown';
  victim.stateTimer = victim.launched ? 26 : 60;
  victim.facing = move.juggle ? dir : -dir;
  victim.hitBy = {heightRange:'mid', launch:victim.vy, dmg, thrown:true, throwStyle:style,
    knockdown: !move.juggle};
  victim.throwImpactPending = true;
  victim.flashTimer = move.bounce ? 0 : 7;
  if (!move.bounce) {
    MK.Audio.hit(dmg > 12);
    MK.Sound?.voice(victim, 'heavy');
  }
  if (style === 'chest') {
    MK.Effects?.addHitSpark(victim.x, victim.y - victim.char.bodyH*.62);
  }
  this.addMeter(16);
  victim.addMeter(9);
};

Fighter.prototype.throwImpact = function () {
  const move = MK.THROW_MOVES[this.hitBy?.throwStyle];
  if (!move || !this.throwImpactPending) return false;
  this.throwImpactPending = false;
  MK.Effects?.shake(move.impact);
  MK.vibrate(this.inputKey, 100, move.bounce ? .9 : .5, .4);
  if (move.bounce) {
    MK.Audio.hit(true);
    MK.Sound?.voice(this, 'heavy');
    MK.Effects?.addHitSpark(this.x, MK.GROUND-4);
    if (!this.isDead) {
      this.vy = move.bounce;
      this.airborne = true;
      this.vx *= .45;
    }
  }
  if (this.state === 'knockdown') this.stateTimer = move.down + (this.airborne ? 12 : 0);
  return true;
};

/* ==================== физика полёта (общая для всех состояний) ====================
 * Возвращает true, если в этом кадре произошло приземление.
 * Воздух: vx сохраняется (инерция), слабый air control по направлению;
 * vy — гравитация, зависящая от массы бойца. При приземлении vx гасится
 * трением. Тяжёлые падают быстрее, лёгкие «висят» дольше. */
Fighter.prototype.physicsStep = function (inputDir) {
  this.y += this.vy;
  this.vy += (MK.gravityFor ? MK.gravityFor(this.mass) : MK.GRAVITY) *
    (this.physics.gravityScale != null ? this.physics.gravityScale : 1);
  const steering = this.airborne && !this.launched && (this.state === 'jump' || this.state === 'attack');
  this.x += this.vx * (steering ? this.movementFactor() : 1);

  if (this.y < MK.GROUND) {
    this.airborne = true;
    // air control: можно лишь СЛАБО корректировать направление,
    // инерция прыжка/подброса сохраняется (MK3: направление задаётся
    // в момент прыжка, а не удержанием стика)
    if (inputDir !== 0 && !this.launched) {
      this.vx = MK.clamp(this.vx + inputDir * MK.AIR_CONTROL, -MK.AIR_MAX_SPEED, MK.AIR_MAX_SPEED);
    }
    this.vx *= MK.FRICTION_AIR;
    return false;
  }

  // приземление
  this.y = MK.GROUND;
  this.vy = 0;
  const wasAirborne = this.airborne;
  this.airborne = false;
  this.launched = false;
  this.vx *= MK.FRICTION_GROUND;
  if (Math.abs(this.vx) < 0.15) this.vx = 0;
  return wasAirborne;
};

/* ==================== ЖЁСТКИЙ ДЖОЙСТИК-СТОП (anti-freeze) ====================
 * Если персонаж «завис» в воздухе дольше разумного (vy≈0 при y<GROUND —
 * баг старых состояний или мод), принудительно запускаем падение. */
Fighter.prototype.antiFreeze = function () {
  if (this.airborne && this.y < MK.GROUND && Math.abs(this.vy) < 0.05) {
    this.vy = 1.0; // лёгкий толчок вниз — гравитация дотянет
  }
};
/* Обновление состояния */
Fighter.prototype.update = function (opponent, inputs) {
  const dirL=!!inputs?.left, dirR=!!inputs?.right;
  const moveDir=dirR ? 1 : dirL ? -1 : 0;
  if (this.flashTimer > 0) this.flashTimer--;
  if (this.spearCatch>0) this.spearCatch--;
  if (this.superFlash > 0) this.superFlash--;
  if (this.breakerFlash > 0) this.breakerFlash--;
  if (this.invulnTimer > 0) this.invulnTimer--;
  if (this.faithTimer > 0) this.faithTimer--;
  if (this.shackleTimer>0 && --this.shackleTimer===0) this.shackleSegments=0;
  if (this.shockTimer > 0) this.shockTimer--;
  if (this.overheatTimer > 0 &&
      !(this.state === 'super' && this.currentAttack?.ability === 'overload')) this.overheatTimer--;
  if (this.punchWindow > 0) this.punchWindow--;
  if (this.punchLock > 0) this.punchLock--;
  if (this.dblFwdTimer > 0) this.dblFwdTimer--;
  if (this.blockThrowBufferTimer > 0) this.blockThrowBufferTimer--;
  this.readEdges(inputs);
  if (this.aerialPose) return;
  /* В MK3 движения можно буферизовать во время блока. Здесь это
     позволяет после blockstun сразу прыгнуть или сделать бросок. */
  if (this.state === 'blockstun' && inputs) {
    if (this.edges.up) this.jumpBuffer = MK.JUMP_INPUT_WINDOW;
    if (this.edges.throwForward || this.edges.throwOver) {
      const mod = (MK.Input && MK.Input.throwModifier) ? MK.Input.throwModifier(this.inputKey) : false;
      this.blockThrowBuffer = (this.edges.throwOver || mod) ? 'toss' : 'throw';
      this.blockThrowBufferTimer = 30;
    }
  }
  this.antiFreeze();

  /* ==================== мёртвый: падение, добивание ==================== */
  if (this.isDead) {
    /* Во время Finish Him проигравший стоит/качается, стоит на коленях
       или лежит. Позу и таймер контролирует игровая фаза добивания. */
    if (this.finishPose) {
      this.vx = 0;
      this.vy = 0;
      this.airborne = false;
      this.launched = false;
      this.y = MK.GROUND;
      this.x = MK.clamp(this.x, MK.STAGE_LEFT, MK.STAGE_RIGHT);
      return;
    }
    // анимация добивания: таймер тикает, иначе раунд не закончится никогда
    if (this.finisherActive) {
      this.finisherFrame++;
      this.stateTimer--;
      this.physicsStep(0);
      if (this.stateTimer <= 0) this.finisherActive = false;
      return;
    }
    this.stateTimer--;
    if (this.physicsStep(0)) this.throwImpact();
    this.x = MK.clamp(this.x, MK.STAGE_LEFT, MK.STAGE_RIGHT);
    return;
  }

  // таймер комбо
  if (this.comboTimer > 0) {
    this.comboTimer--;
    if (this.comboTimer <= 0) {
      this.clearCombo();
    }
  }

  /* Стамина восстанавливается, только если боец не бежит. Бег тратит её
     и сам выставляет задержку восстановления в ветке бега. */
  if (this.staminaRegenDelay > 0) {
    this.staminaRegenDelay--;
  } else if (!this.running && this.stamina < this.maxStamina) {
    const regen = (this.physics.staminaRegen != null ? this.physics.staminaRegen : MK.STAMINA_REGEN);
    this.stamina = Math.min(this.maxStamina, this.stamina + regen);
  }

  // dizzy
  if (this.dizzyTimer > 0) {
    this.dizzyTimer--;
    this.state = 'dizzy';
    this.blocking = false;
    this.blockHigh = false;
    this.blockLow = false;
    this.physicsStep(0);
    this.x = MK.clamp(this.x, MK.STAGE_LEFT, MK.STAGE_RIGHT);
    if (this.dizzyTimer <= 0) { this.state = 'idle'; this.vx = 0; }
    return;
  }

  /* ==================== комбо-брейкер ====================
   * Срабатывает только по свежему нажатию, пока боец в hitstun,
   * атакующий уже успел провести минимум 2 удара, и хватает стамины. */
  if (this.state === 'hitstun' && this.edges.breaker && this.tryBreaker(opponent)) {
    return;
  }
  if (this.state === 'breaker') {
    this.stateTimer--;
    this.physicsStep(0);
    this.x = MK.clamp(this.x, MK.STAGE_LEFT, MK.STAGE_RIGHT);
    if (this.stateTimer <= 0) {
      this.state = 'idle';
      this.vx = 0;
    }
    return;
  }

  if (this.state === 'throw') return;
  if (this.state === 'thrown') {
    if (this.grabbedBy?.state !== 'throw') {
      this.grabbed = false;
      this.grabbedBy = null;
      this.state = this.airborne ? 'knockdown' : 'idle';
      this.stateTimer = this.airborne ? 20 : 0;
      this.vy = this.airborne ? 2 : 0;
    }
    return;
  }

  /* ==================== hitstun / blockstun / knockdown / getup ==================== */
  if (this.state === 'hitstun' || this.state === 'blockstun' || this.state === 'knockdown' || this.state === 'getup') {
    this.stateTimer--;
    const landed = this.physicsStep(0);
    const throwImpact = landed && this.throwImpact();
    if (landed && !throwImpact && !this.hitBy?.thrown && this.state === 'knockdown') {
      if (this.hitBy?.backFall) {
        this.stateTimer = 10;
        this.vx*=.38;
        MK.Audio.land();
      } else {
        this.stateTimer = MK.GETUP_TICKS;
        this.state = 'getup';
      }
    }
    if (this.stateTimer <= 0 && !this.airborne) {
      if (this.state === 'knockdown' && (this.hitBy?.thrown || this.hitBy?.backFall)) {
        this.state = 'getup';
        this.stateTimer = MK.GETUP_TICKS;
        return;
      }
      const staysLow=this.blockStunLow && inputs?.down;
      this.state = staysLow ? 'crouch' : 'idle';
      if (this.blockStunLow) {
        this.blocking = this.blockLow = !!staysLow && moveDir===-this.facing;
        this.blockHigh = false;
        this.blockDir = this.blocking ? moveDir : 0;
      }
      this.blockStunLow = false;
      this.vx = 0;
      /* Бросок, нажатый во время blockstun, исполняется сразу после
         «микрозадержки» блока. */
      if (this.blockThrowBuffer && this.blockThrowBufferTimer > 0) {
        const kind = this.blockThrowBuffer;
        this.blockThrowBuffer = null;
        this.blockThrowBufferTimer = 0;
        this.tryGrab(opponent, kind);
      }
    }
    this.x = MK.clamp(this.x, MK.STAGE_LEFT, MK.STAGE_RIGHT);
    return;
  }

  /* ==================== фаталити (победитель) ==================== */
  if (this.state === 'fatality') {
    this.stateTimer--;
    this.vx = 0;
    this.vy = 0;
    this.airborne = false;
    this.y = MK.GROUND;
    if (this.stateTimer <= 0) this.state = 'idle';
    return;
  }

  /* ==================== finisher ==================== */
  if (this.state === 'finisher') {
    this.finisherFrame++;
    this.stateTimer--;
    this.physicsStep(0);
    if (this.stateTimer <= 0) {
      this.state = 'idle';
      this.finisherActive = false;
    }
    return;
  }

  /* ==================== супер-анимация ==================== */
  if (this.state === 'super') {
    this.stateTimer--;
    this.attackFrame++;
    const atk=this.currentAttack;
    if (atk?.dashSpeed && !this.hasHit && this.attackFrame >= atk.startup &&
        this.attackFrame < atk.startup + atk.active) {
      this.x = MK.clamp(this.x + (this.superCast?.direction || this.facing)*atk.dashSpeed*this.movementFactor(),
        MK.STAGE_LEFT,MK.STAGE_RIGHT);
    }
    const landed = this.physicsStep(0);
    if (landed) this.vx = 0;
    if (this.stateTimer <= 0) {
      this.state = 'idle';
      this.currentAttack = null;
    }
    return;
  }

  /* ==================== атака ==================== */
  if (this.state === 'attack') {
    const a = this.currentAttack;
    if (!a) { this.state = 'idle'; return; }
    this.attackFrame++;
    this.attackBufferTimer = Math.max(0, this.attackBufferTimer - 1);
    if (this.attackBufferTimer <= 0) this.attackBuffer = null;

    /* УДАР В ПРЫЖКЕ: вертикаль продолжает падать по инерции,
       горизонталь сохраняется — персонаж НЕ зависает в воздухе.
       moveX (шаг вперёд) в воздухе не применяется. */
    if (this.airborne || this.y < MK.GROUND) {
      this.physicsStep(inputs ? (inputs.right ? 1 : (inputs.left ? -1 : 0)) : 0);
      this.x = MK.clamp(this.x, MK.STAGE_LEFT, MK.STAGE_RIGHT);
      const totalAir = a.startup + a.active + a.recovery;
      if (this.attackFrame > totalAir) {
        this.state = this.y < MK.GROUND ? 'jump' : 'idle';
        this.currentAttack = null;
        this.attackFrame = 0;
      }
      return;
    }

    /* Прокат набирает скорость до удара и тормозит после промаха.
       При контакте или у тела соперника движение упирается в цель. */
    const activeEnd=a.startup+a.active;
    const stride=(a.moveX||0)*this.movementFactor();
    let advance=this.attackFrame>=a.startup && this.attackFrame<activeEnd ? stride : 0;
    if (a.glide) {
      const gap=(opponent.x-this.x)*this.facing-(this.char.bodyW+opponent.char.bodyW)*.45;
      const rise=MK.clamp((this.attackFrame-3)/5,0,1);
      const coast=MK.clamp(1-(this.attackFrame-activeEnd)/6,0,1);
      advance=this.hasHit ? 0 : Math.min(Math.max(0,gap),stride*rise*coast);
    }
    if (advance) {
      this.x += this.facing * advance;
      /* Выкат-пинок: турбулентный вихрь позади — боец «едет» вперёд
       * на одной ноге и сдвигает пыль/воздух за собой. */
      if (a.vortex && MK.Effects && MK.Effects.addParticle &&
          this.attackFrame % 2 === 0) {
        MK.Effects.addParticle(
          this.x - this.facing * ((a.glide?29:12) + Math.random() * 12),
          this.y - 4 - Math.random() * (a.glide?31:20),
          -this.facing * (0.5 + Math.random() * (a.glide?2.7:1.1)),
          -(0.2 + Math.random() * 0.8),
          (a.glide?13:6) + Math.random() * 7,
          (a.glide?25:14) + ((Math.random() * 8) | 0),
          a.glide?'#9adcf0':'#cdd5e4', 'vortex');
      }
    }

    const totalFrames = a.startup + a.active + a.recovery;
    // Повторный прямой можно поставить в очередь даже при промахе.
    // Два такта на возврат руки, затем разрешена смена стороны.
    const readyFor = id => {
      const next = this.char.attacks[id];
      const repeat = (a.facePunch || a.bodyPunch) && (next?.facePunch || next?.bodyPunch);
      return (repeat || this.hasHit) &&
        this.attackFrame >= a.startup + a.active + (repeat ? 2 : 0);
    };
    if (this.attackFrame > totalFrames) {
      this.state = a.crouching && inputs?.down ? 'crouch' : 'idle';
      this.currentAttack = null;
      this.attackFrame = 0;
      return;
    }

    /* Серии ударов. Нажатие запоминается на несколько кадров (буфер),
       а срабатывает только после попадания/блока и в окне отмены.
       Это позволяет вводить следующее движение заранее — как в MK. */
    if (inputs) {
      const desired = this.resolveGroundAttack(inputs);
      if (desired && this.canCancelTo(a, desired)) {
        const cancelReady = readyFor(desired);
        if (cancelReady) {
          const nextAtk = this.char.attacks[desired];
          if (nextAtk && this.startAttack(nextAtk,a)) return;
        } else {
          this.attackBuffer = desired;
          this.attackBufferTimer = 30;
        }
      }
    }
    if (this.attackBuffer && readyFor(this.attackBuffer) &&
        this.canCancelTo(a, this.attackBuffer)) {
      const nextAtk = this.char.attacks[this.attackBuffer];
      if (nextAtk && this.startAttack(nextAtk,a)) return;
    }
    return;
  }

  /* ==================== свободное состояние ==================== */
  if (!inputs) return;

  const crouching = !!inputs.down;
  const onGround = !this.airborne && this.y >= MK.GROUND;
  const fwdDown = this.facing === 1 ? dirR : dirL;
  const fwdPressed = this.facing === 1 ? this.edges.right : this.edges.left;

  /* ---- прыжок ----
   * Направление фиксируется В МОМЕНТ отрыва (стиль MK3).
   * Нажатие «вверх» буферизуется на MK.JUMP_INPUT_WINDOW кадров:
   * можно прыгнуть сразу после приземления, но удержание кнопки не
   * заставляет бойца прыгать бесконечно.
   * Высота и дальность прыжка зависят от массы: Юми прыгает высоко,
   * Робот — тяжело и низко. */
  if (this.edges.up) this.jumpBuffer = MK.JUMP_INPUT_WINDOW;
  if (this.jumpBuffer > 0) {
    if (onGround && this.landLag <= 0) {
      this.vy = (MK.jumpVelocity ? MK.jumpVelocity(this.mass) : MK.JUMP_VY) *
        (this.physics.jumpScale != null ? this.physics.jumpScale : 1) *
        (this.shackleSegments>=3 ? 1.1 : 1);
      this.jumpSpeed = -this.vy;
      this.y -= 1;
      this.airborne = true;
      this.state = 'jump';
      this.running = false;
      this.jumpBuffer = 0;
      const hs = (MK.jumpHSpeed ? MK.jumpHSpeed(this.mass) : MK.JUMP_H_SPEED) *
        (this.physics.jumpHSpeedScale != null ? this.physics.jumpHSpeedScale : 1);
      if (moveDir !== 0) {
        this.jumpDir = moveDir;
        this.vx = moveDir * hs;
        this.jumpKind = (moveDir === this.facing) ? 'forward' : 'back';
      } else {
        this.jumpDir = 0;
        this.vx = 0;
        this.jumpKind = 'neutral';
      }
      MK.Audio.jump();
    } else {
      this.jumpBuffer--;
    }
  }
  if (this.landLag > 0) this.landLag--;

  /* ---- полёт ---- */
  if (this.airborne) {
    const landed = this.physicsStep(moveDir);
    if (landed) {
      this.state = 'idle';
      this.landLag = MK.LAND_LAG;
      this.vx = 0;
      this.running = false;
      this.runTapTimer = 0;
      MK.Audio.land();
      this.x = MK.clamp(this.x, MK.STAGE_LEFT, MK.STAGE_RIGHT);
      return;
    }
    this.state = 'jump';
    this.x = MK.clamp(this.x, MK.STAGE_LEFT, MK.STAGE_RIGHT);

    /* Air-атаки: удар в прыжке не отменяет падение. */
    const airId = this.resolveAirAttack();
    if (airId && this.char.attacks[airId]) this.startAttack(this.char.attacks[airId]);
    return;
  }

  /* ---- наземное свободное поведение ---- */

  /* ---- БЕГ: двойной тап вперёд ----
   * Считаем именно ДВА НАЖАТИЯ, а не удержание. Иначе обычная ходьба
   * превращалась в бег через два кадра. Второй тап удерживаем, чтобы
   * бежать; стамина тратится за каждый кадр бега.
   * Второй тап также заполняет буфер выкат-пинка (вперёд+вперёд+нога
   * вниз, MK3): даже если стамины на бег не хватает, дабл-тап засчитан. */
  if (!this.running && fwdPressed && !crouching && onGround && this.landLag <= 0) {
    if (this.runTapTimer > 0 && this.stamina >= MK.RUN_MIN_STAMINA) {
      this.running = true;
      this.runDir = this.facing;
      this.runTimer = MK.RUN_MAX_FRAMES;
      this.runTapTimer = 0;
      this.dblFwdTimer = MK.DBL_TAP_BUFFER;
      this.staminaRegenDelay = MK.STAMINA_REGEN_DELAY;
    } else if (this.runTapTimer > 0) {
      this.dblFwdTimer = MK.DBL_TAP_BUFFER;
      this.runTapTimer = 0;
    } else {
      this.runTapTimer = MK.RUN_TAP_WINDOW;
    }
  }
  if (this.runTapTimer > 0) this.runTapTimer--;
  if (moveDir !== 0 && moveDir !== this.facing) {
    this.runTapTimer = 0;
    this.dblFwdTimer = 0;
  }

  if (this.running) {
    /* Бег заканчивается при отпускании/смене направления, приседе,
       атаке/броске или когда кончилась стамина. */
    if (!fwdDown || crouching || !onGround || this.stamina <= 0 || this.runTimer <= 0) {
      this.running = false;
    } else {
      this.runTimer--;
      const drain = (this.physics.runStaminaDrain != null ? this.physics.runStaminaDrain : MK.RUN_STAMINA_DRAIN);
      this.stamina = Math.max(0, this.stamina - drain);
      this.staminaRegenDelay = MK.STAMINA_REGEN_DELAY;
      if (this.stamina <= 0) this.running = false;
    }
  }

  /* ---- атаки, броски, супер ----
   * Всё по свежему нажатию (edge). Удержание кнопки не повторяет удар. */
  let actionStarted = false;
  if (onGround) {
    /* Супер-приём — раньше обычных ударов: на геймпаде L1+R1 одновременно
       держит weapon и rshift1, и удар съел бы это нажатие первым.
       В hitstun сочетание остаётся брейкером — он проверен выше. */
    if (this.edges.super && this.char.supS) {
      actionStarted = this.activateSuper(inputs,opponent);
    }
    if (!actionStarted) {
      const atkId = this.resolveGroundAttack(inputs);
      if (atkId && this.char.attacks[atkId] && this.startAttack(this.char.attacks[atkId])) {
        actionStarted = true;
      }
    }

    if (!actionStarted && (this.edges.throwForward || this.edges.throwOver || this.edges.throw)) {
      const mod = (MK.Input && MK.Input.throwModifier) ? MK.Input.throwModifier(this.inputKey) : false;
      const kind = (this.edges.throwOver || mod) ? 'toss' : 'throw';
      if (this.tryGrab(opponent, kind)) actionStarted = true;
    }
  }

  /* ---- БЛОК (как в MK3): удержание «назад» = блок ----
     Block — это не отдельная кнопка, а направление. В воздухе блок
     не работает (прыжок уязвим). */
  this.blocking = false;
  this.blockHigh = false;
  this.blockLow = false;
  this.blockDir = 0;
  if (!actionStarted && onGround && moveDir !== 0 &&
      this.state !== 'attack' && this.state !== 'throw' && this.state !== 'super') {
    const awayFrom = (this.facing === 1 && moveDir === -1) || (this.facing === -1 && moveDir === 1);
    if (awayFrom) {
      this.blocking = true;
      this.blockDir = moveDir;
      this.blockHigh = !crouching;
      this.blockLow = crouching;
      this.running = false;
    }
  }

  /* ---- движение ---- */
  if (this.landLag > 0) {
    this.state = 'idle';
  } else if (!['attack', 'super', 'throw'].includes(this.state) && onGround) {
    if (moveDir !== 0) {
      if (this.running) {
        const runSpeed = (this.physics.runSpeed != null ? this.physics.runSpeed : MK.RUN_SPEED);
        const shackleBonus=this.shackleSegments>=3 && !this.shackleTimer ? 1.05 : 1;
        this.x += moveDir * runSpeed * shackleBonus * this.movementFactor();
        this.state = 'run';
        MK.Sound?.voice(this, 'run');
        this.runDir = moveDir;
      } else if (this.blocking && crouching) {
        /* Сидячий блок (назад+вниз): сидит в блоке на месте и никуда
           не едет. Задний шаг остаётся только за стоячим блоком. */
        this.state = 'crouch';
      } else {
        const spd = (moveDir === this.facing)
          ? (this.physics.walkSpeed != null ? this.physics.walkSpeed : MK.WALK_SPEED)
          : (this.physics.walkSpeedBack != null ? this.physics.walkSpeedBack : MK.WALK_SPEED_BACK);
        this.x += moveDir * spd * this.movementFactor();
        this.state = 'walk';
      }
    } else if (crouching) {
      this.state = 'crouch';
    } else {
      this.state = 'idle';
    }
  }

  if (!this.running) this.runTimer = MK.RUN_MAX_FRAMES;

  // гравитация (запасной случай: стоит на земле, не прыгает)
  if (this.y >= MK.GROUND && !this.airborne) {
    this.y = MK.GROUND;
    this.vy = 0;
    this.state = (this.state === 'jump') ? 'idle' : this.state;
  }

  this.x = MK.clamp(this.x, MK.STAGE_LEFT, MK.STAGE_RIGHT);

  // авто-фейс противника
  if (this.state === 'idle' || this.state === 'walk' || this.state === 'run') {
    if (opponent.x !== this.x) this.facing = Math.sign(opponent.x - this.x);
  }
};

Fighter.prototype.superPrice = function (move) {
  return move.cost-(this.shackleTimer>0 ? this.char.shackles.superDiscount : 0);
};

Fighter.prototype.availableSuper = function (inputs) {
  const options=Object.entries(this.char.supS||{}).filter(([id,move])=>
    this.meter >= this.superPrice(move) && !(this.spearRecall && move.atk.spear) &&
    !(move.once==='round' && this.roundSupers.has(id)) &&
    !(move.once==='match' && this.matchSupers.has(id)));
  options.sort((a,b)=>a[1].cost-b[1].cost);
  const commands=this.char.superCommands;
  if (commands && inputs) {
    if (inputs.down && commands.down) return options.find(([id])=>id===commands.down);
    if (commands.back && (this.facing===1 ? inputs.left : inputs.right)) return options[0];
    if (commands.forward && (this.facing===1 ? inputs.right : inputs.left)) {
      return options.find(([id])=>id===commands.forward);
    }
  }
  return options.at(-1);
};

Fighter.prototype.activateSuper = function (inputs,opponent) {
  const available=this.availableSuper(inputs);
  if (!available) return false;
  const [id,chosen]=available;
  this.meter -= this.superPrice(chosen);
  if (chosen.once==='round') this.roundSupers.add(id);
  if (chosen.once==='match') this.matchSupers.add(id);
  if (chosen.ward) this.faithTimer=chosen.ward;
  this.superCast={direction:this.facing,targetX:opponent?.x,fired:false};
  this.state = 'super';
  this.stateTimer = chosen.duration || 60;
  this.currentAttack = chosen.atk;
  this.attackFrame = 0;
  this.superFlash = 20;
  this.hasHit = false;
  this.projectileSpawned = false;
  this.running = false;
  this.blocking = false;
  this.blockHigh = false;
  this.blockLow = false;
  this.attackBuffer = null;
  this.attackBufferTimer = 0;
  MK.Audio.announce();
  MK.Sound?.voice(this, 'throw');
  MK.vibrate(this.inputKey, 300, 1.0, 0.8);
  return true;
};

Fighter.prototype.addMeter = function (amount) {
  this.meter = MK.clamp(this.meter + amount, 0, this.maxMeter);
};

Fighter.prototype.addBlood = function (amount) {
  this.bloodOverlay = MK.clamp(this.bloodOverlay + amount, 0, 1);
};
