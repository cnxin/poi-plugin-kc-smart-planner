/**
 * 月度「EO 勋章海图 (1-5 ~ 7-5)」一屏进度看板与顺路任务联动模块 (Feature 4)
 * 核心能力：
 * 1. 只读解析 Poi state.info.maps（兼容击破次数血条 api_defeat_count 与 HP 血条 api_eventmap / api_now_maphp）
 * 2. 自动汇总全月 8 张 EO 图（1-5 / 1-6 / 2-5 / 3-5 / 4-5 / 5-5 / 6-5 / 7-5）：
 *    - 当前已击破 / 剩余格数、是否已斩杀
 *    - 本月已拿 / 剩余可拿「勋章数」与「战果值」
 * 3. 自动反查当前任务栏中可与该 EO 海图顺路同打的「待勾选 / 进行中」周常、月常、季常任务，并支持一键跳往该图 Diff 配装单
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KCSmartEOTracker = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EO_MAPS = [
    {
      mapId: 15,
      code: '1-5',
      name: '镇守府近海',
      defaultKills: 4,
      medals: 1,
      ranking: 75,
      extraReward: null,
      templateId: '1-5_ASW_CORE',
      stackQuestIds: [261, 265, 893], // Bw10, Bm5, Bq8
      shortTip: '4艘先制反潜海防/驱逐最短直达',
    },
    {
      mapId: 16,
      code: '1-6',
      name: '镇守府近海航路',
      defaultKills: 7,
      medals: 0,
      ranking: 75,
      extraReward: '礼物箱×1',
      templateId: '1-6_TRANSPORT',
      stackQuestIds: [861], // Bq3
      shortTip: '进港即削血，终港前1战大破进港不沉船',
    },
    {
      mapId: 25,
      code: '2-5',
      name: '冲之岛外海',
      defaultKills: 4,
      medals: 1,
      ranking: 100,
      extraReward: null,
      templateId: '2-5_BM7_COUNTER',
      altTemplateId: '2-5_BM1_FIFTH',
      stackQuestIds: [249, 266, 822, 893], // Bm1, Bm7, Bq2, Bq8
      shortTip: '推荐先配 Bm7 水反 + Bm1 第五战队顺路削2格',
    },
    {
      mapId: 35,
      code: '3-5',
      name: '北方AL海域',
      defaultKills: 4,
      medals: 1,
      ranking: 150,
      extraReward: null,
      templateId: '3-5_LIGHT_SOUTH',
      stackQuestIds: [241, 854], // Bw7, Bq5
      shortTip: '1轻巡+5驱逐走下路仅两战进Boss',
    },
    {
      mapId: 45,
      code: '4-5',
      name: '咖喱洋里兰卡岛',
      defaultKills: 5,
      medals: 1,
      ranking: 180,
      extraReward: null,
      templateId: '4-5_HARBOUR_ASSAULT',
      stackQuestIds: [893, 284], // Bq8, Bq12
      shortTip: 'Boss为陆基港湾栖姬，必带三式弹/对陆装',
    },
    {
      mapId: 55,
      code: '5-5',
      name: '萨门海域北方',
      defaultKills: 5,
      medals: 1,
      ranking: 200,
      extraReward: null,
      templateId: '5-5_SOUTH_SUB_OR_BB',
      stackQuestIds: [926, 948],
      shortTip: '大和特攻中路突破，带1先制反潜防金潜艇吸火',
    },
    {
      mapId: 65,
      code: '6-5',
      name: 'KW环礁近海海域',
      defaultKills: 6,
      medals: 1,
      ranking: 250,
      extraReward: null,
      templateId: '6-5_SOUTH_ISE_YAMATO',
      stackQuestIds: [894], // Bq9
      shortTip: '下路B-F-I-J-M免高危空袭，陆航两队集中Boss',
    },
    {
      mapId: 75,
      code: '7-5',
      name: '爪哇岛近海',
      defaultKills: 9,
      gauges: 3,
      medals: 1,
      ranking: 170,
      extraReward: null,
      templateId: '7-5_FAST_CRUISER',
      stackQuestIds: [],
      shortTip: '全高速巡洋水雷队连打 P1~P3 三血条',
    },
  ];

  function normalizeRawMaps(rawMaps) {
    const byId = {};
    if (!rawMaps || typeof rawMaps !== 'object') return byId;
    const list = Array.isArray(rawMaps) ? rawMaps : Object.values(rawMaps);
    list.forEach((m) => {
      if (!m || typeof m !== 'object') return;
      const id = Number(m.api_id || m.id || 0);
      if (id > 0) byId[id] = m;
    });
    return byId;
  }

  /**
   * 评估本月全部 EO 海图状态与顺路任务
   */
  function evaluateEoProgress(rawMaps, questResolution, eoManualOverrides) {
    const mapById = normalizeRawMaps(rawMaps);
    const overrides = eoManualOverrides || {}; // { [mapId]: 'cleared' | 'active' }
    const qMap = (questResolution && questResolution.questMapById) || {};
    const hasLiveMapData = Object.keys(mapById).length > 0;

    let remainingMedals = 0;
    let earnedMedals = 0;
    let remainingRanking = 0;
    let earnedRanking = 0;
    let clearedCount = 0;

    const rows = EO_MAPS.map((eo) => {
      const m = mapById[eo.mapId] || null;
      let cleared = Boolean(m && Number(m.api_cleared) === 1);
      let gaugeText = `0 / ${eo.defaultKills} 格`;
      let remainingKills = eo.defaultKills;

      if (m) {
        if (cleared) {
          remainingKills = 0;
          gaugeText = '本月已斩杀';
        } else if (typeof m.api_defeat_count === 'number') {
          const reqKills = Number(m.api_required_defeat_count || eo.defaultKills);
          const doneKills = Math.min(reqKills, Math.max(0, Number(m.api_defeat_count)));
          remainingKills = Math.max(1, reqKills - doneKills);
          const gNum = Number(m.api_gauge_num || 1);
          const gPrefix = eo.gauges && eo.gauges > 1 ? `P${gNum} ` : '';
          gaugeText = `${gPrefix}已削 ${doneKills}/${reqKills}（剩 ${remainingKills} 格）`;
        } else {
          const ev = m.api_eventmap || m;
          const nowHp = Number(ev.api_now_maphp ?? m.api_now_maphp ?? 0);
          const maxHp = Number(ev.api_max_maphp ?? m.api_max_maphp ?? 0);
          if (maxHp > 0) {
            const gNum = Number(m.api_gauge_num || 1);
            const gPrefix = eo.gauges && eo.gauges > 1 ? `P${gNum}/${eo.gauges} ` : '';
            const estKills = Math.max(1, Math.ceil((nowHp / maxHp) * (eo.gauges ? 3 : eo.defaultKills)));
            remainingKills = estKills;
            gaugeText = `${gPrefix}HP ${nowHp}/${maxHp}`;
          }
        }
      } else {
        gaugeText = `共 ${eo.defaultKills} 格`;
      }

      // 支持用户手动切换「已斩杀 / 未斩杀」覆盖
      if (overrides[eo.mapId] === 'cleared') {
        cleared = true;
        remainingKills = 0;
        gaugeText = '已手动标为斩杀';
      } else if (overrides[eo.mapId] === 'active' && cleared) {
        cleared = false;
        remainingKills = eo.defaultKills;
        gaugeText = `待攻克（共 ${eo.defaultKills} 格）`;
      }

      if (cleared) {
        clearedCount += 1;
        earnedMedals += eo.medals;
        earnedRanking += eo.ranking;
      } else {
        remainingMedals += eo.medals;
        remainingRanking += eo.ranking;
      }

      // 检查可顺路叠吃的周期任务
      const stackableQuests = [];
      let preferTemplateId = eo.templateId;
      eo.stackQuestIds.forEach((qid) => {
        const qObj = qMap[qid];
        if (qObj && (qObj.status === 'active' || qObj.status === 'unlocked')) {
          stackableQuests.push({
            api_no: qObj.api_no,
            code: qObj.code,
            name: qObj.name,
            status: qObj.status,
          });
          if (eo.code === '2-5' && qid === 249 && eo.altTemplateId) {
            preferTemplateId = eo.altTemplateId;
          }
        }
      });

      return {
        ...eo,
        cleared,
        remainingKills,
        gaugeText,
        preferTemplateId,
        stackableQuests,
        rewardSummary:
          eo.medals > 0
            ? `勋章×${eo.medals} + 战果${eo.ranking}`
            : `${eo.extraReward} + 战果${eo.ranking}`,
      };
    });

    return {
      rows,
      hasLiveMapData,
      clearedCount,
      totalCount: EO_MAPS.length,
      earnedMedals,
      remainingMedals,
      earnedRanking,
      remainingRanking,
    };
  }

  return {
    EO_MAPS,
    evaluateEoProgress,
  };
});
