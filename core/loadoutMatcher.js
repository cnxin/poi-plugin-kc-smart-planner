/**
 * NGA / Kcwiki 智能配队与自动降级配装引擎
 * 核心能力：
 * 1. 基于提督真实母港舰娘池（自动跳过远征锁死与大破入渠舰），按模板要求选出最优 4~6 舰（防二号机同船冲突）
 * 2. 基于提督真实装备池（自动跳过远征锁死装备），优先复用该舰当前已穿戴的合格装备以减少手动拆装次数
 * 3. 无顶配上位装时自动向下匹配同类最佳可用装备
 * 4. 精确计算全队制空值（含搭载量、改修★制空加成与舰载机熟练度 >> 加成）及先制反潜达标状态
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./constants'),
      require('./nameTranslator'),
      require('./locatorEngine')
    );
  } else {
    root.KCSmartLoadout = factory(
      root.KCSmartConstants,
      root.KCSmartTranslator,
      root.KCSmartLocator
    );
  }
})(typeof self !== 'undefined' ? self : this, function (Constants, Translator, Locator) {
  'use strict';

  // 无条件先制反潜舰名关键字（无需凑满 100 面板反潜即可发动先制对潜）
  const INNATE_OASW_SHIP_KEYWORDS = [
    '五十铃改二', '五十鈴改二',
    '龙田改二', '龍田改二',
    '夕张改二丁', '夕張改二丁',
    '弗莱彻', 'Fletcher',
    '约翰斯顿', 'Johnston',
    '塞缪尔', 'Samuel',
    '杰维斯', 'Jervis',
    '贾努斯', 'Janus',
    '贾维斯',
    '海伍德', 'Heywood',
  ];

  // 各装备槽位角色 (equipRole) 的候选类别 (api_type[2]) 与属性评分器
  const ROLE_MATCHERS = {
    FIGHTER_BEST: {
      label: '舰上战斗机',
      type2List: [6],
      score: (eq) => (eq.tyku + 0.2 * eq.level) * 10 + eq.alv * 2 + eq.houk,
    },
    TORP_BOMBER_BEST: {
      label: '舰上攻击机',
      type2List: [8],
      score: (eq) => eq.raig * 8 + eq.tyku * 5 + eq.saku * 3 + eq.alv * 2 + eq.level,
    },
    TORP_BOMBER_ASW: {
      label: '高对潜舰攻(先制反潜)',
      type2List: [8],
      score: (eq) =>
        (eq.tais >= 7 ? 500 : eq.tais >= 1 ? 120 : 0) +
        eq.tais * 20 +
        eq.raig * 5 +
        eq.tyku * 4 +
        eq.alv * 2 +
        eq.level * 2,
    },
    DIVE_BOMBER_BEST: {
      label: '舰上爆击机',
      type2List: [7],
      score: (eq) => eq.baku * 8 + eq.tyku * 6 + eq.leng * 4 + eq.level * 1.5,
    },
    CARRIER_RECON_SAIUN: {
      label: '彩云/舰侦',
      type2List: [9, 8, 6],
      score: (eq) => {
        if (eq.type2 === 9) {
          const isSaiun = eq.zhName.includes('彩云') || eq.jpName.includes('彩雲');
          return (isSaiun ? 500 : 300) + eq.saku * 10 + eq.level * 2;
        }
        if (eq.type2 === 6) return 100 + eq.tyku * 5;
        return 80 + eq.raig * 4;
      },
    },
    SEAPLANE_FIGHTER: {
      label: '水战/瑞云制空',
      type2List: [45, 11],
      score: (eq) => {
        const base = eq.type2 === 45 ? 300 : 120;
        return base + (eq.tyku + 0.2 * eq.level) * 12 + eq.alv * 3;
      },
    },
    SEAPLANE_BOMBER: {
      label: '水上爆击机(瑞云系)',
      type2List: [11, 10],
      score: (eq) => (eq.type2 === 11 ? 250 : 60) + eq.baku * 8 + eq.tyku * 6 + eq.level * 2,
    },
    SEAPLANE_RECON: {
      label: '水上侦察机/夜侦',
      type2List: [10, 11],
      score: (eq) => (eq.type2 === 10 ? 250 : 90) + eq.saku * 12 + eq.houm * 5 + eq.level * 2,
    },
    MAIN_GUN_LARGE: {
      label: '战舰大口径主炮',
      type2List: [3, 38],
      score: (eq) => eq.houg * 6 + eq.houm * 8 + eq.level * 3,
    },
    MAIN_GUN_MEDIUM: {
      label: '中口径主炮',
      type2List: [2, 1],
      score: (eq) => (eq.type2 === 2 ? 200 : 80) + eq.houg * 8 + eq.houm * 5 + eq.level * 3,
    },
    MAIN_GUN_SMALL_AA: {
      label: '秋月炮/高角防空炮',
      type2List: [1],
      score: (eq) => {
        const isHighAngle = eq.tyku >= 7 || eq.zhName.includes('高角') || eq.jpName.includes('高角');
        return (isHighAngle ? 300 : 100) + eq.tyku * 10 + eq.houg * 5 + eq.level * 4;
      },
    },
    MAIN_GUN_SMALL_FP: {
      label: '驱逐高火力主炮',
      type2List: [1],
      score: (eq) => eq.houg * 12 + eq.tyku * 4 + eq.houk * 3 + eq.level * 4,
    },
    AP_SHELL: {
      label: '彻甲弹',
      type2List: [19, 12, 13],
      score: (eq) => (eq.type2 === 19 ? 400 : 80) + eq.houg * 8 + eq.houm * 6 + eq.level * 3,
    },
    TYPE3_SHELL: {
      label: '三式弹(对陆)',
      type2List: [18, 37, 19],
      score: (eq) => (eq.type2 === 18 ? 500 : 100) + eq.tyku * 6 + eq.level * 2,
    },
    MINI_SUB: {
      label: '甲标的(先制雷)',
      type2List: [22, 5],
      score: (eq) => (eq.type2 === 22 ? 600 : 80) + eq.raig * 8 + eq.houm * 5 + eq.level * 2,
    },
    TORPEDO_BEST: {
      label: '酸素鱼雷',
      type2List: [32, 5],
      score: (eq) => eq.raig * 10 + eq.houm * 5 + eq.level * 3,
    },
    RADAR_SURFACE_LOS: {
      label: '高索敌水上电探',
      type2List: [12, 13],
      score: (eq) => eq.saku * 12 + eq.houm * 8 + eq.level * 3,
    },
    RADAR_AA: {
      label: '对空电探(对空≥2)',
      type2List: [12, 13],
      score: (eq) => (eq.tyku >= 2 ? 400 : 0) + eq.tyku * 14 + eq.saku * 5 + eq.houm * 5 + eq.level * 3,
    },
    SONAR_BEST: {
      label: '声呐(水中探信仪)',
      type2List: [14, 40],
      score: (eq) => eq.tais * 15 + eq.houm * 4 + eq.level * 3,
    },
    DEPTH_CHARGE_PROJ: {
      label: '爆雷投射机',
      type2List: [15],
      score: (eq) => {
        const isProj = eq.zhName.includes('投射') || eq.jpName.includes('投射') || eq.zhName.includes('迫击') || eq.zhName.includes('火箭');
        return (isProj ? 300 : 140) + eq.tais * 14 + eq.level * 3;
      },
    },
    DEPTH_CHARGE: {
      label: '爆雷(协同加深伤)',
      type2List: [15, 14],
      score: (eq) => {
        const isPureDC = eq.type2 === 15 && !eq.zhName.includes('投射') && !eq.jpName.includes('投射');
        return (isPureDC ? 320 : 150) + eq.tais * 14 + eq.level * 3;
      },
    },
    ANTI_LAND_CRAFT: {
      label: '对陆大发/内火艇',
      type2List: [24, 46],
      score: (eq) => (eq.type2 === 46 ? 320 : 280) + eq.level * 5 + (eq.zhName.includes('战车') || eq.zhName.includes('陆战') ? 80 : 0),
    },
    TURBINE: {
      label: '改良型舰本式涡轮',
      type2List: [17],
      score: (eq) => {
        const isTurbine = eq.zhName.includes('涡轮') || eq.jpName.includes('タービン');
        return isTurbine ? 500 + eq.houk : 150 + eq.houk;
      },
    },
    BOILER: {
      label: '新型高温高压缶/锅炉',
      type2List: [17],
      score: (eq) => {
        const isBoiler = !eq.zhName.includes('涡轮') && !eq.jpName.includes('タービン');
        return (isBoiler ? 500 : 100) + eq.houk * 10 + eq.level * 2;
      },
    },
    DRUM: {
      label: '运输桶(带路)',
      type2List: [30],
      score: () => 500,
    },
    AA_GUN_EX: {
      label: '打孔对空机枪',
      type2List: [21],
      score: (eq) => eq.tyku * 10 + eq.houk * 4 + eq.level * 2,
    },
    LOOKOUT_EX: {
      label: '打孔见张员/机枪',
      type2List: [39, 21],
      score: (eq) => (eq.type2 === 39 ? 450 : 150) + eq.tyku * 6 + eq.houk * 5 + eq.level * 2,
    },
    // ==================== 秋刀鱼祭专用渔具槽位规则 ====================
    SAURY_ACTIVE_SONAR: {
      label: '主动探信仪(三式/ASDIC)',
      type2List: [14, 40],
      filter: (eq) => !eq.jpName.includes('聴音機') && !eq.zhName.includes('听音机'),
      score: (eq) => 900 + eq.tais * 14 + eq.level * 4,
    },
    SAURY_SEARCHLIGHT: {
      label: '探照灯/大型探照灯(集鱼光源)',
      type2List: [42, 29, 39],
      score: (eq) => {
        if (eq.type2 === 42) return 960 + eq.level * 5;
        if (eq.type2 === 29) return 820 + eq.level * 5;
        return 360 + eq.level * 3;
      },
    },
    SAURY_SWORDFISH_TORP: {
      label: '剑鱼系/高对潜舰攻(捞鱼+先制反潜)',
      type2List: [8],
      score: (eq) => {
        const isSwordfish =
          eq.jpName.includes('Swordfish') ||
          eq.zhName.includes('Swordfish') ||
          eq.zhName.includes('剑鱼');
        return (
          (isSwordfish ? 950 : 220) +
          eq.tais * 12 +
          eq.raig * 6 +
          eq.tyku * 4 +
          eq.alv * 2 +
          eq.level * 3
        );
      },
    },
    SAURY_SEAPLANE: {
      label: '瑞云/剑鱼水侦/双座水侦(捞鱼特效)',
      type2List: [11, 10],
      score: (eq) => {
        const isSwordfish =
          eq.jpName.includes('Swordfish') || eq.zhName.includes('Swordfish');
        if (isSwordfish) return 980 + eq.saku * 8 + eq.level * 3;
        if (eq.type2 === 11) return 840 + eq.baku * 6 + eq.tyku * 6 + eq.level * 3;
        const isSingleSeatInvalid =
          eq.jpName.includes('紫雲') ||
          eq.zhName.includes('紫云') ||
          eq.jpName.includes('零式小型');
        return (isSingleSeatInvalid ? 50 : 730) + eq.saku * 10 + eq.level * 3;
      },
    },
    SAURY_PATROL_OR_SONAR: {
      label: '哨戒机/旋翼机/三式探信仪',
      type2List: [26, 25, 14],
      filter: (eq) =>
        eq.type2 !== 14 || (!eq.jpName.includes('聴音機') && !eq.zhName.includes('听音机')),
      score: (eq) => {
        if (eq.type2 === 26 || eq.type2 === 25) return 920 + eq.tais * 10 + eq.level * 3;
        return 800 + eq.tais * 14 + eq.level * 4;
      },
    },
    SAURY_LOOKOUT: {
      label: '熟练/水雷见张员(捕鱼索敌)',
      type2List: [39, 12],
      score: (eq) => {
        if (eq.type2 === 39) {
          const isTorpSq = eq.zhName.includes('水雷') || eq.jpName.includes('水雷');
          return 900 + (isTorpSq ? 50 : 0) + eq.level * 4;
        }
        return 140 + eq.saku * 8 + eq.level * 2;
      },
    },
  };

  // 提取舰娘基础舰名（去除 改二/改/甲/乙/丙/丁/特 等改造后缀，用于防止同队选入二号机！）
  function getBaseShipName(zhName) {
    if (!zhName) return '';
    return zhName
      .replace(/(航改二|改二重|改二丙|改二乙|改二甲|改二特|改二丁|改二戊|改二|丁改|乙改|改母|Due|Mk\.II.*|改|甲|乙|丙|丁)$/g, '')
      .trim();
  }

  // 护卫空母 (CVE) 名单：1-5 与 7-4 带路及轻母先制反潜限定
  const ESCORT_CARRIER_KEYWORDS = [
    '神鹰', '神鷹',
    '大鹰', '大鷹',
    '云鹰', '雲鷹',
    'Gambier', 'ガンビア',
    '瑞凤改二乙', '瑞鳳改二乙',
    '龙凤改二戊', '龍鳳改二戊',
    '山汐丸', '熊野丸',
  ];

  function isEscortCarrier(ship) {
    if (!ship || ship.stype !== 7) return false;
    return ESCORT_CARRIER_KEYWORDS.some((kw) =>
      Translator.matchShipKeyword(ship.jpName, ship.zhName, kw)
    );
  }

  function hasInnateOasw(ship) {
    return INNATE_OASW_SHIP_KEYWORDS.some((kw) =>
      Translator.matchShipKeyword(ship.jpName, ship.zhName, kw)
    );
  }

  function isYubariKaiNiSeries(ship) {
    if (!ship || ship.stype !== 3) return false;
    return (
      ship.jpName.startsWith('夕張改二') ||
      ship.zhName.startsWith('夕张改二')
    );
  }

  function isIseHyuugaKaiNi(ship) {
    if (!ship || ship.stype !== 10) return false;
    return ['伊势改二', '伊勢改二', '日向改二'].some((kw) =>
      Translator.matchShipKeyword(ship.jpName, ship.zhName, kw)
    );
  }

  /**
   * 检查舰娘与装备的硬性穿戴兼容限制（支持主槽按格号校验 & 补强增设孔校验）
   * - 在 Poi 实机环境下：优先读取官方 api_start2 的 $shipTypes 与 $equipShip 表（100% 与游戏服务器一致）
   * - 在离线演示环境下：执行严密的全舰种/特殊改二白名单与黑名单规则
   */
  function canShipEquipItem(ship, equip, portIndex, slotOpts) {
    if (!ship || !equip) return false;
    const opts = slotOpts || {};
    const isExSlot = Boolean(opts.isExSlot);
    const slotZeroIdx = typeof opts.slotZeroIdx === 'number' ? opts.slotZeroIdx : -1;
    const st = Number(ship.stype);
    const t2 = Number(equip.type2);

    // 1. 补强增设（打孔格）严格白名单：严禁主炮/大型电探/声呐/飞机混入打孔格
    if (isExSlot) {
      if (![17, 21, 23, 39, 43, 44].includes(t2)) return false;
      if (t2 === 39 && [7, 11, 18, 13, 14].includes(st)) return false;
      if (t2 === 21 && (st === 13 || st === 14)) return false;
      return true;
    }

    // 2. 游戏客户端特殊槽位序号硬限制（即使 $equipShip 允许上舰，也受格位号限制）
    if (isIseHyuugaKaiNi(ship) && slotZeroIdx >= 2 && [3, 38, 4].includes(t2)) {
      // 伊势改二/日向改二仅第 1、2 格可装主炮/副炮，第 3~5 格禁装主炮
      return false;
    }
    if (isYubariKaiNiSeries(ship)) {
      // 夕张改二全系无搭载且禁装水侦/水爆/水战与大型电探
      if ([10, 11, 45, 13].includes(t2)) return false;
      if (slotZeroIdx === 3 && ![1, 14, 15, 21, 23, 24, 36, 37, 43, 44, 46].includes(t2)) {
        return false;
      }
      if (slotZeroIdx === 4) {
        const isTurbine =
          t2 === 17 && (equip.jpName.includes('タービン') || equip.zhName.includes('涡轮'));
        if (!isTurbine && ![12, 21, 23, 36, 39, 43].includes(t2)) return false;
      }
    }

    // 3. Poi 实机官方 api_start2 主数据精确判定 ($shipTypes + $equipShip)
    const mstShipTypes = portIndex && portIndex.mstShipTypes;
    if (mstShipTypes && Object.keys(mstShipTypes).length > 0) {
      const mstEquipShip = (portIndex && portIndex.mstEquipShip) || {};
      const shipOverride =
        mstEquipShip[ship.masterId] || mstEquipShip[String(ship.masterId)];
      if (shipOverride && shipOverride.api_equip_type) {
        const et = shipOverride.api_equip_type;
        if (Array.isArray(et)) {
          return et.map(Number).includes(t2);
        }
        if (typeof et === 'object') {
          const rule = et[t2] !== undefined ? et[t2] : et[String(t2)];
          if (rule === undefined) return false;
          if (Array.isArray(rule) && rule.length > 0) {
            return rule.map(Number).includes(Number(equip.masterId));
          }
          return true;
        }
      }
      const stEntry = mstShipTypes[st] || mstShipTypes[String(st)];
      if (stEntry && stEntry.api_equip_type) {
        return Number(stEntry.api_equip_type[t2] || stEntry.api_equip_type[String(t2)] || 0) === 1;
      }
    }

    // 4. 离线环境完整舰种穿戴规则兜底
    // 4.1 海防舰 (st=1，如对马/择捉/占守/松轮)：严禁装大型电探(13，如32号电探)、鱼雷(5)、探照灯(29/42)、运输桶(30)、大型声呐(40)及任何飞机
    if (st === 1) {
      return [1, 12, 14, 15, 17, 21, 23, 33, 36, 37, 39, 43, 44].includes(t2);
    }
    // 4.2 驱逐舰 (st=2)：严禁装大型电探(13，仅霞改二乙例外)、副炮(4)、中大口径主炮(2/3/38)、大型声呐(40)、甲标的(22)及飞机
    if (st === 2) {
      if (t2 === 13) {
        return Translator.matchShipKeyword(ship.jpName, ship.zhName, '霞改二乙');
      }
      return [1, 5, 12, 14, 15, 16, 17, 21, 23, 24, 29, 30, 33, 36, 37, 39, 43, 44, 46].includes(t2);
    }
    // 4.3 大型电探 (13，如32号水上电探) 额外禁装舰种：潜艇(13,14)、水母(16)、扬陆(17)、潜母(20)、补给(22)
    if (t2 === 13 && [13, 14, 16, 17, 20, 22].includes(st)) {
      return false;
    }
    // 4.4 潜水舰专用鱼雷(32)仅潜艇(13,14)可带；潜艇禁带普通电探(12/13)、主炮(1/2/3)、普通声呐(14)等
    if (t2 === 32 && st !== 13 && st !== 14) return false;
    if ((st === 13 || st === 14) && ![5, 32, 17, 22, 23, 43, 44, 51, 10, 11, 45].includes(t2)) {
      if ((t2 === 10 || t2 === 11 || t2 === 45) && st !== 14) return false;
      return false;
    }
    // 4.5 甲标的(22)仅限雷巡(4)、水母(16)、潜艇(13,14)及特定改二轻巡/航巡
    if (t2 === 22) {
      if ([4, 16, 13, 14].includes(st)) return true;
      const midgetCapable = ['阿武隈改二', '由良改二', '夕张改二特', '矢矧改二乙', '球磨改二', '最上改二特'];
      return midgetCapable.some((kw) => Translator.matchShipKeyword(ship.jpName, ship.zhName, kw));
    }
    // 4.6 水战(45)/水爆(11)/水侦(10) 限制
    if (t2 === 10 && [1, 2, 7, 11, 13, 18].includes(st)) return false;
    if (t2 === 45 || t2 === 11) {
      if ([6, 10, 16, 17, 22].includes(st)) return true;
      if (st === 20 && t2 === 45) return true;
      if ((st === 8 || st === 9 || st === 12) && t2 === 45) {
        const spfBb = ['大和改二', '武藏改二', '长门改二', '陆奥改二', '金刚改二丙', '意大利', '罗马', '扎拉'];
        return spfBb.some((kw) => Translator.matchShipKeyword(ship.jpName, ship.zhName, kw));
      }
      if (st === 3) {
        if (t2 === 45) {
          const spfCl = ['由良改二', '多摩改二', '球磨改二', '矢矧改二', '能代改二', '阿贺野', '酒匂', '大淀', 'Gotland', '哥特兰'];
          return spfCl.some((kw) => Translator.matchShipKeyword(ship.jpName, ship.zhName, kw));
        }
        return ['矢矧改二乙', '由良改二', 'Gotland', '哥特兰'].some((kw) =>
          Translator.matchShipKeyword(ship.jpName, ship.zhName, kw)
        );
      }
      return false;
    }
    // 4.7 舰战/舰攻/舰爆/舰侦 (6,7,8,9)：仅空母系(7,11,18)及伊势/日向改二(舰战/舰爆)可装
    if ([6, 7, 8, 9].includes(t2)) {
      if ([7, 11, 18].includes(st)) return true;
      if (st === 10 && (t2 === 6 || t2 === 7)) {
        return isIseHyuugaKaiNi(ship);
      }
      return false;
    }
    // 4.8 空母系 (7,11,18) 禁装鱼雷(5)、水侦(10)、探照灯(29/42)、见张员(39)、运输桶(30)；轻母装声呐(14)仅限神鹰/大鹰/云鹰
    if ([7, 11, 18].includes(st)) {
      if ([1, 2, 3, 5, 10, 11, 18, 19, 22, 24, 29, 30, 38, 39, 40, 42, 45, 46].includes(t2)) {
        return false;
      }
      if ((t2 === 14 || t2 === 15) && st === 7) {
        return ['神鹰', '神鷹', '大鹰', '大鷹', '云鹰', '雲鷹'].some((kw) =>
          Translator.matchShipKeyword(ship.jpName, ship.zhName, kw)
        );
      }
      if ((t2 === 14 || t2 === 15) && st !== 7) return false;
      if ((t2 === 25 || t2 === 26) && st === 7) {
        return isEscortCarrier(ship);
      }
      if ((t2 === 25 || t2 === 26) && st !== 7) return false;
    }
    // 4.9 水母(16)中口径主炮(2)仅日进可带；潜母(20)禁带小口径主炮(1)
    if (st === 16 && t2 === 2) {
      return Translator.matchShipKeyword(ship.jpName, ship.zhName, '日进') ||
        Translator.matchShipKeyword(ship.jpName, ship.zhName, '日進');
    }
    if (st === 20 && t2 === 1) return false;
    // 4.10 轻巡/雷巡/练巡禁装大口径(3,38)或三式弹(18)/彻甲弹(19)
    if ([3, 4, 16, 20, 21, 22].includes(st) && [3, 38, 18, 19].includes(t2)) return false;
    // 4.11 大型探照灯(42)仅战舰系(8,9,10,12)可装；普通探照灯(29)海防/雷巡/空母/潜艇不可装
    if (t2 === 42 && ![8, 9, 10, 12].includes(st)) return false;
    if (t2 === 29 && ![2, 3, 5, 6, 8, 9, 10, 12, 16, 20, 21].includes(st)) return false;
    // 4.12 见张员(39)空母系与潜艇不可装
    if (t2 === 39 && [7, 11, 18, 13, 14].includes(st)) return false;
    // 4.13 旋翼机(25)/对潜哨戒机(26)仅护卫轻母(7)、航巡(6)、航战(10)、水母(16)、扬陆(17)、补给(22)可装
    if ((t2 === 25 || t2 === 26) && ![6, 7, 10, 16, 17, 22].includes(st)) return false;

    return true;
  }

  /**
   * 计算单格舰载机/水上机制空值（精确公式）
   */
  function calcSlotFighterPower(equip, slotSize) {
    if (!equip || slotSize <= 0) return 0;
    const t2 = equip.type2;
    // 参与航空战制空的类别：舰战(6), 舰爆(7), 舰攻(8), 水爆(11), 水战(45)
    if (![6, 7, 8, 11, 45].includes(t2)) return 0;

    let improvCoeff = 0;
    if (t2 === 6 || t2 === 45) improvCoeff = 0.2;
    else if (t2 === 7 && equip.tyku > 0) improvCoeff = 0.25; // 爆战

    const effectiveAa = equip.tyku + improvCoeff * (equip.level || 0);
    let alvBonus = 0;
    const alv = Math.min(7, Math.max(0, equip.alv || 0));
    if (t2 === 6 || t2 === 45) alvBonus = Constants.ALV_FIGHTER_BONUS[alv];
    else if (t2 === 11) alvBonus = Constants.ALV_SEAPLANE_BOMBER_BONUS[alv];
    else if (t2 === 7 || t2 === 8) alvBonus = Constants.ALV_ATTACKER_BONUS[alv];

    return Math.floor(effectiveAa * Math.sqrt(slotSize) + alvBonus);
  }

  /**
   * 为给定配队模板自动从玩家母港匹配最佳舰娘与具体装备实例，并标注精确位置
   */
  function matchTemplateToPort(template, portIndex, options = {}) {
    if (template && typeof template.customMatcher === 'function') {
      return template.customMatcher(portIndex, options);
    }
    const sortMode = options.sortMode || 'lv';
    const usedShipRosterIds = new Set();
    const usedBaseNames = new Set();
    const usedEquipRosterIds = new Set();

    const availableShips = (portIndex.ships || []).filter(
      (s) => !s.onExpedition && !s.inDock && s.damageState !== 'taiha'
    );
    const allShipsFallback = portIndex.ships || [];

    const slotResults = [];
    let totalAirPower = 0;
    const warnings = [];

    // 第一阶段：逐号位挑选最佳可用舰娘
    const selectedShips = template.slots.map((slotDef) => {
      const pickFromPool = (pool) => {
        const candidates = pool.filter((s) => {
          if (usedShipRosterIds.has(s.rosterId)) return false;
          const baseName = getBaseShipName(s.zhName);
          if (usedBaseNames.has(baseName)) return false; // 游戏禁止同一舰队编入两艘同名舰！

          // 1. 强制舰名要求（如第五战队妙高/那智/羽黑、长波改二、十八驱等）
          if (slotDef.mustMatchName && slotDef.mustMatchName.length > 0) {
            const nameMatched = slotDef.mustMatchName.some((kw) =>
              Translator.matchShipKeyword(s.jpName, s.zhName, kw)
            );
            if (!nameMatched) return false;
          }

          // 2. 舰种要求（若限定护卫轻母 cveOnly，普通轻母不予入选以免 1-5/7-4 沟出路线！）
          if (slotDef.preferStypes && slotDef.preferStypes.length > 0) {
            if (!slotDef.preferStypes.includes(s.stype)) return false;
          }
          if (slotDef.cveOnly && s.stype === 7 && !isEscortCarrier(s)) {
            return false;
          }

          // 3. 航速要求（注意夕张改二特装涡轮后可提速，此处放行指定名）
          if (slotDef.requireFast && !s.isFast && !slotDef.mustMatchName) {
            return false;
          }

          return true;
        });

        if (candidates.length === 0) return null;

        // 综合评分选出最契合该槽位的舰娘
        candidates.sort((a, b) => {
          const scoreShip = (s) => {
            let sc = s.lv * 3;
            // 若命中 NGA/Wiki 推荐改二名单，加高权重
            if (slotDef.preferNames) {
              const idx = slotDef.preferNames.findIndex((kw) =>
                Translator.matchShipKeyword(s.jpName, s.zhName, kw)
              );
              if (idx !== -1) sc += 500 - idx * 25;
            }
            // 若要求先制反潜，优先选高裸反潜或海防/护卫轻母/无条件先制反潜舰
            if (slotDef.aswPreemptive) {
              if (hasInnateOasw(s)) sc += 380;
              else if (isEscortCarrier(s) && s.nakedAsw >= 50) sc += 360;
              else if (s.stype === 1 && s.nakedAsw >= 42) sc += 340;
              else if (s.nakedAsw >= 72) sc += 320;
              sc += s.nakedAsw * 2;
            }
            // 优先复用当前已在第一舰队且健康的舰娘（减少编成点击次数！）
            if (s.fleetInfo && s.fleetInfo.fleetId === 1) sc += 45;
            // 舰种优先级微调（按 preferStypes 数组先后顺序）
            if (slotDef.preferStypes) {
              const stIdx = slotDef.preferStypes.indexOf(s.stype);
              if (stIdx !== -1) sc += (5 - stIdx) * 15;
            }
            if (s.cond >= 49) sc += 15;
            return sc;
          };
          return scoreShip(b) - scoreShip(a);
        });

        return candidates[0];
      };

      let chosen = pickFromPool(availableShips);
      let fallbackReason = null;
      if (!chosen) {
        // 退回包含远征中/入渠中的全母港搜索，以便告知提督“你有这艘任务船但正在远征/泡澡！”
        chosen = pickFromPool(allShipsFallback);
        if (chosen) {
          if (chosen.onExpedition) fallbackReason = '当前正在远征中（需等远征归来后再编入）';
          else if (chosen.inDock || chosen.damageState === 'taiha') fallbackReason = '当前大破或正在入渠修理中';
        }
      }

      if (chosen) {
        usedShipRosterIds.add(chosen.rosterId);
        usedBaseNames.add(getBaseShipName(chosen.zhName));
      }
      return { slotDef, ship: chosen, fallbackReason };
    });

    // 第二阶段：为选出的每艘舰娘智能分配真实仓库装备（优先复用自身已穿戴的合格装备，且严格按真实格数满格推荐！）
    const usableEquips = (portIndex.equips || []).filter((e) => !e.onExpedition);

    // 跨船追踪全队是否已安排彩云（防 T 不利全队 1 架生效，避免 5 格航母补槽再塞第 2 架）
    let fleetHasSaiun = selectedShips.some(
      ({ slotDef, ship }) =>
        ship && (slotDef.equipRoles || []).slice(0, Math.max(1, Number(ship.slotNum) || 3)).includes('CARRIER_RECON_SAIUN')
    );

    const isMainGunRole = (r) =>
      r === 'MAIN_GUN_LARGE' || r === 'MAIN_GUN_MEDIUM' || r === 'MAIN_GUN_SMALL_FP' || r === 'MAIN_GUN_SMALL_AA';
    const isRadarRole = (r) => r === 'RADAR_SURFACE_LOS' || r === 'RADAR_AA';
    const isReconOrSeaplaneRole = (r) =>
      r === 'SEAPLANE_RECON' || r === 'SEAPLANE_BOMBER' || r === 'SAURY_SEAPLANE';

    function shipCanEquipType2(ship, t2) {
      return canShipEquipItem(ship, { type2: t2, masterId: 0, jpName: '', zhName: '' }, portIndex, { isExSlot: false });
    }

    /**
     * 当入选舰娘真实格数 (4格/5格，如神鹰改二、矢矧改二乙、大和改二、赤城改二、塔什干改)
     * 多于模板基础定义的槽位数时，智能补齐第 4 / 第 5 格的合理装备角色，绝不留空格
     */
    function buildFullRoleListForShip(ship, slotDef) {
      const targetSlots = Math.max(1, Number(ship.slotNum) || 3);
      const roles = (slotDef.equipRoles || []).slice(0, targetSlots);
      const isSaury = Boolean(template && template.forbidDepthCharge);
      const needsAir = (template.targetAirPower || 0) > 0;
      const isInstallationMap = template && (template.id === '4-5_HARBOUR_ASSAULT' || template.map === '4-5');

      while (roles.length < targetSlots) {
        const nextIdx = roles.length;
        const gunCount = roles.filter(isMainGunRole).length;
        const hasRadar = roles.some(isRadarRole);
        const hasRecon = roles.some(isReconOrSeaplaneRole);
        const hasSonarRole = roles.includes('SONAR_BEST') || roles.includes('SAURY_ACTIVE_SONAR');
        const hasProjRole = roles.includes('DEPTH_CHARGE_PROJ');
        const hasDcRole = roles.includes('DEPTH_CHARGE');
        let extraRole = 'RADAR_SURFACE_LOS';

        if (isYubariKaiNiSeries(ship)) {
          if (nextIdx === 3) {
            // 夕张改二系第 4 格禁装中口径主炮与电探；已有 2 门主炮时不再塞第 3 门主炮
            extraRole = isSaury
              ? 'SAURY_ACTIVE_SONAR'
              : slotDef.aswPreemptive
              ? !hasSonarRole
                ? 'SONAR_BEST'
                : 'DEPTH_CHARGE_PROJ'
              : 'AA_GUN_EX';
          } else {
            // 夕张第 5 格不再无脑塞单涡轮（单涡轮不提速）
            extraRole = hasRadar ? 'AA_GUN_EX' : 'RADAR_SURFACE_LOS';
          }
        } else if ([7, 11, 18].includes(ship.stype)) {
          if (isSaury && isEscortCarrier(ship)) {
            extraRole = 'SAURY_PATROL_OR_SONAR';
          } else if (!fleetHasSaiun && !roles.includes('CARRIER_RECON_SAIUN')) {
            extraRole = 'CARRIER_RECON_SAIUN';
            fleetHasSaiun = true;
          } else if ((template.targetAirPower || 0) >= 300) {
            extraRole = 'FIGHTER_BEST';
          } else if (isInstallationMap) {
            extraRole = 'TORP_BOMBER_BEST';
          } else {
            extraRole = isSaury ? 'FIGHTER_BEST' : 'TORP_BOMBER_BEST';
          }
        } else if ([8, 9, 10, 12].includes(ship.stype)) {
          if (isSaury) {
            extraRole = ship.stype === 10 ? 'SAURY_SEAPLANE' : 'RADAR_SURFACE_LOS';
          } else if (gunCount === 1 && (!isIseHyuugaKaiNi(ship) || nextIdx < 2)) {
            extraRole = 'MAIN_GUN_LARGE';
          } else if (needsAir && !hasRecon) {
            extraRole = 'SEAPLANE_RECON';
          } else if (ship.stype === 10 && needsAir) {
            extraRole = isIseHyuugaKaiNi(ship) ? 'FIGHTER_BEST' : 'SEAPLANE_FIGHTER';
          } else {
            extraRole = 'RADAR_SURFACE_LOS';
          }
        } else if ([3, 4, 5, 6, 16, 20, 21].includes(ship.stype)) {
          if (isSaury) {
            extraRole = [6, 16].includes(ship.stype) ? 'SAURY_SEAPLANE' : 'SAURY_ACTIVE_SONAR';
          } else if (slotDef.aswPreemptive) {
            // 反潜位优先补齐 声呐 + 投射机 + 爆雷 三件套，避免重复双声呐
            if (!hasSonarRole) extraRole = 'SONAR_BEST';
            else if (!hasProjRole) extraRole = 'DEPTH_CHARGE_PROJ';
            else if (!hasDcRole) extraRole = 'DEPTH_CHARGE';
            else extraRole = 'SONAR_BEST';
          } else if (gunCount === 1 && [3, 4, 5, 6].includes(ship.stype)) {
            extraRole = 'MAIN_GUN_MEDIUM';
          } else if (gunCount >= 2 && needsAir && !hasRecon && [3, 5, 6, 16].includes(ship.stype) && shipCanEquipType2(ship, 10)) {
            extraRole = 'SEAPLANE_RECON';
          } else if (hasRadar && !roles.includes('MINI_SUB') && shipCanEquipType2(ship, 22)) {
            extraRole = 'MINI_SUB';
          } else if (hasRadar && shipCanEquipType2(ship, 14) && (template.map === '7-4' || template.map === '7-1')) {
            extraRole = 'SONAR_BEST';
          } else {
            extraRole = 'RADAR_SURFACE_LOS';
          }
        } else if ([1, 2].includes(ship.stype)) {
          if (isSaury) {
            extraRole = 'SAURY_ACTIVE_SONAR';
          } else if (slotDef.aswPreemptive) {
            if (!hasSonarRole) extraRole = 'SONAR_BEST';
            else if (!hasProjRole) extraRole = 'DEPTH_CHARGE_PROJ';
            else if (!hasDcRole) extraRole = 'DEPTH_CHARGE';
            else extraRole = 'SONAR_BEST';
          } else {
            extraRole = hasRadar ? 'MAIN_GUN_SMALL_FP' : 'RADAR_SURFACE_LOS';
          }
        } else if ([13, 14].includes(ship.stype)) {
          extraRole = 'TORPEDO_BEST';
        }

        roles.push(extraRole);
      }

      return roles;
    }

    function pickBestEquipForRole(roleKey, ship, slotOpts) {
      const baseMatcher = ROLE_MATCHERS[roleKey];
      if (!baseMatcher || !ship) return null;
      const opts = slotOpts || {};
      let activeMatcher = baseMatcher;
      let isFallback = false;

      let candidates = usableEquips.filter(
        (e) =>
          !usedEquipRosterIds.has(e.rosterId) &&
          baseMatcher.type2List.includes(e.type2) &&
          (!baseMatcher.filter || baseMatcher.filter(e)) &&
          canShipEquipItem(ship, e, portIndex, opts)
      );

      // 若该舰无法穿戴首选 role 或仓库已分光，按舰种合法梯度自动降级并标记 isFallback
      if (candidates.length === 0) {
        const isSaury = Boolean(template && template.forbidDepthCharge);
        const fallbackChain = opts.isExSlot
          ? ['SAURY_LOOKOUT', 'LOOKOUT_EX', 'AA_GUN_EX']
          : roleKey === 'FIGHTER_BEST'
          ? ['SEAPLANE_FIGHTER', 'SEAPLANE_RECON', 'AP_SHELL', 'MAIN_GUN_LARGE']
          : roleKey === 'SEAPLANE_FIGHTER'
          ? ['SEAPLANE_BOMBER', 'SEAPLANE_RECON', 'MAIN_GUN_MEDIUM', 'RADAR_SURFACE_LOS']
          : roleKey === 'MINI_SUB'
          ? ['TORPEDO_BEST', 'MAIN_GUN_MEDIUM', 'RADAR_SURFACE_LOS', 'MAIN_GUN_SMALL_FP']
          : roleKey === 'TORP_BOMBER_ASW'
          ? ['TORP_BOMBER_BEST', 'SAURY_PATROL_OR_SONAR', 'FIGHTER_BEST']
          : roleKey === 'SAURY_SEARCHLIGHT'
          ? ['SAURY_LOOKOUT', 'SAURY_ACTIVE_SONAR', 'RADAR_SURFACE_LOS', 'MAIN_GUN_SMALL_FP']
          : roleKey === 'SAURY_SWORDFISH_TORP'
          ? ['TORP_BOMBER_BEST', 'SAURY_PATROL_OR_SONAR', 'FIGHTER_BEST', 'SAURY_ACTIVE_SONAR', 'RADAR_SURFACE_LOS', 'MAIN_GUN_SMALL_FP']
          : roleKey === 'SAURY_PATROL_OR_SONAR'
          ? isSaury
            ? ['SAURY_ACTIVE_SONAR', 'CARRIER_RECON_SAIUN', 'SAURY_SWORDFISH_TORP', 'FIGHTER_BEST', 'RADAR_SURFACE_LOS', 'MAIN_GUN_SMALL_FP']
            : ['SONAR_BEST', 'CARRIER_RECON_SAIUN', 'TORP_BOMBER_BEST', 'FIGHTER_BEST']
          : roleKey === 'SAURY_ACTIVE_SONAR'
          ? ['SAURY_LOOKOUT', 'RADAR_SURFACE_LOS', 'MAIN_GUN_SMALL_FP', 'AA_GUN_EX']
          : roleKey === 'SAURY_SEAPLANE'
          ? ['SEAPLANE_RECON', 'SAURY_ACTIVE_SONAR', 'RADAR_SURFACE_LOS', 'MAIN_GUN_SMALL_FP']
          : roleKey === 'SAURY_LOOKOUT'
          ? ['SAURY_ACTIVE_SONAR', 'RADAR_SURFACE_LOS', 'MAIN_GUN_SMALL_FP']
          : [7, 11, 18].includes(ship.stype)
          ? ['FIGHTER_BEST', 'TORP_BOMBER_BEST', 'DIVE_BOMBER_BEST', 'CARRIER_RECON_SAIUN', 'RADAR_SURFACE_LOS']
          : ['RADAR_SURFACE_LOS', 'SONAR_BEST', 'MAIN_GUN_MEDIUM', 'MAIN_GUN_SMALL_FP', 'AA_GUN_EX'];

        for (const fbRole of fallbackChain) {
          const fbMatcher = ROLE_MATCHERS[fbRole];
          if (!fbMatcher) continue;
          candidates = usableEquips.filter(
            (e) =>
              !usedEquipRosterIds.has(e.rosterId) &&
              fbMatcher.type2List.includes(e.type2) &&
              (!fbMatcher.filter || fbMatcher.filter(e)) &&
              canShipEquipItem(ship, e, portIndex, opts)
          );
          if (candidates.length > 0) {
            activeMatcher = fbMatcher;
            isFallback = true;
            break;
          }
        }
      }

      if (candidates.length === 0) return null;

      candidates.sort((a, b) => {
        const scoreWithStickiness = (eq) => {
          let s = activeMatcher.score(eq);
          // 核心护肝优化：若本舰身上已经穿着同类型合格装备，赋予粘性加分避免无谓换装！
          if (eq.holder && eq.holder.shipRosterId === ship.rosterId) {
            s += 45;
          } else if (!eq.isEquipped) {
            // 空闲仓库装备略优于去别的船身上扒装备
            s += 15;
          }
          return s;
        };
        return scoreWithStickiness(b) - scoreWithStickiness(a);
      });

      const best = candidates[0];
      usedEquipRosterIds.add(best.rosterId);
      return {
        equip: best,
        isFallback,
        actualRoleLabel: activeMatcher.label,
      };
    }

    selectedShips.forEach(({ slotDef, ship, fallbackReason }, sIdx) => {
      if (!ship) {
        const missingTip = slotDef.mustMatchName
          ? `母港缺少任务指定舰娘：${slotDef.mustMatchName.slice(0, 3).join(' / ')}`
          : `母港暂无符合条件舰娘（${slotDef.role}）`;
        warnings.push(`${sIdx + 1}号位：${missingTip}`);
        slotResults.push({
          slotNumber: sIdx + 1,
          roleLabel: slotDef.role,
          ship: null,
          shipLocation: null,
          missingReason: missingTip,
          equips: [],
          exEquip: null,
          shipAirPower: 0,
          oaswStatus: null,
        });
        return;
      }

      if (fallbackReason) {
        warnings.push(`${ship.zhName}：${fallbackReason}`);
      }

      const roleList = buildFullRoleListForShip(ship, slotDef);
      const maxMainSlots = roleList.length;
      const assignedEquips = [];
      let shipAirPower = 0;
      let eqAswSum = 0;
      let hasSonar = false;

      // 将舰载机 / 水上机按搭载量分配到更大的合法格子（兼容空母、航战、航巡、水母及 4 格轻巡）
      const isCarrierLike = [7, 11, 18].includes(ship.stype);
      const isHybridPlaneShip = [3, 6, 8, 9, 10, 12, 16, 20].includes(ship.stype) && !isYubariKaiNiSeries(ship);
      const slotIndices = roleList.map((_, i) => i);
      const slotSizes = slotIndices.map((idx) => ship.onslot[idx] || 0);
      const hasVaryingOnslot = new Set(slotSizes).size > 1 && Math.max(...slotSizes) > 0;

      if (isCarrierLike) {
        // 攻击机/剑鱼吃最大格开幕伤害，舰战居中，最小格放彩云/哨戒机；
        // 但护卫轻母带高对潜舰攻负责反潜且本图有制空要求时，优先把舰战放最大格保制空（如 7-4 神鹰改二）
        const priorFighterForCveAsw = isEscortCarrier(ship) && Boolean(slotDef.aswPreemptive) && (template.targetAirPower || 0) > 0;
        const indexedSlots = slotIndices
          .map((idx) => ({ idx, size: ship.onslot[idx] || 0 }))
          .sort((a, b) => b.size - a.size || a.idx - b.idx);
        const sortedRoles = roleList.slice().sort((r1, r2) => {
          const rank = (r) => {
            if (priorFighterForCveAsw && r === 'FIGHTER_BEST') return 1;
            if (r === 'TORP_BOMBER_BEST' || r === 'TORP_BOMBER_ASW' || r === 'SAURY_SWORDFISH_TORP') return priorFighterForCveAsw ? 2 : 1;
            if (r === 'DIVE_BOMBER_BEST') return 2;
            if (r === 'FIGHTER_BEST') return 3;
            if (r === 'SAURY_PATROL_OR_SONAR') return 4;
            return 5;
          };
          return rank(r1) - rank(r2);
        });
        const remapped = new Array(maxMainSlots);
        indexedSlots.forEach((item, orderIdx) => {
          remapped[item.idx] = sortedRoles[orderIdx];
        });
        for (let i = 0; i < maxMainSlots; i++) roleList[i] = remapped[i];
      } else if (isHybridPlaneShip && hasVaryingOnslot) {
        const planeRank = (r) => {
          if (r === 'FIGHTER_BEST' || r === 'TORP_BOMBER_BEST' || r === 'DIVE_BOMBER_BEST') return 1;
          if (r === 'SEAPLANE_FIGHTER' || r === 'SEAPLANE_BOMBER' || r === 'SAURY_SEAPLANE') return 2;
          if (r === 'SEAPLANE_RECON' || r === 'SAURY_PATROL_OR_SONAR') return 3;
          return 9;
        };
        const hasAnyPlaneRole = roleList.some((r) => planeRank(r) < 9);
        if (hasAnyPlaneRole) {
          // 伊势改二/日向改二主炮锁定在第 1~2 格；仅将飞机类角色移入更大的非锁定格，
          // 搭载量相同时优先取靠后格位，其余非飞机装备保持原有顺序（主炮自然留在前两格）
          const pinnedIndices = new Set();
          const pinnedRoles = {};
          if (isIseHyuugaKaiNi(ship)) {
            const gunRoles = roleList.filter((r) => r === 'MAIN_GUN_LARGE' || r === 'MAIN_GUN_MEDIUM');
            gunRoles.slice(0, 2).forEach((gr, gi) => {
              pinnedIndices.add(gi);
              pinnedRoles[gi] = gr;
            });
          }
          const usedPinnedCount = {};
          Object.keys(pinnedRoles).forEach((k) => {
            const rk = pinnedRoles[k];
            usedPinnedCount[rk] = (usedPinnedCount[rk] || 0) + 1;
          });
          const planeRoles = [];
          const otherRoles = [];
          roleList.forEach((r, order) => {
            if (usedPinnedCount[r] > 0) {
              usedPinnedCount[r] -= 1;
            } else if (planeRank(r) < 9) {
              planeRoles.push({ r, order });
            } else {
              otherRoles.push(r);
            }
          });
          planeRoles.sort((a, b) => planeRank(a.r) - planeRank(b.r) || a.order - b.order);
          const freeIndices = slotIndices.filter((idx) => !pinnedIndices.has(idx));
          // 飞机格按搭载量降序，同搭载时先用原本就在后面的格位（但若本来只有 1 架飞机且原格已是同搭载，避免把主炮挤到后面）
          const planeSlotCandidates = freeIndices
            .map((idx) => ({ idx, size: ship.onslot[idx] || 0 }))
            .sort((a, b) => b.size - a.size || b.idx - a.idx);
          const chosenPlaneSlots = planeSlotCandidates.slice(0, planeRoles.length);
          // 再把已选中的飞机格按搭载量降序、同搭载按原格号升序分配给高优先级飞机
          chosenPlaneSlots.sort((a, b) => b.size - a.size || a.idx - b.idx);
          const chosenPlaneSet = new Set(chosenPlaneSlots.map((s) => s.idx));
          const remapped = new Array(maxMainSlots);
          pinnedIndices.forEach((idx) => {
            remapped[idx] = pinnedRoles[idx];
          });
          chosenPlaneSlots.forEach((slotObj, k) => {
            remapped[slotObj.idx] = planeRoles[k].r;
          });
          let otherCursor = 0;
          freeIndices.forEach((idx) => {
            if (!chosenPlaneSet.has(idx)) {
              remapped[idx] = otherRoles[otherCursor++];
            }
          });
          for (let i = 0; i < maxMainSlots; i++) roleList[i] = remapped[i];
        }
      }

      const rawPicks = [];
      for (let i = 0; i < maxMainSlots; i++) {
        const rKey = roleList[i];
        rawPicks.push({
          idx: i,
          rKey,
          onslot: ship.onslot[i] || 0,
          pick: pickBestEquipForRole(rKey, ship, { slotZeroIdx: i, isExSlot: false }),
        });
      }

      // 同舰同类舰战/水战按纯制空性能降序重排到更大搭载格（避免粘性分把岩本队塞进最小格）
      ['FIGHTER_BEST', 'SEAPLANE_FIGHTER'].forEach((fRole) => {
        const group = rawPicks.filter(
          (p) => p.rKey === fRole && p.pick && !p.pick.isFallback && p.pick.equip && [6, 45].includes(p.pick.equip.type2)
        );
        if (group.length < 2) return;
        const slotsDesc = group.slice().sort((a, b) => b.onslot - a.onslot || a.idx - b.idx);
        const picksDesc = group
          .map((g) => g.pick)
          .sort((a, b) => {
            const ea = a.equip;
            const eb = b.equip;
            const pa = (ea.tyku + 0.2 * (ea.level || 0)) * 100 + (ea.alv || 0) * 10 + (ea.houk || 0);
            const pb = (eb.tyku + 0.2 * (eb.level || 0)) * 100 + (eb.alv || 0) * 10 + (eb.houk || 0);
            return pb - pa || ea.rosterId - eb.rosterId;
          });
        slotsDesc.forEach((slotObj, k) => {
          slotObj.pick = picksDesc[k];
        });
      });

      rawPicks.forEach(({ idx: i, rKey, onslot: onslotSize, pick }) => {
        const eq = pick ? pick.equip : null;
        const fp = calcSlotFighterPower(eq, onslotSize);
        shipAirPower += fp;
        if (eq) {
          eqAswSum += eq.tais || 0;
          if ([14, 40].includes(eq.type2)) hasSonar = true;
        }
        assignedEquips.push({
          slotIdx: i + 1,
          onslot: onslotSize,
          roleKey: rKey,
          roleLabel: (ROLE_MATCHERS[rKey] && ROLE_MATCHERS[rKey].label) || rKey,
          isFallback: Boolean(pick && pick.isFallback),
          actualRoleLabel: pick ? pick.actualRoleLabel : '',
          equip: eq,
          fighterPower: fp,
          location: Locator.formatEquipLocation(eq, ship.rosterId, sortMode),
        });
      });

      // 若该舰已开启补强增设（打孔），自动匹配合法打孔装备
      let exAssigned = null;
      if (ship.hasExSlot && slotDef.exRole) {
        const exPick = pickBestEquipForRole(slotDef.exRole, ship, { slotZeroIdx: -1, isExSlot: true });
        if (exPick && exPick.equip) {
          exAssigned = {
            slotIdx: '孔',
            roleKey: slotDef.exRole,
            roleLabel: (ROLE_MATCHERS[slotDef.exRole] && ROLE_MATCHERS[slotDef.exRole].label) || '补强增设',
            isFallback: Boolean(exPick.isFallback),
            actualRoleLabel: exPick.actualRoleLabel,
            equip: exPick.equip,
            location: Locator.formatEquipLocation(exPick.equip, ship.rosterId, sortMode),
          };
        }
      }

      // 航速防呆检查：若仅单装了涡轮或仅单装了锅炉（未成对），提示不会提升航速
      const allShipEqs = exAssigned && exAssigned.equip ? [...assignedEquips, exAssigned] : assignedEquips;
      const hasTurbineEq = allShipEqs.some(
        (er) => er.equip && er.equip.type2 === 17 && (er.equip.zhName.includes('涡轮') || er.equip.jpName.includes('タービン'))
      );
      const hasBoilerEq = allShipEqs.some(
        (er) => er.equip && er.equip.type2 === 17 && !er.equip.zhName.includes('涡轮') && !er.equip.jpName.includes('タービン')
      );
      if (hasTurbineEq !== hasBoilerEq) {
        warnings.push(`${ship.zhName}：仅单装了${hasTurbineEq ? '涡轮' : '锅炉'}，不会提升航速（需涡轮+锅炉成对）`);
      }

      totalAirPower += shipAirPower;

      // 先制对潜达标核验
      let oaswStatus = null;
      if (slotDef.aswPreemptive) {
        const finalAsw = ship.nakedAsw + eqAswSum;
        const innate = hasInnateOasw(ship);
        const isCve = isEscortCarrier(ship);
        const threshold = ship.stype === 1 ? 60 : isCve ? 65 : 100; // 海防舰60+声呐，护卫轻母65+反潜机，驱逐/轻巡100+声呐
        const isTaiyouClass = ['神鹰', '神鷹', '大鹰', '大鷹', '云鹰', '雲鷹'].some((kw) =>
          Translator.matchShipKeyword(ship.jpName, ship.zhName, kw)
        );
        const hasAnyAswPlane = assignedEquips.some(
          (er) => er.equip && ([25, 26].includes(er.equip.type2) || ([7, 8].includes(er.equip.type2) && (er.equip.tais || 0) >= 1))
        );
        const hasHighAswPlane = assignedEquips.some(
          (er) => er.equip && ([25, 26].includes(er.equip.type2) || ([7, 8].includes(er.equip.type2) && (er.equip.tais || 0) >= 7))
        );
        const cveOaswOk =
          isCve &&
          finalAsw >= 65 &&
          ((isTaiyouClass && hasAnyAswPlane) || (!isTaiyouClass && hasHighAswPlane && hasSonar));
        const ok = innate || (ship.stype !== 7 && hasSonar && finalAsw >= threshold) || cveOaswOk;
        oaswStatus = {
          ok,
          innate,
          finalAsw,
          threshold,
          text: innate
            ? `✓ 天生无条件先制反潜`
            : ok
            ? `✓ 先制反潜达标 (反潜 ${finalAsw}/${threshold})`
            : isCve && finalAsw >= 65
            ? `⚠️ 未满足护卫轻母先制反潜装备条件（需反潜机${isTaiyouClass ? '' : '对潜≥7+声呐'}）`
            : `⚠️ 反潜差 ${Math.max(1, threshold - finalAsw)} 点达先制 (${finalAsw}/${threshold}${ship.stype !== 7 && !hasSonar ? '，缺声呐' : ''})`,
        };
      }

      slotResults.push({
        slotNumber: sIdx + 1,
        roleLabel: slotDef.role,
        ship,
        fallbackReason,
        shipLocation: Locator.formatShipLocation(ship, sortMode),
        equips: assignedEquips,
        exEquip: exAssigned,
        shipAirPower,
        oaswStatus,
      });
    });

    const airPowerDiff = totalAirPower - (template.targetAirPower || 0);
    const airStatus =
      !template.targetAirPower || template.targetAirPower <= 0
        ? { ok: true, label: `当前制空 ${totalAirPower}（本图无制空压力）` }
        : airPowerDiff >= 0
        ? { ok: true, label: `✓ 制空达标：${totalAirPower}（目标 ≥ ${template.targetAirPower}，富余 +${airPowerDiff}）` }
        : {
            ok: false,
            label: `⚠️ 制空略差 ${Math.abs(airPowerDiff)} 点：当前 ${totalAirPower} / 目标 ${template.targetAirPower}（建议多换1格舰战或水战）`,
          };

    const fallbackCount = slotResults.reduce((acc, sr) => {
      const mainFb = (sr.equips || []).filter((e) => e && e.isFallback).length;
      const exFb = sr.exEquip && sr.exEquip.isFallback ? 1 : 0;
      return acc + mainFb + exFb;
    }, 0);

    return {
      template,
      slotResults,
      totalAirPower,
      targetAirPower: template.targetAirPower || 0,
      airStatus,
      warnings,
      fallbackCount,
    };
  }

  return {
    ROLE_MATCHERS,
    isEscortCarrier,
    canShipEquipItem,
    calcSlotFighterPower,
    matchTemplateToPort,
  };
});
