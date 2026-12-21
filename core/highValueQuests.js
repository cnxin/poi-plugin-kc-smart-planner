/**
 * 「年常 / 高价值单次任务」可立即变现雷达 (Feature 4)
 * 核心能力：
 * 1. 收录 34 项权威校对的高价值年常 (By/Cy) 与常驻单次任务 (B/C)，聚焦：
 *    - 试制甲板弹射器 / 改装设计图
 *    - 补强增设(打孔器) / 装备保有位
 *    - 战斗详报 / 改二绝版顶级装备
 *    - 高性价比年常新型资材 / 勋章 / 螺丝
 * 2. 只读扫描提督当前母港舰娘池 (portIndex.ships)，自动核验指定舰、改造阶段 (改二/改三/Mk.II) 与等级门槛：
 *    - ready   (船已齐可打)：所需舰娘与改造阶段全部在港就绪，直接给出每艘船的母港页码/舰队位置
 *    - almost  (差改造/练度)：母港已有本体舰娘，仅差改造阶段或等级，明确提示缺哪步改造
 *    - missing (缺指定舰)  ：母港暂无对应舰娘本体
 * 3. 结合 Poi 任务状态与手动标记，自动过滤已完成任务，并高亮已在任务栏刷出/进行中的任务
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./locatorEngine'),
      require('./nameTranslator')
    );
  } else {
    root.KCSmartHighValueQuests = factory(
      root.KCSmartLocator,
      root.KCSmartTranslator
    );
  }
})(typeof self !== 'undefined' ? self : this, function (Locator, Translator) {
  'use strict';

  const REWARD_TIERS = {
    catapult: { key: 'catapult', label: '甲板 / 蓝图', priority: 1 },
    expansion: { key: 'expansion', label: '打孔 / 仓库位', priority: 2 },
    report: { key: 'report', label: '详报 / 顶级装', priority: 3 },
    yearly: { key: 'yearly', label: '年常资材', priority: 4 },
  };

  // 常见舰级池定义（精确日文基础舰名）
  const KAGEROU_YUUGUMO_BASES = [
    '陽炎', '不知火', '黒潮', '親潮', '初風', '雪風', '天津風', '時津風', '浦風', '磯風',
    '浜風', '谷風', '野分', '嵐', '萩風', '舞風', '秋雲',
    '夕雲', '巻雲', '風雲', '長波', '巻波', '高波', '大波', '清波', '玉波', '涼波',
    '藤波', '早波', '浜波', '沖波', '岸波', '朝霜', '早霜', '秋霜',
  ];

  const KONGOU_CLASS_BASES = ['金剛', '比叡', '榛名', '霧島'];

  const ALLIED_US_UK_AU_NL_BASES = [
    'Iowa', 'Saratoga', 'Intrepid', 'Hornet', 'Ranger', 'Lexington', 'Langley', 'Gambier Bay',
    'Colorado', 'Maryland', 'South Dakota', 'Washington', 'Massachusetts', 'North Carolina', 'Nevada',
    'Atlanta', 'Helena', 'Honolulu', 'Brooklyn', 'Phoenix', 'St. Louis', 'Northampton', 'Houston', 'Minneapolis', 'Tuscaloosa',
    'Fletcher', 'Johnston', 'Samuel B.Roberts', 'Heywood L.E.', 'Richard P.Leary', 'John C.Butler',
    'Warspite', 'Valiant', 'Nelson', 'Rodney', 'Ark Royal', 'Victorious', 'Sheffield', 'Jervis', 'Janus', 'Javelin',
    'Perth', 'De Ruyter',
  ];

  const US_UK_BASES = ALLIED_US_UK_AU_NL_BASES.filter((n) => !['Perth', 'De Ruyter'].includes(n));

  const DESDIV6_MUTSUKI_BASES = ['睦月', '如月', '弥生', '卯月', '菊月', '望月'];
  const UKURU_DE_BASES = ['鵜来', '稲木', '屋代', '朝日']; // 鹈来型海防舰为主：鵜来/稲木等

  /**
   * 剥离舰娘日文名末尾的改造后缀，还原唯一基础舰名，彻底杜绝「潮 vs 大潮」类子串误判
   */
  const REMODEL_SUFFIXES = [
    ' Mk.II Mod.2', ' Mk.II', ' Mod.2', ' andra', ' nuova', ' zwei', ' drei',
    '改三護', '改二甲', '改二乙', '改二丙', '改二丁', '改二戊', '改二特', '改二重', '改二護', '改二補',
    '航改二', '航改', '改三', '改二', '丁改', '乙改', '改母', '改', '航', '甲',
  ];

  function getCanonicalBaseJp(jpName) {
    if (!jpName) return '';
    let cur = String(jpName).trim();
    // 丹陽 与 雪風 同体但部分任务严格要求雪风改二
    let stripped = true;
    while (stripped) {
      stripped = false;
      for (let i = 0; i < REMODEL_SUFFIXES.length; i++) {
        const suf = REMODEL_SUFFIXES[i];
        if (cur.length > suf.length && cur.endsWith(suf)) {
          cur = cur.slice(0, -suf.length).trim();
          stripped = true;
          break;
        }
      }
    }
    return cur;
  }

  function isKaiNiOrHigher(jpName) {
    if (!jpName) return false;
    return (
      jpName.includes('改二') ||
      jpName.includes('改三') ||
      jpName.includes('Mk.II') ||
      jpName.includes('Mod.2') ||
      jpName.includes('andra') ||
      jpName.includes('drei')
    );
  }

  function isKaiOrHigher(jpName, baseJp) {
    if (!jpName) return false;
    if (isKaiNiOrHigher(jpName)) return true;
    return jpName !== baseJp && (jpName.includes('改') || jpName.includes('甲') || jpName.includes('zwei'));
  }

  /**
   * 34 项高价值常驻单次 / 年常任务权威清单
   */
  const HIGH_VALUE_QUESTS = [
    // ==================== 一、甲板弹射器 / 改装设计图 (Tier 1: catapult) ====================
    {
      api_no: 948,
      code: 'By10',
      cycleLabel: '年常(6月)',
      isYearly: true,
      tier: 'catapult',
      name: '机动部队决战',
      jpName: '機動部隊決戦',
      mapsText: '5-2 / 5-5 / 6-4 / 6-5',
      rewardBadge: '试制甲板弹射器 + 战果600',
      choiceTip: '每年6月重置：优先选「试制甲板用弹射器」；甲板充裕可选橘花改或熟练搭乘员×5',
      shipReqs: [
        { kind: 'stype', stypes: [7, 11, 18], count: 1, minLv: 50, label: '空母系旗舰' },
      ],
    },
    {
      api_no: 924,
      code: 'B152',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'catapult',
      name: '航空战队，精锐无比！',
      jpName: '【航空母艦特別任務】航空戦隊、精鋭無比！',
      mapsText: '2-4 / 2-5 / 4-3 各S胜1次',
      rewardBadge: '试制甲板弹射器 + 勋章',
      choiceTip: '门槛极低的甲板任务：必选「试制甲板用弹射器」（勿误点开发资材×88）',
      shipReqs: [
        { kind: 'stype', stypes: [11, 18], count: 2, minLv: 30, label: '正规/装甲空母×2' },
      ],
    },
    {
      api_no: 926,
      code: 'B154',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'catapult',
      name: '最精锐「第一航空战队」铠袖一触！',
      jpName: '最精鋭「第一航空戦隊」、出撃！鎧袖一触！',
      mapsText: '5-5 / 6-2 / 6-5 / 7-2P2 各S胜1次',
      rewardBadge: '试制甲板弹射器 + 改装设计图/详报×2',
      choiceTip: '选1必拿「试制甲板用弹射器」；选2缺图拿「改装设计图」或绝版「流星改(一航战/熟练)★+2」',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['加賀'], minRemodel: 'kai2', count: 1, label: '加贺改二(含戊/护)' },
        { kind: 'remodel', baseJpList: ['赤城'], minRemodel: 'kai2', count: 1, label: '赤城改二(含戊)' },
      ],
    },
    {
      api_no: 884,
      code: 'B117',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'catapult',
      name: '最精锐甲型驱逐舰，突入敌阵！',
      jpName: '最精鋭甲型駆逐艦、突入！敵中突破！',
      mapsText: '3-2 / 4-2 / 5-3 各S胜2次',
      rewardBadge: '试制甲板弹射器 + 战斗详报',
      choiceTip: '选1推荐「战斗详报」；选2必拿「试制甲板用弹射器」',
      shipReqs: [
        {
          kind: 'remodel',
          baseJpList: ['陽炎', '不知火', '黒潮'],
          minRemodel: 'kai2',
          count: 1,
          label: '阳炎/不知火/黑潮改二(旗舰)',
        },
        {
          kind: 'remodel',
          baseJpList: KAGEROU_YUUGUMO_BASES,
          minLv: 75,
          count: 2,
          label: 'Lv75+阳炎/夕云型×2',
        },
      ],
    },
    {
      api_no: 922,
      code: 'B150',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'catapult',
      name: '联合舰队作战任务【扩张作战】',
      jpName: '合同艦隊作戦任務【拡張作戦】',
      mapsText: '4-5 / 5-5 / 6-4 各S胜2次',
      rewardBadge: '试制甲板弹射器 / 改装设计图',
      choiceTip: '选1缺甲板拿「试制甲板用弹射器」，否则拿「改装设计图」',
      shipReqs: [
        {
          kind: 'remodel',
          baseJpList: ['Fletcher'],
          acceptedForms: ['Fletcher Mk.II'],
          count: 1,
          label: 'Fletcher Mk.II',
        },
        {
          kind: 'remodel',
          baseJpList: ALLIED_US_UK_AU_NL_BASES,
          count: 3,
          label: '美/英/澳/荷舰娘×3',
        },
      ],
    },
    {
      api_no: 968,
      code: 'B177',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'catapult',
      name: '航空母舰「云鹰」，拔锚！',
      jpName: '航空母艦「雲鷹」、抜錨！',
      mapsText: '2-5 / 6-4 / 7-2P2 / 7-4 各A胜1次',
      rewardBadge: '试制甲板弹射器 / 详报×2',
      choiceTip: '选1拿螺丝×6或新型航空资材×2；选2拿「试制甲板用弹射器」或夜攻试制三号戊型×2',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['雲鷹'], minRemodel: 'kai', count: 1, label: '云鹰改/改二(旗舰)' },
        { kind: 'stype', stypes: [1, 2], count: 2, label: '驱逐/海防×2' },
      ],
    },
    {
      api_no: 1044,
      code: 'B215',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'catapult',
      name: '三十二驱「玉波改二」，出击！',
      jpName: '三十二駆「玉波改二」、出撃せよ！',
      mapsText: '2-3 / 2-5 / 4-5 / 5-5 / 6-3 各胜1次',
      rewardBadge: '试制甲板弹射器 + D炮改三/见张',
      choiceTip: '选1必拿「试制甲板用弹射器」；选2推荐「12.7cm连装炮D型改三」或「水雷战队熟练见张员」',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['玉波'], minRemodel: 'kai2', count: 1, label: '玉波改二(旗舰)' },
        { kind: 'remodel', baseJpList: ['藤波'], count: 1, label: '藤波' },
      ],
    },
    {
      api_no: 977,
      code: 'B182',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'catapult',
      name: '最精锐大和型「第一战队」起锚！',
      jpName: '敵を圧倒せよ！最精鋭大和型「第一戦隊」抜錨！',
      mapsText: '4-5 / 5-3 / 6-5 / 7-2P2 各S胜1次',
      rewardBadge: '改装设计图 + 46改★+8/15m测距仪',
      choiceTip: '选1拿「改装设计图」或「战斗详报」；选2推荐「46cm三连装炮改★+8」或15.5副炮改二★+2×2',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['大和'], minRemodel: 'kai2', count: 1, label: '大和改二/重' },
        { kind: 'remodel', baseJpList: ['武蔵'], minRemodel: 'kai2', count: 1, label: '武藏改二' },
        { kind: 'stype', stypes: [2], count: 2, label: '驱逐×2' },
      ],
    },
    {
      api_no: 996,
      code: 'B190',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'catapult',
      name: '改金刚型「榛名改二乙/丙」拔锚！',
      jpName: '改金剛型高速戦艦「榛名改二乙/丙」、抜錨！',
      mapsText: '2-2 / 2-4 / 4-3 / 5-3 / 5-4 / 7-5P3',
      rewardBadge: '改装设计图×2 + 战斗详报×2',
      choiceTip: '选1拿「战斗详报×2」；选2拿「改装设计图×2」或「42号对空电探改二★+6」',
      shipReqs: [
        {
          kind: 'remodel',
          baseJpList: ['榛名'],
          acceptedForms: ['榛名改二乙', '榛名改二丙'],
          count: 1,
          label: '榛名改二乙/丙',
        },
        {
          kind: 'remodel',
          baseJpList: ['金剛'],
          acceptedForms: ['金剛改二丙'],
          count: 1,
          label: '金刚改二丙',
        },
        { kind: 'stype', stypes: [2], count: 2, label: '驱逐×2' },
      ],
    },

    // ==================== 二、补强增设(打孔器) / 装备保有位 (Tier 2: expansion) ====================
    {
      api_no: 947,
      code: 'By9',
      cycleLabel: '年常(6月)',
      isYearly: true,
      tier: 'expansion',
      name: 'AL作战（北方四图制霸）',
      jpName: 'AL作戦',
      mapsText: '3-1 / 3-3 / 3-4 / 3-5 各S胜1次',
      rewardBadge: '补强增设 + 战果480',
      choiceTip: '每年6月重置，白嫖打孔器+高战果：优先选「补强增设」（也是By10甲板任务前置）',
      shipReqs: [
        { kind: 'stype', stypes: [7], count: 2, minLv: 40, label: '轻空母×2' },
      ],
    },
    {
      api_no: 976,
      code: 'B181',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'expansion',
      name: '改大和型战舰「大和改二」出击！',
      jpName: '改大和型戦艦「大和改二」、出撃せよ！',
      mapsText: '1-4 / 2-5 / 4-4 / 5-1 各S胜1次',
      rewardBadge: '补强增设 + 试制51cm连装炮',
      choiceTip: '选1推荐「补强增设」；选2推荐「试制51cm连装炮」或「10cm连装高角炮群集中配备」',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['大和'], minRemodel: 'kai2', count: 1, label: '大和改二/重(旗舰)' },
        { kind: 'stype', stypes: [3], count: 1, label: '轻巡×1' },
        { kind: 'stype', stypes: [2], count: 2, label: '驱逐×2' },
      ],
    },
    {
      api_no: 902,
      code: 'B141',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'expansion',
      name: '新编「六水战」出击！',
      jpName: '新編「六水戦」出撃！あとで感想、聞かせてね！',
      mapsText: '1-5 / 1-6 / 2-2 / 3-2 / 7-1',
      rewardBadge: '补强增设 + 甲标的丁型改(蛟龙改)',
      choiceTip: '固定给「补强增设」；三选一必拿顶级雷击装备「甲标的 丁型改(蛟龙改)」',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['夕張'], minRemodel: 'kai2', count: 1, label: '夕张改二/特/丁(旗舰)' },
        { kind: 'remodel', baseJpList: DESDIV6_MUTSUKI_BASES, count: 3, label: '睦月/如月/弥生/卯月/菊月/望月×3' },
      ],
    },
    {
      api_no: 865,
      code: 'B106',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'expansion',
      name: '夜间作战空母，向前线出击！',
      jpName: '夜間作戦空母、前線に出撃せよ！',
      mapsText: '4-3 / 5-5 / 6-2 / 6-5 各S胜1次',
      rewardBadge: '补强增设 + 夜战扳手甲板员',
      choiceTip: '选1必拿「夜间作战航空要员+熟练甲板员」（非夜战空母启动夜袭神器）；选2推荐「补强增设」',
      shipReqs: [
        {
          kind: 'remodel',
          baseJpList: ['Saratoga'],
          acceptedForms: ['Saratoga Mk.II'],
          count: 1,
          label: 'Saratoga Mk.II(白萨拉旗舰)',
        },
      ],
    },
    {
      api_no: 957,
      code: 'B172',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'expansion',
      name: '「山风改二」，拔锚！',
      jpName: '「山風改二」、抜錨せよ！',
      mapsText: '1-2 / 1-3 / 1-4 / 1-5 各S胜1次',
      rewardBadge: '补强增设 + 三式水中探信仪改',
      choiceTip: '固定送捞鱼与高反潜神器「三式水中探信仪改」；选择必拿「补强增设」',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['山風'], minRemodel: 'kai2', count: 1, label: '山风改二/丁(旗舰)' },
        { kind: 'stype', stypes: [1, 2], count: 3, label: '驱逐/海防×3' },
      ],
    },
    {
      api_no: 237,
      code: 'B138',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'expansion',
      name: '「羽黑」「神风」，出击！',
      jpName: '「羽黒」「神風」、出撃せよ！',
      mapsText: '2-1 / 2-2 / 2-3 各S胜1次',
      rewardBadge: '补强增设 / 新型航空资材',
      choiceTip: '2图轻松白拿：推荐选「补强增设」（缺航空图纸可选新型航空兵装资材）',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['羽黒'], count: 1, label: '羽黑' },
        { kind: 'remodel', baseJpList: ['神風'], count: 1, label: '神风' },
        { kind: 'stype', stypes: [2], count: 2, label: '驱逐×2' },
      ],
    },
    {
      api_no: 364,
      code: 'C73',
      cycleLabel: '单次演习',
      isYearly: false,
      tier: 'expansion',
      name: '精锐第三战队，演习开始！',
      jpName: '精鋭第三戦隊、演習開始！',
      mapsText: '演习单日S胜4次',
      rewardBadge: '补强增设 + 35.6改三(炫光)',
      choiceTip: '固定得「35.6cm连装炮改三(炫光迷彩)」；选择推荐「补强增设」或「53cm连装鱼雷★+5×2」',
      shipReqs: [
        {
          kind: 'remodel',
          baseJpList: ['榛名'],
          acceptedForms: ['榛名改二乙', '榛名改二丙'],
          count: 1,
          label: '榛名改二乙/丙',
        },
        {
          kind: 'remodel',
          baseJpList: ['金剛'],
          acceptedForms: ['金剛改二丙'],
          count: 1,
          label: '金刚改二丙',
        },
        { kind: 'stype', stypes: [2], count: 2, label: '驱逐×2' },
      ],
    },
    {
      api_no: 366,
      code: 'C76',
      cycleLabel: '单次演习',
      isYearly: false,
      tier: 'expansion',
      name: '最精锐！改装「时雨」演习开始！',
      jpName: '最精鋭！改装「時雨」演習開始！',
      mapsText: '演习单日S胜4次',
      rewardBadge: '补强增设 + 熟练见张员×2',
      choiceTip: '选1拿「熟练见张员×2」；选2拿「补强增设」或螺丝×4',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['時雨'], acceptedForms: ['時雨改三'], count: 1, label: '时雨改三(旗舰)' },
        { kind: 'stype', stypes: [2], count: 3, label: '驱逐×3' },
      ],
    },
    {
      api_no: 1051,
      code: 'By18',
      cycleLabel: '年常(8月)',
      isYearly: true,
      tier: 'expansion',
      name: '改装「1YB3H」旗舰，突破敌阵！',
      jpName: '改装「1YB3H」旗艦、敵中突破せよ！',
      mapsText: '1-5 / 1-6 / 2-3 / 2-5 / 4-3',
      rewardBadge: '装备保有位 + 勋章×2',
      choiceTip: '每年8月重置：选1必拿「格纳库增设(装备上限位)」；选2拿勋章×2或新型火炮资材×2',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['山城'], minRemodel: 'kai2', count: 1, label: '山城改二(旗舰)' },
        { kind: 'remodel', baseJpList: ['扶桑', '時雨'], count: 1, label: '扶桑或时雨' },
        { kind: 'remodel', baseJpList: ['最上', '満潮', '朝雲', '山雲'], count: 2, label: '最上/满潮/朝云/山云×2' },
      ],
    },

    // ==================== 三、战斗详报 / 改二绝版顶级装 (Tier 3: report) ====================
    {
      api_no: 235,
      code: 'B135',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'report',
      name: '进行近海警戒！',
      jpName: '近海哨戒を実施せよ！',
      mapsText: '1-2 / 1-3 / 2-1 / 2-2 各S胜1次',
      rewardBadge: '战斗详报',
      choiceTip: '全游戏最低门槛白拿「战斗详报」任务，前期有船必清',
      shipReqs: [
        { kind: 'stype', stypes: [3], count: 1, label: '轻巡×1' },
        { kind: 'stype', stypes: [1, 2], count: 3, label: '驱逐/海防×3' },
      ],
    },
    {
      api_no: 281,
      code: 'B129',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'report',
      name: '精锐无比「第一舰队」勇往直前！',
      jpName: '精鋭無比「第一艦隊」まかり通る！',
      mapsText: '2-2 / 3-5 / 4-5 / 5-1 各S胜1次',
      rewardBadge: '战斗详报 / 试制南山',
      choiceTip: '长陆胸热组合出击：选1拿「战斗详报」或「试制南山」，完成后解锁B130拿41连装改二',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['長門'], minRemodel: 'kai2', count: 1, label: '长门改二' },
        { kind: 'remodel', baseJpList: ['陸奥'], minRemodel: 'kai2', count: 1, label: '陆奥改二' },
      ],
    },
    {
      api_no: 282,
      code: 'B130',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'report',
      name: '精锐无比「第一战队」【扩张作战】',
      jpName: '精鋭無比「第一戦隊」まかり通る！【拡張作戦】',
      mapsText: '2-5 / 5-5 / 6-4 各S胜1次',
      rewardBadge: '41cm连装炮改二 + 螺丝×5',
      choiceTip: '固定送长陆核心主炮「41cm连装炮改二」；选择推荐螺丝×5或新型火炮资材',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['長門'], minRemodel: 'kai2', count: 1, label: '长门改二' },
        { kind: 'remodel', baseJpList: ['陸奥'], minRemodel: 'kai2', count: 1, label: '陆奥改二' },
      ],
    },
    {
      api_no: 897,
      code: 'B132',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'report',
      name: '最精锐「第四航空战队」，出击！',
      jpName: '最精鋭「第四航空戦隊」、出撃せよ！',
      mapsText: '1-6两趟 + 4-5 / 5-5 / 6-5 各S胜1次',
      rewardBadge: '瑞云改二(六三四空) + S-51J/勋章×2',
      choiceTip: '固定送最强抗击坠水爆「瑞云改二(六三四空)」；选择推荐直升机S-51J或勋章×2',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['伊勢'], minRemodel: 'kai2', count: 1, label: '伊势改二' },
        { kind: 'remodel', baseJpList: ['日向'], minRemodel: 'kai2', count: 1, label: '日向改二' },
      ],
    },
    {
      api_no: 879,
      code: 'B114',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'report',
      name: '新编「四航战」，全力出击！',
      jpName: '新編「四航戦」、全力出撃！',
      mapsText: '1-6 + 2-5 / 3-5 / 4-5 各A胜1次',
      rewardBadge: '喷进炮改二 + 战斗详报',
      choiceTip: '固定送免开幕空袭神器「12cm30连装喷进炮改二」；选择必拿「战斗详报」',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['伊勢'], minRemodel: 'kai', minLv: 50, count: 1, label: '伊势改/改二' },
        { kind: 'remodel', baseJpList: ['日向'], minRemodel: 'kai', minLv: 50, count: 1, label: '日向改/改二' },
        { kind: 'remodel', baseJpList: ['大淀'], minRemodel: 'kai', count: 1, label: '大淀改' },
        { kind: 'stype', stypes: [2], count: 1, label: '驱逐×1' },
      ],
    },
    {
      api_no: 292,
      code: 'B133',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'report',
      name: '高速战舰「金刚改二丙」，突入南方！',
      jpName: '重改装高速戦艦「金剛改二丙」、南方突入！',
      mapsText: '5-1 / 5-3 / 5-4 / 5-5 各S胜2次',
      rewardBadge: '35.6cm连装炮改二 + 战斗详报',
      choiceTip: '固定送「35.6cm连装炮改二」；选择推荐「战斗详报」',
      shipReqs: [
        {
          kind: 'remodel',
          baseJpList: ['金剛'],
          acceptedForms: ['金剛改二丙'],
          count: 1,
          label: '金刚改二丙(旗舰)',
        },
        { kind: 'remodel', baseJpList: ['比叡', '榛名', '霧島'], count: 1, label: '金刚型僚舰×1' },
        { kind: 'stype', stypes: [2], count: 2, label: '驱逐×2' },
      ],
    },
    {
      api_no: 916,
      code: 'B144',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'report',
      name: '「比睿改二丙」参战！第三战队突入南方',
      jpName: '「比叡改二丙」見参！第三戦隊、南方突入！',
      mapsText: '5-1 / 5-2 / 5-3 / 5-4 / 5-5 各S胜1次',
      rewardBadge: '战斗详报 + 35.6cm连装炮改二',
      choiceTip: '选1推荐「战斗详报」；选2推荐「35.6cm连装炮改二」',
      shipReqs: [
        {
          kind: 'remodel',
          baseJpList: ['比叡'],
          acceptedForms: ['比叡改二丙'],
          count: 1,
          label: '比睿改二丙',
        },
        { kind: 'remodel', baseJpList: ['金剛', '榛名', '霧島'], count: 1, label: '金刚型僚舰×1' },
        { kind: 'stype', stypes: [3], count: 1, label: '轻巡×1' },
        { kind: 'stype', stypes: [2], count: 1, label: '驱逐×1' },
      ],
    },
    {
      api_no: 946,
      code: 'By8',
      cycleLabel: '年常(6月)',
      isYearly: true,
      tier: 'report',
      name: '空母机动部队，迎击敌舰队！',
      jpName: '空母機動部隊、出撃！敵艦隊を迎撃せよ！',
      mapsText: '2-2 / 2-3 / 2-4 各S胜1次',
      rewardBadge: '战斗详报',
      choiceTip: '每年6月重置：2图轻松打一圈，选2必拿「战斗详报」',
      shipReqs: [
        { kind: 'stype', stypes: [7, 11, 18], count: 1, label: '空母系(旗舰)' },
        { kind: 'stype', stypes: [5, 6], count: 2, label: '重巡/航巡×2' },
      ],
    },
    {
      api_no: 1018,
      code: 'By15',
      cycleLabel: '年常(9月)',
      isYearly: true,
      tier: 'report',
      name: '「第三战队」第二小队，前往铁底海峡！',
      jpName: '「第三戦隊」第二小隊、鉄底海峡へ！',
      mapsText: '5-1 / 5-3 / 5-4 / 5-5 各A胜1次',
      rewardBadge: '战斗详报 / 勋章×2 + 螺丝×5',
      choiceTip: '每年9月重置：只需A胜即可，选1螺丝×5，选2「战斗详报」或勋章×2',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['比叡'], count: 1, label: '比睿' },
        { kind: 'remodel', baseJpList: ['霧島'], count: 1, label: '雾岛' },
        { kind: 'stype', stypes: [2], count: 2, label: '驱逐×2' },
      ],
    },
    {
      api_no: 939,
      code: 'B167',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'report',
      name: '西村舰队，精锐先行扫讨部队前进！',
      jpName: '西村艦隊、精鋭先行掃討部隊、前進せよ！',
      mapsText: '2-3 / 6-4 / 7-2P2 / 7-3P2 各S胜1次',
      rewardBadge: '战斗详报 + 强风改/甲标丙×2',
      choiceTip: '选1拿「战斗详报」或8cm高角炮改+增设机枪；选2拿「强风改」或甲标的丙型×2',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['最上'], minRemodel: 'kai2', count: 1, label: '最上改二/特(旗舰)' },
        { kind: 'remodel', baseJpList: ['時雨', '満潮', '朝雲', '山雲'], count: 2, label: '时雨/满潮/朝云/山云×2' },
      ],
    },
    {
      api_no: 940,
      code: 'B168',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'report',
      name: '二水战旗舰，由我「矢矧」担任！',
      jpName: '第二水雷戦隊旗艦、この「矢矧」が預かります！',
      mapsText: '1-4 / 2-5 / 5-3 / 5-5 各S胜1次',
      rewardBadge: '15.2cm连装炮改二★+2',
      choiceTip: '矢矧改二乙专属核心主炮「15.2cm连装炮改二★+2」，有矢矧改二必拿',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['矢矧'], minRemodel: 'kai2', count: 1, label: '矢矧改二/乙(旗舰)' },
        { kind: 'stype', stypes: [2], count: 2, label: '驱逐×2' },
      ],
    },
    {
      api_no: 1010,
      code: 'B212',
      cycleLabel: '单次',
      isYearly: false,
      tier: 'report',
      name: '防空驱逐舰「秋月改二」，登场！',
      jpName: '防空駆逐艦「秋月改二」、推参します！',
      mapsText: '1-4 / 2-4 / 5-4 / 7-1 / 7-2P2 各S胜1次',
      rewardBadge: '战斗详报 + 10cm改高射改/试制六连酸',
      choiceTip: '选1拿「战斗详报」或13号电探改★+8；选2拿「10cm连装高角炮改+高射装置改」或试制六连酸',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['秋月'], minRemodel: 'kai2', count: 1, label: '秋月改二(旗舰)' },
      ],
    },

    // ==================== 四、高性价比年常资材 / 勋章 / 螺丝 (Tier 4: yearly) ====================
    {
      api_no: 904,
      code: 'By1',
      cycleLabel: '年常(2月)',
      isYearly: true,
      tier: 'yearly',
      name: '精锐「十九驱」，闪亮出击！',
      jpName: '精鋭「十九駆」、躍り出る！',
      mapsText: '2-5 / 3-4 / 4-5 / 5-3 各S胜1次',
      rewardBadge: '螺丝×4 + 间宫/职人',
      choiceTip: '每年2月重置：选1间宫或家具职人，选2螺丝×4',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['綾波'], minRemodel: 'kai2', count: 1, label: '绫波改二' },
        { kind: 'remodel', baseJpList: ['敷波'], minRemodel: 'kai2', count: 1, label: '敷波改二' },
      ],
    },
    {
      api_no: 905,
      code: 'By2',
      cycleLabel: '年常(2月)',
      isYearly: true,
      tier: 'yearly',
      name: '「海防舰」，防卫大海！',
      jpName: '「海防艦」、海を護る！',
      mapsText: '1-1 / 1-2 / 1-3 / 1-5 / 1-6 (≤5艘)',
      rewardBadge: '勋章 + 高速修复材×6',
      choiceTip: '每年2月重置：1图低耗巡游白拿1枚勋章（注意全队总船数不超过5艘）',
      shipReqs: [
        { kind: 'stype', stypes: [1], count: 3, label: '海防舰×3(全队≤5艘)' },
      ],
    },
    {
      api_no: 914,
      code: 'By4',
      cycleLabel: '年常(3月)',
      isYearly: true,
      tier: 'yearly',
      name: '重巡战队，向西！',
      jpName: '重巡戦隊、西へ！',
      mapsText: '4-1 / 4-2 / 4-3 / 4-4 各A胜1次',
      rewardBadge: '螺丝×4 + 新型火炮资材',
      choiceTip: '每年3月重置：4图仅需A胜，注意必须纯重巡CA×3（航巡CAV不计入）',
      shipReqs: [
        { kind: 'stype', stypes: [5], count: 3, label: '重巡(不含航巡)×3' },
        { kind: 'stype', stypes: [2], count: 1, label: '驱逐×1' },
      ],
    },
    {
      api_no: 1050,
      code: 'By17',
      cycleLabel: '年常(9月)',
      isYearly: true,
      tier: 'yearly',
      name: '「第九战队」拔锚！向前线展开！',
      jpName: '「第九戦隊」抜錨！前線へ展開せよ！',
      mapsText: '1-4 / 2-1 / 2-2 / 2-3 各S胜1次',
      rewardBadge: '新型兵装资材×2 / 勋章',
      choiceTip: '每年9月重置：1~2图极速收菜，选2拿新型兵装资材×2或勋章',
      shipReqs: [
        { kind: 'remodel', baseJpList: ['北上'], minRemodel: 'kai2', count: 1, label: '北上改二/三' },
        { kind: 'remodel', baseJpList: ['大井'], minRemodel: 'kai2', count: 1, label: '大井改二' },
        { kind: 'stype', stypes: [2], count: 2, label: '驱逐×2' },
      ],
    },
  ];

  function shortShipWhere(ship, sortMode) {
    const loc = Locator.formatShipLocation(ship, sortMode);
    if (loc.fleetBadge) return loc.fleetBadge.replace(' (远征中锁死!)', ' 远征中');
    return (loc.primary || '')
      .replace(/^\[(.+?)Tab·Lv顺\]\s*/, '$1 ')
      .replace(/^\[(.+?)\]\s*/, '$1 ')
      .replace(/第\s*(\d+)\s*页\s*[·\s]*第\s*(\d+)\s*行/, '$1页 $2行');
  }

  function doesShipPassRemodelRule(ship, req) {
    const baseJp = getCanonicalBaseJp(ship.jpName);
    if (!req.baseJpList.includes(baseJp)) return false;
    if (req.minLv && ship.lv < req.minLv) return false;
    if (Array.isArray(req.acceptedForms) && req.acceptedForms.length > 0) {
      const okForm = req.acceptedForms.some((f) => ship.jpName === f || ship.jpName.startsWith(f));
      if (!okForm) return false;
    } else if (req.minRemodel === 'kai2') {
      if (!isKaiNiOrHigher(ship.jpName)) return false;
    } else if (req.minRemodel === 'kai') {
      if (!isKaiOrHigher(ship.jpName, baseJp)) return false;
    }
    return true;
  }

  /**
   * 评估单项舰娘要求是否满足
   */
  function evaluateSingleReq(req, allShips, usedIds, sortMode) {
    const needCount = Number(req.count || 1);
    const matchedShips = [];
    const upgradeHints = [];

    // 优先挑选等级高的舰娘（同等级下非远征优先）
    const sortedCandidates = allShips
      .filter((s) => !usedIds.has(s.rosterId))
      .sort((a, b) => {
        if (b.lv !== a.lv) return b.lv - a.lv;
        return Number(a.onExpedition) - Number(b.onExpedition);
      });

    if (req.kind === 'stype') {
      for (let i = 0; i < sortedCandidates.length && matchedShips.length < needCount; i++) {
        const s = sortedCandidates[i];
        if (req.stypes.includes(s.stype) && (!req.minLv || s.lv >= req.minLv)) {
          matchedShips.push(s);
          usedIds.add(s.rosterId);
        }
      }
      const deficit = needCount - matchedShips.length;
      if (deficit > 0 && req.minLv) {
        const lowLv = sortedCandidates.filter(
          (s) => !usedIds.has(s.rosterId) && req.stypes.includes(s.stype)
        );
        lowLv.slice(0, deficit).forEach((s) => {
          upgradeHints.push(`已有 ${s.zhName} Lv.${s.lv}（需 Lv.${req.minLv}）`);
        });
      }
      return {
        label: req.label,
        needCount,
        matchedShips: matchedShips.map((s) => ({
          rosterId: s.rosterId,
          zhName: s.zhName,
          lv: s.lv,
          whereText: shortShipWhere(s, sortMode),
        })),
        upgradeHints,
        missingCount: Math.max(0, deficit - upgradeHints.length),
        ok: deficit === 0,
      };
    }

    // kind === 'remodel'
    for (let i = 0; i < sortedCandidates.length && matchedShips.length < needCount; i++) {
      const s = sortedCandidates[i];
      if (doesShipPassRemodelRule(s, req)) {
        matchedShips.push(s);
        usedIds.add(s.rosterId);
      }
    }

    const deficit = needCount - matchedShips.length;
    if (deficit > 0) {
      // 查找母港中是否已有同基础舰但改造阶段或等级未达标的本体舰娘
      const partialPool = sortedCandidates.filter((s) => {
        if (usedIds.has(s.rosterId)) return false;
        const baseJp = getCanonicalBaseJp(s.jpName);
        return req.baseJpList.includes(baseJp);
      });
      partialPool.slice(0, deficit).forEach((s) => {
        usedIds.add(s.rosterId);
        let reason = '需继续改造';
        if (req.acceptedForms && req.acceptedForms.length > 0) {
          reason = `需改造至 ${Translator.toZhShipName(req.acceptedForms[0])}`;
        } else if (req.minRemodel === 'kai2' && !isKaiNiOrHigher(s.jpName)) {
          reason = '需改造至改二';
        } else if (req.minRemodel === 'kai' && !isKaiOrHigher(s.jpName, getCanonicalBaseJp(s.jpName))) {
          reason = '需一改';
        } else if (req.minLv && s.lv < req.minLv) {
          reason = `需练至 Lv.${req.minLv}`;
        }
        upgradeHints.push(`已有 ${s.zhName} Lv.${s.lv}（${reason}）`);
      });
    }

    const missingLabels = [];
    const pureMissing = Math.max(0, deficit - upgradeHints.length);
    if (pureMissing > 0) {
      if (req.baseJpList.length <= 3) {
        const namesZh = req.baseJpList.map((jp) => Translator.toZhShipName(jp)).join('/');
        missingLabels.push(pureMissing > 1 ? `缺 ${namesZh} ×${pureMissing}` : `缺 ${namesZh}`);
      } else {
        missingLabels.push(`缺 ${req.label} ×${pureMissing}`);
      }
    }

    return {
      label: req.label,
      needCount,
      matchedShips: matchedShips.map((s) => ({
        rosterId: s.rosterId,
        zhName: s.zhName,
        lv: s.lv,
        whereText: shortShipWhere(s, sortMode),
      })),
      upgradeHints,
      missingLabels,
      missingCount: pureMissing,
      ok: deficit === 0,
    };
  }

  /**
   * 扫描母港并评估全部高价值大奖任务的立即可打就绪度
   */
  function evaluateHighValueQuests(portIndex, rawQuestsState, observedQuests, manualOverrides, sortMode = 'lv') {
    const ships = (portIndex && portIndex.ships) || [];
    const activeQuests = (rawQuestsState && rawQuestsState.activeQuests) || {};
    const observed = observedQuests || {};
    const overrides = manualOverrides || {};

    const items = HIGH_VALUE_QUESTS.map((q) => {
      // 1. 解析任务栏实时状态与手动覆盖状态
      let questStatus = 'unknown'; // 'active' | 'unlocked' | 'completed' | 'unknown'
      let progressFlagText = '';

      if (activeQuests[q.api_no] && activeQuests[q.api_no].detail) {
        const d = activeQuests[q.api_no].detail;
        if (Number(d.api_state) === 3) questStatus = 'completed';
        else {
          questStatus = 'active';
          if (Number(d.api_progress_flag) === 2) progressFlagText = '80%+';
          else if (Number(d.api_progress_flag) === 1) progressFlagText = '50%+';
        }
      } else if (observed[q.api_no]) {
        const st = Number(observed[q.api_no].api_state);
        if (st === 3) questStatus = 'completed';
        else if (st === 2) questStatus = 'active';
        else if (st === 1) questStatus = 'unlocked';
      }

      if (overrides[q.api_no]) {
        questStatus = overrides[q.api_no];
      }

      // 2. 逐项评估母港舰娘就绪度（避免同一艘舰娘重复充当两个槽位）
      const usedIds = new Set();
      const reqResults = q.shipReqs.map((req) => evaluateSingleReq(req, ships, usedIds, sortMode));
      const allReady = reqResults.every((r) => r.ok);
      const totalMissing = reqResults.reduce((acc, r) => acc + r.missingCount, 0);
      const allUpgrades = [];
      const allMissingText = [];
      const matchedFlat = [];

      reqResults.forEach((r) => {
        r.matchedShips.forEach((ms) => matchedFlat.push(ms));
        r.upgradeHints.forEach((uh) => allUpgrades.push(uh));
        (r.missingLabels || []).forEach((ml) => allMissingText.push(ml));
      });

      let readiness = 'ready'; // 'ready' | 'almost' | 'missing'
      let gapSummary = '';
      if (!allReady) {
        if (totalMissing === 0 && allUpgrades.length > 0) {
          readiness = 'almost';
          gapSummary = allUpgrades.join('；');
        } else {
          readiness = 'missing';
          gapSummary = [...allMissingText, ...allUpgrades].join('；');
        }
      }

      const tierMeta = REWARD_TIERS[q.tier] || REWARD_TIERS.report;

      return {
        ...q,
        tierLabel: tierMeta.label,
        tierPriority: tierMeta.priority,
        questStatus,
        progressFlagText,
        readiness,
        isCompleted: questStatus === 'completed',
        reqResults,
        matchedShips: matchedFlat,
        gapSummary,
      };
    });

    // 排序：进行中/已刷出优先 -> 大奖等级优先 -> 年常优先
    items.sort((a, b) => {
      if (a.isCompleted !== b.isCompleted) return Number(a.isCompleted) - Number(b.isCompleted);
      const readOrder = { ready: 0, almost: 1, missing: 2 };
      if (readOrder[a.readiness] !== readOrder[b.readiness]) {
        return readOrder[a.readiness] - readOrder[b.readiness];
      }
      const stBoostA = a.questStatus === 'active' ? -2 : a.questStatus === 'unlocked' ? -1 : 0;
      const stBoostB = b.questStatus === 'active' ? -2 : b.questStatus === 'unlocked' ? -1 : 0;
      if (stBoostA !== stBoostB) return stBoostA - stBoostB;
      if (a.tierPriority !== b.tierPriority) return a.tierPriority - b.tierPriority;
      return a.api_no - b.api_no;
    });

    const activePool = items.filter((it) => !it.isCompleted);
    const counts = {
      total: items.length,
      ready: activePool.filter((it) => it.readiness === 'ready').length,
      almost: activePool.filter((it) => it.readiness === 'almost').length,
      missing: activePool.filter((it) => it.readiness === 'missing').length,
      completed: items.filter((it) => it.isCompleted).length,
      readyCatapults: activePool.filter((it) => it.readiness === 'ready' && it.tier === 'catapult').length,
    };

    return {
      items,
      counts,
    };
  }

  return {
    REWARD_TIERS,
    HIGH_VALUE_QUESTS,
    getCanonicalBaseJp,
    evaluateHighValueQuests,
  };
});
