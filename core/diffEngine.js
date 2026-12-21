/**
 * 第 1 舰队实时 Diff 极速换装步骤比对引擎 (Read-Only)
 * 核心能力：
 * 1. 自动对比【当前第 1 舰队真实状态】与【目标推荐配队/配装】，仅输出需要变动的最小操作步骤
 * 2. 编成智能消步：自动识别「已在正确号位」「第1舰队内直接拖拽互换」「从选船列表第P页第R行换入」与「防沟必卸多余舰」
 * 3. 改装智能免拆：同名同改修★同熟练度装备自动判定等价就位；非飞机槽忽略无意义的排列顺序差异；飞机槽严格对齐搭载格
 * 4. 秋刀鱼护渔检查：若模板禁止爆雷，自动检测未覆盖余格中的残留爆雷/投射机并提示卸除
 * 5. 在 Poi 实机环境下随游戏 API 响应 100% 自动消步；同时提供纯内存演示模拟器供离线网页体验消步过程
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./constants'),
      require('./locatorEngine')
    );
  } else {
    root.KCSmartDiff = factory(
      root.KCSmartConstants,
      root.KCSmartLocator
    );
  }
})(typeof self !== 'undefined' ? self : this, function (_Constants, Locator) {
  'use strict';

  // 受格位搭载量 (onslot) 影响的航空装备类别 (api_type[2])
  const SLOT_SIZE_SENSITIVE_TYPE2 = new Set([6, 7, 8, 9, 10, 11, 25, 26, 41, 45]);

  function formatEquipLabel(eq) {
    if (!eq) return '未知装备';
    const star = eq.starText ? ` ${eq.starText}` : '';
    const alv = eq.alvText ? ` ${eq.alvText}` : '';
    return `${eq.zhName}${star}${alv}`;
  }

  function cleanPosText(rawPos) {
    if (!rawPos) return '';
    return rawPos
      .replace(/^\[(.+?)Tab·Lv顺\]\s*/, '$1 ')
      .replace(/^\[(.+?)\]\s*/, '$1 ')
      .replace(/第\s*(\d+)\s*页\s*[·\s]*第\s*(\d+)\s*行/, '$1页 $2行')
      .trim();
  }

  function isEquivalentEquip(curEq, targetEq) {
    if (!curEq || !targetEq) return false;
    if (curEq.rosterId === targetEq.rosterId) return true;
    return (
      curEq.masterId === targetEq.masterId &&
      Number(curEq.level || 0) === Number(targetEq.level || 0) &&
      Number(curEq.alv || 0) === Number(targetEq.alv || 0)
    );
  }

  function isSlotOrderSensitive(ship, slotIndex, equip) {
    if (!ship || !equip) return false;
    if (!SLOT_SIZE_SENSITIVE_TYPE2.has(Number(equip.type2))) return false;
    const onslots = (ship.onslot || []).slice(0, ship.slotNum || 3);
    const uniqueSizes = new Set(onslots);
    // 只有舰娘各格搭载量不同时，飞机放第几格才会影响制空和开幕伤害
    return uniqueSizes.size > 1 && (onslots[slotIndex] || 0) >= 0;
  }

  /**
   * 计算当前第 1 舰队与目标匹配方案之间的最小操作差集
   */
  function buildFleetDiffSteps(matchedResult, portIndex, options = {}) {
    if (!matchedResult || !portIndex) {
      return null;
    }

    const sortMode = options.sortMode || 'lv';
    const unhookedQuests = options.unhookedQuests || [];
    const template = matchedResult.template || {};
    const slotResults = matchedResult.slotResults || [];
    const targetShipCount = slotResults.length;

    const fleet1Obj = (portIndex.fleets && portIndex.fleets[0]) || {
      api_id: 1,
      api_name: '第1舰队',
      api_ship: [-1, -1, -1, -1, -1, -1],
    };
    const rawFleet1Ids = Array.isArray(fleet1Obj.api_ship) ? fleet1Obj.api_ship.map(Number) : [];
    const realFleet1Ids = [0, 1, 2, 3, 4, 5].map((i) =>
      rawFleet1Ids[i] > 0 ? rawFleet1Ids[i] : -1
    );
    // 维护一份工作副本，避免同一对舰娘互换时生成两条重复的拖拽提示
    const workingFleet1Ids = realFleet1Ids.slice();

    const shipSteps = [];
    const equipSteps = [];
    let matchedShipCount = 0;
    let totalShipTargets = targetShipCount;
    let matchedEquipCount = 0;
    let totalEquipTargets = 0;
    let blockedCount = 0;

    // ==================== 阶段 1：编成差集 (1 ~ 6 号位) ====================
    for (let pos = 1; pos <= targetShipCount; pos++) {
      const idx = pos - 1;
      const sr = slotResults[idx];

      if (!sr || !sr.ship) {
        blockedCount += 1;
        shipSteps.push({
          id: `ship-missing-${pos}`,
          stage: 'ship',
          status: 'blocked',
          actionKind: 'missing_ship',
          badge: '缺少舰娘',
          slotNumber: pos,
          slotTag: `#${pos}`,
          itemText: (sr && sr.missingReason) || '缺少符合条件舰娘',
          whereText: '缺舰',
          title: `#${pos} 号位无法配齐：${(sr && sr.missingReason) || '母港缺少符合条件的舰娘'}`,
          subDetail: '可使用同类下位舰娘替代，或先解除远征/入渠占用',
          simAction: null,
        });
        continue;
      }

      const targetShip = sr.ship;
      // 若真实第 1 舰队该位置已经是目标舰娘，则记为已完成
      if (realFleet1Ids[idx] === targetShip.rosterId) {
        matchedShipCount += 1;
        workingFleet1Ids[idx] = targetShip.rosterId;
        continue;
      }

      // 若由前序同队拖拽交换刚好顺带把这艘船换到了正确位置，也算一条拖拽解决两格
      if (workingFleet1Ids[idx] === targetShip.rosterId) {
        matchedShipCount += 1;
        continue;
      }

      // 检查目标舰娘是否已经在当前第 1 舰队的其他位置
      const otherIdxInFleet1 = workingFleet1Ids.indexOf(targetShip.rosterId);
      if (otherIdxInFleet1 !== -1 && otherIdxInFleet1 !== idx) {
        const displacedId = workingFleet1Ids[idx];
        const displacedShip = displacedId > 0 ? portIndex.shipById[displacedId] : null;
        // 同步更新虚拟工作队列（游戏内拖拽互换会交换两艘船的位置）
        workingFleet1Ids[otherIdxInFleet1] = displacedId;
        workingFleet1Ids[idx] = targetShip.rosterId;

        shipSteps.push({
          id: `ship-drag-${pos}-${targetShip.rosterId}`,
          stage: 'ship',
          status: 'pending',
          actionKind: 'drag_fleet1',
          badge: '队内拖拽',
          slotNumber: pos,
          slotTag: `#${pos}`,
          itemText: `${targetShip.zhName}`,
          whereText: `从队内 #${otherIdxInFleet1 + 1} 拖过来`,
          title: `第1舰队内直接拖拽：把 #${otherIdxInFleet1 + 1}「${targetShip.zhName}」拖到 #${pos}${pos === 1 ? '（旗舰位）' : ' 号位'}`,
          subDetail: displacedShip
            ? `无需打开选船列表，直接按住拖拽即可与「${displacedShip.zhName}」互换位置`
            : '在【編成】界面直接按住舰娘卡片拖过去即可',
          simAction: {
            type: 'set_fleet1_slot',
            slotIndex: idx,
            shipRosterId: targetShip.rosterId,
          },
        });
      } else {
        const sLoc = Locator.formatShipLocation(targetShip, sortMode);
        const curShip = realFleet1Ids[idx] > 0 ? portIndex.shipById[realFleet1Ids[idx]] : null;
        workingFleet1Ids[idx] = targetShip.rosterId;

        if (targetShip.onExpedition) {
          blockedCount += 1;
        }

        const shortList = cleanPosText(sLoc.listPos);
        shipSteps.push({
          id: `ship-pick-${pos}-${targetShip.rosterId}`,
          stage: 'ship',
          status: targetShip.onExpedition ? 'blocked' : 'pending',
          actionKind: targetShip.fleetInfo ? 'cross_fleet_ship' : 'pick_ship',
          badge: targetShip.onExpedition
            ? '远征锁死'
            : targetShip.fleetInfo
            ? `跨队调入(${targetShip.fleetInfo.fleetName}#${targetShip.fleetInfo.pos})`
            : '列表选船',
          slotNumber: pos,
          slotTag: `#${pos}`,
          itemText: `${targetShip.zhName}  Lv.${targetShip.lv}`,
          whereText: targetShip.onExpedition
            ? '远征中锁死'
            : targetShip.fleetInfo
            ? `${shortList}（原${targetShip.fleetInfo.fleetName}#${targetShip.fleetInfo.pos}）`
            : shortList,
          title: `点第1舰队 #${pos}【変更】→ 选 ${sLoc.listPos}「${targetShip.zhName} (Lv.${targetShip.lv})」`,
          subDetail:
            `替换当前 #${pos}（${curShip ? curShip.zhName : '空位'}）` +
            (targetShip.fleetInfo && !targetShip.onExpedition
              ? `；原在 ${targetShip.fleetInfo.fleetName}#${targetShip.fleetInfo.pos}，选船表直接点选即可调入`
              : '') +
            (sLoc.secondary ? `；${sLoc.secondary}` : ''),
          simAction: targetShip.onExpedition
            ? null
            : {
                type: 'set_fleet1_slot',
                slotIndex: idx,
                shipRosterId: targetShip.rosterId,
              },
        });
      }
    }

    // 检查超出推荐人数的多余号位（例如 1-5 限 4 船、1-2 限 5 船，多带船必沟！）
    // 从后往前 (#6 -> #target+1) 提示卸除，避免游戏内前移补位导致看错格号
    for (let pos = 6; pos > targetShipCount; pos--) {
      const idx = pos - 1;
      const extraShipId = realFleet1Ids[idx];
      if (extraShipId > 0) {
        totalShipTargets += 1;
        const extraShip = portIndex.shipById[extraShipId];
        shipSteps.push({
          id: `ship-remove-extra-${pos}-${extraShipId}`,
          stage: 'ship',
          status: 'pending',
          actionKind: 'remove_extra_ship',
          badge: '🚨 防沟必卸',
          slotNumber: pos,
          slotTag: `#${pos}`,
          itemText: `卸下 ${extraShip ? extraShip.zhName : '#' + extraShipId}`,
          whereText: `本图限 ${targetShipCount} 船防沟`,
          title: `卸下第1舰队 #${pos}「${extraShip ? extraShip.zhName : '#' + extraShipId}」（点【はずす】或拖出框外）`,
          subDetail: `本图严格要求 ≤ ${targetShipCount} 艘舰娘带路，保留第 ${pos} 号位进图必沟！`,
          simAction: {
            type: 'remove_fleet1_slot',
            slotIndex: idx,
          },
        });
      }
    }

    // ==================== 阶段 2：改装差集 (逐舰逐格比对) ====================
    // 先收集全队所有被明确指名占用的装备 rosterId，防止等价判定误吞其他位置急需的孤品
    const globallyReservedIds = new Set();
    slotResults.forEach((sr) => {
      (sr.equips || []).forEach((er) => {
        if (er.equip) globallyReservedIds.add(er.equip.rosterId);
      });
      if (sr.exEquip && sr.exEquip.equip) {
        globallyReservedIds.add(sr.exEquip.equip.rosterId);
      }
    });

    slotResults.forEach((sr) => {
      const ship = sr.ship;
      if (!ship) return;

      const recMain = sr.equips || [];
      const shipSlotCount = Math.max(ship.slotNum || 3, recMain.length);
      const curMainEquips = [];
      for (let i = 0; i < shipSlotCount; i++) {
        const eid = ship.slots[i];
        curMainEquips.push(eid > 0 ? portIndex.equipById[eid] || null : null);
      }

      const recMatched = new Array(recMain.length).fill(false);
      const curUsed = new Array(shipSlotCount).fill(false);

      // 2.1 第一遍：同格位精确命中或同属性同星级等价命中
      for (let i = 0; i < recMain.length; i++) {
        const targetEq = recMain[i].equip;
        if (!targetEq) continue;
        const curEq = curMainEquips[i];
        if (!curEq) continue;

        const exactSame = curEq.rosterId === targetEq.rosterId;
        const equivFree =
          isEquivalentEquip(curEq, targetEq) && !globallyReservedIds.has(curEq.rosterId);
        if (exactSame || equivFree) {
          recMatched[i] = true;
          curUsed[i] = true;
        }
      }

      // 2.2 第二遍：对不受搭载量影响的非飞机装备（主炮/声呐/投射/电探/探照灯等），本舰其他槽位已装则免折腾调序
      for (let i = 0; i < recMain.length; i++) {
        if (recMatched[i]) continue;
        const targetEq = recMain[i].equip;
        if (!targetEq) continue;
        if (isSlotOrderSensitive(ship, i, targetEq)) continue;

        for (let j = 0; j < shipSlotCount; j++) {
          if (curUsed[j]) continue;
          const curEq = curMainEquips[j];
          if (!curEq) continue;
          if (isSlotOrderSensitive(ship, j, curEq)) continue;

          const exactSame = curEq.rosterId === targetEq.rosterId;
          const equivFree =
            isEquivalentEquip(curEq, targetEq) && !globallyReservedIds.has(curEq.rosterId);
          if (exactSame || equivFree) {
            recMatched[i] = true;
            curUsed[j] = true;
            break;
          }
        }
      }

      // 2.3 为所有未就位的主槽位生成最快换装操作指引
      for (let i = 0; i < recMain.length; i++) {
        totalEquipTargets += 1;
        if (recMatched[i]) {
          matchedEquipCount += 1;
          continue;
        }

        const er = recMain[i];
        const targetEq = er.equip;
        if (!targetEq) {
          blockedCount += 1;
          equipSteps.push({
            id: `eq-miss-${ship.rosterId}-${i}`,
            stage: 'equip',
            status: 'blocked',
            actionKind: 'missing_equip',
            badge: '缺同类装',
            shipRosterId: ship.rosterId,
            shipPos: sr.slotNumber,
            shipName: ship.zhName,
            slotLabel: `第 ${i + 1} 格`,
            shortSlot: `${i + 1}格`,
            itemText: `缺 ${er.roleLabel}`,
            whereKind: 'danger',
            whereText: '仓库无可用',
            title: `「${ship.zhName}」第 ${i + 1} 格：仓库缺少可用【${er.roleLabel}】`,
            subDetail: '请选用任意同类下位装备填空',
            simAction: null,
          });
          continue;
        }

        const eqLabel = formatEquipLabel(targetEq);
        const curAtSlot = curMainEquips[i];
        const replaceHint = curAtSlot ? `（替换原「${curAtSlot.zhName}」）` : '（当前为空格）';

        if (targetEq.holder && targetEq.holder.shipRosterId === ship.rosterId) {
          // 已在本舰其他格，但因飞机搭载格差异需要拖到正确格位
          const fromLabel = targetEq.holder.isExSlot
            ? '补强孔'
            : `${targetEq.holder.slotIndex}格`;
          equipSteps.push({
            id: `eq-self-${ship.rosterId}-${i}-${targetEq.rosterId}`,
            stage: 'equip',
            status: 'pending',
            actionKind: 'drag_self_equip',
            badge: '本舰调格',
            shipRosterId: ship.rosterId,
            shipPos: sr.slotNumber,
            shipName: ship.zhName,
            slotLabel: `第 ${i + 1} 格`,
            shortSlot: `${i + 1}格`,
            itemText: eqLabel,
            whereKind: 'self',
            whereText: `本舰 ${fromLabel} 拖入`,
            title: `改装「${ship.zhName}」：本舰内把 ${fromLabel}「${eqLabel}」拖到 第 ${i + 1} 格`,
            subDetail: `对齐搭载量 [${er.onslot}] 以保证制空与开幕伤害最大化`,
            simAction: {
              type: 'equip_ship_slot',
              shipRosterId: ship.rosterId,
              slotIndex: i,
              equipRosterId: targetEq.rosterId,
            },
          });
        } else if (targetEq.holder) {
          const h = targetEq.holder;
          const holderSlot = h.isExSlot ? '补强孔' : `第 ${h.slotIndex} 格`;
          const holderFleet = h.fleetInfo ? `${h.fleetInfo.fleetName}#${h.fleetInfo.pos}` : '母港';
          if (h.onExpedition) blockedCount += 1;
          equipSteps.push({
            id: `eq-steal-${ship.rosterId}-${i}-${targetEq.rosterId}`,
            stage: 'equip',
            status: h.onExpedition ? 'blocked' : 'pending',
            actionKind: 'steal_other_ship',
            badge: '跨舰直扒',
            shipRosterId: ship.rosterId,
            shipPos: sr.slotNumber,
            shipName: ship.zhName,
            slotLabel: `第 ${i + 1} 格`,
            shortSlot: `${i + 1}格`,
            itemText: eqLabel,
            whereKind: h.onExpedition ? 'danger' : 'other',
            whereText: h.onExpedition ? `${h.shipName}(远征锁)` : `他舰 · ${h.shipName}`,
            title: `改装「${ship.zhName}」第 ${i + 1} 格：勾右下角【他艦娘装備中】→ 直接选「${h.shipName} (Lv.${h.shipLv})」的「${eqLabel}」`,
            subDetail: `原穿在 ${h.shipName}（${holderFleet}）${holderSlot}${replaceHint}，直接换装无需先去原舰卸下`,
            simAction: h.onExpedition
              ? null
              : {
                  type: 'equip_ship_slot',
                  shipRosterId: ship.rosterId,
                  slotIndex: i,
                  equipRosterId: targetEq.rosterId,
                },
          });
        } else {
          const fp = targetEq.freePositions;
          const groupGuide =
            fp && fp.group
              ? `右侧筛【${fp.group.groupLabel}】第 ${fp.group.page} 页 第 ${fp.group.row} 行`
              : '空闲仓库列表';
          const shortGroup =
            fp && fp.group
              ? `${fp.group.groupLabel.split('/')[0]} ${fp.group.page}页 ${fp.group.row}行`
              : '空闲仓库';
          equipSteps.push({
            id: `eq-free-${ship.rosterId}-${i}-${targetEq.rosterId}`,
            stage: 'equip',
            status: 'pending',
            actionKind: 'pick_free_equip',
            badge: '空闲仓库',
            shipRosterId: ship.rosterId,
            shipPos: sr.slotNumber,
            shipName: ship.zhName,
            slotLabel: `第 ${i + 1} 格`,
            shortSlot: `${i + 1}格`,
            itemText: eqLabel,
            whereKind: 'free',
            whereText: shortGroup,
            title: `改装「${ship.zhName}」第 ${i + 1} 格：${groupGuide} → 装上「${eqLabel}」`,
            subDetail:
              (fp && fp.all ? `未装备总表：第 ${fp.all.page} 页 第 ${fp.all.row} 行` : '') +
              (fp && fp.type2 ? `（仅看${fp.type2.type2Label}：第${fp.type2.page}页#${fp.type2.row}）` : '') +
              replaceHint,
            simAction: {
              type: 'equip_ship_slot',
              shipRosterId: ship.rosterId,
              slotIndex: i,
              equipRosterId: targetEq.rosterId,
            },
          });
        }
      }

      // 2.4 若为秋刀鱼护渔无爆雷模板 (forbidDepthCharge)，检查未被模板占用的多余槽位是否还残留着爆雷系(type2===15)！
      if (template.forbidDepthCharge) {
        for (let k = recMain.length; k < shipSlotCount; k++) {
          const leftoverEq = curMainEquips[k];
          if (leftoverEq && Number(leftoverEq.type2) === 15) {
            totalEquipTargets += 1;
            equipSteps.push({
              id: `eq-rm-dc-${ship.rosterId}-${k}`,
              stage: 'equip',
              status: 'pending',
              actionKind: 'remove_depth_charge',
              badge: '💣 护渔必卸',
              shipRosterId: ship.rosterId,
              shipPos: sr.slotNumber,
              shipName: ship.zhName,
              slotLabel: `第 ${k + 1} 格`,
              shortSlot: `${k + 1}格`,
              itemText: `卸下 ${leftoverEq.zhName}`,
              whereKind: 'danger',
              whereText: '爆雷伤渔场',
              title: `卸下「${ship.zhName}」第 ${k + 1} 格残留的爆雷系「${leftoverEq.zhName}」`,
              subDetail: '爆雷与爆雷投射机会剧烈破坏秋刀鱼渔场导致掉率暴跌，请拖出框外卸除！',
              simAction: {
                type: 'unequip_ship_slot',
                shipRosterId: ship.rosterId,
                slotIndex: k,
              },
            });
          }
        }
      }

      // 2.5 检查补强增设（打孔格）
      if (ship.hasExSlot && sr.exEquip && sr.exEquip.equip) {
        totalEquipTargets += 1;
        const exTarget = sr.exEquip.equip;
        const curEx = ship.slotEx > 0 ? portIndex.equipById[ship.slotEx] : null;
        const exAlreadyOk =
          curEx &&
          (curEx.rosterId === exTarget.rosterId ||
            (isEquivalentEquip(curEx, exTarget) && !globallyReservedIds.has(curEx.rosterId)));

        if (exAlreadyOk) {
          matchedEquipCount += 1;
        } else {
          const eqLabel = formatEquipLabel(exTarget);
          if (exTarget.holder && exTarget.holder.shipRosterId !== ship.rosterId) {
            const h = exTarget.holder;
            equipSteps.push({
              id: `eq-ex-steal-${ship.rosterId}-${exTarget.rosterId}`,
              stage: 'equip',
              status: h.onExpedition ? 'blocked' : 'pending',
              actionKind: 'steal_other_ship',
              badge: '补强孔直扒',
              shipRosterId: ship.rosterId,
              shipPos: sr.slotNumber,
              shipName: ship.zhName,
              slotLabel: '补强孔',
              shortSlot: '补强孔',
              itemText: eqLabel,
              whereKind: h.onExpedition ? 'danger' : 'other',
              whereText: h.onExpedition ? `${h.shipName}(远征锁)` : `他舰 · ${h.shipName}`,
              title: `改装「${ship.zhName}」补强孔：勾【他艦娘装備中】→ 选「${h.shipName}」身上的「${eqLabel}」`,
              subDetail: `利用补强增设孔白嫖属性/渔具加成，不占主槽位`,
              simAction: h.onExpedition
                ? null
                : {
                    type: 'equip_ship_ex',
                    shipRosterId: ship.rosterId,
                    equipRosterId: exTarget.rosterId,
                  },
            });
          } else {
            const fp = exTarget.freePositions;
            const groupGuide =
              fp && fp.group
                ? `右侧筛【${fp.group.groupLabel}】第 ${fp.group.page} 页 第 ${fp.group.row} 行`
                : '空闲仓库';
            const shortGroup =
              fp && fp.group
                ? `${fp.group.groupLabel.split('/')[0]} ${fp.group.page}页 ${fp.group.row}行`
                : '空闲仓库';
            equipSteps.push({
              id: `eq-ex-free-${ship.rosterId}-${exTarget.rosterId}`,
              stage: 'equip',
              status: 'pending',
              actionKind: 'pick_free_equip',
              badge: '补强孔装入',
              shipRosterId: ship.rosterId,
              shipPos: sr.slotNumber,
              shipName: ship.zhName,
              slotLabel: '补强孔',
              shortSlot: '补强孔',
              itemText: eqLabel,
              whereKind: 'free',
              whereText: shortGroup,
              title: `改装「${ship.zhName}」补强孔：${groupGuide} → 装上「${eqLabel}」`,
              subDetail: fp && fp.all ? `未装备总表：第 ${fp.all.page} 页 第 ${fp.all.row} 行` : '',
              simAction: {
                type: 'equip_ship_ex',
                shipRosterId: ship.rosterId,
                equipRosterId: exTarget.rosterId,
              },
            });
          }
        }
      }
    });

    // ==================== 阶段 3：出击前终检 ====================
    const activeTargetShips = slotResults.map((sr) => sr.ship).filter(Boolean);
    const taihaShips = activeTargetShips.filter((s) => s.damageState === 'taiha' || s.inDock);
    const needSupplyShips = activeTargetShips.filter((s) => s.needsSupply);

    const pendingShipSteps = shipSteps.filter((s) => s.status !== 'done');
    const pendingEquipSteps = equipSteps.filter((s) => s.status !== 'done');

    // 按舰娘分组改装步骤，避免同一艘船重复打印多次船名造成视觉疲劳
    const groupedEquipMap = new Map();
    pendingEquipSteps.forEach((st) => {
      const key = st.shipRosterId || st.shipName;
      if (!groupedEquipMap.has(key)) {
        groupedEquipMap.set(key, {
          shipRosterId: st.shipRosterId,
          shipPos: st.shipPos || 0,
          shipName: st.shipName,
          steps: [],
        });
      }
      groupedEquipMap.get(key).steps.push(st);
    });
    const groupedEquipSteps = Array.from(groupedEquipMap.values());
    const totalChecks = Math.max(1, totalShipTargets + totalEquipTargets);
    const doneChecks = matchedShipCount + matchedEquipCount;
    const progressPercent =
      pendingShipSteps.length === 0 && pendingEquipSteps.length === 0 && blockedCount === 0
        ? 100
        : Math.min(99, Math.round((doneChecks / totalChecks) * 100));

    const isFleetMatched =
      pendingShipSteps.length === 0 && pendingEquipSteps.length === 0 && blockedCount === 0;
    const isReadyToSortie =
      isFleetMatched &&
      taihaShips.length === 0 &&
      needSupplyShips.length === 0 &&
      unhookedQuests.length === 0;

    return {
      isFleetMatched,
      isReadyToSortie,
      progressPercent,
      matchedShipCount,
      totalShipTargets,
      matchedEquipCount,
      totalEquipTargets,
      pendingShipSteps,
      pendingEquipSteps,
      groupedEquipSteps,
      totalPendingCount: pendingShipSteps.length + pendingEquipSteps.length,
      blockedCount,
      unhookedQuests,
      taihaShips,
      needSupplyShips,
    };
  }

  /**
   * 纯内存演示辅助：在离线预览版中模拟游戏内单步或一键配装完成后的母港状态更新
   * （Poi 实机连接时无需调用，由游戏自身 Redux 数据流全自动实时驱动）
   */
  function applySimActionToPortData(rawPortData, simAction) {
    if (!rawPortData || !simAction) return rawPortData;

    const nextShips = { ...(rawPortData.ships || {}) };
    const nextEquips = { ...(rawPortData.equips || {}) };
    const nextFleets = (rawPortData.fleets || []).map((f) => ({
      ...f,
      api_ship: Array.isArray(f.api_ship) ? f.api_ship.slice() : [-1, -1, -1, -1, -1, -1],
    }));
    if (nextFleets.length === 0) {
      nextFleets.push({ api_id: 1, api_name: '第一主力艦隊', api_ship: [-1, -1, -1, -1, -1, -1], api_mission: [0, 0, 0, 0] });
    }
    const mstEquips = rawPortData.$equips || {};

    function cloneShip(sId) {
      const orig = nextShips[sId];
      if (!orig) return null;
      const copy = {
        ...orig,
        api_slot: Array.isArray(orig.api_slot) ? orig.api_slot.slice() : [-1, -1, -1, -1, -1],
        api_taisen: Array.isArray(orig.api_taisen) ? orig.api_taisen.slice() : [60, 99],
      };
      nextShips[sId] = copy;
      return copy;
    }

    function calcEquippedTais(shipObj) {
      let sum = 0;
      (shipObj.api_slot || []).forEach((eid) => {
        if (eid > 0 && nextEquips[eid]) {
          const m = mstEquips[nextEquips[eid].api_slotitem_id];
          if (m && m.api_tais) sum += Number(m.api_tais);
        }
      });
      if (shipObj.api_slot_ex > 0 && nextEquips[shipObj.api_slot_ex]) {
        const m = mstEquips[nextEquips[shipObj.api_slot_ex].api_slotitem_id];
        if (m && m.api_tais) sum += Number(m.api_tais);
      }
      return sum;
    }

    function mutateShipEquip(sId, mutatorFn) {
      const sh = cloneShip(sId);
      if (!sh) return;
      const oldEqAsw = calcEquippedTais(sh);
      const nakedAsw = Math.max(0, Number((sh.api_taisen && sh.api_taisen[0]) || 0) - oldEqAsw);
      mutatorFn(sh);
      const newEqAsw = calcEquippedTais(sh);
      sh.api_taisen = [nakedAsw + newEqAsw, (sh.api_taisen && sh.api_taisen[1]) || 99];
    }

    function compactFleetArr(arr) {
      const valid = arr.filter((id) => Number(id) > 0);
      while (valid.length < 6) valid.push(-1);
      return valid.slice(0, 6);
    }

    const fleet1 = nextFleets[0];
    while (fleet1.api_ship.length < 6) fleet1.api_ship.push(-1);

    if (simAction.type === 'set_fleet1_slot') {
      const { slotIndex, shipRosterId } = simAction;
      const existingInF1 = fleet1.api_ship.indexOf(shipRosterId);
      if (existingInF1 !== -1) {
        const tmp = fleet1.api_ship[slotIndex];
        fleet1.api_ship[slotIndex] = shipRosterId;
        fleet1.api_ship[existingInF1] = tmp;
      } else {
        // 若在其他非远征舰队中，先从原舰队移出
        for (let fi = 1; fi < nextFleets.length; fi++) {
          const pos = nextFleets[fi].api_ship.indexOf(shipRosterId);
          if (pos !== -1) {
            nextFleets[fi].api_ship[pos] = -1;
            nextFleets[fi].api_ship = compactFleetArr(nextFleets[fi].api_ship);
          }
        }
        fleet1.api_ship[slotIndex] = shipRosterId;
      }
    } else if (simAction.type === 'remove_fleet1_slot') {
      fleet1.api_ship[simAction.slotIndex] = -1;
      fleet1.api_ship = compactFleetArr(fleet1.api_ship);
    } else if (simAction.type === 'equip_ship_slot') {
      const { shipRosterId, slotIndex, equipRosterId } = simAction;
      // 查找该装备目前是否在任何舰娘身上
      let prevOwnerId = null;
      let prevSlotIdx = -1;
      let prevIsEx = false;
      Object.keys(nextShips).forEach((sid) => {
        const s = nextShips[sid];
        if (!s) return;
        const mIdx = (s.api_slot || []).indexOf(equipRosterId);
        if (mIdx !== -1) {
          prevOwnerId = Number(sid);
          prevSlotIdx = mIdx;
        } else if (Number(s.api_slot_ex) === equipRosterId) {
          prevOwnerId = Number(sid);
          prevIsEx = true;
        }
      });

      if (prevOwnerId === shipRosterId && !prevIsEx && prevSlotIdx !== -1) {
        // 同舰主槽互换
        mutateShipEquip(shipRosterId, (sh) => {
          const tmp = sh.api_slot[slotIndex];
          sh.api_slot[slotIndex] = equipRosterId;
          sh.api_slot[prevSlotIdx] = tmp;
        });
      } else {
        if (prevOwnerId !== null) {
          mutateShipEquip(prevOwnerId, (sh) => {
            if (prevIsEx) sh.api_slot_ex = -1;
            else if (prevSlotIdx !== -1) sh.api_slot[prevSlotIdx] = -1;
          });
        }
        mutateShipEquip(shipRosterId, (sh) => {
          sh.api_slot[slotIndex] = equipRosterId;
        });
      }
    } else if (simAction.type === 'equip_ship_ex') {
      const { shipRosterId, equipRosterId } = simAction;
      Object.keys(nextShips).forEach((sid) => {
        const s = nextShips[sid];
        if (!s) return;
        const mIdx = (s.api_slot || []).indexOf(equipRosterId);
        if (mIdx !== -1) {
          mutateShipEquip(Number(sid), (sh) => {
            sh.api_slot[mIdx] = -1;
          });
        } else if (Number(s.api_slot_ex) === equipRosterId && Number(sid) !== shipRosterId) {
          mutateShipEquip(Number(sid), (sh) => {
            sh.api_slot_ex = -1;
          });
        }
      });
      mutateShipEquip(shipRosterId, (sh) => {
        sh.api_slot_ex = equipRosterId;
      });
    } else if (simAction.type === 'unequip_ship_slot') {
      mutateShipEquip(simAction.shipRosterId, (sh) => {
        sh.api_slot[simAction.slotIndex] = -1;
      });
    }

    return {
      ...rawPortData,
      ships: nextShips,
      equips: nextEquips,
      fleets: nextFleets,
    };
  }

  /**
   * 演示模式下：一键模拟把目标模板的所有待办换船与换装步骤全部执行完毕
   */
  function applyAllDiffStepsToPortData(rawPortData, template, options = {}) {
    const Loadout = options.LoadoutModule;
    if (!rawPortData || !template || !Loadout) return rawPortData;

    let workingData = rawPortData;
    // 迭代最多 40 步直至差集归零
    for (let guard = 0; guard < 40; guard++) {
      const pIdx = Locator.buildPortIndex(workingData);
      const matched = Loadout.matchTemplateToPort(template, pIdx, options);
      const diff = buildFleetDiffSteps(matched, pIdx, options);
      const nextStep =
        diff.pendingShipSteps.find((s) => s.simAction) ||
        diff.pendingEquipSteps.find((s) => s.simAction);
      if (!nextStep) break;
      workingData = applySimActionToPortData(workingData, nextStep.simAction);
    }
    return workingData;
  }

  return {
    buildFleetDiffSteps,
    applySimActionToPortData,
    applyAllDiffStepsToPortData,
  };
});
