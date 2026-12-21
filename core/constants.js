/**
 * 舰队Collection (HTML5 二期) 核心常量、舰种映射、二期编成筛选Tab与装备分类字典
 * 支持 CommonJS (Poi / Node) 与 Browser 全局双环境加载
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KCSmartConstants = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 官方 api_stype 舰种映射
  const STYPE_NAMES = {
    1: '海防舰(DE)',
    2: '驱逐舰(DD)',
    3: '轻巡洋舰(CL)',
    4: '重雷装巡洋舰(CLT)',
    5: '重巡洋舰(CA)',
    6: '航空巡洋舰(CAV)',
    7: '轻空母(CVL)',
    8: '高速战舰(FBB)',
    9: '低速战舰(BB)',
    10: '航空战舰(BBV)',
    11: '正规空母(CV)',
    12: '超弩级战舰(BB)',
    13: '潜水舰(SS)',
    14: '潜水空母(SSV)',
    16: '水上机母舰(AV)',
    17: '扬陆舰(LHA)',
    18: '装甲空母(CVB)',
    19: '工作舰(AR)',
    20: '潜水母舰(AS)',
    21: '练习巡洋舰(CT)',
    22: '补给舰(AO)',
  };

  const STYPE_SHORT = {
    1: 'DE',
    2: 'DD',
    3: 'CL',
    4: 'CLT',
    5: 'CA',
    6: 'CAV',
    7: 'CVL',
    8: 'FBB',
    9: 'BB',
    10: 'BBV',
    11: 'CV',
    12: 'BB',
    13: 'SS',
    14: 'SSV',
    16: 'AV',
    17: 'LHA',
    18: 'CVB',
    19: 'AR',
    20: 'AS',
    21: 'CT',
    22: 'AO',
  };

  // 游戏二期【編成 -> 変更】右上角舰种分类过滤标签 (每页固定 10 艘)
  const INGAME_SHIP_FILTER_TABS = [
    { id: 'ALL', label: '全舰', stypes: null },
    { id: 'BB', label: '战舰', stypes: [8, 9, 10, 12] },
    { id: 'CV', label: '空母', stypes: [7, 11, 18] },
    { id: 'CA', label: '重巡', stypes: [5, 6] },
    { id: 'CL', label: '轻巡', stypes: [3, 4, 21] },
    { id: 'DD', label: '驱逐', stypes: [2] },
    { id: 'DE_SS', label: '海防/潜', stypes: [1, 13, 14] },
    { id: 'AUX', label: '辅助舰', stypes: [16, 17, 19, 20, 22] },
  ];

  // 根据舰种自动匹配对应的二期筛选标签
  function getIngameTabForStype(stype) {
    for (let i = 1; i < INGAME_SHIP_FILTER_TABS.length; i++) {
      const tab = INGAME_SHIP_FILTER_TABS[i];
      if (tab.stypes && tab.stypes.includes(Number(stype))) {
        return tab;
      }
    }
    return INGAME_SHIP_FILTER_TABS[0];
  }

  // 官方 api_mst_slotitem.api_type[2] 装备细类名称与二期改装分类归属
  const EQUIP_TYPE2_NAMES = {
    1: '小口径主炮',
    2: '中口径主炮',
    3: '大口径主炮',
    4: '副炮',
    5: '鱼雷',
    6: '舰上战斗机',
    7: '舰上爆击机',
    8: '舰上攻击机',
    9: '舰上侦察机',
    10: '水上侦察机',
    11: '水上爆击机',
    12: '小型电探',
    13: '大型电探',
    14: '声呐(水中探信仪)',
    15: '爆雷投射机/爆雷',
    16: '追加装甲',
    17: '机关部强化(锅炉)',
    18: '对空强化弹(三式弹)',
    19: '对舰强化弹(彻甲弹)',
    20: 'VT信管',
    21: '对空机枪',
    22: '特殊潜航艇(甲标)',
    23: '应急修理要员',
    24: '上陆用舟艇(大发)',
    25: '旋翼机',
    26: '对潜哨戒机',
    27: '追加装甲(中型)',
    28: '追加装甲(大型)',
    29: '探照灯',
    30: '简易输送部材(桶)',
    31: '舰艇修理设施',
    32: '潜水舰鱼雷',
    33: '照明弹',
    34: '司令部设施',
    35: '航空要员(熟搭/扳手)',
    36: '高射装置',
    37: '对地喷进炮',
    38: '大口径主炮(II)',
    39: '水上舰要员(见张员)',
    40: '大型声呐',
    41: '大型飞行艇',
    42: '大型探照灯',
    43: '战斗粮食(饭团)',
    44: '补给物资(洋上补给)',
    45: '水上战斗机',
    46: '特型内火艇',
    47: '陆上攻击机',
    48: '局地战斗机/陆战',
    50: '输送物资',
    51: '潜水舰装备',
  };

  // 二期改装界面右侧装备大类筛选器分组 (用于在空闲仓库中快速定位页码)
  const EQUIP_FILTER_GROUPS = [
    { id: 'GUN_SMALL_MED', label: '主炮(小/中)', type2List: [1, 2] },
    { id: 'GUN_LARGE', label: '大口径主炮', type2List: [3, 38] },
    { id: 'SEC_AA_AP', label: '副炮/彻甲/三式弹', type2List: [4, 18, 19] },
    { id: 'TORPEDO', label: '鱼雷/甲标的', type2List: [5, 22, 32] },
    { id: 'CARRIER_AIR', label: '舰战/舰爆/舰攻/舰侦', type2List: [6, 7, 8, 9] },
    { id: 'SEAPLANE', label: '水侦/水爆/水战', type2List: [10, 11, 41, 45] },
    { id: 'RADAR', label: '小型/大型电探', type2List: [12, 13] },
    { id: 'ASW', label: '声呐/爆雷/对潜', type2List: [14, 15, 25, 26, 40] },
    { id: 'ENGINE_BULGE_AA', label: '机枪/涡轮/装甲/高射', type2List: [16, 17, 21, 27, 28, 36] },
    { id: 'LANDING_DRUM_AUX', label: '大发/内火/桶/见张/杂项', type2List: [23, 24, 29, 30, 31, 33, 34, 35, 37, 39, 42, 43, 44, 46] },
    { id: 'LAND_BASE', label: '陆攻/陆战/局战', type2List: [47, 48] },
  ];

  function getEquipFilterGroup(type2) {
    const t = Number(type2);
    for (const g of EQUIP_FILTER_GROUPS) {
      if (g.type2List.includes(t)) return g;
    }
    return { id: 'OTHER', label: EQUIP_TYPE2_NAMES[t] || '其他装备', type2List: [t] };
  }

  // 舰载机熟练度 (api_alv 0..7) 内部制空加成表
  // 舰战/水战: [0, 0, 2, 5, 9, 14, 14, 22] + sqrt(internal_exp/10) 近似标准值:
  // ALV 7 (>>) 舰战/水战固定 +25 制空, 水爆 +9 制空, 舰攻/舰爆 +3 制空
  const ALV_FIGHTER_BONUS = [0, 1, 4, 6, 11, 16, 17, 25];
  const ALV_SEAPLANE_BOMBER_BONUS = [0, 1, 1, 3, 3, 6, 6, 9];
  const ALV_ATTACKER_BONUS = [0, 1, 1, 1, 1, 2, 2, 3];
  const ALV_DISPLAY = ['', '|', '||', '|||', '/', '//', '///', '>>'];

  // 速度枚举 (api_soku)
  const SPEED_NAMES = {
    0: '陆上',
    5: '低速',
    10: '高速',
    15: '高速+',
    20: '最速',
  };

  // 任务周期枚举
  const PERIOD_META = {
    daily: { label: '日常', badgeColor: '#2ea043', order: 1 },
    weekly: { label: '周常', badgeColor: '#1f6feb', order: 2 },
    monthly: { label: '月常', badgeColor: '#8957e5', order: 3 },
    quarterly: { label: '季常', badgeColor: '#d29922', order: 4 },
  };

  // 任务大类枚举
  const CATEGORY_META = {
    sortie: { label: '出击', color: '#f85149' },
    exercise: { label: '演习', color: '#3fb950' },
    expedition: { label: '远征', color: '#388bfd' },
    supply_dock: { label: '补给/入渠', color: '#d29922' },
    factory: { label: '工厂/改修', color: '#a371f7' },
    modernization: { label: '近代化', color: '#db6d28' },
  };

  return {
    STYPE_NAMES,
    STYPE_SHORT,
    INGAME_SHIP_FILTER_TABS,
    getIngameTabForStype,
    EQUIP_TYPE2_NAMES,
    EQUIP_FILTER_GROUPS,
    getEquipFilterGroup,
    ALV_FIGHTER_BONUS,
    ALV_SEAPLANE_BOMBER_BONUS,
    ALV_ATTACKER_BONUS,
    ALV_DISPLAY,
    SPEED_NAMES,
    PERIOD_META,
    CATEGORY_META,
  };
});
