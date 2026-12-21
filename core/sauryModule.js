/**
 * 镇守府秋刀鱼祭（秋刀魚祭り）专项模块：
 * 1. 母港有效渔具全自动盘点与精确仓库/穿戴位置定位（自动区分三式主动声呐 vs 四式/九三式无效被动水听！）
 * 2. NGA / Kcwiki 五大黄金渔场轮换无爆雷护渔配装库（1-4 / 1-5 / 3-3 / 6-5下路撤退 / 7-4斩后三修）
 * 3. 当前捞鱼配队的渔具边际递减配比体检（光源 + 主动探信仪 + 见张员 + 航空索敌 + 零爆雷检查）
 * 4. 防枯竭轮换策略、防提前料理清零死穴告警、以及结课后料理（蒲烧罐头/盐烧螺丝/刺身资源）精算器
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./locatorEngine')
    );
  } else {
    root.KCSmartSaury = factory(
      root.KCSmartLocator
    );
  }
})(typeof self !== 'undefined' ? self : this, function (Locator) {
  'use strict';

  /**
   * 判定单件装备在秋刀鱼祭中的渔具类别与避坑属性
   */
  function classifySauryEquip(eq) {
    if (!eq) return null;
    const t2 = Number(eq.type2);
    const jp = eq.jpName || '';
    const zh = eq.zhName || '';

    // 1. 强光源（集鱼灯）：探照灯(29)、大型探照灯(42)、夜间作战航空要员
    if (t2 === 42) {
      return {
        category: 'searchlight',
        tier: 'S',
        note: '大型强光源（集鱼主力，全队带1个即可）',
      };
    }
    if (t2 === 29) {
      return {
        category: 'searchlight',
        tier: 'A',
        note: '集鱼探照灯（全队共带1~2个收益最高）',
      };
    }
    if (jp.includes('夜間作戦航空要員') || zh.includes('夜间作战航空要员')) {
      return {
        category: 'searchlight',
        tier: 'B',
        note: '甲板照明辅助光源',
      };
    }

    // 2. 声呐：严格区分【有效主动探信仪 Active Sonar】与【无效被动听音机 Passive Sonar】！
    if (t2 === 14 || t2 === 40) {
      const isPassive =
        jp.includes('聴音機') ||
        zh.includes('听音机');
      if (isPassive) {
        return {
          category: 'trap_passive_sonar',
          tier: 'TRAP',
          note: '⚠️ 被动水听对秋刀鱼【零加成】！请改用三式水中探信仪或ASDIC',
        };
      }
      return {
        category: 'active_sonar',
        tier: 'S',
        note: '主动鱼群探知机（捞鱼核心主力，可多舰分散携带）',
      };
    }

    // 3. 熟练见张员 / 水雷战队熟练见张员 (type2 === 39)
    if (t2 === 39) {
      return {
        category: 'lookout',
        tier: 'S',
        note: '鱼群目视索敌（强烈推荐塞入补强增设打孔格，白嫖加成！）',
      };
    }

    // 4. 航空索敌渔具：Swordfish全系 / 瑞云水爆 / 双座以上水侦 / 哨戒机 / 旋翼机 / 大艇
    if (jp.includes('Swordfish') || zh.includes('Swordfish') || zh.includes('剑鱼')) {
      return {
        category: 'aircraft',
        tier: 'S',
        note: '复叶机低速索敌（航母/水母最强捞鱼飞机，兼具战力与高掉率加成）',
      };
    }
    if (t2 === 25 || t2 === 26 || t2 === 41) {
      return {
        category: 'aircraft',
        tier: 'S',
        note: '低空哨戒/旋翼机/大艇（高倍率航空探鱼加成）',
      };
    }
    if (t2 === 11) {
      return {
        category: 'aircraft',
        tier: 'A',
        note: '水上爆击机（瑞云系全员有效，兼顾开幕与制空）',
      };
    }
    if (t2 === 10) {
      const isSingleSeatInvalid =
        jp.includes('紫雲') ||
        zh.includes('紫云') ||
        jp.includes('零式小型');
      if (isSingleSeatInvalid) {
        return {
          category: 'trap_single_recon',
          tier: 'TRAP',
          note: '⚠️ 单座水侦（紫云/零式小型）无捞鱼加成！请换零式水侦11乙/零观/夜侦',
        };
      }
      return {
        category: 'aircraft',
        tier: 'A',
        note: '双座以上水上侦察机（有效航空探鱼装备）',
      };
    }

    // 5. 爆雷与爆雷投射机 (type2 === 15) —— 炸鱼毁渔场警告！
    if (t2 === 15) {
      return {
        category: 'trap_depth_charge',
        tier: 'DANGER',
        note: '💣 爆雷/投射机属“炸鱼”，会严重破坏渔场加速枯竭，周回严禁携带！',
      };
    }

    return null;
  }

  /**
   * 全自动扫描提督母港现有的秋刀鱼有效渔具与常见误用陷阱装备
   */
  function auditPortSauryGear(portIndex, sortMode = 'lv') {
    const groups = {
      searchlight: [],
      active_sonar: [],
      lookout: [],
      aircraft: [],
      trap_passive_sonar: [],
      trap_depth_charge: [],
    };

    (portIndex.equips || []).forEach((eq) => {
      const cls = classifySauryEquip(eq);
      if (!cls) return;
      if (groups[cls.category]) {
        groups[cls.category].push({
          equip: eq,
          meta: cls,
          location: Locator.formatEquipLocation(eq, null, sortMode),
        });
      }
    });

    // 按改修星级降序排列，方便优先挑高星渔具
    Object.keys(groups).forEach((k) => {
      groups[k].sort((a, b) => (b.equip.level || 0) - (a.equip.level || 0));
    });

    const tips = [];
    if (groups.searchlight.length === 0) {
      tips.push('母港暂无【探照灯】：川内改二、神通改二、晓改二、雾岛改二自带，日常开发公式 10/10/20/20 亦可获取。');
    }
    if (groups.active_sonar.length < 3) {
      tips.push(
        `母港有效【三式水中探信仪/ASDIC】仅 ${groups.active_sonar.length} 件：驱逐/轻巡秘书舰用低耗公式【10 / 10 / 10 / 20】即可量产三式探信仪（切勿误用四式/九三式听音机！）。`
      );
    }
    if (groups.lookout.length === 0) {
      tips.push('母港暂无【熟练见张员】：鸟海改二、风云改二、高波改自带，装在打孔格不占主槽位。');
    }

    return {
      groups,
      counts: {
        searchlight: groups.searchlight.length,
        activeSonar: groups.active_sonar.length,
        lookout: groups.lookout.length,
        aircraft: groups.aircraft.length,
        passiveSonarTrap: groups.trap_passive_sonar.length,
      },
      tips,
    };
  }

  /**
   * 评估当前匹配出的捞鱼舰队渔具组合健康度（防堆叠递减 & 防炸鱼检查）
   */
  function evaluateMatchedSauryFleet(matchedResult) {
    if (!matchedResult || !matchedResult.slotResults) return null;

    let searchlightCount = 0;
    let activeSonarCount = 0;
    let lookoutCount = 0;
    let aircraftCount = 0;
    let passiveSonarCount = 0;
    let depthChargeCount = 0;
    let deCount = 0;

    matchedResult.slotResults.forEach((sr) => {
      if (!sr.ship) return;
      if (sr.ship.stype === 1) deCount += 1;

      const allEqs = sr.exEquip ? [...(sr.equips || []), sr.exEquip] : sr.equips || [];
      allEqs.forEach((er) => {
        if (!er || !er.equip) return;
        const cls = classifySauryEquip(er.equip);
        if (!cls) return;
        if (cls.category === 'searchlight') searchlightCount += 1;
        else if (cls.category === 'active_sonar') activeSonarCount += 1;
        else if (cls.category === 'lookout') lookoutCount += 1;
        else if (cls.category === 'aircraft') aircraftCount += 1;
        else if (cls.category === 'trap_passive_sonar') passiveSonarCount += 1;
        else if (cls.category === 'trap_depth_charge') depthChargeCount += 1;
      });
    });

    const totalEffective = searchlightCount + activeSonarCount + lookoutCount + aircraftCount;
    const categoryVariety = [
      searchlightCount > 0,
      activeSonarCount > 0,
      lookoutCount > 0,
      aircraftCount > 0,
    ].filter(Boolean).length;

    let grade = 'A 优良渔船团';
    if (depthChargeCount > 0) {
      grade = '⚠️ 含爆雷(伤渔场)';
    } else if (categoryVariety >= 3 && totalEffective >= 6) {
      grade = '★ S级多维复合满配渔船';
    } else if (totalEffective < 4) {
      grade = 'B 基础捕捞(建议补开发三式探信仪)';
    }

    return {
      grade,
      totalEffective,
      categoryVariety,
      searchlightCount,
      activeSonarCount,
      lookoutCount,
      aircraftCount,
      passiveSonarCount,
      depthChargeCount,
      deCount,
    };
  }

  /**
   * NGA / Kcwiki 五大黄金渔场轮换无爆雷护渔配装模板
   * 全部设置 forbidDepthCharge: true，直接兼容 Loadout.matchTemplateToPort 与 Diff 极速换装步骤单！
   */
  const SAURY_TEMPLATES = [
    {
      id: 'SAURY_1-4_MAIN',
      map: '1-4',
      forbidDepthCharge: true,
      dropNodes: 'H点、I点、J点、L点(Boss) 多点连判',
      winRankReq: 'S胜（道中与Boss轻松S胜）',
      fatigueNote: '捞出 3~4 条后若体感连续空手，切去 3-3 或 6-5 轮换休渔',
      title: '1-4 南西防卫线 · 低耗高产多维渔具主力队',
      sourceTag: 'NGA / Wikiwiki 零战损首选渔场',
      compatibleQuests: [201, 216, 210, 211, 214, 220, 280, 284, 894],
      targetAirPower: 60,
      losReq: null,
      speedReq: '高速（低耗油弹，顺吃日常南西/空母）',
      formationAdvice: '全程【单纵阵】',
      routingNotes:
        '全提督第一主力渔场！1轻母(带Swordfish剑鱼+舰战) + 1水母(带瑞云+探照灯) + 1轻巡 + 3驱逐(带三式主动探信仪+见张员，零爆雷护渔)，集齐【光源+主动探信仪+见张员+剑鱼/瑞云】四类复合加成！',
      slots: [
        {
          role: '1号旗舰 · 轻空母(带剑鱼舰攻+制空)',
          preferStypes: [7],
          requireFast: true,
          preferNames: ['瑞凤改二', '龙骧改二', '千岁航改二', '千代田航改二'],
          equipRoles: ['SAURY_SWORDFISH_TORP', 'FIGHTER_BEST', 'SAURY_SWORDFISH_TORP', 'CARRIER_RECON_SAIUN'],
          exRole: 'AA_GUN_EX',
        },
        {
          role: '2号 · 水母/航巡(瑞云+集鱼探照灯)',
          preferStypes: [16, 6],
          preferNames: ['日进甲', '最上改二特', '千岁甲', '瑞穗改', '利根改二'],
          equipRoles: ['SAURY_SEAPLANE', 'MINI_SUB', 'SAURY_SEARCHLIGHT'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '3号 · 轻巡(双座水侦/主动探信仪)',
          preferStypes: [3, 21],
          preferNames: ['矢矧改二乙', '由良改二', '夕张改二特', '能代改二', '鹿岛改'],
          equipRoles: ['MAIN_GUN_MEDIUM', 'SAURY_SEAPLANE', 'SAURY_ACTIVE_SONAR'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '4号 · 防空探鱼驱逐',
          preferStypes: [2],
          preferNames: ['秋月改', '照月改', '凉月改', '初月改', '弗莱彻'],
          equipRoles: ['MAIN_GUN_SMALL_AA', 'MAIN_GUN_SMALL_AA', 'SAURY_ACTIVE_SONAR'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '5号 · 探鱼驱逐(零爆雷)',
          preferStypes: [2],
          preferNames: ['夕立改二', '绫波改二', '长波改二', '霞改二'],
          equipRoles: ['MAIN_GUN_SMALL_FP', 'SAURY_ACTIVE_SONAR', 'SAURY_LOOKOUT'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '6号 · 探鱼驱逐(零爆雷)',
          preferStypes: [2],
          preferNames: ['朝潮改二丁', '时雨改二', '雪风改', '不知火改二'],
          equipRoles: ['MAIN_GUN_SMALL_FP', 'SAURY_ACTIVE_SONAR', 'SAURY_SEARCHLIGHT'],
          exRole: 'SAURY_LOOKOUT',
        },
      ],
    },
    {
      id: 'SAURY_3-3_NORTH',
      map: '3-3',
      forbidDepthCharge: true,
      dropNodes: 'G点、K点、M点(Boss) 高掉率大渔场',
      winRankReq: 'S胜最佳（北方海域特权：A胜亦有秋刀鱼掉率！）',
      fatigueNote: '出鱼极快的核心大渔场，捞满 4~5 条后与 6-5 / 1-4 交替轮换',
      title: '3-3 阿尔冯西诺方面 · 北方高产三点连捞队',
      sourceTag: 'NGA / Wikiwiki 中期冲刺30+条核心图',
      compatibleQuests: [201, 216, 210, 211, 214, 220, 241],
      targetAirPower: 162,
      losReq: '带彩云防T不利（无硬索敌沟，需 1CV+1CVL+1CL+3DD 带路）',
      speedReq: '高速',
      formationAdvice: '全程【单纵阵】（涡潮后进 Boss 火力充沛稳拿 S 胜）',
      routingNotes:
        '北方捞鱼头牌海图，顺便做完北方周常 Bw7！1正航 + 1轻母(带剑鱼) + 1重巡/航巡(背大型探照灯/瑞云) + 3驱逐(带电探防涡潮+三式主动探信仪+见张员)，不带任何爆雷保持渔场长效高产。',
      slots: [
        {
          role: '1号旗舰 · 正规/装甲空母(主输出+制空)',
          preferStypes: [18, 11],
          requireFast: true,
          preferNames: ['翔鹤改二甲', '瑞鹤改二甲', '赤城改二', '加贺改二'],
          equipRoles: ['TORP_BOMBER_BEST', 'DIVE_BOMBER_BEST', 'FIGHTER_BEST', 'FIGHTER_BEST'],
          exRole: 'AA_GUN_EX',
        },
        {
          role: '2号 · 轻空母(带剑鱼+彩云)',
          preferStypes: [7],
          requireFast: true,
          preferNames: ['瑞凤改二', '龙骧改二', '千岁航改二'],
          equipRoles: ['SAURY_SWORDFISH_TORP', 'FIGHTER_BEST', 'FIGHTER_BEST', 'CARRIER_RECON_SAIUN'],
          exRole: 'AA_GUN_EX',
        },
        {
          role: '3号 · 航巡/轻巡(双座水侦+探照灯)',
          preferStypes: [6, 3],
          preferNames: ['最上改二特', '矢矧改二乙', '利根改二', '铃谷改二'],
          equipRoles: ['MAIN_GUN_MEDIUM', 'MAIN_GUN_MEDIUM', 'SAURY_SEAPLANE', 'SAURY_SEARCHLIGHT'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '4号 · 对空CI+防涡潮电探驱逐',
          preferStypes: [2],
          preferNames: ['秋月改', '照月改', '凉月改', '初月改'],
          equipRoles: ['MAIN_GUN_SMALL_AA', 'MAIN_GUN_SMALL_AA', 'RADAR_AA'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '5号 · 探鱼驱逐(三式探信仪)',
          preferStypes: [2],
          preferNames: ['夕立改二', '长波改二', '绫波改二'],
          equipRoles: ['MAIN_GUN_SMALL_FP', 'MAIN_GUN_SMALL_FP', 'SAURY_ACTIVE_SONAR'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '6号 · 探鱼驱逐(三式探信仪+电探)',
          preferStypes: [2],
          preferNames: ['霞改二', '朝潮改二丁', '雪风改'],
          equipRoles: ['MAIN_GUN_SMALL_FP', 'RADAR_SURFACE_LOS', 'SAURY_ACTIVE_SONAR'],
          exRole: 'SAURY_LOOKOUT',
        },
      ],
    },
    {
      id: 'SAURY_6-5_SOUTH_RETREAT',
      map: '6-5',
      forbidDepthCharge: true,
      dropNodes: '下路 F点、I点、J点(夜战) 连捞三点后撤退！',
      winRankReq: 'F/I 昼战S胜，J点夜战S胜后【主动点撤退回港，不进Boss】',
      fatigueNote: '高掉率大户！J点打完立刻撤退，不消耗陆航、不打高战损Boss',
      title: '6-5 下路三点捞完撤退流（F-I-J 高掉率不进Boss）',
      sourceTag: 'NGA 老提督高效率刷鱼圣地',
      compatibleQuests: [201, 216, 210, 214],
      targetAirPower: 140,
      losReq: 'J点打完手动点【撤退】无需索敌进Boss',
      speedReq: '任意（1战舰 + 1轻巡 + 1航巡 + 3驱逐 固定走下路 B-F-I-J）',
      formationAdvice: 'B潜艇【单横阵】→ F/I【单纵阵】→ J夜战点【单纵/梯形阵】→ 结算后点【撤退】！',
      routingNotes:
        'NGA 口碑最佳中后期刷鱼法：走下路 B(潜艇)-F-I-J，一次出击连续判定 F、I、J 三个高掉率渔场点！战舰背【大型探照灯】在 J 夜战点大幅提升鱼群吸引与夜战命中，打完 J 点直接点【撤退】零铝耗回港！',
      slots: [
        {
          role: '1号旗舰 · 航战/战舰(背大型探照灯+水战制空)',
          preferStypes: [10, 9, 8],
          preferNames: ['伊势改二', '日向改二', '长门改二', '大和改二', '陆奥改二', '金刚改二丙'],
          equipRoles: ['MAIN_GUN_LARGE', 'MAIN_GUN_LARGE', 'FIGHTER_BEST', 'SAURY_SEARCHLIGHT'],
          exRole: 'AA_GUN_EX',
        },
        {
          role: '2号 · 航巡(水战/瑞云凑满140空确)',
          preferStypes: [6],
          preferNames: ['最上改二特', '利根改二', '铃谷改二', '熊野改二'],
          equipRoles: ['MAIN_GUN_MEDIUM', 'SEAPLANE_FIGHTER', 'SAURY_SEAPLANE', 'SAURY_SEAPLANE'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '3号 · 轻巡(夜侦/先制雷稳清道中)',
          preferStypes: [3],
          preferNames: ['矢矧改二乙', '夕张改二特', '阿武隈改二', '由良改二', '神通改二'],
          equipRoles: ['MAIN_GUN_MEDIUM', 'SAURY_SEAPLANE', 'MINI_SUB'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '4号 · 无爆雷先制反潜驱逐(压制B点潜艇)',
          preferStypes: [2],
          aswPreemptive: true,
          preferNames: ['弗莱彻', '朝潮改二丁', '时雨改二', '夕立改二'],
          equipRoles: ['SAURY_ACTIVE_SONAR', 'SAURY_ACTIVE_SONAR', 'SAURY_ACTIVE_SONAR'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '5号 · 对空/夜战探鱼驱逐',
          preferStypes: [2],
          preferNames: ['秋月改', '照月改', '凉月改'],
          equipRoles: ['MAIN_GUN_SMALL_AA', 'MAIN_GUN_SMALL_AA', 'SAURY_ACTIVE_SONAR'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '6号 · 夜战二连+探鱼驱逐',
          preferStypes: [2],
          preferNames: ['长波改二', '绫波改二', '霞改二', '雪风改'],
          equipRoles: ['MAIN_GUN_SMALL_FP', 'MAIN_GUN_SMALL_FP', 'SAURY_LOOKOUT'],
          exRole: 'SAURY_LOOKOUT',
        },
      ],
    },
    {
      id: 'SAURY_1-5_PURE_DE',
      map: '1-5',
      forbidDepthCharge: true,
      dropNodes: 'I点、J点(Boss) 镇守府近海休渔副场',
      winRankReq: 'S胜（4艘海防/反潜驱逐纯探信仪无伤S胜）',
      fatigueNote: '近海容量较小，捞 1~2 条即可切走，顺做日常/周常反潜与月常Bm5',
      title: '1-5 镇守府近海 · 4船零爆雷海防护渔队',
      sourceTag: 'Wikiwiki 纯净无爆雷护渔标准解',
      compatibleQuests: [201, 216, 230, 214, 228, 261, 265, 893],
      targetAirPower: 0,
      losReq: null,
      speedReq: '严格 4 艘船（第1舰队若有#5/#6号船务必按上方Diff提示卸下！）',
      formationAdvice: '全程【单横阵】',
      routingNotes:
        '1-5 捞鱼头号大忌是照搬平时的“声呐+投射机+爆雷”三件套——带爆雷打两把 1-5 就会把镇守府近海彻底炸枯竭！必须改用【纯三式主动探信仪 + 驱逐背1个探照灯 + 2艘以上海防舰舰种加成】，海防舰面板反潜 ≥ 60 带单声呐即可先制反潜！',
      slots: [
        {
          role: '1号旗舰 · 反潜驱逐(背集鱼探照灯!海防不能带灯)',
          preferStypes: [2],
          aswPreemptive: true,
          preferNames: ['朝潮改二丁', '时雨改二', '弗莱彻', '夕立改二', '霞改二'],
          equipRoles: ['SAURY_ACTIVE_SONAR', 'SAURY_ACTIVE_SONAR', 'SAURY_SEARCHLIGHT'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '2号 · 海防舰(凑2+海防捕鱼舰种加成)',
          preferStypes: [1, 2],
          aswPreemptive: true,
          preferNames: ['对马', '择捉', '占守', '松轮'],
          equipRoles: ['SAURY_ACTIVE_SONAR', 'SAURY_ACTIVE_SONAR', 'SAURY_LOOKOUT'],
          exRole: 'AA_GUN_EX',
        },
        {
          role: '3号 · 海防舰(纯探信仪无爆雷)',
          preferStypes: [1, 2],
          aswPreemptive: true,
          preferNames: ['择捉', '占守', '松轮', '对马'],
          equipRoles: ['SAURY_ACTIVE_SONAR', 'SAURY_LOOKOUT', 'RADAR_SURFACE_LOS'],
          exRole: 'AA_GUN_EX',
        },
        {
          role: '4号 · 护卫轻母/海防舰(神鹰4格满配剑鱼+哨戒/声呐)',
          preferStypes: [7, 1, 2],
          cveOnly: true,
          aswPreemptive: true,
          preferNames: ['神鹰改二', '大鹰改二', '瑞凤改二乙', '龙凤改二戊', '云鹰改二', '占守', '松轮'],
          equipRoles: [
            'SAURY_SWORDFISH_TORP',
            'SAURY_SWORDFISH_TORP',
            'SAURY_PATROL_OR_SONAR',
            'SAURY_PATROL_OR_SONAR',
          ],
          exRole: 'AA_GUN_EX',
        },
      ],
    },
    {
      id: 'SAURY_7-4_ENDGAME',
      map: '7-4',
      forbidDepthCharge: true,
      dropNodes: 'J点、P点(Boss) 捞鱼+捞海防狗粮+战果三修',
      winRankReq: 'P点夜战S胜（建议磨血斩杀后周回，配1队陆航东海/陆攻压P点）',
      fatigueNote: '适合斩后常驻轮换，海防狗粮与秋刀鱼双丰收',
      title: '7-4 昭南本土航线 · 斩后秋刀鱼+海防三修队',
      sourceTag: 'NGA 资深提督毕业周回阵',
      compatibleQuests: [201, 216, 218, 212, 230, 213, 214, 221, 228],
      targetAirPower: 145,
      losReq: '配合 1 队陆航集中 Boss(P点)',
      speedReq: '任意（1护卫轻母旗舰 + 1航巡/轻巡 + 4驱逐/海防 固定最短路线）',
      formationAdvice: '潜艇/混编点【单横/警戒阵】→ 空袭【轮形阵】→ Boss P点【梯形阵/单横阵】',
      routingNotes:
        '老提督最赚海图：一边捞秋刀鱼、一边掉海防舰喂对潜耐久，还能推进通商/潜艇周常！同样严禁带爆雷，靠护卫轻母(带剑鱼+舰战+彩云/哨戒机)与三式探信仪完成对潜击杀。',
      slots: [
        {
          role: '1号旗舰 · 护卫轻空母(带剑鱼+制空)',
          preferStypes: [7],
          cveOnly: true,
          preferNames: ['神鹰改二', '瑞凤改二乙', '龙凤改二戊', '大鹰改二', '云鹰改二'],
          equipRoles: ['SAURY_SWORDFISH_TORP', 'FIGHTER_BEST', 'FIGHTER_BEST', 'SAURY_PATROL_OR_SONAR'],
          exRole: 'AA_GUN_EX',
        },
        {
          role: '2号 · 航巡/轻巡(水战制空+探照灯)',
          preferStypes: [6, 3],
          preferNames: ['最上改二特', '矢矧改二乙', '由良改二', '利根改二'],
          equipRoles: ['MAIN_GUN_MEDIUM', 'SEAPLANE_FIGHTER', 'SAURY_SEAPLANE', 'SAURY_SEARCHLIGHT'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '3号 · 对空CI驱逐(防空袭劝退)',
          preferStypes: [2],
          preferNames: ['秋月改', '照月改', '凉月改', '弗莱彻'],
          equipRoles: ['MAIN_GUN_SMALL_AA', 'MAIN_GUN_SMALL_AA', 'RADAR_AA'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '4号 · 无爆雷先制反潜驱逐',
          preferStypes: [2],
          aswPreemptive: true,
          preferNames: ['朝潮改二丁', '时雨改二', '夕立改二'],
          equipRoles: ['MAIN_GUN_SMALL_FP', 'SAURY_ACTIVE_SONAR', 'SAURY_ACTIVE_SONAR'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '5号 · 海防舰(无爆雷反潜+捕鱼加成)',
          preferStypes: [1, 2],
          aswPreemptive: true,
          preferNames: ['对马', '择捉', '占守', '松轮'],
          equipRoles: ['SAURY_ACTIVE_SONAR', 'SAURY_ACTIVE_SONAR', 'SAURY_LOOKOUT'],
          exRole: 'SAURY_LOOKOUT',
        },
        {
          role: '6号 · 海防舰(无爆雷反潜+捕鱼加成)',
          preferStypes: [1, 2],
          aswPreemptive: true,
          preferNames: ['择捉', '占守', '松轮', '霞改二'],
          equipRoles: ['SAURY_ACTIVE_SONAR', 'SAURY_LOOKOUT', 'RADAR_SURFACE_LOS'],
          exRole: 'SAURY_LOOKOUT',
        },
      ],
    },
  ];

  const SAURY_TEMPLATE_BY_ID = {};
  SAURY_TEMPLATES.forEach((t) => {
    SAURY_TEMPLATE_BY_ID[t.id] = t;
  });

  // 秋刀鱼打捞五大黄金铁律与轮换建议
  const SAURY_CORE_ADVICE = [
    {
      badge: '🚨 铁律一（防清零死穴）',
      title: '全部秋刀鱼任务与核心兑换清完前，严禁提前料理任何一条鱼！',
      detail:
        '秋刀鱼活动通常同时包含【持有判定型任务】（不扣鱼，但中途料理会导致进度倒退）、【消耗型任务】（交任务扣除）以及【限定道具兑换】。请优先在「道具账本」登记当年全部任务与兑换项，全部结课后再用多余的鱼料理换螺丝。',
    },
    {
      badge: '📡 铁律二（声呐真伪）',
      title: '只有「三式水中探信仪 / ASDIC」有效，四式与九三式水听 = 零加成！',
      detail:
        '游戏设定中“主动声呐(探信儀)”才能探测鱼群，“被动声呐(九三式/四式水中聴音機)”没有捕鱼效果。缺三式探信仪可用驱逐秘书舰按【10/10/10/20】低耗开发。',
    },
    {
      badge: '💣 铁律三（严禁炸鱼）',
      title: '周回严禁携带爆雷与爆雷投射机，改用「纯探信仪 / 海防舰」反潜',
      detail:
        '携带九五式/二式爆雷、三式投射机、迫击炮出击属于“炸鱼”，虽然当把微幅加判定，但会剧烈破坏该海域渔场导致后续掉率断崖暴跌（仅差最后1条收工且不再去该图时才考虑）。',
    },
    {
      badge: '⚖️ 铁律四（多维混搭）',
      title: '异类渔具乘算叠加，同类渔具边际递减极快',
      detail:
        '不要全队塞 10 个探照灯！最优公式是【1~2个探照灯 + 3~5个三式探信仪 + 2~4个打孔熟练见张员 + 2~3格剑鱼/瑞云/双座水侦 + 2艘海防或驱逐】，且必须优先保证昼夜战稳拿 S 胜（拿不到 S 胜带再多渔具也是 0 掉率）。',
    },
    {
      badge: '🔄 铁律五（四图轮换）',
      title: '遵循「1-4 → 3-3 → 6-5下路J撤退 → 7-4/1-5」轮换休渔',
      detail:
        '单张海图短时间连出 3~5 条鱼就会进入“乱获疲劳”，体感连续 3~4 把 S 胜不出鱼时立刻换下一张海图，让原海图随时间自然恢复掉率。',
    },
  ];

  /**
   * 背包秋刀鱼持有进度与毕业料理收益精算
   * 支持可选 ledgerOpts：{ targetTotal, remainingMust, remainingAll }，传入后以当期「道具账本」实际缺口为准
   */
  function calcSauryCookingPlan(fishCountRaw, allQuestsCleared, ledgerOpts) {
    const count = Math.max(0, Math.min(999, Math.floor(Number(fishCountRaw) || 0)));
    const opts = ledgerOpts && typeof ledgerOpts === 'object' ? ledgerOpts : null;
    const milestones =
      opts && Number(opts.targetTotal) > 0
        ? [{ req: Math.floor(Number(opts.targetTotal)), label: `当期账本目标(${Math.floor(Number(opts.targetTotal))}条)`, done: Number(opts.remainingMust || 0) <= 0 }]
        : [
            { req: 4, label: '初段参考(4条)', done: count >= 4 },
            { req: 8, label: '前段参考(8条)', done: count >= 8 },
            { req: 28, label: '任务段参考(28条)', done: count >= 28 },
            { req: 69, label: '任务+兑换全清参考(69条)', done: count >= 69 },
          ];

    if (!allQuestsCleared) {
      if (opts && (Number(opts.remainingMust) > 0 || Number(opts.remainingAll) > 0)) {
        const remMust = Math.max(0, Math.floor(Number(opts.remainingMust) || 0));
        const remAll = Math.max(0, Math.floor(Number(opts.remainingAll) || 0));
        return {
          lockedWarning: true,
          count,
          milestones,
          headline:
            remMust > 0
              ? `🔒 当前持有 ${count} 条：按上方账本，必拿任务与兑换还差 ${remMust} 条（全换差 ${remAll} 条），切勿提前料理！`
              : `🔒 必拿已凑齐，但仍有选换项差 ${remAll} 条（或尚有未勾掉的任务/兑换），请确认全部清完后再料理多余秋刀鱼！`,
          recommendations: [],
        };
      }
      const nextGoal = milestones.find((m) => !m.done);
      return {
        lockedWarning: true,
        count,
        milestones,
        headline: nextGoal
          ? `🔒 当前持有 ${count} 条：距离【${nextGoal.label}】还差 ${nextGoal.req - count} 条，切勿料理！`
          : `🎉 当前持有 ${count} 条已达参考线！请先在上方账本确认所有任务与兑换已清完，再料理多余秋刀鱼！`,
        recommendations: [],
      };
    }

    // 任务已全部清完：优先留 1~2 罐蒲烧（7条/罐）备用改修/工厂任务，其余全做盐烧（5条=1螺丝+3开发）+ 零头做刺身（3条=油弹钢铝）
    const maxKabayaki = Math.floor(count / 7);
    const maxShioyaki = Math.floor(count / 5);
    const maxSashimi = Math.floor(count / 3);

    // 推荐护肝换螺丝方案：先做 1 份蒲烧留存罐头(若≥7条)，剩余全部盐烧换螺丝，余数做刺身
    let rem = count;
    let recKabayaki = 0;
    if (rem >= 12) {
      recKabayaki = 1;
      rem -= 7;
    }
    const recShioyaki = Math.floor(rem / 5);
    rem -= recShioyaki * 5;
    const recSashimi = Math.floor(rem / 3);
    rem -= recSashimi * 3;

    return {
      lockedWarning: false,
      count,
      milestones,
      headline: `🍱 任务已全部毕业！当前 ${count} 条秋刀鱼最优转化方案：`,
      recommendedCombo: {
        kabayaki: recKabayaki,
        shioyaki: recShioyaki,
        sashimi: recSashimi,
        leftover: rem,
        screwsGained: recShioyaki,
        devMatsGained: recShioyaki * 3,
        cansGained: recKabayaki,
      },
      optionsSummary: [
        `【最赚换螺丝方案（推荐）】蒲烧 ×${recKabayaki}（留 ${recKabayaki} 罐秋刀鱼罐头防后续任务） + 盐烧 ×${recShioyaki}（稳拿 ★螺丝+${recShioyaki}、开发资材+${recShioyaki * 3}） + 刺身 ×${recSashimi}` +
          (rem > 0 ? `（余 ${rem} 条可再捞 ${3 - rem} 条凑一份刺身或 ${5 - rem} 条凑一份盐烧螺丝！）` : ''),
        `【极限全换螺丝】全部做盐烧：可做 ${maxShioyaki} 份 → 获得 ★螺丝 ×${maxShioyaki} + 开发资材 ×${maxShioyaki * 3}（余 ${count % 5} 条）`,
        `【全换罐头/资源】最多可做蒲烧 ${maxKabayaki} 罐（7条/份） 或 刺身 ${maxSashimi} 份（3条/份，换油弹钢铝）`,
      ],
    };
  }

  return {
    classifySauryEquip,
    auditPortSauryGear,
    evaluateMatchedSauryFleet,
    SAURY_TEMPLATES,
    SAURY_TEMPLATE_BY_ID,
    SAURY_CORE_ADVICE,
    calcSauryCookingPlan,
  };
});
