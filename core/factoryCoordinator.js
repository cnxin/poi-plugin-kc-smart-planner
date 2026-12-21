/**
 * 镇守府「工厂拆装备合并统筹 & 非出击任务叠吃」引擎
 * 依据 NGA 梦美 v3.0 帖 3 楼 (pid=454450682) 全部 21 项周期性拆装备任务：
 * 1. 三级包含关系合并去重（同时接取时共享废弃计数，省掉大量重复装备）：
 *    - 指定名称装备（如 零式艦戦21型、14cm単装砲、10cm連装高角砲）→ 同名取 max，并自动计入其所属大类
 *    - 装备大类（如 舰战、机枪、小/中/大口径主炮、电探、水侦等）→ 同类取 max，再扣除已由指定名称覆盖的数量
 *    - 任意装备（周常 Fw1 資源の再利用：24 次）→ 取 max，扣除前两级总件数，并强提醒「逐件单拆，勿批量一次拆」
 * 2. 严格区分「废弃（共享计数，取 max）」与「保留上交（交任务扣除，必须累加且绝勿先拆！）」
 * 3. 检测秘书舰互斥（凤翔 / 任意空母 / 特型驱逐 / Ark Royal）与「既要拆又要保留上交」的同名装备冲突
 * 4. 扫描母港真实仓库「空闲 + 未上锁 + ★0」安全狗粮余量（绝不计入穿戴中或带星装备），提示开发公式与废弃分类
 * 5. 提供工厂日常流水线、近代化改修双吃、远征一跑多吃与演习节奏总览
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KCSmartFactory = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PERIOD_META = {
    limited: { label: '限时', badgeColor: '#db61a2', order: 0 },
    daily: { label: '日常', badgeColor: '#2ea043', order: 1 },
    weekly: { label: '周常', badgeColor: '#1f6feb', order: 2 },
    monthly: { label: '月常', badgeColor: '#8957e5', order: 3 },
    quarterly: { label: '季常', badgeColor: '#d29922', order: 4 },
    yearly: { label: '年常', badgeColor: '#da3633', order: 5 },
    once: { label: '单次', badgeColor: '#6e7681', order: 6 },
  };

  // 装备大类定义（对照 api_mst_slotitem.api_type[2] 与二期工廠→廃棄右侧分类）
  const SCRAP_CATEGORIES = {
    small_gun: { label: '小口径主炮', type2List: [1], groupLabel: '主炮(小/中)', recipe: '10/10/10/10（驱逐）' },
    med_gun: { label: '中口径主炮', type2List: [2], groupLabel: '主炮(小/中)', recipe: '10/100/100/10（轻巡/重巡）' },
    large_gun: { label: '大口径主炮', type2List: [3, 38], groupLabel: '大口径主炮', recipe: '10/251/250/10（战舰）' },
    sec_gun: { label: '副炮', type2List: [4], groupLabel: '副炮/彻甲/三式弹', recipe: '10/30/10/10（战舰/轻巡）' },
    torpedo: { label: '鱼雷', type2List: [5, 32], groupLabel: '鱼雷/甲标的', recipe: '10/20/10/10（驱逐）' },
    fighter: { label: '舰战', type2List: [6], groupLabel: '舰战/舰爆/舰攻/舰侦', recipe: '20/20/10/20（空母）' },
    dive_bomber: { label: '舰爆', type2List: [7], groupLabel: '舰战/舰爆/舰攻/舰侦', recipe: '20/30/10/30（空母）' },
    torp_bomber: { label: '舰攻', type2List: [8], groupLabel: '舰战/舰爆/舰攻/舰侦', recipe: '20/40/10/40（空母）' },
    recon: { label: '水侦', type2List: [10], groupLabel: '水侦/水爆/水战', recipe: '10/10/20/20（空母/水母）' },
    radar: { label: '电探(小/大)', type2List: [12, 13], groupLabel: '小型/大型电探', recipe: '10/10/20/20（驱逐/轻巡）' },
    type3_shell: { label: '三式弹', type2List: [18], groupLabel: '副炮/彻甲/三式弹', recipe: '10/90/90/30（战舰）' },
    aa_gun: { label: '机枪', type2List: [21], groupLabel: '机枪/涡轮/装甲/高射', recipe: '10/10/10/10（驱逐）或扒狗粮' },
    drum: { label: '运输桶', type2List: [30], groupLabel: '大发/内火/桶/见张/杂项', recipe: '10/10/10/10（驱逐/轻巡）' },
    aadfd: { label: '高射装置', type2List: [36], groupLabel: '机枪/涡轮/装甲/高射', recipe: '10/10/30/10（驱逐）' },
  };

  // 全部 21 项周期性拆装备任务（已验证 api_no 填入数字，其余通过 Poi 实时 api_title 精确匹配日文原名）
  const SCRAP_QUESTS = [
    {
      id: 'fd7_dev',
      api_no: 673,
      code: 'Fd7',
      period: 'daily',
      name: '装备开发力的整备',
      jpName: '装備開発力の整備',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [{ kind: 'category', key: 'small_gun', count: 4 }],
      prepare: [],
      resources: [],
      reward: '钢×100 / 开发×1',
      note: '拆 4 门小口径主炮，记得顺手勾上 Fw1（24次）',
    },
    {
      id: 'fd8_env',
      api_no: 674,
      code: 'Fd8',
      period: 'daily',
      name: '工厂环境的整备',
      jpName: '工廠環境の整備',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [{ kind: 'category', key: 'aa_gun', count: 3 }],
      prepare: [],
      resources: [{ key: 'steel', label: '钢', amount: 300 }],
      reward: '弹×100 / 开发×1 / 桶×1',
      note: '拆 3 个机枪，与 Fw2 机枪量产及季常机枪任务完美共享',
    },
    {
      id: 'fw1_reuse',
      api_no: 613,
      code: 'Fw1',
      period: 'weekly',
      name: '资源的再利用',
      jpName: '資源の再利用',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [{ kind: 'any', key: 'any', count: 24, byAction: true }],
      prepare: [],
      resources: [],
      reward: '钢×100 / 运输桶×1',
      note: '按「废弃次数」而非件数计数！必须 1 件 1 件单独废弃（批量拆只算 1 次）',
    },
    {
      id: 'fw2_mg',
      api_no: 638,
      code: 'Fw2',
      period: 'weekly',
      name: '对空机枪量产',
      jpName: '対空機銃量産',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [{ kind: 'category', key: 'aa_gun', count: 6 }],
      prepare: [],
      resources: [],
      reward: '弹×100 / 铝×200 / 开发×2 / ★螺丝×1',
      note: '每周必做 1 螺丝，务必与 Fd8 / 季常机枪任务同勾',
    },
    {
      id: 'fw_conc_dev',
      api_no: null,
      code: 'Fw(周)',
      period: 'weekly',
      name: '装备开发力的集中整备',
      jpName: '装備開発力の集中整備',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [
        { kind: 'category', key: 'med_gun', count: 3 },
        { kind: 'category', key: 'sec_gun', count: 3 },
        { kind: 'specific', key: 'ドラム缶(輸送用)', label: '运输桶', category: 'drum', count: 1 },
      ],
      prepare: [],
      resources: [{ key: 'steel', label: '钢', amount: 2400 }],
      reward: '弹×200 / 桶×1 / 开发×7',
      note: '中口径主炮可与「工厂稼动(14cm×6)」及年常共享；缺开发资材时必做',
    },
    {
      id: 'fw_sustain',
      api_no: null,
      code: 'Fw(周)',
      period: 'weekly',
      name: '继战支援能力的整备',
      jpName: '継戦支援能力の整備',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [
        { kind: 'category', key: 'large_gun', count: 4 },
        { kind: 'category', key: 'recon', count: 2 },
        { kind: 'category', key: 'torpedo', count: 3 },
      ],
      prepare: [],
      resources: [{ key: 'steel', label: '钢', amount: 3600 }],
      reward: '弹×500 / 铝×150 / 桶×5',
      note: '大口径/水侦/鱼雷可与季常「新型舾装(大口径×10)」及年常共享',
    },
    {
      id: 'fm_f21_new',
      api_no: null,
      code: 'Fm(月)',
      period: 'monthly',
      name: '精锐「舰战」队的新编成',
      jpName: '精鋭「艦戦」隊の新編成',
      isConversion: true,
      secretaryGroup: 'houshou',
      secretaryLabel: '凤翔旗舰（装 >> 熟练零战21型，须提前解锁）',
      scraps: [
        { kind: 'specific', key: '零式艦戦21型', label: '零式舰战21型', category: 'fighter', count: 2 },
        { kind: 'specific', key: '九六式艦戦', label: '九六式舰战', category: 'fighter', count: 1 },
      ],
      prepare: [{ key: '零式艦戦21型', label: '零式舰战21型(>> 装在凤翔上，须解锁)', category: 'fighter', count: 1, onSecretary: true }],
      resources: [{ key: 'crew', label: '熟练搭乘员', amount: 1 }],
      reward: '铝×50 / 零战21型(熟练)×1（继承改修★）',
      note: '可与「主力舰上战斗机更新」「主力陆攻」「Fq4」共享零战21/九六舰战拆解！',
    },
    {
      id: 'fm_f52_conv',
      api_no: null,
      code: 'Fm(月)',
      period: 'monthly',
      name: '机种转换（零战21熟→52熟）',
      jpName: '機種転換',
      isConversion: true,
      secretaryGroup: 'cv_any',
      secretaryLabel: '任意空母旗舰（装 >> 熟练零战21型(熟练)，须提前解锁）',
      scraps: [{ kind: 'specific', key: '零式艦戦52型', label: '零式舰战52型', category: 'fighter', count: 2 }],
      prepare: [{ key: '零式艦戦21型(熟練)', label: '零战21型(熟练)(>> 装在空母上，须解锁)', category: 'fighter', count: 1, onSecretary: true }],
      resources: [],
      reward: '铝×50 / 零战52型(熟练)×1（继承改修★）',
      note: '先确认秘书舰第 1 格已解锁再拆零战52型；可同步计入舰战大类',
    },
    {
      id: 'fm_resupply',
      api_no: null,
      code: 'Fm(月)',
      period: 'monthly',
      name: '「洋上补给」物资的调达',
      jpName: '「洋上補給」物資の調達',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [{ kind: 'specific', key: '三式弾', label: '三式弹', category: 'type3_shell', count: 1 }],
      prepare: [
        { key: 'ドラム缶(輸送用)', label: '运输桶(须解锁)', category: 'drum', count: 2 },
        { key: '九一式徹甲弾', label: '九一式彻甲弹(须解锁)', category: 'ap_shell', count: 1 },
      ],
      resources: [
        { key: 'fuel', label: '油', amount: 750 },
        { key: 'ammo', label: '弹', amount: 750 },
      ],
      reward: '洋上补给×1',
      note: '注意 2 个运输桶与 1 个九一彻甲弹是「保留上交（勿拆！）」',
    },
    {
      id: 'fq_lbas',
      api_no: null,
      code: 'Fq(季)',
      period: 'quarterly',
      name: '主力「陆攻」的调达',
      jpName: '主力「陸攻」の調達',
      isConversion: true,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [{ kind: 'specific', key: '零式艦戦21型', label: '零式舰战21型', category: 'fighter', count: 2 }],
      prepare: [
        { key: '九六式陸攻', label: '九六式陆攻(须解锁)', category: 'lbas', count: 1 },
        { key: '九七式艦攻', label: '九七式舰攻(须解锁)', category: 'torp_bomber', count: 2 },
      ],
      resources: [],
      reward: '油×250 / 弹×250 / 开发×2 / 一式陆攻×1',
      note: '零战21型×2 可与「主力舰战更新」「月常新编成」「Fq4」共享；注意留好 2 架九七舰攻别顺手拆掉！',
    },
    {
      id: 'fq_new_rigging',
      api_no: null,
      code: 'Fq(季)',
      period: 'quarterly',
      name: '新型舾装的继续研究',
      jpName: '新型艤装の継続研究',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [{ kind: 'category', key: 'large_gun', count: 10 }],
      prepare: [],
      resources: [{ key: 'steel', label: '钢', amount: 18000 }],
      reward: '弹×600 / 选：勋章×1 或 新型炮熕×1',
      note: '拆 10 门大口径主炮（可同时吃掉周常继战支援的 4 门与年常 11 月的 5 门）；注意消耗 18000 钢',
    },
    {
      id: 'fq4_integ',
      api_no: 675,
      code: 'Fq4',
      period: 'quarterly',
      name: '运用装备的综合整备',
      jpName: '運用装備の統合整備',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [
        { kind: 'category', key: 'fighter', count: 6 },
        { kind: 'category', key: 'aa_gun', count: 4 },
      ],
      prepare: [],
      resources: [{ key: 'bauxite', label: '铝', amount: 800 }],
      reward: '油×200 / 开发×4 / 选：★螺丝×4 等',
      note: '高价值 4 螺丝！舰战×6 可被「主力舰战更新(九六×3+零战21×5)」直接全包，机枪×4 与 Fw2/Fd8 共享',
    },
    {
      id: 'fq_main_fighter',
      api_no: null,
      code: 'Fq(季)',
      period: 'quarterly',
      name: '主力舰上战斗机的更新',
      jpName: '主力艦上戦闘機の更新',
      isConversion: true,
      secretaryGroup: 'cv_any',
      secretaryLabel: '任意可装舰战秘书舰第 1、2 格各装零战52型（须提前解锁）',
      scraps: [
        { kind: 'specific', key: '九六式艦戦', label: '九六式舰战', category: 'fighter', count: 3 },
        { kind: 'specific', key: '零式艦戦21型', label: '零式舰战21型', category: 'fighter', count: 5 },
      ],
      prepare: [{ key: '零式艦戦52型', label: '零式舰战52型(第1/2格，须解锁)', category: 'fighter', count: 2, onSecretary: true }],
      resources: [{ key: 'bauxite', label: '铝', amount: 4000 }],
      reward: '弹×100 / 紫电改二×2 / 选：开发×8 或 新型航空×1',
      note: '拆完 3+5=8 架直接白吃 Fq4(6舰战)、航空战力强化(3舰战)、主力陆攻(2零战21) 与月常新编成！',
    },
    {
      id: 'fq_aa_expand',
      api_no: null,
      code: 'Fq(季)',
      period: 'quarterly',
      name: '对空兵装的整备扩充',
      jpName: '対空兵装の整備拡充',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [
        { kind: 'category', key: 'aa_gun', count: 4 },
        { kind: 'category', key: 'radar', count: 4 },
      ],
      prepare: [],
      resources: [{ key: 'bauxite', label: '铝', amount: 1500 }],
      reward: '弹×200 / 选：10cm高角×2或喷进炮×2 + 8cm×2或开发×6',
      note: '机枪×4 与 Fw2/Fd8/Fq4 共享；电探请拆 13号/22号/21号等无星量产多余件',
    },
    {
      id: 'fq_type_a_gun',
      api_no: null,
      code: 'Fq(季)',
      period: 'quarterly',
      name: '战时改修 A 型高角炮的量产',
      jpName: '戦時改修A型高角砲の量産',
      isConversion: true,
      secretaryGroup: 'special_dd',
      secretaryLabel: '特型驱逐(吹雪/绫波/晓级)第 1 格装 ★max 12.7cmA型改二（须解锁）',
      scraps: [
        { kind: 'specific', key: '10cm連装高角砲', label: '10cm连装高角炮', category: 'small_gun', count: 4 },
        { kind: 'specific', key: '94式高射装置', label: '94式高射装置', category: 'aadfd', count: 1 },
      ],
      prepare: [{ key: '12.7cm連装砲A型改二', label: '12.7cmA型改二(★max 第1格，须解锁)', category: 'small_gun', count: 1, onSecretary: true }],
      resources: [
        { key: 'dev', label: '开发资材', amount: 30 },
        { key: 'steel', label: '钢', amount: 900 },
        { key: 'gun_mat', label: '新型炮熕', amount: 1 },
      ],
      reward: '弹×200 / 12.7cmA型改三+高射×1',
      note: '10cm连装高角炮×4 自动计入小口径主炮（直接吃满 Fd7），但秘书舰与凤翔/空母互斥',
    },
    {
      id: 'fq_air_power',
      api_no: null,
      code: 'Fq(季)',
      period: 'quarterly',
      name: '航空战力的强化',
      jpName: '航空戦力の強化',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [
        { kind: 'category', key: 'fighter', count: 3 },
        { kind: 'category', key: 'dive_bomber', count: 3 },
        { kind: 'category', key: 'torp_bomber', count: 3 },
        { kind: 'category', key: 'recon', count: 3 },
      ],
      prepare: [],
      resources: [
        { key: 'crew', label: '熟练搭乘员', amount: 1 },
        { key: 'bauxite', label: '铝', amount: 1800 },
      ],
      reward: '油×100 / 弹×100 / 选：零战32熟 / 隼II / 瑞云631',
      note: '舰战与 Fq4/主力舰战更新共享，水侦与周常继战支援共享，舰爆/舰攻与年常(1月)共享',
    },
    {
      id: 'fq_next_op',
      api_no: null,
      code: 'Fq(季)',
      period: 'quarterly',
      name: '工厂稼动！次期作战准备！',
      jpName: '工廠稼働！次期作戦準備！',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [{ kind: 'specific', key: '14cm単装砲', label: '14cm单装炮', category: 'med_gun', count: 6 }],
      prepare: [
        { key: '35.6cm連装砲', label: '35.6cm连装炮(须解锁)', category: 'large_gun', count: 3 },
        { key: '九六式艦戦', label: '九六式舰战(须解锁)', category: 'fighter', count: 3 },
      ],
      resources: [{ key: 'coin', label: '家具币', amount: 6000 }],
      reward: '钢×600 / 铝×600 / 选：大发×1 等 + 喷进炮×2 等',
      note: '14cm单装炮×6 自动吃满周常/年常全部中口径主炮！注意 35.6cm×3 与九六舰战×3 是保留上交（勿先拆掉！）',
    },
    {
      id: 'fy_jan_air',
      api_no: null,
      code: 'Fy(1月)',
      period: 'yearly',
      month: 1,
      name: '航空战力的再编增强准备',
      jpName: '航空戦力の再編増強準備',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [
        { kind: 'category', key: 'dive_bomber', count: 4 },
        { kind: 'category', key: 'torp_bomber', count: 4 },
      ],
      prepare: [],
      resources: [
        { key: 'dev', label: '开发资材', amount: 20 },
        { key: 'bauxite', label: '铝', amount: 1600 },
      ],
      reward: '弹×400 / 选：一式陆攻二二型甲等 + 熟搭或★螺丝×4',
      note: '1 月年常；与季常「航空战力的强化」完美共享舰爆/舰攻',
    },
    {
      id: 'fy_sep_arms',
      api_no: null,
      code: 'Fy(9月)',
      period: 'yearly',
      month: 9,
      name: '新型兵装开发整备的强化',
      jpName: '新型兵装開発整備の強化',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [
        { kind: 'category', key: 'small_gun', count: 6 },
        { kind: 'category', key: 'med_gun', count: 5 },
        { kind: 'category', key: 'torpedo', count: 4 },
      ],
      prepare: [],
      resources: [{ key: 'steel', label: '钢', amount: 4000 }],
      reward: '选：★螺丝×5 / 新型兵装×2 / 开发×10',
      note: '9 月年常；小口径/中口径/鱼雷可与 Fd7、周常集中整备/继战支援共享',
    },
    {
      id: 'fy_oct_biplane',
      api_no: null,
      code: 'Fy(10月)',
      period: 'yearly',
      month: 10,
      name: '精锐复叶机飞行队的编成',
      jpName: '精鋭複葉機飛行隊の編成',
      isConversion: true,
      secretaryGroup: 'ark_royal',
      secretaryLabel: 'Ark Royal 第 1 格装 ★max Swordfish（须解锁）',
      scraps: [
        { kind: 'specific', key: 'Swordfish', label: 'Swordfish', category: 'torp_bomber', count: 1 },
        { kind: 'specific', key: 'Fulmar', label: 'Fulmar', category: 'fighter', count: 2 },
      ],
      prepare: [{ key: 'Swordfish', label: 'Swordfish(★max 第1格，须解锁)', category: 'torp_bomber', count: 1, onSecretary: true }],
      resources: [
        { key: 'crew', label: '熟练搭乘员', amount: 1 },
        { key: 'ammo', label: '弹', amount: 1500 },
        { key: 'bauxite', label: '铝', amount: 1500 },
      ],
      reward: 'Swordfish Mk.II(熟练)×1',
      note: '10 月年常；拆解前务必确认 Ark Royal 第 1 格与解锁状态',
    },
    {
      id: 'fy_nov_full',
      api_no: null,
      code: 'Fy(11月)',
      period: 'yearly',
      month: 11,
      name: '工厂全速稼动！开发新兵装！',
      jpName: '工廠フル稼働！新兵装を開発せよ！',
      isConversion: false,
      secretaryGroup: 'any',
      secretaryLabel: '',
      scraps: [
        { kind: 'category', key: 'small_gun', count: 5 },
        { kind: 'category', key: 'med_gun', count: 5 },
        { kind: 'category', key: 'large_gun', count: 5 },
        { kind: 'category', key: 'recon', count: 5 },
        { kind: 'category', key: 'torp_bomber', count: 5 },
      ],
      prepare: [],
      resources: [
        { key: 'fuel', label: '油', amount: 1500 },
        { key: 'steel', label: '钢', amount: 1500 },
        { key: 'bauxite', label: '铝', amount: 1500 },
      ],
      reward: '弹×880 / 选：新型炮熕/航空 + ★螺丝×5 等',
      note: '11 月年常；5 大类全可与日常/周常/季常同拆大省狗粮！',
    },
  ];

  // 其他非拆装备类周期任务叠吃速查
  const OTHER_OVERLAP_GROUPS = [
    {
      id: 'factory_daily_chain',
      title: '工厂日常流水线（开发 / 建造 / 解体）',
      tip: '按 Fd1(开发1) → Fd2(造1) → Fd3(开发3) → Fd4(造3) → Fd5(解体2，正好拆 Fd4 造出的狗粮) → Fd6(改修1) → Fd9(续改修1) 顺序做；Fd1 解锁后 Fd7(拆4小口径) 同步开启，可与 Fw1(24次) 一起拆。',
      questIds: [605, 606, 607, 608, 609, 619, 1166, 1167],
    },
    {
      id: 'modernization_pair',
      title: '近代化改修双吃（喂狗粮前先双勾）',
      tip: 'Gd1(日常成功2次) 与 Gw1(周常成功15次) 共享计数，每次喂狗粮前确保两个同时点亮；拆船前优先把火力/雷装/装甲狗粮喂掉。',
      questIds: [702, 703],
    },
    {
      id: 'expedition_stack',
      title: '远征一跑多吃（收远征前先勾！）',
      tip: '① Dd1(远征3回) 需先交完演习 Cd2 才解锁，建议先打演习再收远征；② 远征 5 同时推进 Dd1/Dd2 + Dw1 + Dm1(×4) + Dq1；③ 远征 4 同时推进 Dd1/Dd2 + Dw1 + Dq1 + Dq2；④ 远征 37/38(东急) 同时推进 Dd1/Dd2 + Dw1 + Dw2/Dw3。',
      questIds: [402, 403, 404, 410, 411, 424, 426, 428],
    },
  ];

  function normalizeTitle(str) {
    return String(str || '')
      .trim()
      .toLowerCase()
      .replace(/[\s　「」『』'"’‘“”・·!！?？]/g, '')
      .replace(/运用/g, '運用');
  }

  function resolveScrapQuestLiveStatus(sq, rawQuests, observedQuests) {
    const activeMap = (rawQuests && rawQuests.activeQuests) || {};
    const obsMap = observedQuests || {};
    const targetNorm = normalizeTitle(sq.jpName);

    const checkObj = (obj) => {
      if (!obj) return null;
      const st = Number(obj.api_state);
      if (obj._claimed === true || st === 3) return { status: 'completed', label: obj._claimed ? '已交' : '可领奖' };
      if (st === 2) return { status: 'active', label: '进行中' };
      if (st === 1) return { status: 'unlocked', label: '未接' };
      return null;
    };

    if (sq.api_no) {
      if (obsMap[sq.api_no] || obsMap[String(sq.api_no)]) {
        const res = checkObj(obsMap[sq.api_no] || obsMap[String(sq.api_no)]);
        if (res) return res;
      }
      const act = activeMap[sq.api_no] || activeMap[String(sq.api_no)];
      if (act && act.detail) {
        const res = checkObj(act.detail);
        if (res) return res;
      }
    }

    // 通过游戏原生 api_title 匹配（覆盖未写入固定 api_no 的任务）
    const obsValues = Object.values(obsMap);
    for (let i = 0; i < obsValues.length; i++) {
      const o = obsValues[i];
      if (o && o.api_title && normalizeTitle(o.api_title) === targetNorm) {
        const res = checkObj(o);
        if (res) return res;
      }
    }
    const actValues = Object.values(activeMap);
    for (let i = 0; i < actValues.length; i++) {
      const a = actValues[i];
      if (a && a.detail && a.detail.api_title && normalizeTitle(a.detail.api_title) === targetNorm) {
        const res = checkObj(a.detail);
        if (res) return res;
      }
    }

    return { status: 'unknown', label: '' };
  }

  function areSecretariesCompatible(g1, g2) {
    if (g1 === 'any' || g2 === 'any' || g1 === g2) return true;
    if ((g1 === 'houshou' && g2 === 'cv_any') || (g1 === 'cv_any' && g2 === 'houshou')) return true;
    if ((g1 === 'ark_royal' && g2 === 'cv_any') || (g1 === 'cv_any' && g2 === 'ark_royal')) return true;
    return false;
  }

  function getSecretaryGroupLabel(g) {
    if (g === 'houshou') return '凤翔';
    if (g === 'cv_any') return '任意空母/可装舰战舰';
    if (g === 'special_dd') return '特型驱逐';
    if (g === 'ark_royal') return 'Ark Royal';
    return '任意';
  }

  function scanWarehouseStock(portIndex) {
    const equips = (portIndex && portIndex.equips) || [];
    const byNameUnlocked = {};
    const byNameLocked = {};
    const byCatUnlocked = {};

    equips.forEach((eq) => {
      if (!eq || eq.isEquipped) return;
      if ((eq.level || 0) > 0) return; // 绝不把带星改修装备算进可拆狗粮
      const jp = String(eq.jpName || '').trim();
      const t2 = Number(eq.type2);
      if (eq.locked) {
        if (jp) byNameLocked[jp] = (byNameLocked[jp] || 0) + 1;
        return;
      }
      if (jp) byNameUnlocked[jp] = (byNameUnlocked[jp] || 0) + 1;
      Object.keys(SCRAP_CATEGORIES).forEach((ck) => {
        if (SCRAP_CATEGORIES[ck].type2List.includes(t2)) {
          byCatUnlocked[ck] = (byCatUnlocked[ck] || 0) + 1;
        }
      });
    });

    return { byNameUnlocked, byNameLocked, byCatUnlocked };
  }

  function getDefaultSelectedIds(rawQuests, observedQuests) {
    const liveActive = [];
    SCRAP_QUESTS.forEach((sq) => {
      const st = resolveScrapQuestLiveStatus(sq, rawQuests, observedQuests);
      if (st.status === 'active') liveActive.push(sq.id);
    });
    if (liveActive.length > 0) return liveActive;
    // 默认预选最常同时叠吃的 5 项（日/周机枪+小口径+Fw1 24次+Fq4），直观展示省料效果
    return ['fd7_dev', 'fd8_env', 'fw1_reuse', 'fw2_mg', 'fq4_integ'];
  }

  function getPresetSelectedIds(presetName) {
    if (presetName === 'daily_weekly') {
      return SCRAP_QUESTS.filter((q) => (q.period === 'daily' || q.period === 'weekly') && !q.isConversion).map((q) => q.id);
    }
    if (presetName === 'regular') {
      return SCRAP_QUESTS.filter((q) => ['daily', 'weekly', 'monthly', 'quarterly'].includes(q.period) && !q.isConversion).map((q) => q.id);
    }
    if (presetName === 'all') {
      return SCRAP_QUESTS.map((q) => q.id);
    }
    return [];
  }

  /**
   * 计算已勾选拆装备任务的最优合并废弃方案、节省数量、上交清单与冲突告警
   * extraQuests: 可选，来自在线任务同步的额外拆装任务（将置顶展示并自动去重）
   */
  function buildScrapPlan(selectedIds, portIndex, rawQuests, observedQuests, activeCapacity, extraQuests) {
    const selSet = new Set(Array.isArray(selectedIds) ? selectedIds : []);
    const cap = Number(activeCapacity) > 0 ? Number(activeCapacity) : 6;
    const stock = scanWarehouseStock(portIndex);

    const builtinIds = new Set(SCRAP_QUESTS.map((q) => q.id));
    const builtinApiNos = new Set(SCRAP_QUESTS.map((q) => q.api_no).filter(Boolean));
    const builtinJp = new Set(SCRAP_QUESTS.map((q) => normalizeTitle(q.jpName)).filter(Boolean));
    const dedupExtras = [];
    const seenExtraIds = new Set();
    (Array.isArray(extraQuests) ? extraQuests : []).forEach((eq) => {
      if (!eq || !eq.id || seenExtraIds.has(eq.id) || builtinIds.has(eq.id)) return;
      if (eq.api_no && builtinApiNos.has(Number(eq.api_no))) return;
      if (eq.jpName && builtinJp.has(normalizeTitle(eq.jpName))) return;
      seenExtraIds.add(eq.id);
      dedupExtras.push(eq);
    });
    const allScrapQuests = dedupExtras.length > 0 ? [...dedupExtras, ...SCRAP_QUESTS] : SCRAP_QUESTS;

    const questRows = allScrapQuests.map((sq) => {
      const live = resolveScrapQuestLiveStatus(sq, rawQuests, observedQuests);
      return {
        ...sq,
        selected: selSet.has(sq.id),
        liveStatus: live.status,
        liveLabel: live.label,
      };
    });

    const selectedQuests = questRows.filter((q) => q.selected);

    // 1. 汇总指定名称、装备大类、任意装备（废弃计数型 -> 同项取 max）
    const specificMap = {}; // jpName -> { key, label, category, maxCount, naiveSum, quests: [] }
    const categoryMap = {}; // catKey -> { key, maxCount, naiveSum, quests: [] }
    let anyMax = 0;
    let anyNaive = 0;
    const anyQuests = [];
    let hasByAction = false;

    // 2. 汇总保留上交装备与消耗资源（交任务扣除 -> 必须累加！）
    const prepareMap = {}; // jpName -> { key, label, category, totalCount, quests: [] }
    const resourceMap = {}; // key -> { key, label, totalAmount, quests: [] }

    selectedQuests.forEach((q) => {
      (q.scraps || []).forEach((s) => {
        if (s.kind === 'specific') {
          if (!specificMap[s.key]) {
            specificMap[s.key] = { key: s.key, label: s.label, category: s.category, maxCount: 0, naiveSum: 0, quests: [] };
          }
          const e = specificMap[s.key];
          if (s.count > e.maxCount) e.maxCount = s.count;
          e.naiveSum += s.count;
          e.quests.push(`${q.name}(${s.count})`);
        } else if (s.kind === 'category') {
          if (!categoryMap[s.key]) {
            categoryMap[s.key] = { key: s.key, maxCount: 0, naiveSum: 0, quests: [] };
          }
          const e = categoryMap[s.key];
          if (s.count > e.maxCount) e.maxCount = s.count;
          e.naiveSum += s.count;
          e.quests.push(`${q.name}(${s.count})`);
        } else if (s.kind === 'any') {
          if (s.count > anyMax) anyMax = s.count;
          anyNaive += s.count;
          if (s.byAction) hasByAction = true;
          anyQuests.push(`${q.name}(${s.count}${s.byAction ? '次' : ''})`);
        }
      });

      (q.prepare || []).forEach((p) => {
        if (!prepareMap[p.key]) {
          prepareMap[p.key] = { key: p.key, label: p.label, category: p.category, totalCount: 0, quests: [] };
        }
        prepareMap[p.key].totalCount += p.count;
        prepareMap[p.key].quests.push(`${q.name}(${p.count})`);
      });

      (q.resources || []).forEach((r) => {
        if (!resourceMap[r.key]) {
          resourceMap[r.key] = { key: r.key, label: r.label, totalAmount: 0, quests: [] };
        }
        resourceMap[r.key].totalAmount += r.amount;
        resourceMap[r.key].quests.push(`${q.name}(${r.amount})`);
      });
    });

    // 计算各装备大类已被「指定名称」覆盖的件数
    const coveredBySpecific = {};
    const specificPlan = Object.values(specificMap).map((e) => {
      if (e.category) {
        coveredBySpecific[e.category] = (coveredBySpecific[e.category] || 0) + e.maxCount;
      }
      const catMeta = SCRAP_CATEGORIES[e.category] || { label: '其他', groupLabel: '其他装备', recipe: '' };
      const unlocked = stock.byNameUnlocked[e.key] || 0;
      const locked = stock.byNameLocked[e.key] || 0;
      const keepNeed = prepareMap[e.key] ? prepareMap[e.key].totalCount : 0;
      const totalNeed = e.maxCount + keepNeed;
      return {
        ...e,
        count: e.maxCount,
        savedWithin: e.naiveSum - e.maxCount,
        categoryLabel: catMeta.label,
        groupLabel: catMeta.groupLabel,
        recipe: catMeta.recipe,
        stockUnlocked: unlocked,
        stockLocked: locked,
        keepNeed,
        totalNeed,
        shortfall: Math.max(0, totalNeed - unlocked),
      };
    });

    // 装备大类：取 max 后再扣除同大类指定名称已拆件数
    const categoryPlan = Object.keys(categoryMap).map((ck) => {
      const e = categoryMap[ck];
      const catMeta = SCRAP_CATEGORIES[ck] || { label: ck, groupLabel: '其他装备', recipe: '' };
      const covered = coveredBySpecific[ck] || 0;
      const extraCount = Math.max(0, e.maxCount - covered);
      const unlocked = stock.byCatUnlocked[ck] || 0;
      return {
        ...e,
        label: catMeta.label,
        groupLabel: catMeta.groupLabel,
        recipe: catMeta.recipe,
        coveredBySpecific: covered,
        count: extraCount,
        stockUnlocked: unlocked,
        shortfall: Math.max(0, e.maxCount - unlocked),
      };
    });

    const specificTotal = specificPlan.reduce((s, e) => s + e.count, 0);
    const categoryExtraTotal = categoryPlan.reduce((s, e) => s + e.count, 0);
    const typedTotal = specificTotal + categoryExtraTotal;
    const anyExtraCount = Math.max(0, anyMax - typedTotal);
    const optimalTotal = typedTotal + anyExtraCount;

    const naiveTotal =
      specificPlan.reduce((s, e) => s + e.naiveSum, 0) +
      categoryPlan.reduce((s, e) => s + e.naiveSum, 0) +
      anyNaive;
    const savedTotal = Math.max(0, naiveTotal - optimalTotal);

    const preparePlan = Object.values(prepareMap).map((p) => {
      const unlocked = stock.byNameUnlocked[p.key] || 0;
      const locked = stock.byNameLocked[p.key] || 0;
      return {
        ...p,
        stockUnlocked: unlocked,
        stockLocked: locked,
        shortfall: Math.max(0, p.totalCount - unlocked),
      };
    });

    const resourcePlan = Object.values(resourceMap);
    const totalPrepareCount = preparePlan.reduce((s, p) => s + p.totalCount, 0);

    // 检测警告：任务栏上限 / Fw1 按次单拆 / 秘书舰互斥 / 既拆又留
    const warnings = [];
    if (selectedQuests.length > cap) {
      warnings.push({
        level: 'warn',
        text: `已选 ${selectedQuests.length} 个任务，超过当前任务栏上限（${cap} 格），需分批勾选后再拆（优先勾需求最大、覆盖面最广的任务）。`,
      });
    }
    if (hasByAction) {
      warnings.push({
        level: 'info',
        text: `包含 [周常] 資源の再利用（24次）：必须「1 件 1 件单独废弃」（二期批量一次勾多件只算 1 次）！`,
      });
    }

    const secGroups = [];
    selectedQuests.forEach((q) => {
      if (q.secretaryGroup && q.secretaryGroup !== 'any' && !secGroups.includes(q.secretaryGroup)) {
        secGroups.push(q.secretaryGroup);
      }
    });
    for (let i = 0; i < secGroups.length; i++) {
      for (let j = i + 1; j < secGroups.length; j++) {
        if (!areSecretariesCompatible(secGroups[i], secGroups[j])) {
          warnings.push({
            level: 'danger',
            text: `秘书舰互斥：【${getSecretaryGroupLabel(secGroups[i])}】与【${getSecretaryGroupLabel(secGroups[j])}】无法同时担任旗舰，请分两批接取并拆解！`,
          });
        }
      }
    }

    const hasConversionSelected = selectedQuests.some((q) => q.isConversion && q.secretaryLabel);
    if (hasConversionSelected) {
      warnings.push({
        level: 'warn',
        text: `含机种转换/秘书舰任务：请先解锁秘书舰与所需装备、放好指定格位并接上任务，再拆 1 件次要装备确认进度上涨后再拆核心装备！`,
      });
    }

    const syncedSelected = selectedQuests.filter((q) => q.isSynced);
    if (syncedSelected.length > 0) {
      warnings.push({
        level: syncedSelected.some((q) => q.hasPrepare || q.isConversion) ? 'warn' : 'info',
        text: `含在线同步解析任务（${syncedSelected.map((q) => q.name).join('、')}）：废弃清单由说明文本保守提取，请先对照原任务说明核对秘书舰、装备槽格与保留上交件后再废弃！`,
      });
    }

    specificPlan.forEach((sp) => {
      if (sp.keepNeed > 0) {
        warnings.push({
          level: 'warn',
          text: `既要拆又要留：【${sp.label}】需拆 ${sp.count} 件 + 保留上交 ${sp.keepNeed} 件（共 ${sp.totalNeed} 件），切勿把上交件一并拆掉！`,
        });
      }
    });

    return {
      questRows,
      selectedCount: selectedQuests.length,
      activeCapacity: cap,
      specificPlan,
      categoryPlan,
      anyPlan: anyMax > 0 ? { maxCount: anyMax, coveredByTyped: Math.min(anyMax, typedTotal), extraCount: anyExtraCount, byAction: hasByAction, quests: anyQuests } : null,
      preparePlan,
      resourcePlan,
      totalPrepareCount,
      specificTotal,
      categoryExtraTotal,
      typedTotal,
      optimalTotal,
      naiveTotal,
      savedTotal,
      hasByAction,
      warnings,
      otherGroups: OTHER_OVERLAP_GROUPS,
    };
  }

  /**
   * 生成今日演习节奏提示（基于 Cd1 / Cd2 / Cw1 / Cm1 / Cm2 / Cq1~Cq4 实时状态）
   */
  function buildPvpRhythmGuide(questResolution) {
    const qMap = (questResolution && questResolution.questMapById) || {};
    const statusOf = (id) => (qMap[id] && qMap[id].status) || 'unknown';
    const steps = [];
    const cd1 = statusOf(303);
    const cd2 = statusOf(304);
    const cw1 = statusOf(302);
    const cm1 = statusOf(311);
    const dd1 = statusOf(402);

    if (cd1 !== 'completed') {
      const hookNow = ['Cd1(3场)'];
      if (cw1 !== 'completed' && cw1 !== 'locked') hookNow.push('Cw1(20胜)');
      if (cm1 !== 'completed' && cm1 !== 'locked') hookNow.push('Cm1(单日7胜)');
      steps.push(`① 第 1~3 场先勾：${hookNow.join(' + ')}（打满 3 场立刻领 Cd1，别连打到第 4 场！）`);
    } else if (cd2 !== 'completed') {
      const hookNow = ['Cd2(5胜)'];
      if (cw1 === 'active' || cw1 === 'unlocked') hookNow.push('Cw1');
      if (cm1 === 'active' || cm1 === 'unlocked') hookNow.push('Cm1(单日7胜)');
      if (statusOf(330) === 'active' || statusOf(330) === 'unlocked') hookNow.push('Cq1(空母4胜·打孔)');
      steps.push(`① Cd1 已清，现在务必勾上：${hookNow.join(' + ')}，再打满 5 胜（3+5=8 场，一天 10 场内可全清）。`);
    } else {
      steps.push('① 今日演习日常 Cd1/Cd2 已全清，剩余场次专攻周常 Cw1 / 月常 / 季常即可。');
    }

    if (cm1 === 'active' || cm1 === 'unlocked') {
      steps.push('② 月常 Cm1（单日 7 胜）在次日 02:00（北京时间 / 03:00 JST）重置，需早晚两轮合计打满 7 胜（且从勾选后才开始计数）。');
    }

    if (dd1 !== 'completed' && cd2 !== 'completed') {
      steps.push('③ 远征联动：Dd1（远征成功 3 回）在领完 Cd2 后才解锁，建议先留着归来的远征队，打完演习再收！');
    }

    const comboHints = [];
    if (statusOf(337) !== 'completed' && statusOf(342) !== 'completed') comboHints.push('Cq2(十八驱) + Cq4(小舰艇) 可同队双吃');
    if (statusOf(339) !== 'completed' && statusOf(342) !== 'completed') comboHints.push('Cq3(十九驱) + Cq4(小舰艇) 可同队双吃');
    if (statusOf(318) !== 'completed' && statusOf(342) !== 'completed') comboHints.push('Cm2(2CL) + Cq4(4DD/DE) 可用「2CL+4DD」同队双吃（打完旗舰带 2 个未锁饭团）');
    if (comboHints.length > 0) {
      steps.push(`④ 季/月常叠吃：${comboHints.join('；')}。`);
    }

    return {
      refreshNote: '演习每日 02:00 / 14:00（北京时间）各刷新 5 场，合计 10 场。',
      steps,
    };
  }

  return {
    PERIOD_META,
    SCRAP_CATEGORIES,
    SCRAP_QUESTS,
    OTHER_OVERLAP_GROUPS,
    normalizeTitle,
    getDefaultSelectedIds,
    getPresetSelectedIds,
    resolveScrapQuestLiveStatus,
    buildScrapPlan,
    buildPvpRhythmGuide,
  };
});
