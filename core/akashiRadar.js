/**
 * 明石工坊 (https://akashi-list.me/) 全量 383 项改修联动雷达 (v1.6 完整版)
 * 核心能力：
 * 1. 完整接入 akashi-list.me 全部 383 件可改修装备与 420+ 条改修/进化分支（含多分支进化，如大发 -> 89战车 / 特大发 / 武装大发）
 * 2. 自动按日本时间 (JST, UTC+9) 星期匹配值班表，支持「明石单舰可改(无二号舰要求)」与精确二号舰 ID/改造形态核验
 * 3. 双轨消耗精算：完整展示「开发资材 通常(必成) / 螺丝 通常(必成)」，同时校验空闲 ★0 装备狗粮与特殊道具（战斗详报/新型火炮/新型航空/新型兵装/熟练搭乘员/海外技术）真实库存
 * 4. 内置「主力推荐 (おすすめ) vs 全部装备」切换、9 大装备分类筛选、上位进化 (★max 更新) 识别及一键跳转 https://akashi-list.me/#wXXX 官方详情页
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./akashiData'),
      require('./locatorEngine'),
      require('./nameTranslator')
    );
  } else {
    root.KCSmartAkashiRadar = factory(
      root.KCSmartAkashiData,
      root.KCSmartLocator,
      root.KCSmartTranslator
    );
  }
})(typeof self !== 'undefined' ? self : this, function (AkashiData, Locator, Translator) {
  'use strict';

  const JST_DAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  const CAT_SHORT_LABELS = {
    gun_s: '小口径',
    gun_ml: '中大炮',
    torp: '鱼雷',
    aircraft: '飞机',
    seaplane: '水战侦',
    radar: '电探',
    asw: '对潜',
    dlc: '大发陆',
    misc: '特殊',
  };

  // 参考 akashi-list.me「おすすめ」高实战价值主力装备池（默认优先展示，避免白板小炮淹没视线）
  const RECOMMENDED_IDS = new Set([
    // 小口径/高角
    63, 91, 122, 266, 267, 294, 295, 296, 297, 366, 379, 382, 468, 502, 529,
    // 中口径/大口径/彻甲/三式弹
    50, 90, 139, 357, 407, 474,
    76, 103, 104, 105, 114, 131, 161, 172, 190, 192, 231, 236, 276, 290, 292, 318, 330, 331, 332, 381, 399, 400, 429, 465, 494, 495,
    35, 36, 116, 317, 365, 470,
    // 鱼雷/甲标/潜艇雷
    15, 41, 58, 125, 179, 213, 214, 285, 286, 309, 341, 376, 377, 383, 440, 441, 442, 443, 515,
    // 舰战/舰攻/舰爆/陆航
    21, 22, 52, 53, 55, 93, 96, 97, 99, 110, 144, 152, 157, 158, 159, 168, 169, 170, 185, 186, 187, 205, 219, 221, 222, 224, 242, 243, 249, 252, 271, 277, 305, 336, 353, 372, 373, 374, 391, 392, 424, 425, 466,
    // 水战/水侦/水爆/大艇
    26, 59, 62, 79, 80, 102, 115, 118, 138, 163, 164, 165, 166, 171, 178, 215, 216, 217, 237, 238, 239, 304, 322, 323, 367, 368, 369, 370, 371, 469, 487,
    // 电探/测距仪
    27, 28, 29, 30, 31, 32, 88, 89, 106, 124, 141, 142, 240, 278, 279, 315, 410, 411, 460, 466,
    // 对潜
    45, 47, 69, 132, 149, 226, 227, 260, 261, 262, 287, 288, 324, 325, 346, 347, 378, 438, 449, 472, 488,
    // 大发/内火/火箭/运输
    68, 126, 166, 167, 193, 230, 274, 348, 355, 408, 409, 436, 446, 482, 496, 497, 498, 499,
    // 机枪/高射/探照灯/见张/装甲/司令部
    74, 91, 120, 121, 129, 131, 140, 173, 191, 203, 204, 229, 412, 467,
  ]);

  function getCurrentJstDay(nowMs) {
    const ms = typeof nowMs === 'number' ? nowMs : Date.now();
    const jstDate = new Date(ms + 9 * 3600 * 1000);
    return jstDate.getUTCDay(); // 0(周日) .. 6(周六)
  }

  function getAkashiListUrl(equipId) {
    const padded = String(Number(equipId) || 0).padStart(3, '0');
    return `https://akashi-list.me/#w${padded}`;
  }

  function shortShipLoc(ship, sortMode) {
    const loc = Locator.formatShipLocation(ship, sortMode);
    if (loc.fleetBadge) return loc.fleetBadge.replace(' (远征中锁死!)', ' 远征中');
    return (loc.primary || '')
      .replace(/^\[(.+?)Tab·Lv顺\]\s*/, '$1 ')
      .replace(/^\[(.+?)\]\s*/, '$1 ')
      .replace(/第\s*(\d+)\s*页\s*[·\s]*第\s*(\d+)\s*行/, '$1页 $2行');
  }

  function extractScrewsAndDevMats(rawData) {
    const res = (rawData && rawData.resources) || null;
    const useitems = (rawData && rawData.useitems) || {};
    let screws = null;
    let devMats = null;

    if (Array.isArray(res) && res.length >= 8) {
      devMats = Number(res[6]);
      screws = Number(res[7]);
    }
    if (screws === null && useitems[4] && typeof useitems[4].api_count === 'number') {
      screws = Number(useitems[4].api_count);
    }
    if (devMats === null && useitems[3] && typeof useitems[3].api_count === 'number') {
      devMats = Number(useitems[3].api_count);
    }
    return { screws, devMats, useitems };
  }

  function resolveEquipZhName(equipId, portIndex) {
    const mst = portIndex && portIndex.mstEquips && portIndex.mstEquips[equipId];
    const isLiveFullMaster = portIndex && portIndex.mstEquips && Object.keys(portIndex.mstEquips).length > 150;
    const jp =
      (isLiveFullMaster && mst && mst.api_name) ||
      AkashiData.ITEM_ID_TO_JP[equipId] ||
      (mst && mst.api_name) ||
      `装备#${equipId}`;
    return { jp, zh: Translator.toZhEquipName(jp) };
  }

  /**
   * 评估某阶段消耗品列表是否充足
   */
  function evaluateStageConsumables(stageTuple, selfJpName, targetEquip, freeZeroStarByJp, useitems, portIndex) {
    if (!stageTuple) return null;
    const [dev, devS, scr, scrS, consArr] = stageTuple;
    const parts = [];
    let allOk = true;

    (consArr || []).forEach(([cid, cnt, ctype]) => {
      if (cnt <= 0) return;
      if (ctype === 1) {
        const uName = AkashiData.USEITEM_NAMES[cid] || `特殊资材#${cid}`;
        // 若用户未同步到特殊道具字段则仅在明确存在 useitems 记录时判定库存
        const hasUseitemData = useitems && Object.keys(useitems).length > 2;
        const owned = useitems && useitems[cid] && typeof useitems[cid].api_count === 'number'
          ? Number(useitems[cid].api_count)
          : hasUseitemData
          ? 0
          : null;
        const ok = owned === null ? true : owned >= cnt;
        if (!ok) allOk = false;
        parts.push({
          isUseitem: true,
          name: uName,
          req: cnt,
          owned,
          ok,
          text: owned !== null ? `${uName}×${cnt}(存${owned})` : `${uName}×${cnt}`,
        });
      } else {
        const { jp: fodJp, zh: fodZh } = resolveEquipZhName(cid, portIndex);
        const rawFree = freeZeroStarByJp[fodJp] || 0;
        const selfDeduct =
          targetEquip &&
          !targetEquip.isEquipped &&
          targetEquip.level === 0 &&
          fodJp === selfJpName
            ? 1
            : 0;
        const owned = Math.max(0, rawFree - selfDeduct);
        const ok = owned >= cnt;
        if (!ok) allOk = false;
        parts.push({
          isUseitem: false,
          name: fodZh,
          req: cnt,
          owned,
          ok,
          text: `${fodZh}×${cnt}(库${owned})`,
        });
      }
    });

    return {
      dev,
      devSure: devS,
      screw: scr,
      screwSure: scrS,
      parts,
      fodderSummary: parts.length === 0 ? '免狗粮' : parts.map((p) => p.text).join(' + '),
      allOk,
    };
  }

  /**
   * 评估指定星期下全量 383 项明石工坊改修条目与母港库存匹配状态
   */
  function evaluateTodayAkashi(portIndex, rawData, options) {
    const opts = options || {};
    const jstToday = getCurrentJstDay(opts.nowMs);
    const day = typeof opts.dayOverride === 'number' ? opts.dayOverride : jstToday;
    const dayBit = 1 << day;
    const sortMode = opts.sortMode || 'lv';

    const ships = (portIndex && portIndex.ships) || [];
    const equips = (portIndex && portIndex.equips) || [];
    const freeEquips = (portIndex && portIndex.freeEquips) || [];
    const isLiveFullShipMaster =
      portIndex && portIndex.mstShips && Object.keys(portIndex.mstShips).length > 150;

    // 1. 查找工作舰明石
    const akashiShip =
      ships
        .filter((s) => s.jpName === '明石' || s.jpName.startsWith('明石改'))
        .sort((a, b) => b.lv - a.lv)[0] || null;

    const { screws, devMats, useitems } = extractScrewsAndDevMats(rawData);

    // 2. 预建装备按日文名分组池 & 空闲 ★0 狗粮计数表
    const equipsByJp = {};
    equips.forEach((e) => {
      if (!equipsByJp[e.jpName]) equipsByJp[e.jpName] = [];
      equipsByJp[e.jpName].push(e);
    });

    const freeZeroStarByJp = {};
    freeEquips.forEach((e) => {
      if (e.level === 0 && !e.isEquipped) {
        freeZeroStarByJp[e.jpName] = (freeZeroStarByJp[e.jpName] || 0) + 1;
      }
    });

    // 3. 逐条扫描全量 383 项明石工坊数据
    const items = [];

    AkashiData.FULL_AKASHI_ITEMS.forEach((entry) => {
      const equipId = entry.id;
      const jpName = entry.jp;
      const zhName = Translator.toZhEquipName(jpName);
      const isRecommended = RECOMMENDED_IDS.has(equipId);
      const allOwnedCopies = equipsByJp[jpName] || [];

      entry.r.forEach((route, rIdx) => {
        // 筛选当日值班的二号舰规则
        const activeHelpers = route.h.filter(([mask]) => (mask & dayBit) !== 0);
        if (activeHelpers.length === 0) return;

        let noHelperRequired = false;
        const allowedShipIdSet = new Set();
        const allowedShipJpSet = new Set();
        const helperTextSet = new Set();

        activeHelpers.forEach(([, sids, hText]) => {
          if ((!sids || sids.length === 0) && hText.startsWith('無')) {
            noHelperRequired = true;
          } else {
            if (hText) helperTextSet.add(Translator.toZhShipName(hText));
            (sids || []).forEach((sid) => {
              allowedShipIdSet.add(sid);
              if (AkashiData.SHIP_ID_TO_JP[sid]) {
                allowedShipJpSet.add(AkashiData.SHIP_ID_TO_JP[sid]);
              }
            });
            if ((!sids || sids.length === 0) && hText) {
              allowedShipJpSet.add(hText);
            }
          }
        });

        // 在母港匹配二号舰
        let bestHelper = null;
        if (!noHelperRequired) {
          const matchedShips = ships
            .filter((s) => {
              if (isLiveFullShipMaster && allowedShipIdSet.has(s.masterId)) return true;
              if (allowedShipJpSet.has(s.jpName)) return true;
              if (allowedShipIdSet.size === 0) {
                for (const hJp of allowedShipJpSet) {
                  if (s.jpName === hJp || s.jpName.startsWith(hJp)) return true;
                }
              }
              return false;
            })
            .sort((a, b) => {
              if (a.onExpedition !== b.onExpedition) return Number(a.onExpedition) - Number(b.onExpedition);
              return b.lv - a.lv;
            });
          bestHelper = matchedShips[0] || null;
        }

        const helperOk = noHelperRequired || Boolean(bestHelper);

        // 判断该路线最大可改星级（绝大部分为10；如水雷见张无 s2 则上限为 6）
        const maxImproveCap = route.s2 ? 10 : route.s1 ? 6 : 0;

        // 查找未满上限的可改副本：优先挑「当前阶段狗粮充足」的件，再按星级降序
        const improvableCopies = allOwnedCopies
          .filter((e) => e.level < maxImproveCap && !e.onExpedition)
          .sort((a, b) => b.level - a.level);

        function testCopyOk(cand) {
          const stTuple = cand.level >= 6 ? route.s2 : route.s1;
          const ev = evaluateStageConsumables(stTuple, jpName, cand, freeZeroStarByJp, useitems, portIndex);
          return Boolean(ev && ev.allOk);
        }

        const targetImpCopy =
          improvableCopies.find((c) => testCopyOk(c)) ||
          improvableCopies[0] ||
          null;

        // 检查是否存在 ★max 可上位进化 (upgrade) 副本
        const maxCopies = allOwnedCopies.filter((e) => e.level >= 10 && !e.onExpedition);
        const hasUpgradeRoute = Array.isArray(route.upg) && route.upg[0] > 0;
        const upgTargetMeta = hasUpgradeRoute ? resolveEquipZhName(route.upg[0], portIndex) : null;

        let status = 'catalog_only'; // 'actionable' | 'upgradeable' | 'lack_mat' | 'lack_helper' | 'all_max' | 'catalog_only'
        let activeStageEval = null;
        let stageLabel = '';
        let targetEquip = null;

        if (targetImpCopy) {
          targetEquip = targetImpCopy;
          const isStage2 = targetImpCopy.level >= 6;
          const stTuple = isStage2 ? route.s2 : route.s1;
          activeStageEval = evaluateStageConsumables(
            stTuple,
            jpName,
            targetImpCopy,
            freeZeroStarByJp,
            useitems,
            portIndex
          );
          stageLabel = `★+${targetImpCopy.level} → ★+${targetImpCopy.level + 1}`;
          const scrOk =
            screws === null || !activeStageEval || screws >= activeStageEval.screw;
          const devOk =
            devMats === null || !activeStageEval || devMats >= activeStageEval.dev;

          if (!helperOk) {
            status = 'lack_helper';
          } else if (activeStageEval && activeStageEval.allOk && scrOk && devOk) {
            status = 'actionable';
          } else {
            status = 'lack_mat';
          }
        } else if (maxCopies.length > 0 && hasUpgradeRoute) {
          targetEquip = maxCopies[0];
          const upgTuple = route.upg.slice(2); // [dev, devS, scr, scrS, cons]
          activeStageEval = evaluateStageConsumables(
            upgTuple,
            jpName,
            targetEquip,
            freeZeroStarByJp,
            useitems,
            portIndex
          );
          const nextLvTxt = route.upg[1] > 0 ? ` ★+${route.upg[1]}` : '';
          stageLabel = `★max 进化 → ${upgTargetMeta.zh}${nextLvTxt}`;
          const scrOk = screws === null || !activeStageEval || screws >= activeStageEval.screw;
          if (helperOk && activeStageEval && activeStageEval.allOk && scrOk) {
            status = 'upgradeable';
          } else {
            status = helperOk ? 'lack_mat' : 'lack_helper';
          }
        } else if (allOwnedCopies.length > 0) {
          status = 'all_max';
          activeStageEval = evaluateStageConsumables(
            route.s1 || route.s2,
            jpName,
            null,
            freeZeroStarByJp,
            useitems,
            portIndex
          );
          stageLabel = `已有 ${allOwnedCopies.length} 件均已满星`;
        } else {
          status = 'catalog_only';
          activeStageEval = evaluateStageConsumables(
            route.s1 || route.s2,
            jpName,
            null,
            freeZeroStarByJp,
            useitems,
            portIndex
          );
          stageLabel = route.s1 ? '★0~5 阶段' : '改修班表';
        }

        const helperNeedText = noHelperRequired
          ? '明石单舰可改'
          : Array.from(helperTextSet).slice(0, 3).join(' / ') || '指定二号舰';

        const upgradeBadge = upgTargetMeta ? `可进化: ${upgTargetMeta.zh}` : null;
        const targetWhere = targetEquip
          ? Locator.formatEquipLocation(targetEquip, null, sortMode).badgeText
          : '';

        items.push({
          id: `${equipId}_r${rIdx}`,
          equipId,
          jpName,
          zhName,
          cat: entry.cat,
          catLabel: CAT_SHORT_LABELS[entry.cat] || '其他',
          isRecommended,
          isLimited: Boolean(entry.lim),
          akashiUrl: getAkashiListUrl(equipId),
          status,
          ownedCount: allOwnedCopies.length,
          targetEquip,
          targetWhere,
          stageLabel,
          upgradeBadge,
          upgTargetZh: upgTargetMeta ? upgTargetMeta.zh : '',
          screwCost: activeStageEval ? activeStageEval.screw : 0,
          screwSureCost: activeStageEval ? activeStageEval.screwSure : 0,
          devCost: activeStageEval ? activeStageEval.dev : 0,
          devSureCost: activeStageEval ? activeStageEval.devSure : 0,
          fodderSummary: activeStageEval ? activeStageEval.fodderSummary : '免狗粮',
          fodderOk: activeStageEval ? activeStageEval.allOk : true,
          screwsOk:
            screws === null || !activeStageEval || screws >= activeStageEval.screw,
          noHelperRequired,
          helperShip: bestHelper
            ? {
                rosterId: bestHelper.rosterId,
                zhName: bestHelper.zhName,
                lv: bestHelper.lv,
                whereText: shortShipLoc(bestHelper, sortMode),
              }
            : null,
          requiredHelperHint: helperNeedText,
        });
      });
    });

    const rankMap = {
      actionable: 0,
      upgradeable: 1,
      lack_mat: 2,
      lack_helper: 3,
      all_max: 4,
      catalog_only: 5,
    };

    items.sort((a, b) => {
      if (rankMap[a.status] !== rankMap[b.status]) {
        return rankMap[a.status] - rankMap[b.status];
      }
      if (a.isRecommended !== b.isRecommended) {
        return Number(b.isRecommended) - Number(a.isRecommended);
      }
      const lvA = a.targetEquip ? a.targetEquip.level : -1;
      const lvB = b.targetEquip ? b.targetEquip.level : -1;
      if (lvA !== lvB) return lvB - lvA;
      return a.equipId - b.equipId;
    });

    const counts = {
      actionable: items.filter((x) => x.status === 'actionable').length,
      actionableRec: items.filter((x) => x.status === 'actionable' && x.isRecommended).length,
      upgradeable: items.filter((x) => x.status === 'upgradeable').length,
      lackMatOrHelper: items.filter((x) => x.status === 'lack_mat' || x.status === 'lack_helper').length,
      totalTodayRoutes: items.length,
    };

    return {
      day,
      dayLabel: JST_DAY_LABELS[day] || '今日',
      isRealToday: day === jstToday,
      jstToday,
      akashiInfo: akashiShip
        ? {
            owned: true,
            zhName: akashiShip.zhName,
            lv: akashiShip.lv,
            whereText: shortShipLoc(akashiShip, sortMode),
          }
        : { owned: false, zhName: '明石', whereText: '母港暂无明石' },
      screws,
      devMats,
      items,
      counts,
    };
  }

  return {
    JST_DAY_LABELS,
    AKASHI_CATEGORIES: AkashiData.AKASHI_CATEGORIES,
    RECOMMENDED_IDS,
    getCurrentJstDay,
    getAkashiListUrl,
    evaluateTodayAkashi,
  };
});
