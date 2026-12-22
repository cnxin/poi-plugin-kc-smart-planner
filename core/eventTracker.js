/**
 * 镇守府通用「限时活动道具账本 & 提醒引擎」
 * 支持秋刀鱼祭、节分豆、菱饼、梅雨晴天娃娃、万圣节南瓜及任意自定义收集活动：
 * 1. 自动从 Poi `info.useitems` + `const.$useitems` 只读同步背包持有数（优先按道具名匹配，不依赖可能变动的硬编码 ID）
 * 2. 精确区分三类需求：
 *    - consume_quest：消耗型任务（领奖扣除道具，累加；关联 questId 后监听 clearitemget 自动扣除）
 *    - hold_quest：持有判定任务（领奖不扣道具，取未完成最大值，并触发防提前消耗锁定）
 *    - exchange：商店/活动兑换项（支持数量 qty、已换 doneQty、优先级 must/optional/skip，单行安全提示防卡任务）
 * 3. 分别计算「保底必拿」与「全换毕业」总进度、剩余缺口、截止倒计时与日均刷取定额
 * 4. 被动记录累计获取/已消耗与当日增量，并内置去重提醒判定（每日首次回港 / 截止前 72h·24h / 达标 / 提前消耗预警）
 * 5. 支持整套活动清单 JSON 导出与一键粘贴导入
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KCSmartEventTracker = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MS_PER_HOUR = 3600 * 1000;
  const MS_PER_DAY = 24 * MS_PER_HOUR;

  const EVENT_KINDS = [
    { id: 'saury', label: '秋刀鱼祭', icon: '🐟', defaultUnit: '条' },
    { id: 'setsubun', label: '节分豆', icon: '🫘', defaultUnit: '个' },
    { id: 'hishimochi', label: '菱饼', icon: '🍡', defaultUnit: '个' },
    { id: 'rainy', label: '梅雨晴天娃娃', icon: '☔', defaultUnit: '个' },
    { id: 'pumpkin', label: '万圣节南瓜', icon: '🎃', defaultUnit: '个' },
    { id: 'custom', label: '自定义活动', icon: '🎯', defaultUnit: '个' },
  ];

  const PRIORITY_META = {
    must: { label: '必换', next: 'optional' },
    optional: { label: '选换', next: 'skip' },
    skip: { label: '放弃', next: 'must' },
  };

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function getLocalDayKey(nowMs) {
    const d = new Date(nowMs || Date.now());
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function normalizeName(s) {
    return String(s || '')
      .trim()
      .toLowerCase()
      .replace(/[\s　\-_·・()（）]/g, '');
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function makeId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  /**
   * 内置常见季节收集活动预设（除秋刀鱼外 itemId 留空，连入 Poi 后按 $useitems 道具名自动匹配真实 ID）
   */
  const PRESET_EVENTS = [
    {
      id: 'saury_2026',
      name: '2026 秋刀鱼祭',
      shortName: '秋刀鱼',
      icon: '🐟',
      kind: 'saury',
      enabled: false,
      itemId: 68,
      itemName: '秋刀鱼',
      itemNames: ['秋刀魚', '秋刀鱼', 'Saury'],
      unit: '条',
      endAt: '2026-12-18T11:00:00+09:00',
      note: '2026 秋刀鱼祭已于 2026/12/18 结束（原复盘清单：消耗任务 8+20=28、兑换 27+14=41，合计 69）。下期开服可直接更新截止日期并重新启用，或粘贴新 JSON。',
      items: [
        { id: 's26_q1', type: 'consume_quest', name: '秋刀鱼消耗任务 I', cost: 8, questId: null, done: false, note: '交任务扣除 8 条' },
        { id: 's26_q2', type: 'consume_quest', name: '秋刀鱼消耗任务 II', cost: 20, questId: null, done: false, note: '交任务扣除 20 条' },
        { id: 's26_e1', type: 'exchange', name: '核心大件兑换', cost: 27, qty: 1, doneQty: 0, priority: 'must', note: '最大兑换项' },
        { id: 's26_e2', type: 'exchange', name: '其他兑换项合计', cost: 14, qty: 1, doneQty: 0, priority: 'must', note: '可拆成多行单独勾选' },
      ],
    },
    {
      id: 'setsubun_tpl',
      name: '节分豆收集活动',
      shortName: '节分豆',
      icon: '🫘',
      kind: 'setsubun',
      enabled: false,
      itemId: null,
      itemName: '节分豆',
      itemNames: ['節分の豆', '节分の豆', '节分豆', 'Setsubun Beans'],
      unit: '个',
      endAt: '',
      note: '通常 1 月下旬~2 月开放。开服后填入当年可换装备/银河/勋章/螺丝清单与维护截止日期即可。',
      items: [
        { id: 'sb_e1', type: 'exchange', name: '核心限定装备兑换', cost: 20, qty: 1, doneQty: 0, priority: 'must', note: '请按当期实际数量修改' },
        { id: 'sb_e2', type: 'exchange', name: '二档装备 / 勋章', cost: 12, qty: 1, doneQty: 0, priority: 'must', note: '' },
        { id: 'sb_e3', type: 'exchange', name: '改修资材 / 杂项兑换', cost: 6, qty: 2, doneQty: 0, priority: 'optional', note: '' },
      ],
    },
    {
      id: 'hishimochi_tpl',
      name: '桃之节句 · 菱饼活动',
      shortName: '菱饼',
      icon: '🍡',
      kind: 'hishimochi',
      enabled: false,
      itemId: null,
      itemName: '菱饼',
      itemNames: ['菱餅', '菱饼', 'Hishimochi'],
      unit: '个',
      endAt: '',
      note: '通常 2 月底~3 月开放。常含高价值改修/工厂任务消耗，建议提前把全部任务需求录进来。',
      items: [
        { id: 'hm_q1', type: 'consume_quest', name: '菱饼任务消耗 I', cost: 4, questId: null, done: false, note: '请按当期实际数量修改' },
        { id: 'hm_q2', type: 'consume_quest', name: '菱饼任务消耗 II', cost: 6, questId: null, done: false, note: '' },
      ],
    },
    {
      id: 'rainy_tpl',
      name: '梅雨 · 晴天娃娃活动',
      shortName: '晴天娃娃',
      icon: '☔',
      kind: 'rainy',
      enabled: false,
      itemId: null,
      itemName: '晴天娃娃',
      itemNames: ['てるてる坊主', '晴天娃娃', 'Teruteru'],
      unit: '个',
      endAt: '',
      note: '通常 5~6 月开放。记录周常/单次可拿的晴天娃娃与兑换项。',
      items: [
        { id: 'rn_e1', type: 'exchange', name: '核心限定装备兑换', cost: 12, qty: 1, doneQty: 0, priority: 'must', note: '请按当期实际数量修改' },
        { id: 'rn_e2', type: 'exchange', name: '次级装备 / 资材', cost: 6, qty: 1, doneQty: 0, priority: 'optional', note: '' },
      ],
    },
    {
      id: 'pumpkin_tpl',
      name: '万圣节 · 南瓜祭',
      shortName: '南瓜',
      icon: '🎃',
      kind: 'pumpkin',
      enabled: false,
      itemId: null,
      itemName: '南瓜',
      itemNames: ['南瓜', 'かぼちゃ', 'Pumpkin'],
      unit: '个',
      endAt: '',
      note: '通常 10 月开放。可登记南瓜任务消耗与计划喂运次数，避免临近维护忘记用掉。',
      items: [
        { id: 'pk_e1', type: 'exchange', name: '限定任务 / 喂运预留', cost: 5, qty: 1, doneQty: 0, priority: 'must', note: '请按当期实际数量修改' },
      ],
    },
  ];

  const DEFAULT_REMINDER_SETTINGS = {
    showTopbarCapsule: true,
    enablePopups: true,
    enableSystemNotify: true,
    dailyFirstPort: true,
    deadline72h: true,
    deadline24h: true,
    targetReached: true,
    warnEarlySpend: true,
  };

  function normalizeItemType(rawType) {
    const t = String(rawType || '').trim().toLowerCase();
    if (t === 'consume_quest' || t === 'consume' || t === 'quest' || t === 'quest_consume') return 'consume_quest';
    if (t === 'hold_quest' || t === 'hold' || t === 'keep' || t === 'quest_hold') return 'hold_quest';
    if (t === 'exchange' || t === 'shop' || t === 'trade' || t === 'cook' || t === 'reward') return 'exchange';
    return 'exchange';
  }

  function normalizePriority(raw) {
    const p = String(raw || '').trim().toLowerCase();
    if (p === 'must' || p === 'required' || p === 'high' || p === '必换') return 'must';
    if (p === 'optional' || p === 'opt' || p === 'medium' || p === '选换') return 'optional';
    if (p === 'skip' || p === 'ignore' || p === 'none' || p === '放弃') return 'skip';
    return 'must';
  }

  function normalizeEntry(raw, idx) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const type = normalizeItemType(r.type || r.kind);
    const costRaw = r.cost !== undefined ? r.cost : r.count !== undefined ? r.count : r.req;
    const cost = Math.max(0, Math.floor(Number(costRaw) || 0));
    const name = String(r.name || r.title || r.label || `条目 ${idx + 1}`).trim() || `条目 ${idx + 1}`;
    const note = String(r.note || r.desc || '').trim();
    const id = String(r.id || '').trim() || makeId(`it${idx}`);

    if (type === 'exchange') {
      const qty = Math.max(1, Math.floor(Number(r.qty !== undefined ? r.qty : r.limit || 1) || 1));
      const doneQtyRaw =
        r.doneQty !== undefined ? Number(r.doneQty) : r.done === true ? qty : 0;
      const doneQty = Math.max(0, Math.min(qty, Math.floor(doneQtyRaw || 0)));
      return {
        id,
        type: 'exchange',
        name,
        cost,
        qty,
        doneQty,
        priority: normalizePriority(r.priority),
        note,
      };
    }

    const qidNum = r.questId !== undefined ? Number(r.questId) : r.api_no !== undefined ? Number(r.api_no) : 0;
    return {
      id,
      type,
      name,
      cost,
      questId: Number.isFinite(qidNum) && qidNum > 0 ? Math.floor(qidNum) : null,
      done: Boolean(r.done),
      note,
    };
  }

  function normalizeEvent(raw, idx) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const kindObj = EVENT_KINDS.find((k) => k.id === r.kind) || EVENT_KINDS[EVENT_KINDS.length - 1];
    const name = String(r.name || r.title || kindObj.label).trim() || kindObj.label;
    const shortName = String(r.shortName || '').trim() || name.replace(/^20\d\d\s*/, '').slice(0, 6) || '活动';
    const itemName = String(r.itemName || shortName).trim() || shortName;
    const rawNames = Array.isArray(r.itemNames)
      ? r.itemNames
      : typeof r.itemNames === 'string'
      ? r.itemNames.split(/[,，/]/)
      : [];
    const nameSet = [];
    [...rawNames, itemName].forEach((nm) => {
      const trimmed = String(nm || '').trim();
      if (trimmed && !nameSet.includes(trimmed)) nameSet.push(trimmed);
    });
    const itemIdNum = r.itemId !== undefined && r.itemId !== null && r.itemId !== '' ? Number(r.itemId) : null;
    const itemId = itemIdNum !== null && Number.isFinite(itemIdNum) && itemIdNum > 0 ? Math.floor(itemIdNum) : null;
    const items = Array.isArray(r.items) ? r.items.map((it, i) => normalizeEntry(it, i)) : [];

    return {
      id: String(r.id || '').trim() || makeId(`ev${idx || 0}`),
      name,
      shortName,
      icon: String(r.icon || kindObj.icon).trim() || kindObj.icon,
      kind: kindObj.id,
      enabled: r.enabled !== false,
      itemId,
      itemName,
      itemNames: nameSet,
      unit: String(r.unit || kindObj.defaultUnit || '个').trim() || '个',
      endAt: String(r.endAt || '').trim(),
      note: String(r.note || '').trim(),
      items,
    };
  }

  function createEmptyProgress() {
    return {
      lastObservedCount: null,
      totalGained: 0,
      totalSpent: 0,
      dayKey: '',
      todayGained: 0,
      todaySpent: 0,
      manualCountOverride: null,
    };
  }

  function createDefaultEventState(options) {
    const opts = options || {};
    const events = PRESET_EVENTS.map((ev, i) => normalizeEvent(deepClone(ev), i));
    // 仅在纯离线演示模式启用 2026 秋刀鱼祭并注入「5 天后」截止日，方便直观体验倒计时与日均配额
    if (opts.demoMode) {
      const nowMs = opts.nowMs || Date.now();
      const target = new Date(nowMs + 5 * MS_PER_DAY);
      events[0].enabled = true;
      events[0].endAt = `${target.getFullYear()}-${pad2(target.getMonth() + 1)}-${pad2(target.getDate())}T10:00`;
    }
    return {
      activeEventId: events[0].id,
      events,
      progressByEvent: {},
      reminderSettings: { ...DEFAULT_REMINDER_SETTINGS },
      reminderLog: {},
      migrations: opts.demoMode ? {} : { saury_2026_ended_v1: true, saury_2026_ended_v2: true },
      _isDemoSeed: Boolean(opts.demoMode),
    };
  }

  function hydrateEventState(saved, options) {
    const opts = options || {};
    const base = createDefaultEventState(opts);
    if (!saved || typeof saved !== 'object') return base;
    if (!opts.demoMode && saved._isDemoSeed) return base;
    let events =
      Array.isArray(saved.events) && saved.events.length > 0
        ? saved.events.map((ev, i) => normalizeEvent(ev, i))
        : base.events;
    const migrations = saved.migrations && typeof saved.migrations === 'object' ? { ...saved.migrations } : {};

    // 一次性历史迁移 v2：2026 秋刀鱼祭已于 2026/12/18 结束；
    // 旧版登录页曾把 5 天后的演示截止日（如 2026-12-23T10:00）误写入 localStorage 导致 v1 迁移跳过，
    // 这里对所有已持久化的本地缓存统一清理 2026 年内的 saury_2026（含空值与误写入的 12/23~12/26），改为 12/18 结束并停用。
    if (!migrations.saury_2026_ended_v2) {
      const year2027Start = Date.UTC(2027, 0, 1, 0, 0, 0);
      events = events.map((ev) => {
        const isSaury2026 = ev.id === 'saury_2026' || (ev.kind === 'saury' && String(ev.name || '').includes('2026'));
        if (!isSaury2026) return ev;
        const parsedEnd = parseDeadlineMs(ev.endAt);
        if (!ev.endAt || parsedEnd === null || parsedEnd < year2027Start) {
          return { ...ev, endAt: '2026-12-18T11:00:00+09:00', enabled: false };
        }
        return ev;
      });
      migrations.saury_2026_ended_v1 = true;
      migrations.saury_2026_ended_v2 = true;
    }

    const activeValid = events.some((e) => e.id === saved.activeEventId);
    return {
      activeEventId: activeValid ? saved.activeEventId : events[0].id,
      events,
      progressByEvent: saved.progressByEvent && typeof saved.progressByEvent === 'object' ? { ...saved.progressByEvent } : {},
      reminderSettings: {
        ...DEFAULT_REMINDER_SETTINGS,
        ...(saved.reminderSettings && typeof saved.reminderSettings === 'object' ? saved.reminderSettings : {}),
      },
      reminderLog: saved.reminderLog && typeof saved.reminderLog === 'object' ? { ...saved.reminderLog } : {},
      migrations,
      _isDemoSeed: false,
    };
  }

  function getPresetById(presetId) {
    const found = PRESET_EVENTS.find((p) => p.id === presetId);
    return found ? normalizeEvent(deepClone(found), 0) : null;
  }

  /**
   * 列出当前 Poi 背包与主数据中的道具（便于用户在编辑活动时一键挑选）
   */
  function listAvailableUseitems(useitems, $useitems) {
    const uMap = useitems && typeof useitems === 'object' ? useitems : {};
    const mMap = $useitems && typeof $useitems === 'object' ? $useitems : {};
    const rows = [];
    const seen = new Set();

    Object.keys(uMap).forEach((k) => {
      const entry = uMap[k];
      if (!entry || typeof entry !== 'object') return;
      const id = Number(entry.api_id || k);
      if (!Number.isFinite(id) || id <= 0) return;
      seen.add(id);
      const count = Number(entry.api_count || 0);
      const master = mMap[id] || mMap[String(id)];
      const name = (master && master.api_name) || entry.api_name || `道具 #${id}`;
      rows.push({ id, name, count, inBag: true });
    });

    Object.keys(mMap).forEach((k) => {
      const master = mMap[k];
      if (!master || typeof master !== 'object') return;
      const id = Number(master.api_id || k);
      if (!Number.isFinite(id) || id <= 0 || seen.has(id)) return;
      // 跳过高编号之外未持有的常规资源/家具箱，避免下拉过长，仅保留常见季节/活动道具段或名称命中项
      const nm = String(master.api_name || '');
      if (id >= 55 && nm) {
        rows.push({ id, name: nm, count: 0, inBag: false });
      }
    });

    rows.sort((a, b) => {
      if (b.inBag !== a.inBag) return b.inBag ? 1 : -1;
      if ((b.count > 0) !== (a.count > 0)) return b.count > 0 ? 1 : -1;
      return b.id - a.id;
    });
    return rows;
  }

  function matchNameAgainstTargets(candidateName, targetNorms) {
    const cn = normalizeName(candidateName);
    if (!cn || targetNorms.length === 0) return false;
    return targetNorms.some((tn) => tn && (cn === tn || cn.includes(tn) || tn.includes(cn)));
  }

  /**
   * 从 Poi useitems / $useitems 解析某活动道具的当前持有数
   * 规则：优先通过 itemNames 匹配游戏实机 $useitems（避免硬编码 ID 漂移）；
   * 若未命中或无 $useitems，则回退到显式配置的 itemId。
   */
  function resolveEventItemStock(event, useitems, $useitems, progress) {
    const uMap = useitems && typeof useitems === 'object' ? useitems : {};
    const mMap = $useitems && typeof $useitems === 'object' ? $useitems : {};
    const hasUseitemsMap = Object.keys(uMap).length > 0;
    const hasMastersMap = Object.keys(mMap).length > 0;
    const targetNorms = (event.itemNames || []).map(normalizeName).filter(Boolean);

    let matchedByNameId = null;
    let matchedMasterName = '';

    // 1. 先按名称精确匹配 $useitems / useitems
    if (targetNorms.length > 0) {
      const scanPool = [];
      Object.keys(mMap).forEach((k) => {
        const m = mMap[k];
        if (m && m.api_name) scanPool.push({ id: Number(m.api_id || k), name: m.api_name });
      });
      Object.keys(uMap).forEach((k) => {
        const u = uMap[k];
        if (u && u.api_name && !mMap[k]) scanPool.push({ id: Number(u.api_id || k), name: u.api_name });
      });
      const exact = scanPool.find((x) => targetNorms.includes(normalizeName(x.name)));
      const fuzzy = exact || scanPool.find((x) => matchNameAgainstTargets(x.name, targetNorms));
      if (fuzzy && Number.isFinite(fuzzy.id) && fuzzy.id > 0) {
        matchedByNameId = fuzzy.id;
        matchedMasterName = fuzzy.name;
      }
    }

    let resolvedId = null;
    let resolvedName = event.itemName || '';
    let matchMode = 'unresolved';

    if (event.itemId && Number(event.itemId) > 0) {
      const explicitId = Number(event.itemId);
      const explicitMaster = mMap[explicitId] || mMap[String(explicitId)];
      const explicitEntry = uMap[explicitId] || uMap[String(explicitId)];
      const explicitName = (explicitMaster && explicitMaster.api_name) || (explicitEntry && explicitEntry.api_name) || '';

      if (matchedByNameId && matchedByNameId !== explicitId && explicitName && !matchNameAgainstTargets(explicitName, targetNorms)) {
        // 显式 ID 对应的游戏主数据名称明显不是该活动道具，改用按名称命中的真实 ID
        resolvedId = matchedByNameId;
        resolvedName = matchedMasterName || resolvedName;
        matchMode = 'name';
      } else {
        resolvedId = explicitId;
        resolvedName = explicitName || resolvedName;
        matchMode = 'id';
      }
    } else if (matchedByNameId) {
      resolvedId = matchedByNameId;
      resolvedName = matchedMasterName || resolvedName;
      matchMode = 'name';
    }

    let liveCount = null;
    if (resolvedId !== null) {
      const entry = uMap[resolvedId] || uMap[String(resolvedId)];
      if (entry && typeof entry.api_count === 'number') {
        liveCount = Math.max(0, Math.floor(Number(entry.api_count)));
      } else if (hasUseitemsMap && (matchMode === 'name' || (hasMastersMap && (mMap[resolvedId] || mMap[String(resolvedId)])))) {
        liveCount = 0;
      }
    }

    const override =
      progress && progress.manualCountOverride !== null && progress.manualCountOverride !== '' && progress.manualCountOverride !== undefined
        ? Math.max(0, Math.floor(Number(progress.manualCountOverride) || 0))
        : null;

    if (override !== null) {
      return {
        resolvedId,
        resolvedName,
        matchMode,
        liveCount,
        effectiveCount: override,
        countSource: 'manual',
      };
    }

    if (liveCount !== null) {
      return {
        resolvedId,
        resolvedName,
        matchMode,
        liveCount,
        effectiveCount: liveCount,
        countSource: 'live',
      };
    }

    return {
      resolvedId,
      resolvedName,
      matchMode,
      liveCount: null,
      effectiveCount: 0,
      countSource: 'none',
    };
  }

  /**
   * 扫描背包，找出当前持有量 > 0 且未过截止时间、尚未启用追踪的内置/已有活动
   */
  function detectBackpackSeasonalEvents(events, useitems, $useitems, nowMs) {
    const uMap = useitems && typeof useitems === 'object' ? useitems : {};
    if (Object.keys(uMap).length === 0) return [];
    const ts = nowMs || Date.now();
    const hits = [];
    (events || []).forEach((ev) => {
      if (ev.enabled) return;
      const endMs = parseDeadlineMs(ev.endAt);
      if (endMs !== null && endMs <= ts) return;
      const stock = resolveEventItemStock(ev, uMap, $useitems, null);
      if (stock.liveCount !== null && stock.liveCount > 0) {
        hits.push({
          eventId: ev.id,
          name: ev.name,
          icon: ev.icon,
          itemName: ev.itemName,
          unit: ev.unit,
          count: stock.liveCount,
          resolvedId: stock.resolvedId,
        });
      }
    });
    return hits;
  }

  /**
   * 解析截止时间（支持 YYYY-MM-DD、YYYY-MM-DDTHH:mm、YYYY-MM-DD HH:mm 及完整 ISO 字符串）
   * 若仅填日期，默认按舰 C 常规维护时间 11:00 JST (+09:00) 计算。
   */
  function parseDeadlineMs(endAt) {
    const raw = String(endAt || '').trim();
    if (!raw) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const ms = Date.parse(`${raw}T11:00:00+09:00`);
      return Number.isFinite(ms) ? ms : null;
    }
    const normalized = raw.replace(' ', 'T');
    const ms = Date.parse(normalized);
    return Number.isFinite(ms) ? ms : null;
  }

  function formatTimeLeft(msLeft) {
    if (msLeft === null) return '未设截止';
    if (msLeft <= 0) return '已截止';
    const hours = msLeft / MS_PER_HOUR;
    if (hours < 1) {
      return `剩 ${Math.max(1, Math.ceil(msLeft / 60000))} 分`;
    }
    if (hours < 48) {
      return `剩 ${Math.ceil(hours)} 小时`;
    }
    return `剩 ${Math.ceil(hours / 24)} 天`;
  }

  function formatDeadlineDisplay(endAt) {
    const ms = parseDeadlineMs(endAt);
    if (ms === null) return '未设置';
    const d = new Date(ms);
    return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function inspectQuestState(questId, quests, observedQuests) {
    if (!questId) return { status: 'unknown', label: '' };
    const obs = (observedQuests && (observedQuests[questId] || observedQuests[String(questId)])) || null;
    if (obs) {
      if (obs._claimed === true) return { status: 'claimed', label: '已交(自动)' };
      const st = Number(obs.api_state);
      if (st === 3) return { status: 'ready', label: '可领奖' };
      if (st === 2) return { status: 'active', label: '进行中' };
      if (st === 1) return { status: 'available', label: '未接' };
    }
    const activeMap = (quests && quests.activeQuests) || {};
    const act = activeMap[questId] || activeMap[String(questId)];
    if (act && act.detail) {
      const st = Number(act.detail.api_state);
      if (st === 3) return { status: 'ready', label: '可领奖' };
      return { status: 'active', label: '进行中' };
    }
    return { status: 'unknown', label: '' };
  }

  /**
   * 计算单个限时活动的完整账本、缺口、日均配额与安全提示
   */
  function evaluateEvent(event, context) {
    const ctx = context || {};
    const nowMs = ctx.nowMs || Date.now();
    const progress = Object.assign(createEmptyProgress(), ctx.progress || {});
    const stock = resolveEventItemStock(event, ctx.useitems, ctx.$useitems, progress);
    const current = stock.effectiveCount;
    const unit = event.unit || '个';

    const consumeQuests = [];
    const holdQuests = [];
    const exchanges = [];

    let plannedConsumeQuest = 0;
    let doneConsumeQuest = 0;
    let remConsumeQuest = 0;
    let maxHoldAll = 0;
    let maxRemHold = 0;

    let plannedExchangeMust = 0;
    let doneExchangeMust = 0;
    let remExchangeMust = 0;
    let plannedExchangeOpt = 0;
    let doneExchangeOpt = 0;
    let remExchangeOpt = 0;
    let readyToClaimCount = 0;

    (event.items || []).forEach((item) => {
      if (item.type === 'consume_quest' || item.type === 'hold_quest') {
        const qInfo = inspectQuestState(item.questId, ctx.quests, ctx.observedQuests);
        const autoDone = qInfo.status === 'claimed';
        const done = Boolean(item.done) || autoDone;
        if (!done && qInfo.status === 'ready') readyToClaimCount += 1;
        const row = {
          ...item,
          done,
          autoDone,
          questStatus: qInfo.status,
          questStatusLabel: done ? (autoDone ? '已交(自动)' : '已完成') : qInfo.label,
        };
        if (item.type === 'consume_quest') {
          plannedConsumeQuest += item.cost;
          if (done) doneConsumeQuest += item.cost;
          else remConsumeQuest += item.cost;
          consumeQuests.push(row);
        } else {
          if (item.cost > maxHoldAll) maxHoldAll = item.cost;
          if (!done && item.cost > maxRemHold) maxRemHold = item.cost;
          holdQuests.push(row);
        }
      } else {
        const qty = Math.max(1, item.qty || 1);
        const doneQty = Math.max(0, Math.min(qty, item.doneQty || 0));
        const remQty = qty - doneQty;
        const totalCost = item.cost * qty;
        const doneCost = item.cost * doneQty;
        const remCost = item.cost * remQty;
        const priority = item.priority || 'must';

        if (priority === 'must') {
          plannedExchangeMust += totalCost;
          doneExchangeMust += doneCost;
          remExchangeMust += remCost;
        } else if (priority === 'optional') {
          plannedExchangeOpt += totalCost;
          doneExchangeOpt += doneCost;
          remExchangeOpt += remCost;
        }

        exchanges.push({
          ...item,
          qty,
          doneQty,
          remQty,
          totalCost,
          doneCost,
          remCost,
          done: remQty === 0,
          priority,
        });
      }
    });

    // 标出每个未完成兑换项“如果现在就换一次”是否会卡住持有或消耗任务
    exchanges.forEach((ex) => {
      if (ex.done || ex.priority === 'skip' || ex.cost <= 0) {
        ex.safetyHint = '';
        ex.safetyLevel = 'ok';
        return;
      }
      if (current < ex.cost) {
        ex.safetyHint = `差 ${ex.cost - current}`;
        ex.safetyLevel = 'muted';
        return;
      }
      const afterOnce = current - ex.cost;
      if (maxRemHold > 0 && afterOnce < maxRemHold) {
        ex.safetyHint = '先换会卡持有任务';
        ex.safetyLevel = 'danger';
      } else if (remConsumeQuest > 0 && afterOnce < remConsumeQuest) {
        ex.safetyHint = '先换会卡消耗任务';
        ex.safetyLevel = 'warn';
      } else {
        ex.safetyHint = '可安全兑换';
        ex.safetyLevel = 'ok';
      }
    });

    const doneMust = doneConsumeQuest + doneExchangeMust;
    const doneAll = doneMust + doneExchangeOpt;

    const remConsumeMust = remConsumeQuest + remExchangeMust;
    const remConsumeAll = remConsumeMust + remExchangeOpt;

    // 最优顺序为先完成不扣道具的持有判定任务，再支付消耗型任务与兑换项
    const remPeakMust = Math.max(remConsumeMust, maxRemHold);
    const remPeakAll = Math.max(remConsumeAll, maxRemHold);

    const shortfallMust = Math.max(0, remPeakMust - current);
    const shortfallAll = Math.max(0, remPeakAll - current);

    const surplusAfterMust = Math.max(0, current - remPeakMust);
    const surplusAfterAll = Math.max(0, current - remPeakAll);

    // 累计进度（交完任务扣除背包时，doneMust + min(current, remPeakMust) 保持平滑不倒退）
    const overallTotalMust = doneMust + remPeakMust;
    const overallCoveredMust = doneMust + Math.min(current, remPeakMust);
    const overallTotalAll = doneAll + remPeakAll;
    const overallCoveredAll = doneAll + Math.min(current, remPeakAll);

    const hasOptional = plannedExchangeOpt > 0;
    const hasQuests = consumeQuests.length > 0 || holdQuests.length > 0;
    const allItemsDone = remPeakAll === 0 && readyToClaimCount === 0;
    const allMustDone = remPeakMust === 0;
    const percentMust = overallTotalMust > 0 ? Math.min(100, Math.round((overallCoveredMust / overallTotalMust) * 100)) : 100;
    const percentAll = overallTotalAll > 0 ? Math.min(100, Math.round((overallCoveredAll / overallTotalAll) * 100)) : 100;

    // 截止倒计时与日均配额
    const endMs = parseDeadlineMs(event.endAt);
    const msLeft = endMs !== null ? endMs - nowMs : null;
    const hoursLeft = msLeft !== null ? msLeft / MS_PER_HOUR : null;
    const isExpired = msLeft !== null && msLeft <= 0;
    const daysLeftCeil = msLeft !== null && msLeft > 0 ? Math.max(1, Math.ceil(hoursLeft / 24)) : null;
    const dailyMust = daysLeftCeil && shortfallMust > 0 ? Math.ceil(shortfallMust / daysLeftCeil) : 0;
    const dailyAll = daysLeftCeil && shortfallAll > 0 ? Math.ceil(shortfallAll / daysLeftCeil) : 0;

    let urgency = 'normal';
    if (allMustDone && remPeakAll === 0) {
      urgency = 'done';
    } else if (shortfallMust === 0 && shortfallAll === 0) {
      urgency = 'done';
    } else if (shortfallMust === 0 && shortfallAll > 0) {
      urgency = 'must_done';
    } else if (isExpired) {
      urgency = 'expired';
    } else if (hoursLeft !== null && hoursLeft <= 24) {
      urgency = 'danger';
    } else if (hoursLeft !== null && hoursLeft <= 72) {
      urgency = 'warn';
    } else if (daysLeftCeil !== null && daysLeftCeil <= 7 && dailyMust >= 8) {
      urgency = 'warn';
    }

    // 生成防呆/顺序指引文案
    let adviceLevel = 'info';
    let adviceText = '';
    if (overallTotalAll === 0) {
      adviceText = '当前清单为空，点击下方「+ 添加」或「导入 JSON」录入本次活动的任务与兑换项。';
    } else if (allItemsDone) {
      adviceLevel = 'ready';
      adviceText =
        event.kind === 'saury' && current > 0
          ? `全部任务与计划兑换已清完！背包多余 ${current} ${unit} 可直接在下方按最优方案料理换螺丝。`
          : `全部任务与计划兑换均已完成！${current > 0 ? `（背包尚余 ${current} ${unit}）` : ''}`;
    } else if (isExpired && shortfallMust > 0) {
      adviceLevel = 'info';
      adviceText = `该活动已过截止时间（${formatDeadlineDisplay(event.endAt)}），已自动停止弹窗与顶栏提醒；如需追踪下一期，点「编辑设置」更新截止时间并启用即可。`;
    } else if (maxRemHold > 0 && current < maxRemHold) {
      adviceLevel = 'warn';
      adviceText = `先别兑换或料理！还有未完成持有判定任务（最高需持有 ${maxRemHold} ${unit}，当前 ${current} ${unit}，差 ${maxRemHold - current} ${unit}）。`;
    } else if (maxRemHold > 0 && current >= maxRemHold) {
      adviceLevel = 'warn';
      adviceText = `持有判定任务已达标（需 ${maxRemHold} ${unit}）！请先去游戏【任務】栏领完不扣道具的任务奖励，再交消耗任务或兑换。`;
    } else if (shortfallMust === 0 && shortfallAll === 0) {
      adviceLevel = 'ready';
      adviceText =
        remConsumeQuest > 0 && remExchangeMust + remExchangeOpt > 0
          ? `全部计划目标已凑齐（共需 ${remPeakAll} ${unit}，当前 ${current} ${unit}）！建议按「消耗任务 ${remConsumeQuest} ${unit} → 兑换 ${remExchangeMust + remExchangeOpt} ${unit}」顺序清完。`
          : `全部计划目标已凑齐！请及时去游戏内领奖或兑换，避免维护清空。`;
    } else if (shortfallMust === 0 && shortfallAll > 0) {
      adviceLevel = 'ready';
      adviceText = `保底必拿已凑齐！若还想拿全选换项，再补 ${shortfallAll} ${unit}${dailyAll > 0 ? `（日均 ${dailyAll} ${unit}）` : ''} 即可。`;
    } else if (remConsumeQuest > 0 && remExchangeMust > 0) {
      adviceLevel = urgency === 'danger' ? 'danger' : 'warn';
      adviceText = `必拿还差 ${shortfallMust} ${unit}${dailyMust > 0 ? `（日均需刷 ${dailyMust} ${unit}）` : ''}。注意顺序：剩余消耗任务需 ${remConsumeQuest} ${unit}、必换项需 ${remExchangeMust} ${unit}，切勿提前换完大件导致卡任务！`;
    } else {
      adviceLevel = urgency === 'danger' ? 'danger' : urgency === 'warn' ? 'warn' : 'info';
      adviceText = `必拿还差 ${shortfallMust} ${unit}${dailyMust > 0 ? `（${formatTimeLeft(msLeft)}，日均需刷 ${dailyMust} ${unit}）` : '（设置截止日期后可自动算日均配额）'}。`;
    }

    if (readyToClaimCount > 0 && !allItemsDone) {
      adviceText = `【有 ${readyToClaimCount} 个任务已完成可领奖】` + adviceText;
    }

    // 顶栏精简胶囊文案
    const timeShort = msLeft !== null ? formatTimeLeft(msLeft).replace(/\s+/g, '') : '';
    let pillText = '';
    if (allItemsDone) {
      pillText = `${event.shortName} 已完成`;
    } else if (overallTotalMust === 0 && overallTotalAll > 0) {
      pillText =
        shortfallAll === 0
          ? `${event.shortName} 选换已齐`
          : `${event.shortName} ${overallCoveredAll}/${overallTotalAll} · 差${shortfallAll}`;
    } else if (shortfallMust === 0) {
      pillText = `${event.shortName} 必拿已齐${shortfallAll > 0 ? ` · 选换差${shortfallAll}` : ''}`;
    } else {
      const parts = [`${event.shortName} ${overallCoveredMust}/${overallTotalMust}`, `差${shortfallMust}`];
      if (timeShort) {
        parts.push(dailyMust > 0 && daysLeftCeil > 1 ? `${timeShort}·日${dailyMust}` : timeShort);
      }
      pillText = parts.join(' · ');
    }

    const dayKey = getLocalDayKey(nowMs);
    const todayGained = progress.dayKey === dayKey ? Number(progress.todayGained || 0) : 0;
    const todaySpent = progress.dayKey === dayKey ? Number(progress.todaySpent || 0) : 0;

    return {
      event,
      stock,
      current,
      unit,
      consumeQuests,
      holdQuests,
      exchanges,
      hasOptional,
      hasQuests,
      allItemsDone,
      allMustDone,
      readyToClaimCount,
      plannedConsumeQuest,
      doneConsumeQuest,
      remConsumeQuest,
      maxHoldAll,
      maxRemHold,
      plannedExchangeMust,
      doneExchangeMust,
      remExchangeMust,
      plannedExchangeOpt,
      doneExchangeOpt,
      remExchangeOpt,
      doneMust,
      doneAll,
      remConsumeMust,
      remConsumeAll,
      remPeakMust,
      remPeakAll,
      shortfallMust,
      shortfallAll,
      surplusAfterMust,
      surplusAfterAll,
      overallTotalMust,
      overallCoveredMust,
      overallTotalAll,
      overallCoveredAll,
      percentMust,
      percentAll,
      endMs,
      msLeft,
      hoursLeft,
      isExpired,
      daysLeftCeil,
      dailyMust,
      dailyAll,
      timeLeftText: formatTimeLeft(msLeft),
      deadlineDisplay: formatDeadlineDisplay(event.endAt),
      urgency,
      adviceLevel,
      adviceText,
      pillText,
      todayGained,
      todaySpent,
      totalGained: Number(progress.totalGained || 0),
      totalSpent: Number(progress.totalSpent || 0),
    };
  }

  function evaluateAllEvents(eventState, context) {
    const ctx = context || {};
    const list = (eventState && eventState.events) || [];
    const progMap = (eventState && eventState.progressByEvent) || {};
    const evaluations = list.map((ev) =>
      evaluateEvent(ev, {
        ...ctx,
        progress: progMap[ev.id] || null,
      })
    );
    const byId = {};
    evaluations.forEach((r) => {
      byId[r.event.id] = r;
    });
    return { list: evaluations, byId };
  }

  const URGENCY_RANK = {
    danger: 6,
    warn: 5,
    expired: 4,
    normal: 3,
    must_done: 2,
    done: 1,
  };

  function pickTopbarEventSummary(evaluations) {
    const enabled = (evaluations || []).filter((r) => r.event && r.event.enabled && !r.isExpired);
    if (enabled.length === 0) return null;
    const sorted = [...enabled].sort((a, b) => {
      const ra = URGENCY_RANK[a.urgency] || 0;
      const rb = URGENCY_RANK[b.urgency] || 0;
      if (rb !== ra) return rb - ra;
      if (a.msLeft !== null && b.msLeft !== null && a.msLeft !== b.msLeft) return a.msLeft - b.msLeft;
      if (a.msLeft !== null && b.msLeft === null) return -1;
      if (a.msLeft === null && b.msLeft !== null) return 1;
      return b.shortfallMust - a.shortfallMust;
    });
    return {
      primary: sorted[0],
      enabledCount: enabled.length,
    };
  }

  /**
   * 同步实机背包道具变动，记录累计获取/消耗与当日增量，并返回发生变化且需通知的事件列表
   */
  function syncLiveInventoryDeltas(eventState, useitems, $useitems, nowMs) {
    const ts = nowMs || Date.now();
    const dayKey = getLocalDayKey(ts);
    const nextProgMap = { ...(eventState.progressByEvent || {}) };
    const deltas = [];
    let changed = false;

    (eventState.events || []).forEach((ev) => {
      const stock = resolveEventItemStock(ev, useitems, $useitems, null);
      if (stock.liveCount === null) return;
      const prev = Object.assign(createEmptyProgress(), nextProgMap[ev.id] || {});
      let todayGained = prev.dayKey === dayKey ? Number(prev.todayGained || 0) : 0;
      let todaySpent = prev.dayKey === dayKey ? Number(prev.todaySpent || 0) : 0;
      let totalGained = Number(prev.totalGained || 0);
      let totalSpent = Number(prev.totalSpent || 0);

      if (prev.lastObservedCount === null) {
        nextProgMap[ev.id] = {
          ...prev,
          lastObservedCount: stock.liveCount,
          dayKey,
          todayGained,
          todaySpent,
        };
        changed = true;
        return;
      }

      if (stock.liveCount !== prev.lastObservedCount || prev.dayKey !== dayKey) {
        const diff = stock.liveCount - prev.lastObservedCount;
        if (diff > 0) {
          totalGained += diff;
          todayGained += diff;
        } else if (diff < 0) {
          totalSpent += -diff;
          todaySpent += -diff;
        }
        nextProgMap[ev.id] = {
          ...prev,
          lastObservedCount: stock.liveCount,
          totalGained,
          totalSpent,
          dayKey,
          todayGained,
          todaySpent,
        };
        changed = true;
        if (diff !== 0) {
          deltas.push({
            eventId: ev.id,
            prevCount: prev.lastObservedCount,
            nextCount: stock.liveCount,
            delta: diff,
            crossDayReset: Boolean(prev.dayKey && prev.dayKey !== dayKey),
          });
        }
      }
    });

    if (!changed) {
      return { nextState: eventState, deltas };
    }
    return {
      nextState: {
        ...eventState,
        progressByEvent: nextProgMap,
      },
      deltas,
    };
  }

  /**
   * 评估当前时刻应当触发的主动提醒（自动按 reminderLog 去重，避免刷屏）
   */
  function collectDueReminders(eventState, evaluations, signal, nowMs) {
    const ts = nowMs || Date.now();
    const sig = signal || { type: 'port', isLive: false };
    const settings = Object.assign({}, DEFAULT_REMINDER_SETTINGS, eventState.reminderSettings || {});
    const nextLog = { ...(eventState.reminderLog || {}) };
    const due = [];

    if (!settings.enablePopups) {
      return { due, nextReminderLog: nextLog };
    }
    if (!sig.isLive && !sig.force) {
      return { due, nextReminderLog: nextLog };
    }

    const dayKey = getLocalDayKey(ts);
    const recentQuestClear = Boolean(sig.recentQuestClear);

    (evaluations || []).forEach((res) => {
      const ev = res.event;
      if (!ev || !ev.enabled) return;
      // 活动已超过截止时间（无论刚结束还是跨周末首次登录），一律静默，不再触发任何提醒
      if (res.isExpired) return;
      if (sig.eventId && sig.eventId !== ev.id) return;
      const unit = res.unit;
      let firedUrgentThisTick = false;

      // 1. 截止前 24 小时强提醒
      if (
        settings.deadline24h &&
        res.hoursLeft !== null &&
        res.hoursLeft > 0 &&
        res.hoursLeft <= 24 &&
        res.shortfallMust > 0
      ) {
        const key = `${ev.id}:d24:${ev.endAt}`;
        if (!nextLog[key]) {
          nextLog[key] = ts;
          firedUrgentThisTick = true;
          due.push({
            key,
            eventId: ev.id,
            level: 'danger',
            title: `${ev.icon} ${ev.name} · 仅剩不到 24 小时！`,
            body: `当前进度 ${res.overallCoveredMust}/${res.overallTotalMust} ${unit}，必拿还差 ${res.shortfallMust} ${unit}（${res.timeLeftText}），请抓紧收尾并在维护前兑换。`,
          });
        }
      }

      // 2. 截止前 72 小时预警
      if (
        !firedUrgentThisTick &&
        settings.deadline72h &&
        res.hoursLeft !== null &&
        res.hoursLeft > 24 &&
        res.hoursLeft <= 72 &&
        res.shortfallMust > 0
      ) {
        const key = `${ev.id}:d72:${ev.endAt}`;
        if (!nextLog[key]) {
          nextLog[key] = ts;
          firedUrgentThisTick = true;
          due.push({
            key,
            eventId: ev.id,
            level: 'warn',
            title: `${ev.icon} ${ev.name} · 距截止不足 3 天`,
            body: `当前进度 ${res.overallCoveredMust}/${res.overallTotalMust} ${unit}，必拿还差 ${res.shortfallMust} ${unit}（${res.timeLeftText}，日均需刷 ${res.dailyMust} ${unit}）。`,
          });
        }
      }

      // 3. 每日首次回港提醒
      if (
        settings.dailyFirstPort &&
        (sig.type === 'port' || sig.type === 'mount') &&
        (res.shortfallMust > 0 || res.shortfallAll > 0)
      ) {
        const key = `${ev.id}:daily:${dayKey}`;
        if (!nextLog[key]) {
          nextLog[key] = ts;
          if (!firedUrgentThisTick) {
            const targetDesc =
              res.shortfallMust > 0
                ? `必拿 ${res.overallCoveredMust}/${res.overallTotalMust} ${unit}（差 ${res.shortfallMust} ${unit}${res.dailyMust > 0 ? `，日均 ${res.dailyMust} ${unit}` : ''}）`
                : `必拿已齐，选换还差 ${res.shortfallAll} ${unit}`;
            due.push({
              key,
              eventId: ev.id,
              level: res.urgency === 'warn' ? 'warn' : 'info',
              title: `${ev.icon} 每日活动提醒 · ${ev.name}`,
              body: `${targetDesc}${res.msLeft !== null ? ` · ${res.timeLeftText}` : ''}。`,
            });
          }
        }
      }

      // 4. 道具增加导致必拿 / 全换达标
      if (
        settings.targetReached &&
        sig.type === 'stock_update' &&
        typeof sig.prevCount === 'number' &&
        typeof sig.nextCount === 'number' &&
        sig.nextCount > sig.prevCount
      ) {
        if (res.remPeakMust > 0 && sig.prevCount < res.remPeakMust && sig.nextCount >= res.remPeakMust) {
          const key = `${ev.id}:must_reached:${res.remPeakMust}`;
          if (!nextLog[key]) {
            nextLog[key] = ts;
            due.push({
              key,
              eventId: ev.id,
              level: 'success',
              title: `${ev.icon} ${ev.name} · 必拿目标已凑齐！`,
              body: `当前背包 ${sig.nextCount} ${unit}，已满足剩余必拿需求（${res.remPeakMust} ${unit}），别忘按「持有任务 → 消耗任务 → 兑换」顺序清完。`,
            });
          }
        }
        if (
          res.hasOptional &&
          res.remPeakAll > res.remPeakMust &&
          sig.prevCount < res.remPeakAll &&
          sig.nextCount >= res.remPeakAll
        ) {
          const key = `${ev.id}:all_reached:${res.remPeakAll}`;
          if (!nextLog[key]) {
            nextLog[key] = ts;
            due.push({
              key,
              eventId: ev.id,
              level: 'success',
              title: `${ev.icon} ${ev.name} · 全换毕业已凑齐！`,
              body: `当前背包 ${sig.nextCount} ${unit}，必换与选换全部达标！`,
            });
          }
        }
      }

      // 5. 提前消耗预警（未清完任务且非刚交任务时，道具数量突然减少；忽略刚启动挂载或跨日维护清空归零）
      if (
        settings.warnEarlySpend &&
        sig.type === 'stock_drop' &&
        !recentQuestClear &&
        !sig.fromMount &&
        !(sig.crossDayReset && sig.nextCount === 0) &&
        typeof sig.delta === 'number' &&
        sig.delta < 0 &&
        typeof sig.nextCount === 'number'
      ) {
        const breaksHold = res.maxRemHold > 0 && sig.nextCount < res.maxRemHold;
        const breaksConsume = res.remConsumeQuest > 0 && sig.nextCount < res.remConsumeQuest;
        if (breaksHold || breaksConsume) {
          const key = `${ev.id}:spend:${dayKey}:${sig.nextCount}`;
          if (!nextLog[key]) {
            nextLog[key] = ts;
            due.push({
              key,
              eventId: ev.id,
              level: 'warn',
              title: `${ev.icon} ${ev.name} · 检测到道具减少`,
              body: breaksHold
                ? `${ev.itemName}减少了 ${-sig.delta} ${unit}（现存 ${sig.nextCount} ${unit}），但仍有未完成持有任务（需 ${res.maxRemHold} ${unit}），请勿继续提前兑换/料理！`
                : `${ev.itemName}减少了 ${-sig.delta} ${unit}（现存 ${sig.nextCount} ${unit}），若刚刚交了任务请勾选对应任务；否则剩余消耗任务（${res.remConsumeQuest} ${unit}）尚缺 ${res.remConsumeQuest - sig.nextCount} ${unit}。`,
            });
          }
        }
      }
    });

    return { due, nextReminderLog: nextLog };
  }

  function buildSampleImportJson() {
    return JSON.stringify(
      {
        name: '2027 节分豆活动',
        shortName: '节分豆',
        kind: 'setsubun',
        itemName: '节分豆',
        itemNames: ['節分の豆', '节分豆'],
        unit: '个',
        endAt: '2027-02-28T11:00:00+09:00',
        note: '可直接修改或粘贴攻略汇总清单',
        items: [
          { type: 'exchange', name: '银河 / 核心限定装备', cost: 22, qty: 1, priority: 'must' },
          { type: 'exchange', name: '改装设计图 / 勋章', cost: 10, qty: 1, priority: 'must' },
          { type: 'exchange', name: '改修资材 ×2', cost: 6, qty: 2, priority: 'optional' },
        ],
      },
      null,
      2
    );
  }

  function exportEventJson(event) {
    if (!event) return '{}';
    const clean = {
      id: event.id,
      name: event.name,
      shortName: event.shortName,
      icon: event.icon,
      kind: event.kind,
      itemId: event.itemId,
      itemName: event.itemName,
      itemNames: event.itemNames,
      unit: event.unit,
      endAt: event.endAt,
      note: event.note,
      items: (event.items || []).map((it) =>
        it.type === 'exchange'
          ? {
              type: 'exchange',
              name: it.name,
              cost: it.cost,
              qty: it.qty,
              doneQty: it.doneQty || 0,
              priority: it.priority || 'must',
              note: it.note || '',
            }
          : {
              type: it.type,
              name: it.name,
              cost: it.cost,
              questId: it.questId || null,
              done: Boolean(it.done),
              note: it.note || '',
            }
      ),
    };
    return JSON.stringify(clean, null, 2);
  }

  function parseEventImportJson(rawText) {
    const txt = String(rawText || '').trim();
    if (!txt) {
      throw new Error('请先粘贴活动清单 JSON 内容');
    }
    let parsed;
    try {
      parsed = JSON.parse(txt);
    } catch (err) {
      throw new Error(`JSON 格式解析失败：${err.message}`);
    }
    const rawList = Array.isArray(parsed)
      ? parsed
      : parsed && Array.isArray(parsed.events)
      ? parsed.events
      : parsed && typeof parsed === 'object'
      ? [parsed]
      : null;
    if (!rawList || rawList.length === 0) {
      throw new Error('未识别到有效的活动对象（应包含 name 与 items 数组）');
    }
    const normalized = rawList.map((raw, i) => {
      if (!raw || typeof raw !== 'object' || (!raw.name && !raw.title && !Array.isArray(raw.items))) {
        throw new Error(`第 ${i + 1} 项缺少活动名称或 items 列表`);
      }
      const ev = normalizeEvent({ ...raw, enabled: true }, i);
      return ev;
    });
    return normalized;
  }

  return {
    EVENT_KINDS,
    PRIORITY_META,
    PRESET_EVENTS,
    DEFAULT_REMINDER_SETTINGS,
    getLocalDayKey,
    normalizeEvent,
    normalizeEntry,
    createEmptyProgress,
    createDefaultEventState,
    hydrateEventState,
    getPresetById,
    listAvailableUseitems,
    resolveEventItemStock,
    detectBackpackSeasonalEvents,
    parseDeadlineMs,
    formatTimeLeft,
    formatDeadlineDisplay,
    evaluateEvent,
    evaluateAllEvents,
    pickTopbarEventSummary,
    syncLiveInventoryDeltas,
    collectDueReminders,
    buildSampleImportJson,
    exportEventJson,
    parseEventImportJson,
  };
});
