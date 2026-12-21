/**
 * 装备爆仓「安全断舍离」清仓顾问引擎 (Feature 5)
 * 核心红线与安全守则：
 * 1. 绝对不碰穿戴中装备 (isEquipped === true)
 * 2. 绝对不碰任何带改修星级装备 (level > 0，哪怕 ★+1 也严格保护)
 * 3. 白名单制：仅对明确收录于 SAFE_SCRAP_RULES 的常规狗粮/量产装备计算溢出量；
 *    任何未收录的稀有/活动/改二/陆航/战果装备，以及高消耗改修素材（13号电探/喷进炮/大发/运输桶/三式水听/九一彻甲弹等）一律 100% 保护
 * 4. 精确对齐游戏【工廠 -> 廃棄】列表分页（10件/页），优先引导拆解「未上锁 ★0」溢出件并给出精确页码行号区间
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KCSmartScrapAdvisor = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * 常规可拆解装备白名单与明石改修安全保留定额 (keep)
   * broken: 单件废弃回收资源 [油, 弹, 钢, 铝]
   */
  const SAFE_SCRAP_RULES = {
    // ── 小口径主炮 / 高角炮 ──
    '12cm単装砲': { keep: 0, broken: [0, 1, 1, 0], note: '初始白板小炮，无核心改修需求' },
    '12.7cm単装砲': { keep: 0, broken: [0, 1, 1, 0], note: '早期单装小炮，无需占仓' },
    '12.7cm連装砲': { keep: 8, broken: [0, 1, 2, 0], note: 'B/C型炮改修与日常拆解常用，留8门周转' },
    '10cm連装高角砲': { keep: 6, broken: [0, 1, 2, 0], note: '秋月炮系改修狗粮，留6门备用' },
    '12cm単装高角砲': { keep: 2, broken: [0, 1, 1, 0], note: '海防/睦月级初始炮，留2门即可' },
    '12.7cm単装高角砲': { keep: 2, broken: [0, 1, 1, 0], note: '次要高角炮，留2门备用' },
    '12.7cm連装高角砲(後期型)': { keep: 4, broken: [0, 1, 2, 0], note: '后期型高角炮，留4门备用' },

    // ── 中口径主炮 / 副炮 ──
    '14cm単装砲': { keep: 0, broken: [0, 1, 2, 0], note: '轻巡初始炮，日常无需囤积' },
    '15.2cm単装砲': { keep: 4, broken: [0, 1, 2, 0], note: '阿贺野/部分工厂任务偶用，留4门即可' },
    '15.5cm三連装砲': { keep: 4, broken: [0, 2, 10, 0], note: '最上系量产炮，拆解高钢，留4门备用' },
    '20.3cm連装砲': { keep: 6, broken: [0, 2, 3, 0], note: '2号/3号重巡炮改修狗粮，留6门足够' },
    '12.7cm連装高角砲': { keep: 2, broken: [0, 1, 2, 0], note: '轻母/水母初始副炮，留2门即可' },
    '15.2cm連装砲': { keep: 4, broken: [0, 2, 3, 0], note: '15.2改/改二改修素材，留4门备用' },

    // ── 大口径主炮（拆解高钢来源） ──
    '35.6cm連装砲': { keep: 6, broken: [0, 4, 10, 0], note: '金刚系改修素材，拆解高钢，留6门' },
    '41cm連装砲': { keep: 6, broken: [0, 5, 12, 0], note: '长陆41系改修素材，拆解高钢，留6门' },

    // ── 鱼雷 ──
    '61cm三連装魚雷': { keep: 2, broken: [0, 1, 1, 0], note: '特型驱逐初始雷，留2根足够' },
    '61cm四連装魚雷': { keep: 3, broken: [0, 1, 2, 0], note: '四连酸低星改修偶用，留3根足够' },
    '61cm四連装(酸素)魚雷': { keep: 6, broken: [0, 2, 2, 0], note: '五连酸/后期型雷改修狗粮，留6根' },

    // ── 舰载机 / 水上机 ──
    '九六式艦戦': { keep: 2, broken: [0, 1, 0, 1], note: '低级舰战，仅少数转换任务用，留2架' },
    '零式艦戦21型': { keep: 6, broken: [0, 1, 0, 2], note: '舰战改修与月常转换素材，留6架' },
    '零式艦戦52型': { keep: 6, broken: [0, 1, 0, 3], note: '舰战改修与季常F39素材，留6架' },
    '九九式艦爆': { keep: 3, broken: [0, 1, 0, 1], note: '常规舰爆狗粮，留3架应对工厂季常' },
    '彗星': { keep: 6, broken: [0, 2, 0, 3], note: '彗星系改修与工厂任务素材，留6架' },
    '九七式艦攻': { keep: 3, broken: [0, 1, 0, 1], note: '常规舰攻狗粮，留3架备用' },
    '天山': { keep: 6, broken: [0, 2, 0, 4], note: '友永/村田队改修与工厂素材，留6架' },
    '流星': { keep: 4, broken: [0, 2, 0, 5], note: '流星改改修与工厂素材，留4架' },
    '零式水上偵察機': { keep: 6, broken: [0, 1, 0, 2], note: '水观/二式水战高频改修狗粮，留6架' },
    '瑞雲': { keep: 6, broken: [0, 2, 0, 3], note: '瑞云系改修与工厂任务素材，留6架' },

    // ── 对空机枪 ──
    '7.7mm機銃': { keep: 0, broken: [0, 1, 1, 0], note: '初始机枪，随捞随有无需占仓' },
    '12.7mm単装機銃': { keep: 2, broken: [0, 1, 1, 0], note: '低星机枪改修偶用，留2挺' },
    '25mm単装機銃': { keep: 3, broken: [0, 1, 1, 0], note: '集中机枪低段改修狗粮，留3挺' },
    '25mm連装機銃': { keep: 4, broken: [0, 1, 1, 0], note: '中段机枪改修与周常F38素材，留4挺' },
    '25mm三連装機銃': { keep: 8, broken: [0, 1, 1, 0], note: '高射装置/Bofors/集中机枪高频狗粮，留8挺' },

    // ── 对潜 / 电探 / 机关 ──
    '九四式爆雷投射機': { keep: 4, broken: [0, 2, 1, 0], note: '三式投射机改修狗粮，留4座' },
    '九五式爆雷': { keep: 3, broken: [0, 2, 0, 0], note: '二式爆雷改修狗粮，留3个' },
    '九三式水中聴音機': { keep: 4, broken: [0, 1, 1, 1], note: '三式/四式水听改修素材，留4部' },
    '21号対空電探': { keep: 5, broken: [0, 0, 5, 5], note: '21改二/大和电探素材，留5部' },
    '22号対水上電探': { keep: 5, broken: [0, 0, 5, 5], note: '22改四改修素材，留5部' },
    '改良型艦本式タービン': { keep: 3, broken: [0, 0, 10, 0], note: '仅配高温缶提速用，空闲留3个足够' },
  };

  // 明确列出的高需求保护狗粮（让老提督安心：绝不误拆喷进炮、13电探、大发、桶、彻甲弹、水观）
  const PROTECTED_FODDER_SUMMARY =
    '已自动排除全部带★改修装、穿戴装、稀有装，以及 13号电探 / 喷进炮 / 大发 / 运输桶 / 九一彻甲弹 / 水观 等高缺口改修素材';

  function formatPosRange(equipsToScrap, mode) {
    if (!equipsToScrap || equipsToScrap.length === 0) return '';
    const pts = equipsToScrap
      .map((e) => (e.freePositions ? e.freePositions[mode] : null))
      .filter(Boolean);
    if (pts.length === 0) return '空闲仓库';

    const first = pts[0];
    const last = pts[pts.length - 1];
    const prefix =
      mode === 'group' && first.groupLabel
        ? `${first.groupLabel.split('/')[0]} `
        : mode === 'all'
        ? '总表 '
        : '';

    if (pts.length === 1 || (first.page === last.page && first.row === last.row)) {
      return `${prefix}${first.page}页 ${first.row}行`;
    }
    if (first.page === last.page) {
      return `${prefix}${first.page}页 ${first.row}~${last.row}行`;
    }
    return `${prefix}${first.page}页${first.row}行~${last.page}页${last.row}行`;
  }

  /**
   * 扫描母港空闲仓库，生成安全断舍离清仓建议单
   * @param {object} portIndex Locator.buildPortIndex 生成的母港索引
   * @param {object} options { onlyUnlocked: boolean }
   */
  function analyzeSafeScrap(portIndex, options) {
    const opts = options || {};
    const onlyUnlocked = Boolean(opts.onlyUnlocked);
    const freeEquips = (portIndex && portIndex.freeEquips) || [];

    // 按日文装备名归桶，严格仅收集：未穿戴(!isEquipped) 且 无改修星级(level === 0) 且 命中白名单
    const buckets = {};
    freeEquips.forEach((eq) => {
      if (!eq || eq.isEquipped) return;
      if (Number(eq.level) > 0) return; // 硬红线：任何 ★+1 及以上装备一律不计入可拆池
      const rule = SAFE_SCRAP_RULES[eq.jpName];
      if (!rule) return;

      if (!buckets[eq.jpName]) {
        buckets[eq.jpName] = {
          jpName: eq.jpName,
          zhName: eq.zhName,
          masterId: eq.masterId,
          type2Name: eq.type2Name,
          filterGroupLabel: eq.filterGroupLabel,
          rule,
          unlockedList: [],
          lockedList: [],
        };
      }
      if (eq.locked) {
        buckets[eq.jpName].lockedList.push(eq);
      } else {
        buckets[eq.jpName].unlockedList.push(eq);
      }
    });

    const recommendations = [];
    let totalSlotsFreed = 0;
    let unlockedSlotsFreed = 0;
    const totalGain = { fuel: 0, ammo: 0, steel: 0, bauxite: 0 };

    Object.keys(buckets).forEach((jpName) => {
      const b = buckets[jpName];
      const keep = b.rule.keep;
      const lockedCount = b.lockedList.length;
      const unlockedCount = b.unlockedList.length;
      const totalZeroStarFree = lockedCount + unlockedCount;

      if (totalZeroStarFree <= keep) return;

      // 优先保留已上锁件，优先拆解未上锁且熟练度最低的件
      const sortedUnlocked = b.unlockedList.slice().sort((x, y) => {
        if (x.alv !== y.alv) return x.alv - y.alv;
        return x.rosterId - y.rosterId;
      });
      const sortedLocked = b.lockedList.slice().sort((x, y) => {
        if (x.alv !== y.alv) return x.alv - y.alv;
        return x.rosterId - y.rosterId;
      });

      const needKeepFromUnlocked = Math.max(0, keep - lockedCount);
      const scrapUnlockedCount = Math.max(0, unlockedCount - needKeepFromUnlocked);
      const scrapLockedCount = onlyUnlocked ? 0 : Math.max(0, lockedCount - keep);
      const scrapTotalCount = scrapUnlockedCount + scrapLockedCount;

      if (scrapTotalCount <= 0) return;

      const targetEquips = [
        ...sortedUnlocked.slice(0, scrapUnlockedCount),
        ...sortedLocked.slice(0, scrapLockedCount),
      ].sort((x, y) => x.rosterId - y.rosterId);

      const brk = b.rule.broken || [0, 0, 0, 0];
      const gain = {
        fuel: brk[0] * scrapTotalCount,
        ammo: brk[1] * scrapTotalCount,
        steel: brk[2] * scrapTotalCount,
        bauxite: brk[3] * scrapTotalCount,
      };

      totalSlotsFreed += scrapTotalCount;
      unlockedSlotsFreed += scrapUnlockedCount;
      totalGain.fuel += gain.fuel;
      totalGain.ammo += gain.ammo;
      totalGain.steel += gain.steel;
      totalGain.bauxite += gain.bauxite;

      recommendations.push({
        jpName: b.jpName,
        zhName: b.zhName,
        masterId: b.masterId,
        filterGroupLabel: b.filterGroupLabel,
        totalFreeZeroStar: totalZeroStarFree,
        keepQuota: keep,
        scrapCount: scrapTotalCount,
        scrapUnlockedCount,
        scrapLockedCount,
        note: b.rule.note,
        whereGroupText: formatPosRange(targetEquips, 'group'),
        whereAllText: formatPosRange(targetEquips, 'all'),
        targetRosterIds: targetEquips.map((e) => e.rosterId),
        gain,
      });
    });

    // 按可腾出槽位数降序排列（未锁可直拆多的排在更前面）
    recommendations.sort((a, b) => {
      if (b.scrapCount !== a.scrapCount) return b.scrapCount - a.scrapCount;
      if (b.scrapUnlockedCount !== a.scrapUnlockedCount) return b.scrapUnlockedCount - a.scrapUnlockedCount;
      return a.masterId - b.masterId;
    });

    return {
      recommendations,
      totalSlotsFreed,
      unlockedSlotsFreed,
      totalGain,
      protectedNote: PROTECTED_FODDER_SUMMARY,
    };
  }

  return {
    SAFE_SCRAP_RULES,
    PROTECTED_FODDER_SUMMARY,
    analyzeSafeScrap,
  };
});
