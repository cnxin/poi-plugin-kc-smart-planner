/**
 * 综合战果工作台引擎 (融合「迷你战果 mini-senka」+「战果计算 achievement」现代升级版)
 * 核心能力：
 * 1. 精确日本时间 (JST, UTC+9) 战果结算周期引擎：
 *    - 每日 02:00 / 14:00 JST 双结算窗口倒计时
 *    - 月末最后一天 22:00 JST 生死截榜倒计时，以及月末 22:00~次日02:00 禁交战果炮防呆预警
 * 2. 迷你战果核心：被动追踪提督经验 (ΔExp × 7 / 10000)，实时记录「本轮 12h 周期 / 今日 / 本月」纯经验战果，
 *    并按海图统计出击次数、Boss 进点次数、S胜次数，支持常用刷图海图 ★ 置顶
 * 3. 战果计算器核心：融合本月 8 张 EO 海域战果 (+1200) 与 9 大季常/年常战果炮 (+3130)，
 *    支持每个 EO 与每门战果炮独立切换「本月打/交 · 留到下月 · 已入账」，自动算出距离目标战果（500线/100线/20线）
 *    还需手刷多少净经验战果、日均配额，并直接换算为 7-1 / 3-2 / 3-4 / 4-4 / 4-5 / 7-4 所需局数（一键跳配装）
 * 4. 被动监听人事表榜单接口 (/kcsapi/api_req_ranking/*) 尝试解码 5/20/100/500 位分数线及本人显示战果，同时支持手动录入校准
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./eoTracker'));
  } else {
    root.KCSmartSenka = factory(root.KCSmartEOTracker);
  }
})(typeof self !== 'undefined' ? self : this, function (EOTracker) {
  'use strict';

  // 全 20 个镇守府/泊地服务器权威映射表（含官方 IP、wXX 域名号与内置近期实测基准线兜底）
  const SEED_UPDATED_AT = 1796235725621;
  const KC_SERVERS = [
    { id: 1, jpName: '横須賀鎮守府', zhName: '横须贺镇守府', shortZh: '横须贺', ip: '203.104.209.71', seedCutoff: { 1: 3981, 5: 3417, 20: 2500, 100: 1291, 500: 518 } },
    { id: 2, jpName: '呉鎮守府', zhName: '吴镇守府', shortZh: '吴', ip: '203.104.209.87', seedCutoff: { 1: 4156, 5: 3674, 20: 2309, 100: 1232, 500: 540 } },
    { id: 3, jpName: '佐世保鎮守府', zhName: '佐世保镇守府', shortZh: '佐世保', ip: '125.6.184.215', seedCutoff: { 1: 4230, 5: 3568, 20: 2573, 100: 1262, 500: 493 } },
    { id: 4, jpName: '舞鶴鎮守府', zhName: '舞鹤镇守府', shortZh: '舞鹤', ip: '203.104.209.183', seedCutoff: { 1: 4742, 5: 3455, 20: 2295, 100: 1321, 500: 535 } },
    { id: 5, jpName: '大湊警備府', zhName: '大凑警备府', shortZh: '大凑', ip: '203.104.209.150', seedCutoff: { 1: 3654, 5: 2819, 20: 1985, 100: 1080, 500: 430 } },
    { id: 6, jpName: 'トラック泊地', zhName: '特鲁克泊地', shortZh: '特鲁克', ip: '203.104.209.134', seedCutoff: { 1: 7110, 5: 3682, 20: 2248, 100: 1295, 500: 500 } },
    { id: 7, jpName: 'リンガ泊地', zhName: '林加泊地', shortZh: '林加', ip: '203.104.209.167', seedCutoff: { 1: 6644, 5: 3508, 20: 2341, 100: 1223, 500: 479 } },
    { id: 8, jpName: 'ラバウル基地', zhName: '拉包尔基地', shortZh: '拉包尔', ip: '203.104.248.135', seedCutoff: { 1: 4157, 5: 3542, 20: 2757, 100: 1368, 500: 518 } },
    { id: 9, jpName: 'ショートランド泊地', zhName: '肖特兰泊地', shortZh: '肖特兰', ip: '125.6.189.7', seedCutoff: { 1: 3882, 5: 3635, 20: 2265, 100: 1278, 500: 493 } },
    { id: 10, jpName: 'ブイン基地', zhName: '布因基地', shortZh: '布因', ip: '125.6.189.39', seedCutoff: { 1: 4199, 5: 3571, 20: 2155, 100: 1083, 500: 443 } },
    { id: 11, jpName: 'タウイタウイ泊地', zhName: '塔威塔威泊地', shortZh: '塔威塔威', ip: '125.6.189.71', seedCutoff: { 1: 4290, 5: 3590, 20: 2375, 100: 1248, 500: 467 } },
    { id: 12, jpName: 'パラオ泊地', zhName: '帕劳泊地', shortZh: '帕劳', ip: '125.6.189.103', seedCutoff: { 1: 3848, 5: 3357, 20: 2428, 100: 1219, 500: 489 } },
    { id: 13, jpName: 'ブルネイ泊地', zhName: '文莱泊地', shortZh: '文莱', ip: '125.6.189.135', seedCutoff: { 1: 4107, 5: 3542, 20: 2358, 100: 1231, 500: 470 } },
    { id: 14, jpName: '単冠湾泊地', zhName: '单冠湾泊地', shortZh: '单冠湾', ip: '125.6.189.167', seedCutoff: { 1: 5044, 5: 3546, 20: 2359, 100: 1285, 500: 484 } },
    { id: 15, jpName: '幌筵泊地', zhName: '幌筵泊地', shortZh: '幌筵', ip: '125.6.189.215', seedCutoff: { 1: 8907, 5: 2956, 20: 2346, 100: 1271, 500: 460 } },
    { id: 16, jpName: '宿毛湾泊地', zhName: '宿毛湾泊地', shortZh: '宿毛湾', ip: '125.6.189.247', seedCutoff: { 1: 5274, 5: 2966, 20: 2069, 100: 1217, 500: 505 } },
    { id: 17, jpName: '鹿屋基地', zhName: '鹿屋基地', shortZh: '鹿屋', ip: '203.104.209.23', seedCutoff: { 1: 3931, 5: 3253, 20: 2277, 100: 1263, 500: 515 } },
    { id: 18, jpName: '岩川基地', zhName: '岩川基地', shortZh: '岩川', ip: '203.104.209.39', seedCutoff: { 1: 3950, 5: 3223, 20: 2084, 100: 1188, 500: 461 } },
    { id: 19, jpName: '佐伯湾泊地', zhName: '佐伯湾泊地', shortZh: '佐伯湾', ip: '203.104.209.55', seedCutoff: { 1: 4200, 5: 3415, 20: 2281, 100: 1165, 500: 452 } },
    { id: 20, jpName: '柱島泊地', zhName: '柱岛泊地', shortZh: '柱岛', ip: '203.104.209.102', seedCutoff: { 1: 4742, 5: 4042, 20: 2943, 100: 1587, 500: 679 } },
  ];

  // 战果五大奖励档位定义
  const SENKA_TIERS = [
    { rank: 1, label: '一位', badge: '1位' },
    { rank: 5, label: '联合', badge: '5位' },
    { rank: 20, label: '一群', badge: '20位' },
    { rank: 100, label: '二群', badge: '100位' },
    { rank: 500, label: '三群', badge: '500位' },
  ];

  /**
   * 自动识别提督当前所在镇守府服务器 (1~20)
   * 支持 Poi info.server 的 id / num / w01~w20 官方域名 / IPv4 / 日中文镇守府名
   */
  function detectServerIdFromRaw(rawServer) {
    if (!rawServer || typeof rawServer !== 'object') return null;
    const directNum = Number(rawServer.id || rawServer.num || rawServer.serverId || 0);
    if (directNum >= 1 && directNum <= 20) return directNum;

    const hostOrIp = String(rawServer.ip || rawServer.host || rawServer.origin || '').trim();
    if (hostOrIp) {
      const domMatch = hostOrIp.match(/(?:^|\/\/)w(\d{2})[a-z]*\.kancolle-server\.com/i);
      if (domMatch) {
        const wn = Number(domMatch[1]);
        if (wn >= 1 && wn <= 20) return wn;
      }
      const byIp = KC_SERVERS.find((s) => hostOrIp.includes(s.ip));
      if (byIp) return byIp.id;
    }

    const nameStr = String(rawServer.name || '').trim();
    if (nameStr) {
      const byName = KC_SERVERS.find(
        (s) =>
          nameStr.includes(s.jpName) ||
          nameStr.includes(s.zhName) ||
          nameStr.startsWith(s.shortZh)
      );
      if (byName) return byName.id;
    }
    return null;
  }

  function resolveServerInfo(rawServer, manualServerId) {
    const autoDetectedId = detectServerIdFromRaw(rawServer);
    const manualNum = Number(manualServerId || 0);
    const isManual = manualNum >= 1 && manualNum <= 20;
    const effectiveId = isManual ? manualNum : autoDetectedId || 1;
    const server = KC_SERVERS[effectiveId - 1] || KC_SERVERS[0];
    return {
      serverId: server.id,
      server,
      autoDetectedId,
      isAutoDetected: Boolean(autoDetectedId) && !isManual,
      isManual,
      senkaUrl: `https://senka.me/zh/world?num=${server.id}`,
    };
  }

  function decodeBase64Utf8(b64Str) {
    if (!b64Str) return '';
    if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
      return Buffer.from(b64Str, 'base64').toString('utf8');
    }
    if (typeof atob === 'function') {
      const bin = atob(b64Str);
      if (typeof TextDecoder !== 'undefined') {
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new TextDecoder('utf-8').decode(bytes);
      }
      return decodeURIComponent(escape(bin));
    }
    return '';
  }

  function formatJstTimestamp(tsMs) {
    const n = Number(tsMs || 0);
    if (!n || n <= 0) return '';
    const jst = new Date(n + 9 * 3600 * 1000);
    return `${pad2(jst.getUTCMonth() + 1)}/${pad2(jst.getUTCDate())} ${pad2(
      jst.getUTCHours()
    )}:${pad2(jst.getUTCMinutes())} JST`;
  }

  /**
   * 解析 senka.me 页面内嵌的 __NEXT_DATA__ Base64 战果数据包
   * 兼容单服详情页 (/zh/world?num=X) 与 20 服总览页 (/zh)
   */
  function parseSenkaMeHtml(htmlText, myNickname) {
    if (!htmlText || typeof htmlText !== 'string') return null;
    const m = htmlText.match(/<script\s+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (!m || !m[1]) return null;
    try {
      const nextObj = JSON.parse(m[1]);
      const b64 =
        nextObj &&
        nextObj.props &&
        nextObj.props.pageProps &&
        nextObj.props.pageProps.b64data;
      if (!b64) return null;
      const raw = JSON.parse(decodeBase64Utf8(b64));
      if (!raw || typeof raw !== 'object') return null;

      // 情况 A：单服详情页 (含实时 5 档线、12h 涨幅、月末预测与前990名提督)
      if (raw.cutoff && Number(raw.servernum) >= 1) {
        const cutoffs = {};
        const deltas = {};
        const predictions = {};
        const list = Array.isArray(raw.cutofflist) ? raw.cutofflist : [];
        const prevCut = list.length >= 2 ? list[list.length - 2].cutoff || {} : null;

        [1, 5, 20, 100, 500].forEach((rk) => {
          const curVal = Number(raw.cutoff[rk] || raw.cutoff[String(rk)] || 0);
          if (curVal > 0) cutoffs[rk] = curVal;
          if (prevCut && curVal > 0) {
            const pVal = Number(prevCut[rk] || prevCut[String(rk)] || 0);
            if (pVal > 0) deltas[rk] = curVal - pVal;
          }
          const predArr = raw.prediction && (raw.prediction[rk] || raw.prediction[String(rk)]);
          if (Array.isArray(predArr) && Number(predArr[0]) > 0) {
            predictions[rk] = Math.round(Number(predArr[0]));
          }
        });

        let matchedPlayer = null;
        if (myNickname && Array.isArray(raw.players)) {
          const hit = raw.players.find((p) => p && p.name === myNickname);
          if (hit && Number(hit.curRanking) > 0) {
            matchedPlayer = {
              rank: Number(hit.rankno || 0),
              senka: Number(hit.curRanking),
              medals: Number(hit.curMedal || 0),
            };
          }
        }

        return {
          kind: 'world',
          serverId: Number(raw.servernum),
          cutoffs,
          deltas,
          predictions,
          updatedAt: Number(raw.lastmodifided || Date.now()),
          matchedPlayer,
        };
      }

      // 情况 B：20 服总览页 (/zh)
      if (Array.isArray(raw.server_list)) {
        const servers = {};
        raw.server_list.forEach((sv) => {
          const sid = Number(sv && sv.servernum);
          if (sid >= 1 && sid <= 20 && sv.cutoff) {
            const cutoffs = {};
            [1, 5, 20, 100, 500].forEach((rk) => {
              const v = Number(sv.cutoff[rk] || sv.cutoff[String(rk)] || 0);
              if (v > 0) cutoffs[rk] = v;
            });
            servers[sid] = {
              serverId: sid,
              cutoffs,
              deltas: {},
              predictions: {},
              updatedAt: Number(sv.lastmodifided || Date.now()),
            };
          }
        });
        return { kind: 'overview', servers };
      }
    } catch (_e) {
      return null;
    }
    return null;
  }

  function httpGetTextSafe(url, redirectsLeft) {
    const left = typeof redirectsLeft === 'number' ? redirectsLeft : 3;
    // 优先使用 Node.js 原生 https（在 Poi Electron 渲染进程中天然免受浏览器 CORS 拦截，且完全不触碰舰C游戏接口）
    if (typeof require === 'function') {
      try {
        const https = require('https');
        if (https && typeof https.get === 'function') {
          return new Promise((resolve, reject) => {
            const req = https.get(
              url,
              {
                timeout: 8000,
                headers: {
                  'User-Agent': 'Mozilla/5.0 PoiSenkaHelper/1.6',
                  Accept: 'text/html,application/xhtml+xml',
                },
              },
              (res) => {
                const code = Number(res.statusCode || 0);
                if ([301, 302, 303, 307, 308].includes(code) && res.headers.location && left > 0) {
                  res.resume();
                  const nextUrl = res.headers.location.startsWith('http')
                    ? res.headers.location
                    : new URL(res.headers.location, url).toString();
                  resolve(httpGetTextSafe(nextUrl, left - 1));
                  return;
                }
                if (code < 200 || code >= 300) {
                  res.resume();
                  reject(new Error(`HTTP ${code}`));
                  return;
                }
                const chunks = [];
                res.on('data', (c) => chunks.push(c));
                res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
              }
            );
            req.on('timeout', () => {
              req.destroy(new Error('timeout'));
            });
            req.on('error', reject);
          });
        }
      } catch (_e) {
        // fallback to fetch
      }
    }
    if (typeof fetch === 'function') {
      return fetch(url, { method: 'GET' }).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.text();
      });
    }
    return Promise.reject(new Error('unavailable'));
  }

  /**
   * 只读拉取指定镇守府服务器的最新各档位战果线（从第三方战果统计站 senka.me 读取）
   */
  function fetchLiveServerCutoffs(serverId, myNickname) {
    const sid = Number(serverId) >= 1 && Number(serverId) <= 20 ? Number(serverId) : 1;
    const worldUrl = `https://senka.me/zh/world?num=${sid}`;
    return httpGetTextSafe(worldUrl, 3)
      .then((html) => {
        const parsed = parseSenkaMeHtml(html, myNickname);
        if (parsed && parsed.kind === 'world') {
          return { ok: true, ...parsed, source: 'live' };
        }
        throw new Error('parse_world_failed');
      })
      .catch(() =>
        httpGetTextSafe('https://senka.me/zh', 3)
          .then((html2) => {
            const parsed2 = parseSenkaMeHtml(html2, myNickname);
            if (parsed2 && parsed2.kind === 'overview' && parsed2.servers[sid]) {
              return {
                ok: true,
                ...parsed2.servers[sid],
                allServers: parsed2.servers,
                source: 'live',
              };
            }
            return { ok: false, serverId: sid };
          })
          .catch(() => ({ ok: false, serverId: sid }))
      );
  }

  // 全部 9 门常驻季常 + 年常战果炮权威数据库（真实 api_no）
  const SENKA_CANNONS = [
    { api_no: 854, code: 'Bq2', cycle: '季常', name: 'Z作战 前段', points: 350, maps: '2-4/6-1/6-3/6-4' },
    { api_no: 872, code: 'Bq10', cycle: '季常', name: 'Z作战 后段', points: 400, maps: '5-5/6-2/6-5/7-2P2' },
    { api_no: 903, code: 'Bq13', cycle: '季常', name: '扩张六水战最前线', points: 390, maps: '5-1/5-4/6-4/6-5' },
    { api_no: 845, code: 'Bq12', cycle: '季常', name: '西方海域作战', points: 330, maps: '4-1~4-5 全图' },
    { api_no: 893, code: 'Bq8', cycle: '季常', name: '泊地周边安全确保', points: 300, maps: '1-5/7-1/7-2' },
    { api_no: 888, code: 'Bq7', cycle: '季常', name: '新编三川舰队', points: 200, maps: '5-1/5-3/5-4' },
    { api_no: 284, code: 'Bq11', cycle: '季常', name: '南西海上警备行动', points: 80, maps: '1-4/2-1/2-2/2-3' },
    { api_no: 947, code: 'By9', cycle: '6月年常', name: 'AL作战', points: 480, maps: '3-1/3-3/3-4/3-5' },
    { api_no: 948, code: 'By10', cycle: '6月年常', name: '机动部队决战', points: 600, maps: '5-2/5-5/6-4/6-5' },
  ];

  // 二期主流刷战果海图单周经验战果均值与联动配装 ID
  const FARMING_MAPS = [
    { map: '7-1', name: '文莱泊地 (低耗反潜王道)', senkaPerRun: 1.47, minsPerRun: 4.5, templateId: '7-1_BRUNEI_RANKING' },
    { map: '3-2', name: '基斯岛高速+ (极速冲榜)', senkaPerRun: 1.30, minsPerRun: 2.6, templateId: '3-2_KIS_HIGH_SPEED_PLUS' },
    { map: '3-4', name: '北方全域高速+ (最高时速)', senkaPerRun: 2.52, minsPerRun: 5.5, templateId: null },
    { map: '4-4', name: '加斯加达马 (低桶稳刷)', senkaPerRun: 1.96, minsPerRun: 5.0, templateId: '4-4_EAST_CENTRAL' },
    { map: '4-5', name: '里兰卡高速+ (兼捞马路由)', senkaPerRun: 2.26, minsPerRun: 5.5, templateId: '4-5_HARBOUR_ASSAULT' },
    { map: '7-4', name: '昭南航线 (兼刷铝/海防)', senkaPerRun: 1.65, minsPerRun: 5.2, templateId: '7-4_SHONAN_CONVOY' },
  ];

  // 经典人事表混淆除数表（维护变更时自动回退至手动校准，绝不报错）
  const MAGIC_R_NUMS = [8931, 1201, 1156, 5061, 4569, 4732, 3779, 4568, 5695, 4619, 4912, 5669, 6586];

  function gcdTwo(a, b) {
    let x = Math.abs(Math.trunc(a));
    let y = Math.abs(Math.trunc(b));
    while (y !== 0) {
      const t = x % y;
      x = y;
      y = t;
    }
    return x;
  }

  function decodeRankingList(apiList, myNickname) {
    if (!Array.isArray(apiList) || apiList.length === 0) return null;
    const quotients = [];
    for (let i = 0; i < apiList.length; i++) {
      const row = apiList[i];
      const rankNo = Number(row.api_mxltvkpyuklh || row.api_no || 0);
      const obfs = Number(row.api_wuhnhojjxmke || row.api_rate || 0);
      if (rankNo <= 0 || obfs <= 0) return null;
      const rDiv = MAGIC_R_NUMS[rankNo % 13];
      if (obfs % rDiv !== 0) return null;
      quotients.push(obfs / rDiv);
    }
    let g = quotients[0];
    for (let i = 1; i < quotients.length; i++) {
      g = gcdTwo(g, quotients[i]);
    }
    if (!g || g <= 0) return null;
    let magic = g;
    if (magic >= 100) {
      for (let m = 99; m >= 1; m--) {
        if (g % m === 0) {
          magic = m;
          break;
        }
      }
    }

    const parsedRows = [];
    apiList.forEach((row, idx) => {
      const rankNo = Number(row.api_mxltvkpyuklh || row.api_no || 0);
      const name = row.api_mtjmdcwtvhdr || row.api_nickname || '';
      const rawScore = Math.round(quotients[idx] / magic) - 91;
      if (rawScore >= 0 && rawScore < 99999) {
        parsedRows.push({ rank: rankNo, nickname: name, senka: rawScore });
      }
    });

    if (parsedRows.length === 0) return null;
    const result = { cutoffs: {}, myRecord: null };
    parsedRows.forEach((pr) => {
      if ([1, 5, 20, 100, 500, 501].includes(pr.rank)) {
        result.cutoffs[pr.rank === 501 ? 500 : pr.rank] = pr.senka;
      }
      if (myNickname && pr.nickname === myNickname) {
        result.myRecord = pr;
      }
    });
    return result;
  }

  function getDaysInUtcMonth(year, monthZeroBased) {
    return new Date(Date.UTC(year, monthZeroBased + 1, 0)).getUTCDate();
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  /**
   * 计算当前日本时间 (JST, UTC+9) 所属的战果月、战果日、12小时结算窗口与月末截榜倒计时
   */
  function computeSenkaWindows(nowMs) {
    const ms = typeof nowMs === 'number' ? nowMs : Date.now();
    const JST_OFFSET = 9 * 3600 * 1000;
    const jst = new Date(ms + JST_OFFSET);

    const y = jst.getUTCFullYear();
    const m = jst.getUTCMonth(); // 0..11
    const d = jst.getUTCDate(); // 1..31
    const hr = jst.getUTCHours();
    const lastDay = getDaysInUtcMonth(y, m);

    let nextCutoffJstMs = 0;
    let periodLabel = '';
    let isMonthEndDeadZone = false; // 月末 22:00 ~ 次日 02:00 禁交炮区间

    // 计算本轮结算截止时刻 (JST)
    if (hr < 2) {
      nextCutoffJstMs = Date.UTC(y, m, d, 2, 0, 0);
      const prev = new Date(Date.UTC(y, m, d, 0, 0, 0) - 12 * 3600 * 1000);
      const prevLast = getDaysInUtcMonth(prev.getUTCFullYear(), prev.getUTCMonth());
      if (d === 1 && prev.getUTCDate() === prevLast) {
        isMonthEndDeadZone = true;
      }
      periodLabel = `${prev.getUTCMonth() + 1}/${prev.getUTCDate()} 夜场 (至02:00)`;
    } else if (hr < 14) {
      nextCutoffJstMs = Date.UTC(y, m, d, 14, 0, 0);
      periodLabel = `${m + 1}/${d} 午场 (02:00~14:00)`;
    } else if (d === lastDay && hr < 22) {
      nextCutoffJstMs = Date.UTC(y, m, d, 22, 0, 0);
      periodLabel = `${m + 1}/${d} 月末决战 (14:00~22:00截榜)`;
    } else if (d === lastDay && hr >= 22) {
      nextCutoffJstMs = Date.UTC(y, m, d + 1, 2, 0, 0);
      isMonthEndDeadZone = true;
      periodLabel = `次月首轮预热 (月末22:00后禁交战果炮!)`;
    } else {
      nextCutoffJstMs = Date.UTC(y, m, d + 1, 2, 0, 0);
      periodLabel = `${m + 1}/${d} 夜场 (14:00~02:00)`;
    }

    // 计算所属战果自然日 key（每日 02:00 JST 切日）
    const senkaDayDate = new Date(ms + JST_OFFSET - 2 * 3600 * 1000);
    const dayKey = `${senkaDayDate.getUTCFullYear()}-${pad2(senkaDayDate.getUTCMonth() + 1)}-${pad2(senkaDayDate.getUTCDate())}`;

    // 计算所属战果月 key（月末 22:00 JST 之后归入下月）
    let effYear = y;
    let effMonth = m;
    if (d === lastDay && hr >= 22) {
      const nextM = new Date(Date.UTC(y, m + 1, 1));
      effYear = nextM.getUTCFullYear();
      effMonth = nextM.getUTCMonth();
    }
    const monthKey = `${effYear}-${pad2(effMonth + 1)}`;
    const effLastDay = getDaysInUtcMonth(effYear, effMonth);
    const monthEndCutoffRealMs = Date.UTC(effYear, effMonth, effLastDay, 22, 0, 0) - JST_OFFSET;

    const nextCutoffRealMs = nextCutoffJstMs - JST_OFFSET;
    const diffNextMin = Math.max(0, Math.floor((nextCutoffRealMs - ms) / 60000));
    const countdownText = `${Math.floor(diffNextMin / 60)}小时${diffNextMin % 60}分`;

    const msLeftInMonth = Math.max(0, monthEndCutoffRealMs - ms);
    const daysLeftExact = Math.max(0.2, msLeftInMonth / (24 * 3600 * 1000));
    const daysLeftCeil = Math.max(1, Math.ceil(msLeftInMonth / (24 * 3600 * 1000)));

    const periodKey = `${monthKey}_${nextCutoffJstMs}`;

    return {
      monthKey,
      dayKey,
      periodKey,
      periodLabel,
      countdownText,
      isMonthEndDeadZone,
      daysLeftExact,
      daysLeftCeil,
      jstText: `${pad2(m + 1)}/${pad2(d)} ${pad2(hr)}:${pad2(jst.getUTCMinutes())} JST`,
    };
  }

  function expToSenka(deltaExp) {
    if (!deltaExp || deltaExp <= 0) return 0;
    return (deltaExp * 7) / 10000;
  }

  function createEmptySenkaState() {
    return {
      memberId: 0,
      monthKey: '',
      dayKey: '',
      periodKey: '',
      monthStartExp: null,
      dayStartExp: null,
      periodStartExp: null,
      latestExp: null,
      periodSorties: {}, // mapCode -> { count, boss, sWin }
      monthSorties: {},  // mapCode -> { count, boss, sWin }
      pinnedMaps: ['7-1', '3-2', '3-4', '4-4'],
      periodHistory: [], // [{ label, senka, runs }] 最近20个周期简报
      manualServerId: null, // null = 自动识别当前所在服务器，1..20 = 手动指定服务器
      focusTierRank: 500, // 当前重点盯防对比的档位 (1 | 5 | 20 | 100 | 500)
      serverCutoffsCache: {}, // serverId -> { cutoffs: {1,5,20,100,500}, deltas: {}, predictions: {}, updatedAt, source }
      cutoffs: { 1: 0, 5: 0, 20: 0, 100: 0, 500: 0 },
      myRank: 0,
      myDisplayedSenka: null, // 人事表显示战果（可自动更新或手动输入）
      displayedAtPeriodKey: '',
      targetSenka: 2400,
      eoPlanMap: {}, // mapId -> 'plan' | 'hold' | 'fired'
      cannonPlanMap: {}, // api_no -> 'plan' | 'hold' | 'fired'
    };
  }

  /**
   * 当提督经验更新时记录快照并自动处理跨周期/跨日/跨月归档
   */
  function recordExpCheckpoint(prevState, rawExp, nowMs) {
    const exp = Number(rawExp);
    if (!Number.isFinite(exp) || exp <= 0) return prevState || createEmptySenkaState();

    const win = computeSenkaWindows(nowMs);
    const st = Object.assign(createEmptySenkaState(), prevState || {});

    // 跨月重置当月累计
    if (st.monthKey !== win.monthKey) {
      st.monthKey = win.monthKey;
      st.monthStartExp = exp;
      st.monthSorties = {};
      st.eoPlanMap = {};
    }
    // 跨战果日重置当日累计
    if (st.dayKey !== win.dayKey) {
      st.dayKey = win.dayKey;
      st.dayStartExp = exp;
    }
    // 跨 12 小时结算窗口：把上一轮战果归档进历史列表
    if (st.periodKey !== win.periodKey) {
      if (st.periodKey && st.periodStartExp !== null && st.latestExp !== null) {
        const gained = expToSenka(st.latestExp - st.periodStartExp);
        const totalRuns = Object.values(st.periodSorties || {}).reduce(
          (acc, x) => acc + Number(x.count || 0),
          0
        );
        if (gained > 0 || totalRuns > 0) {
          st.periodHistory = [
            {
              key: st.periodKey,
              label: st.lastPeriodLabel || st.periodKey,
              senka: Number(gained.toFixed(2)),
              runs: totalRuns,
            },
            ...(st.periodHistory || []),
          ].slice(0, 20);
        }
      }
      st.periodKey = win.periodKey;
      st.lastPeriodLabel = win.periodLabel;
      st.periodStartExp = st.latestExp !== null && st.monthKey === win.monthKey ? st.latestExp : exp;
      st.periodSorties = {};
    }

    if (st.monthStartExp === null || exp < st.monthStartExp) st.monthStartExp = exp;
    if (st.dayStartExp === null || exp < st.dayStartExp) st.dayStartExp = exp;
    if (st.periodStartExp === null || exp < st.periodStartExp) st.periodStartExp = exp;
    st.latestExp = exp;

    return st;
  }

  /**
   * 记录出击进图与 Boss 胜果 (复刻 mini-senka 出击统计)
   */
  function recordSortieEvent(prevState, eventObj, nowMs) {
    if (!eventObj || !eventObj.mapCode) return prevState || createEmptySenkaState();
    const win = computeSenkaWindows(nowMs);
    let st = Object.assign(createEmptySenkaState(), prevState || {});
    if (st.periodKey && st.periodKey !== win.periodKey && st.latestExp !== null) {
      st = recordExpCheckpoint(st, st.latestExp, nowMs);
    } else if (!st.periodKey) {
      st.monthKey = win.monthKey;
      st.dayKey = win.dayKey;
      st.periodKey = win.periodKey;
      st.lastPeriodLabel = win.periodLabel;
    }

    const mc = eventObj.mapCode;
    const pBucket = { ...(st.periodSorties || {}) };
    const mBucket = { ...(st.monthSorties || {}) };
    const pCur = { ...(pBucket[mc] || { count: 0, boss: 0, sWin: 0 }) };
    const mCur = { ...(mBucket[mc] || { count: 0, boss: 0, sWin: 0 }) };

    if (eventObj.kind === 'start') {
      pCur.count += 1;
      mCur.count += 1;
    } else if (eventObj.kind === 'boss_result') {
      pCur.boss += 1;
      mCur.boss += 1;
      if (eventObj.winRank === 'S') {
        pCur.sWin += 1;
        mCur.sWin += 1;
      }
    }

    pBucket[mc] = pCur;
    mBucket[mc] = mCur;
    st.periodSorties = pBucket;
    st.monthSorties = mBucket;
    return st;
  }

  // 缓存本地 mini-senka 月初经验基线只读恢复结果，避免重复读盘
  const miniSenkaSeedMemo = {};

  function tryReadMiniSenkaMonthBaseline(memberId, win) {
    const mid = Number(memberId || 0);
    if (!mid || mid <= 0) return null;
    const cacheKey = `${mid}_${win.monthKey}_${win.dayKey}`;
    if (miniSenkaSeedMemo[cacheKey] !== undefined) return miniSenkaSeedMemo[cacheKey];
    miniSenkaSeedMemo[cacheKey] = null;

    if (typeof require === 'function' && typeof window !== 'undefined' && window.APPDATA_PATH) {
      try {
        const fs = require('fs');
        const path = require('path');
        const fp = path.join(window.APPDATA_PATH, 'mini-senka', `${mid}.json`);
        if (fs.existsSync(fp)) {
          const parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
          const months = Array.isArray(parsed && parsed.records) ? parsed.records : [];
          const curIdx = months.findIndex((m) => m && m.month === win.monthKey);
          if (curIdx >= 0) {
            const curRecs = Array.isArray(months[curIdx].records) ? months[curIdx].records : [];
            let monthBaseExp = null;
            if (curIdx > 0) {
              const prevRecs = Array.isArray(months[curIdx - 1].records)
                ? months[curIdx - 1].records
                : [];
              const lastPrev = prevRecs[prevRecs.length - 1];
              const pExp =
                lastPrev &&
                lastPrev.record &&
                lastPrev.record.expRange &&
                lastPrev.record.expRange.last &&
                Number(lastPrev.record.expRange.last.exp);
              if (pExp > 0) monthBaseExp = pExp;
            }
            if (!monthBaseExp && curRecs.length > 0) {
              const fExp =
                curRecs[0] &&
                curRecs[0].record &&
                curRecs[0].record.expRange &&
                curRecs[0].record.expRange.first &&
                Number(curRecs[0].record.expRange.first.exp);
              if (fExp > 0) monthBaseExp = fExp;
            }
            if (monthBaseExp > 0) {
              miniSenkaSeedMemo[cacheKey] = { monthStartExp: monthBaseExp };
            }
          }
        }
      } catch (_e) {
        // 静默忽略
      }
    }
    return miniSenkaSeedMemo[cacheKey];
  }

  /**
   * 综合评估当前战果全景、EO与战果炮规划、目标缺口与刷图局数换算
   */
  function evaluateSenkaDashboard(senkaState, rawData, questResolution, eoOverrides, nowMs) {
    const win = computeSenkaWindows(nowMs);
    const basicExp =
      rawData && rawData.basic && typeof rawData.basic.api_experience === 'number'
        ? Number(rawData.basic.api_experience)
        : Array.isArray(rawData && rawData.basic && rawData.basic.api_experience)
        ? Number(rawData.basic.api_experience[0])
        : null;

    const memberId = Number((rawData && rawData.basic && rawData.basic.api_member_id) || 0);
    let baseSenkaState = senkaState;
    if (
      memberId > 0 &&
      baseSenkaState &&
      baseSenkaState.memberId > 0 &&
      baseSenkaState.memberId !== memberId
    ) {
      baseSenkaState = {
        ...createEmptySenkaState(),
        manualServerId: baseSenkaState.manualServerId,
        serverCutoffsCache: baseSenkaState.serverCutoffsCache || {},
        memberId,
      };
    }

    const syncedState =
      basicExp !== null
        ? recordExpCheckpoint(baseSenkaState, basicExp, nowMs)
        : Object.assign(createEmptySenkaState(), baseSenkaState || {});
    if (memberId > 0) syncedState.memberId = memberId;

    // 若本插件在月中才启用，尝试只读继承本地 mini-senka 记录的真实月初起始提督经验
    const msBase = tryReadMiniSenkaMonthBaseline(memberId, win);
    if (
      msBase &&
      msBase.monthStartExp > 0 &&
      (syncedState.monthStartExp === null || msBase.monthStartExp < syncedState.monthStartExp)
    ) {
      syncedState.monthStartExp = msBase.monthStartExp;
    }

    const periodExpSenka =
      syncedState.latestExp !== null && syncedState.periodStartExp !== null
        ? expToSenka(syncedState.latestExp - syncedState.periodStartExp)
        : 0;
    const todayExpSenka =
      syncedState.latestExp !== null && syncedState.dayStartExp !== null
        ? expToSenka(syncedState.latestExp - syncedState.dayStartExp)
        : 0;
    const monthExpSenka =
      syncedState.latestExp !== null && syncedState.monthStartExp !== null
        ? expToSenka(syncedState.latestExp - syncedState.monthStartExp)
        : 0;

    // 0. 识别当前所在镇守府服务器 (1~20) 并聚合该服各档位战果线 (1/5/20/100/500位)
    const serverInfo = resolveServerInfo(
      rawData && rawData.server,
      syncedState.manualServerId
    );
    const sid = serverInfo.serverId;
    const cachedSrv =
      (syncedState.serverCutoffsCache && syncedState.serverCutoffsCache[sid]) || null;
    const legacyCutoffs = syncedState.cutoffs || {};
    const seedCut = serverInfo.server.seedCutoff || {};

    const effectiveCutoffs = {};
    const effectiveDeltas = (cachedSrv && cachedSrv.deltas) || {};
    const effectivePredictions = (cachedSrv && cachedSrv.predictions) || {};

    [1, 5, 20, 100, 500].forEach((rk) => {
      const fromCache = cachedSrv && cachedSrv.cutoffs && Number(cachedSrv.cutoffs[rk] || 0);
      const fromLegacy = !cachedSrv && Number(legacyCutoffs[rk] || 0);
      effectiveCutoffs[rk] =
        fromCache > 0 ? fromCache : fromLegacy > 0 ? fromLegacy : Number(seedCut[rk] || 0);
    });

    const serverDataSource = cachedSrv ? cachedSrv.source || 'live' : 'seed';
    const serverUpdatedAt =
      cachedSrv && cachedSrv.updatedAt ? cachedSrv.updatedAt : SEED_UPDATED_AT;
    const serverUpdatedText = formatJstTimestamp(serverUpdatedAt);

    // 1. 整合本月 8 张 EO 海图战果状态
    const eoEval = EOTracker.evaluateEoProgress(
      (rawData && rawData.maps) || {},
      questResolution,
      eoOverrides
    );

    let plannedEoPoints = 0;
    const eoItems = eoEval.rows.map((eo) => {
      const ov = syncedState.eoPlanMap && syncedState.eoPlanMap[eo.mapId];
      let planStatus = eo.cleared ? 'fired' : ov || 'plan'; // 默认未斩 EO 计入计划攻略
      if (eo.cleared) planStatus = 'fired';
      if (planStatus === 'plan') {
        plannedEoPoints += eo.ranking;
      }
      return {
        mapId: eo.mapId,
        code: eo.code,
        name: eo.name,
        points: eo.ranking,
        gaugeText: eo.gaugeText,
        templateId: eo.preferTemplateId,
        planStatus, // 'plan' | 'hold' | 'fired'
      };
    });

    // 2. 整合 9 大季常/年常战果炮状态
    const activeQuests = (rawData && rawData.quests && rawData.quests.activeQuests) || {};
    const observed = (rawData && rawData.observedQuests) || {};
    let firedCannonPoints = 0;
    let plannedCannonPoints = 0;

    const cannonItems = SENKA_CANNONS.map((can) => {
      let autoCleared = false;
      if (activeQuests[can.api_no] && activeQuests[can.api_no].detail) {
        if (Number(activeQuests[can.api_no].detail.api_state) === 3) autoCleared = true;
      } else if (observed[can.api_no] && Number(observed[can.api_no].api_state) === 3) {
        autoCleared = true;
      }

      const ov = syncedState.cannonPlanMap && syncedState.cannonPlanMap[can.api_no];
      // 年常炮默认 hold（仅6月或玩家手点才计入），季常炮默认 hold 供玩家按本季安排点亮为 plan
      const defaultState = autoCleared ? 'fired' : 'hold';
      const planStatus = ov || defaultState;

      if (planStatus === 'fired') firedCannonPoints += can.points;
      else if (planStatus === 'plan') plannedCannonPoints += can.points;

      return {
        ...can,
        planStatus, // 'plan' | 'hold' | 'fired'
      };
    });

    // 3. 计算当前已握总战果与目标缺口
    // 若用户录入了人事表显示战果（或通过排行榜解码获得），则「实时总战果 = 人事表战果 + 本轮未结算经验战果」；
    // 否则采用「本月累计经验战果 + 已斩 EO 战果 + 已交战果炮」估算
    const hasDisplayedBase =
      syncedState.myDisplayedSenka !== null &&
      syncedState.myDisplayedSenka !== '' &&
      Number(syncedState.myDisplayedSenka) > 0;

    const estimatedCurrentTotal = hasDisplayedBase
      ? Number(syncedState.myDisplayedSenka) +
        (syncedState.displayedAtPeriodKey === win.periodKey ? periodExpSenka : todayExpSenka)
      : monthExpSenka + eoEval.earnedRanking + firedCannonPoints;

    const targetSenka = Number(syncedState.targetSenka || 2400);
    const totalPlannedBonus = plannedEoPoints + plannedCannonPoints;
    const netExpSenkaNeeded = Math.max(
      0,
      targetSenka - estimatedCurrentTotal - totalPlannedBonus
    );
    const dailyQuota = netExpSenkaNeeded / win.daysLeftExact;

    // 4. 各主流战果海图所需局数换算
    const mapRunTable = FARMING_MAPS.map((fm) => {
      const totalRuns = Math.ceil(netExpSenkaNeeded / fm.senkaPerRun);
      const dailyRuns = Number((dailyQuota / fm.senkaPerRun).toFixed(1));
      const dailyHours = Number(((dailyRuns * fm.minsPerRun) / 60).toFixed(1));
      return {
        ...fm,
        totalRuns,
        dailyRuns,
        dailyHours,
      };
    });

    // 5. 整理 mini-senka 风格海图出击统计表（置顶海图优先）
    const pinnedSet = new Set(syncedState.pinnedMaps || []);
    const allSeenMaps = new Set([
      ...Object.keys(syncedState.monthSorties || {}),
      ...Object.keys(syncedState.periodSorties || {}),
      ...(syncedState.pinnedMaps || []),
    ]);

    const sortieRows = Array.from(allSeenMaps)
      .map((mc) => {
        const pInfo = (syncedState.periodSorties && syncedState.periodSorties[mc]) || {
          count: 0,
          boss: 0,
          sWin: 0,
        };
        const mInfo = (syncedState.monthSorties && syncedState.monthSorties[mc]) || {
          count: 0,
          boss: 0,
          sWin: 0,
        };
        return {
          mapCode: mc,
          pinned: pinnedSet.has(mc),
          periodCount: pInfo.count,
          periodBoss: pInfo.boss,
          periodS: pInfo.sWin,
          monthCount: mInfo.count,
          monthBoss: mInfo.boss,
          monthS: mInfo.sWin,
        };
      })
      .filter((r) => r.pinned || r.monthCount > 0 || r.periodCount > 0)
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return Number(b.pinned) - Number(a.pinned);
        if (b.periodCount !== a.periodCount) return b.periodCount - a.periodCount;
        return b.monthCount - a.monthCount;
      });

    // 6. 构建当前所在服务器 5 大档位 (一位/联合/一群/二群/三群) 对照列表与当前档位差距分析
    const projectedWithBonus = estimatedCurrentTotal + totalPlannedBonus;
    const tierRows = SENKA_TIERS.map((tr) => {
      const cutoffVal = Number(effectiveCutoffs[tr.rank] || 0);
      const deltaVal =
        typeof effectiveDeltas[tr.rank] === 'number' ? effectiveDeltas[tr.rank] : null;
      const predVal =
        typeof effectivePredictions[tr.rank] === 'number' && effectivePredictions[tr.rank] > 0
          ? effectivePredictions[tr.rank]
          : null;
      const diffFromMe =
        cutoffVal > 0 ? Number((estimatedCurrentTotal - cutoffVal).toFixed(1)) : null;
      const diffWithBonus =
        cutoffVal > 0 ? Number((projectedWithBonus - cutoffVal).toFixed(1)) : null;
      return {
        rank: tr.rank,
        label: tr.label,
        badge: tr.badge,
        cutoff: cutoffVal,
        delta: deltaVal,
        prediction: predVal,
        diffFromMe,
        diffWithBonus,
        isAbove: diffFromMe !== null && diffFromMe >= 0,
      };
    });

    // 7. 判定提督当前实时战果所处档位区间、保底线安全垫与上一档晋级差距
    const c1 = Number(effectiveCutoffs[1] || 0);
    const c5 = Number(effectiveCutoffs[5] || 0);
    const c20 = Number(effectiveCutoffs[20] || 0);
    const c100 = Number(effectiveCutoffs[100] || 0);
    const c500 = Number(effectiveCutoffs[500] || 0);

    let currentTierStatus = {
      zoneLabel: '圈外 (500位外)',
      inRank: false,
      floorTier: null, // 当前档位守门保底线 { label, rank, cutoff, gap }
      nextTier:
        c500 > 0
          ? {
              label: '三群线(500位)',
              rank: 500,
              cutoff: c500,
              gap: Number((estimatedCurrentTotal - c500).toFixed(1)),
              gapWithBonus: Number((projectedWithBonus - c500).toFixed(1)),
            }
          : null,
    };

    if (c1 > 0 && estimatedCurrentTotal >= c1) {
      currentTierStatus = {
        zoneLabel: '首席 (1位)',
        inRank: true,
        floorTier: c5 > 0 ? { label: '联合线(5位)', rank: 5, cutoff: c5, gap: Number((estimatedCurrentTotal - c5).toFixed(1)) } : null,
        nextTier: null,
      };
    } else if (c5 > 0 && estimatedCurrentTotal >= c5) {
      currentTierStatus = {
        zoneLabel: '联合内 (2~5位)',
        inRank: true,
        floorTier: { label: '联合线(5位)', rank: 5, cutoff: c5, gap: Number((estimatedCurrentTotal - c5).toFixed(1)) },
        nextTier: c1 > 0 ? { label: '一位(1位)', rank: 1, cutoff: c1, gap: Number((estimatedCurrentTotal - c1).toFixed(1)), gapWithBonus: Number((projectedWithBonus - c1).toFixed(1)) } : null,
      };
    } else if (c20 > 0 && estimatedCurrentTotal >= c20) {
      currentTierStatus = {
        zoneLabel: '一群内 (6~20位)',
        inRank: true,
        floorTier: { label: '一群线(20位)', rank: 20, cutoff: c20, gap: Number((estimatedCurrentTotal - c20).toFixed(1)) },
        nextTier: c5 > 0 ? { label: '联合线(5位)', rank: 5, cutoff: c5, gap: Number((estimatedCurrentTotal - c5).toFixed(1)), gapWithBonus: Number((projectedWithBonus - c5).toFixed(1)) } : null,
      };
    } else if (c100 > 0 && estimatedCurrentTotal >= c100) {
      currentTierStatus = {
        zoneLabel: '二群内 (21~100位)',
        inRank: true,
        floorTier: { label: '二群线(100位)', rank: 100, cutoff: c100, gap: Number((estimatedCurrentTotal - c100).toFixed(1)) },
        nextTier: c20 > 0 ? { label: '一群线(20位)', rank: 20, cutoff: c20, gap: Number((estimatedCurrentTotal - c20).toFixed(1)), gapWithBonus: Number((projectedWithBonus - c20).toFixed(1)) } : null,
      };
    } else if (c500 > 0 && estimatedCurrentTotal >= c500) {
      currentTierStatus = {
        zoneLabel: '三群内 (101~500位)',
        inRank: true,
        floorTier: { label: '三群线(500位)', rank: 500, cutoff: c500, gap: Number((estimatedCurrentTotal - c500).toFixed(1)) },
        nextTier: c100 > 0 ? { label: '二群线(100位)', rank: 100, cutoff: c100, gap: Number((estimatedCurrentTotal - c100).toFixed(1)), gapWithBonus: Number((projectedWithBonus - c100).toFixed(1)) } : null,
      };
    }

    // 匹配用户当前重点关注的档位线差距（若 targetSenka 恰好等于某档位线则取该档，否则取 focusTierRank）
    const matchedByTarget = tierRows.find((r) => r.cutoff > 0 && r.cutoff === targetSenka);
    const focusRank = matchedByTarget
      ? matchedByTarget.rank
      : [1, 5, 20, 100, 500].includes(Number(syncedState.focusTierRank))
      ? Number(syncedState.focusTierRank)
      : 500;
    const focusedTier = tierRows.find((r) => r.rank === focusRank) || tierRows[4];

    return {
      windows: win,
      serverInfo,
      serverDataSource,
      serverUpdatedText,
      tierRows,
      currentTierStatus,
      focusedTier,
      projectedWithBonus: Number(projectedWithBonus.toFixed(1)),
      periodExpSenka: Number(periodExpSenka.toFixed(2)),
      todayExpSenka: Number(todayExpSenka.toFixed(2)),
      monthExpSenka: Number(monthExpSenka.toFixed(2)),
      hasDisplayedBase,
      myDisplayedSenka: syncedState.myDisplayedSenka,
      myRank: syncedState.myRank || 0,
      cutoffs: effectiveCutoffs,
      estimatedCurrentTotal: Number(estimatedCurrentTotal.toFixed(1)),
      targetSenka,
      earnedEoPoints: eoEval.earnedRanking,
      plannedEoPoints,
      firedCannonPoints,
      plannedCannonPoints,
      totalPlannedBonus,
      netExpSenkaNeeded: Number(netExpSenkaNeeded.toFixed(1)),
      dailyQuota: Number(dailyQuota.toFixed(1)),
      eoItems,
      cannonItems,
      mapRunTable,
      sortieRows,
      periodHistory: syncedState.periodHistory || [],
    };
  }

  return {
    KC_SERVERS,
    SENKA_TIERS,
    SENKA_CANNONS,
    FARMING_MAPS,
    detectServerIdFromRaw,
    resolveServerInfo,
    formatJstTimestamp,
    parseSenkaMeHtml,
    fetchLiveServerCutoffs,
    decodeRankingList,
    computeSenkaWindows,
    createEmptySenkaState,
    recordExpCheckpoint,
    recordSortieEvent,
    evaluateSenkaDashboard,
  };
});
