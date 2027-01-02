'use strict';
/* =========================================================================
 * Crimson Fury — персонажи: описания атак, комбо, суперы, добивания
 * ========================================================================= */

/* Общие палитры и параметры тел */
const BODY_W = 56;
const BODY_H = 120;

/* ===================== ПЕРСОНАЖ 1: ЮМИ (китаянка, тема журавлей) =====================
 * Лор: китаянка-наследница клана Белого Журавля. Сражается веером-ножом
 * и танцем журавля. Имя ЮМИ (由美, «красота») — японское женское имя,
 * лёгкое для европейского слуха. Мелкая, резкая, быстрая. */
const YUMI = {
  id: 'yumi',
  name: 'ЮМИ',
  title: 'Танцующий Журавль',
  maxHealth: 110,
  mass: 0.62,                // самая лёгкая: сильно отлетает, но бьёт слабо
  bodyW: 44,                 // узкое тело
  bodyH: 104,                // низкая — мелкая
  grabRange: 60,
  throwDmg: 9,
  forwardThrow: 'chest',
  tossDmg: 12,
  superCost: 50,
  colors: {
    skin: '#e8c49a',
    hair: '#1a1a1a',
    shirt: '#0f6b66',
    pants: '#0a3d3a',
    boots: '#2a2a2a',
    belt: '#c4a44a',
    eye: '#ffcc00'
  },

  attacks: {
    /* ---- Удар рукой — слабый ---- */
    LP: Atk({
      name: 'Прямой в корпус', bodyPunch: true,
      dmg: 6, startup: 4, active: 3, recovery: 8,
      hitstun: 16, blockstun: 7, pushX: 1.5,
      boxX: 45, boxY: -4, boxW: 50, boxH: 20,
      heightRange: 'mid',
      cancelInto: ['MP', 'HP', 'K', 'H', 'kickLegs'],
      chainInto: ['MP', 'HP']
    }),

    /* ---- Удар рукой — средний ---- */
    MP: Atk({
      name: 'Удар локтем',
      dmg: 10, startup: 7, active: 4, recovery: 12,
      hitstun: 20, blockstun: 9, pushX: 2.5,
      boxX: 50, boxY: -15, boxW: 55, boxH: 30,
      heightRange: 'high',
      cancelInto: ['HP', 'K', 'H', 'kickLegs'],
      chainInto: ['HP', 'K']
    }),

    /* ---- Удар рукой — сильный (апперкот) ---- */
    HP: Atk({
      name: 'Апперкот',
      dmg: 14, startup: 10, active: 5, recovery: 17,
      hitstun: 28, blockstun: 12, pushX: 5, launch: -8,
      boxX: 42, boxY: 5, boxW: 48, boxH: 50,
      heightRange: 'high',
      cancelInto: ['K', 'H'],
      chainInto: ['K', 'H']
    }),

    /* ---- Нога — низкая (свип) ---- */
    L: Atk({
      name: 'Подсечка',
      dmg: 8, startup: 6, active: 4, recovery: 14,
      hitstun: 22, blockstun: 8, pushX: 4,
      boxX: 40, boxY: 30, boxW: 65, boxH: 28,
      heightRange: 'low',
      knockdown: true, sweep: true,
      cancelInto: []
    }),

    /* ---- Нога — верхняя (хай-кик) ---- */
    H: Atk({
      name: 'Верхний удар ногой',
      dmg: 12, startup: 8, active: 5, recovery: 15,
      hitstun: 20, blockstun: 10, pushX: 3,
      boxX: 55, boxY: -20, boxW: 55, boxH: 45,
      heightRange: 'high',
      cancelInto: ['K', 'HP'],
      chainInto: ['K', 'L']
    }),

    /* Кик — удар ногой с разворота (спиннинг-кик).
     * «Вертушка» (назад+нога вверх) — это K: дальность подлёта зависит
     * от массы атакующего через launchScale в takeHit. */
    K: Atk({
      name: 'Удар ногой с разворота',
      dmg: 12, startup: 12, active: 6, recovery: 18,
      hitstun: 22, blockstun: 11, pushX: 4, launch: -3,
      boxX: 60, boxY: 0, boxW: 60, boxH: 40,
      heightRange: 'mid',
      moveX: 3,
      cancelInto: ['HP', 'H'],
      chainInto: ['HP']
    }),

    /* ---- Удар рукой с разворотом назад (бэкхенд) ---- */
    special: Atk({
      name: 'Обратный удар',
      dmg: 11, startup: 9, active: 5, recovery: 14,
      hitstun: 19, blockstun: 9, pushX: 4,
      boxX: -30, boxY: -5, boxW: 55, boxH: 35,
      heightRange: 'mid',
      moveX: -2,
      cancelInto: ['K', 'H']
    }),

    /* ---- ВПЕРЁД + ВЕРХНЯЯ РУКА = удар в живот (MK3: forward + HP) ----
     Средний по урону удар «в корпус»: противник отлетает назад, но НЕ
     подбрасывается (в отличие от апперкота). */
    bellyPunch: Atk({
      name: 'Удар в живот',
      dmg: 12, startup: 8, active: 4, recovery: 13,
      hitstun: 20, blockstun: 9, pushX: 4,
      boxX: 46, boxY: 8, boxW: 52, boxH: 34,
      heightRange: 'mid',
      moveX: 2,
      cancelInto: ['HP', 'H', 'K'],
      chainInto: ['HP']
    }),

    /* ---- ВПЕРЁД + НИЖНЯЯ РУКА = удар рукой по ногам (MK3: forward + LP) ----
     Быстрый «кик-панч» по голеням: сбивает ритм, малый урон. */
    kickLegs: Atk({
      name: 'Удар по ногам',
      dmg: 7, startup: 5, active: 3, recovery: 10,
      hitstun: 16, blockstun: 7, pushX: 1.5,
      boxX: 44, boxY: 26, boxW: 54, boxH: 26,
      heightRange: 'low',
      cancelInto: ['H', 'HP', 'K']
    }),

    /* ---- НАЗАД + ВНИЗ + НОГА ВПЕРЁД = подкат (MK-команда) ----
     Низкий быстрый рывок с подседом. Сбивает с ног, но долго
     восстанавливается — по подкату можно наказать блоком/прыжком. */
    slide: Atk({
      name: 'Подкат',
      dmg: 10, startup: 8, active: 12, recovery: 20,
      hitstun: 26, blockstun: 10, pushX: 5,
      boxX: 46, boxY: 34, boxW: 74, boxH: 28,
      heightRange: 'low',
      moveX: 7,
      knockdown: true, slide: true,
      cancelInto: []
    }),

    /* ---- ВПЕРЁД + ВПЕРЁД + НОГА ВНИЗ = выкат-пинок (MK3) ----
     * Низкий удар ногой с выкатом вперёд: боец «едет» на одной ноге,
     * позади тянется турбулентный вихрь. Сильнее обычного пинка,
     * но восстанавливается дольше подсечки. */
    rollKick: Atk({
      name: 'Выкат-пинок',
      dmg: 12, startup: 8, active: 10, recovery: 16,
      hitstun: 24, blockstun: 9, pushX: 5,
      boxX: 46, boxY: 30, boxW: 72, boxH: 28,
      heightRange: 'low',
      moveX: 6,
      legContact: true, standingKick: true,
      vortex: true,
      cancelInto: []
    })
  },

  combos: {
    /* Комбо 1: Быстрый -> Локоть -> Апперкот */
    'fast_combo': {
      name: 'Шквал',
      seq: ['LP', 'MP', 'HP'],
      minHits: 0,
      bonusDmg: 5,
      description: 'K → P → I (быстрая серия)'
    },
    /* Комбо 2: Апперкот (подброс) -> Спиннинг-кик -> Хай-кик */
    'air_combo': {
      name: 'Полёт Журавля',
      seq: ['HP', 'K', 'H'],
      minHits: 1,
      bonusDmg: 8,
      description: 'I → J → O (подброс + добивание)'
    },
    /* Комбо 3: Джеб -> удар по ногам -> хай-кик */
    'low_high': {
      name: 'Крыло и коготь',
      seq: ['LP', 'kickLegs', 'H'],
      minHits: 1,
      bonusDmg: 6,
      description: 'K → вперёд+K → O (смена уровней)'
    },
    /* Комбо 4: оружейная серия (L1 + атаки на DualSense) */
    'weapon_combo': {
      name: 'Веерный вихрь',
      seq: ['weaponPoint', 'weaponRise', 'weaponTurn'],
      minHits: 0,
      bonusDmg: 7,
      description: 'L1+K → L1+I → L1+O (веер)'
    }
  },

  supS: {
    /* Супер 1: Веер-шквал (быстрая серия ударов) */
    'sword_storm': {
      name: 'ВЕЕР ЖУРАВЛЯ',
      cost: 50,
      duration: 90,
      atk: Atk({
        name: 'Веер Журавля',
        dmg: 35, startup: 15, active: 20, recovery: 10,
        hitstun: 30, blockstun: 15, pushX: 10, launch: -6,
        boxX: 50, boxY: 0, boxW: 90, boxH: 80,
        heightRange: 'mid',
        isSuper: true,
        moveX: 5
      })
    },
    /* Супер 2: Тень демона (мощный одиночный удар) */
    'demon_shadow': {
      name: 'ПРЫЖОК ДЕМОНА',
      cost: 80,
      duration: 120,
      atk: Atk({
        name: 'Тень демона',
        dmg: 55, startup: 25, active: 15, recovery: 20,
        hitstun: 40, blockstun: 20, pushX: 14, launch: -10,
        boxX: 65, boxY: -10, boxW: 80, boxH: 90,
        heightRange: 'mid',
        isSuper: true,
        moveX: 8
      })
    },
    /* Супер 3: Танец Журавля (weapon-based, использует twin_fans анимацию) */
    'crane_dance': {
      name: 'ТАНЕЦ ЖУРАВЛЯ',
      cost: 65,
      duration: 110,
      atk: Atk({
        name: 'Танец Журавля',
        dmg: 45, startup: 20, active: 18, recovery: 15,
        hitstun: 35, blockstun: 18, pushX: 12, launch: -8,
        boxX: 55, boxY: -5, boxW: 85, boxH: 85,
        heightRange: 'mid',
        isSuper: true,
        moveX: 7
      })
    }
  },

  /* Фаталити Finish Him: название, ввод и порог, при котором ИИ
     пытается добить противника ударом. */
  finisher: {
    name: 'ТАНЕЦ ЖУРАВЛЯ',
    input: ['back', 'back', 'armHi'],
    healthThreshold: 0.25,
    description: 'ЮМИ отрубает противнику голову веером-ножом'
  }
};

/* ===================== ПЕРСОНАЖ 2: КЕНДЗИ (японец-самурай) =====================
 * Лор: ронин-самурай, потерявший господина. Фишка — катана и «ЧЕТЬ»
 * (добивание с отрубленной головой). Имя КЕНДЗИ (健二, «здоровый второй
 * сын») — японское мужское имя, международное: «Кен» узнаётся
 * и в Европе. По массе — среднее между Коляном и Юми; ростом как робот. */
const KENJI = {
  id: 'kenji',
  name: 'КЕНДЗИ',
  title: 'Клинок Ронина',
  maxHealth: 120,
  mass: 0.99,                // среднее между Коляном (1.35) и Юми (0.62)
  bodyW: 56,
  bodyH: 134,                // ростом с робота (134), ниже Коляна (142)
  grabRange: 80,
  throwDmg: 13,
  forwardThrow: 'chest',
  tossDmg: 16,
  superCost: 55,
  colors: {
    skin: '#d4a574',
    hair: '#1a1a1a',
    shirt: '#8b1a1a',
    pants: '#2a1a1a',
    boots: '#2a2a2a',
    belt: '#c4a44a',
    eye: '#ff4444'
  },

  attacks: {
    /* ---- Удар рукой — слабый ---- */
    LP: Atk({
      name: 'Прямой в корпус', bodyPunch: true,
      dmg: 7, startup: 5, active: 3, recovery: 9,
      hitstun: 17, blockstun: 7, pushX: 1.5,
      boxX: 48, boxY: -8, boxW: 52, boxH: 20,
      heightRange: 'mid',
      cancelInto: ['MP', 'HP', 'K', 'H', 'kickLegs'],
      chainInto: ['MP', 'HP']
    }),

    /* ---- Удар рукой — средний ---- */
    MP: Atk({
      name: 'Хук',
      dmg: 11, startup: 8, active: 4, recovery: 13,
      hitstun: 21, blockstun: 9, pushX: 2.5,
      boxX: 52, boxY: -12, boxW: 58, boxH: 32,
      heightRange: 'high',
      cancelInto: ['HP', 'K', 'H', 'kickLegs'],
      chainInto: ['HP', 'K']
    }),

    /* ---- Удар рукой — сильный (апперкот) ---- */
    HP: Atk({
      name: 'Апперкот',
      dmg: 16, startup: 11, active: 6, recovery: 19,
      hitstun: 30, blockstun: 13, pushX: 5, launch: -9,
      boxX: 45, boxY: 8, boxW: 52, boxH: 55,
      heightRange: 'high',
      cancelInto: ['K', 'H'],
      chainInto: ['K', 'H']
    }),

    /* ---- Нога — низкая (свип) ---- */
    L: Atk({
      name: 'Подсечка',
      dmg: 9, startup: 7, active: 5, recovery: 15,
      hitstun: 23, blockstun: 9, pushX: 4,
      boxX: 42, boxY: 32, boxW: 68, boxH: 30,
      heightRange: 'low',
      knockdown: true, sweep: true,
      cancelInto: []
    }),

    /* ---- Нога — верхняя (хай-кик) ---- */
    H: Atk({
      name: 'Верхний удар ногой',
      dmg: 13, startup: 9, active: 6, recovery: 16,
      hitstun: 21, blockstun: 10, pushX: 3,
      boxX: 58, boxY: -18, boxW: 58, boxH: 48,
      heightRange: 'high',
      cancelInto: ['K', 'HP'],
      chainInto: ['K', 'L']
    }),

    /* ---- Кик — удар ногой с разворота ---- */
    K: Atk({
      name: 'Удар ногой с разворота',
      dmg: 13, startup: 13, active: 7, recovery: 19,
      hitstun: 23, blockstun: 12, pushX: 4, launch: -3,
      boxX: 62, boxY: 2, boxW: 64, boxH: 42,
      heightRange: 'mid',
      moveX: 4,
      cancelInto: ['HP', 'H'],
      chainInto: ['HP']
    }),

    /* ---- Удар рукой с разворотом назад ---- */
    special: Atk({
      name: 'Обратный хук',
      dmg: 12, startup: 10, active: 6, recovery: 15,
      hitstun: 20, blockstun: 10, pushX: 4,
      boxX: -35, boxY: -3, boxW: 58, boxH: 38,
      heightRange: 'mid',
      moveX: -3,
      cancelInto: ['K', 'H']
    }),

    /* ---- ВПЕРЁД + ВЕРХНЯЯ РУКА = удар в живот ---- */
    bellyPunch: Atk({
      name: 'Удар в живот',
      dmg: 14, startup: 9, active: 5, recovery: 14,
      hitstun: 22, blockstun: 10, pushX: 4,
      boxX: 50, boxY: 9, boxW: 56, boxH: 36,
      heightRange: 'mid',
      moveX: 3,
      cancelInto: ['HP', 'H', 'K'],
      chainInto: ['HP']
    }),

    /* ---- ВПЕРЁД + НИЖНЯЯ РУКА = удар рукой по ногам ---- */
    kickLegs: Atk({
      name: 'Удар по ногам',
      dmg: 8, startup: 6, active: 4, recovery: 11,
      hitstun: 18, blockstun: 8, pushX: 1.5,
      boxX: 48, boxY: 28, boxW: 58, boxH: 28,
      heightRange: 'low',
      cancelInto: ['H', 'HP', 'K']
    }),

    /* ---- НАЗАД + ВНИЗ + НОГА ВПЕРЁД = подкат ---- */
    slide: Atk({
      name: 'Подкат',
      dmg: 11, startup: 9, active: 12, recovery: 21,
      hitstun: 27, blockstun: 10, pushX: 6,
      boxX: 48, boxY: 36, boxW: 78, boxH: 30,
      heightRange: 'low',
      moveX: 7,
      knockdown: true, slide: true,
      cancelInto: []
    }),

    /* ---- ВПЕРЁД + ВПЕРЁД + НОГА ВНИЗ = выкат-пинок (MK3) ---- */
    rollKick: Atk({
      name: 'Выкат-пинок',
      dmg: 14, startup: 9, active: 10, recovery: 17,
      hitstun: 25, blockstun: 10, pushX: 6,
      boxX: 48, boxY: 32, boxW: 76, boxH: 30,
      heightRange: 'low',
      moveX: 7,
      legContact: true, standingKick: true,
      vortex: true,
      cancelInto: []
    })
  },

  combos: {
    /* Комбо 1: Джеб -> Хук -> Апперкот -> Спиннинг */
    'power_chain': {
      name: 'Цепь ронина',
      seq: ['LP', 'MP', 'HP', 'K'],
      minHits: 0,
      bonusDmg: 10,
      description: 'K → P → I → J (мощная серия)'
    },
    /* Комбо 2: Хук -> удар по ногам -> хай-кик */
    'ground_air': {
      name: 'Земля и клинок',
      seq: ['MP', 'kickLegs', 'H'],
      minHits: 1,
      bonusDmg: 7,
      description: 'P → вперёд+K → O (смена уровней)'
    },
    /* Комбо 3: Хук -> Спиннинг -> Хай-кик */
    'back_spin': {
      name: 'Разворот ронина',
      seq: ['MP', 'K', 'H'],
      minHits: 1,
      bonusDmg: 8,
      description: 'P → J → O (цикличный)'
    },
    /* Комбо 4: оружейная серия (L1 + атаки на DualSense) */
    'weapon_combo': {
      name: 'Стальной разворот',
      seq: ['weaponPoint', 'weaponLow', 'weaponTurn'],
      minHits: 0,
      bonusDmg: 8,
      description: 'L1+K → L1+L → L1+O (катана)'
    }
  },

  supS: {
    /* Супер 1: Клинок ронина */
    'rage_storm': {
      name: 'КЛИНОК РОНИНА',
      cost: 55,
      duration: 100,
      atk: Atk({
        name: 'Клинок ронина',
        dmg: 38, startup: 18, active: 22, recovery: 12,
        hitstun: 32, blockstun: 16, pushX: 12, launch: -7,
        boxX: 55, boxY: 0, boxW: 95, boxH: 85,
        heightRange: 'mid',
        isSuper: true,
        moveX: 6
      })
    },
    /* Супер 2: Удар самурая */
    'titan_fist': {
      name: 'УДАР САМУРАЯ',
      cost: 85,
      duration: 130,
      atk: Atk({
        name: 'Кулак титана',
        dmg: 60, startup: 28, active: 18, recovery: 22,
        hitstun: 45, blockstun: 22, pushX: 16, launch: -12,
        boxX: 70, boxY: -8, boxW: 85, boxH: 95,
        heightRange: 'mid',
        isSuper: true,
        moveX: 10
      })
    },
    /* Супер 3: Рывок ронина (weapon-based, использует katana_lunge анимацию) */
    'ronin_lunge': {
      name: 'РЫВОК РОНИНА',
      cost: 70,
      duration: 115,
      atk: Atk({
        name: 'Рывок ронина',
        dmg: 48, startup: 22, active: 16, recovery: 18,
        hitstun: 38, blockstun: 20, pushX: 14, launch: -9,
        boxX: 60, boxY: -8, boxW: 90, boxH: 90,
        heightRange: 'mid',
        isSuper: true,
        moveX: 8
      })
    }
  },

  /* Фаталити Finish Him: название, ввод и порог, при котором ИИ
     пытается добить противника ударом. */
  finisher: {
    name: 'ЧЕТЬ',
    input: ['forward', 'forward', 'armHi'],
    healthThreshold: 0.25,
    description: 'КЕНДЗИ отрубает противнику голову катаной'
  }
};

/* Удары с оружием. Названия и дистанции зависят от бойца. */
function equipWeapon(c,names,reach) {
  function strike(i,dmg,startup,active,recovery,heightRange,boxY,boxH,cancelInto){
    return Atk({name:names[i],dmg,startup,active,recovery,heightRange,
      boxX:reach[i],boxW:reach[i]+14,boxY,boxH,
      hitstun:startup+9,blockstun:startup+2,pushX:3+i,weapon:true,
      cancelInto:cancelInto||[]});
  }
  /* Оружейная серия: быстрый тычок → восходящий/низкий удар → разворот.
     Урон растёт, как и риск: все удары требуют удержания L1 (;) и
     наказываются, если промахнуться. */
  Object.assign(c.attacks,{
    weaponPoint:strike(0,8,5,4,9,'mid',-14,32,['weaponRise','weaponLow','weaponTurn']),
    weaponRise:strike(1,12,8,5,12,'high',-32,54,['weaponTurn','weaponLow']),
    weaponLow:strike(2,10,7,5,14,'low',40,32,['weaponRise','weaponTurn']),
    weaponTurn:strike(3,15,10,6,15,'high',-19,40,[])
  });
}
equipWeapon(YUMI,['Укол сложенным веером','Восходящая дуга','Низкий срез','Обратный взмах'],[51,49,56,52]);
equipWeapon(KENJI,['Прямой срез катаной','Восходящий разрез','Срез по ногам','Круговой разрез'],[58,56,64,59]);
Object.assign(KENJI.attacks.weaponPoint,{startup:7,recovery:12});

// Прямые на уровне лица. Руки меняются при повторных нажатиях.
for (const c of [YUMI, KENJI]) {
  /* Юми — мелкая (bodyH 104): хитбоксы лица пересчитываем под её рост.
     Кенджи и его клоны используют свои bodyH. */
  c.attacks.LP.cancelInto.push('LP','faceLead','faceRear');
  for (const id of ['faceLead','faceRear']) {
    c.attacks[id] = Atk({
      name: id === 'faceLead' ? 'Прямой передней рукой' : 'Прямой задней рукой',
      facePunch: true, dmg: 6, startup: 4, active: 3, recovery: 8,
      hitstun: 12, blockstun: 5, pushX: 2, heightRange: 'high',
      boxX: 48, boxY: c.bodyH / 2 - (c.id === 'yumi' ? 92 : 102), boxW: 28, boxH: 16,
      cancelInto: [id === 'faceLead' ? 'faceRear' : 'faceLead', 'LP', 'HP']
    });
  }
}

// Низкий контакт не всегда означает приседание самого бойца.
for(const c of [YUMI,KENJI]){
  const heavy=c===KENJI, a=c.attacks;
  function kick(name,y,dmg,startup,pushX){
    return Atk({name,dmg,startup,active:4,recovery:heavy?15:11,
      heightRange:'low',standingKick:true,legContact:true,
      boxX:51,boxY:c.bodyH/2-y,boxW:40,boxH:21,
      hitstun:13,blockstun:7,pushX});
  }
  a.lowKick=kick(heavy?'Пинок в голень':'Лоу-кик в голень',heavy?30:19,heavy?10:8,heavy?8:6,heavy?5:2);
  a.driveKick=kick(heavy?'Толчок подошвой':'Лоу-кик в бедро',heavy?58:47,heavy?13:10,heavy?11:8,heavy?8:3);
  if(heavy) a.driveKick.heightRange='mid';
  a.crouchKick=Atk({...a.kickLegs,name:'Удар ногой сидя',legContact:true,boxY:c.bodyH/2-17});
  Object.assign(a.L,{name:'Подсечка с разворота',startup:heavy?13:11,
    boxY:c.bodyH/2-12,boxH:22,legContact:true});
  Object.assign(a.K,{name:'Вертушка в голову',heightRange:'high',legContact:true,
    boxY:c.bodyH/2-103,boxH:22,dmg:heavy?19:17,pushX:heavy?6:5});
}

/* ===================== ПЕРСОНАЖ 3: КОЛЯН (gopnik) =====================
 * Уличный пацан в кепке и спортивке. Быстрый, с Макаровым в кармане
 * и бутылкой для особых случаев. Спрайт-пак — assets/fighters/gopnik.
 * Высокий и массивный: давит массой, но уступает роботу. */
function cloneFighter(base, overrides) {
  const copy = JSON.parse(JSON.stringify(base));
  return Object.assign(copy, overrides || {});
}

const GOPNIK = cloneFighter(YUMI, {
  id: 'gopnik',
  name: 'КОЛЯН',
  title: 'Правильный пацан',
  maxHealth: 115,
  mass: 1.35,                // высокий и массивный: бьёт больнее Кенджи
  bodyW: 68,                 // широкое тело
  bodyH: 142,                // самый высокий
  grabRange: 88,
  throwDmg: 14,
  forwardThrow: 'trip',
  tossDmg: 18,
  superCost: 50,
  colors: {
    skin: '#d5a17d', hair: '#2a1c14', shirt: '#1b1b20', pants: '#141414',
    boots: '#0c0c0c', belt: '#e8e8e8', eye: '#ffcc00'
  },
  finisher: {
    name: 'ПОСЛЕДНИЙ АРГУМЕНТ',
    input: ['forward', 'forward', 'legLo'],
    healthThreshold: 0.25,
    rangedFinisher: true,
    description: 'КОЛЯН стреляет противнику в голову из Макарова'
  }
});
for (const [id, name] of Object.entries({
  LP: 'Тычок в корпус', MP: 'Крюк с размаху', HP: 'Апперкот с колена',
  L: 'Подсечка подошвой', H: 'Пинок в голову', K: 'Вертушка с ноги',
  special: 'Удар с замахом', bellyPunch: 'Удар в живот', kickLegs: 'Пинок по ногам',
  slide: 'Подкат по асфальту', lowKick: 'Пинок по голени',
  driveKick: 'Подножка', crouchKick: 'Пинок сидя',
  rollKick: 'Выкат-пинок по асфальту'
})) GOPNIK.attacks[id].name = name;
/* Колян высокий (bodyH 142): хитбоксы лица/вертушки пересчитываем под его рост. */
for (const id of ['faceLead', 'faceRear']) GOPNIK.attacks[id].boxY = GOPNIK.bodyH / 2 - 118;
/* Тяжёлый: его «Вертушка в голову» и другие тяжёлые варианты уже заданы
 * в equipWeapon-цикле выше (heavy=true для Кенджи). У Коляна они
 * наследуются от Юми — апгрейдим вручную под массивное телосложение. */
GOPNIK.attacks.K.dmg = 20;
GOPNIK.attacks.K.pushX = 7;
GOPNIK.attacks.rollKick.dmg = 15;
GOPNIK.attacks.HP.dmg = 19;
GOPNIK.attacks.HP.launch = -10;
GOPNIK.attacks.HP.pushX = 6;

/* Макаров — оружие. Каждый залп летит через весь экран по своему ярусу. */
equipWeapon(GOPNIK, ['Выстрел в корпус', 'Выстрел в голову', 'Выстрел по ногам', 'Разворот с выстрелом'], [60, 60, 60, 65]);
const GOPNIK_SHOTS = {
  weaponPoint: {boxY: -12, boxH: 18},
  weaponRise: {boxY: -48, boxH: 18},
  weaponLow: {boxY: 38, boxH: 16},
  weaponTurn: {boxY: -42, boxH: 18}
};
for (const [id, spec] of Object.entries(GOPNIK_SHOTS)) {
  Object.assign(GOPNIK.attacks[id], {
    boxX: 65, boxW: 26, boxY: spec.boxY, boxH: spec.boxH,
    projectile: true, projectileSpeed: 16, projectileStyle: 'bullet'
  });
}

GOPNIK.combos = {
  'street_chain': {
    name: 'Три пощёчины', seq: ['LP', 'MP', 'HP'], minHits: 0, bonusDmg: 5,
    description: 'K → P → I (уличная серия)'
  },
  'air_combo': {
    name: 'С ноги в голову', seq: ['HP', 'K', 'H'], minHits: 1, bonusDmg: 8,
    description: 'I → J → O (подброс + добивание)'
  },
  'low_high': {
    name: 'По ногам и в голову', seq: ['LP', 'kickLegs', 'H'], minHits: 1, bonusDmg: 6,
    description: 'K → вперёд+K → O (смена уровней)'
  },
  'gun_burst': {
    name: 'Очередь', seq: ['weaponPoint', 'weaponRise', 'weaponTurn'], minHits: 0, bonusDmg: 7,
    description: 'L1+K → L1+I → L1+O (Макаров)'
  }
};

GOPNIK.supS = {
  'gopnik_bottle': {
    name: 'БУТЫЛОЧНЫЙ ВИХРЬ',
    cost: 50,
    duration: 37,
    atk: Atk({
      name: 'Бутылочный вихрь', dmg: 32, startup: 19, active: 8, recovery: 10,
      hitstun: 30, blockstun: 15, pushX: 12, launch: -7,
      boxX: 55, boxY: -8, boxW: 85, boxH: 85,
      heightRange: 'mid', isSuper: true, moveX: 6
    })
  },
  'gopnik_makarov': {
    name: 'МАКАРОВ',
    cost: 65,
    duration: 36,
    atk: Atk({
      name: 'Выстрел из Макарова', dmg: 38, startup: 16, active: 5, recovery: 15,
      hitstun: 32, blockstun: 14, pushX: 14, launch: -5,
      boxX: 90, boxY: -40, boxW: 140, boxH: 40,
      heightRange: 'mid', isSuper: true, moveX: 0
    })
  },
  'gopnik_spin': {
    name: 'ВЕРТУШКА',
    cost: 80,
    duration: 38,
    atk: Atk({
      name: 'Вертушка', dmg: 44, startup: 15, active: 13, recovery: 10,
      hitstun: 36, blockstun: 18, pushX: 12, launch: -9,
      boxX: 58, boxY: -8, boxW: 90, boxH: 90,
      heightRange: 'mid', isSuper: true, moveX: 7
    })
  }
};

Object.assign(GOPNIK.supS.gopnik_makarov.atk, {
  projectile: true, projectileSpeed: 18, projectileStyle: 'bullet',
  heightRange: 'high', boxX: 80, boxW: 28, boxY: -40, boxH: 18
});

/* ===================== ПЕРСОНАЖ 4: БОСТОН (robot) =====================
 * Тяжёлая боевая машина с плазменным бластером. Спрайт-пак —
 * assets/fighters/robot. Чуть ниже Коляна, но ОГРОМНО массивнее:
 * продавливает массой, бьёт больнее всех, отлетает меньше всех.
 * Вместо крови — чёрное масло и шестерёнки. */
const ROBOT = cloneFighter(KENJI, {
  id: 'robot',
  name: 'БОСТОН',
  title: 'Боевая машина',
  maxHealth: 135,
  mass: 1.85,                // самый тяжёлый: почти вдвое тяжелее Юми
  bodyW: 86,                 // сильно массивнее всех
  bodyH: 134,                // чуть ниже Коляна (142), но высокий
  grabRange: 94,
  throwDmg: 16,
  forwardThrow: 'slam',
  tossDmg: 20,
  superCost: 55,
  oil: true,                 // флаг: вместо крови — чёрное масло + шестерёнки
  colors: {
    skin: '#b8bec4', hair: '#5b6168', shirt: '#8f979e', pants: '#545b62',
    boots: '#3a3f45', belt: '#ff7a00', eye: '#39d5ff'
  },
  finisher: {
    name: 'КОРОТКОЕ ЗАМЫКАНИЕ',
    input: ['down', 'back', 'armHi'],
    healthThreshold: 0.25,
    rangedFinisher: true,
    description: 'БОСТОН сносит противнику голову плазменным зарядом'
  }
});
for (const [id, name] of Object.entries({
  LP: 'Механический тычок', MP: 'Гидравлический крюк', HP: 'Апперкот пресса',
  L: 'Механическая подсечка', H: 'Пинок приводом', K: 'Турбина',
  special: 'Удар корпусом', bellyPunch: 'Удар манипулятором', kickLegs: 'Пинок по ногам',
  slide: 'Скольжение', lowKick: 'Пинок по голени', driveKick: 'Толчок подошвой',
  crouchKick: 'Удар сидя', rollKick: 'Инерционный выкат'
})) ROBOT.attacks[id].name = name;
/* Робот массивный (bodyW 86) и высокий (bodyH 134): хитбоксы лица
 * пересчитываем под его габариты. */
for (const id of ['faceLead', 'faceRear']) ROBOT.attacks[id].boxY = ROBOT.bodyH / 2 - 112;
/* Тяжёлый: вертушка и апперкот — самые damaging удары в игре. */
ROBOT.attacks.K.dmg = 22;
ROBOT.attacks.K.pushX = 8;
ROBOT.attacks.K.launch = -4;
ROBOT.attacks.rollKick.dmg = 16;
ROBOT.attacks.HP.dmg = 21;
ROBOT.attacks.HP.launch = -11;
ROBOT.attacks.HP.pushX = 7;
/* Робот — oil-флаг уже проставлен в определении (oil: true). */

/* Бластер — оружие. Каждый залп летит через весь экран по своему ярусу. */
equipWeapon(ROBOT, ['Точный залп', 'Верхний залп', 'Нижний залп', 'Круговой залп'], [70, 70, 70, 75]);
const ROBOT_SHOTS = {
  weaponPoint: {boxY: -12, boxH: 18},
  weaponRise: {boxY: -52, boxH: 18},
  weaponLow: {boxY: 38, boxH: 16},
  weaponTurn: {boxY: -44, boxH: 18}
};
for (const [id, spec] of Object.entries(ROBOT_SHOTS)) {
  Object.assign(ROBOT.attacks[id], {
    boxX: 75, boxW: 30, boxY: spec.boxY, boxH: spec.boxH,
    projectile: true, projectileSpeed: 14, projectileStyle: 'plasma'
  });
}

ROBOT.combos = {
  'conveyor': {
    name: 'Конвейер', seq: ['LP', 'MP', 'HP', 'K'], minHits: 0, bonusDmg: 10,
    description: 'K → P → I → J (серия пресса)'
  },
  'press_knee': {
    name: 'Пресс и колено', seq: ['MP', 'kickLegs', 'H'], minHits: 1, bonusDmg: 7,
    description: 'P → вперёд+K → O (смена уровней)'
  },
  'turbine': {
    name: 'Разворот турбины', seq: ['MP', 'K', 'H'], minHits: 1, bonusDmg: 8,
    description: 'P → J → O (цикличный)'
  },
  'weapon_combo': {
    name: 'Оружейный залп', seq: ['weaponPoint', 'weaponLow', 'weaponTurn'], minHits: 0, bonusDmg: 8,
    description: 'L1+K → L1+L → L1+O (бластер)'
  }
};

ROBOT.supS = {
  robot_turbo: {
    name: 'ТУРБО-РЫВОК', cost: 65, duration: 44,
    atk: Atk({name:'Турбо-рывок',dmg:24,startup:9,active:15,recovery:20,
      hitstun:25,blockstun:13,pushX:7,knockdown:true,
      boxX:30,boxY:-7,boxW:62,boxH:68,isSuper:true,dashSpeed:12})
  },
  robot_copy: {
    name: 'МИНИ-БОСТОН', cost: 80, duration: 37,
    atk: Atk({name:'Мини-Бостон',startup:16,active:1,recovery:20,
      isSuper:true,ability:'copy'})
  },
  robot_overload: {
    name: 'КРИТИЧЕСКАЯ ПЕРЕГРУЗКА', cost: 100, duration: 78,
    atk: Atk({name:'Критическая перегрузка',dmg:28,healthPct:.28,startup:30,active:1,recovery:47,
      hitstun:30,blockstun:14,pushX:9,isSuper:true,ability:'overload'})
  }
};
ROBOT.superCost=65;
ROBOT.superCommands={back:true,down:'robot_copy'};

/* ===================== ПЕРСОНАЖ 5: ОТЕЦ ПИГИДИЙ (priest) =====================
 * Тяжёлый посох с серебряным набалдашником, защитная молитва и Божья кара.
 * Пак — assets/fighters/priest. */
function tuneAttacks(c, defs) {
  for (const [id, def] of Object.entries(defs)) Object.assign(c.attacks[id], def);
}

const PRIEST = cloneFighter(KENJI, {
  id: 'priest',
  name: 'ОТЕЦ ПИГИДИЙ',
  title: 'Последний Звон',
  maxHealth: 125,
  mass: 1.30,
  bodyW: 62,
  bodyH: 132,
  grabRange: 88,
  throwDmg: 15,
  forwardThrow: 'trip',
  tossDmg: 19,
  superCost: 50,
  colors: {
    skin: '#d6b58f', hair: '#d8d4c4', shirt: '#2b1a3a', pants: '#1a1422',
    boots: '#2a2430', belt: '#d9b44a', eye: '#ffe08a'
  },
  finisher: {
    name: 'ПОСЛЕДНИЙ ЗВОН',
    input: ['down', 'down', 'armHi'],
    healthThreshold: 0.25,
    description: 'ОТЕЦ ПИГИДИЙ трижды бьёт посохом в землю и забирает душу колоколом'
  }
});

tuneAttacks(PRIEST, {
  LP: {name: 'Тычок древком', dmg: 7, startup: 5, active: 3, recovery: 9, hitstun: 17, blockstun: 7, pushX: 1.5, boxX: 50, boxY: -6, boxW: 56, boxH: 22, heightRange: 'mid'},
  MP: {name: 'Толчок посохом', dmg: 11, startup: 8, active: 4, recovery: 13, hitstun: 21, blockstun: 9, pushX: 2.5, boxX: 54, boxY: -14, boxW: 62, boxH: 32, heightRange: 'high'},
  HP: {name: 'Восходящий удар', dmg: 16, startup: 11, active: 6, recovery: 19, hitstun: 30, blockstun: 13, pushX: 5, launch: -9, boxX: 46, boxY: 8, boxW: 54, boxH: 56, heightRange: 'high'},
  L: {name: 'Подсечка посохом', dmg: 10, startup: 8, active: 5, recovery: 16, hitstun: 23, blockstun: 9, pushX: 4, boxX: 42, boxY: 32, boxW: 70, boxH: 30, heightRange: 'low', knockdown: true, sweep: true},
  H: {name: 'Верхний удар', dmg: 14, startup: 9, active: 6, recovery: 17, hitstun: 22, blockstun: 10, pushX: 3, boxX: 58, boxY: -18, boxW: 60, boxH: 48, heightRange: 'high'},
  K: {name: 'Разворот с посохом', dmg: 15, startup: 13, active: 7, recovery: 19, hitstun: 24, blockstun: 12, pushX: 4, launch: -3, boxX: 62, boxY: 2, boxW: 64, boxH: 42, heightRange: 'mid', moveX: 4},
  special: {name: 'Удар набалдашником', dmg: 13, startup: 10, active: 6, recovery: 15, hitstun: 20, blockstun: 10, pushX: 4, boxX: -35, boxY: -3, boxW: 58, boxH: 38, heightRange: 'mid', moveX: -3},
  bellyPunch: {name: 'Удар в корпус', dmg: 14, startup: 9, active: 5, recovery: 14, hitstun: 22, blockstun: 10, pushX: 4, boxX: 50, boxY: 9, boxW: 58, boxH: 36, heightRange: 'mid', moveX: 3},
  kickLegs: {name: 'Подбив посохом', dmg: 9, startup: 6, active: 4, recovery: 11, hitstun: 18, blockstun: 8, pushX: 1.5, boxX: 48, boxY: 28, boxW: 60, boxH: 28, heightRange: 'low'},
  slide: {name: 'Скольжение с посохом', dmg: 12, startup: 9, active: 12, recovery: 21, hitstun: 27, blockstun: 10, pushX: 6, boxX: 48, boxY: 36, boxW: 78, boxH: 30, heightRange: 'low', moveX: 7, knockdown: true, slide: true},
  faceLead: {name: 'Тычок набалдашником', boxY: PRIEST.bodyH / 2 - 118},
  faceRear: {name: 'Обратный тычок', boxY: PRIEST.bodyH / 2 - 118},
  lowKick: {name: 'Подбив древком', boxY: PRIEST.bodyH / 2 - 30},
  driveKick: {name: 'Толчок древком', boxY: PRIEST.bodyH / 2 - 58},
  crouchKick: {name: 'Удар посохом сидя', boxY: PRIEST.bodyH / 2 - 17},
  rollKick: {name: 'Выкат с посохом', dmg: 14, boxY: PRIEST.bodyH / 2 - 26}
});

equipWeapon(PRIEST, ['Дальний тычок посохом', 'Удар посохом сверху', 'Низкий удар посохом', 'Размах посохом'], [63, 62, 50, 58]);
tuneAttacks(PRIEST, {
  weaponPoint: {startup:7,recovery:14,pushX:3},
  weaponRise: {startup:11,recovery:16,hitstun:23},
  weaponLow: {startup:8,recovery:16},
  weaponTurn: {recovery:16}
});

PRIEST.combos = {
  'bell_chain': {
    name: 'Звон и посох', seq: ['LP', 'MP', 'HP'], minHits: 0, bonusDmg: 5,
    description: 'K → P → I (посох и набалдашник)'
  },
  'staff_air': {
    name: 'Посох в полёте', seq: ['HP', 'K', 'H'], minHits: 1, bonusDmg: 8,
    description: 'I → J → O (подброс + добивание)'
  },
  'low_high': {
    name: 'По ногам и в голову', seq: ['LP', 'kickLegs', 'H'], minHits: 1, bonusDmg: 6,
    description: 'K → вперёд+K → O (смена уровней)'
  },
  'staff_series': {
    name: 'Церковная серия', seq: ['weaponPoint', 'weaponRise', 'weaponTurn'], minHits: 0, bonusDmg: 8,
    description: 'L1+K → L1+I → L1+O (посох)'
  }
};

PRIEST.supS = {
  priest_faith: {
    name: 'ГОСПОДИ, ПОМОЖЕ!', cost: 50, duration: 34, once:'round', ward:150,
    atk: Atk({name:'Господи, поможе!',startup:12,active:17,recovery:5,
      isSuper:true,ability:'faith'})
  },
  priest_judgement: {
    name: 'БОЖЬЯ КАРА', cost: 100, duration: 92, once:'match',
    atk: Atk({name:'Божья кара',dmg:33,healthPct:.33,unblockable:true,startup:36,active:1,recovery:55,
      hitstun:31,pushX:8,isSuper:true,ability:'judgement'})
  }
};
PRIEST.superCommands={back:true};

/* ===================== ПЕРСОНАЖ 6: МОНАХ ЛОБСАНГ (monk) =====================
 * Тибетский монах с копьём; три супера: солнечный диск, орбита, эхо земли.
 * Пак — assets/fighters/monk. */
const MONK = cloneFighter(KENJI, {
  id: 'monk',
  name: 'МОНАХ ЛОБСАНГ',
  title: 'Неподвижное Солнце',
  maxHealth: 115,
  mass: 1.00,
  bodyW: 52,
  bodyH: 122,
  grabRange: 80,
  throwDmg: 12,
  forwardThrow: 'chest',
  tossDmg: 15,
  superCost: 50,
  colors: {
    skin: '#c9905f', hair: '#3a2418', shirt: '#d67a1e', pants: '#7a2f1b',
    boots: '#3a2a20', belt: '#8b5a2b', eye: '#ffd27a'
  },
  finisher: {
    name: 'НЕПОДВИЖНОЕ СОЛНЦЕ',
    input: ['up', 'up', 'armHi'],
    healthThreshold: 0.25,
    rangedFinisher: true,
    description: 'Солнечный диск раскаляет соперника добела. После взрыва на его месте раскрывается белый лотос'
  }
});

tuneAttacks(MONK, {
  LP: {name: 'Тычок ладонью', dmg: 6, startup: 4, active: 3, recovery: 8, hitstun: 16, blockstun: 7, pushX: 1.5, boxX: 46, boxY: -4, boxW: 50, boxH: 20, heightRange: 'mid'},
  MP: {name: 'Удар локтем', dmg: 9, startup: 7, active: 4, recovery: 12, hitstun: 20, blockstun: 9, pushX: 2.5, boxX: 50, boxY: -14, boxW: 55, boxH: 30, heightRange: 'high'},
  HP: {name: 'Апперкот', dmg: 13, startup: 10, active: 5, recovery: 17, hitstun: 28, blockstun: 12, pushX: 5, launch: -8, boxX: 44, boxY: 5, boxW: 50, boxH: 50, heightRange: 'high'},
  L: {name: 'Подсечка', dmg: 8, startup: 7, active: 4, recovery: 14, hitstun: 22, blockstun: 8, pushX: 4, boxX: 42, boxY: 30, boxW: 66, boxH: 28, heightRange: 'low', knockdown: true, sweep: true},
  H: {name: 'Верхний удар ногой', dmg: 11, startup: 8, active: 5, recovery: 15, hitstun: 20, blockstun: 10, pushX: 3, boxX: 55, boxY: -18, boxW: 56, boxH: 46, heightRange: 'high'},
  K: {name: 'Удар с разворота', dmg: 12, startup: 12, active: 6, recovery: 18, hitstun: 22, blockstun: 11, pushX: 4, launch: -3, boxX: 58, boxY: 0, boxW: 60, boxH: 40, heightRange: 'mid', moveX: 4},
  special: {name: 'Обратный удар', dmg: 10, startup: 9, active: 5, recovery: 14, hitstun: 19, blockstun: 9, pushX: 4, boxX: -30, boxY: -5, boxW: 55, boxH: 35, heightRange: 'mid', moveX: -2},
  bellyPunch: {name: 'Удар в живот', dmg: 12, startup: 8, active: 4, recovery: 13, hitstun: 20, blockstun: 9, pushX: 4, boxX: 48, boxY: 8, boxW: 54, boxH: 34, heightRange: 'mid', moveX: 2},
  kickLegs: {name: 'Подбив по ногам', dmg: 8, startup: 6, active: 4, recovery: 11, hitstun: 18, blockstun: 8, pushX: 1.5, boxX: 48, boxY: 28, boxW: 58, boxH: 28, heightRange: 'low'},
  slide: {name: 'Скольжение', dmg: 10, startup: 9, active: 12, recovery: 20, hitstun: 27, blockstun: 10, pushX: 6, boxX: 48, boxY: 36, boxW: 76, boxH: 30, heightRange: 'low', moveX: 8, knockdown: true, slide: true},
  faceLead: {name: 'Передняя ладонь', boxY: MONK.bodyH / 2 - 112},
  faceRear: {name: 'Задняя ладонь', boxY: MONK.bodyH / 2 - 112},
  lowKick: {name: 'Подбив ногой', boxY: MONK.bodyH / 2 - 30},
  driveKick: {name: 'Толчок стопой', boxY: MONK.bodyH / 2 - 58},
  crouchKick: {name: 'Удар ногой сидя', boxY: MONK.bodyH / 2 - 17},
  rollKick: {name: 'Выкат-пинок', dmg: 12, boxY: MONK.bodyH / 2 - 24}
});

equipWeapon(MONK, ['Дальний тычок копьём', 'Удар копьём сверху', 'Срез древком по ногам', 'Круговой взмах копьём'], [109, 88, 52, 88]);
tuneAttacks(MONK, {
  weaponPoint: {dmg:10,startup:7,active:5,recovery:14,hitstun:18,pushX:3},
  weaponRise: {dmg:15,startup:11,active:6,recovery:19,hitstun:24,pushX:5},
  weaponLow: {startup:8,recovery:16,pushX:4},
  weaponTurn: {recovery:17,hitstun:22}
});
MONK.attacks.crouchPunch = Atk({
  name: 'Ладонь из приседа', crouching: true,
  dmg: 6, startup: 5, active: 3, recovery: 9,
  hitstun: 14, blockstun: 6, pushX: 1.5,
  boxX: 34, boxY: -3, boxW: 34, boxH: 22
});

MONK.combos = {
  'bead_chain': {
    name: 'Петля и ладонь', seq: ['LP', 'MP', 'HP'], minHits: 0, bonusDmg: 5,
    description: 'K → P → I (быстрая серия)'
  },
  'monk_air': {
    name: 'Полёт монаха', seq: ['HP', 'K', 'H'], minHits: 1, bonusDmg: 8,
    description: 'I → J → O (подброс + добивание)'
  },
  'low_high': {
    name: 'Земля и ладонь', seq: ['LP', 'kickLegs', 'H'], minHits: 1, bonusDmg: 6,
    description: 'K → вперёд+K → O (смена уровней)'
  },
  'spear_series': {
    name: 'Круг копья', seq: ['weaponPoint', 'weaponRise', 'weaponTurn'], minHits: 0, bonusDmg: 8,
    description: 'L1+K → L1+I → L1+O (копьё)'
  }
};

MONK.supS = {
  'monk_sun': {
    name: 'СОЛНЕЧНЫЙ ДИСК',
    cost: 50,
    duration: 55,
    atk: Atk({
      name: 'Солнечный диск', dmg: 34, startup: 24, active: 8, recovery: 23,
      hitstun: 30, blockstun: 14, pushX: 6, launch: 0,
      boxX: 55, boxY: -28, boxW: 44, boxH: 22,
      heightRange: 'high', isSuper: true, moveX: 0,
      projectile: true, projectileSpeed: 14, projectileStyle: 'sunDisc'
    })
  },
  'monk_orbit': {
    name: 'ОРБИТА',
    cost: 65,
    duration: 52,
    atk: Atk({
      name: 'Орбита', dmg: 40, startup: 13, active: 12, recovery: 27,
      hitstun: 34, blockstun: 16, pushX: 9, launch: -6,
      boxX: 55, boxY: 0, boxW: 84, boxH: 84,
      heightRange: 'mid', isSuper: true, moveX: 4
    })
  },
  'monk_echo': {
    name: 'ЭХО ЗЕМЛИ',
    cost: 80,
    duration: 58,
    atk: Atk({
      name: 'Эхо земли', dmg: 44, startup: 22, active: 10, recovery: 26,
      hitstun: 36, blockstun: 18, pushX: 8, launch: -4,
      boxX: 45, boxY: 44, boxW: 52, boxH: 24,
      heightRange: 'low', isSuper: true, moveX: 0,
      knockdown: true,
      projectile: true, projectileSpeed: 9, projectileStyle: 'earthWave'
    })
  }
};

const TLAUIKOL = cloneFighter(KENJI, {
  id:'tlauikol', name:'ТЛАУИКОЛЬ', title:'Пленник, что выжил',
  lore:'Тлауиколь пережил бой у жертвенного камня и бежал. Обрывок верёвки и обсидиановый осколок напоминают ему, за что он сражается.',
  mass:1.04, bodyH:127, bodyW:53, maxHealth:118, grabRange:72,
  forwardThrow:'hip', throwDmg:13, tossDmg:15, superCost:50,
  shackles:{segments:5, duration:240, superDiscount:10},
  superCommands:{back:true,down:'tlaui_rush',forward:'tlaui_circle'},
  colors:{skin:'#a96749',hair:'#181414',shirt:'#ac6a44',pants:'#a94830',
    belt:'#7c302f',boots:'#b49a7b',eye:'#333329'},
  combos:{
    stone:{name:'Обсидиановая дуга',seq:['LP','MP','HP'],bonusDmg:8,description:'Палица, локоть, апперкот'},
    escape:{name:'След пленника',seq:['L','H','K'],bonusDmg:9,description:'Подсечка, хай-кик, разворот'}
  },
  finisher:{name:'ПИР ЯГУАРА',input:['back','back','armHi'],healthThreshold:.25,
    description:'Тлауиколь сбивает соперника и призывает ягуара'}
});

tuneAttacks(TLAUIKOL,{
  LP:{name:'Джеб палицей',boxX:51,boxW:54,dmg:8},
  MP:{name:'Тычок локтем',boxX:39,boxW:40,boxY:-11,dmg:11,heightRange:'mid'},
  HP:{name:'Апперкот',boxX:38,boxW:56,boxY:-24,dmg:14},
  L:{name:'Подсечка'}, H:{name:'Хай-кик'}, K:{name:'Удар с разворота'},
  faceLead:{name:'Прямой удар'}, faceRear:{name:'Обратный удар'},
  bellyPunch:{name:'Удар в живот',boxX:36,boxW:40},
  slide:{name:'Подкат',moveX:6},
  special:{name:'Рывок с палицей',startup:11,active:9,recovery:18,
    boxX:51,boxY:-6,boxW:68,boxH:34,moveX:6,dmg:14,launch:0,knockdown:false},
  weaponPoint:{name:'Макуауитль — выпад',boxX:62,boxY:-4,boxW:80,boxH:24,moveX:3},
  weaponRise:{name:'Дротик',startup:12,active:2,recovery:31,projectile:true,projectileSpeed:23,
    projectileStyle:'dart',fullScreen:true,heightRange:'high',dmg:11,launch:0,boxX:40,boxW:30,boxH:11},
  weaponLow:{name:'Макуауитль — низкий срез',boxX:49,boxY:40,boxW:72,boxH:28,moveX:2},
  weaponTurn:{name:'Макуауитль — размашистый удар',boxX:57,boxY:0,boxW:84,boxH:38,moveX:3}
});
TLAUIKOL.supS={
  tlaui_shard:{
    name:'ОСКОЛОК',cost:50,duration:42,
    atk:Atk({name:'Осколок',dmg:13,startup:12,active:2,recovery:28,hitstun:18,
      boxX:38,boxW:25,boxH:15,heightRange:'low',isSuper:true,chipDmg:3,
      projectile:true,projectileSpeed:17,projectileStyle:'obsidian',fullScreen:true})
  },
  tlaui_rush:{
    name:'РЫВОК ПЛЕННИКА',cost:65,duration:47,
    atk:Atk({name:'Рывок пленника',dmg:23,startup:9,active:16,recovery:22,
      boxX:58,boxY:-5,boxW:86,boxH:42,pushX:10,hitstun:24,isSuper:true,
      guardCrush:true,chipDmg:3,dashSpeed:11})
  },
  tlaui_circle:{
    name:'ЖЕРТВЕННЫЙ КРУГ',cost:80,duration:55,
    atk:Atk({name:'Жертвенный круг',dmg:9,startup:10,active:12,recovery:33,
      isSuper:true,ability:'obsidianCircle',counterRadius:115,counterHeight:132,
      hitstun:14,pushX:4})
  },
  tlaui_jaguar:{
    name:'ЯГУАР ПРИХОДИТ',cost:100,duration:82,
    atk:Atk({name:'Ягуар приходит',dmg:27,healthPct:.27,startup:15,active:1,recovery:66,
      boxX:-28,boxW:86,boxH:48,heightRange:'high',isSuper:true,knockdown:true,
      pushX:9,hitstun:27,projectile:true,projectileSpeed:28,projectileStyle:'jaguar',
      fullScreen:true,maxTravel:MK.W+86})
  }
};

const SIGRUN=cloneFighter(KENJI,{
  id:'sigrun',name:'СИГРЮН',title:'Крылатая Избранница',
  lore:'Сигрюн нарушила обет валькирии, вступившись за проигрывающего. В изгнании она по-прежнему взвешивает тех, кто выходит против неё.',
  mass:1.08,bodyH:128,bodyW:56,maxHealth:118,grabRange:83,
  forwardThrow:'spearHook',throwDmg:13,tossDmg:15,superCost:50,
  weighing:{threshold:90,limit:120},
  superCommands:{back:true,down:'sigrun_lightning',forward:'sigrun_guard'},
  colors:{skin:'#c69074',hair:'#d8ba75',shirt:'#365554',pants:'#332f2d',
    belt:'#714f40',boots:'#382e29',eye:'#567179'},
  combos:{
    frost:{name:'Морозная сталь',seq:['bellyPunch','LP','HP'],bonusDmg:8,description:'Удар торцом щита, сечка и апперкот топором'},
    offhand:{name:'Ледяной приговор',seq:['bellyPunch','LP','K'],bonusDmg:10,
      description:'Удар щитом, сечка и вертушка с разворота: финал подбрасывает соперника'},
    bastion:{name:'Ответ щита',seq:['special','H','K'],bonusDmg:8,description:'Толчок щитом и два удара ногой'},
    valkyrieChain:{name:'Исход валькирии',seq:['HP','LP','LP','lowKick','lowKick','K'],bonusDmg:14,
      description:'Апперкот, две сечки, два пинка в голень и вертушка с разворота: финал подбрасывает и пробивает блок'}
  },
  finisher:{name:'ПИР ВАЛЬКИРИИ',input:['back','back','armHi'],healthThreshold:.25,
    description:'Сигрюн поднимает врага и зовёт двух воронов'}
});

tuneAttacks(SIGRUN,{
  L:{name:'Подсечка древком',boxX:61,boxW:84,boxY:45,boxH:27,spear:true,withoutSpear:'shieldSweep'},
  H:{name:'Хай-кик'},K:{name:'Удар ногой с разворота'},
  special:{name:'Толчок щитом',startup:8,active:8,recovery:15,
    boxX:44,boxY:-3,boxW:57,boxH:44,moveX:6,pushX:10,dmg:8,launch:0,knockdown:false},
  weaponPoint:{name:'Тычок копьём',boxX:81,boxW:113,boxY:-8,spear:true,withoutSpear:'MP'},
  weaponRise:{name:'Метание копья',startup:13,active:1,recovery:25,
    boxX:39,boxW:38,boxH:23,dmg:12,launch:0,heightRange:'high',
    projectile:true,projectileSpeed:25,projectileStyle:'sigrunSpear',
    fullScreen:true,maxTravel:MK.W+70,recall:90,spear:true,withoutSpear:'HP'},
  weaponLow:{name:'Низкий удар копьём',boxX:67,boxW:99,boxY:44,spear:true,withoutSpear:'shieldSweep'},
  weaponTurn:{name:'Круговой взмах копьём',boxX:76,boxW:114,boxY:-17,spear:true,withoutSpear:'faceLead'}
});

Object.assign(SIGRUN.attacks,{
  /* Базовые механики по общему шаблону: цепочки рук через cancelInto,
     фрейм-данные в том же диапазоне, что у остальных бойцов. */
  LP:Atk({name:'Сечка топором',dmg:9,startup:6,active:4,recovery:11,hitstun:17,blockstun:7,
    boxX:48,boxY:20,boxW:39,boxH:31,pushX:2.4,moveX:3,spriteContact:true,bodyPunch:true,
    cancelInto:['MP','HP','K','H','lowKick'],chainInto:['MP','HP']}),
  MP:Atk({name:'Боковой взмах топором',dmg:13,startup:8,active:4,recovery:14,hitstun:21,blockstun:9,
    boxX:51,boxY:-24,boxW:38,boxH:37,pushX:5.5,moveX:1.5,spriteContact:true,
    cancelInto:['HP','K','H'],chainInto:['HP']}),
  HP:Atk({name:'Апперкот топором',dmg:17,startup:10,active:5,recovery:18,hitstun:26,blockstun:11,
    boxX:48,boxY:-24,boxW:59,boxH:84,pushX:3.5,moveX:3,spriteContact:true,
    cancelInto:['LP','K','H']}),
  faceLead:Atk({name:'Рубящий удар сверху',dmg:18,startup:12,active:5,recovery:20,hitstun:21,
    boxX:51,boxY:-17,boxW:43,boxH:62,heightRange:'high',pushX:6,moveX:1.5,
    spriteContact:true,avoidCrouch:true}),
  bellyPunch:Atk({name:'Удар торцом щита',dmg:11,startup:8,active:4,recovery:14,hitstun:23,blockstun:12,
    boxX:50,boxY:-35,boxW:28,boxH:37,heightRange:'high',pushX:2,moveX:3,
    spriteContact:true,avoidCrouch:true,cancelInto:['LP','MP']}),
  crouchPunch:Atk({name:'Короткая сечка из приседа',dmg:11,startup:8,active:4,recovery:12,hitstun:18,
    boxX:48,boxY:14,boxW:39,boxH:35,pushX:3.6,crouching:true,spriteContact:true}),
  leftFist:Atk({name:'Удар левым кулаком',dmg:7,startup:6,active:3,recovery:11,hitstun:17,
    boxX:48,boxY:-30,boxW:38,boxH:22,pushX:1.6,moveX:1.7,spriteContact:true,cancelInto:['HP']}),
  /* Длинная связка: низкий удар ногой цепочится в себя и в вертушку. */
  lowKick:Atk({...SIGRUN.attacks.lowKick,cancelInto:['lowKick','K']}),
  spearGlide:Atk({name:'Прокат с копьём',dmg:19,startup:13,active:9,recovery:25,
    hitstun:20,blockstun:10,pushX:8,knockback:10,boxX:101,boxY:-28,boxW:132,boxH:27,
    heightRange:'high',moveX:12,spear:true,weapon:true,avoidCrouch:true,glide:true,vortex:true})
});
delete SIGRUN.attacks.faceRear;
SIGRUN.attacks.shieldSweep=Atk({...SIGRUN.attacks.L,name:'Подножка со щитом',spear:false,weapon:false,
  withoutSpear:null,boxX:43,boxW:53});

SIGRUN.supS={
  sigrun_arc:{
    name:'ГОРИЗОНТАЛЬНАЯ ДУГА',cost:50,duration:46,
    atk:Atk({name:'Горизонтальная дуга',dmg:23,startup:12,active:6,recovery:28,hitstun:23,
      boxX:83,boxY:-23,boxW:151,boxH:32,pushX:13,heightRange:'high',avoidCrouch:true,isSuper:true,spear:true,spearArc:true})
  },
  sigrun_lightning:{
    name:'КОПЬЁ ВАЛЬКИРИИ',cost:65,duration:55,
    atk:Atk({name:'Копьё валькирии',dmg:27,startup:17,active:1,recovery:37,hitstun:24,
      boxX:41,boxW:38,boxH:28,pushX:3,heightRange:'high',isSuper:true,spear:true,guardCrush:true,
      guardChip:5,projectile:true,projectileSpeed:27,projectileStyle:'sigrunLightning',
      fullScreen:true,maxTravel:MK.W+70,recall:120})
  },
  sigrun_guard:{
    name:'КРУГ ЩИТА',cost:80,duration:111,
    atk:Atk({name:'Круг щита',startup:9,active:90,recovery:12,isSuper:true,ability:'shieldCircle'})
  },
  sigrun_choice:{
    name:'ВЫБОР ВАЛЬКИРИИ',cost:100,duration:96,
    atk:Atk({name:'Выбор Валькирии',dmg:30,healthPct:.30,startup:22,active:20,recovery:54,
      boxX:60,boxY:-31,boxW:98,boxH:31,pushX:7,hitstun:24,heightRange:'high',isSuper:true,
      spear:true,avoidCrouch:true,dashSpeed:23,airRush:true})
  }
};

const roster=[YUMI, KENJI, GOPNIK, ROBOT, PRIEST, MONK, TLAUIKOL, SIGRUN];

/* Физический контракт (assets/fighters/physics-contract.json) применяется
 * поверх описаний. Если physics.js не загружен (например, в тесте спрайтов),
 * остаются значения ниже — это безопасный fallback. */
function applyAttackPhysics(atk, spec) {
  for (const key of ['boxX', 'boxY', 'boxW', 'boxH', 'heightRange', 'moveX',
    'projectile', 'projectileSpeed', 'projectileStyle', 'fullScreen']) {
    if (spec[key] !== undefined) atk[key] = spec[key];
  }
}

function applyPhysicsContract() {
  const contract = MK.localPhysics;
  if (!contract || !contract.characters) return;
  for (const c of roster) {
    const profile = contract.characters[c.id];
    if (!profile) continue;
    for (const key of ['mass', 'bodyH', 'bodyW', 'grabRange']) {
      if (Number.isFinite(profile[key])) c[key] = profile[key];
    }
    c.physics = profile;
    if (c.finisher && profile.rangedFinisher !== undefined) {
      c.finisher.rangedFinisher = !!profile.rangedFinisher;
    }
    for (const [id, atk] of Object.entries(c.attacks)) {
      const spec = profile.attacks?.[id];
      if (spec) applyAttackPhysics(atk, spec);
    }
    for (const [id, sup] of Object.entries(c.supS || {})) {
      const spec = profile.supers?.[id];
      if (spec && sup.atk) applyAttackPhysics(sup.atk, spec);
    }
  }
}
applyPhysicsContract();

/* Экспорт */
MK.CHARACTERS = roster;
MK.CHAR_BY_ID = Object.fromEntries(roster.map(c=>[c.id,c]));

/* Расход стамины на любой выстрел: спам стрельбой должен упираться
 * в пустую шкалу. Стоимость единая для всех снарядов и суперов
 * со снарядом; гейт стоит в Fighter.startAttack. */
(function applyShotStaminaCost() {
  const COST = 20;
  for (const c of MK.CHARACTERS) {
    const defs = Object.values(c.attacks || {});
    for (const sup of Object.values(c.supS || {})) if (sup && sup.atk) defs.push(sup.atk);
    for (const atk of defs) {
      /* 0 в шаблоне атаки (core.js) означает «не задано». */
      if (atk.projectile && !(atk.staminaCost > 0)) atk.staminaCost = COST;
    }
  }
})();

/* Копьё Сигрюн: бросок — редкий и дорогой (стамина), но при попадании
 * бьёт больно; удары древком тоже платят стамину, чтобы копьём не
 * спамили. Атаки щитом и топором не расходуют стамину. */
(function applySigrunSpearBalance() {
  const c = MK.CHAR_BY_ID.sigrun;
  if (!c) return;
  const MELEE = {L:10, weaponPoint:12, weaponLow:12, weaponTurn:14};
  for (const id in MELEE) {
    const atk = c.attacks[id];
    if (atk && atk.spear) atk.staminaCost = MELEE[id];
  }
  const thr = c.attacks.weaponRise;
  if (thr) { thr.staminaCost = 34; thr.dmg = 20; }
})();

/* Правила нокдауна/добивания: самый мощный удар игры задаёт порог
 * «на соплях» — потолок оверкилла в минус = 20% от его урона
 * (MK.FINISH_OVERKILL_MAX). heavyFinisher — вертушка (K) и апперкот (HP):
 * единственные удары, роняющие противника ЛЕЖАЧКОМ в фазе добивания. */
(function applyFinishRules() {
  let maxDmg = 0;
  for (const c of MK.CHARACTERS) {
    const defs = Object.values(c.attacks || {});
    for (const sup of Object.values(c.supS || {})) if (sup && sup.atk) defs.push(sup.atk);
    for (const atk of defs) if ((atk.dmg || 0) > maxDmg) maxDmg = atk.dmg || 0;
    if (c.attacks.K) c.attacks.K.heavyFinisher = true;
    if (c.attacks.HP) c.attacks.HP.heavyFinisher = true;
  }
  MK.MAX_HIT_DMG = maxDmg;
  MK.FINISH_OVERKILL_MAX = maxDmg * MK.FINISH_OVERKILL_RATIO;
})();

/* Связки из трёх кнопок. Два универсальных паттерна даются ВСЕМ бойцам:
 *   spin  — верхняя нога ×2 + вертушка с разворота (H → H → K);
 *   upper — нижняя рука ×2 + апперкот (LP → LP → HP).
 * Финальный удар каждой связки усилен и пробивает блок (см. game.js +
 * fighter.js takeHit). Здесь же достраиваем цепочки отмен (cancelInto),
 * чтобы последовательности реально выполнялись: H→H и LP→LP не были
 * разрешены у базовых бойцов. */
const UNIVERSAL_COMBO_NAMES = {
  yumi:   { spin: 'Веерный вихрь',     upper: 'Шёлковая ловушка' },
  kenji:  { spin: 'Вихрь сакуры',      upper: 'Низкий поклон' },
  gopnik: { spin: 'Дворовая вертушка', upper: 'Подбородок' },
  robot:  { spin: 'Турбина ног',       upper: 'Гидропресс' },
  priest: { spin: 'Колокольный вихрь', upper: 'Покаяние' },
  monk:   { spin: 'Колесо дхармы',     upper: 'Ладонь мира' },
  sigrun: { spin: 'Вихрь валькирии',   upper: 'Северный поклон' }
};
(function applyUniversalCombos() {
  for (const c of MK.CHARACTERS) {
    const a = c.attacks || {};
    const allow = (atk, id) => {
      if (atk && Array.isArray(atk.cancelInto) && !atk.cancelInto.includes(id)) atk.cancelInto.push(id);
    };
    /* Цепочки под паттерны: H→H→K и LP→LP→HP. */
    allow(a.H, 'H');
    allow(a.H, 'K');
    if (!c.singleHandStrikes) {
      allow(a.LP, 'LP');
      allow(a.LP, 'HP');
    }

    if (!c.combos) c.combos = {};
    const n = UNIVERSAL_COMBO_NAMES[c.id] || { spin: 'Вертушка-серия', upper: 'Снизу вверх' };
    c.combos['spin_chain'] = {
      name: n.spin, seq: ['H', 'H', 'K'], minHits: 0, bonusDmg: 8,
      description: 'Двойной верхний удар ногой + вертушка с разворота (финал пробивает блок)'
    };
    if (!c.singleHandStrikes) c.combos['upper_chain'] = {
      name: n.upper, seq: ['LP', 'LP', 'HP'], minHits: 0, bonusDmg: 8,
      description: 'Двойной удар снизу + апперкот (финал пробивает блок)'
    };
  }
})();
