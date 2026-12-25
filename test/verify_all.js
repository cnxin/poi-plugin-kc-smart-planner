/**
 * 自动化完整验证套件 (v1.1)
 * 校验范围：
 * 1. 全量周期任务图谱数据结构与前置引用合法性
 * 2. 游戏二期选船分页排序 (Lv顺 / 舰种Tab / 舰种顺 / NEW顺) 与装备穿戴/空闲仓库定位零误差
 * 3. 全部 22 套常规 NGA/Kcwiki 作业模板匹配、制空精算、先制反潜及远征避让
 * 4. 一队多吃批次生成、锁船互斥分离与漏勾防呆提醒校验
 * 5. 第 1 舰队实时 Diff 极速换装引擎（队内拖拽、防沟卸船、同款免拆、护渔卸爆雷、逐步消步归零）
 * 6. 镇守府秋刀鱼祭专项模块（真伪声呐识别、5套零爆雷渔场配装、防提前料理锁与换螺丝精算）
 * 7. 五大导航视图渲染树、Poi 宿主入口签名及离线 HTML 沙箱零报错验证
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const Module = require('module');

const pluginRoot = path.join(__dirname, '..');
const Constants = require(path.join(pluginRoot, 'core/constants'));
const QuestDB = require(path.join(pluginRoot, 'core/questDatabase'));
const MapTemplates = require(path.join(pluginRoot, 'core/mapTemplates'));
const Locator = require(path.join(pluginRoot, 'core/locatorEngine'));
const Loadout = require(path.join(pluginRoot, 'core/loadoutMatcher'));
const Planner = require(path.join(pluginRoot, 'core/plannerEngine'));
const Diff = require(path.join(pluginRoot, 'core/diffEngine'));
const Saury = require(path.join(pluginRoot, 'core/sauryModule'));
const EventTracker = require(path.join(pluginRoot, 'core/eventTracker'));
const Factory = require(path.join(pluginRoot, 'core/factoryCoordinator'));
const HighValueQuests = require(path.join(pluginRoot, 'core/highValueQuests'));
const ScrapAdvisor = require(path.join(pluginRoot, 'core/scrapAdvisor'));
const DeckBuilder = require(path.join(pluginRoot, 'core/deckBuilderImporter'));
const EOTracker = require(path.join(pluginRoot, 'core/eoTracker'));
const AkashiData = require(path.join(pluginRoot, 'core/akashiData'));
const AkashiRadar = require(path.join(pluginRoot, 'core/akashiRadar'));
const SenkaTracker = require(path.join(pluginRoot, 'core/senkaTracker'));
const QuestSync = require(path.join(pluginRoot, 'core/questSync'));
const AppView = require(path.join(pluginRoot, 'ui/AppView'));
const { MOCK_PORT_DATA } = require(path.join(pluginRoot, 'demo/mockPortData'));

console.log('=== [1/8] 校验全量周期任务数据库 ===');
assert(QuestDB.QUESTS.length >= 50, '常驻周期任务数量应不少于50项');
const seenQuestIds = new Set();
QuestDB.QUESTS.forEach((q) => {
  assert(!seenQuestIds.has(q.api_no), `重复的任务 api_no: ${q.api_no}`);
  seenQuestIds.add(q.api_no);
  assert(q.code && q.name && q.jpName, `任务 ${q.api_no} 缺少名称或代号`);
  assert(Constants.PERIOD_META[q.period], `任务 ${q.code} 周期非法: ${q.period}`);
  (q.prereqs || []).forEach((pid) => {
    assert(QuestDB.QUEST_BY_ID[pid], `任务 ${q.code}(${q.api_no}) 引用了不存在的前置 ${pid}`);
  });
});
console.log(`✓ 通过：共校验 ${QuestDB.QUESTS.length} 项日常/周常/月常/季常任务及前置链`);

console.log('=== [2/8] 校验二期选船页码排序与装备三维定位 ===');
const portIndex = Locator.buildPortIndex(MOCK_PORT_DATA);
assert.strictEqual(portIndex.totalShips, 57, '模拟镇守府应包含 57 艘舰娘（含明石改）');
assert(portIndex.totalEquips > 110, '模拟镇守府装备数量应大于 110 件');

const yamato = portIndex.ships.find((s) => s.zhName.includes('大和'));
assert(yamato, '应能找到大和改二');
assert.deepStrictEqual(yamato.positions.lv, { index: 1, page: 1, row: 1 });
assert.strictEqual(yamato.positions.tab_lv.page, 1);
assert.strictEqual(yamato.positions.tab_lv.row, 1);
assert.strictEqual(yamato.positions.tab_lv.tabLabel, '战舰');

const lv10 = portIndex.ships.find((s) => s.positions.lv.index === 10);
const lv11 = portIndex.ships.find((s) => s.positions.lv.index === 11);
assert.strictEqual(lv10.positions.lv.page, 1);
assert.strictEqual(lv10.positions.lv.row, 10);
assert.strictEqual(lv11.positions.lv.page, 2);
assert.strictEqual(lv11.positions.lv.row, 1);

const abukuma = portIndex.ships.find((s) => s.zhName.includes('阿武隈'));
assert.strictEqual(abukuma.onExpedition, true, '第2舰队阿武隈改二应被识别为远征锁死');
console.log('✓ 通过：舰娘分页边界（10艘/页）、舰种Tab页码与远征锁死状态完全准确');

console.log('=== [3/8] 校验全部 22 套常规作业模板匹配与远征避让 ===');
MapTemplates.TEMPLATES.forEach((tpl) => {
  const res = Loadout.matchTemplateToPort(tpl, portIndex, { sortMode: 'lv' });
  assert.strictEqual(res.slotResults.length, tpl.slots.length);

  const teamShipIds = new Set();
  const teamEquipIds = new Set();
  res.slotResults.forEach((sr) => {
    if (!sr.ship && tpl.allowMissingInMock) return;
    assert(sr.ship, `模板 ${tpl.id} 的槽位 ${sr.roleLabel} 应成功匹配到舰娘`);
    assert(!sr.ship.onExpedition, `模板 ${tpl.id} 不应选入正在远征锁死的舰娘 ${sr.ship.zhName}`);
    assert(!teamShipIds.has(sr.ship.rosterId), `模板 ${tpl.id} 出现了重复舰娘`);
    teamShipIds.add(sr.ship.rosterId);

    assert.strictEqual(
      sr.equips.length,
      sr.ship.slotNum,
      `模板 ${tpl.id} 中 ${sr.ship.zhName} (${sr.ship.slotNum}格) 必须给满全部 ${sr.ship.slotNum} 格推荐，实际给了 ${sr.equips.length} 格`
    );

    sr.equips.forEach((er, slotZeroIdx) => {
      assert(er.equip, `模板 ${tpl.id} 中 ${sr.ship.zhName} 的第${slotZeroIdx + 1}格(${er.roleLabel}) 应匹配到装备`);
      assert(!er.equip.onExpedition, `模板 ${tpl.id} 不应选入远征锁死装备 ${er.equip.zhName}`);
      assert(
        Loadout.canShipEquipItem(sr.ship, er.equip, portIndex, { slotZeroIdx, isExSlot: false }),
        `模板 ${tpl.id} 中 ${sr.ship.zhName}(stype=${sr.ship.stype}) 第${slotZeroIdx + 1}格非法分配了 ${er.equip.zhName}(type2=${er.equip.type2})`
      );
      if (sr.ship.stype === 1) {
        assert.notStrictEqual(er.equip.type2, 13, `海防舰 ${sr.ship.zhName} 严禁分配大型电探 ${er.equip.zhName}`);
      }
      assert(!teamEquipIds.has(er.equip.rosterId), `模板 ${tpl.id} 出现了同一件装备实例重复分配`);
      teamEquipIds.add(er.equip.rosterId);
    });

    if (sr.exEquip && sr.exEquip.equip) {
      assert(
        Loadout.canShipEquipItem(sr.ship, sr.exEquip.equip, portIndex, { slotZeroIdx: -1, isExSlot: true }),
        `模板 ${tpl.id} 中 ${sr.ship.zhName} 打孔格非法分配了 ${sr.exEquip.equip.zhName}`
      );
    }
  });

  if (tpl.targetAirPower > 0) {
    assert(
      res.totalAirPower >= tpl.targetAirPower,
      `模板 ${tpl.id} 制空值(${res.totalAirPower})未达到目标线(${tpl.targetAirPower})`
    );
  }
});
console.log('✓ 通过：全部 22 套常规模板制空全达标、任务锁船命中且完美避开远征队');

// 额外回归校验：全队彩云不重复、无单涡轮/单锅炉、4格矢矧补双炮与反潜三件套、护卫轻母先制反潜分母 65、多吃任务不误挂
['3-3_ALFONCINO_NORTH', '4-5_HARBOUR_ASSAULT', '5-5_SOUTH_SUB_OR_BB', 'PVP_CARRIER_CQ1'].forEach((tid) => {
  const m = Loadout.matchTemplateToPort(MapTemplates.TEMPLATE_BY_ID[tid], portIndex);
  const saiunCnt = m.slotResults.reduce(
    (acc, sr) => acc + sr.equips.filter((e) => e.equip && (e.equip.zhName.includes('彩云') || e.equip.jpName.includes('彩雲'))).length,
    0
  );
  assert(saiunCnt <= 1, `模板 ${tid} 不得给全队重复塞入多架彩云（实际 ${saiunCnt}）`);
});
const m32 = Loadout.matchTemplateToPort(MapTemplates.TEMPLATE_BY_ID['3-2_KIS_HIGH_SPEED_PLUS'], portIndex);
assert.strictEqual(m32.warnings.length, 0, '3-2 默认常规高速模板不应出现单装涡轮/锅炉警告');
const m71 = Loadout.matchTemplateToPort(MapTemplates.TEMPLATE_BY_ID['7-1_BRUNEI_RANKING'], portIndex);
const yahagi71 = m71.slotResults[0];
assert(yahagi71.equips.some((e) => e.equip && e.equip.zhName.includes('爆雷') && !e.equip.zhName.includes('投射')), '7-1 4格矢矧应补爆雷凑三件套而非双声呐');
const m14 = Loadout.matchTemplateToPort(MapTemplates.TEMPLATE_BY_ID['1-4_TORP_SQUAD'], portIndex);
assert.strictEqual(m14.slotResults[0].equips.filter((e) => e.equip && e.equip.type2 === 2).length, 2, '1-4 4格矢矧应补齐 2 门中口径主炮');
const m74 = Loadout.matchTemplateToPort(MapTemplates.TEMPLATE_BY_ID['7-4_SHONAN_CONVOY'], portIndex);
assert.strictEqual(m74.slotResults[0].oaswStatus.threshold, 65, '7-4 护卫轻母神鹰先制反潜阈值应显示为 65');
assert.strictEqual(m74.slotResults[0].oaswStatus.ok, true, '7-4 神鹰改二携带高对潜舰攻应达标先制反潜');
assert(!MapTemplates.TEMPLATE_BY_ID['3-5_LIGHT_SOUTH'].compatibleQuests.includes(854), '3-5 不得包含 854(Bq2)');
assert(!MapTemplates.TEMPLATE_BY_ID['7-5_FAST_CRUISER'].compatibleQuests.includes(894), '7-5 不得包含 894(Bq9)');
assert(!MapTemplates.TEMPLATE_BY_ID['5-4_BQ13_6DESDIV'].compatibleQuests.includes(854), '5-4 不得包含仅 6-4 生效的 854(Bq2)');
assert(!Saury.SAURY_TEMPLATE_BY_ID['SAURY_3-3_NORTH'].compatibleQuests.includes(404), '秋刀鱼 3-3 不得包含远征任务 404(Dw1)');

// 校验 NGA 梦美 v3.0 攻略直达链接表（全 37 图 + 总览）与索敌/制空修正
const yumemiMaps = MapTemplates.YUMEMI_GUIDE && MapTemplates.YUMEMI_GUIDE.maps;
assert.strictEqual(Object.keys(yumemiMaps).length, 37, '梦美 v3.0 索引应收录 1-1 至 7-5 全部 37 张常规图');
Object.keys(yumemiMaps).forEach((code) => {
  assert(/^https:\/\/bbs\.nga\.cn\/read\.php\?pid=\d+$/.test(yumemiMaps[code].url), `${code} 梦美链接格式异常`);
});
assert.strictEqual(MapTemplates.getYumemiGuideUrl('1-1'), 'https://bbs.nga.cn/read.php?pid=454451942');
assert.strictEqual(MapTemplates.getYumemiGuideUrl('3-2'), 'https://bbs.nga.cn/read.php?pid=454453344');
assert.strictEqual(MapTemplates.getYumemiGuideUrl('5-6'), 'https://bbs.nga.cn/read.php?pid=454454958');
assert.strictEqual(MapTemplates.getYumemiGuideUrl('7-5'), 'https://bbs.nga.cn/read.php?pid=454456331');
assert.strictEqual(MapTemplates.getYumemiGuideUrl('PVP'), 'https://bbs.nga.cn/read.php?pid=454450797');
assert(MapTemplates.TEMPLATE_BY_ID['2-5_BM1_FIFTH'].losReq.includes('49'), '2-5 上路索敌应修正为 49');
assert(MapTemplates.TEMPLATE_BY_ID['5-4_BQ6_31DIV'].losReq.includes('60'), '5-4 上路索敌应修正为 60');
assert(MapTemplates.TEMPLATE_BY_ID['5-5_SOUTH_SUB_OR_BB'].losReq.includes('系数2'), '5-5 索敌系数应修正为 2');

// 校验工厂拆装备合并统筹（21项任务、三级包含去重、Fw1按次提示、秘书舰互斥、既拆又留、title自动匹配）
assert.strictEqual(Factory.SCRAP_QUESTS.length, 21, '应完整收录梦美 3 楼全部 21 项周期拆装任务');
const fcDefault = Factory.buildScrapPlan(['fd7_dev', 'fd8_env', 'fw1_reuse', 'fw2_mg', 'fq4_integ'], portIndex, {}, {}, 6);
assert.strictEqual(fcDefault.naiveTotal, 4 + 3 + 24 + 6 + 6 + 4, '原分开拆总计应为 47 件');
assert.strictEqual(fcDefault.optimalTotal, 24, '合并后（小口径4+机枪6+舰战6=16，再补8件任意凑24次）应只需 24 件');
assert.strictEqual(fcDefault.savedTotal, 23, '应直接省下 23 件装备');
assert.strictEqual(fcDefault.anyPlan.extraCount, 8);
assert(fcDefault.warnings.some((w) => w.text.includes('1 件 1 件')), '含 Fw1 时必须提示逐件单拆');

// 校验指定名称 ⊂ 装备大类 自动覆盖（14cm×6 覆盖中口径×3+×5；九六×3+零战21×5 覆盖舰战×6 与 零战21×2）
const fcHier = Factory.buildScrapPlan(
  ['fq_next_op', 'fw_conc_dev', 'fy_sep_arms', 'fq_main_fighter', 'fq_lbas', 'fq4_integ', 'fq_type_a_gun'],
  portIndex,
  {},
  {},
  6
);
const medCat = fcHier.categoryPlan.find((c) => c.key === 'med_gun');
assert.strictEqual(medCat.count, 0, '14cm单装炮×6 应完全覆盖中口径主炮(max 5)');
const ftrCat = fcHier.categoryPlan.find((c) => c.key === 'fighter');
assert.strictEqual(ftrCat.count, 0, '九六×3 + 零战21×5 = 8 应完全覆盖舰战(max 6)');
const smCat = fcHier.categoryPlan.find((c) => c.key === 'small_gun');
assert.strictEqual(smCat.count, 2, '10cm高角×4 应抵扣小口径主炮(max 6)，仅需再拆 2 门');
const f96 = fcHier.specificPlan.find((s) => s.key === '九六式艦戦');
assert.strictEqual(f96.count, 3);
assert.strictEqual(f96.keepNeed, 3, '应识别出九六式舰战同时需保留上交 3 架');
assert(fcHier.warnings.some((w) => w.level === 'danger' && w.text.includes('秘书舰互斥')), '空母与特型驱逐秘书舰互斥必须标红警告');
assert(fcHier.warnings.some((w) => w.text.includes('既要拆又要留')), '既拆又留九六式舰战必须警告');
assert(fcHier.warnings.some((w) => w.text.includes('超过当前任务栏上限')), '选中 7 > 6 时必须提示任务栏上限');

// 校验无 api_no 任务通过 api_title 自动匹配
const liveByTitle = Factory.resolveScrapQuestLiveStatus(
  Factory.SCRAP_QUESTS.find((q) => q.id === 'fq_next_op'),
  {},
  { 9999: { api_no: 9999, api_title: '工廠稼働！次期作戦準備！', api_state: 2 } }
);
assert.strictEqual(liveByTitle.status, 'active', '未填 api_no 的拆装任务应能按 api_title 识别为进行中');

// 校验演习统筹节奏与新增演习模板
const pvpGuide = Factory.buildPvpRhythmGuide({ questMapById: { 303: { status: 'unlocked' }, 304: { status: 'locked' }, 302: { status: 'active' }, 311: { status: 'unlocked' }, 402: { status: 'locked' } } });
assert(pvpGuide.steps.length >= 2 && pvpGuide.steps[0].includes('Cd1'), '未完成 Cd1 时应优先提示先勾 Cd1');
assert(MapTemplates.TEMPLATE_BY_ID['PVP_19DIV_CQ3_CQ4'] && MapTemplates.TEMPLATE_BY_ID['PVP_CM2_CQ4_CL'] && MapTemplates.TEMPLATE_BY_ID['PVP_DAILY_GENERAL']);

console.log('=== [4/8] 校验第 1 舰队实时 Diff 极速换装引擎与逐步消步 ===');
// 4.1 校验 4 船海图 (1-5) 对当前 6 船第1舰队自动发出 2 条“防沟必卸”步骤 (#6 和 #5)
const tpl15 = MapTemplates.TEMPLATE_BY_ID['1-5_ASW_CORE'];
const matched15 = Loadout.matchTemplateToPort(tpl15, portIndex);
const diff15 = Diff.buildFleetDiffSteps(matched15, portIndex);
const extraRemoveSteps = diff15.pendingShipSteps.filter((s) => s.actionKind === 'remove_extra_ship');
assert.strictEqual(extraRemoveSteps.length, 2, '1-5(4船模板)面对6船第1舰队时必须提示卸下#6和#5两艘多余舰');

// 4.2 校验执行全部模拟步骤后，全部 22 套常规模板的差集必须 100% 归零 (isFleetMatched === true)
MapTemplates.TEMPLATES.forEach((tpl) => {
  if (tpl.allowMissingInMock) return;
  const afterData = Diff.applyAllDiffStepsToPortData(MOCK_PORT_DATA, tpl, {
    sortMode: 'lv',
    LoadoutModule: Loadout,
  });
  const afterIdx = Locator.buildPortIndex(afterData);
  const afterMatched = Loadout.matchTemplateToPort(tpl, afterIdx);
  const afterDiff = Diff.buildFleetDiffSteps(afterMatched, afterIdx);
  assert.strictEqual(afterDiff.isFleetMatched, true, `模板 ${tpl.id} 执行完Diff步骤后应 100% 就绪`);
  assert.strictEqual(afterDiff.totalPendingCount, 0, `模板 ${tpl.id} 执行完后待办步数应为 0`);
  assert.strictEqual(afterDiff.progressPercent, 100, `模板 ${tpl.id} 进度百分比应为 100%`);
});

// 4.3 校验第1舰队内两船位置颠倒时，只生成 1 条队内拖拽互换步骤
const tpl21 = MapTemplates.TEMPLATE_BY_ID['2-1_GUARD_MULTI'];
const aligned21Data = Diff.applyAllDiffStepsToPortData(MOCK_PORT_DATA, tpl21, { LoadoutModule: Loadout });
const swappedF1 = aligned21Data.fleets.map((f, idx) =>
  idx === 0 ? { ...f, api_ship: [f.api_ship[1], f.api_ship[0], ...f.api_ship.slice(2)] } : f
);
const swappedIdx = Locator.buildPortIndex({ ...aligned21Data, fleets: swappedF1 });
const swappedMatch = Loadout.matchTemplateToPort(tpl21, swappedIdx);
const swappedDiff = Diff.buildFleetDiffSteps(swappedMatch, swappedIdx);
assert.strictEqual(swappedDiff.pendingShipSteps.length, 1, '第1舰队#1与#2位置互换应仅需 1 次拖拽操作');
assert.strictEqual(swappedDiff.pendingShipSteps[0].actionKind, 'drag_fleet1');
console.log('✓ 通过：实时 Diff 引擎的防沟卸船、队内拖拽合并与一键消步归零验证完全通过');

console.log('=== [5/8] 校验镇守府秋刀鱼祭模块（真伪渔具识别 & 5套零爆雷渔场配装） ===');
const audit = Saury.auditPortSauryGear(portIndex, 'lv');
assert(audit.counts.searchlight >= 3, '应准确盘点出探照灯与96式150cm大型探照灯');
assert(audit.counts.activeSonar >= 6, '应准确盘点出三式水中探信仪与三式改');
assert(audit.counts.passiveSonarTrap >= 5, '应准确把四式水中听音机归类为无效水听陷阱');
assert(audit.counts.lookout >= 4, '应准确盘点出水雷战队熟练见张员');
assert(audit.counts.aircraft >= 8, '应准确盘点出Swordfish/瑞云/双座水侦/カ号');

Saury.SAURY_TEMPLATES.forEach((stpl) => {
  const sMatch = Loadout.matchTemplateToPort(stpl, portIndex, { sortMode: 'lv' });
  const sEval = Saury.evaluateMatchedSauryFleet(sMatch);
  assert.strictEqual(sEval.depthChargeCount, 0, `秋刀鱼模板 ${stpl.id} 必须严格实现 0 爆雷护渔`);
  assert.strictEqual(sEval.passiveSonarCount, 0, `秋刀鱼模板 ${stpl.id} 在三式探信仪充足时不应误装四式被动水听`);
  assert(sEval.totalEffective >= 5, `秋刀鱼模板 ${stpl.id} 应配出至少 5 件有效渔具 (实际 ${sEval.totalEffective})`);
  if (stpl.targetAirPower > 0) {
    assert(sMatch.totalAirPower >= stpl.targetAirPower, `秋刀鱼模板 ${stpl.id} 制空(${sMatch.totalAirPower})需达标`);
  }

  // 严格校验秋刀鱼全模板：每艘船满格推荐 + 严禁海防/常规驱逐配出 32号大型电探
  sMatch.slotResults.forEach((sr) => {
    assert(sr.ship, `秋刀鱼模板 ${stpl.id} 槽位#${sr.slotNumber} 应匹配到舰娘`);
    assert.strictEqual(
      sr.equips.length,
      sr.ship.slotNum,
      `秋刀鱼模板 ${stpl.id} 中 ${sr.ship.zhName} (${sr.ship.slotNum}格) 必须给满全部 ${sr.ship.slotNum} 格推荐`
    );
    sr.equips.forEach((er, slotZeroIdx) => {
      assert(er.equip, `秋刀鱼模板 ${stpl.id} 中 ${sr.ship.zhName} 第${slotZeroIdx + 1}格应配出有效装备`);
      assert(
        Loadout.canShipEquipItem(sr.ship, er.equip, portIndex, { slotZeroIdx, isExSlot: false }),
        `秋刀鱼模板 ${stpl.id} 中 ${sr.ship.zhName} 非法装备了 ${er.equip.zhName}`
      );
      if (sr.ship.stype === 1) {
        assert.notStrictEqual(er.equip.type2, 13, `海防舰 ${sr.ship.zhName} 严禁配出 32号大型电探`);
      }
    });
  });

  // 针对用户反馈场景专项断言：1-5 秋刀鱼模板中 对马 绝不装 32电探，神鹰改二 必须满 4 格装备！
  if (stpl.id === 'SAURY_1-5_PURE_DE') {
    const shinyouSlot = sMatch.slotResults.find((sr) => sr.ship && sr.ship.jpName.includes('神鷹'));
    assert(shinyouSlot, '1-5 秋刀鱼模板 4号位应优先选入护卫轻母 神鹰改二');
    assert.strictEqual(shinyouSlot.equips.length, 4, '神鹰改二有 4 格，必须完整给出 4 格装备推荐');
    const tsushimaSlot = sMatch.slotResults.find((sr) => sr.ship && sr.ship.zhName.includes('对马'));
    assert(tsushimaSlot, '1-5 秋刀鱼模板应选入海防舰 对马');
    tsushimaSlot.equips.forEach((er) => {
      assert(!er.equip.jpName.includes('32号'), '对马是海防舰，绝不允许推荐 32号电探');
    });
  }

  // 验证秋刀鱼模板在 Diff 引擎下同样可 100% 逐步配齐归零
  const sAfter = Diff.applyAllDiffStepsToPortData(MOCK_PORT_DATA, stpl, { LoadoutModule: Loadout });
  const sAfterIdx = Locator.buildPortIndex(sAfter);
  const sAfterDiff = Diff.buildFleetDiffSteps(Loadout.matchTemplateToPort(stpl, sAfterIdx), sAfterIdx);
  assert.strictEqual(sAfterDiff.isFleetMatched, true, `秋刀鱼模板 ${stpl.id} Diff 消步后应 100% 就绪`);
});

// 验证 Poi 实机官方 $shipTypes + $equipShip 二期结构精确判定
const mockLiveIndex = {
  mstShipTypes: {
    1: { api_id: 1, api_equip_type: { 1: 1, 12: 1, 13: 0, 14: 1 } },
    2: { api_id: 2, api_equip_type: { 1: 1, 5: 1, 12: 1, 13: 0 } },
  },
  mstEquipShip: {
    470: { api_equip_type: { 1: null, 5: null, 12: null, 13: [142] } }, // 如特定改二仅允许指定 masterId 大型电探
  },
};
const fakeDeShip = { masterId: 534, stype: 1, jpName: '対馬改', zhName: '对马改' };
const fakeKasumiB = { masterId: 470, stype: 2, jpName: '霞改二乙', zhName: '霞改二乙' };
const eqRadar32 = { masterId: 31, type2: 13, jpName: '32号対水上電探', zhName: '32号对水上电探' };
const eqRadar15m = { masterId: 142, type2: 13, jpName: '15m二重測距儀', zhName: '15m二重测距仪' };
assert.strictEqual(Loadout.canShipEquipItem(fakeDeShip, eqRadar32, mockLiveIndex), false, '实机 $shipTypes 应拦截海防装32电探');
assert.strictEqual(Loadout.canShipEquipItem(fakeKasumiB, eqRadar32, mockLiveIndex), false, '$equipShip 细分白名单应拦截不在列表内的32电探');
assert.strictEqual(Loadout.canShipEquipItem(fakeKasumiB, eqRadar15m, mockLiveIndex), true, '$equipShip 细分白名单应放行列表内特定装备');

// 验证料理精算器：未完成任务锁死 vs 已完成任务换螺丝计算
const lockedCook = Saury.calcSauryCookingPlan(23, false);
assert.strictEqual(lockedCook.lockedWarning, true, '任务未全清时必须触发防误吃锁定警告');
const unlockedCook = Saury.calcSauryCookingPlan(23, true);
assert.strictEqual(unlockedCook.lockedWarning, false);
assert.strictEqual(unlockedCook.recommendedCombo.kabayaki, 1); // 23 - 7 = 16
assert.strictEqual(unlockedCook.recommendedCombo.shioyaki, 3); // 16 // 5 = 3 份盐烧(+3螺丝), 余1条
assert.strictEqual(unlockedCook.recommendedCombo.screwsGained, 3);
console.log('✓ 通过：秋刀鱼真伪声呐识别、5套零爆雷渔场模板、Diff消步及料理换螺丝精算全部准确');

console.log('=== [6/8] 校验一队多吃统筹与防漏勾提醒 ===');
const questRes = Planner.resolveQuestStates(
  MOCK_PORT_DATA.quests,
  MOCK_PORT_DATA.observedQuests,
  {},
  { daily: true, weekly: true, monthly: true, quarterly: true }
);
const planRes = Planner.buildSmartBatches(questRes, portIndex);
assert(planRes.batches.length >= 15, '全周期统筹应生成充足的可执行批次');
assert(planRes.alerts.length >= 1, '存在漏勾枢纽任务时必须生成防呆提醒');
console.log(`✓ 通过：共生成 ${planRes.batches.length} 个零冲突多吃批次`);

console.log('=== [7/10] 校验「年常 / 高价值单次任务」变现雷达 (Feature 4) ===');
assert.strictEqual(HighValueQuests.getCanonicalBaseJp('大潮改二'), '大潮', '基础舰名还原不得将大潮误判为潮');
assert.strictEqual(HighValueQuests.getCanonicalBaseJp('大和改二重'), '大和');
assert.strictEqual(HighValueQuests.getCanonicalBaseJp('Fletcher Mk.II'), 'Fletcher');
assert.strictEqual(HighValueQuests.getCanonicalBaseJp('Gotland andra'), 'Gotland');

const hvRes = HighValueQuests.evaluateHighValueQuests(
  portIndex,
  MOCK_PORT_DATA.quests,
  MOCK_PORT_DATA.observedQuests,
  {},
  'lv'
);
assert(hvRes.items.length >= 30, '应收录不少于 30 项高价值大奖与年常任务');
assert(hvRes.counts.ready >= 10, '模拟母港应识别出多项船已齐可立即变现的大奖任务');
assert(hvRes.counts.readyCatapults >= 3, '模拟母港应识别出多项可立即拿甲板弹射器的任务');

const qB154 = hvRes.items.find((x) => x.api_no === 926);
assert.strictEqual(qB154.readiness, 'ready', 'B154(赤城改二+加贺改二)应处于船已齐就绪态');
assert.strictEqual(qB154.matchedShips.length, 2);

const qB117 = hvRes.items.find((x) => x.api_no === 884);
assert.strictEqual(qB117.readiness, 'ready', 'B117(甲型驱逐突入)应处于船已齐就绪态且不重复选船');
assert.strictEqual(new Set(qB117.matchedShips.map((s) => s.rosterId)).size, 3);

const qC76 = hvRes.items.find((x) => x.api_no === 366);
assert.strictEqual(qC76.readiness, 'almost', 'C76(已有时雨改二但未改三，其余DD齐全)应精准识别为差改造(almost)');
assert(qC76.gapSummary.includes('时雨'), '差改造提示应明确指出已有本体舰娘');

const qB212 = hvRes.items.find((x) => x.api_no === 1010);
assert.strictEqual(qB212.readiness, 'almost', 'B212(已有秋月改Lv.99但未改二)应精准识别为差改造(almost)');

const qB150 = hvRes.items.find((x) => x.api_no === 922);
assert.strictEqual(qB150.readiness, 'missing', 'B150(差Fletcher改造且缺3艘盟军舰)应识别为缺指定舰并同时保留改造提示');
assert(qB150.gapSummary.includes('弗莱彻') && qB150.gapSummary.includes('美/英/澳/荷'), '应同时汇总缺船与差改造详情');

const qB182 = hvRes.items.find((x) => x.api_no === 977);
assert.strictEqual(qB182.readiness, 'missing', 'B182(有大和改二但缺武藏)应识别为缺指定舰(missing)');

const hvAfterDone = HighValueQuests.evaluateHighValueQuests(
  portIndex,
  MOCK_PORT_DATA.quests,
  { ...MOCK_PORT_DATA.observedQuests, 926: { api_no: 926, api_state: 3 } },
  {},
  'lv'
);
assert.strictEqual(hvAfterDone.counts.ready, hvRes.counts.ready - 1, '已完成任务应自动从可打计数中剔除');
console.log(`✓ 通过：大奖雷达精准区分「船已齐(${hvRes.counts.ready}) / 差改造(${hvRes.counts.almost}) / 缺舰(${hvRes.counts.missing})」`);

console.log('=== [8/10] 校验装备爆仓「安全断舍离」清仓引擎 (Feature 5) ===');
// 注入一件 ★+1 的 12cm単装砲，验证绝对不会误拆任何带星装备
const testRawWithStarFodder = {
  ...MOCK_PORT_DATA,
  equips: {
    ...MOCK_PORT_DATA.equips,
    99991: { api_id: 99991, api_slotitem_id: 47, api_level: 1, api_alv: 0, api_locked: 0 },
  },
};
const starTestIdx = Locator.buildPortIndex(testRawWithStarFodder);
const scrapAll = ScrapAdvisor.analyzeSafeScrap(starTestIdx, { onlyUnlocked: false });
const scrapUn = ScrapAdvisor.analyzeSafeScrap(starTestIdx, { onlyUnlocked: true });

assert(scrapAll.totalSlotsFreed >= 20, `模拟仓库应识别出可安全释放的冗余槽位 (实际 ${scrapAll.totalSlotsFreed})`);
assert(!scrapAll.recommendations.some((r) => r.targetRosterIds.includes(99991)), '绝对禁止将 ★+1 及以上装备列入清仓建议');
scrapAll.recommendations.forEach((rec) => {
  assert(!['大発動艇', 'ドラム缶(輸送用)', '13号対空電探改', '三式水中探信儀'].includes(rec.jpName), '紧缺改修素材与功能装严禁列入清仓');
  rec.targetRosterIds.forEach((rid) => {
    const eq = starTestIdx.equipById[rid];
    assert.strictEqual(eq.isEquipped, false, '严禁建议拆解穿戴中装备');
    assert.strictEqual(eq.level, 0, '严禁建议拆解带改修星级装备');
  });
  assert(rec.whereGroupText && rec.whereGroupText.includes('页'), '应生成精确到页码行号的廃棄筛选定位');
});

const rec127 = scrapAll.recommendations.find((r) => r.jpName === '12.7cm連装砲');
assert.strictEqual(rec127.scrapCount, 5, '12.7cm连装炮(13空闲/留8)应建议拆5件');
assert.strictEqual(rec127.scrapUnlockedCount, 5, '应优先拆解未上锁件');
assert.strictEqual(rec127.scrapLockedCount, 0);

const rec356All = scrapAll.recommendations.find((r) => r.jpName === '35.6cm連装砲');
const rec356Un = scrapUn.recommendations.find((r) => r.jpName === '35.6cm連装砲');
assert.strictEqual(rec356All.scrapCount, 3, '35.6cm连装炮(7锁+2未锁/留6)全冗余应为3件');
assert.strictEqual(rec356Un.scrapCount, 2, '仅看未锁直拆模式下应只列出2件未锁溢出件');
console.log(`✓ 通过：安全断舍离零误伤校验通过，可腾出 ${scrapAll.totalSlotsFreed} 个装备位并精准给出廃棄页码`);

console.log('=== [9/13] 校验制空权模拟器 DeckBuilder 导码解析与 Diff 消步 ===');
DeckBuilder.SAMPLE_DECK_CODES.forEach((smp) => {
  const parsed = DeckBuilder.parseDeckBuilderInput(smp.code);
  assert.strictEqual(parsed.fleets.length, 1);
  assert.strictEqual(parsed.fleets[0].ships.length, 6);

  const customTpl = DeckBuilder.buildCustomTemplateFromDeck(parsed, 'f1', smp.title, true);
  const matchedDeck = Loadout.matchTemplateToPort(customTpl, portIndex, { sortMode: 'lv' });
  assert.strictEqual(matchedDeck.slotResults.length, 6);
  matchedDeck.slotResults.forEach((sr) => {
    assert(sr.ship, `示例作业 ${smp.title} 槽位#${sr.slotNumber} 应匹配到母港舰娘`);
  });

  // 验证 noro6 #import: URL 格式同样能被无损提取
  const fakeUrl = 'https://noro6.github.io/kc-web#import:' + encodeURIComponent(JSON.stringify({ predeck: JSON.parse(smp.code) }));
  const urlParsed = DeckBuilder.parseDeckBuilderInput(fakeUrl);
  assert.strictEqual(urlParsed.fleets[0].ships.length, 6, '应兼容 noro6 分享长链接直接解析');

  // 验证执行全部模拟换装后，模拟器作业的 Diff 步骤同样 100% 归零
  const afterDeck = Diff.applyAllDiffStepsToPortData(MOCK_PORT_DATA, customTpl, { LoadoutModule: Loadout });
  const afterDeckIdx = Locator.buildPortIndex(afterDeck);
  const afterDeckDiff = Diff.buildFleetDiffSteps(Loadout.matchTemplateToPort(customTpl, afterDeckIdx), afterDeckIdx);
  assert.strictEqual(afterDeckDiff.isFleetMatched, true, `模拟器作业 ${smp.title} 执行完 Diff 后应 100% 就绪`);
});

// 验证反向导出当前舰队与母港至制空权模拟器 (noro6) 链接并回环解析
const exportedDeckObj = DeckBuilder.buildCurrentFleetDeckBuilder(MOCK_PORT_DATA);
assert.strictEqual(exportedDeckObj.version, 4);
assert(exportedDeckObj.f1 && exportedDeckObj.f1.s1, '导出对象应包含第1舰队现编舰娘');
const exportedNoroUrl = DeckBuilder.buildNoro6ExportUrl(MOCK_PORT_DATA);
assert(exportedNoroUrl.startsWith('https://noro6.github.io/kc-web#import:'), '应生成合法的 noro6 #import 链接');
const roundTripParsed = DeckBuilder.parseDeckBuilderInput(exportedNoroUrl);
assert(roundTripParsed.fleets.length >= 1, '导出的 noro6 链接应支持无损回环导入解析');
console.log('✓ 通过：DeckBuilder 双向导出/导入、noro6 链接回环解析与 Diff 消步归零验证全部通过');

console.log('=== [10/14] 校验月度 EO 勋章海域进度看板与顺路任务联动 ===');
const eoRes = EOTracker.evaluateEoProgress(MOCK_PORT_DATA.maps, questRes, {});
assert.strictEqual(eoRes.rows.length, 8, '应覆盖 1-5 至 7-5 全部 8 张月度 EO 海域');
assert.strictEqual(eoRes.clearedCount, 2, '模拟数据中 1-5 与 3-5 已斩杀，clearedCount 应为 2');
assert.strictEqual(eoRes.earnedMedals, 2, '已入账勋章应为 2 枚');
assert.strictEqual(eoRes.remainingMedals, 5, '剩余可拿勋章应为 5 枚（1-6 无勋章送礼物箱）');
assert.strictEqual(eoRes.earnedRanking, 75 + 150);
assert.strictEqual(eoRes.remainingRanking, 1200 - 225);
const eo65 = eoRes.rows.find((r) => r.code === '6-5');
assert(eo65.stackableQuests.some((q) => q.api_no === 894), '6-5 应自动识别出进行中的季常 Bq9 可顺路完成');
console.log(`✓ 通过：月度 EO 进度 (${eoRes.clearedCount}/8)、剩余勋章(${eoRes.remainingMedals})与顺路任务识别完全准确`);

console.log('=== [11/14] 校验完整接入明石工坊 (akashi-list.me 全量 383 项) 的「今日可改」雷达 ===');
assert.strictEqual(AkashiData.FULL_AKASHI_ITEMS.length, 383, '应 100% 收录 akashi-list.me 全部 383 件可改修装备');
assert(AkashiRadar.AKASHI_CATEGORIES.length >= 8, '应包含完整的装备大类筛选项');

let totalActionableAcrossWeek = 0;
let sawNoHelperItem = false;
for (let d = 0; d <= 6; d++) {
  const ak = AkashiRadar.evaluateTodayAkashi(portIndex, MOCK_PORT_DATA, { dayOverride: d, sortMode: 'lv' });
  assert.strictEqual(ak.akashiInfo.owned, true, '应准确识别母港工作舰明石改及所在页码');
  assert.strictEqual(ak.screws, 46, '应准确读取现存螺丝数量');
  assert(ak.counts.totalTodayRoutes >= 180, `星期[${d}] 应包含充足的工坊当日班表条目`);
  totalActionableAcrossWeek += ak.counts.actionable;
  ak.items.forEach((it) => {
    assert.strictEqual(
      it.akashiUrl,
      `https://akashi-list.me/#w${String(it.equipId).padStart(3, '0')}`,
      '应生成精确到装备锚点的明石工坊外链'
    );
    if (it.noHelperRequired) sawNoHelperItem = true;
    if (it.status === 'actionable') {
      assert(it.noHelperRequired || it.helperShip, `立即可改项 ${it.zhName} 必须为单舰可改或拥有在港二号舰`);
      assert(it.targetEquip && it.targetEquip.level < 10, `立即可改项 ${it.zhName} 必须拥有未满星底材`);
      assert.strictEqual(it.fodderOk, true, `立即可改项 ${it.zhName} 仓库狗粮必须充足`);
    }
  });
}
assert(sawNoHelperItem, '应识别出无需二号舰（明石单舰可改）的工坊条目');
assert(totalActionableAcrossWeek >= 25, '一周各天应准确筛出母港真实可改项目');
console.log(`✓ 通过：383 项明石工坊全表、明石单舰可改、二号舰核验及狗粮库存联动验证全部通过`);

console.log('=== [12/14] 校验战果工作台（20服识别 / 本服5档战果线 / JST半日窗口 / 9门战果炮 / 榜单解码） ===');
assert.strictEqual(SenkaTracker.KC_SERVERS.length, 20, '应完整收录全部 20 个镇守府/泊地服务器');
assert.strictEqual(SenkaTracker.SENKA_TIERS.length, 5, '应包含 一位/联合/一群/二群/三群 五大档位');
assert.strictEqual(SenkaTracker.detectServerIdFromRaw({ id: 14 }), 14);
assert.strictEqual(SenkaTracker.detectServerIdFromRaw({ ip: 'w20p.kancolle-server.com' }), 20);
assert.strictEqual(SenkaTracker.detectServerIdFromRaw({ ip: '203.104.209.71' }), 1);
assert.strictEqual(SenkaTracker.detectServerIdFromRaw({ name: '佐世保鎮守府' }), 3);
assert.strictEqual(SenkaTracker.resolveServerInfo({ id: 20 }, 8).serverId, 8, '手动切换服务器应优先于自动识别');

// 校验 senka.me __NEXT_DATA__ 单服数据包解析（5档线 + 12h涨幅 + 预测线 + 同服提督名匹配）
const fakeWorldPayload = Buffer.from(
  JSON.stringify({
    servernum: 20,
    serverip: '203.104.209.102',
    lastmodifided: 1796235725621,
    cutoff: { 1: 4742, 5: 4042, 20: 2943, 100: 1587, 500: 679 },
    cutofflist: [
      { timestamp: 1796191200000, cutoff: { 1: 4251, 5: 3108, 20: 2532, 100: 1340, 500: 564 } },
      { timestamp: 1796234400000, cutoff: { 1: 4742, 5: 4042, 20: 2943, 100: 1587, 500: 679 } },
    ],
    prediction: { 1: [-1, -1], 5: [6200, 120], 20: [4950, 80], 100: [3620, 50], 500: [2480, 35] },
    players: [{ rankno: 88, name: '鎮守府提督', curRanking: 1680, curMedal: 12 }],
  }),
  'utf8'
).toString('base64');
const fakeWorldHtml = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
  props: { pageProps: { b64data: fakeWorldPayload } },
})}</script></body></html>`;
const parsedWorld = SenkaTracker.parseSenkaMeHtml(fakeWorldHtml, '鎮守府提督');
assert(parsedWorld && parsedWorld.kind === 'world', '应成功解析 senka.me 单服详情数据包');
assert.strictEqual(parsedWorld.serverId, 20);
assert.strictEqual(parsedWorld.cutoffs[5], 4042);
assert.strictEqual(parsedWorld.deltas[5], 934, '应准确计算较上一轮 12h 结算涨幅 (4042 - 3108 = 934)');
assert.strictEqual(parsedWorld.predictions[500], 2480, '应准确提取月末预测战果线');
assert.strictEqual(parsedWorld.matchedPlayer.senka, 1680, '应自动从同服榜单匹配提督人事表战果');

assert.strictEqual(SenkaTracker.SENKA_CANNONS.length, 9, '应收录全部 9 门常驻季常+6月年常战果炮');
const totalCannonPts = SenkaTracker.SENKA_CANNONS.reduce((s, c) => s + c.points, 0);
assert.strictEqual(totalCannonPts, 3130, '7门季常(2050) + 2门年常(1080) 合计战果应严格等于 3130');

// 校验月末 22:00 JST 封榜死区判定 (2026-12-31 22:30 JST = 2026-12-31 13:30 UTC)
const deadZoneWin = SenkaTracker.computeSenkaWindows(Date.UTC(2026, 11, 31, 13, 30, 0));
assert.strictEqual(deadZoneWin.isMonthEndDeadZone, true, '月末 22:00~02:00 JST 必须触发禁交战果炮预警');
assert.strictEqual(deadZoneWin.monthKey, '2027-01', '月末 22:00 JST 后应归入次月战果周期');

// 校验跨 12 小时结算窗口经验战果累计与历史归档
const tMorning = Date.UTC(2026, 11, 10, 1, 0, 0); // 10:00 JST (午场)
const tEvening = Date.UTC(2026, 11, 10, 7, 0, 0); // 16:00 JST (夜场)
let sState = SenkaTracker.createEmptySenkaState();
sState = SenkaTracker.recordExpCheckpoint(sState, 10000000, tMorning);
sState = SenkaTracker.recordSortieEvent(sState, { kind: 'start', mapCode: '7-1' }, tMorning + 60000);
sState = SenkaTracker.recordSortieEvent(sState, { kind: 'boss_result', mapCode: '7-1', winRank: 'S' }, tMorning + 180000);
sState = SenkaTracker.recordExpCheckpoint(sState, 10050000, tMorning + 180000); // +50000 exp = +35.00 senka
assert.strictEqual(sState.periodSorties['7-1'].count, 1);
assert.strictEqual(sState.periodSorties['7-1'].sWin, 1);

// 切入夜场后，午场的 +35 战果与 1 次出击应自动归档进 periodHistory
sState = SenkaTracker.recordExpCheckpoint(sState, 10060000, tEvening);
assert.strictEqual(sState.periodHistory.length, 1, '跨 12h 结算窗口时应自动归档上一轮战果记录');
assert.strictEqual(sState.periodHistory[0].senka, 35, '归档战果应精确等于 50000 * 7 / 10000 = 35');
assert.strictEqual(sState.periodHistory[0].runs, 1);

// 校验综合战果计算面板：点亮 Bq2 (+350) 与 Bq10 (+400) 后净缺口自动扣减
sState.targetSenka = 3000;
sState.myDisplayedSenka = 1200;
sState.displayedAtPeriodKey = SenkaTracker.computeSenkaWindows(tEvening).periodKey;
sState.cannonPlanMap = { 854: 'plan', 872: 'plan' }; // +750
const testPortForSenka = {
  ...MOCK_PORT_DATA,
  basic: { ...MOCK_PORT_DATA.basic, api_experience: 10060000 },
};
const dash = SenkaTracker.evaluateSenkaDashboard(sState, testPortForSenka, questRes, {}, tEvening);
assert.strictEqual(dash.plannedCannonPoints, 750);
assert.strictEqual(dash.plannedEoPoints, 975, '未斩的 6 张 EO 默认计入计划应为 1200 - 225 = 975');
assert.strictEqual(dash.mapRunTable.length, 6, '应输出 7-1/3-2/3-4/4-4/4-5/7-4 六大周回海图局数表');
assert.strictEqual(dash.serverInfo.serverId, 20, '应自动识别 MOCK_PORT_DATA 中的 20服 柱岛泊地');
assert.strictEqual(dash.tierRows.length, 5, '应返回本服 一位/联合/一群/二群/三群 5 大档位对照行');
assert.strictEqual(dash.tierRows[4].rank, 500);
assert.strictEqual(dash.tierRows[4].cutoff, 679, '应展示 20服 三群(500位) 当前战果线');
assert.strictEqual(dash.tierRows[4].isAbove, true, '当前估算战果高于三群线时应标记为领先');
assert(dash.currentTierStatus && dash.currentTierStatus.inRank === true, '1207 战果在 20服 应处于三群内');
assert.strictEqual(dash.currentTierStatus.zoneLabel, '三群内 (101~500位)');
assert(dash.currentTierStatus.floorTier.gap > 0, '应准确计算高出当前档位保底线的正安全垫');
assert(dash.currentTierStatus.nextTier.gap < 0, '应准确计算距离上一档晋级线(二群100位)的负战果差距');
assert(typeof dash.focusedTier.diffWithBonus === 'number', '应准确计算计入计划EO与大炮后的档位差距');

// 校验圈外 (500位外) 状态下的三群线差距计算
const dashOut = SenkaTracker.evaluateSenkaDashboard(
  { ...sState, myDisplayedSenka: 200 },
  testPortForSenka,
  questRes,
  {},
  tEvening
);
assert.strictEqual(dashOut.currentTierStatus.inRank, false);
assert.strictEqual(dashOut.currentTierStatus.zoneLabel, '圈外 (500位外)');
assert(dashOut.currentTierStatus.nextTier.gap < 0, '圈外状态应准确显示距三群线(500位)的负差距');

// 切换至 1服 横须贺镇守府校验档位随之切换
const dashSrv1 = SenkaTracker.evaluateSenkaDashboard(
  { ...sState, manualServerId: 1 },
  MOCK_PORT_DATA,
  questRes,
  {},
  tEvening
);
assert.strictEqual(dashSrv1.serverInfo.serverId, 1);
assert.strictEqual(dashSrv1.cutoffs[5], 3417, '切换为 1服 横须贺后应立即展示横须贺各档位战果线');

// 校验人事表排行榜混淆数据 GCD 解码
const magicFactor = 23;
const MAGIC_R = [8931, 1201, 1156, 5061, 4569, 4732, 3779, 4568, 5695, 4619, 4912, 5669, 6586];
const mockRankRows = [
  { rank: 5, nick: 'Top5Adm', score: 5200 },
  { rank: 20, nick: 'Top20Adm', score: 3980 },
  { rank: 100, nick: 'MyAdm', score: 3150 },
  { rank: 500, nick: 'Cut500', score: 2380 },
].map((r) => ({
  api_mxltvkpyuklh: r.rank,
  api_mtjmdcwtvhdr: r.nick,
  api_wuhnhojjxmke: (r.score + 91) * magicFactor * MAGIC_R[r.rank % 13],
}));
const decodedRank = SenkaTracker.decodeRankingList(mockRankRows, 'MyAdm');
assert(decodedRank, '排行榜混淆数据应成功通过 GCD 解码');
assert.strictEqual(decodedRank.cutoffs[5], 5200);
assert.strictEqual(decodedRank.cutoffs[20], 3980);
assert.strictEqual(decodedRank.cutoffs[100], 3150);
assert.strictEqual(decodedRank.cutoffs[500], 2380);
assert.strictEqual(decodedRank.myRecord.senka, 3150);
console.log('✓ 通过：JST 半日/月末封榜窗口、经验归档、EO+9门战果炮精算及排行榜 GCD 解码全部准确');

console.log('=== [13/15] 校验通用限时活动道具账本、防提前消耗锁定与提醒去重引擎 ===');
const baseNow = Date.UTC(2026, 11, 18, 2, 0, 0); // 2026-12-18 10:00 CST / 11:00 JST
const defEvState = EventTracker.createDefaultEventState({ demoMode: true, nowMs: baseNow });
assert(defEvState.events.length >= 5, '应内置秋刀鱼/节分/菱饼/梅雨/南瓜 5 套活动预设');
const sauryEv = defEvState.events[0];
assert.strictEqual(sauryEv.kind, 'saury');
assert.strictEqual(sauryEv.itemId, 68);
assert.strictEqual(sauryEv.enabled, true);

// 1. 复现 2026 秋刀鱼 35/69（8+20+27+14），剩 5 天 -> 差 34、日均 7
const sauryEval35 = EventTracker.evaluateEvent(sauryEv, {
  useitems: { 68: { api_id: 68, api_count: 35 } },
  $useitems: { 68: { api_id: 68, api_name: '秋刀魚' } },
  nowMs: baseNow,
});
assert.strictEqual(sauryEval35.current, 35);
assert.strictEqual(sauryEval35.plannedConsumeQuest, 28, '任务消耗应为 8 + 20 = 28');
assert.strictEqual(sauryEval35.plannedExchangeMust, 41, '必换项应为 27 + 14 = 41');
assert.strictEqual(sauryEval35.overallTotalMust, 69);
assert.strictEqual(sauryEval35.overallCoveredMust, 35);
assert.strictEqual(sauryEval35.shortfallMust, 34);
assert.strictEqual(sauryEval35.daysLeftCeil, 5);
assert.strictEqual(sauryEval35.dailyMust, 7, '剩 5 天差 34 条，日均应向上取整为 7');
const bigEx = sauryEval35.exchanges.find((x) => x.cost === 27);
assert.strictEqual(bigEx.safetyLevel, 'warn', '持有 35 时先换 27 会只剩 8，不足以交 28 消耗任务，应预警');

// 2. 交完 8 条消耗任务后（背包 35 -> 27），累计进度应平滑保持 35/69 不倒退
const sauryAfterQ1 = {
  ...sauryEv,
  items: sauryEv.items.map((it) => (it.id === 's26_q1' ? { ...it, questId: 9001 } : it)),
};
const evalReadyNotClaimed = EventTracker.evaluateEvent(sauryAfterQ1, {
  useitems: { 68: { api_id: 68, api_count: 35 } },
  observedQuests: { 9001: { api_no: 9001, api_state: 3 } },
  nowMs: baseNow,
});
assert.strictEqual(evalReadyNotClaimed.readyToClaimCount, 1, 'questlist api_state=3 未领奖时应标为可领奖');
assert.strictEqual(evalReadyNotClaimed.remConsumeQuest, 28, '未真正领奖前不应提前扣除 8 条消耗');

const evalClaimed = EventTracker.evaluateEvent(sauryAfterQ1, {
  useitems: { 68: { api_id: 68, api_count: 27 } },
  observedQuests: { 9001: { api_no: 9001, api_state: 3, _claimed: true } },
  nowMs: baseNow,
});
assert.strictEqual(evalClaimed.doneConsumeQuest, 8, 'clearitemget(_claimed) 后应自动扣除 8 条');
assert.strictEqual(evalClaimed.remConsumeQuest, 20);
assert.strictEqual(evalClaimed.overallCoveredMust, 35, '交任务后累计进度应保持 35/69 不倒退');
assert.strictEqual(evalClaimed.shortfallMust, 34);

// 3. 持有判定型任务（取峰值）+ 选换/放弃 + 多数量兑换 + 安全提示
const mixedEv = EventTracker.normalizeEvent({
  id: 'mix_test',
  name: '混合测试活动',
  itemId: 500,
  itemName: '测试豆',
  unit: '个',
  items: [
    { id: 'h1', type: 'hold_quest', name: '持有10', cost: 10 },
    { id: 'h2', type: 'hold_quest', name: '持有20', cost: 20 },
    { id: 'c1', type: 'consume_quest', name: '消耗8', cost: 8 },
    { id: 'e1', type: 'exchange', name: '必换10', cost: 10, qty: 1, priority: 'must' },
    { id: 'e2', type: 'exchange', name: '选换6x2', cost: 6, qty: 2, doneQty: 1, priority: 'optional' },
    { id: 'e3', type: 'exchange', name: '放弃99', cost: 99, qty: 1, priority: 'skip' },
  ],
});
const mixEval = EventTracker.evaluateEvent(mixedEv, {
  useitems: { 500: { api_id: 500, api_count: 15 } },
  nowMs: baseNow,
});
assert.strictEqual(mixEval.maxRemHold, 20, '持有型任务应取最大值 20 而非累加 30');
assert.strictEqual(mixEval.remConsumeMust, 18, '必拿消耗 = 8 + 10 = 18');
assert.strictEqual(mixEval.remPeakMust, 20, '受持有任务 20 约束，必拿峰值应为 20');
assert.strictEqual(mixEval.shortfallMust, 5);
assert.strictEqual(mixEval.remExchangeOpt, 6, '选换 6x2 已换 1 次，剩余 6');
assert.strictEqual(mixEval.remPeakAll, 24, '全换消耗 = 18 + 6 = 24');
assert.strictEqual(mixEval.shortfallAll, 9);
assert.strictEqual(mixEval.exchanges[0].safetyLevel, 'danger', '持有 15 时先换 10 会卡持有任务 20');

// 4. 按 $useitems 道具名自动匹配（不依赖硬编码 itemId）+ 背包自动检测未启用活动
const setsubunEv = defEvState.events.find((e) => e.kind === 'setsubun');
assert.strictEqual(setsubunEv.itemId, null);
const sbStock = EventTracker.resolveEventItemStock(
  setsubunEv,
  { 990: { api_id: 990, api_count: 17 } },
  { 990: { api_id: 990, api_name: '節分の豆' } }
);
assert.strictEqual(sbStock.resolvedId, 990, '应通过 $useitems 道具名自动解析真实 ID');
assert.strictEqual(sbStock.effectiveCount, 17);
const detected = EventTracker.detectBackpackSeasonalEvents(
  defEvState.events,
  { 990: { api_id: 990, api_count: 17 } },
  { 990: { api_id: 990, api_name: '節分の豆' } }
);
assert.strictEqual(detected.length, 1);
assert.strictEqual(detected[0].eventId, setsubunEv.id);

// 5. 背包增量追踪与提醒去重（72h/24h/每日首次回港/达标/提前消耗抑制与触发）
const delta1 = EventTracker.syncLiveInventoryDeltas(
  defEvState,
  { 68: { api_id: 68, api_count: 35 } },
  { 68: { api_id: 68, api_name: '秋刀魚' } },
  baseNow
);
assert.strictEqual(delta1.deltas.length, 0, '首次观测不应产生误增量');
const delta2 = EventTracker.syncLiveInventoryDeltas(
  delta1.nextState,
  { 68: { api_id: 68, api_count: 38 } },
  { 68: { api_id: 68, api_name: '秋刀魚' } },
  baseNow + 60000
);
assert.strictEqual(delta2.deltas[0].delta, 3);
assert.strictEqual(delta2.nextState.progressByEvent[sauryEv.id].todayGained, 3);

// 离线模式不自动弹窗
const offDue = EventTracker.collectDueReminders(defEvState, [sauryEval35], { type: 'port', isLive: false }, baseNow);
assert.strictEqual(offDue.due.length, 0, '非实机模式不得自动弹窗');

// 实机 20h 前截止：仅弹 1 条 danger(d24)，抑制同 tick 重复 daily，再次回港去重不重复弹
const urgentEv = { ...sauryEv, endAt: new Date(baseNow + 20 * 3600 * 1000).toISOString() };
const urgentEval = EventTracker.evaluateEvent(urgentEv, {
  useitems: { 68: { api_id: 68, api_count: 35 } },
  nowMs: baseNow,
});
const d24First = EventTracker.collectDueReminders(
  { ...defEvState, events: [urgentEv] },
  [urgentEval],
  { type: 'port', isLive: true },
  baseNow
);
assert.strictEqual(d24First.due.length, 1);
assert.strictEqual(d24First.due[0].level, 'danger');
const d24Second = EventTracker.collectDueReminders(
  { ...defEvState, events: [urgentEv], reminderLog: d24First.nextReminderLog },
  [urgentEval],
  { type: 'port', isLive: true },
  baseNow + 3600 * 1000
);
assert.strictEqual(d24Second.due.length, 0, '同一截止档位与同日每日提醒不得重复刷屏');

// 提前消耗预警：刚交任务抑制，非交任务减少触发
const dropSuppressed = EventTracker.collectDueReminders(
  defEvState,
  [sauryEval35],
  { type: 'stock_drop', eventId: sauryEv.id, delta: -10, nextCount: 25, recentQuestClear: true, isLive: true },
  baseNow
);
assert.strictEqual(dropSuppressed.due.length, 0, '刚交任务导致的减少应抑制误报');
const dropWarn = EventTracker.collectDueReminders(
  defEvState,
  [sauryEval35],
  { type: 'stock_drop', eventId: sauryEv.id, delta: -10, nextCount: 25, recentQuestClear: false, isLive: true },
  baseNow
);
assert.strictEqual(dropWarn.due.length, 1);
assert.strictEqual(dropWarn.due[0].level, 'warn');

// 达标提醒
const sauryEval69 = EventTracker.evaluateEvent(sauryEv, {
  useitems: { 68: { api_id: 68, api_count: 69 } },
  nowMs: baseNow,
});
const reachedDue = EventTracker.collectDueReminders(
  defEvState,
  [sauryEval69],
  { type: 'stock_update', eventId: sauryEv.id, prevCount: 68, nextCount: 69, isLive: true },
  baseNow
);
assert.strictEqual(reachedDue.due.length, 1);
assert.strictEqual(reachedDue.due[0].level, 'success');

// 6. 已结束活动静默规则、跨周末登录保护与旧本地缓存迁移
const mondayNow = Date.UTC(2026, 11, 21, 1, 11, 0); // 2026-12-21 09:11 CST（周一）
const endedFriEv = { ...sauryEv, enabled: true, endAt: '2026-12-18T11:00:00+09:00' };
const endedJustNowEv = { ...sauryEv, enabled: true, endAt: new Date(mondayNow - 2 * 3600 * 1000).toISOString() };
[endedFriEv, endedJustNowEv].forEach((exEv) => {
  const exEval = EventTracker.evaluateEvent(exEv, { useitems: {}, nowMs: mondayNow });
  assert.strictEqual(exEval.isExpired, true, '过截止时间的活动必须标为 isExpired');
  assert.strictEqual(EventTracker.pickTopbarEventSummary([exEval]), null, '已结束活动不得显示顶栏进度胶囊');
  ['port', 'mount', 'stock_update', 'stock_drop'].forEach((sigType) => {
    const resDue = EventTracker.collectDueReminders(
      { ...defEvState, events: [exEv], reminderLog: {} },
      [exEval],
      { type: sigType, eventId: exEv.id, prevCount: 35, nextCount: 0, delta: -35, isLive: true },
      mondayNow
    );
    assert.strictEqual(resDue.due.length, 0, `已结束活动在 ${sigType} 下绝不可触发任何提醒`);
  });
});

// 即使未填截止日期，刚启动 mount 或跨日归零（维护清空）也不得误报提前消耗
const mountDropSuppressed = EventTracker.collectDueReminders(
  defEvState,
  [sauryEval35],
  { type: 'stock_drop', eventId: sauryEv.id, delta: -35, nextCount: 0, fromMount: true, isLive: true },
  baseNow
);
assert.strictEqual(mountDropSuppressed.due.length, 0, '刚启动 mount 同步不应误报提前消耗');
const crossDayZeroSuppressed = EventTracker.collectDueReminders(
  defEvState,
  [sauryEval35],
  { type: 'stock_drop', eventId: sauryEv.id, delta: -35, nextCount: 0, crossDayReset: true, isLive: true },
  baseNow
);
assert.strictEqual(crossDayZeroSuppressed.due.length, 0, '跨日维护清空归零不应误报提前消耗');

// 旧版 localStorage 缓存迁移：上周未设 endAt 且 enabled=true 的 saury_2026 自动标为 12/18 结束并停用
const legacySaved = {
  activeEventId: 'saury_2026',
  events: [{ ...sauryEv, enabled: true, endAt: '' }],
  reminderLog: {},
};
const migratedLive = EventTracker.hydrateEventState(legacySaved, { demoMode: false, nowMs: mondayNow });
assert.strictEqual(migratedLive.events[0].enabled, false, '旧缓存中未设截止的 2026 秋刀鱼应自动停用');
assert.strictEqual(migratedLive.events[0].endAt, '2026-12-18T11:00:00+09:00');
assert.strictEqual(migratedLive.migrations.saury_2026_ended_v1, true);
assert.strictEqual(migratedLive.migrations.saury_2026_ended_v2, true);

// 复现 2026-12-22 真实故障：12/18 登录页将演示截止日 2026-12-23T10:00 误存入缓存且已打过 v1 标记，v2 必须彻底清理并零提醒
const tuesdayNow = Date.UTC(2026, 11, 22, 4, 28, 0); // 2026-12-22 12:28 CST
const poisonedSaved = {
  activeEventId: 'saury_2026',
  events: [{ ...sauryEv, enabled: true, endAt: '2026-12-23T10:00' }],
  reminderLog: {},
  migrations: { saury_2026_ended_v1: true },
};
const cleanedV2 = EventTracker.hydrateEventState(poisonedSaved, { demoMode: false, nowMs: tuesdayNow });
assert.strictEqual(cleanedV2.events[0].enabled, false, 'v2 迁移应自动停用被 2026-12-23T10:00 污染的 saury_2026');
assert.strictEqual(cleanedV2.events[0].endAt, '2026-12-18T11:00:00+09:00');
const cleanedEval = EventTracker.evaluateAllEvents(cleanedV2, { useitems: {}, nowMs: tuesdayNow });
assert.strictEqual(EventTracker.pickTopbarEventSummary(cleanedEval.list), null, '清理后顶栏不应再显示秋刀鱼胶囊');
assert.strictEqual(
  EventTracker.collectDueReminders(cleanedV2, cleanedEval.list, { type: 'port', isLive: true }, tuesdayNow).due.length,
  0,
  '清理后 12/22 登录绝不再触发任何提醒'
);
// 用户后续若主动重新启用（用于下期），一次性迁移不得再强行关掉
const reEnabledByUser = EventTracker.hydrateEventState(
  { ...migratedLive, events: [{ ...migratedLive.events[0], enabled: true, endAt: '2027-12-15' }] },
  { demoMode: false, nowMs: mondayNow }
);
assert.strictEqual(reEnabledByUser.events[0].enabled, true, '一次性迁移完成后应尊重用户后续主动启用');

// 7. JSON 导出/导入回环
const exportedJson = EventTracker.exportEventJson(sauryEv);
const reimported = EventTracker.parseEventImportJson(exportedJson);
assert.strictEqual(reimported.length, 1);
assert.strictEqual(reimported[0].items.length, 4);
assert.throws(() => EventTracker.parseEventImportJson('{bad json'), /JSON/);
console.log('✓ 通过：通用限时活动账本（35/69、平滑扣减、已结束静默、旧缓存迁移、提醒去重与 JSON 导码）全部准确');

console.log('=== [14/15] 校验六大导航视图虚拟树渲染与全部新增子视图交互 ===');
const FakeReact = {
  Component: function (props) {
    this.props = props || {};
    this.state = {};
  },
  createElement: function (type, props, ...children) {
    return { type, props: props || {}, children };
  },
};
FakeReact.Component.prototype.setState = function (u, cb) {
  const next = typeof u === 'function' ? u(this.state, this.props) : u;
  this.state = Object.assign({}, this.state, next);
  if (typeof cb === 'function') cb();
};

const AppClass = AppView.createSmartPlannerComponent(FakeReact);
const appInst = new AppClass({
  demoPortData: MOCK_PORT_DATA,
  observedQuests: MOCK_PORT_DATA.observedQuests,
});
['A', 'B'].forEach((lMode) => {
  appInst.setLayoutMode(lMode);
  assert.strictEqual(appInst.state.layoutMode, lMode, `布局模式应成功切换为 ${lMode}`);
  ['planner', 'saury', 'templates', 'quests', 'senka', 'locator'].forEach((tab) => {
    appInst.setState({ activeTab: tab, showBatchQuests: tab === 'planner' });
    const tree = appInst.render();
    assert(tree && tree.props.className === 'kcsp-root', `模式[${lMode}] Tab [${tab}] 渲染树根节点正常`);
    if (tab === 'planner') {
      ['sortie', 'factory', 'pvp'].forEach((ps) => {
        appInst.setState({ plannerSubTab: ps, showBatchQuests: false, showFactoryOther: true, showPvpRhythm: true });
        assert.strictEqual(appInst.render().props.className, 'kcsp-root', `模式[${lMode}] 任务统筹子页 [${ps}] 渲染正常`);
      });
      appInst.setState({ plannerSubTab: 'sortie', showFactoryOther: false, showPvpRhythm: false });
    }
  });
  ['ledger', 'hunt', 'gear', 'cook', 'settings'].forEach((sub) => {
    appInst.setState({ activeTab: 'saury', saurySubTab: sub });
    const sTree = appInst.render();
    assert(sTree && sTree.props.className === 'kcsp-root', `模式[${lMode}] 限时活动子页 [${sub}] 渲染正常`);
  });
  ['calc', 'mini'].forEach((sSub) => {
    appInst.setState({ activeTab: 'senka', senkaSubTab: sSub, editSenkaCutoffs: false });
    const skTree = appInst.render();
    assert(skTree && skTree.props.className === 'kcsp-root', `模式[${lMode}] 战果子页 [${sSub}] 渲染正常`);
    appInst.setState({ editSenkaCutoffs: true });
    assert.strictEqual(appInst.render().props.className, 'kcsp-root', `模式[${lMode}] 战果手改档位态渲染正常`);
    appInst.setState({ editSenkaCutoffs: false });
  });
  // 校验任务「大奖雷达」与「EO海域」子视图
  appInst.setState({ activeTab: 'quests', questSubTab: 'high_value', expandedHvId: 926 });
  assert.strictEqual(appInst.render().props.className, 'kcsp-root', '大奖雷达展开态渲染正常');

  appInst.setState({ activeTab: 'quests', questSubTab: 'eo' });
  assert.strictEqual(appInst.render().props.className, 'kcsp-root', 'EO海域看板渲染正常');

  // 校验查仓库「断舍离」与「今日可改」4种过滤态
  appInst.setState({ activeTab: 'locator', locatorMode: 'scrap', scrapOnlyUnlocked: false });
  assert.strictEqual(appInst.render().props.className, 'kcsp-root', '断舍离清仓视图渲染正常');

  ['actionable', 'upgradeable', 'lack_mat', 'catalog'].forEach((af) => {
    appInst.setState({
      activeTab: 'locator',
      locatorMode: 'akashi',
      akashiFilterMode: af,
      akashiDayOverride: 1,
    });
    assert.strictEqual(appInst.render().props.className, 'kcsp-root', `明石工坊过滤态 [${af}] 渲染正常`);
  });
});

// 测试战果实时事件消费、大炮开关与海图置顶切换
appInst.consumeSenkaEvent({ seq: 1, type: 'sortie_start', mapCode: '3-2', time: Date.now() });
appInst.consumeSenkaEvent({
  seq: 2,
  type: 'battle_result',
  bossMapCode: '3-2',
  winRank: 'S',
  memberExp: 25000000,
  time: Date.now(),
});
appInst.cycleSenkaCannonPlan(854, 'hold');
appInst.togglePinSenkaMap('3-4');
appInst.setState({ activeTab: 'senka', senkaSubTab: 'mini' });
assert.strictEqual(appInst.render().props.className, 'kcsp-root', '消费实时战果事件后渲染正常');

// 测试组件内导入模拟器作业、跳转 EO 配装与一键模拟换装
appInst.setState({
  showDeckModal: true,
  deckTitleInput: '测试导码5-5',
  deckCodeInput: DeckBuilder.SAMPLE_DECK_CODES[0].code,
});
assert.strictEqual(appInst.render().props.className, 'kcsp-root', '模拟器导码弹窗渲染正常');
appInst.handleImportDeckBuilder();
assert.strictEqual(appInst.state.savedDecks.length, 1, '应成功保存导入的 DeckBuilder 作业');
assert.strictEqual(appInst.render().props.className, 'kcsp-root', '导入后的模拟器作业视图渲染正常');

appInst.jumpToEoTemplate('6-5_SOUTH_ISE_YAMATO');
assert.strictEqual(appInst.state.selectedTemplateId, '6-5_SOUTH_ISE_YAMATO', 'EO 一键去配装应精准切换目标模板');

appInst.setState({ showYumemiModal: true });
assert.strictEqual(appInst.render().props.className, 'kcsp-root', '梦美 v3.0 全图索引弹窗渲染正常');
appInst.setState({ showYumemiModal: false });

appInst.setState({ activeTab: 'saury', saurySubTab: 'hunt', showAlertDrawer: true });
appInst.handleSimApplyAll(Saury.SAURY_TEMPLATES[0]);
const treeAfterSim = appInst.render();
assert(treeAfterSim && appInst.state.simPortData, '组件模拟换装状态应正常更新并渲染');

// 校验限时活动切换至非秋刀鱼活动、展开编辑、JSON 导入及主动通知派发
appInst.updateEventState((cur) => ({ ...cur, activeEventId: 'setsubun_tpl' }));
appInst.setState({ activeTab: 'saury', saurySubTab: 'hunt', showEventMetaEditor: true, showEventJsonModal: true });
assert.strictEqual(appInst.render().props.className, 'kcsp-root', '非秋刀鱼活动在 hunt 子页应安全回落并渲染');
appInst.handleImportEventJson(EventTracker.buildSampleImportJson());
assert.strictEqual(appInst.state.showEventJsonModal, false);
assert(appInst.state.eventState.events.some((e) => e.name.includes('节分豆')), '应成功通过组件导入活动 JSON');
appInst.updateEventState((cur) => ({ ...cur, activeEventId: 'saury_2026' }));
appInst.setState({ showEventMetaEditor: false, saurySubTab: 'ledger' });
const prevGlobalWin = global.window;
const toastCalls = [];
const notifyCalls = [];
global.window = {
  toast: (msg, opts) => toastCalls.push({ msg, opts }),
  notify: (msg, opts) => notifyCalls.push({ msg, opts }),
};
const liveApp = new AppClass({
  ...MOCK_PORT_DATA,
  demoPortData: MOCK_PORT_DATA,
  observedQuests: MOCK_PORT_DATA.observedQuests,
});
liveApp.updateEventState((cur) => ({
  ...cur,
  events: cur.events.map((e) =>
    e.id === 'saury_2026'
      ? { ...e, enabled: true, endAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString() }
      : e
  ),
  reminderLog: {},
}));
const firedList = liveApp.syncEventStateWithLive({ type: 'port', isLive: true });
assert.strictEqual(firedList.length, 1, '实机首次回港且距截止 48h 时应触发 72h 预警');
assert.strictEqual(toastCalls.length, 1, '应调用 Poi window.toast');
assert.strictEqual(toastCalls[0].opts.sticky, true, 'window.toast 应传 sticky=true');
assert.strictEqual(toastCalls[0].opts.timeout, 0, 'window.toast 应传 timeout=0');
assert.strictEqual(notifyCalls.length, 1, '应调用 Poi window.notify');
assert.strictEqual(notifyCalls[0].opts.requireInteraction, true, 'window.notify 应请求常驻交互');
assert(liveApp.state.eventBannerToast, '应同步展示插件内常驻提醒条');
assert.strictEqual(liveApp.eventToastTimer, undefined, '提醒条不得设置自动消失定时器');

// 测试提醒队列与手动关闭、以及一键停用活动
liveApp.dispatchEventNotification({ key: 'manual_q2', eventId: 'saury_2026', level: 'info', title: '第二条提醒', body: '待手动关闭' });
assert.strictEqual(liveApp.state.eventBannerQueue.length, 1, '已有未关闭提醒时新提醒应排队而非覆盖');
liveApp.dismissEventBanner();
assert.strictEqual(liveApp.state.eventBannerToast.key, 'manual_q2', '手动关闭首条后应展示队列下一条');
liveApp.disableEventFromBanner('saury_2026');
assert.strictEqual(liveApp.state.eventBannerToast, null, '停用活动后应关闭提醒条');
assert.strictEqual(liveApp.state.eventState.events.find((e) => e.id === 'saury_2026').enabled, false, '应停用对应活动');

// 模拟 Poi 启动停在登录页（空 ships -> demoMode），随后登录进入实机：绝不得因演示种子误触发秋刀鱼提醒
const loginRaceApp = new AppClass({ demoPortData: MOCK_PORT_DATA });
assert.strictEqual(loginRaceApp.state.eventState._isDemoSeed, true);
loginRaceApp.props = { ...MOCK_PORT_DATA, demoPortData: MOCK_PORT_DATA, useitems: {} };
const raceDue = loginRaceApp.syncEventStateWithLive({ type: 'mount', isLive: true });
assert.strictEqual(raceDue.length, 0, '登录页切换实机后应放弃演示种子且零误报');
assert.strictEqual(loginRaceApp.state.eventState._isDemoSeed, false);
assert.strictEqual(loginRaceApp.state.eventState.events.find((e) => e.id === 'saury_2026').enabled, false);
loginRaceApp.componentWillUnmount();
global.window = prevGlobalWin;
liveApp.componentWillUnmount();
console.log('✓ 通过：6 大顶栏导航、A/B 双布局、限时活动账本与通知、战果工作台、383项明石工坊及双向导码全部渲染交互正常');

console.log('=== [15/15] 模拟 Poi 宿主加载与离线演示 HTML 浏览器沙箱校验 ===');
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'react') return FakeReact;
  if (request === 'react-redux') {
    return {
      connect: (mapState) => (Wrapped) => {
        Wrapped._mapState = mapState;
        return Wrapped;
      },
    };
  }
  return origLoad.apply(this, arguments);
};
const poiEntry = require(path.join(pluginRoot, 'index.js'));
Module._load = origLoad;

assert.strictEqual(poiEntry.windowMode, false);
const mapped = poiEntry.reactClass._mapState({
  info: { ...MOCK_PORT_DATA, useitems: { 68: { api_id: 68, api_count: 25 } } },
  const: {
    $ships: MOCK_PORT_DATA.$ships,
    $equips: MOCK_PORT_DATA.$equips,
    $useitems: { 68: { api_id: 68, api_name: '秋刀魚' } },
  },
});
assert.strictEqual(mapped.useitems[68].api_count, 25, 'Poi Redux 应正确映射秋刀鱼持有数 useitems[68]');
assert.strictEqual(mapped.$useitems[68].api_name, '秋刀魚', 'Poi Redux 应正确映射道具主数据 $useitems');
assert(mapped.basic && mapped.basic.api_experience > 0, 'Poi Redux 应正确映射提督经验 basic.api_experience');

// 校验离线演示 HTML 引用的所有本地脚本路径均真实存在且按序在浏览器全局环境中成功挂载
const htmlPath = path.join(__dirname, '..', '离线演示版_双击打开.html');
const htmlContent = fs.readFileSync(htmlPath, 'utf8');
const scriptSrcMatches = [...htmlContent.matchAll(/<script\s+src="([^"]+)"><\/script>/g)].map((m) => m[1]);
assert(scriptSrcMatches.length >= 20, '离线 HTML 应包含全部 20+ 个核心与 UI 模块脚本');

const sandbox = { window: null, self: null, console };
sandbox.window = sandbox;
sandbox.self = sandbox;
vm.createContext(sandbox);
scriptSrcMatches.forEach((relSrc) => {
  const absScript = path.resolve(path.dirname(htmlPath), relSrc);
  assert(fs.existsSync(absScript), `离线 HTML 引用的脚本不存在: ${absScript}`);
  const code = fs.readFileSync(absScript, 'utf8');
  vm.runInContext(code, sandbox, { filename: relSrc });
});
assert(
  sandbox.KCSmartDiff &&
    sandbox.KCSmartSaury &&
    sandbox.KCSmartEventTracker &&
    sandbox.KCSmartFactory &&
    sandbox.KCSmartHighValueQuests &&
    sandbox.KCSmartScrapAdvisor &&
    sandbox.KCSmartDeckBuilder &&
    sandbox.KCSmartEOTracker &&
    sandbox.KCSmartAkashiData &&
    sandbox.KCSmartAkashiRadar &&
    sandbox.KCSmartSenka &&
    sandbox.KCSmartQuestSync &&
    sandbox.KCSmartAppView,
  '全局 UMD 模块应全部成功挂载'
);
console.log('✓ 通过：Poi 插件入口与独立浏览器离线 HTML 沙箱加载 100% 合格！');

console.log('=== [16/16] 校验在线任务同步模块（真实样本解析、多源降级、未收录雷达与界面联动） ===');
const SAMPLE_KCWIKI_WIKITEXT = `
<!--注释-->
===2026年圣诞节限时任务【2026/12/18～2026/12/2?】===
{{Red|（该内容正在编辑中，请以最终编辑结果为准）}}
{{任务表/页首}}
{{任务表| type =出击| 编号 =|<!---->前置 =|前置2 =
| 日文任务名字 =
| 中文任务名字 =
}}
{{任务表| type =出击| 编号 =|<!---->前置 =|前置2 =
| 日文任务名字 =
| 中文任务名字 =
}}
{{任务表| type =出击| 编号 =|<!---->前置 =|前置2 =
| 日文任务名字 =
| 中文任务名字 =
}}
{{页尾}}

=== 2026年秋季大演习任务【2026/09/10～?】 ===
{{任务表/页首}}
{{任务表| type =演习| 编号 =Cs8|<!--313-->前置 =C1|前置2 =B6
| 日文任务名字 =秋季大演習
| 中文任务名字 =秋季大演习
| 中文任务说明 =秋季大演习：在秋季的一日之内取得8次演习的胜利！
| 燃料 =1000| 弹药 =0| 钢铁 =300| 铝 =0| 奖励 ='''{{间宫}}×1 <br/>{{工厂资源}}×1'''
| 备注 =2026秋季大演习和往年奖励不同
}}
{{页尾}}

===2026年11月11日更新常驻任务===
{{任务表/页首}}
{{任务表| type =工厂| 编号 =F144|<!--1172--> 前置 =Fd5| 前置2 =
| 日文任务名字 =【雷装強化工廠任務】夜戦突撃装備の強化【I】
| 中文任务名字 =【雷击强化工厂任务】夜战突击装备强化【I】
| 中文任务说明 =在旗舰的第一和第二装备槽装备「61cm五连装（酸素）鱼雷（★不限）」，在第三装备槽装备「61cm四连装（酸素）鱼雷（★max）」，然后废弃「61cm四连装鱼雷」x10。准备好开发资材x60、新型兵装资材x2、工厂资源x2！
| 燃料 =0| 弹药 =0| 钢铁 =0| 铝 =0
| 奖励 ='''以下奖励三选一：<br />装备保有位{{Orange|+6}}<br />[[61cm四连装（酸素）鱼雷后期型]]{{green|★+4}}×1<br />{{高速建造材}}×28'''{{装备获取途径/来源|装备=286|类型=任务|周期=单次|途经=[[任务/最新任务#F144|工厂任务]]|说明={{61cm四连装(酸素)鱼雷后期型|25px}}★+4×1}}
| 备注 =在旗舰的第一、第二装备格装备[[61cm五连装（酸素）鱼雷]]'''（无改修星数要求）'''的情况下废弃10个[[61cm四连装鱼雷]]。
}}
{{任务表| type =出击| 编号 =2612B1| 前置 =Bd1
| 日文任务名字 =【クリスマス限定】聖夜の鎮守府近海哨戒！
| 中文任务名字 =【圣诞限定】圣夜的镇守府近海哨戒！
| 中文任务说明 =以包含驱逐舰的舰队出击1-4、1-5，Boss点A胜以上！
| 燃料 =200| 弹药 =200| 钢铁 =0| 铝 =0| 奖励 ={{礼物箱}}×1
| 备注 =圣诞限定测试任务（尚无 api_no 注释）
}}
{{页尾}}
`;

const SAMPLE_KCQUESTS_MAIN = {
  '673': {
    code: 'Fd7',
    desc: '工厂整备任务：整备装备开发能力。废弃四个「小口径主炮」吧！',
    memo: '奖励:开发资材×1',
    memo2: '批量拆解也可以',
    name: '装备开发力的整备',
    pre: ['Fd3'],
  },
  '674': {
    code: 'Fd8',
    desc: '工厂整备任务：大力实施工厂环境的整备。废弃三个「机枪」装备，并准备好300钢材！※任务完成后，准备好的资源会被消耗。',
    memo: '奖励:开发资材×1 高速修复材×1',
    memo2: '批量拆解也可以',
    name: '工厂环境的整备',
    pre: ['Fd7'],
  },
  '854': {
    code: 'Bq2',
    desc: '于我军第一舰队集中配置精锐舰队，摧毁「2-4|南西群岛海域(2-4)」、「6-1|中部海域警戒线(6-1)」、「6-3|古阿诺环礁海域(6-3)」、「6-4|中部北海域孔雀岛近海(6-4)」的敌军战力！',
    memo: '奖励:战果blue|+350 改修资材×4 伊良湖×3',
    memo2: '以任意舰队，在2-4、6-1、6-3Boss点取得A胜利以上，在6-4Boss点取得S胜利。',
    name: '战果扩张任务！「Z作战」前段作战',
    pre: ['B91', 'Bw2'],
  },
  '1172': {
    code: 'F144',
    desc: '在旗舰的第一和第二装备槽装备「61cm五连装（酸素）鱼雷（★不限）」，在第三装备槽装备「61cm四连装（酸素）鱼雷（★max）」，然后废弃「61cm四连装鱼雷」×10。准备好开发资材×60、新型兵装资材×2、工厂资源×2！',
    memo: '奖励:以下奖励三选一： 装备保有位Orange|+6 「61cm四连装（酸素）鱼雷后期型」★+4×1 高速建造材×28装备获取途径/来源|装备=286|类型=任务|周期=单次',
    memo2: '在旗舰的第一、第二装备格装备「61cm五连装（酸素）鱼雷」的情况下废弃10个「61cm四连装鱼雷」。',
    name: '【雷击强化工厂任务】夜战突击装备强化【I】',
    pre: ['Fd5'],
  },
};

const SAMPLE_KCQUESTS_NEW = {
  '313': {
    code: 'Cs8',
    desc: '秋季大演习：在秋季的一日之内取得8次演习的胜利！',
    memo: '奖励:间宫×1 工厂资源×1',
    memo2: '',
    name: '秋季大演习',
    pre: ['C1', 'B6'],
  },
  '381': {
    code: '2611Cw1',
    desc: '【期间限定演习】以包含秋月型等3艘以上舰船在今天内达成3次以上演习【A判定】胜利！',
    memo: '奖励:开发资材×4\n装备获取途径/来源|装备=049|类型=任务',
    memo2: '期间限定周常任务',
    name: '【期间限定任务】秋月型演习任务2026',
    pre: ['Cd1'],
  },
  '386': {
    code: '2611Cw2',
    desc: '【秋刀鱼祭准备演习】今天之内达成演习S胜3次！ ▼ 2026/11/24维护前 ▼ 旧版要求 1-1',
    memo: '奖励:勋章×1',
    memo2: '期间限定周常任务',
    name: '【期间限定任务】秋刀鱼祭准备演习！',
    pre: ['Bd5'],
  },
  '1172': SAMPLE_KCQUESTS_MAIN['1172'],
};

const SAMPLE_KCANOTIFY = {
  '673': {
    code: 'Fd7',
    desc: '工厂整备任务:废弃四个「小口径主炮」吧',
    name: '(日任) 装备开发力的整备',
    resources: [[0, 0, 100, 0], [0, 0, 1, 0]],
    rewards: '➣开发资材 ',
  },
};

const SAMPLE_KC3 = {
  '673': {
    desc: '工厂整备任务：废弃四个“小口径主炮”吧！',
    memo: '※废弃 小口径主炮*4',
    name: '装备开发力的整备',
  },
};

// 1. 舰娘百科 {{任务表}} 平衡括号与占位空行解析
const wikiParsed = QuestSync.parseKcwikiLatestWikitext(SAMPLE_KCWIKI_WIKITEXT, '2026-12-18T02:29:50Z');
assert.strictEqual(wikiParsed.editingSections.length, 1, '应识别出 1 个正在编辑中的分节');
assert.strictEqual(wikiParsed.editingSections[0].pendingCount, 3, '2026年圣诞节限时任务应有 3 条占位空行');
assert.strictEqual(wikiParsed.entries.length, 3, '应跳过空占位并解析出 3 条有效任务');
const wCs8 = wikiParsed.entries.find((e) => e.code === 'Cs8');
assert.strictEqual(wCs8.api_no, 313, '应从 <!--313--> 注释中提取 api_no');
assert.deepStrictEqual(wCs8.pre, ['C1', 'B6'], '应解析前置与前置2');
assert.strictEqual(wCs8.isLimitedTime, true, '秋季大演习应标为限时');
assert(wCs8.reward.includes('油1000') && wCs8.reward.includes('间宫×1'), '应合并资源与奖励模板');
const wF144 = wikiParsed.entries.find((e) => e.code === 'F144');
assert.strictEqual(wF144.api_no, 1172, '应从 <!--1172--> 注释中提取 api_no');
assert.strictEqual(wF144.isLimitedTime, false, '常驻分节任务不应误判为限时');
assert(!wF144.reward.includes('装备获取途径'), '应剥离嵌套的 {{装备获取途径/来源}} 模板');
assert(wF144.reward.includes('+6') && wF144.reward.includes('★+4'), '应展开颜色模板保留数值');

// 2. kcQuests 中文数字/废弃截取边界/海域提取校验
const kqMain = QuestSync.parseKcQuestsJson(SAMPLE_KCQUESTS_MAIN, false);
const kq673 = kqMain.find((e) => e.api_no === 673);
assert.deepStrictEqual(kq673.scraps, [{ kind: 'category', key: 'small_gun', count: 4 }], '应正确解析中文数字「四个小口径主炮」');
const kq674 = kqMain.find((e) => e.api_no === 674);
assert.deepStrictEqual(kq674.scraps, [{ kind: 'category', key: 'aa_gun', count: 3 }], '应正确解析「三个机枪」');
assert(kq674.resources.some((r) => r.key === 'steel' && r.amount === 300), '应提取准备资源 300 钢');
const kq854 = kqMain.find((e) => e.api_no === 854);
assert.deepStrictEqual(kq854.maps, ['2-4', '6-1', '6-3', '6-4'], '应提取 Bq2 的 4 张目标海图');
const kq1172 = kqMain.find((e) => e.api_no === 1172);
assert.strictEqual(kq1172.scraps.length, 1, 'F144 应只提取废弃项，绝不把旗舰装备的五连装/四连装酸素鱼雷当成废弃项');
assert.strictEqual(kq1172.scraps[0].key, '61cm四連装魚雷');
assert.strictEqual(kq1172.scraps[0].category, 'torpedo');
assert.strictEqual(kq1172.scraps[0].count, 10);
assert.strictEqual(kq1172.isConversion, true, 'F144 应标为含装备转换/上交');
assert(!kq1172.reward.includes('装备获取途径'), 'kcQuests memo 应清除残留的装备获取途径标记');

const kqNew = QuestSync.parseKcQuestsJson(SAMPLE_KCQUESTS_NEW, true);
const kq381 = kqNew.find((e) => e.api_no === 381);
assert.strictEqual(kq381.isLimitedTime, true);
assert.strictEqual(kq381.period, 'weekly');
assert.strictEqual(kq381.category, 'exercise');

// 3. kcanotify / KC3Kai 解析校验
const kn673 = QuestSync.parseKcanotifyJson(SAMPLE_KCANOTIFY)[0];
assert.strictEqual(kn673.name, '装备开发力的整备', '应剥离 (日任) 前缀');
assert.strictEqual(kn673.period, 'daily');
assert(kn673.reward.includes('钢100'), '应包含 kcanotify resources 中的钢100');
const kc3_673 = QuestSync.parseKc3Json(SAMPLE_KC3)[0];
assert.deepStrictEqual(kc3_673.scraps, [{ kind: 'category', key: 'small_gun', count: 4 }]);

// 4. 工厂拆装合并校验（同步 F144 拆 10 根 61cm四连装鱼雷，应覆盖周常继战支援的 3 根鱼雷大类）
const facF144 = QuestSync.toFactoryScrapQuest(kq1172);
const facPlan = Factory.buildScrapPlan(['fw_sustain', facF144.id], portIndex, {}, {}, 6, [facF144]);
const torpCat = facPlan.categoryPlan.find((c) => c.key === 'torpedo');
assert.strictEqual(torpCat.count, 0, '同步的 61cm四连装鱼雷×10 应完全覆盖周常鱼雷大类×3');
assert(facPlan.warnings.some((w) => w.text.includes('在线同步解析任务')), '应展示同步解析核对警告');

// 5. 多源同步与自动降级链路 + 未收录雷达 + UI 联动（异步收尾）
const wikiApiJson = JSON.stringify({
  query: {
    pages: [{ revisions: [{ timestamp: '2026-12-18T02:29:50Z', content: SAMPLE_KCWIKI_WIKITEXT }] }],
  },
});

const makeMockFetcher = (failSet) => (url) => {
  if (url === QuestSync.SOURCES.kcquests_main.url) {
    return failSet.has('kcquests_main') ? Promise.reject(new Error('net_err')) : Promise.resolve(JSON.stringify(SAMPLE_KCQUESTS_MAIN));
  }
  if (url === QuestSync.SOURCES.kcquests_new.url) {
    return failSet.has('kcquests_new') ? Promise.reject(new Error('net_err')) : Promise.resolve(JSON.stringify(SAMPLE_KCQUESTS_NEW));
  }
  if (url === QuestSync.SOURCES.kcwiki_latest.url) {
    return failSet.has('kcwiki_latest') ? Promise.reject(new Error('CORS')) : Promise.resolve(wikiApiJson);
  }
  if (url === QuestSync.SOURCES.kcanotify.url) {
    return failSet.has('kcanotify') ? Promise.reject(new Error('net_err')) : Promise.resolve(JSON.stringify(SAMPLE_KCANOTIFY));
  }
  if (url === QuestSync.SOURCES.kc3.url) {
    return failSet.has('kc3') ? Promise.reject(new Error('net_err')) : Promise.resolve(JSON.stringify(SAMPLE_KC3));
  }
  return Promise.reject(new Error('unknown_url'));
};

(async () => {
  // 5a. 正常路径：kcQuests + 舰娘百科最新
  const rOk = await QuestSync.syncOnlineQuests({ fetcher: makeMockFetcher(new Set()) });
  assert.strictEqual(rOk.ok, true);
  assert.strictEqual(rOk.state.primarySource, 'kcquests_main');
  assert.strictEqual(rOk.state.catalogById[1172].jpName, '【雷装強化工廠任務】夜戦突撃装備の強化【I】', '应合并百科日文任务名');
  assert.strictEqual(rOk.state.catalogById[1172].inLatest, true);
  assert.strictEqual(rOk.state.editingSections[0].pendingCount, 3);
  assert(rOk.state.latestEntries.some((e) => e.code === '2612B1' && e.api_no === null), '应保留尚无 api_no 的当日百科新任务');

  // 5b. kcQuests 主源挂 -> 降级 kcanotify
  const rKn = await QuestSync.syncOnlineQuests({ fetcher: makeMockFetcher(new Set(['kcquests_main', 'kcquests_new'])) });
  assert.strictEqual(rKn.ok, true);
  assert.strictEqual(rKn.state.primarySource, 'kcanotify');

  // 5c. kcQuests + kcanotify 均挂 -> 降级 KC3Kai
  const rKc3 = await QuestSync.syncOnlineQuests({ fetcher: makeMockFetcher(new Set(['kcquests_main', 'kcquests_new', 'kcanotify'])) });
  assert.strictEqual(rKc3.ok, true);
  assert.strictEqual(rKc3.state.primarySource, 'kc3');

  // 5d. 纯离线浏览器 CORS 拦舰娘百科，kcQuests 仍成功并附带提示
  const rCors = await QuestSync.syncOnlineQuests({ fetcher: makeMockFetcher(new Set(['kcwiki_latest'])), isBrowserOnly: true });
  assert.strictEqual(rCors.ok, true);
  assert(rCors.warnings.some((w) => w.includes('CORS')), '应提示离线浏览器 CORS 限制');

  // 5e. 全部 GitHub 源挂，仅舰娘百科国内直连成功
  const rWikiOnly = await QuestSync.syncOnlineQuests({
    fetcher: makeMockFetcher(new Set(['kcquests_main', 'kcquests_new', 'kcanotify', 'kc3'])),
  });
  assert.strictEqual(rWikiOnly.ok, true);
  assert.strictEqual(rWikiOnly.state.primarySource, 'kcwiki_latest');

  // 5f. 全部源挂 -> ok: false 且保留旧缓存
  const rFail = await QuestSync.syncOnlineQuests({
    fetcher: makeMockFetcher(new Set(['kcquests_main', 'kcquests_new', 'kcanotify', 'kc3', 'kcwiki_latest'])),
    prevState: rOk.state,
  });
  assert.strictEqual(rFail.ok, false);
  assert.strictEqual(rFail.state.stats.total, rOk.state.stats.total, '全部失败时应保留既有缓存');

  // 6. 本地 questlist 未收录雷达（ID 匹配 + 无 ID 百科条目按日文名匹配 + 完全未知任务）
  const liveObserved = {
    1172: { api_no: 1172, api_state: 2, api_category: 6, api_title: '【雷装強化工廠任務】夜戦突撃装備の強化【I】', api_detail: '' },
    1179: { api_no: 1179, api_state: 1, api_category: 2, api_title: '【クリスマス限定】聖夜の鎮守府近海哨戒！', api_detail: '' },
    9999: { api_no: 9999, api_state: 2, api_category: 2, api_title: '未知テスト出撃任務', api_detail: '1-4へ出撃せよ' },
  };
  const unc = QuestSync.detectUncatalogedLiveQuests({}, liveObserved, rOk.state);
  assert.strictEqual(unc.length, 3, '应识别出 3 条内置库未收录的实时任务');
  assert.strictEqual(unc.find((u) => u.api_no === 1172).matched, true);
  const u1179 = unc.find((u) => u.api_no === 1179);
  assert.strictEqual(u1179.matched, true, '尚无 <!--id--> 注释的百科新任务应按日文名匹配成功');
  assert.strictEqual(u1179.code, '2612B1');
  const u9999 = unc.find((u) => u.api_no === 9999);
  assert.strictEqual(u9999.matched, false, '未同步到的任务应保留为待百科更新');
  assert.deepStrictEqual(u9999.maps, ['1-4'], '应从 api_detail 提取 1-4');

  const syncViewCheck = QuestSync.buildSyncedCatalogView(rOk.state, {}, liveObserved);
  assert(syncViewCheck.plannerCandidatesByMap['1-4'].some((e) => e.code === '2612B1' && e.isLimitedTime), '1-4 应挂入最新限时任务 2612B1');
  assert(syncViewCheck.plannerCandidatesByMap.PVP.some((e) => e.api_no === 381), 'PVP 应挂入最新限时演习 2611Cw1');
  assert(rOk.state.catalogById[313].reward.includes('油1000'), '合并百科与 JSON 时应保留百科资源奖励');
  const compactCheck = QuestSync.compactSyncStateForStorage(rOk.state);
  assert(compactCheck.catalogById[1172] && !compactCheck.catalogById[854], '精简存储应保留最新/未收录任务并剔除非最新常驻任务');

  // 6b. 校验内置 2026-12-25 舰娘百科最新任务快照（真实 ID 962~965 / 314 / 1054 / 1172 + 分节与任务链正序 + 截止倒计时）
  const bundledHydrated = QuestSync.hydrateSyncState(null);
  assert.strictEqual(bundledHydrated.version, 2);
  assert.strictEqual(bundledHydrated.latestEntries.length, 7, '内置 2026-12-25 最新任务快照应包含 7 条任务');
  assert.strictEqual(bundledHydrated.editingSections.length, 0, '2026-12-25 快照应无未填占位');
  const bMapByCode = {};
  bundledHydrated.latestEntries.forEach((e) => {
    bMapByCode[e.code] = e;
  });
  assert.strictEqual(bMapByCode['2612B1'].api_no, 962);
  assert.strictEqual(bMapByCode['2612B2'].api_no, 963);
  assert.strictEqual(bMapByCode['2612B3'].api_no, 964);
  assert.strictEqual(bMapByCode['2612B4'].api_no, 965);
  assert.strictEqual(bMapByCode['2612B1'].endDate, '2026-12-27');
  assert.deepStrictEqual(bMapByCode['2612B1'].maps, ['1-2', '1-3']);
  assert.strictEqual(bMapByCode['2612B1'].isLimitedTime, true);
  assert.deepStrictEqual(bMapByCode['2612B2'].maps, ['2-2', '2-3', '2-4']);
  assert.deepStrictEqual(bMapByCode['2612B3'].maps, ['1-5', '2-1']);
  assert.deepStrictEqual(bMapByCode['2612B4'].maps, ['2-5', '3-5', '4-5']);
  assert.strictEqual(bMapByCode.Cs2.api_no, 314);
  assert.strictEqual(bMapByCode.Cs2.category, 'exercise');
  assert.strictEqual(bMapByCode.Cs2.isLimitedTime, true);
  assert.strictEqual(bMapByCode.B219.api_no, 1054);
  assert.deepStrictEqual(bMapByCode.B219.maps, ['1-4', '2-5', '5-3', '5-4', '7-4']);
  assert.strictEqual(bMapByCode.B219.isLimitedTime, false);
  assert.strictEqual(bMapByCode.F144.api_no, 1172);
  assert.deepStrictEqual(bMapByCode.F144.pre, ['Fd5', 'F97']);

  // 校验分节顺序、链式步骤号（绝不倒排为 B4→B3→B2→B1，且 12/18 B219 排在 11/11 F144 前）与明日截止倒计时
  const dec26Now = Date.UTC(2026, 11, 25, 16, 49, 0); // 2026-12-26 00:49 CST
  const bundledView = QuestSync.buildSyncedCatalogView(
    { ...bundledHydrated, pinnedSortieKeys: [bMapByCode.B219.key] },
    {},
    {},
    dec26Now
  );
  assert.deepStrictEqual(
    bundledView.smartQuests.map((q) => q.code),
    ['2612B1', '2612B2', '2612B3', '2612B4', 'Cs2', 'B219', 'F144'],
    '最新任务应严格按「限时分节前置链正序 → 冬季大演习 → 12/18常驻 → 11/11常驻」排列'
  );
  assert.strictEqual(bundledView.smartSections.length, 4);
  assert.strictEqual(bundledView.smartSections[0].kind, 'limited');
  assert.strictEqual(bundledView.smartSections[0].title, '2026年圣诞限时任务');
  assert.strictEqual(bundledView.smartSections[0].hasChain, true);
  assert.strictEqual(bundledView.smartSections[0].expiryInfo.state, 'tomorrow', '12/26 看 12/27 应标为明日截止');
  assert.strictEqual(bundledView.smartSections[0].expiryInfo.urgency, 'danger');
  assert.deepStrictEqual(
    bundledView.smartSections[0].items.map((x) => `${x.chainStep}/${x.chainTotal}`),
    ['1/4', '2/4', '3/4', '4/4'],
    '圣诞 4 连任务应自动标出 1/4 ~ 4/4 步骤号'
  );
  assert.strictEqual(bundledView.smartSections[2].title, '2026年12月18日更新常驻任务');
  assert.strictEqual(bundledView.smartSections[3].title, '2026年11月11日更新常驻任务');
  assert.strictEqual(bundledView.latestLimitedCount, 5);
  // 2-5 同时有圣诞 2612B4(限时) 与 B219(常驻)：限时必须排前且保留全局 4/4 链号
  assert.deepStrictEqual(
    bundledView.plannerCandidatesByMap['2-5'].map((x) => x.code),
    ['2612B4', 'B219'],
    '同海图内限时任务必须排在常驻新增任务之前'
  );
  assert.strictEqual(bundledView.plannerCandidatesByMap['2-5'][0].chainStep, 4);
  assert.strictEqual(bundledView.plannerCandidatesByMap['2-5'][0].chainTotal, 4);

  // 即使完全没有 wikiOrder、输入完全乱序，前置链拓扑排序也应恢复 B1→B2→B3→B4
  const scrambled = [bMapByCode['2612B4'], bMapByCode['2612B2'], bMapByCode['2612B1'], bMapByCode['2612B3']].map((x) => ({
    ...x,
    wikiOrder: null,
    sectionOrder: null,
  }));
  assert.deepStrictEqual(
    QuestSync.orderByPrerequisiteChain(scrambled).map((x) => x.code),
    ['2612B1', '2612B2', '2612B3', '2612B4'],
    '无 wikiOrder 时也应按前置依赖链恢复正序'
  );

  // 校验旧版 v1 本地缓存自动升级 v2（模拟 12/26 00:40 同步的倒序无 wikiOrder 缓存）
  const legacyV1State = {
    version: 1,
    syncedAt: dec26Now - 5 * 60 * 1000,
    primarySource: 'kcquests_main',
    primarySourceLabel: 'kcQuests',
    catalogById: {
      965: { ...bMapByCode['2612B4'], wikiOrder: null, sectionOrder: null, endDate: null, dateRangeText: '' },
      964: { ...bMapByCode['2612B3'], wikiOrder: null, sectionOrder: null, endDate: null, dateRangeText: '' },
      963: { ...bMapByCode['2612B2'], wikiOrder: null, sectionOrder: null, endDate: null, dateRangeText: '' },
      962: { ...bMapByCode['2612B1'], wikiOrder: null, sectionOrder: null, endDate: null, dateRangeText: '' },
      314: { ...bMapByCode.Cs2, wikiOrder: null, sectionOrder: null },
      1172: { ...bMapByCode.F144, wikiOrder: null, sectionOrder: null },
      1054: { ...bMapByCode.B219, wikiOrder: null, sectionOrder: null },
    },
    latestEntries: [
      { ...bMapByCode.Cs2, wikiOrder: null, sectionOrder: null },
      { ...bMapByCode['2612B4'], wikiOrder: null, sectionOrder: null, endDate: null },
      { ...bMapByCode['2612B3'], wikiOrder: null, sectionOrder: null, endDate: null },
      { ...bMapByCode['2612B2'], wikiOrder: null, sectionOrder: null, endDate: null },
      { ...bMapByCode['2612B1'], wikiOrder: null, sectionOrder: null, endDate: null },
      { ...bMapByCode.F144, wikiOrder: null, sectionOrder: null },
      { ...bMapByCode.B219, wikiOrder: null, sectionOrder: null },
    ],
    editingSections: [],
  };
  const upgradedView = QuestSync.buildSyncedCatalogView(legacyV1State, {}, {}, dec26Now);
  assert.deepStrictEqual(
    upgradedView.smartQuests.map((q) => q.code),
    ['2612B1', '2612B2', '2612B3', '2612B4', 'Cs2', 'B219', 'F144'],
    '旧版 v1 缓存应自动升级 v2 并立刻恢复正确顺序'
  );
  assert.strictEqual(upgradedView.smartSections[0].endDate, '2026-12-27', 'v1 升级应补齐圣诞任务截止日');

  // 校验截止倒计时边界（今日截止 / 已过期 / 常驻为 null）
  assert.strictEqual(QuestSync.computeExpiryInfo('2026-12-27', '', true, Date.UTC(2026, 11, 27, 4, 0, 0)).state, 'today');
  assert.strictEqual(QuestSync.computeExpiryInfo('2026-12-27', '', true, Date.UTC(2026, 11, 29, 4, 0, 0)).state, 'expired');
  assert.strictEqual(QuestSync.computeExpiryInfo('2026-12-27', '', false, dec26Now), null);

  // 按真实 api_no 匹配 2612B1(962) 与 B219(1054)
  const liveXmasMatch = QuestSync.detectUncatalogedLiveQuests(
    {},
    {
      962: { api_no: 962, api_state: 2, api_category: 2, api_title: '【Xmas限定】Xmas健康偵察隊、抜錨です！', api_detail: '' },
      1054: { api_no: 1054, api_state: 1, api_category: 2, api_title: '改装駆逐艦「時津風改二」、前線展開せよ！', api_detail: '' },
    },
    bundledHydrated
  );
  assert.strictEqual(liveXmasMatch[0].code, '2612B1', '未收录雷达中限时任务应排在常驻任务之前');
  assert.strictEqual(liveXmasMatch[1].code, 'B219');

  // 7. AppView 同步与 UI 联动渲染测试
  const syncApp = new AppClass({
    demoPortData: MOCK_PORT_DATA,
    observedQuests: { ...MOCK_PORT_DATA.observedQuests, ...liveObserved },
  });
  await syncApp.handleSyncOnlineQuests({ fetcher: makeMockFetcher(new Set()) });
  assert(syncApp.state.questSyncState.syncedAt > 0, '组件同步后应写入 syncedAt');
  const f144Entry = syncApp.state.questSyncState.catalogById[1172];
  syncApp.toggleSyncedFactoryQuest(f144Entry);
  assert(syncApp.state.questSyncState.addedFactoryKeys.includes(f144Entry.key), '应成功加入工厂拆装');
  assert(syncApp.state.factorySelectedIds.includes(`sync_${f144Entry.key}`), '加入工厂时应自动勾选');
  syncApp.togglePinnedSortieQuest(syncApp.state.questSyncState.latestEntries.find((e) => e.code === '2612B1'));

  ['A', 'B'].forEach((lm) => {
    syncApp.setLayoutMode(lm);
    syncApp.setState({ activeTab: 'quests', questSubTab: 'sync', expandedSyncKey: f144Entry.key });
    ['smart', 'live', 'limited', 'all'].forEach((fm) => {
      syncApp.setState({ questSyncFilter: fm });
      assert.strictEqual(syncApp.render().props.className, 'kcsp-root', `模式[${lm}] 在线同步[${fm}] 渲染正常`);
    });
    syncApp.setState({ activeTab: 'planner', plannerSubTab: 'sortie', showBatchQuests: true });
    assert.strictEqual(syncApp.render().props.className, 'kcsp-root', `模式[${lm}] 出击统筹含同步任务渲染正常`);
    syncApp.setState({ activeTab: 'planner', plannerSubTab: 'factory' });
    assert.strictEqual(syncApp.render().props.className, 'kcsp-root', `模式[${lm}] 工厂拆装含同步任务渲染正常`);
  });

  syncApp.toggleSyncedFactoryQuest(f144Entry);
  assert(!syncApp.state.questSyncState.addedFactoryKeys.includes(f144Entry.key), '应成功从工厂拆装移出');
  syncApp.clearSyncedQuestCache();
  assert.strictEqual(syncApp.state.questSyncState.syncedAt, 0, '清空缓存应复位状态');
  syncApp.componentWillUnmount();

  console.log('✓ 通过：在线任务同步（真实样本解析、四源降级、未收录雷达、工厂合并与界面渲染）全部合格！');
  console.log('\n🎉 全部 16 大项自动化测试完美通过！');
})().catch((err) => {
  console.error('❌ 在线任务同步测试失败：', err);
  process.exit(1);
});
