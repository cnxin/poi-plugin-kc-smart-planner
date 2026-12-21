/**
 * 拟真镇守府演示数据集（用于离线浏览器体验及 Poi 未登录母港前的预览）
 * 包含 52 艘主力舰娘、115 件带改修★与熟练度>>的装备、4 支舰队（含远征锁死测试）及典型任务状态
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KCSmartMockData = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 构造装备主数据字典 ($equips)
  const $equips = {
    1: { api_id: 1, api_name: '12.7cm連装砲C型改二', api_type: [0, 0, 1, 1], api_houg: 3, api_tyku: 2, api_houm: 1, api_houk: 1 },
    2: { api_id: 2, api_name: '12.7cm連装砲D型改二', api_type: [0, 0, 1, 1], api_houg: 3, api_tyku: 3, api_houm: 2, api_houk: 2 },
    3: { api_id: 3, api_name: '10cm連装高角砲+高射装置', api_type: [0, 0, 1, 16], api_houg: 3, api_tyku: 10, api_houm: 1, api_houk: 1 },
    4: { api_id: 4, api_name: '20.3cm(3号)連装砲', api_type: [0, 0, 2, 2], api_houg: 10, api_tyku: 4, api_houm: 1 },
    5: { api_id: 5, api_name: '20.3cm(2号)連装砲', api_type: [0, 0, 2, 2], api_houg: 9, api_tyku: 3, api_houm: 1 },
    6: { api_id: 6, api_name: '41cm三連装砲改二', api_type: [0, 0, 3, 3], api_houg: 23, api_tyku: 6, api_houm: 5 },
    7: { api_id: 7, api_name: '35.6cm連装砲改二', api_type: [0, 0, 3, 3], api_houg: 18, api_tyku: 5, api_houm: 3 },
    8: { api_id: 8, api_name: '一式徹甲弾', api_type: [0, 0, 19, 13], api_houg: 9, api_houm: 2 },
    9: { api_id: 9, api_name: '三式弾改', api_type: [0, 0, 18, 12], api_houg: 3, api_tyku: 6, api_houm: 1 },
    10: { api_id: 10, api_name: '甲標的 丙型', api_type: [0, 0, 22, 5], api_raig: 14, api_houm: 1, api_houk: 1 },
    11: { api_id: 11, api_name: '61cm五連装(酸素)魚雷', api_type: [0, 0, 5, 5], api_raig: 12, api_houm: 1 },
    12: { api_id: 12, api_name: '試製FaT仕様九五式酸素魚雷改', api_type: [0, 0, 32, 5], api_raig: 14, api_houm: 7, api_houk: 2 },
    13: { api_id: 13, api_name: '烈風改二', api_type: [0, 0, 6, 6], api_tyku: 13, api_houk: 3 },
    14: { api_id: 14, api_name: '紫電改四', api_type: [0, 0, 6, 6], api_tyku: 11, api_houk: 3 },
    15: { api_id: 15, api_name: '零式艦戦53型(岩本隊)', api_type: [0, 0, 6, 6], api_tyku: 12, api_houm: 2, api_houk: 4 },
    16: { api_id: 16, api_name: '天山一二型(村田隊)', api_type: [0, 0, 8, 8], api_raig: 15, api_tyku: 1, api_saku: 4 },
    17: { api_id: 17, api_name: '流星改(一航戦/熟練)', api_type: [0, 0, 8, 8], api_raig: 15, api_tyku: 3, api_saku: 6 },
    18: { api_id: 18, api_name: '彗星一二型(六三四空/三号爆弾搭載機)', api_type: [0, 0, 7, 7], api_baku: 13, api_tyku: 3, api_leng: 3 },
    19: { api_id: 19, api_name: '彗星(江草隊)', api_type: [0, 0, 7, 7], api_baku: 13, api_tyku: 1, api_saku: 3, api_houm: 4 },
    20: { api_id: 20, api_name: '彩雲(東カロリン空)', api_type: [0, 0, 9, 9], api_houg: 1, api_saku: 10, api_houm: 2 },
    21: { api_id: 21, api_name: '二式水戦改(熟練)', api_type: [0, 0, 45, 43], api_tyku: 6, api_saku: 1, api_houk: 2 },
    22: { api_id: 22, api_name: '強風改', api_type: [0, 0, 45, 43], api_tyku: 5, api_houk: 3 },
    23: { api_id: 23, api_name: '瑞雲改二(六三四空)', api_type: [0, 0, 11, 10], api_baku: 10, api_tyku: 5, api_saku: 7, api_tais: 5 },
    24: { api_id: 24, api_name: '零式水上偵察機11型乙(熟練)', api_type: [0, 0, 10, 10], api_houg: 2, api_tyku: 1, api_tais: 8, api_saku: 8, api_houm: 3 },
    25: { api_id: 25, api_name: '紫雲', api_type: [0, 0, 10, 10], api_saku: 8, api_houm: 1 },
    26: { api_id: 26, api_name: '九八式水上偵察機(夜偵)', api_type: [0, 0, 10, 10], api_saku: 5, api_houm: 1 },
    27: { api_id: 27, api_name: '33号対水上電探', api_type: [0, 0, 12, 11], api_saku: 7, api_houm: 5 },
    28: { api_id: 28, api_name: '22号対水上電探改四', api_type: [0, 0, 12, 11], api_houg: 1, api_saku: 5, api_houm: 8 },
    29: { api_id: 29, api_name: '13号対空電探改', api_type: [0, 0, 12, 11], api_tyku: 4, api_saku: 4, api_houm: 2, api_houk: 1 },
    30: { api_id: 30, api_name: 'SG レーダー(初期型)', api_type: [0, 0, 12, 11], api_houg: 1, api_tyku: 3, api_saku: 9, api_houm: 8, api_houk: 4 },
    31: { api_id: 31, api_name: '四式水中聴音機', api_type: [0, 0, 14, 18], api_tais: 12, api_houm: 1 },
    32: { api_id: 32, api_name: '三式水中探信儀', api_type: [0, 0, 14, 18], api_tais: 10, api_houm: 2 },
    33: { api_id: 33, api_name: '三式爆雷投射機', api_type: [0, 0, 15, 17], api_tais: 8 },
    34: { api_id: 34, api_name: '二式爆雷', api_type: [0, 0, 15, 17], api_tais: 7 },
    35: { api_id: 35, api_name: '改良型艦本式タービン', api_type: [0, 0, 17, 19], api_houk: 6 },
    36: { api_id: 36, api_name: '新型高温高圧缶', api_type: [0, 0, 17, 19], api_houk: 13 },
    37: { api_id: 37, api_name: 'ドラム缶(輸送用)', api_type: [0, 0, 30, 25] },
    38: { api_id: 38, api_name: '大発動艇', api_type: [0, 0, 24, 20] },
    39: { api_id: 39, api_name: '特二式内火艇', api_type: [0, 0, 46, 36], api_tais: 1 },
    40: { api_id: 40, api_name: 'Bofors 40mm四連装機関砲', api_type: [0, 0, 21, 15], api_houg: 1, api_tyku: 11, api_houm: 1, api_houk: 2 },
    41: { api_id: 41, api_name: '水雷戦隊 熟練見張員', api_type: [0, 0, 39, 32], api_houg: 1, api_tyku: 1, api_saku: 2, api_houm: 2, api_houk: 3 },
    42: { api_id: 42, api_name: '探照灯', api_type: [0, 0, 29, 24], api_saku: 2 },
    43: { api_id: 43, api_name: '96式150cm探照灯', api_type: [0, 0, 42, 24], api_saku: 3 },
    44: { api_id: 44, api_name: 'Swordfish Mk.III(熟練)', api_type: [0, 0, 8, 8], api_houg: 4, api_raig: 8, api_tais: 10, api_saku: 5, api_houm: 4 },
    45: { api_id: 45, api_name: '三式水中探信儀改', api_type: [0, 0, 14, 18], api_houg: 1, api_tais: 11, api_houm: 3, api_houk: 2 },
    46: { api_id: 46, api_name: 'カ号観測機', api_type: [0, 0, 25, 21], api_tais: 9, api_houm: 1 },
    47: { api_id: 47, api_name: '12cm単装砲', api_type: [0, 0, 1, 1], api_houg: 1 },
    48: { api_id: 48, api_name: '12.7cm連装砲', api_type: [0, 0, 1, 1], api_houg: 2, api_tyku: 2 },
    49: { api_id: 49, api_name: '20.3cm連装砲', api_type: [0, 0, 2, 2], api_houg: 8, api_tyku: 3 },
    50: { api_id: 50, api_name: '35.6cm連装砲', api_type: [0, 0, 3, 3], api_houg: 15, api_tyku: 4 },
    51: { api_id: 51, api_name: '九九式艦爆', api_type: [0, 0, 7, 7], api_baku: 5 },
    52: { api_id: 52, api_name: '25mm単装機銃', api_type: [0, 0, 21, 15], api_tyku: 3, api_houk: 1 },
    53: { api_id: 53, api_name: '10cm連装高角砲', api_type: [0, 0, 1, 16], api_houg: 2, api_tyku: 7 },
    54: { api_id: 54, api_name: '32号対水上電探', api_type: [0, 0, 13, 11], api_saku: 10, api_houm: 8 },
  };

  // 构造装备实例池
  const equips = {};
  let eqSeq = 100;
  function addEq(masterId, level = 0, alv = 0, count = 1, locked = 1) {
    const ids = [];
    for (let i = 0; i < count; i++) {
      eqSeq += 1;
      equips[eqSeq] = {
        api_id: eqSeq,
        api_slotitem_id: masterId,
        api_level: level,
        api_alv: alv,
        api_locked: locked,
      };
      ids.push(eqSeq);
    }
    return ids;
  }

  const cGuns = addEq(1, 10, 0, 10);
  const dGuns = addEq(2, 6, 0, 6);
  const aaGuns = addEq(3, 10, 0, 6);
  const ca3Guns = addEq(4, 9, 0, 10);
  const ca2Guns = addEq(5, 6, 0, 4);
  const bb41Guns = addEq(6, 8, 0, 6);
  const bb356Guns = addEq(7, 10, 0, 4);
  const apShells = addEq(8, 9, 0, 4);
  const t3Shells = addEq(9, 4, 0, 4);
  const midgets = addEq(10, 0, 0, 5);
  const torps = addEq(11, 6, 0, 6);
  const subTorps = addEq(12, 4, 0, 6);
  const reppu = addEq(13, 0, 7, 3);
  const shiden = addEq(14, 6, 7, 5);
  const iwamoto = addEq(15, 10, 7, 1);
  const murata = addEq(16, 0, 7, 2);
  const ryusei = addEq(17, 0, 7, 3);
  const suisei634 = addEq(18, 0, 7, 2);
  const egusa = addEq(19, 0, 7, 2);
  const saiun = addEq(20, 0, 7, 2);
  const spf2 = addEq(21, 10, 7, 2);
  const kyofu = addEq(22, 7, 7, 2);
  const zuiun = addEq(23, 4, 7, 4);
  const recon11b = addEq(24, 0, 7, 3);
  const shiun = addEq(25, 4, 7, 3);
  addEq(26, 6, 7, 2); // 夜侦空闲
  const radar33 = addEq(27, 4, 0, 4);
  const radar22 = addEq(28, 8, 0, 4);
  const radar13 = addEq(29, 10, 0, 5);
  const sgRadar = addEq(30, 3, 0, 2);
  const sonar4 = addEq(31, 6, 0, 5);
  const sonar3 = addEq(32, 6, 0, 4);
  const dcp3 = addEq(33, 6, 0, 5);
  const dc2 = addEq(34, 4, 0, 5);
  const turbines = addEq(35, 0, 0, 5);
  addEq(36, 4, 0, 5); // 高温锅炉空闲
  const drums = addEq(37, 0, 0, 6);
  const daihatsu = addEq(38, 10, 0, 6);
  addEq(39, 10, 0, 2); // 内火艇空闲
  const bofors = addEq(40, 4, 0, 8);
  const lookouts = addEq(41, 4, 0, 4);
  addEq(42, 10, 0, 2); // 探照灯 ★max
  addEq(43, 4, 0, 1);  // 96式150cm大型探照灯
  addEq(44, 4, 7, 2);  // Swordfish Mk.III(熟練) >>
  addEq(45, 6, 0, 2);  // 三式水中探信儀改
  addEq(46, 0, 0, 2);  // カ号観測機
  // 模拟日常刷闪/捞船积累的未穿戴常规冗余狗粮（用于演示断舍离安全清仓）
  addEq(47, 0, 0, 6, 0);  // 12cm単装砲 ×6 (未上锁, keep 0 -> 拆6)
  addEq(48, 0, 0, 4, 1);  // 12.7cm連装砲 ×4 (已上锁)
  addEq(48, 0, 0, 9, 0);  // 12.7cm連装砲 ×9 (未上锁, 合13, keep 8 -> 拆5)
  addEq(49, 0, 0, 9, 0);  // 20.3cm連装砲 ×9 (未上锁, keep 6 -> 拆3)
  addEq(50, 0, 0, 7, 1);  // 35.6cm連装砲 ×7 (已上锁) + 2未锁 (合9, keep 6 -> 未锁拆2 + 已锁冗余1)
  addEq(50, 0, 0, 2, 0);
  addEq(51, 0, 0, 7, 0);  // 九九式艦爆 ×7 (未上锁, keep 3 -> 拆4)
  addEq(52, 0, 0, 6, 0);  // 25mm単装機銃 ×6 (未上锁, keep 3 -> 拆3)
  addEq(53, 0, 0, 4, 1);  // 10cm連装高角砲 ×4 (改修狗粮库存)
  addEq(54, 6, 0, 3, 1);  // 32号対水上電探 ★+6 ×3 (大型电探：严禁分给海防与常规驱逐!)
  // 模拟正在改修推进中的半成品底材（用于演示明石「今日可改」精准命中）
  addEq(1, 4, 0, 1, 1);   // 12.7cm連装砲C型改二 ★+4
  addEq(2, 3, 0, 1, 1);   // 12.7cm連装砲D型改二 ★+3
  addEq(3, 4, 0, 1, 1);   // 10cm連装高角砲+高射装置 ★+4 (★0~5免狗粮)
  addEq(32, 3, 0, 1, 1);  // 三式水中探信儀 ★+3 (★0~5免狗粮)
  addEq(42, 2, 0, 1, 1);  // 探照灯 ★+2 (★0~5免狗粮)

  // 构造舰娘主数据 ($ships) 与母港实例 (ships)
  const $ships = {};
  const ships = {};
  let shipSeq = 0;

  function addShip(masterId, jpName, stype, sortId, lv, soku, nakedAsw, onslot, equippedSlots, exEq = 0, cond = 49) {
    shipSeq += 1;
    $ships[masterId] = {
      api_id: masterId,
      api_name: jpName,
      api_stype: stype,
      api_sort_id: sortId,
      api_soku: soku,
      api_slot_num: onslot.length,
      api_maxeq: onslot,
    };
    let eqAsw = 0;
    const paddedSlots = [-1, -1, -1, -1, -1];
    equippedSlots.forEach((eid, idx) => {
      paddedSlots[idx] = eid;
      if (eid > 0 && equips[eid]) {
        const m = $equips[equips[eid].api_slotitem_id];
        if (m && m.api_tais) eqAsw += m.api_tais;
      }
    });
    ships[shipSeq] = {
      api_id: shipSeq,
      api_ship_id: masterId,
      api_lv: lv,
      api_nowhp: 55,
      api_maxhp: 55,
      api_cond: cond,
      api_soku: soku,
      api_slot: paddedSlots,
      api_slot_ex: exEq,
      api_onslot: [...onslot, 0, 0].slice(0, 5),
      api_taisen: [nakedAsw + eqAsw, 99],
      api_sakuteki: [68, 99],
      api_locked: 1,
    };
    return shipSeq;
  }

  // 主力空母 / 轻母
  const sShokaku = addShip(466, '翔鶴改二甲', 18, 1101, 122, 10, 0, [34, 21, 12, 9], [murata[0], suisei634[0], iwamoto[0], reppu[0]], bofors[0]);
  const sZuikaku = addShip(467, '瑞鶴改二甲', 18, 1102, 120, 10, 0, [28, 26, 12, 9], [ryusei[0], reppu[1], shiden[0], saiun[0]], bofors[1]);
  const sAkagi = addShip(594, '赤城改二', 11, 1001, 115, 10, 0, [21, 21, 32, 12, 4], [egusa[0], shiden[1], murata[1], reppu[2], -1], bofors[2]);
  const sKaga = addShip(698, '加賀改二', 11, 1002, 114, 10, 0, [20, 20, 44, 12, 3], [ryusei[1], shiden[2], ryusei[2], saiun[1], -1], -1);
  const sZuiho = addShip(555, '瑞鳳改二', 7, 1201, 99, 10, 52, [21, 18, 12, 6], [egusa[1], shiden[3], shiden[4], -1], bofors[3]);
  const sRyuujou = addShip(318, '龍驤改二', 7, 1205, 97, 10, 45, [18, 28, 6, 3], [-1, -1, -1, -1], -1);
  const sChitose = addShip(296, '千歳航改二', 7, 1210, 96, 10, 40, [24, 16, 11, 8], [-1, -1, -1, -1], 0);
  addShip(529, '神鷹改二', 7, 1260, 95, 5, 68, [21, 12, 9, 6], [-1, -1, -1, -1], 0);

  // 战舰 / 航战
  addShip(911, '大和改二', 9, 901, 125, 10, 0, [7, 7, 7, 7, 2], [bb41Guns[0], bb41Guns[1], recon11b[0], apShells[0], sgRadar[0]], bofors[4]);
  addShip(541, '長門改二', 9, 801, 112, 5, 0, [3, 3, 6, 3], [bb41Guns[2], bb41Guns[3], shiun[0], apShells[1]], -1);
  addShip(573, '陸奥改二', 9, 802, 108, 5, 0, [2, 2, 7, 4], [bb41Guns[4], bb41Guns[5], shiun[1], apShells[2]], 0);
  addShip(553, '伊勢改二', 10, 820, 110, 5, 0, [2, 2, 22, 22, 9], [-1, -1, -1, -1, -1], -1);
  addShip(554, '日向改二', 10, 821, 106, 5, 42, [2, 8, 24, 12, 11], [-1, -1, -1, -1, -1], 0);
  addShip(591, '金剛改二丙', 8, 850, 113, 10, 0, [3, 3, 6, 3], [bb356Guns[0], bb356Guns[1], recon11b[1], apShells[3]], -1);
  addShip(592, '比叡改二丙', 8, 851, 105, 10, 0, [2, 3, 6, 3], [bb356Guns[2], bb356Guns[3], -1, -1], 0);

  // 重巡 / 航巡 / 雷巡
  addShip(319, '妙高改二', 5, 501, 98, 10, 0, [3, 2, 2, 2], [ca3Guns[0], ca3Guns[1], recon11b[2], radar33[0]], -1);
  addShip(192, '那智改二', 5, 502, 94, 10, 0, [3, 2, 2, 2], [ca3Guns[2], ca3Guns[3], -1, -1], 0);
  addShip(194, '羽黒改二', 5, 504, 96, 10, 0, [3, 2, 2, 2], [ca3Guns[4], ca3Guns[5], -1, -1], 0);
  addShip(427, '鳥海改二', 5, 515, 99, 10, 0, [3, 2, 2, 1], [ca3Guns[6], ca3Guns[7], shiun[2], t3Shells[0]], -1);
  addShip(428, '摩耶改二', 5, 514, 98, 10, 0, [3, 2, 2, 2], [-1, -1, -1, -1], -1);
  addShip(501, '最上改二特', 6, 601, 99, 10, 0, [5, 6, 3, 9], [ca3Guns[8], zuiun[0], spf2[0], midgets[0]], -1);
  addShip(188, '利根改二', 6, 605, 97, 10, 0, [2, 2, 9, 5], [ca2Guns[0], ca2Guns[1], zuiun[1], -1], 0);
  addShip(503, '鈴谷改二', 6, 610, 96, 10, 0, [2, 2, 7, 11], [-1, -1, -1, -1], 0);
  addShip(119, '北上改二', 4, 401, 99, 10, 68, [4, 4, 4], [ca2Guns[2], ca2Guns[3], midgets[1]], 0);

  // 轻巡 / 水母 / 潜母
  const sYahagi = addShip(663, '矢矧改二乙', 3, 305, 118, 10, 74, [2, 2, 4, 4], [ca3Guns[9], spf2[1], midgets[2], -1], bofors[5]);
  addShip(622, '夕張改二特', 3, 310, 99, 5, 69, [0, 0, 0, 0, 0], [cGuns[0], cGuns[1], midgets[3], radar22[0], turbines[0]], bofors[6]);
  addShip(488, '由良改二', 3, 315, 98, 10, 74, [1, 2, 1], [kyofu[0], kyofu[1], midgets[4]], -1);
  const sAbukuma = addShip(200, '阿武隈改二', 3, 320, 97, 10, 75, [1, 4, 3], [-1, -1, -1], 0);
  addShip(321, '大淀改', 3, 325, 95, 10, 38, [0, 6, 6, 0], [-1, -1, -1, -1], 0);
  addShip(141, '五十鈴改二', 3, 330, 94, 10, 88, [1, 2, 2], [-1, -1, -1], 0);
  const sNisshin = addShip(586, '日進甲', 16, 1601, 99, 10, 0, [8, 8, 12, 6], [zuiun[2], zuiun[3], -1, -1], bofors[7]);
  addShip(954, '迅鯨改', 20, 2001, 88, 5, 0, [2, 3, 2], [-1, -1, -1], 0);

  // 驱逐舰（含改二主力、秋月级、十八驱、三一驱、远征队驱逐）
  const sAkizuki = addShip(330, '秋月改', 2, 201, 99, 10, 69, [0, 0, 0], [aaGuns[0], aaGuns[1], radar13[0]], -1);
  addShip(422, '照月改', 2, 202, 96, 10, 68, [0, 0, 0], [aaGuns[2], aaGuns[3], radar13[1]], 0);
  const sYuudachi = addShip(144, '夕立改二', 2, 210, 99, 10, 74, [0, 0, 0], [cGuns[2], cGuns[3], radar22[1]], lookouts[0]);
  const sAyanami = addShip(195, '綾波改二', 2, 211, 99, 10, 72, [0, 0, 0], [cGuns[4], cGuns[5], radar33[1]], lookouts[1]);
  addShip(543, '長波改二', 2, 215, 98, 10, 70, [0, 0, 0], [dGuns[0], dGuns[1], radar22[2]], lookouts[2]);
  addShip(578, '朝霜改二', 2, 216, 93, 10, 76, [0, 0, 0], [dGuns[2], dGuns[3], -1], 0);
  addShip(464, '霞改二', 2, 220, 98, 10, 73, [0, 0, 0], [cGuns[6], cGuns[7], radar33[2]], lookouts[3]);
  addShip(198, '霰改二', 2, 221, 92, 10, 75, [0, 0, 0], [-1, -1, -1], 0);
  addShip(566, '陽炎改二', 2, 222, 93, 10, 71, [0, 0, 0], [cGuns[8], cGuns[9], -1], 0);
  addShip(567, '不知火改二', 2, 223, 94, 10, 72, [0, 0, 0], [dGuns[4], dGuns[5], -1], 0);
  addShip(468, '朝潮改二丁', 2, 230, 98, 10, 89, [0, 0, 0], [sonar4[0], dcp3[0], dc2[0]], -1);
  addShip(145, '時雨改二', 2, 231, 97, 10, 81, [0, 0, 0], [sonar4[1], dcp3[1], dc2[1]], 0);
  addShip(696, 'Fletcher改', 2, 240, 96, 10, 86, [0, 0, 0], [aaGuns[4], aaGuns[5], sgRadar[1]], 0);

  // 第 2 舰队专用远征锁死驱逐（测试远征锁死自动避让！）
  const sExp1 = addShip(498, '村雨改二', 2, 250, 90, 10, 70, [0, 0, 0], [daihatsu[0], daihatsu[1], daihatsu[2]], 0);
  const sExp2 = addShip(489, '満潮改二', 2, 251, 89, 10, 70, [0, 0, 0], [daihatsu[3], daihatsu[4], radar13[2]], 0);
  const sExp3 = addShip(199, '大潮改二', 2, 252, 88, 10, 70, [0, 0, 0], [daihatsu[5], drums[0], drums[1]], 0);

  // 海防舰 & 潜艇
  addShip(540, '対馬改', 1, 101, 86, 5, 78, [0, 0, 0], [sonar4[2], dcp3[2], dc2[2]], 0);
  addShip(524, '択捉改', 1, 102, 84, 5, 76, [0, 0, 0], [sonar4[3], dcp3[3], dc2[3]], 0);
  addShip(518, '占守改', 1, 103, 83, 5, 75, [0, 0, 0], [sonar3[0], dcp3[4], dc2[4]], 0);
  addShip(532, '松輪改', 1, 104, 81, 5, 74, [0, 0, 0], [sonar3[1], -1, -1], 0);
  addShip(960, '伊47改', 13, 1301, 95, 5, 0, [0, 0], [subTorps[0], subTorps[1]], 0);
  addShip(399, '伊58改', 14, 1401, 94, 5, 0, [2, 2], [subTorps[2], subTorps[3]], 0);
  addShip(401, '伊19改', 14, 1402, 92, 5, 0, [2, 2], [subTorps[4], subTorps[5]], 0);
  addShip(436, '呂500', 13, 1305, 96, 5, 0, [0, 0], [torps[0], torps[1]], 0);
  addShip(187, '明石改', 19, 1901, 80, 5, 0, [0, 0, 0, 0], [-1, -1, -1, -1], 0);

  const fleets = [
    {
      api_id: 1,
      api_name: '第一主力艦隊',
      api_ship: [sZuiho, sNisshin, sYahagi, sAkizuki, sYuudachi, sAyanami],
      api_mission: [0, 0, 0, 0],
    },
    {
      api_id: 2,
      api_name: '海上護衛遠征隊',
      api_ship: [sAbukuma, sExp1, sExp2, sExp3, -1, -1],
      api_mission: [1, 5, Date.now() + 3600000, 0], // 远征中！
    },
    {
      api_id: 3,
      api_name: '機動支援艦隊',
      api_ship: [sShokaku, sZuikaku, sAkagi, sKaga, -1, -1],
      api_mission: [0, 0, 0, 0],
    },
  ];

  // 模拟提督当前周一上午推进了一部分日常后的真实任务状态（含已勾选与故意漏勾的任务，展示防呆效果）
  const quests = {
    activeCapacity: 7,
    activeNum: 5,
    activeQuests: {
      214: { detail: { api_no: 214, api_state: 2, api_progress_flag: 1 }, time: Date.now() }, // Bw1 あ号进行中
      213: { detail: { api_no: 213, api_state: 2, api_progress_flag: 1 }, time: Date.now() }, // Bw3 通商进行中
      226: { detail: { api_no: 226, api_state: 2, api_progress_flag: 0 }, time: Date.now() }, // Bd7 南西进行中
      280: { detail: { api_no: 280, api_state: 2, api_progress_flag: 1 }, time: Date.now() }, // Bm8 后勤线进行中
      894: { detail: { api_no: 894, api_state: 2, api_progress_flag: 0 }, time: Date.now() }, // Bq9 空母哨戒进行中
    },
    records: {
      214: { sortie: { count: 18, required: 36 }, bossWin: { count: 7, required: 12 } },
      213: { defeatAP: { count: 11, required: 20 } },
      226: { bossWin: { count: 2, required: 5 } },
    },
  };

  // 已完成前置 201(Bd1)、216(Bd2)、218(Bd5)，因此 220(Bw2 い号)、221(Bw4 ろ号)、303(Cd1) 均已解锁但故意未勾以演示漏勾提醒！
  const observedQuests = {
    201: { api_no: 201, api_state: 3 },
    216: { api_no: 216, api_state: 3 },
    218: { api_no: 218, api_state: 3 },
    220: { api_no: 220, api_state: 1, api_progress_flag: 0 },
    221: { api_no: 221, api_state: 1, api_progress_flag: 0 },
    303: { api_no: 303, api_state: 1, api_progress_flag: 0 },
  };

  const maps = {
    15: { api_id: 15, api_cleared: 1, api_defeat_count: 4, api_required_defeat_count: 4 },
    16: { api_id: 16, api_cleared: 0, api_defeat_count: 4, api_required_defeat_count: 7 },
    25: { api_id: 25, api_cleared: 0, api_defeat_count: 2, api_required_defeat_count: 4 },
    35: { api_id: 35, api_cleared: 1, api_defeat_count: 4, api_required_defeat_count: 4 },
    45: { api_id: 45, api_cleared: 0, api_defeat_count: 2, api_required_defeat_count: 5 },
    55: { api_id: 55, api_cleared: 0, api_defeat_count: 0, api_required_defeat_count: 5 },
    65: { api_id: 65, api_cleared: 0, api_defeat_count: 2, api_required_defeat_count: 6 },
    75: { api_id: 75, api_cleared: 0, api_gauge_num: 2, api_defeat_count: 3, api_required_defeat_count: 9 },
  };

  const resources = [28500, 26400, 31200, 19800, 420, 680, 520, 46]; // [油, 弹, 钢, 铝, 紫菜, 桶, 开发资材, 螺丝]

  const basic = {
    api_member_id: 10001,
    api_nickname: '鎮守府提督',
    api_level: 120,
    api_experience: 24865000,
  };

  const server = {
    id: 20,
    name: '柱島泊地',
    ip: 'w20p.kancolle-server.com',
  };

  const demoSenkaSeed = {
    serverCutoffsCache: {
      20: {
        serverId: 20,
        cutoffs: { 1: 4742, 5: 4042, 20: 2943, 100: 1587, 500: 679 },
        deltas: { 1: 491, 5: 934, 20: 411, 100: 247, 500: 115 },
        predictions: {},
        updatedAt: 1796235725621,
        source: 'seed',
      },
    },
    myRank: 92,
    myDisplayedSenka: 1620,
    targetSenka: 2943,
    periodDeltaExp: 26300, // 本轮 +18.41
    dayDeltaExp: 48500,    // 今日 +33.95
    monthDeltaExp: 615000, // 本月 +430.5
    periodSorties: {
      '7-1': { count: 9, boss: 8, sWin: 8 },
      '3-2': { count: 5, boss: 5, sWin: 5 },
    },
    monthSorties: {
      '7-1': { count: 142, boss: 128, sWin: 126 },
      '3-2': { count: 68, boss: 64, sWin: 62 },
      '4-4': { count: 24, boss: 21, sWin: 20 },
      '2-5': { count: 3, boss: 2, sWin: 2 },
    },
    periodHistory: [
      { key: 'h1', label: '昨日 夜场 (14:00~02:00)', senka: 24.5, runs: 17 },
      { key: 'h2', label: '昨日 午场 (02:00~14:00)', senka: 19.2, runs: 13 },
      { key: 'h3', label: '前日 夜场 (14:00~02:00)', senka: 28.0, runs: 20 },
    ],
  };

  // 演示背包限时道具（仅含秋刀鱼 35 条，保持 key 数 ≤ 2 不影响明石工坊演示口径）
  const useitems = {
    68: { api_id: 68, api_count: 35 },
  };
  const $useitems = {
    68: { api_id: 68, api_name: '秋刀魚' },
  };

  return {
    MOCK_PORT_DATA: {
      server,
      basic,
      ships,
      equips,
      fleets,
      repairs: [],
      quests,
      maps,
      resources,
      useitems,
      observedQuests,
      demoSenkaSeed,
      $ships,
      $equips,
      $useitems,
    },
  };
});
