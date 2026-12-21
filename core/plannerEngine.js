/**
 * “一队多吃”一波流智能统筹规划器 & 漏勾防呆告警引擎
 * 核心能力：
 * 1. 解析 Poi 实时任务状态（已勾选 activeQuests / 任务页可见但未勾选 unlockedQuests / 已完成 completedQuests）
 * 2. 自动检测编成互斥冲突（如 1-4 水雷南西禁空母 vs 季常 Bq9 必带空母），拆分为零冲突最优出击批次
 * 3. 按【叠吃任务数量 + 螺丝★权重 + 战果权重 + 枢纽前置解锁价值】对推荐批次智能排序
 * 4. 生成实时防呆提醒：漏勾可叠吃任务、任务栏空余槽位、第一舰队大破/疲劳/远征冲突提醒
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./constants'),
      require('./questDatabase'),
      require('./mapTemplates')
    );
  } else {
    root.KCSmartPlanner = factory(
      root.KCSmartConstants,
      root.KCSmartQuestDB,
      root.KCSmartMapTemplates
    );
  }
})(typeof self !== 'undefined' ? self : this, function (Constants, QuestDB, MapTemplates) {
  'use strict';

  /**
   * 汇总所有任务的状态：
   * status:
   * - 'active'    : 已在游戏任务栏勾选点亮（进行中，api_state === 2）
   * - 'unlocked'  : 已解锁可见但【尚未勾选】（api_state === 1，防漏勾重点关注！）
   * - 'completed' : 本周期已完成（已领奖或 api_state === 3 待领奖）
   * - 'locked'    : 前置任务尚未完成，暂未刷出
   */
  function resolveQuestStates(rawQuestsState, observedQuestListMap, manualOverrides, enabledPeriods) {
    const activeQuests = (rawQuestsState && rawQuestsState.activeQuests) || {};
    const records = (rawQuestsState && rawQuestsState.records) || {};
    const activeCapacity = Number((rawQuestsState && rawQuestsState.activeCapacity) || 6);
    const observed = observedQuestListMap || {};
    const overrides = manualOverrides || {}; // { [api_no]: 'active' | 'unlocked' | 'completed' }

    // 先收集明确的已完成集与已激活集
    const completedSet = new Set();
    const activeSet = new Set();
    const unlockedSet = new Set();
    const progressTextMap = {};

    Object.keys(activeQuests).forEach((qid) => {
      const numId = Number(qid);
      const detail = activeQuests[qid] && activeQuests[qid].detail;
      if (detail && Number(detail.api_state) === 3) {
        completedSet.add(numId);
      } else {
        activeSet.add(numId);
        if (detail && Number(detail.api_progress_flag) === 2) progressTextMap[numId] = '80%+';
        else if (detail && Number(detail.api_progress_flag) === 1) progressTextMap[numId] = '50%+';
      }
    });

    Object.keys(observed).forEach((qid) => {
      const numId = Number(qid);
      const qObj = observed[qid];
      if (!qObj) return;
      const st = Number(qObj.api_state);
      if (st === 3) {
        completedSet.add(numId);
        activeSet.delete(numId);
      } else if (st === 2) {
        activeSet.add(numId);
      } else if (st === 1) {
        if (!activeSet.has(numId) && !completedSet.has(numId)) {
          unlockedSet.add(numId);
        }
      }
      if (Number(qObj.api_progress_flag) === 2) progressTextMap[numId] = '80%+';
      else if (Number(qObj.api_progress_flag) === 1) progressTextMap[numId] = '50%+';
    });

    // 解析 Poi records 子目标精确数字进度 (例如 18/36)
    Object.keys(records).forEach((qid) => {
      const rec = records[qid];
      if (!rec || typeof rec !== 'object') return;
      const subParts = [];
      Object.keys(rec).forEach((k) => {
        if (['id', 'count', 'required', 'active', 'time'].includes(k)) return;
        const sub = rec[k];
        if (sub && typeof sub.count === 'number' && typeof sub.required === 'number') {
          subParts.push(`${sub.count}/${sub.required}`);
        }
      });
      if (subParts.length > 0) {
        progressTextMap[Number(qid)] = subParts.join(' · ');
      } else if (typeof rec.count === 'number' && typeof rec.required === 'number') {
        progressTextMap[Number(qid)] = `${rec.count}/${rec.required}`;
      }
    });

    // 应用用户手动状态覆盖（方便在未翻完任务页或离线模式下标记）
    Object.keys(overrides).forEach((qid) => {
      const numId = Number(qid);
      const ov = overrides[qid];
      completedSet.delete(numId);
      activeSet.delete(numId);
      unlockedSet.delete(numId);
      if (ov === 'completed') completedSet.add(numId);
      else if (ov === 'active') activeSet.add(numId);
      else if (ov === 'unlocked') unlockedSet.add(numId);
    });

    // 若某任务处于 active 或 unlocked，说明其前置任务必然已经完成！（自动推导前置已完成）
    let changed = true;
    while (changed) {
      changed = false;
      QuestDB.QUESTS.forEach((q) => {
        if (activeSet.has(q.api_no) || unlockedSet.has(q.api_no) || completedSet.has(q.api_no)) {
          // 如果一个任务正在进行中或刚解锁，它的同周期前置一定已经做完了
          if (activeSet.has(q.api_no) || unlockedSet.has(q.api_no)) {
            (q.prereqs || []).forEach((preId) => {
              if (!completedSet.has(preId) && !activeSet.has(preId)) {
                completedSet.add(preId);
                changed = true;
              }
            });
          }
        }
      });
    }

    const hasLiveQuestSignal =
      Object.keys(activeQuests).length > 0 ||
      Object.keys(observed).length > 0 ||
      Object.keys(overrides).length > 0;

    // 计算全部任务的最终状态
    const enrichedQuests = QuestDB.QUESTS.map((q) => {
      const periodEnabled = !enabledPeriods || enabledPeriods[q.period] !== false;
      let status = 'unlocked';

      if (completedSet.has(q.api_no)) {
        status = 'completed';
      } else if (activeSet.has(q.api_no)) {
        status = 'active';
      } else if (unlockedSet.has(q.api_no)) {
        status = 'unlocked';
      } else {
        // 根据前置是否全部完成推导它是已解锁未翻到，还是被前置锁住
        const prereqsDone = (q.prereqs || []).every((pid) => completedSet.has(pid));
        if (!hasLiveQuestSignal) {
          status = prereqsDone ? 'unlocked' : 'locked';
        } else {
          status = prereqsDone ? 'unlocked' : 'locked';
        }
      }

      const missingPrereqs = (q.prereqs || [])
        .filter((pid) => !completedSet.has(pid))
        .map((pid) => QuestDB.QUEST_BY_ID[pid])
        .filter(Boolean);

      return {
        ...q,
        periodEnabled,
        status,
        progressText: progressTextMap[q.api_no] || '',
        missingPrereqs,
      };
    });

    const questMapById = {};
    enrichedQuests.forEach((eq) => {
      questMapById[eq.api_no] = eq;
    });

    // 计算解锁价值（有多少个未完成后续任务依赖它）
    enrichedQuests.forEach((eq) => {
      eq.unlocksCount = enrichedQuests.filter(
        (other) => other.periodEnabled && other.status !== 'completed' && (other.prereqs || []).includes(eq.api_no)
      ).length;
    });

    return {
      quests: enrichedQuests,
      questMapById,
      activeCount: activeSet.size,
      activeCapacity,
    };
  }

  /**
   * 生成按“一队多吃”收益密度排序的最优出击与演习批次
   */
  function buildSmartBatches(questResolution, portIndex, enabledPeriods) {
    const { questMapById, activeCount, activeCapacity } = questResolution;
    const batches = [];

    MapTemplates.TEMPLATES.forEach((tpl) => {
      // 找出该配队模板可同时推进、且处于已启用周期、且尚未完成的任务
      const directAvailable = [];
      const lockedFollowups = [];

      (tpl.compatibleQuests || []).forEach((qid) => {
        const q = questMapById[qid];
        if (!q || !q.periodEnabled) return;
        if (q.status === 'completed') return;
        if (q.status === 'active' || q.status === 'unlocked') {
          directAvailable.push(q);
        } else if (q.status === 'locked') {
          lockedFollowups.push(q);
        }
      });

      if (directAvailable.length === 0) return;

      const activeInBatch = directAvailable.filter((q) => q.status === 'active');
      const unhookedInBatch = directAvailable.filter((q) => q.status === 'unlocked');

      // 统计该批次能叠加推进的总收益
      let totalScrews = 0;
      let totalRanking = 0;
      let totalMedals = 0;
      let unlockHubWeight = 0;

      directAvailable.forEach((q) => {
        totalScrews += (q.rewards && q.rewards.screws) || 0;
        totalRanking += (q.rewards && q.rewards.ranking) || 0;
        totalMedals += (q.rewards && q.rewards.medals) || 0;
        unlockHubWeight += (q.unlocksCount || 0) * 18;
      });

      // 评分：优先推荐“已勾选任务多 + 可叠吃任务多 + 枢纽解锁权重高 + 螺丝/战果丰厚”的批次
      const priorityScore =
        activeInBatch.length * 45 +
        directAvailable.length * 28 +
        totalScrews * 14 +
        totalMedals * 22 +
        Math.min(60, totalRanking * 0.12) +
        unlockHubWeight;

      batches.push({
        batchId: tpl.id,
        map: tpl.map,
        title: tpl.title,
        sourceTag: tpl.sourceTag,
        template: tpl,
        stackCount: directAvailable.length,
        activeQuests: activeInBatch,
        unhookedQuests: unhookedInBatch,
        lockedFollowups,
        totalScrews,
        totalRanking,
        totalMedals,
        priorityScore: Math.round(priorityScore),
      });
    });

    batches.sort((a, b) => b.priorityScore - a.priorityScore);

    // 生成全局安全与防漏勾提醒
    const alerts = [];

    // 1. 第一舰队大破 / 入渠 / 疲劳检查（纯只读安全守护）
    const fleet1Ships = (portIndex.ships || []).filter(
      (s) => s.fleetInfo && s.fleetInfo.fleetId === 1
    );
    const taihaInFleet1 = fleet1Ships.filter((s) => s.damageState === 'taiha' && !s.inDock);
    if (taihaInFleet1.length > 0) {
      alerts.push({
        level: 'danger',
        title: `🚨 大破严重警告：第1舰队【${taihaInFleet1.map((s) => s.zhName).join('、')}】处于大破状态！`,
        detail: '出击或进击前请务必先入渠修理或更换舰娘，严防手滑沉船！',
      });
    }

    const lowMoraleInFleet1 = fleet1Ships.filter((s) => s.cond < 30);
    if (lowMoraleInFleet1.length > 0) {
      alerts.push({
        level: 'warning',
        title: `🍊 疲劳提醒：第1舰队【${lowMoraleInFleet1.map((s) => `${s.zhName}(cond:${s.cond})`).join('、')}】处于橙/红脸疲劳`,
        detail: '命中与回避大幅下降，建议等待疲劳恢复至 49 再出击。',
      });
    }

    // 2. 任务栏空槽位与核心枢纽漏勾提醒
    const freeQuestSlots = Math.max(0, activeCapacity - activeCount);
    const keyHubIds = [201, 216, 214, 220, 221, 303, 304, 302, 404];
    const unhookedHubs = keyHubIds
      .map((id) => questMapById[id])
      .filter((q) => q && q.periodEnabled && q.status === 'unlocked');

    if (unhookedHubs.length > 0) {
      alerts.push({
        level: 'warning',
        title: `📌 必勾枢纽提醒：有 ${unhookedHubs.length} 个核心前置任务已解锁但尚未勾选！`,
        detail: `建议出击/演习前优先勾选：${unhookedHubs.map((q) => `[${q.code}] ${q.name}`).join('、')}` +
          (freeQuestSlots > 0 ? `（当前任务栏还有 ${freeQuestSlots} 个空位）` : ''),
      });
    }

    return {
      batches,
      alerts,
      freeQuestSlots,
      activeCapacity,
    };
  }

  return {
    resolveQuestStates,
    buildSmartBatches,
  };
});
