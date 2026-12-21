/**
 * 舰队Collection 二期(HTML5) 母港舰娘与装备精确位置定位引擎
 * 核心能力：
 * 1. 复刻游戏【編成】界面 4 种排序（Lv顺 / 舰种Tab+Lv顺 / 艦種顺 / NEW顺），精确到「第 P 页 · 第 R 行」（每页10艘）
 * 2. 反查全母港舰娘主槽位(1~5格)与补强增设(打孔格)，精准标注每件装备当前穿在哪艘舰娘第几格，并识别远征锁死状态
 * 3. 对未穿戴空闲装备，计算空闲总表及二期右侧装备分类筛选下的「第 P 页 · 第 R 行」（每页10件）
 * 4. 兼容 Poi Redux 原生状态、KC3 导出数据以及制空权模拟器(noro6) 导出 JSON
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./constants'),
      require('./nameTranslator')
    );
  } else {
    root.KCSmartLocator = factory(
      root.KCSmartConstants,
      root.KCSmartTranslator
    );
  }
})(typeof self !== 'undefined' ? self : this, function (Constants, Translator) {
  'use strict';

  const ITEMS_PER_PAGE = 10;

  // 二期与 KC3 校准标准比较器
  function compareShipsByLv(a, b) {
    if (b.lv !== a.lv) return b.lv - a.lv;
    if (a.sortId !== b.sortId) return a.sortId - b.sortId;
    return a.rosterId - b.rosterId;
  }

  function compareShipsByStype(a, b) {
    if (a.sortId !== b.sortId) return a.sortId - b.sortId;
    if (b.lv !== a.lv) return b.lv - a.lv;
    return a.rosterId - b.rosterId;
  }

  function compareShipsByNew(a, b) {
    return b.rosterId - a.rosterId;
  }

  // 二期未装备仓库默认排序：按图鉴类型/编号 api_slotitem_id 升序 -> 实例 api_id 升序
  function compareFreeEquips(a, b) {
    if (a.masterId !== b.masterId) return a.masterId - b.masterId;
    return a.rosterId - b.rosterId;
  }

  function calcPageRow(zeroBasedIndex) {
    if (zeroBasedIndex < 0) return null;
    return {
      index: zeroBasedIndex + 1,
      page: Math.floor(zeroBasedIndex / ITEMS_PER_PAGE) + 1,
      row: (zeroBasedIndex % ITEMS_PER_PAGE) + 1,
    };
  }

  /**
   * 将 Poi Redux Store 或导入数据归一化为统一索引结构
   */
  function buildPortIndex(rawState) {
    const shipsMap = (rawState && rawState.ships) || {};
    const equipsMap = (rawState && rawState.equips) || {};
    const fleetsArr = (rawState && rawState.fleets) || [];
    const repairsArr = (rawState && rawState.repairs) || [];
    const mstShips = (rawState && rawState.$ships) || {};
    const mstEquips = (rawState && rawState.$equips) || {};
    const mstShipTypes = (rawState && rawState.$shipTypes) || {};
    const mstEquipShip = (rawState && rawState.$equipShip) || {};

    // 1. 识别舰队编成位置与远征状态
    const shipFleetPos = {}; // rosterId -> { fleetId: 1..4, pos: 1..6, fleetName, onExpedition: bool, missionId }
    fleetsArr.forEach((fleet, fIdx) => {
      if (!fleet || !Array.isArray(fleet.api_ship)) return;
      const fleetNo = fleet.api_id || fIdx + 1;
      const missionArr = fleet.api_mission || [0, 0, 0, 0];
      const onExpedition = Number(missionArr[0]) > 0;
      const missionId = Number(missionArr[1]) || 0;
      fleet.api_ship.forEach((sId, sPos) => {
        if (sId > 0) {
          shipFleetPos[sId] = {
            fleetId: fleetNo,
            pos: sPos + 1,
            fleetName: fleet.api_name || `第${fleetNo}舰队`,
            onExpedition,
            missionId,
          };
        }
      });
    });

    // 2. 识别入渠修理中舰娘
    const dockingShipIds = new Set();
    repairsArr.forEach((dock) => {
      if (dock && Number(dock.api_state) === 1 && Number(dock.api_ship_id) > 0) {
        dockingShipIds.add(Number(dock.api_ship_id));
      }
    });

    // 3. 归一化全体舰娘列表
    const rawShipList = Array.isArray(shipsMap) ? shipsMap : Object.values(shipsMap);
    const ships = [];
    const shipById = {};

    rawShipList.forEach((s) => {
      if (!s || !s.api_id || !s.api_ship_id) return;
      const rosterId = Number(s.api_id);
      const masterId = Number(s.api_ship_id);
      const mst = mstShips[masterId] || s._master || {};
      const jpName = mst.api_name || s.api_name || `舰娘#${masterId}`;
      const zhName = s.zhName || Translator.toZhShipName(jpName);
      const stype = Number(mst.api_stype || s.api_stype || 2);
      const sortId = Number(mst.api_sort_id || mst.api_sortno || masterId * 10);
      const lv = Number(s.api_lv || 1);
      const nowHp = Number(s.api_nowhp ?? 30);
      const maxHp = Number(s.api_maxhp ?? 30);
      const hpRatio = maxHp > 0 ? nowHp / maxHp : 1;
      const cond = Number(s.api_cond ?? 49);
      const soku = Number(s.api_soku || mst.api_soku || 10); // 5=低速, 10=高速, 15=高速+, 20=最速
      const slots = Array.isArray(s.api_slot) ? s.api_slot.map(Number) : [-1, -1, -1, -1, -1];
      const slotEx = Number(s.api_slot_ex || 0); // 0=未打孔, -1=已打孔未装, >0=打孔装备实例ID
      const onslot = Array.isArray(s.api_onslot)
        ? s.api_onslot.map(Number)
        : Array.isArray(mst.api_maxeq)
        ? mst.api_maxeq.map(Number)
        : [0, 0, 0, 0, 0];
      const slotNum = Number(mst.api_slot_num || s.api_slotnum || slots.filter((id) => id > 0).length || 3);

      // 面板总对潜值 api_taisen[0] 与裸对潜计算（后续加上所装装备对潜修正）
      const totalTaisenStat = Array.isArray(s.api_taisen) ? Number(s.api_taisen[0]) : Number(s.nakedAsw || 0);
      const totalSakuStat = Array.isArray(s.api_sakuteki) ? Number(s.api_sakuteki[0]) : Number(s.nakedLos || 30);
      const maxFuel = Number(mst.api_fuel_max || 0);
      const maxBull = Number(mst.api_bull_max || 0);
      const curFuel = typeof s.api_fuel === 'number' ? Number(s.api_fuel) : maxFuel;
      const curBull = typeof s.api_bull === 'number' ? Number(s.api_bull) : maxBull;
      const needsSupply =
        (maxFuel > 0 && curFuel < maxFuel) || (maxBull > 0 && curBull < maxBull);
      const fleetInfo = shipFleetPos[rosterId] || null;

      let damageState = 'normal';
      if (hpRatio <= 0.25) damageState = 'taiha'; // 大破
      else if (hpRatio <= 0.5) damageState = 'chuha'; // 中破
      else if (hpRatio <= 0.75) damageState = 'shoha'; // 小破

      const normShip = {
        rosterId,
        masterId,
        jpName,
        zhName,
        stype,
        stypeShort: Constants.STYPE_SHORT[stype] || '?',
        stypeName: Constants.STYPE_NAMES[stype] || '舰艇',
        sortId,
        lv,
        nowHp,
        maxHp,
        damageState,
        cond,
        soku,
        isFast: soku >= 10,
        slots,
        slotEx,
        hasExSlot: slotEx !== 0,
        onslot,
        slotNum: Math.max(slotNum, 1),
        totalTaisenStat,
        totalSakuStat,
        locked: Number(s.api_locked ?? 1) === 1,
        fleetInfo,
        onExpedition: Boolean(fleetInfo && fleetInfo.onExpedition),
        inDock: dockingShipIds.has(rosterId),
        needsSupply,
        positions: {}, // 稍后填充 4 种排序页码
      };

      ships.push(normShip);
      shipById[rosterId] = normShip;
    });

    // 4. 计算全体舰娘在游戏【編成】界面的精确页码与行号
    const sortedByLv = ships.slice().sort(compareShipsByLv);
    const sortedByStype = ships.slice().sort(compareShipsByStype);
    const sortedByNew = ships.slice().sort(compareShipsByNew);

    sortedByLv.forEach((s, idx) => {
      s.positions.lv = calcPageRow(idx);
    });
    sortedByStype.forEach((s, idx) => {
      s.positions.stype = calcPageRow(idx);
    });
    sortedByNew.forEach((s, idx) => {
      s.positions.new = calcPageRow(idx);
    });

    // 计算二期右上角各【舰种分类标签 Tab + Lv顺】下的快捷页码
    Constants.INGAME_SHIP_FILTER_TABS.forEach((tab) => {
      if (!tab.stypes) return;
      const tabShips = sortedByLv.filter((s) => tab.stypes.includes(s.stype));
      tabShips.forEach((s, idx) => {
        s.positions.tab_lv = {
          ...calcPageRow(idx),
          tabId: tab.id,
          tabLabel: tab.label,
          tabTotal: tabShips.length,
        };
      });
    });

    // 5. 建立装备被舰娘穿戴的反查表 (equipRosterId -> holder info)
    const equipHolderMap = {};
    ships.forEach((ship) => {
      ship.slots.forEach((eqId, slotIdx) => {
        if (eqId > 0) {
          equipHolderMap[eqId] = {
            shipRosterId: ship.rosterId,
            shipName: ship.zhName,
            shipJpName: ship.jpName,
            shipLv: ship.lv,
            fleetInfo: ship.fleetInfo,
            onExpedition: ship.onExpedition,
            slotIndex: slotIdx + 1, // 1..5
            isExSlot: false,
            shipPositions: ship.positions,
          };
        }
      });
      if (ship.slotEx > 0) {
        equipHolderMap[ship.slotEx] = {
          shipRosterId: ship.rosterId,
          shipName: ship.zhName,
          shipJpName: ship.jpName,
          shipLv: ship.lv,
          fleetInfo: ship.fleetInfo,
          onExpedition: ship.onExpedition,
          slotIndex: '补强孔',
          isExSlot: true,
          shipPositions: ship.positions,
        };
      }
    });

    // 6. 归一化全体装备列表
    const rawEquipList = Array.isArray(equipsMap) ? equipsMap : Object.values(equipsMap);
    const equips = [];
    const equipById = {};

    rawEquipList.forEach((eq) => {
      if (!eq || !eq.api_id || !eq.api_slotitem_id) return;
      const rosterId = Number(eq.api_id);
      const masterId = Number(eq.api_slotitem_id);
      const mst = mstEquips[masterId] || eq._master || {};
      const jpName = mst.api_name || eq.api_name || `装备#${masterId}`;
      const zhName = eq.zhName || Translator.toZhEquipName(jpName);
      const apiTypeArr = Array.isArray(mst.api_type) ? mst.api_type : [0, 0, Number(eq.type2 || 1), 0];
      const type2 = Number(apiTypeArr[2] || 1);
      const iconType = Number(apiTypeArr[3] || 0);
      const level = Number(eq.api_level || 0); // 改修星级 0..10
      const alv = Number(eq.api_alv || 0); // 舰载机熟练度 0..7
      const houg = Number(mst.api_houg || 0); // 火力
      const raig = Number(mst.api_raig || 0); // 雷装
      const tyku = Number(mst.api_tyku || 0); // 对空
      const tais = Number(mst.api_tais || 0); // 对潜
      const baku = Number(mst.api_baku || 0); // 爆装
      const saku = Number(mst.api_saku || 0); // 索敌
      const houm = Number(mst.api_houm || 0); // 命中
      const houk = Number(mst.api_houk || 0); // 回避
      const leng = Number(mst.api_leng || 0); // 射程

      const holder = equipHolderMap[rosterId] || null;
      const filterGroup = Constants.getEquipFilterGroup(type2);

      const normEquip = {
        rosterId,
        masterId,
        jpName,
        zhName,
        type2,
        type2Name: Constants.EQUIP_TYPE2_NAMES[type2] || '装备',
        iconType,
        filterGroupId: filterGroup.id,
        filterGroupLabel: filterGroup.label,
        level,
        alv,
        alvText: Constants.ALV_DISPLAY[alv] || '',
        starText: level >= 10 ? '★max' : level > 0 ? `★+${level}` : '',
        houg,
        raig,
        tyku,
        tais,
        baku,
        saku,
        houm,
        houk,
        leng,
        locked: Number(eq.api_locked ?? 1) === 1,
        holder,
        isEquipped: Boolean(holder),
        onExpedition: Boolean(holder && holder.onExpedition),
        freePositions: null, // 若空闲，记录空闲总表与类别筛选页码
      };

      equips.push(normEquip);
      equipById[rosterId] = normEquip;
    });

    // 7. 为所有舰娘精确回填其裸反潜 (nakedAsw = 面板总反潜 - 当前穿戴装备反潜之和)
    ships.forEach((ship) => {
      let equippedAsw = 0;
      ship.slots.forEach((eqId) => {
        if (eqId > 0 && equipById[eqId]) {
          equippedAsw += equipById[eqId].tais;
        }
      });
      if (ship.slotEx > 0 && equipById[ship.slotEx]) {
        equippedAsw += equipById[ship.slotEx].tais;
      }
      ship.nakedAsw = Math.max(0, ship.totalTaisenStat - equippedAsw);
    });

    // 8. 计算未穿戴空闲装备在【改装】仓库列表中的页码与行号
    const freeEquips = equips.filter((e) => !e.isEquipped).sort(compareFreeEquips);
    freeEquips.forEach((e, idx) => {
      e.freePositions = {
        all: calcPageRow(idx),
        group: null,
        type2: null,
      };
    });

    // 按二期改装右侧大类筛选组计算页码
    Constants.EQUIP_FILTER_GROUPS.forEach((grp) => {
      const grpList = freeEquips.filter((e) => grp.type2List.includes(e.type2));
      grpList.forEach((e, idx) => {
        if (e.freePositions) {
          e.freePositions.group = {
            ...calcPageRow(idx),
            groupLabel: grp.label,
            groupTotal: grpList.length,
          };
        }
      });
    });

    // 按精确 type2 子类计算页码
    const type2Buckets = {};
    freeEquips.forEach((e) => {
      if (!type2Buckets[e.type2]) type2Buckets[e.type2] = [];
      type2Buckets[e.type2].push(e);
    });
    Object.keys(type2Buckets).forEach((t2) => {
      const list = type2Buckets[t2];
      list.forEach((e, idx) => {
        if (e.freePositions) {
          e.freePositions.type2 = {
            ...calcPageRow(idx),
            type2Label: Constants.EQUIP_TYPE2_NAMES[t2] || '同类',
            type2Total: list.length,
          };
        }
      });
    });

    return {
      ships,
      shipById,
      equips,
      equipById,
      freeEquips,
      fleets: fleetsArr,
      mstShips,
      mstEquips,
      mstShipTypes,
      mstEquipShip,
      totalShips: ships.length,
      totalEquips: equips.length,
      totalFreeEquips: freeEquips.length,
    };
  }

  /**
   * 格式化舰娘在游戏内的位置描述文案（随用户选择的 sortMode 动态变化）
   * @param {object} ship 归一化后的舰娘对象
   * @param {string} sortMode 'lv' | 'tab_lv' | 'stype' | 'new'
   */
  function formatShipLocation(ship, sortMode = 'lv') {
    if (!ship) return { primary: '未知位置', secondary: '', statusTag: null };

    const fleetBadge = ship.fleetInfo
      ? `${ship.fleetInfo.fleetName} #${ship.fleetInfo.pos}${ship.onExpedition ? ' (远征中锁死!)' : ''}`
      : null;

    const pLv = ship.positions.lv;
    const pTab = ship.positions.tab_lv;
    const pStype = ship.positions.stype;
    const pNew = ship.positions.new;

    let mainPosText = '';
    let subPosText = '';

    if (sortMode === 'tab_lv' && pTab) {
      mainPosText = `[${pTab.tabLabel}Tab·Lv顺] 第 ${pTab.page} 页 · 第 ${pTab.row} 行`;
      subPosText = pLv ? `全舰Lv顺 第${pLv.page}页#${pLv.row}` : '';
    } else if (sortMode === 'stype' && pStype) {
      mainPosText = `[舰种顺] 第 ${pStype.page} 页 · 第 ${pStype.row} 行`;
      subPosText = pTab ? `${pTab.tabLabel}Tab 第${pTab.page}页#${pTab.row}` : '';
    } else if (sortMode === 'new' && pNew) {
      mainPosText = `[NEW入手顺] 第 ${pNew.page} 页 · 第 ${pNew.row} 行`;
      subPosText = pLv ? `Lv顺 第${pLv.page}页#${pLv.row}` : '';
    } else {
      mainPosText = pLv ? `[Lv顺] 第 ${pLv.page} 页 · 第 ${pLv.row} 行` : '母港列表';
      subPosText = pTab ? `${pTab.tabLabel}Tab 第${pTab.page}页#${pTab.row}` : '';
    }

    return {
      fleetBadge,
      primary: fleetBadge ? `已在 ${fleetBadge}` : mainPosText,
      listPos: mainPosText,
      secondary: fleetBadge ? `选船表：${mainPosText}` : subPosText,
      isExpeditionLocked: ship.onExpedition,
      isInFleet1: Boolean(ship.fleetInfo && ship.fleetInfo.fleetId === 1),
      damageState: ship.damageState,
      inDock: ship.inDock,
    };
  }

  /**
   * 格式化装备在游戏内的精确位置描述（区分：已在本舰身上 / 穿在其他舰娘身上 / 空闲仓库页码）
   */
  function formatEquipLocation(equip, targetShipRosterId, sortMode = 'lv') {
    if (!equip) {
      return {
        kind: 'missing',
        badgeText: '仓库暂无匹配装备',
        detailText: '可用下位同类装备替代',
      };
    }

    // 情况 A：当前正穿在某艘舰娘身上
    if (equip.holder) {
      const h = equip.holder;
      const slotLabel = h.isExSlot ? '补强增设孔' : `第 ${h.slotIndex} 格`;
      if (targetShipRosterId && h.shipRosterId === targetShipRosterId) {
        return {
          kind: 'already_on_self',
          badgeText: `✓ 已在本舰 ${slotLabel}`,
          detailText: '无需更换，直接保留即可',
          slotLabel,
        };
      }

      let holderWhere = '';
      if (h.fleetInfo) {
        holderWhere = `${h.fleetInfo.fleetName}#${h.fleetInfo.pos}`;
      } else if (h.shipPositions) {
        const p =
          sortMode === 'tab_lv' && h.shipPositions.tab_lv
            ? `${h.shipPositions.tab_lv.tabLabel}Tab第${h.shipPositions.tab_lv.page}页#${h.shipPositions.tab_lv.row}`
            : h.shipPositions.lv
            ? `Lv顺第${h.shipPositions.lv.page}页#${h.shipPositions.lv.row}`
            : '';
        holderWhere = p;
      }

      return {
        kind: h.onExpedition ? 'locked_expedition' : 'on_other_ship',
        badgeText: `穿在：${h.shipName} (Lv.${h.shipLv}) ${slotLabel}`,
        detailText: h.onExpedition
          ? '⚠️ 该舰正在远征中，归来前无法拆卸此装备'
          : `持有舰位置：${holderWhere || '母港'}（勾选「他艦娘装備中」可直接换装）`,
        holderShipName: h.shipName,
        slotLabel,
      };
    }

    // 情况 B：未穿戴，位于空闲仓库中
    const fp = equip.freePositions;
    if (fp && fp.group && fp.all) {
      return {
        kind: 'free_stock',
        badgeText: `空闲仓库：[${fp.group.groupLabel}] 第 ${fp.group.page} 页 · 第 ${fp.group.row} 行`,
        detailText: `未装备总表：第 ${fp.all.page} 页 · 第 ${fp.all.row} 行` +
          (fp.type2 ? `（仅看${fp.type2.type2Label}：第${fp.type2.page}页#${fp.type2.row}）` : ''),
      };
    }

    return {
      kind: 'free_stock',
      badgeText: '空闲仓库（未穿戴）',
      detailText: '',
    };
  }

  /**
   * 支持将制空权模拟器 (noro6 / kancolle-calc) 导出的舰娘/装备数组 JSON 转换为标准输入
   * 方便没有打开 Poi 的提督直接粘贴 JSON 在网页版定位！
   */
  function parseExternalJson(jsonObj, fallbackMasters) {
    if (!jsonObj || typeof jsonObj !== 'object') {
      throw new Error('无效的 JSON 数据格式');
    }

    // 1. 若本身就是包含 ships / equips 的完整快照 (Poi 导出格式)
    if (jsonObj.ships && jsonObj.equips) {
      return {
        ...fallbackMasters,
        ...jsonObj,
        $ships: jsonObj.$ships || (fallbackMasters && fallbackMasters.$ships) || {},
        $equips: jsonObj.$equips || (fallbackMasters && fallbackMasters.$equips) || {},
      };
    }
    if (jsonObj.info && jsonObj.info.ships) {
      return {
        ships: jsonObj.info.ships,
        equips: jsonObj.info.equips || {},
        fleets: jsonObj.info.fleets || [],
        repairs: jsonObj.info.repairs || [],
        quests: jsonObj.info.quests || {},
        $ships: (jsonObj.const && jsonObj.const.$ships) || (fallbackMasters && fallbackMasters.$ships) || {},
        $equips: (jsonObj.const && jsonObj.const.$equips) || (fallbackMasters && fallbackMasters.$equips) || {},
      };
    }

    // 2. 兼容制空权模拟器 noro6 格式：{ ships: [{ api_ship_id/id, api_lv/lv, ... }], items/equips: [{ api_slotitem_id/id, api_level/lv }] }
    if (Array.isArray(jsonObj) && jsonObj.length > 0) {
      const sample = jsonObj[0];
      // 判断是舰娘数组还是装备数组
      if (sample.api_ship_id || (sample.id && sample.lv && (sample.st || sample.exp))) {
        const ships = {};
        jsonObj.forEach((s, idx) => {
          const rid = Number(s.api_id || idx + 1);
          ships[rid] = {
            api_id: rid,
            api_ship_id: Number(s.api_ship_id || s.id),
            api_lv: Number(s.api_lv || s.lv || 1),
            api_cond: Number(s.api_cond || 49),
            api_nowhp: Number(s.api_nowhp || 45),
            api_maxhp: Number(s.api_maxhp || 45),
            api_slot: Array.isArray(s.api_slot) ? s.api_slot : [-1, -1, -1, -1, -1],
            api_slot_ex: Number(s.api_slot_ex || (s.ex ? -1 : 0)),
            api_taisen: Array.isArray(s.api_taisen) ? s.api_taisen : [Number(s.asw || (s.st && s.st[4]) || 65), 99],
            api_sakuteki: Array.isArray(s.api_sakuteki) ? s.api_sakuteki : [Number(s.los || (s.st && s.st[5]) || 50), 99],
          };
        });
        return {
          ...(fallbackMasters || {}),
          ships,
          fleets: [],
          repairs: [],
        };
      }
    }

    throw new Error('未能识别的 JSON 结构，请粘贴包含 ships/equips 的 Poi 状态或导出 JSON');
  }

  return {
    ITEMS_PER_PAGE,
    buildPortIndex,
    formatShipLocation,
    formatEquipLocation,
    parseExternalJson,
  };
});
