/**
 * 全用户免维护「在线任务库一键同步 & 保守解析」引擎（纯只读第三方站点，绝不触碰舰C游戏服务器）
 *
 * 多源优先级与自动降级链路（经 2026-12-18 实测）：
 * 1. 主源（全量日常 JSON）：kcwikizh/kcQuests (quests-scn.json + quests-scn-new.json)
 *    - 与 poi-plugin-quest-info-2 同源，按游戏数字 api_no 索引，含结构化前置数组 pre
 * 2. 维护当日速报源 + 国内直连友好：舰娘百科 zh.kcwiki.cn MediaWiki API（仅拉轻量「任务/最新任务」子页）
 *    - 解析 {{任务表|...}} 平衡括号模板，提取 <!--api_no--> 注释、日/中文任务名、前置与分节状态
 *    - 自动跳过「正在编辑中」的占位空行，并在 editingSections 中给出提示
 *    - 注：zh.kcwiki.cn 返回重复 CORS 头，Poi 内走 Node https 可直连；纯离线浏览器预览若被 CORS 拦截会自动降级
 * 3. 自动降级备用源（主源不可达时依次尝试）：
 *    - antest1/kcanotify-gamedata (files/quests-scn.json)
 *    - KC3Kai/kc3-translations (data/scn/quests.json)
 * 4. 本地零延迟雷达：结合 Poi 实时 activeQuests / questlist（observedQuests），
 *    发现内置库未收录的 api_no，优先按 api_no 匹配，其次按规范化日文任务名匹配当日百科最新条目。
 *
 * 保守解析原则：
 * - 现行 2026 年上游源均无纯结构化海域/废弃/编成锁字段，因此仅保守提取海域号与废弃装备；
 * - 严格只从「废弃/廃棄」之后、「准备/上交/消耗/※」之前提取废弃项，避免误把旗舰装备/保留件当成可拆狗粮；
 * - 挂到出击统筹的新增/限时任务一律标记为「新增·待核对编成」，不猜测复杂舰船限定。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./constants'),
      require('./questDatabase'),
      require('./factoryCoordinator'),
      require('./highValueQuests')
    );
  } else {
    root.KCSmartQuestSync = factory(
      root.KCSmartConstants,
      root.KCSmartQuestDB,
      root.KCSmartFactory,
      root.KCSmartHighValueQuests
    );
  }
})(typeof self !== 'undefined' ? self : this, function (_Constants, QuestDB, Factory, HighValueQuests) {
  'use strict';

  const SCHEMA_VERSION = 2;
  const KCWIKI_LATEST_PAGE_URL = 'https://zh.kcwiki.cn/wiki/%E4%BB%BB%E5%8A%A1/%E6%9C%80%E6%96%B0%E4%BB%BB%E5%8A%A1';
  const KCWIKI_MAIN_PAGE_URL = 'https://zh.kcwiki.cn/wiki/%E4%BB%BB%E5%8A%A1';
  const BUNDLED_LATEST_TIMESTAMP = '2026-12-25T13:16:06Z';
  const BUNDLED_LATEST_SYNCED_AT = Date.parse(BUNDLED_LATEST_TIMESTAMP);

  // 内置截至 2026-12-25 21:16 (UTC+8) 的舰娘百科「任务/最新任务」快照（在线点击同步后自动被更新结果覆盖）
  const BUNDLED_LATEST_WIKITEXT = `
===2026年圣诞限时任务【2026/12/18～2026/12/27】===
{{任务表|条目=任务| type =出击| 编号 =2612B1|<!--962-->前置 =|前置2 =
| 日文任务名字 =【Xmas限定】Xmas健康偵察隊、抜錨です！
| 中文任务名字 =【Xmas限定】Xmas健康侦察队，拔锚！
| 中文任务说明 =以包含“萩风”“阳炎”“亲潮”“初风”“潮”“曙”“夕云”“早波”“滨波”“瑞穗”“平安丸”“日枝丸”“迅鲸”“长鲸”“霰”“狭雾”中4艘以上的舰队，对南西诸岛冲、制油所地带沿岸进行Xmas健康反复侦察！
| 燃料 =0| 弹药 =0| 钢铁 =1224| 铝 =0
| 奖励 ='''以下奖励三选一：<br />{{新型兵装资材}}×1<br/>{{礼物箱}}×1<br/>{{工厂资源}}×1<br />以下奖励三选一：<br />{{开发资材}}×15<br/>{{改修资材}}×4<br/>{{特制家具职人}}×1'''
| 备注 =以包含【萩风、阳炎、亲潮、初风、潮、曙、夕云、早波、滨波、瑞穗、平安丸、日枝丸、迅鲸、长鲸、霰、狭雾】中'''4名'''舰娘的舰队出击1-2、1-3击破Boss，各取得4次A胜。
}}
{{任务表|条目=任务| type =出击| 编号 =2612B2|<!--963-->前置 =2612B1|前置2 =Bd3
| 日文任务名字 =【Xmas限定】聖夜の巡洋戦隊、南西諸島へ！
| 中文任务名字 =【Xmas限定】圣诞夜巡洋战队，前往南西诸岛！
| 中文任务说明 =以旗舰及僚舰中包含“铃谷”“熊野”“衣笠”“那珂”“球磨”“酒匂”“矢矧改二/乙”“利根/筑摩改二”“Sheffield”“Atlanta”“Gotland”的舰队，对巴士海峡、东部奥廖尔海、冲之岛海域进行反复哨戒！
| 燃料 =1224| 弹药 =0| 钢铁 =0| 铝 =0
| 奖励 ='''以下奖励三选一：<br />{{新型火炮兵装资材}}×3<br/>{{勋章}}×3<br/>{{高速修复材}}×30<br />以下奖励三选一：<br />{{新型兵装资材}}×3<br/>{{海外舰最新技术}}×3<br/>{{战斗详报}}×1'''
| 备注 =以包含【铃谷、熊野、衣笠、那珂、球磨、酒匂、矢矧改二/乙、利根改二、筑摩改二、谢菲尔德、亚特兰大、哥特兰】中'''2名'''舰娘并以其一作为'''旗舰'''的舰队，出击2-2、2-3、2-4击破Boss，各取得2次S胜。
}}
{{任务表|条目=任务| type =出击| 编号 =2612B3|<!--964-->前置 =2612B2|前置2 =Bd7
| 日文任务名字 =【拡張作戦】Xmas哨戒隊、警戒を厳に！
| 中文任务名字 =【扩张作战】Xmas哨戒队，严加警戒！
| 中文任务说明 =以旗舰及僚舰配备“Norge”“Eidsvold”“Vautour”“平户”“福江”“佐渡”“择捉”“朝云”“山云”“野埼”及丁型海防舰的哨戒队，在镇守府近海与南西诸岛近海实施Xmas反复哨戒！
| 燃料 =0| 弹药 =1224| 钢铁 =0| 铝 =1224
| 奖励 ='''以下奖励三选一：<br />[[三式水中探信仪]]{{Green|★+9}}×2<br/>{{改装设计图}}×1<br/>{{高速建造材}}×40<br />以下奖励三选一：<br />{{工厂资源}}×3<br/>{{补强增设}}×2<br/>{{高速建造材}}×48'''
| 备注 =以包含【挪威、埃兹沃尔、秃鹫、平户、福江、佐渡、择捉、朝云、山云、野埼、丁型海防舰（第四号/二十二号/三〇号海防舰）】中'''2名'''舰娘并以其一作为'''旗舰'''的舰队，出击1-5、2-1击破Boss，各取得3次S胜。
}}
{{任务表|条目=任务| type =出击| 编号 =2612B4|<!--965-->前置 =2612B3|前置2 =Cs2
| 日文任务名字 =【拡張作戦】Xmas機動部隊、縦横無尽！
| 中文任务名字 =【扩张作战】Xmas机动部队，纵横无尽！
| 中文任务说明 =以配备“Béarn”“Ranger”“Langley”“翔鹤”“瑞鹤”“Commandant Teste”“Johnston”中3艘以上（含旗舰）的舰队，展开至冲之岛近海、北方AL海域、咖喱洋里兰卡岛近海！反复压制敌方战力！
| 燃料 =0| 弹药 =0| 钢铁 =2026| 铝 =1225
| 奖励 ='''以下奖励三选一：<br />{{海外舰最新技术}}×2<br/>{{工厂资源}}×2<br/>{{开发资材}}×30<br />以下奖励三选一：<br />{{高速建造材}}×55<br/>{{格纳库增设}}×4<br/>{{战斗详报}}×2'''
| 备注 =以包含【贝阿恩、突击者、兰利、翔鹤、瑞鹤、塔斯特司令官、约翰斯顿】中'''3名'''舰娘并以其一作为'''旗舰'''的舰队，出击2-5、3-5、4-5击破Boss，各取得2次S胜。
}}

=== 2026年冬季大演习任务【2026/12/18～?】 ===
{{任务表|条目=任务| type =演习| 编号 =Cs2|<!--314-->前置 =Cd1|前置2 =B6
| 日文任务名字 =冬季大演習
| 中文任务名字 =冬季大演习
| 中文任务说明 =冬季大演习：在冬季的一日之内取得8次演习的胜利，为提升舰队进一步练度而努力！
| 燃料 =300| 弹药 =1000| 钢铁 =0| 铝 =0| 奖励 ='''{{间宫}}×1 <br/>{{高速修复材}}×3'''
| 备注 =2026冬季大演习
}}

===2026年12月18日更新常驻任务===
{{任务表|条目=任务| type =出击| 编号 =B219|<!--1054--> 前置 =| 前置2 =
| 日文任务名字 =改装駆逐艦「時津風改二」、前線展開せよ！
| 中文任务名字 =改装驱逐舰“时津风改二”，前线展开！
| 中文任务说明 =以改装驱逐舰“时津风改二”为旗舰，二号舰配备“天津风改二”或“雪风改二”！以该舰队展开至南西诸岛防卫线、冲之岛海、萨部岛近海海域、沙门海域、昭南本土航线！歼灭敌舰队！
| 燃料 =1943| 弹药 =0| 钢铁 =2026| 铝 =0
| 奖励 ='''以下奖励三选一：<br />{{改修资材}}×13<br/>{{勋章}}×3<br/>[[13号对空电探]]{{Green|★+7}}×2<br />以下奖励三选一：<br />[[12.7cm连装炮C型改二]]{{Green|★+3}}×2<br/>{{高速建造材}}×88<br/>[[12.7cm连装炮C型改三]]×1'''
| 备注 =以时津风改二为旗舰、二号舰为天津风改二或雪风改二的舰队，出击1-4、2-5、5-3、5-4、7-4击破Boss，各取得1次S胜。
}}

===2026年11月11日更新常驻任务===
{{任务表|条目=任务| type =工厂| 编号 =F144|<!--1172--> 前置 =Fd5| 前置2 =F97
| 日文任务名字 =【雷装強化工廠任務】夜戦突撃装備の強化【I】
| 中文任务名字 =【雷击强化工厂任务】夜战突击装备强化【I】
| 中文任务说明 =在旗舰的第一和第二装备槽装备「61cm五连装（酸素）鱼雷（★不限）」，在第三装备槽装备「61cm四连装（酸素）鱼雷（★max）」，然后废弃「61cm四连装鱼雷」x10。准备好开发资材x60、新型兵装资材x2、工厂资源x2！
| 燃料 =0| 弹药 =0| 钢铁 =0| 铝 =0
| 奖励 ='''以下奖励三选一：<br />装备保有位{{Orange|+6}}<br />[[61cm四连装（酸素）鱼雷后期型]]{{green|★+4}}×1<br />{{高速建造材}}×28'''
| 备注 =在旗舰的第一、第二装备格装备[[61cm五连装（酸素）鱼雷]]'''（无改修星数要求）'''、第三装备格装备[[61cm四连装（酸素）鱼雷]]'''（★max）'''的情况下废弃10个[[61cm四连装鱼雷]]，并准备好60个开发资材、2个新型兵装资材、2个工厂资源。（达成任务后，准备的装备会更替为2个'''{{Red|★max}}'''[[61cm五连装（酸素）鱼雷]]，道具则会消失）
}}
`;

  const SOURCES = {
    kcquests_main: {
      id: 'kcquests_main',
      label: 'kcQuests',
      role: 'primary',
      url: 'https://kcwikizh.github.io/kcQuests/quests-scn.json',
    },
    kcquests_new: {
      id: 'kcquests_new',
      label: 'kcQuests(最新)',
      role: 'supplement',
      url: 'https://kcwikizh.github.io/kcQuests/quests-scn-new.json',
    },
    kcwiki_latest: {
      id: 'kcwiki_latest',
      label: '舰娘百科·最新任务',
      role: 'supplement',
      // 注意：zh.kcwiki.cn 为旧版 MediaWiki，不可传 rvslots 参数，正文在 revisions[0].content
      url: 'https://zh.kcwiki.cn/api.php?action=query&titles=%E4%BB%BB%E5%8A%A1/%E6%9C%80%E6%96%B0%E4%BB%BB%E5%8A%A1&prop=revisions&rvprop=content%7Ctimestamp&format=json&formatversion=2&origin=*',
    },
    kcanotify: {
      id: 'kcanotify',
      label: 'kcanotify-gamedata',
      role: 'backup',
      url: 'https://raw.githubusercontent.com/antest1/kcanotify-gamedata/master/files/quests-scn.json',
    },
    kc3: {
      id: 'kc3',
      label: 'KC3Kai-translations',
      role: 'backup',
      url: 'https://raw.githubusercontent.com/KC3Kai/kc3-translations/master/data/scn/quests.json',
    },
  };

  const MAX_MAP_NO = { 1: 6, 2: 5, 3: 5, 4: 5, 5: 5, 6: 5, 7: 5 };

  const PERIOD_LABELS = {
    daily: '日常',
    weekly: '周常',
    monthly: '月常',
    quarterly: '季常',
    yearly: '年常',
    limited: '限时',
    once: '单次',
  };

  const PERIOD_COLORS = {
    daily: '#2ea043',
    weekly: '#1f6feb',
    monthly: '#8957e5',
    quarterly: '#d29922',
    yearly: '#da3633',
    limited: '#db61a2',
    once: '#6e7681',
  };

  const CATEGORY_LABELS = {
    composition: '编成',
    sortie: '出击',
    exercise: '演习',
    expedition: '远征',
    supply_dock: '补给/入渠',
    factory: '工厂',
    modernization: '改装',
    unknown: '其他',
  };

  // ==================== 文本规范化与基础工具 ====================

  function normalizeTitle(str) {
    if (Factory && typeof Factory.normalizeTitle === 'function') {
      return Factory.normalizeTitle(str);
    }
    return String(str || '')
      .trim()
      .toLowerCase()
      .replace(/[\s　「」『』'"’‘“”・·!！?？]/g, '')
      .replace(/运用/g, '運用');
  }

  function normalizeCompact(str) {
    return String(str || '')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{2,}/g, '\n')
      .trim();
  }

  function toHalfWidthDigits(str) {
    return String(str || '').replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  }

  function parseCountToken(raw) {
    if (!raw) return 0;
    const s = toHalfWidthDigits(String(raw).trim());
    if (/^\d+$/.test(s)) return Number(s);
    const digits = { 零: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
    if (s === '十') return 10;
    if (/^[一二两兩三四五六七八九]?十[一二两兩三四五六七八九]?$/.test(s)) {
      const parts = s.split('十');
      const tens = parts[0] ? digits[parts[0]] : 1;
      const ones = parts[1] ? digits[parts[1]] : 0;
      return tens * 10 + ones;
    }
    if (s.length === 1 && digits[s] !== undefined) return digits[s];
    return 0;
  }

  function stripPreMaintenanceTail(text) {
    const s = String(text || '');
    const idx = s.search(/▼\s*[^▼]{0,30}(?:维护前|更新前|メンテ前)\s*▼/);
    return idx >= 0 ? s.slice(0, idx).trim() : s;
  }

  function stripBalancedTemplateByName(text, templateName) {
    let s = String(text || '');
    const needle = `{{${templateName}`;
    let guard = 0;
    while (guard < 40) {
      guard += 1;
      const start = s.indexOf(needle);
      if (start < 0) break;
      let depth = 0;
      let end = -1;
      for (let i = start; i < s.length - 1; i++) {
        if (s[i] === '{' && s[i + 1] === '{') {
          depth += 1;
          i += 1;
        } else if (s[i] === '}' && s[i + 1] === '}') {
          depth -= 1;
          i += 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      if (end < 0) {
        s = s.slice(0, start);
        break;
      }
      s = s.slice(0, start) + ' ' + s.slice(end);
    }
    return s;
  }

  function cleanWikiText(raw) {
    if (!raw) return '';
    let s = String(raw);
    s = s.replace(/<!--[\s\S]*?-->/g, '');
    s = stripBalancedTemplateByName(s, '装备获取途径/来源');
    s = stripBalancedTemplateByName(s, '装备获取途径');
    s = s.replace(/<br\s*\/?>/gi, ' ');
    // 展开颜色与简单图标模板（由内向外迭代处理）
    for (let pass = 0; pass < 4; pass++) {
      const next = s
        .replace(/\{\{\s*(?:Orange|orange|Red|red|Green|green|Blue|blue|Gray|gray|Yellow|yellow|Purple|purple|Pink|pink)\s*\|\s*([^{}]*?)\s*\}\}/g, '$1')
        .replace(/\{\{\s*color\s*\|[^|{}]*\|\s*([^{}]*?)\s*\}\}/gi, '$1')
        .replace(/\{\{\s*([^{}|]+?)\s*(?:\|[^{}]*)?\}\}/g, (_m, name) => {
          const n = String(name || '').trim();
          if (!n || /^(?:页尾|任务表|Objective|lang|ref|note|clear)/i.test(n)) return '';
          return n;
        });
      if (next === s) break;
      s = next;
    }
    // 展开 [[target|label]] 与 [[target]]
    s = s.replace(/\[\[[^[\]|]+\|([^[\]]+)\]\]/g, '$1');
    s = s.replace(/\[\[([^[\]]+)\]\]/g, '$1');
    s = s.replace(/'''?/g, '');
    s = s.replace(/<\/?[^>]+>/g, ' ');
    s = s.replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>');
    return normalizeCompact(s);
  }

  function cleanKcQuestsText(raw) {
    if (!raw) return '';
    let s = String(raw);
    // kcQuests 从 wiki 转换时会把 {{装备获取途径/来源|...}} 整行残留进 memo
    s = s
      .split('\n')
      .map((line) => {
        const leakIdx = line.indexOf('装备获取途径/来源|');
        return leakIdx >= 0 ? line.slice(0, leakIdx) : line;
      })
      .join(' ');
    s = s.replace(/\b(?:Orange|orange|Red|red|Green|green|Blue|blue|Gray|gray|Yellow|yellow|Purple|purple)\|([+\-★\d\w]+)/g, '$1');
    // 「2-4|南西群岛海域(2-4)」 -> 「南西群岛海域(2-4)」
    s = s.replace(/「\s*[1-7]-[1-6]\s*\|\s*([^」]+)」/g, '「$1」');
    return normalizeCompact(s);
  }

  function formatResourcesPrefix(fuel, ammo, steel, bauxite) {
    const parts = [];
    if (Number(fuel) > 0) parts.push(`油${Number(fuel)}`);
    if (Number(ammo) > 0) parts.push(`弹${Number(ammo)}`);
    if (Number(steel) > 0) parts.push(`钢${Number(steel)}`);
    if (Number(bauxite) > 0) parts.push(`铝${Number(bauxite)}`);
    return parts.join(' ');
  }

  function makeEntryKey(entry) {
    if (entry && Number(entry.api_no) > 0) return `id_${Number(entry.api_no)}`;
    if (entry && entry.code) return `code_${String(entry.code).trim().toUpperCase()}`;
    const base = normalizeTitle((entry && (entry.jpName || entry.name)) || '');
    return `txt_${base || 'unknown'}`;
  }

  function formatSyncTime(ts) {
    if (!ts) return '';
    const d = new Date(Number(ts));
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  // ==================== 平衡括号 MediaWiki 模板解析 ====================

  function splitTopLevelPipes(body) {
    const parts = [];
    let cur = '';
    let braceDepth = 0;
    let bracketDepth = 0;
    for (let i = 0; i < body.length; i++) {
      const ch = body[i];
      const next = body[i + 1];
      if (ch === '{' && next === '{') {
        braceDepth += 1;
        cur += '{{';
        i += 1;
      } else if (ch === '}' && next === '}' && braceDepth > 0) {
        braceDepth -= 1;
        cur += '}}';
        i += 1;
      } else if (ch === '[' && next === '[') {
        bracketDepth += 1;
        cur += '[[';
        i += 1;
      } else if (ch === ']' && next === ']' && bracketDepth > 0) {
        bracketDepth -= 1;
        cur += ']]';
        i += 1;
      } else if (ch === '|' && braceDepth === 0 && bracketDepth === 0) {
        parts.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    parts.push(cur);
    return parts;
  }

  function parseBalancedQuestTables(wikitext) {
    const text = String(wikitext || '');
    const results = [];
    // 记录全部 ==/===/==== 分节标题的位置
    const headings = [];
    const headingRe = /^(={2,4})\s*([^=\n]+?)\s*\1\s*$/gm;
    let hm;
    while ((hm = headingRe.exec(text)) !== null) {
      const title = cleanWikiText(hm[2]);
      const lookahead = text.slice(hm.index, hm.index + 240);
      headings.push({
        index: hm.index,
        title,
        isEditing: /正在编辑中|编辑中|待补充/.test(lookahead),
      });
    }

    const findHeadingFor = (pos) => {
      let cur = null;
      for (let i = 0; i < headings.length; i++) {
        if (headings[i].index < pos) cur = headings[i];
        else break;
      }
      return cur;
    };

    let idx = 0;
    while (idx < text.length) {
      const start = text.indexOf('{{', idx);
      if (start < 0) break;
      const headSlice = text.slice(start + 2, start + 20);
      const nameMatch = headSlice.match(/^\s*任务表\s*(\||\}\})/);
      if (!nameMatch) {
        idx = start + 2;
        continue;
      }
      let depth = 0;
      let end = -1;
      for (let i = start; i < text.length - 1; i++) {
        if (text[i] === '{' && text[i + 1] === '{') {
          depth += 1;
          i += 1;
        } else if (text[i] === '}' && text[i + 1] === '}') {
          depth -= 1;
          i += 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      if (end < 0) break;
      const inner = text.slice(start + 2, end - 2);
      const segments = splitTopLevelPipes(inner);
      const rawParams = {};
      const params = {};
      let rawIdComment = null;

      for (let sIdx = 1; sIdx < segments.length; sIdx++) {
        const seg = segments[sIdx];
        const eqIdx = seg.indexOf('=');
        if (eqIdx < 0) continue;
        const rawKey = seg.slice(0, eqIdx);
        const rawVal = seg.slice(eqIdx + 1);
        const cleanKey = rawKey.replace(/<!--[\s\S]*?-->/g, '').trim();
        if (!cleanKey) continue;
        rawParams[cleanKey] = rawVal;
        params[cleanKey] = rawVal.replace(/<!--[\s\S]*?-->/g, '').trim();
        // 舰娘百科常把游戏数字 ID 放在「编号」后或「前置」前的 HTML 注释中，如 <!--1172-->
        if (!rawIdComment && (cleanKey === '编号' || cleanKey === '前置' || cleanKey === 'id' || cleanKey === 'ID')) {
          const cm = (rawKey + ' ' + rawVal).match(/<!--\s*(\d{2,5})\s*-->/);
          if (cm) rawIdComment = Number(cm[1]);
        }
      }
      if (!rawIdComment) {
        const headerPart = inner.slice(0, Math.min(180, inner.indexOf('日文任务名字') > 0 ? inner.indexOf('日文任务名字') : 180));
        const cm2 = headerPart.match(/<!--\s*(\d{2,5})\s*-->/);
        if (cm2) rawIdComment = Number(cm2[1]);
      }

      results.push({
        heading: findHeadingFor(start),
        apiNo: rawIdComment && rawIdComment > 0 ? rawIdComment : null,
        params,
        rawParams,
      });
      idx = end;
    }

    return { tables: results, headings };
  }

  // ==================== 分类、周期、海域与废弃保守提取 ====================

  function inferCategoryFromApiType(apiCategory) {
    const c = Number(apiCategory);
    if (c === 1) return 'composition';
    if (c === 2 || c === 8 || c === 9) return 'sortie';
    if (c === 3) return 'exercise';
    if (c === 4) return 'expedition';
    if (c === 5) return 'supply_dock';
    if (c === 6 || c === 10 || c === 11) return 'factory';
    if (c === 7) return 'modernization';
    return 'unknown';
  }

  function inferCategory(code, typeHint, apiNo, text) {
    const th = String(typeHint || '').trim();
    if (th) {
      if (th.includes('出击') || th.includes('出撃')) return 'sortie';
      if (th.includes('演习') || th.includes('演習')) return 'exercise';
      if (th.includes('远征') || th.includes('遠征')) return 'expedition';
      if (th.includes('工厂') || th.includes('工廠')) return 'factory';
      if (th.includes('补给') || th.includes('入渠') || th.includes('補給')) return 'supply_dock';
      if (th.includes('编成') || th.includes('編成')) return 'composition';
      if (th.includes('改装') || th.includes('近代化')) return 'modernization';
    }
    const cd = String(code || '').trim().replace(/^\d{4,6}/, '');
    const first = cd.charAt(0).toUpperCase();
    if (first === 'A') return 'composition';
    if (first === 'B') return 'sortie';
    if (first === 'C') return 'exercise';
    if (first === 'D') return 'expedition';
    if (first === 'E') return 'supply_dock';
    if (first === 'F') return 'factory';
    if (first === 'G') return 'modernization';

    const id = Number(apiNo || 0);
    if (id >= 100 && id < 200) return 'composition';
    if (id >= 200 && id < 300) return 'sortie';
    if (id >= 300 && id < 400) return 'exercise';
    if (id >= 400 && id < 500) return 'expedition';
    if (id >= 500 && id < 600) return 'supply_dock';
    if (id >= 600 && id < 700) return 'factory';
    if (id >= 700 && id < 800) return 'modernization';

    const t = String(text || '');
    if (/废弃|廃棄|开发|開発|建造|解体|工厂/.test(t)) return 'factory';
    if (/演习|演習/.test(t)) return 'exercise';
    if (/远征|遠征/.test(t)) return 'expedition';
    if (/近代化改修/.test(t)) return 'modernization';
    if (/出击|出撃|海域|Boss|BOSS|击沉|撃沈/.test(t)) return 'sortie';
    return 'unknown';
  }

  function inferPeriodAndLimited(code, name, desc, memo, sectionTitle, rawPrefix) {
    const cd = String(code || '').trim();
    const sec = String(sectionTitle || '');
    const combined = `${name || ''} ${desc || ''} ${memo || ''}`;
    const pfx = String(rawPrefix || '');

    let isLimitedTime = false;
    const isExplicitLimitedTag =
      /^\d{4}[A-Za-z]/.test(cd) ||
      /^[A-Za-z]s\d/i.test(cd) ||
      /【(?:期间限定|限时|期間限定|秋刀鱼|圣诞|Xmas|クリスマス|节分|菱饼|梅雨|南瓜|新春|新年|周年|春季|夏季|秋季|冬季)[^】]*】/i.test(name || '');
    const isExplicitPermanent = sec.includes('常驻') && !/限时|限定/.test(sec);
    if (isExplicitLimitedTag) {
      isLimitedTime = true;
    } else if (!isExplicitPermanent) {
      if (
        /限时|限定|活动|【\d{4}\/|大演习|季节/.test(sec) ||
        /限定/.test(pfx) ||
        /期间限定|期間限定|限时任务|限定任务|限时周常|限定周常|限时月常|限定月常|季节任务|季节限定|春季大演习|夏季大演习|秋季大演习|冬季大演习|秋刀鱼捕捞|秋刀魚漁/.test(combined)
      ) {
        isLimitedTime = true;
      }
    }

    const strippedCode = cd.replace(/^\d{4,6}/, '');
    const second = strippedCode.charAt(1);
    let period = 'once';
    if (second === 'd' || /日任|日常/.test(pfx) || /限时日常|期间限定日常/.test(combined)) {
      period = 'daily';
    } else if (second === 'w' || /周任|週任|周常/.test(pfx) || /限时周常|期间限定周常/.test(combined)) {
      period = 'weekly';
    } else if (second === 'm' || /月任|月常/.test(pfx) || /限时月常|期间限定月常/.test(combined)) {
      period = 'monthly';
    } else if (second === 'q' || /季任|季常/.test(pfx)) {
      period = 'quarterly';
    } else if (second === 'y' || /年任|年常/.test(pfx)) {
      period = 'yearly';
    } else if (isLimitedTime) {
      period = 'limited';
    }

    return { period, isLimitedTime };
  }

  function extractMapsFromSingleText(rawText) {
    const cleaned = stripPreMaintenanceTail(rawText);
    if (!cleaned) return [];
    const found = new Set();
    const re = /(?:^|[^\d.])([1-7]-[1-6])(?![\d.])/g;
    let m;
    while ((m = re.exec(cleaned)) !== null) {
      const code = m[1];
      const after = cleaned.slice(m.index + m[0].length, m.index + m[0].length + 2);
      if (/^[个次艘只架门台件种倍名位格槽号星★回天月年日周]/.test(after)) continue;
      const beforeChar = m.index > 0 ? cleaned[m.index - 1] : '';
      if (beforeChar === '第' || beforeChar === '★') continue;
      const parts = code.split('-').map(Number);
      if (MAX_MAP_NO[parts[0]] && parts[1] >= 1 && parts[1] <= MAX_MAP_NO[parts[0]]) {
        found.add(code);
      }
    }
    return Array.from(found);
  }

  function extractMapCodes(desc, memo2, memo, category) {
    if (category && category !== 'sortie' && category !== 'unknown') return [];
    const set = new Set();
    extractMapsFromSingleText(desc).forEach((mc) => set.add(mc));
    const m2 = stripPreMaintenanceTail(memo2);
    if (m2 && (set.size === 0 || /Boss|BOSS|S胜|A胜|B胜|胜利|通关|到达|出击|击破|取得/.test(m2))) {
      // 忽略「也可去/例如/前置」提示句，减少误挂无关海图
      m2.split(/[。！!\n]/).forEach((sent) => {
        if (/前置|例如|比如|推荐刷|顺路刷/.test(sent)) return;
        extractMapsFromSingleText(sent).forEach((mc) => set.add(mc));
      });
    }
    if (set.size === 0 && memo) {
      const m1 = stripPreMaintenanceTail(memo);
      if (/Boss|BOSS|S胜|A胜|B胜|出击/.test(m1)) {
        extractMapsFromSingleText(m1).forEach((mc) => set.add(mc));
      }
    }
    return Array.from(set).sort((a, b) => {
      const [a1, a2] = a.split('-').map(Number);
      const [b1, b2] = b.split('-').map(Number);
      return a1 !== b1 ? a1 - b1 : a2 - b2;
    });
  }

  const SCRAP_CATEGORY_ALIASES = [
    ['小口径主炮', 'small_gun'],
    ['小口径主砲', 'small_gun'],
    ['小口径', 'small_gun'],
    ['中口径主炮', 'med_gun'],
    ['中口径主砲', 'med_gun'],
    ['中口径', 'med_gun'],
    ['大口径主炮', 'large_gun'],
    ['大口径主砲', 'large_gun'],
    ['大口径', 'large_gun'],
    ['副炮', 'sec_gun'],
    ['副砲', 'sec_gun'],
    ['鱼雷', 'torpedo'],
    ['魚雷', 'torpedo'],
    ['舰上战斗机', 'fighter'],
    ['舰载战斗机', 'fighter'],
    ['艦上戦闘機', 'fighter'],
    ['舰战', 'fighter'],
    ['艦戦', 'fighter'],
    ['舰上爆击机', 'dive_bomber'],
    ['舰载爆击机', 'dive_bomber'],
    ['舰上轰炸机', 'dive_bomber'],
    ['舰载轰炸机', 'dive_bomber'],
    ['艦上爆撃機', 'dive_bomber'],
    ['舰爆', 'dive_bomber'],
    ['艦爆', 'dive_bomber'],
    ['舰上攻击机', 'torp_bomber'],
    ['舰载攻击机', 'torp_bomber'],
    ['艦上攻撃機', 'torp_bomber'],
    ['舰攻', 'torp_bomber'],
    ['艦攻', 'torp_bomber'],
    ['水上侦察机', 'recon'],
    ['水上偵察機', 'recon'],
    ['水侦', 'recon'],
    ['水偵', 'recon'],
    ['小型电探', 'radar'],
    ['大型电探', 'radar'],
    ['电探', 'radar'],
    ['電探', 'radar'],
    ['三式弹', 'type3_shell'],
    ['三式弾', 'type3_shell'],
    ['对空机枪', 'aa_gun'],
    ['防空机枪', 'aa_gun'],
    ['対空機銃', 'aa_gun'],
    ['机枪', 'aa_gun'],
    ['機銃', 'aa_gun'],
    ['运输桶(输送用)', 'drum'],
    ['运输桶（输送用）', 'drum'],
    ['运输桶', 'drum'],
    ['输送桶', 'drum'],
    ['高射装置', 'aadfd'],
  ];

  // 常见中文装备名 -> 游戏原生日文装备名（便于与工厂仓库及内置 21 项周期拆装任务合并）
  const SPECIFIC_EQUIP_ALIASES = {
    '零式舰战21型': { key: '零式艦戦21型', category: 'fighter' },
    '零式舰战21型(熟练)': { key: '零式艦戦21型(熟練)', category: 'fighter' },
    '零式舰战52型': { key: '零式艦戦52型', category: 'fighter' },
    '零式舰战32型': { key: '零式艦戦32型', category: 'fighter' },
    '九六式舰战': { key: '九六式艦戦', category: 'fighter' },
    '九七式舰攻': { key: '九七式艦攻', category: 'torp_bomber' },
    '九九式舰爆': { key: '九九式艦爆', category: 'dive_bomber' },
    '天山': { key: '天山', category: 'torp_bomber' },
    '彗星': { key: '彗星', category: 'dive_bomber' },
    '零式水上侦察机': { key: '零式水上偵察機', category: 'recon' },
    '瑞云': { key: '瑞雲', category: null },
    '61cm三连装鱼雷': { key: '61cm三連装魚雷', category: 'torpedo' },
    '61cm四连装鱼雷': { key: '61cm四連装魚雷', category: 'torpedo' },
    '61cm四连装(酸素)鱼雷': { key: '61cm四連装(酸素)魚雷', category: 'torpedo' },
    '61cm五连装(酸素)鱼雷': { key: '61cm五連装(酸素)魚雷', category: 'torpedo' },
    '10cm连装高角炮': { key: '10cm連装高角砲', category: 'small_gun' },
    '12cm单装炮': { key: '12cm単装砲', category: 'small_gun' },
    '12.7cm连装炮': { key: '12.7cm連装砲', category: 'small_gun' },
    '12.7cm连装高角炮': { key: '12.7cm連装高角砲', category: 'small_gun' },
    '14cm单装炮': { key: '14cm単装砲', category: 'med_gun' },
    '15.2cm单装炮': { key: '15.2cm単装砲', category: 'sec_gun' },
    '15.5cm三连装炮': { key: '15.5cm三連装砲', category: 'med_gun' },
    '15.5cm三连装副炮': { key: '15.5cm三連装副砲', category: 'sec_gun' },
    '20.3cm连装炮': { key: '20.3cm連装砲', category: 'med_gun' },
    '35.6cm连装炮': { key: '35.6cm連装砲', category: 'large_gun' },
    '7.7mm机枪': { key: '7.7mm機銃', category: 'aa_gun' },
    '12.7mm单装机枪': { key: '12.7mm単装機銃', category: 'aa_gun' },
    '25mm单装机枪': { key: '25mm単装機銃', category: 'aa_gun' },
    '25mm连装机枪': { key: '25mm連装機銃', category: 'aa_gun' },
    '13号对空电探': { key: '13号対空電探', category: 'radar' },
    '21号对空电探': { key: '21号対空電探', category: 'radar' },
    '22号对水上电探': { key: '22号対水上電探', category: 'radar' },
    '94式高射装置': { key: '94式高射装置', category: 'aadfd' },
    '九四式高射装置': { key: '94式高射装置', category: 'aadfd' },
    '三式弹': { key: '三式弾', category: 'type3_shell' },
    '九一式彻甲弹': { key: '九一式徹甲弾', category: null },
    'ドラム缶(輸送用)': { key: 'ドラム缶(輸送用)', category: 'drum' },
    'swordfish': { key: 'Swordfish', category: 'torp_bomber' },
    'fulmar': { key: 'Fulmar', category: 'fighter' },
  };

  function normalizeEquipAliasKey(raw) {
    return String(raw || '')
      .trim()
      .replace(/[（(]\s*(?:★[^）)]*|无改修[^）)]*|未锁[^）)]*|须解锁[^）)]*|不限)\s*[）)]/g, '')
      .replace(/（/g, '(')
      .replace(/）/g, ')')
      .replace(/[\s　]/g, '')
      .toLowerCase();
  }

  // 把 Factory.SCRAP_QUESTS 里的已知指定装备也注册进来
  if (Factory && Array.isArray(Factory.SCRAP_QUESTS)) {
    Factory.SCRAP_QUESTS.forEach((sq) => {
      (sq.scraps || []).forEach((s) => {
        if (s.kind === 'specific' && s.key) {
          const kJp = normalizeEquipAliasKey(s.key);
          if (!SPECIFIC_EQUIP_ALIASES[kJp]) {
            SPECIFIC_EQUIP_ALIASES[kJp] = { key: s.key, category: s.category || null };
          }
          if (s.label) {
            const kZh = normalizeEquipAliasKey(s.label);
            if (!SPECIFIC_EQUIP_ALIASES[kZh]) {
              SPECIFIC_EQUIP_ALIASES[kZh] = { key: s.key, category: s.category || null };
            }
          }
        }
      });
    });
  }

  const NON_SCRAP_KEYWORDS = /^(?:开发资材|高速修复材|高速建造材|改修资材|新型兵装资材|新型航空兵装资材|新型炮熕兵装资材|新型航空兵装|工厂资源|熟练搭乘员|战斗详报|改装设计图|试制甲板|勋章|装备保有位|燃料|弹药|钢材|铝土|铝|家具币|秋刀鱼|战斗粮食|礼物箱|间宫|伊良湖|补强增设|舰娘|驱逐舰|轻巡|重巡|战舰|空母|装备|任意装备|废弃|任务)$/;

  function inferCategoryFromEquipName(name) {
    const s = String(name || '');
    if (/鱼雷|魚雷/.test(s)) return 'torpedo';
    if (/舰战|艦戦|战斗机|戦闘機/.test(s)) return 'fighter';
    if (/舰爆|艦爆|爆击机|爆撃機|轰炸机/.test(s)) return 'dive_bomber';
    if (/舰攻|艦攻|攻击机|攻撃機/.test(s)) return 'torp_bomber';
    if (/水侦|水偵|水上侦察|水上偵察/.test(s)) return 'recon';
    if (/电探|電探/.test(s)) return 'radar';
    if (/机枪|機銃/.test(s)) return 'aa_gun';
    if (/三式弹|三式弾/.test(s)) return 'type3_shell';
    if (/高射装置/.test(s)) return 'aadfd';
    if (/副炮|副砲/.test(s)) return 'sec_gun';
    if (/(?:10cm|12cm|12\.7cm).*(?:炮|砲)/i.test(s) && !/副/.test(s)) return 'small_gun';
    if (/(?:14cm|15\.2cm|15\.5cm|20\.3cm).*(?:炮|砲)/i.test(s) && !/副/.test(s)) return 'med_gun';
    if (/(?:35\.6cm|38cm|38\.1cm|41cm|46cm|51cm).*(?:炮|砲)/i.test(s)) return 'large_gun';
    return null;
  }

  function resolveScrapItem(rawName, count, byAction) {
    const clean = String(rawName || '')
      .trim()
      .replace(/[（(]\s*(?:★[^）)]*|无改修[^）)]*|不限|须解锁)\s*[）)]/g, '')
      .replace(/装备$/, '')
      .trim();
    if (!clean || clean.length > 42 || count <= 0 || count > 200) return null;
    if (NON_SCRAP_KEYWORDS.test(clean)) return null;
    if (/任意/.test(clean) && /装备|裝備/.test(rawName || '')) {
      return { kind: 'any', key: 'any', count, byAction: Boolean(byAction) };
    }
    const norm = normalizeEquipAliasKey(clean);
    for (let i = 0; i < SCRAP_CATEGORY_ALIASES.length; i++) {
      const [alias, catKey] = SCRAP_CATEGORY_ALIASES[i];
      if (normalizeEquipAliasKey(alias) === norm) {
        if (catKey === 'drum') {
          return { kind: 'specific', key: 'ドラム缶(輸送用)', label: '运输桶', category: 'drum', count };
        }
        return { kind: 'category', key: catKey, count };
      }
    }
    if (SPECIFIC_EQUIP_ALIASES[norm]) {
      const hit = SPECIFIC_EQUIP_ALIASES[norm];
      return {
        kind: 'specific',
        key: hit.key,
        label: clean,
        category: hit.category,
        count,
      };
    }
    return {
      kind: 'specific',
      key: clean,
      label: clean,
      category: inferCategoryFromEquipName(clean),
      count,
      isParsedGuess: true,
    };
  }

  function extractScrapsFromSingleText(rawText) {
    const cleaned = toHalfWidthDigits(stripPreMaintenanceTail(rawText));
    if (!cleaned || !/废弃|廃棄/.test(cleaned)) return [];
    const results = [];
    const seenKeys = new Map();

    const pushItem = (item) => {
      if (!item) return;
      const k = `${item.kind}:${item.key}`;
      const prev = seenKeys.get(k);
      if (prev) {
        if (item.count > prev.count) prev.count = item.count;
        if (item.byAction) prev.byAction = true;
      } else {
        seenKeys.set(k, item);
        results.push(item);
      }
    };

    const clauses = cleaned.split(/[。！!\n；;]+/);
    clauses.forEach((clause) => {
      if (!/废弃|廃棄/.test(clause)) return;
      if (/不要废弃|勿废弃|不要拆|切勿/.test(clause)) return;
      // 仅截取「废弃/廃棄」之后到「准备/保持/并消耗/※/达成/奖励」之前的部分
      const triggerRe = /(?:废弃|廃棄)([^。！!\n；;]*)/g;
      let tm;
      while ((tm = triggerRe.exec(clause)) !== null) {
        let seg = tm[1] || '';
        const stopIdx = seg.search(/(?:并?准备|以及准备|准备好|保持装备|并消耗|并消费|※|达成任务|完成后|任务完成|奖励|，然后装备|同时装备)/);
        if (stopIdx >= 0) seg = seg.slice(0, stopIdx);
        seg = seg.trim();
        if (!seg) continue;

        let matchedAny = false;
        const consumedSpans = [];
        const overlaps = (a, b) => consumedSpans.some(([s, e]) => a < e && b > s);
        const mark = (a, b) => consumedSpans.push([a, b]);

        // 模式 1：「装备名」×10 / “装备名”x10 / 「装备名」*4
        const p1 = /[「“]([^」”]+)[」”]\s*(?:装备|系装备)?\s*[×xX*]\s*(\d+|[一二两兩三四五六七八九十]+)\s*(次|回)?/g;
        let m;
        while ((m = p1.exec(seg)) !== null) {
          if (overlaps(m.index, m.index + m[0].length)) continue;
          const cnt = parseCountToken(m[2]);
          const it = resolveScrapItem(m[1], cnt, Boolean(m[3]));
          if (it) {
            pushItem(it);
            mark(m.index, m.index + m[0].length);
            matchedAny = true;
          }
        }

        // 模式 2：四个「小口径主炮」/ 10个「61cm四连装鱼雷」/ 6架「舰载战斗机」
        const p2 = /(\d+|[一二两兩三四五六七八九十]+)\s*(?:个|架|门|台|座|挺|具|基|只|件|支|次|回)?\s*[「“]([^」”]+)[」”]/g;
        while ((m = p2.exec(seg)) !== null) {
          if (overlaps(m.index, m.index + m[0].length)) continue;
          const cnt = parseCountToken(m[1]);
          const it = resolveScrapItem(m[2], cnt, false);
          if (it) {
            pushItem(it);
            mark(m.index, m.index + m[0].length);
            matchedAny = true;
          }
        }

        // 模式 3：「装备名」4个 / 「装备名」2架
        const p3 = /[「“]([^」”]+)[」”]\s*(?:装备)?\s*(\d+|[一二两兩三四五六七八九十]+)\s*(?:个|架|门|台|座|挺|具|基|只|件|支|次|回)/g;
        while ((m = p3.exec(seg)) !== null) {
          if (overlaps(m.index, m.index + m[0].length)) continue;
          const cnt = parseCountToken(m[2]);
          const it = resolveScrapItem(m[1], cnt, /次|回/.test(m[0]));
          if (it) {
            pushItem(it);
            mark(m.index, m.index + m[0].length);
            matchedAny = true;
          }
        }

        // 模式 4：无引号的大类写法，如「废弃 小口径主炮*4」「废弃4个机枪」「废弃舰战×3」
        if (!matchedAny) {
          const catNames = SCRAP_CATEGORY_ALIASES.map(([a]) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .sort((a, b) => b.length - a.length)
            .join('|');
          const p4a = new RegExp(`(${catNames})\\s*[×xX*]\\s*(\\d+|[一二两兩三四五六七八九十]+)`, 'g');
          while ((m = p4a.exec(seg)) !== null) {
            const it = resolveScrapItem(m[1], parseCountToken(m[2]), false);
            if (it) {
              pushItem(it);
              matchedAny = true;
            }
          }
          const p4b = new RegExp(`(\\d+|[一二两兩三四五六七八九十]+)\\s*(?:个|架|门|台|座|挺|具|基|只|件|支)?\\s*(${catNames})`, 'g');
          while ((m = p4b.exec(seg)) !== null) {
            const it = resolveScrapItem(m[2], parseCountToken(m[1]), false);
            if (it) {
              pushItem(it);
              matchedAny = true;
            }
          }
        }

        // 模式 5：任意装备废弃次数/件数，如「废弃任意装备24次」「废弃24次装备」
        if (!matchedAny) {
          const p5a = /(?:任意)?(?:装备|裝備)\s*[×xX*]?\s*(\d+|[一二两兩三四五六七八九十]+)\s*(次|回|个|件)/;
          const p5b = /(\d+|[一二两兩三四五六七八九十]+)\s*(次|回|个|件)\s*(?:任意)?(?:装备|裝備)?/;
          const m5 = seg.match(p5a) || seg.match(p5b);
          if (m5) {
            const cnt = parseCountToken(m5[1]);
            if (cnt > 0 && cnt <= 200) {
              pushItem({ kind: 'any', key: 'any', count: cnt, byAction: m5[2] === '次' || m5[2] === '回' });
            }
          }
        }
      }
    });

    return results;
  }

  function extractPrepareResources(text) {
    const cleaned = toHalfWidthDigits(stripPreMaintenanceTail(text));
    if (!cleaned) return [];
    const resDefs = [
      { key: 'fuel', label: '油', re: /(?:燃料|油)\s*[×xX*]?\s*(\d{2,6})|(\d{2,6})\s*(?:燃料|油)/ },
      { key: 'ammo', label: '弹', re: /(?:弹药|彈藥|弹)\s*[×xX*]?\s*(\d{2,6})|(\d{2,6})\s*(?:弹药|彈藥)/ },
      { key: 'steel', label: '钢', re: /(?:钢材|鋼材|钢)\s*[×xX*]?\s*(\d{2,6})|(\d{2,6})\s*(?:钢材|鋼材)/ },
      { key: 'bauxite', label: '铝', re: /(?:铝土|鋁土|铝)\s*[×xX*]?\s*(\d{2,6})|(\d{2,6})\s*(?:铝土|鋁土)/ },
      { key: 'dev', label: '开发资材', re: /开发资材\s*[×xX*]?\s*(\d{1,4})|(\d{1,4})\s*个?开发资材/ },
      { key: 'screw', label: '改修资材', re: /改修资材\s*[×xX*]?\s*(\d{1,3})|(\d{1,3})\s*个?改修资材/ },
      { key: 'bucket', label: '高速修复材', re: /高速修复材\s*[×xX*]?\s*(\d{1,3})|(\d{1,3})\s*个?高速修复材/ },
      { key: 'burner', label: '高速建造材', re: /高速建造材\s*[×xX*]?\s*(\d{1,3})|(\d{1,3})\s*个?高速建造材/ },
      { key: 'arm_mat', label: '新型兵装资材', re: /新型兵装资材\s*[×xX*]?\s*(\d{1,2})|(\d{1,2})\s*个?新型兵装资材/ },
      { key: 'air_mat', label: '新型航空兵装', re: /新型航空兵装资材\s*[×xX*]?\s*(\d{1,2})|(\d{1,2})\s*个?新型航空兵装资材/ },
      { key: 'gun_mat', label: '新型炮熕兵装', re: /新型炮熕兵装资材\s*[×xX*]?\s*(\d{1,2})|(\d{1,2})\s*个?新型炮熕兵装资材/ },
      { key: 'factory_res', label: '工厂资源', re: /工厂资源\s*[×xX*]?\s*(\d{1,2})|(\d{1,2})\s*个?工厂资源/ },
      { key: 'crew', label: '熟练搭乘员', re: /熟练搭乘员\s*[×xX*]?\s*(\d{1,2})|(\d{1,2})\s*个?熟练搭乘员/ },
      { key: 'report', label: '战斗详报', re: /战斗详报\s*[×xX*]?\s*(\d{1,2})|(\d{1,2})\s*个?战斗详报/ },
      { key: 'coin', label: '家具币', re: /家具币\s*[×xX*]?\s*(\d{2,6})|(\d{2,6})\s*家具币/ },
    ];
    // 只在提到「准备/消耗/持有」的语句中提取消耗资源，避免把奖励误当成消耗
    const prepText = cleaned
      .split(/[。！!\n；;]+/)
      .filter((s) => /准备|消耗|消费|持有|上交|需要/.test(s) && !/奖励/.test(s))
      .join(' ');
    if (!prepText) return [];
    const out = [];
    resDefs.forEach((def) => {
      const m = prepText.match(def.re);
      if (m) {
        const amt = Number(m[1] || m[2] || 0);
        if (amt > 0) out.push({ key: def.key, label: def.label, amount: amt });
      }
    });
    return out;
  }

  function extractScrapRequirements(desc, memo2, memo, category) {
    if (category && category !== 'factory' && category !== 'unknown') {
      return { scraps: [], resources: [], hasPrepare: false, isConversion: false };
    }
    let scraps = extractScrapsFromSingleText(desc);
    if (scraps.length === 0 && memo2) {
      scraps = extractScrapsFromSingleText(memo2);
    }
    if (scraps.length === 0 && memo) {
      scraps = extractScrapsFromSingleText(memo);
    }
    const combined = `${stripPreMaintenanceTail(desc)} ${stripPreMaintenanceTail(memo2)}`;
    const hasPrepare = /准备好?|准备的|装备槽装备|装备格装备|第[一二三123][、，和及与]?.*?(?:装备)?[槽格].*?装备|保持装备|须解锁|上交|会被消耗|更替为|机种转换|機種転換/.test(combined);
    const isConversion =
      hasPrepare && /旗舰.*?第[一二三123]|机种转换|機種転換|更替为|装备槽装备|装备格装备/.test(combined);
    const resources = scraps.length > 0 ? extractPrepareResources(combined) : [];
    return { scraps, resources, hasPrepare, isConversion };
  }

  // ==================== 分节日期解析、期限倒计时与任务链排序 ====================

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function parseExactDateParts(raw) {
    if (!raw) return null;
    const m = String(raw).match(/(\d{4})\s*[\/\-年]\s*(\d{1,2})\s*[\/\-月]\s*(\d{1,2})\s*日?(?![\d?])/);
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (y < 2013 || y > 2099 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return {
      iso: `${y}-${pad2(mo)}-${pad2(d)}`,
      short: `${mo}/${d}`,
      num: y * 10000 + mo * 100 + d,
    };
  }

  function parseSectionMeta(sectionTitle) {
    const raw = normalizeCompact(sectionTitle || '');
    if (!raw) {
      return { cleanSectionTitle: '', dateRangeText: '', startDate: null, endDate: null, sectionDate: 0 };
    }
    let cleanSectionTitle = raw;
    let dateRangeText = '';
    let startDate = null;
    let endDate = null;
    let sectionDate = 0;

    const bracketMatch = raw.match(/【([^】]+)】/);
    if (bracketMatch) {
      dateRangeText = normalizeCompact(bracketMatch[1]);
      cleanSectionTitle = normalizeCompact(raw.replace(bracketMatch[0], ''));
      const parts = dateRangeText.split(/[～~\-—]+/);
      const pStart = parseExactDateParts(parts[0]);
      if (pStart) {
        startDate = pStart.iso;
        sectionDate = pStart.num;
      }
      if (parts.length > 1) {
        const pEnd = parseExactDateParts(parts[1]);
        if (pEnd) endDate = pEnd.iso;
      }
    }

    if (!sectionDate) {
      const pTitle = parseExactDateParts(raw);
      if (pTitle) {
        startDate = pTitle.iso;
        sectionDate = pTitle.num;
      }
    }

    return { cleanSectionTitle: cleanSectionTitle || raw, dateRangeText, startDate, endDate, sectionDate };
  }

  function computeExpiryInfo(endDate, dateRangeText, isLimitedTime, nowMs) {
    if (!isLimitedTime) return null;
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      const [ey, em, ed] = endDate.split('-').map(Number);
      const nowD = new Date(nowMs || Date.now());
      const todayUtc = Date.UTC(nowD.getFullYear(), nowD.getMonth(), nowD.getDate());
      const endUtc = Date.UTC(ey, em - 1, ed);
      const daysLeft = Math.round((endUtc - todayUtc) / 86400000);
      const shortEnd = `${em}/${ed}`;
      if (daysLeft < 0) {
        return { state: 'expired', daysLeft, badgeText: `已过 ${shortEnd}`, shortText: `已过期限 (${shortEnd})`, urgency: 'muted' };
      }
      if (daysLeft === 0) {
        return { state: 'today', daysLeft: 0, badgeText: '今日截止！', shortText: `今日截止 (${shortEnd})`, urgency: 'danger' };
      }
      if (daysLeft === 1) {
        return { state: 'tomorrow', daysLeft: 1, badgeText: '明日截止', shortText: `至 ${shortEnd} · 明日截止`, urgency: 'danger' };
      }
      if (daysLeft <= 3) {
        return { state: 'soon', daysLeft, badgeText: `剩 ${daysLeft} 天`, shortText: `至 ${shortEnd} · 剩${daysLeft}天`, urgency: 'warn' };
      }
      return { state: 'active', daysLeft, badgeText: `至 ${shortEnd}`, shortText: `至 ${shortEnd} · 剩${daysLeft}天`, urgency: 'limited' };
    }
    if (dateRangeText) {
      return { state: 'open', daysLeft: null, badgeText: dateRangeText, shortText: dateRangeText, urgency: 'limited' };
    }
    return { state: 'unknown', daysLeft: null, badgeText: '期间限定', shortText: '期间限定', urgency: 'limited' };
  }

  const CODE_CAT_ORDER = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5, G: 6 };

  function parseCodeSortKey(code) {
    const raw = String(code || '').trim();
    if (!raw) return { hasCode: false, hasYm: false, ym: 0, catIdx: 99, sub: '', num: 99999, raw: '' };
    const mYm = raw.match(/^(\d{4})([A-Za-z])([a-z]*)(\d+)?$/);
    if (mYm) {
      const cat = mYm[2].toUpperCase();
      return {
        hasCode: true,
        hasYm: true,
        ym: Number(mYm[1]),
        catIdx: CODE_CAT_ORDER[cat] !== undefined ? CODE_CAT_ORDER[cat] : 50,
        sub: mYm[3] || '',
        num: mYm[4] ? Number(mYm[4]) : 0,
        raw,
      };
    }
    const mStd = raw.match(/^([A-Za-z])([a-z]*)(\d+)?$/);
    if (mStd) {
      const cat = mStd[1].toUpperCase();
      return {
        hasCode: true,
        hasYm: false,
        ym: 0,
        catIdx: CODE_CAT_ORDER[cat] !== undefined ? CODE_CAT_ORDER[cat] : 50,
        sub: mStd[2] || '',
        num: mStd[3] ? Number(mStd[3]) : 0,
        raw,
      };
    }
    return { hasCode: true, hasYm: false, ym: 0, catIdx: 98, sub: raw, num: 99999, raw };
  }

  // 自然顺序比较器（保证同批次/同任务链始终正序 ①→②→③→④，且新更新批次在前）
  function compareByNaturalOrder(a, b) {
    const aHasW = typeof a.wikiOrder === 'number' && a.wikiOrder >= 0;
    const bHasW = typeof b.wikiOrder === 'number' && b.wikiOrder >= 0;
    if (aHasW && bHasW && a.wikiOrder !== b.wikiOrder) return a.wikiOrder - b.wikiOrder;
    if (aHasW !== bHasW) return aHasW ? -1 : 1;

    const aDate = Number(a.sectionDate || 0);
    const bDate = Number(b.sectionDate || 0);
    if (aDate !== bDate) return bDate - aDate;

    const ka = parseCodeSortKey(a.code);
    const kb = parseCodeSortKey(b.code);
    if (ka.hasYm && kb.hasYm) {
      if (ka.ym !== kb.ym) return kb.ym - ka.ym; // 新年月在前（2612 在 2611 前）
      if (ka.catIdx !== kb.catIdx) return ka.catIdx - kb.catIdx;
      if (ka.sub !== kb.sub) return ka.sub.localeCompare(kb.sub);
      if (ka.num !== kb.num) return ka.num - kb.num; // 同批次内正序 1 → 2 → 3 → 4
    } else if (ka.hasYm !== kb.hasYm) {
      return ka.hasYm ? -1 : 1;
    } else if (ka.hasCode && kb.hasCode) {
      if (ka.catIdx !== kb.catIdx) return ka.catIdx - kb.catIdx;
      if (ka.sub !== kb.sub) return ka.sub.localeCompare(kb.sub);
      if (ka.num !== kb.num) return ka.num - kb.num;
    } else if (ka.hasCode !== kb.hasCode) {
      return ka.hasCode ? -1 : 1;
    }

    const aId = Number(a.api_no || 0);
    const bId = Number(b.api_no || 0);
    if (aId !== bId) {
      if (aId > 0 && bId > 0) return aId - bId; // 同组内按 ID 升序（962→963→964→965），绝不倒排任务链
      return aId > 0 ? -1 : 1;
    }
    return String(a.key || '').localeCompare(String(b.key || ''));
  }

  // 组内按前置依赖链拓扑排序 + 标注链式步骤号（如 1/4 → 2/4 → 3/4 → 4/4）
  function orderByPrerequisiteChain(list) {
    if (!Array.isArray(list) || list.length <= 1) {
      return (list || []).map((e) => ({ ...e, chainStep: 0, chainTotal: 0, chainPrevCodes: [] }));
    }
    const items = list.slice();
    const byCode = new Map();
    items.forEach((e, idx) => {
      if (e.code) byCode.set(String(e.code).trim().toUpperCase(), idx);
    });

    const n = items.length;
    const inDeg = new Array(n).fill(0);
    const adj = Array.from({ length: n }, () => []);
    const parents = Array.from({ length: n }, () => []);

    for (let i = 0; i < n; i++) {
      const pres = Array.isArray(items[i].pre) ? items[i].pre : [];
      pres.forEach((pCode) => {
        const pIdx = byCode.get(String(pCode || '').trim().toUpperCase());
        if (pIdx !== undefined && pIdx !== i && !adj[pIdx].includes(i)) {
          adj[pIdx].push(i);
          parents[i].push(pIdx);
          inDeg[i] += 1;
        }
      });
    }

    // Kahn 拓扑排序（同层就绪节点按 compareByNaturalOrder 稳定排序）
    const ready = [];
    for (let i = 0; i < n; i++) {
      if (inDeg[i] === 0) ready.push(i);
    }
    const orderedIdx = [];
    const visited = new Set();
    while (orderedIdx.length < n) {
      if (ready.length === 0) {
        // 环路兜底：从未访问节点中选自然序最前的
        let best = -1;
        for (let i = 0; i < n; i++) {
          if (visited.has(i)) continue;
          if (best < 0 || compareByNaturalOrder(items[i], items[best]) < 0) best = i;
        }
        if (best < 0) break;
        ready.push(best);
      }
      ready.sort((i, j) => compareByNaturalOrder(items[i], items[j]));
      const u = ready.shift();
      if (visited.has(u)) continue;
      visited.add(u);
      orderedIdx.push(u);
      adj[u].forEach((v) => {
        inDeg[v] -= 1;
        if (inDeg[v] === 0 && !visited.has(v)) ready.push(v);
      });
    }

    // 计算无向连通分量，仅为包含前置链（长度 ≥ 2）的任务标注步骤号
    const compId = new Array(n).fill(-1);
    const compMembers = [];
    for (let i = 0; i < n; i++) {
      if (compId[i] !== -1) continue;
      const cid = compMembers.length;
      const members = [];
      const stack = [i];
      compId[i] = cid;
      while (stack.length > 0) {
        const cur = stack.pop();
        members.push(cur);
        adj[cur].forEach((nb) => {
          if (compId[nb] === -1) {
            compId[nb] = cid;
            stack.push(nb);
          }
        });
        parents[cur].forEach((nb) => {
          if (compId[nb] === -1) {
            compId[nb] = cid;
            stack.push(nb);
          }
        });
      }
      compMembers.push(members);
    }

    const posInComp = new Array(n).fill(0);
    const compCounters = new Array(compMembers.length).fill(0);
    orderedIdx.forEach((idx) => {
      const cid = compId[idx];
      compCounters[cid] += 1;
      posInComp[idx] = compCounters[cid];
    });

    return orderedIdx.map((idx) => {
      const cid = compId[idx];
      const total = compMembers[cid].length;
      return {
        ...items[idx],
        chainStep: total >= 2 ? posInComp[idx] : 0,
        chainTotal: total >= 2 ? total : 0,
        chainPrevCodes: parents[idx].map((pIdx) => items[pIdx].code).filter(Boolean),
      };
    });
  }

  function enrichEntryMeta(entry) {
    if (!entry || typeof entry !== 'object') return entry;
    const secMeta = parseSectionMeta(entry.sectionTitle || '');
    const cleanSectionTitle = entry.cleanSectionTitle || secMeta.cleanSectionTitle;
    const dateRangeText = entry.dateRangeText || secMeta.dateRangeText;
    const endDate = entry.endDate || secMeta.endDate;
    const sectionDate = Number(entry.sectionDate || 0) || secMeta.sectionDate;
    return {
      ...entry,
      cleanSectionTitle,
      dateRangeText,
      endDate,
      sectionDate,
      sectionOrder: typeof entry.sectionOrder === 'number' ? entry.sectionOrder : null,
      wikiOrder: typeof entry.wikiOrder === 'number' ? entry.wikiOrder : null,
    };
  }

  // ==================== 四大上游源解析器 ====================

  function finalizeEntry(raw) {
    const apiNo = Number(raw.api_no) > 0 ? Number(raw.api_no) : null;
    const code = String(raw.code || '').trim();
    const rawName = normalizeCompact(raw.name || '');
    const prefixMatch = rawName.match(/^[（(](日任|周任|週任|月任|季任|年任|单次|單次|限定|季)[）)]\s*/);
    const rawPrefix = prefixMatch ? prefixMatch[1] : '';
    const name = prefixMatch ? rawName.slice(prefixMatch[0].length).trim() : rawName;
    const jpName = normalizeCompact(raw.jpName || '');
    const desc = normalizeCompact(raw.desc || '');
    const memo = normalizeCompact(raw.memo || '');
    const reward = normalizeCompact(raw.reward || '');
    const pre = Array.isArray(raw.pre)
      ? Array.from(new Set(raw.pre.map((p) => String(p || '').trim()).filter(Boolean)))
      : [];
    const sectionTitle = normalizeCompact(raw.sectionTitle || '');
    const secMeta = parseSectionMeta(sectionTitle);
    const category = inferCategory(code, raw.typeHint, apiNo, `${name} ${desc} ${memo}`);
    const { period, isLimitedTime } = inferPeriodAndLimited(code, name, desc, memo, sectionTitle, rawPrefix);
    const maps = extractMapCodes(desc, raw.memo2 || memo, raw.rawMemo || '', category);
    const scrapInfo = extractScrapRequirements(desc, raw.memo2 || memo, raw.rawMemo || '', category);

    const entry = {
      key: '',
      api_no: apiNo,
      code,
      name: name || jpName || (apiNo ? `任务 #${apiNo}` : code),
      jpName,
      desc,
      memo,
      reward,
      pre,
      category,
      period,
      isLimitedTime,
      maps,
      scraps: scrapInfo.scraps,
      resources: scrapInfo.resources,
      hasPrepare: scrapInfo.hasPrepare,
      isConversion: scrapInfo.isConversion,
      inLatest: Boolean(raw.inLatest),
      sectionTitle,
      cleanSectionTitle: secMeta.cleanSectionTitle,
      dateRangeText: secMeta.dateRangeText,
      endDate: secMeta.endDate,
      sectionDate: secMeta.sectionDate,
      sectionOrder: typeof raw.sectionOrder === 'number' ? raw.sectionOrder : null,
      wikiOrder: typeof raw.wikiOrder === 'number' ? raw.wikiOrder : null,
      sources: Array.isArray(raw.sources) ? Array.from(new Set(raw.sources)) : raw.source ? [raw.source] : [],
    };
    entry.key = makeEntryKey(entry);
    return entry;
  }

  function parseJsonSafe(rawObjOrStr) {
    if (typeof rawObjOrStr === 'string') return JSON.parse(rawObjOrStr);
    if (rawObjOrStr && typeof rawObjOrStr === 'object') return rawObjOrStr;
    throw new Error('invalid_json');
  }

  function parseKcQuestsJson(rawObjOrStr, isNew) {
    const obj = parseJsonSafe(rawObjOrStr);
    if (!obj || Array.isArray(obj)) throw new Error('unexpected_kcquests_shape');
    const entries = [];
    const srcId = isNew ? 'kcquests_new' : 'kcquests_main';
    Object.keys(obj).forEach((idKey) => {
      const id = Number(idKey);
      const v = obj[idKey];
      if (!id || id <= 0 || !v || typeof v !== 'object') return;
      const cleanedMemo = cleanKcQuestsText(v.memo || '');
      const reward = cleanedMemo.replace(/^奖励\s*[:：]\s*/, '').trim();
      const memo2 = cleanKcQuestsText(v.memo2 || '');
      entries.push(
        finalizeEntry({
          api_no: id,
          code: v.code || '',
          name: cleanKcQuestsText(v.name || ''),
          desc: cleanKcQuestsText(v.desc || ''),
          memo: memo2,
          memo2,
          rawMemo: cleanedMemo,
          reward,
          pre: Array.isArray(v.pre) ? v.pre : [],
          inLatest: Boolean(isNew),
          source: srcId,
        })
      );
    });
    return entries;
  }

  function parseKcanotifyJson(rawObjOrStr) {
    const obj = parseJsonSafe(rawObjOrStr);
    if (!obj || Array.isArray(obj)) throw new Error('unexpected_kcanotify_shape');
    const entries = [];
    Object.keys(obj).forEach((idKey) => {
      const id = Number(idKey);
      const v = obj[idKey];
      if (!id || id <= 0 || !v || typeof v !== 'object') return;
      const resArr = Array.isArray(v.resources) && Array.isArray(v.resources[0]) ? v.resources[0] : [];
      const resPrefix = formatResourcesPrefix(resArr[0], resArr[1], resArr[2], resArr[3]);
      const rewardBody = normalizeCompact(String(v.rewards || '').replace(/➣/g, ' '));
      const reward = [resPrefix, rewardBody].filter(Boolean).join(' · ');
      const memo = normalizeCompact(v.memo || '');
      entries.push(
        finalizeEntry({
          api_no: id,
          code: v.code || '',
          name: v.name || '',
          desc: v.desc || '',
          memo,
          memo2: memo,
          reward,
          pre: [],
          source: 'kcanotify',
        })
      );
    });
    return entries;
  }

  function parseKc3Json(rawObjOrStr) {
    const obj = parseJsonSafe(rawObjOrStr);
    if (!obj || Array.isArray(obj)) throw new Error('unexpected_kc3_shape');
    const entries = [];
    Object.keys(obj).forEach((idKey) => {
      const id = Number(idKey);
      const v = obj[idKey];
      if (!id || id <= 0 || !v || typeof v !== 'object') return;
      const rawMemo = String(v.memo || '');
      let memo = rawMemo;
      let reward = '';
      const rwIdx = rawMemo.search(/➣?\s*奖励\s*[:：]/);
      if (rwIdx >= 0) {
        memo = rawMemo.slice(0, rwIdx);
        reward = rawMemo.slice(rwIdx).replace(/^➣?\s*奖励\s*[:：]\s*/, '').replace(/¶/g, ' ');
      }
      entries.push(
        finalizeEntry({
          api_no: id,
          code: '',
          name: v.name || '',
          desc: v.desc || '',
          memo: normalizeCompact(memo),
          memo2: normalizeCompact(memo),
          rawMemo: normalizeCompact(rawMemo),
          reward: normalizeCompact(reward),
          pre: [],
          source: 'kc3',
        })
      );
    });
    return entries;
  }

  function parseKcwikiLatestWikitext(wikitext, revisionTimestamp) {
    const { tables } = parseBalancedQuestTables(wikitext);
    const entries = [];
    const editingMap = new Map();
    const sectionOrderMap = new Map();
    let wikiOrderSeq = 0;

    tables.forEach((tbl) => {
      const p = tbl.params || {};
      const code = normalizeCompact(p['编号'] || '');
      const jpName = cleanWikiText(p['日文任务名字'] || '');
      const name = cleanWikiText(p['中文任务名字'] || '');
      const secTitle = tbl.heading ? tbl.heading.title : '';

      // 跳过编辑中占位空行
      if (!code && !jpName && !name) {
        const key = secTitle || '未命名分节';
        if (!editingMap.has(key)) {
          editingMap.set(key, {
            title: key,
            pendingCount: 0,
            isEditing: Boolean(tbl.heading && tbl.heading.isEditing),
          });
        }
        editingMap.get(key).pendingCount += 1;
        return;
      }

      if (!sectionOrderMap.has(secTitle)) {
        sectionOrderMap.set(secTitle, sectionOrderMap.size);
      }
      const sectionOrder = sectionOrderMap.get(secTitle);
      const wikiOrder = wikiOrderSeq;
      wikiOrderSeq += 1;

      const pre = [];
      ['前置', '前置2', '前置3', '前置4'].forEach((pk) => {
        const pv = normalizeCompact(p[pk] || '');
        if (!pv) return;
        pv.split(/[,，/、\s]+/).forEach((tok) => {
          const t = tok.trim();
          if (t && t !== '-' && t !== '无') pre.push(t);
        });
      });

      const resPrefix = formatResourcesPrefix(p['燃料'], p['弹药'], p['钢铁'], p['铝']);
      const rewardBody = cleanWikiText(p['奖励'] || '');
      const reward = [resPrefix, rewardBody].filter(Boolean).join(' · ');
      const desc = cleanWikiText(p['中文任务说明'] || p['日文任务说明'] || '');
      const memo = cleanWikiText(p['备注'] || '');

      entries.push(
        finalizeEntry({
          api_no: tbl.apiNo,
          code,
          name: name || jpName,
          jpName,
          desc,
          memo,
          memo2: memo,
          reward,
          pre,
          typeHint: p['type'] || '',
          sectionTitle: secTitle,
          sectionOrder,
          wikiOrder,
          inLatest: true,
          source: 'kcwiki_latest',
        })
      );
    });

    return {
      entries,
      editingSections: Array.from(editingMap.values()),
      revisionTimestamp: revisionTimestamp || null,
    };
  }

  function parseKcwikiApiResponse(rawObjOrStr) {
    const obj = parseJsonSafe(rawObjOrStr);
    const pages = obj && obj.query && obj.query.pages;
    let page = null;
    if (Array.isArray(pages)) {
      page = pages[0];
    } else if (pages && typeof pages === 'object') {
      const firstKey = Object.keys(pages)[0];
      page = firstKey ? pages[firstKey] : null;
    }
    const rev = page && Array.isArray(page.revisions) ? page.revisions[0] : null;
    const content =
      (rev && typeof rev.content === 'string' && rev.content) ||
      (rev && rev.slots && rev.slots.main && typeof rev.slots.main.content === 'string' && rev.slots.main.content) ||
      (rev && typeof rev['*'] === 'string' && rev['*']) ||
      '';
    if (!content) throw new Error('empty_kcwiki_content');
    return parseKcwikiLatestWikitext(content, (rev && rev.timestamp) || null);
  }

  // ==================== 只读 HTTPS 拉取（Node 优先，免 CORS） ====================

  function isBrowserOnlyEnv() {
    return typeof require === 'undefined' && typeof window !== 'undefined';
  }

  function httpGetTextSafe(url, timeoutMs, redirectsLeft) {
    const timeout = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : 12000;
    const left = typeof redirectsLeft === 'number' ? redirectsLeft : 3;
    if (!String(url || '').startsWith('https://')) {
      return Promise.reject(new Error('https_only'));
    }

    if (typeof require === 'function') {
      try {
        const https = require('https');
        if (https && typeof https.get === 'function') {
          return new Promise((resolve, reject) => {
            const req = https.get(
              url,
              {
                timeout,
                headers: {
                  'User-Agent': 'PoiSmartPlanner/1.7 (read-only quest sync)',
                  Accept: 'application/json, text/plain, */*',
                },
              },
              (res) => {
                const code = Number(res.statusCode || 0);
                if ([301, 302, 303, 307, 308].includes(code) && res.headers.location && left > 0) {
                  res.resume();
                  const nextUrl = res.headers.location.startsWith('http')
                    ? res.headers.location
                    : new URL(res.headers.location, url).toString();
                  if (!nextUrl.startsWith('https://')) {
                    reject(new Error('unsafe_redirect'));
                    return;
                  }
                  resolve(httpGetTextSafe(nextUrl, timeout, left - 1));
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
            req.on('timeout', () => req.destroy(new Error('timeout')));
            req.on('error', reject);
          });
        }
      } catch (_e) {
        // fallback to fetch
      }
    }

    if (typeof fetch === 'function') {
      const hasAbort = typeof AbortController === 'function';
      const ctrl = hasAbort ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
      return fetch(url, { method: 'GET', signal: ctrl ? ctrl.signal : undefined })
        .then((r) => {
          if (timer) clearTimeout(timer);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.text();
        })
        .catch((err) => {
          if (timer) clearTimeout(timer);
          throw err;
        });
    }

    return Promise.reject(new Error('network_unavailable'));
  }

  // ==================== 多源合并与状态持久化 ====================

  function createEmptySyncState() {
    return {
      version: SCHEMA_VERSION,
      syncedAt: 0,
      skippedBundledAt: 0,
      primarySource: null,
      primarySourceLabel: '',
      sources: [],
      catalogById: {},
      latestEntries: [],
      editingSections: [],
      warnings: [],
      stats: { total: 0, latest: 0, limited: 0, editingPending: 0 },
      addedFactoryKeys: [],
      pinnedSortieKeys: [],
    };
  }

  let cachedBundledSnapshot = null;
  function getBundledLatestSnapshot() {
    if (cachedBundledSnapshot) return cachedBundledSnapshot;
    const parsed = parseKcwikiLatestWikitext(BUNDLED_LATEST_WIKITEXT, BUNDLED_LATEST_TIMESTAMP);
    const catalogById = {};
    const latestEntries = [];
    parsed.entries.forEach((e) => {
      const tagged = { ...e, inLatest: true, sources: ['kcwiki_latest', 'bundled_snapshot'] };
      latestEntries.push(tagged);
      if (tagged.api_no) catalogById[tagged.api_no] = tagged;
    });
    const limitedCount = latestEntries.filter((e) => e.isLimitedTime).length;
    cachedBundledSnapshot = {
      syncedAt: BUNDLED_LATEST_SYNCED_AT,
      revisionTimestamp: BUNDLED_LATEST_TIMESTAMP,
      catalogById,
      latestEntries,
      editingSections: parsed.editingSections || [],
      stats: {
        total: latestEntries.length,
        latest: latestEntries.length,
        limited: limitedCount,
        editingPending: 0,
      },
    };
    return cachedBundledSnapshot;
  }

  function hydrateSyncState(raw) {
    const base = createEmptySyncState();
    const bundled = getBundledLatestSnapshot();
    const rawVersion = raw && typeof raw === 'object' ? Number(raw.version || 1) : 0;
    const rawCatalog = {};
    if (raw && raw.catalogById && typeof raw.catalogById === 'object') {
      Object.keys(raw.catalogById).forEach((k) => {
        if (raw.catalogById[k]) rawCatalog[k] = enrichEntryMeta(raw.catalogById[k]);
      });
    }
    const normalized =
      raw && typeof raw === 'object'
        ? {
            ...base,
            version: SCHEMA_VERSION,
            syncedAt: Number(raw.syncedAt) || 0,
            skippedBundledAt: Number(raw.skippedBundledAt) || 0,
            primarySource: raw.primarySource || null,
            primarySourceLabel: String(raw.primarySourceLabel || ''),
            sources: Array.isArray(raw.sources) ? raw.sources : [],
            catalogById: rawCatalog,
            latestEntries: Array.isArray(raw.latestEntries) ? raw.latestEntries.map(enrichEntryMeta) : [],
            editingSections: Array.isArray(raw.editingSections) ? raw.editingSections.slice() : [],
            warnings: Array.isArray(raw.warnings) ? raw.warnings.slice() : [],
            stats: raw.stats && typeof raw.stats === 'object' ? { ...base.stats, ...raw.stats } : { ...base.stats },
            addedFactoryKeys: Array.isArray(raw.addedFactoryKeys) ? Array.from(new Set(raw.addedFactoryKeys)) : [],
            pinnedSortieKeys: Array.isArray(raw.pinnedSortieKeys) ? Array.from(new Set(raw.pinnedSortieKeys)) : [],
          }
        : base;

    // 若尚未同步过或本地缓存早于内置最新快照（且非用户手动清空该快照），自动合入内置最新任务快照
    if (normalized.syncedAt < bundled.syncedAt && normalized.skippedBundledAt !== bundled.syncedAt) {
      const mergedCatalog = { ...normalized.catalogById };
      Object.keys(bundled.catalogById).forEach((idKey) => {
        const be = bundled.catalogById[idKey];
        mergedCatalog[idKey] = mergedCatalog[idKey] ? mergeTwoEntries(mergedCatalog[idKey], be) : { ...be };
        mergedCatalog[idKey].inLatest = true;
      });
      const unkeyed = bundled.latestEntries.filter((e) => !e.api_no);
      const allCount = Object.keys(mergedCatalog).length + unkeyed.length;
      const limitedCount = [...Object.values(mergedCatalog), ...unkeyed].filter((e) => e.isLimitedTime).length;
      const prevSources = normalized.sources.filter((s) => s && s.id !== 'kcwiki_latest');
      return {
        ...normalized,
        version: SCHEMA_VERSION,
        syncedAt: bundled.syncedAt,
        primarySource: normalized.primarySource || 'bundled_latest',
        primarySourceLabel: normalized.primarySourceLabel
          ? `${normalized.primarySourceLabel} + 内置最新(12-25)`
          : '内置最新快照 (2026-12-25)',
        sources: [
          ...prevSources,
          {
            id: 'kcwiki_latest',
            label: `${SOURCES.kcwiki_latest.label}(内置快照)`,
            ok: true,
            count: bundled.latestEntries.length,
            revisionTimestamp: bundled.revisionTimestamp,
          },
        ],
        catalogById: mergedCatalog,
        latestEntries: bundled.latestEntries.map((e) => (e.api_no && mergedCatalog[e.api_no] ? mergedCatalog[e.api_no] : { ...e })),
        editingSections: bundled.editingSections,
        stats: {
          total: allCount,
          latest: bundled.latestEntries.length,
          limited: limitedCount,
          editingPending: 0,
        },
      };
    }

    // 升级旧版 v1 缓存：补齐最新条目的 wikiOrder / sectionOrder / 截止日期，确保用户免重拉即恢复正确顺序
    if (raw && rawVersion < SCHEMA_VERSION && normalized.syncedAt > 0) {
      const bundledById = bundled.catalogById || {};
      const bundledByCode = {};
      bundled.latestEntries.forEach((be) => {
        if (be.code) bundledByCode[be.code.toUpperCase()] = be;
      });
      const upgradeEntry = (e) => {
        const hit =
          (e.api_no && bundledById[e.api_no]) ||
          (e.code && bundledByCode[String(e.code).trim().toUpperCase()]) ||
          null;
        if (!hit) return enrichEntryMeta(e);
        return enrichEntryMeta({
          ...e,
          sectionTitle: e.sectionTitle || hit.sectionTitle,
          sectionOrder: typeof e.sectionOrder === 'number' ? e.sectionOrder : hit.sectionOrder,
          wikiOrder: typeof e.wikiOrder === 'number' ? e.wikiOrder : hit.wikiOrder,
          dateRangeText: e.dateRangeText || hit.dateRangeText,
          endDate: e.endDate || hit.endDate,
          sectionDate: e.sectionDate || hit.sectionDate,
          cleanSectionTitle: e.cleanSectionTitle || hit.cleanSectionTitle,
        });
      };
      const upgradedCatalog = {};
      Object.keys(normalized.catalogById).forEach((k) => {
        upgradedCatalog[k] = upgradeEntry(normalized.catalogById[k]);
      });
      return {
        ...normalized,
        version: SCHEMA_VERSION,
        catalogById: upgradedCatalog,
        latestEntries: normalized.latestEntries.map(upgradeEntry),
      };
    }

    return normalized;
  }

  function compactSyncStateForStorage(state) {
    const s = hydrateSyncState(state);
    const keepKeys = new Set([...s.addedFactoryKeys, ...s.pinnedSortieKeys]);
    const latestIds = new Set(s.latestEntries.map((e) => e.api_no).filter(Boolean));
    const known = buildKnownQuestIndex();
    const slimCatalog = {};
    Object.keys(s.catalogById).forEach((k) => {
      const e = s.catalogById[k];
      if (!e) return;
      const isKeep = keepKeys.has(e.key) || latestIds.has(e.api_no) || e.isLimitedTime || !known.byId.has(Number(e.api_no));
      if (!isKeep) return;
      slimCatalog[k] = {
        ...e,
        memo: e.memo ? e.memo.slice(0, 260) : '',
        reward: e.reward ? e.reward.slice(0, 220) : '',
      };
    });
    return {
      ...s,
      catalogById: slimCatalog,
    };
  }

  function mergeTwoEntries(base, overlay) {
    if (!base) return enrichEntryMeta({ ...overlay });
    if (!overlay) return enrichEntryMeta({ ...base });
    const mergedSectionTitle = overlay.sectionTitle || base.sectionTitle || '';
    const secMeta = parseSectionMeta(mergedSectionTitle);
    const pickNum = (a, b) => (typeof a === 'number' ? a : typeof b === 'number' ? b : null);
    return {
      ...base,
      api_no: overlay.api_no || base.api_no,
      code: overlay.code || base.code,
      name: overlay.name || base.name,
      jpName: overlay.jpName || base.jpName,
      desc: overlay.desc || base.desc,
      memo: overlay.memo || base.memo,
      reward: overlay.reward || base.reward,
      pre: overlay.pre && overlay.pre.length > 0 ? overlay.pre : base.pre || [],
      category: overlay.category && overlay.category !== 'unknown' ? overlay.category : base.category,
      period: overlay.period && overlay.period !== 'once' ? overlay.period : base.period,
      isLimitedTime: Boolean(base.isLimitedTime || overlay.isLimitedTime),
      maps: overlay.maps && overlay.maps.length > 0 ? overlay.maps : base.maps || [],
      scraps: overlay.scraps && overlay.scraps.length > 0 ? overlay.scraps : base.scraps || [],
      resources: overlay.resources && overlay.resources.length > 0 ? overlay.resources : base.resources || [],
      hasPrepare: Boolean(base.hasPrepare || overlay.hasPrepare),
      isConversion: Boolean(base.isConversion || overlay.isConversion),
      inLatest: Boolean(base.inLatest || overlay.inLatest),
      sectionTitle: mergedSectionTitle,
      cleanSectionTitle: overlay.cleanSectionTitle || base.cleanSectionTitle || secMeta.cleanSectionTitle,
      dateRangeText: overlay.dateRangeText || base.dateRangeText || secMeta.dateRangeText,
      endDate: overlay.endDate || base.endDate || secMeta.endDate,
      sectionDate: Number(overlay.sectionDate || 0) || Number(base.sectionDate || 0) || secMeta.sectionDate,
      sectionOrder: pickNum(overlay.sectionOrder, base.sectionOrder),
      wikiOrder: pickNum(overlay.wikiOrder, base.wikiOrder),
      sources: Array.from(new Set([...(base.sources || []), ...(overlay.sources || [])])),
      key: makeEntryKey({
        api_no: overlay.api_no || base.api_no,
        code: overlay.code || base.code,
        jpName: overlay.jpName || base.jpName,
        name: overlay.name || base.name,
      }),
    };
  }

  function syncOnlineQuests(options) {
    const opts = options || {};
    const fetcher = typeof opts.fetcher === 'function' ? opts.fetcher : (u) => httpGetTextSafe(u, opts.timeoutMs || 12000, 3);
    const prev = hydrateSyncState(opts.prevState);
    const browserOnly = typeof opts.isBrowserOnly === 'boolean' ? opts.isBrowserOnly : isBrowserOnlyEnv();
    const sourceReports = [];
    const warnings = [];

    const runPrimaryChain = () =>
      Promise.all([
        fetcher(SOURCES.kcquests_main.url)
          .then((txt) => {
            const entries = parseKcQuestsJson(txt, false);
            sourceReports.push({ id: 'kcquests_main', label: SOURCES.kcquests_main.label, ok: true, count: entries.length });
            return entries;
          })
          .catch((err) => {
            sourceReports.push({ id: 'kcquests_main', label: SOURCES.kcquests_main.label, ok: false, error: err && err.message ? err.message : 'failed' });
            return null;
          }),
        fetcher(SOURCES.kcquests_new.url)
          .then((txt) => {
            const entries = parseKcQuestsJson(txt, true);
            sourceReports.push({ id: 'kcquests_new', label: SOURCES.kcquests_new.label, ok: true, count: entries.length });
            return entries;
          })
          .catch((err) => {
            sourceReports.push({ id: 'kcquests_new', label: SOURCES.kcquests_new.label, ok: false, error: err && err.message ? err.message : 'failed' });
            return null;
          }),
      ]).then(([mainEntries, newEntries]) => {
        if (mainEntries) {
          return { primaryId: 'kcquests_main', primaryLabel: SOURCES.kcquests_main.label, mainEntries, newEntries: newEntries || [] };
        }
        // 主源不可达：依次降级至 kcanotify -> KC3Kai
        return fetcher(SOURCES.kcanotify.url)
          .then((txt) => {
            const entries = parseKcanotifyJson(txt);
            sourceReports.push({ id: 'kcanotify', label: SOURCES.kcanotify.label, ok: true, count: entries.length });
            warnings.push('主源 kcQuests 不可达，已自动降级至 kcanotify-gamedata。');
            return { primaryId: 'kcanotify', primaryLabel: SOURCES.kcanotify.label, mainEntries: entries, newEntries: newEntries || [] };
          })
          .catch((err) => {
            sourceReports.push({ id: 'kcanotify', label: SOURCES.kcanotify.label, ok: false, error: err && err.message ? err.message : 'failed' });
            return fetcher(SOURCES.kc3.url)
              .then((txt2) => {
                const entries2 = parseKc3Json(txt2);
                sourceReports.push({ id: 'kc3', label: SOURCES.kc3.label, ok: true, count: entries2.length });
                warnings.push('kcQuests 与 kcanotify 不可达，已自动降级至 KC3Kai 汉化库。');
                return { primaryId: 'kc3', primaryLabel: SOURCES.kc3.label, mainEntries: entries2, newEntries: newEntries || [] };
              })
              .catch((err2) => {
                sourceReports.push({ id: 'kc3', label: SOURCES.kc3.label, ok: false, error: err2 && err2.message ? err2.message : 'failed' });
                return { primaryId: null, primaryLabel: '', mainEntries: null, newEntries: newEntries || [] };
              });
          });
      });

    const runKcwikiLatest = () =>
      fetcher(SOURCES.kcwiki_latest.url)
        .then((txt) => {
          const parsed = parseKcwikiApiResponse(txt);
          sourceReports.push({
            id: 'kcwiki_latest',
            label: SOURCES.kcwiki_latest.label,
            ok: true,
            count: parsed.entries.length,
            revisionTimestamp: parsed.revisionTimestamp,
          });
          return parsed;
        })
        .catch((err) => {
          const msg = err && err.message ? err.message : 'failed';
          sourceReports.push({ id: 'kcwiki_latest', label: SOURCES.kcwiki_latest.label, ok: false, error: msg });
          if (browserOnly) {
            warnings.push('舰娘百科「最新任务」在纯离线浏览器中因站点重复 CORS 头被拦截（在 Poi 插件内可直连）。');
          } else {
            warnings.push(`舰娘百科「最新任务」拉取失败（${msg}），本次仅使用 JSON 任务库。`);
          }
          return null;
        });

    return Promise.all([runPrimaryChain(), runKcwikiLatest()]).then(([primaryPack, wikiPack]) => {
      const hasAnySuccess = Boolean(
        (primaryPack && primaryPack.mainEntries && primaryPack.mainEntries.length > 0) ||
          (primaryPack && primaryPack.newEntries && primaryPack.newEntries.length > 0) ||
          (wikiPack && (wikiPack.entries.length > 0 || wikiPack.editingSections.length > 0))
      );

      if (!hasAnySuccess) {
        return {
          ok: false,
          error: '全部在线任务源均拉取失败，请检查网络或代理设置后重试。',
          sources: sourceReports,
          warnings,
          state: prev,
        };
      }

      const catalogById = {};
      const codeToId = {};
      const titleToId = {};

      const indexEntry = (e) => {
        if (!e || !e.api_no) return;
        catalogById[e.api_no] = e;
        if (e.code) codeToId[e.code.toUpperCase()] = e.api_no;
        if (e.jpName) titleToId[normalizeTitle(e.jpName)] = e.api_no;
        if (e.name) titleToId[normalizeTitle(e.name)] = e.api_no;
      };

      ((primaryPack && primaryPack.mainEntries) || []).forEach(indexEntry);
      ((primaryPack && primaryPack.newEntries) || []).forEach((ne) => {
        const merged = mergeTwoEntries(catalogById[ne.api_no], ne);
        indexEntry(merged);
      });

      const unkeyedLatest = [];
      const wikiOrderedKeys = [];
      ((wikiPack && wikiPack.entries) || []).forEach((we) => {
        let targetId = we.api_no;
        if (!targetId && we.code && codeToId[we.code.toUpperCase()]) {
          targetId = codeToId[we.code.toUpperCase()];
        }
        if (!targetId && we.jpName && titleToId[normalizeTitle(we.jpName)]) {
          targetId = titleToId[normalizeTitle(we.jpName)];
        }
        if (!targetId && we.name && titleToId[normalizeTitle(we.name)]) {
          targetId = titleToId[normalizeTitle(we.name)];
        }
        if (targetId) {
          // 保留 kcQuests 的结构化清洗 desc/memo，同时补入百科日文名、分节、顺序、截止日期与 inLatest
          const base = catalogById[targetId];
          const merged = base ? mergeTwoEntries(we, base) : { ...we, api_no: targetId };
          merged.inLatest = true;
          merged.jpName = we.jpName || merged.jpName;
          merged.sectionTitle = we.sectionTitle || merged.sectionTitle;
          merged.cleanSectionTitle = we.cleanSectionTitle || merged.cleanSectionTitle;
          merged.dateRangeText = we.dateRangeText || merged.dateRangeText;
          merged.endDate = we.endDate || merged.endDate;
          merged.sectionDate = we.sectionDate || merged.sectionDate;
          merged.sectionOrder = typeof we.sectionOrder === 'number' ? we.sectionOrder : merged.sectionOrder;
          merged.wikiOrder = typeof we.wikiOrder === 'number' ? we.wikiOrder : merged.wikiOrder;
          merged.isLimitedTime = Boolean(we.isLimitedTime || merged.isLimitedTime);
          if (base && we.reward && /[油弹钢铝]\d/.test(we.reward) && !/[油弹钢铝]\d/.test(merged.reward || '')) {
            merged.reward = we.reward;
          }
          merged.sources = Array.from(new Set([...(merged.sources || []), ...(we.sources || [])]));
          merged.key = makeEntryKey(merged);
          indexEntry(merged);
          wikiOrderedKeys.push(merged.key);
        } else {
          unkeyedLatest.push(we);
          wikiOrderedKeys.push(we.key);
        }
      });

      // 如果 3 个 GitHub 源全挂但舰娘百科成功，标注主源为舰娘百科
      let primaryId = primaryPack && primaryPack.primaryId;
      let primaryLabel = primaryPack && primaryPack.primaryLabel;
      if (!primaryId && primaryPack && primaryPack.newEntries && primaryPack.newEntries.length > 0) {
        primaryId = 'kcquests_new';
        primaryLabel = SOURCES.kcquests_new.label;
      }
      if (!primaryId && wikiPack) {
        primaryId = 'kcwiki_latest';
        primaryLabel = SOURCES.kcwiki_latest.label;
        warnings.push('GitHub 任务库均不可达，已仅同步国内直连的舰娘百科「最新任务」。');
      }

      // 优先保持舰娘百科「任务/最新任务」的分节与任务链原序，再追加仅在 kcquests_new 中出现的条目
      const latestByKey = new Map();
      const catalogByKey = {};
      Object.values(catalogById).forEach((e) => {
        catalogByKey[e.key] = e;
      });
      unkeyedLatest.forEach((e) => {
        catalogByKey[e.key] = e;
      });
      wikiOrderedKeys.forEach((k) => {
        if (catalogByKey[k]) latestByKey.set(k, catalogByKey[k]);
      });
      Object.values(catalogById).forEach((e) => {
        if (e.inLatest && !latestByKey.has(e.key)) latestByKey.set(e.key, e);
      });
      unkeyedLatest.forEach((e) => {
        if (!latestByKey.has(e.key)) latestByKey.set(e.key, e);
      });
      const latestEntries = Array.from(latestByKey.values());

      const editingSections = (wikiPack && wikiPack.editingSections) || [];
      const allValues = [...Object.values(catalogById), ...unkeyedLatest];
      const limitedCount = allValues.filter((e) => e.isLimitedTime).length;
      const editingPending = editingSections.reduce((s, sec) => s + (sec.pendingCount || 0), 0);

      const nextState = {
        version: SCHEMA_VERSION,
        syncedAt: Date.now(),
        skippedBundledAt: 0,
        primarySource: primaryId,
        primarySourceLabel: primaryLabel,
        sources: sourceReports,
        catalogById,
        latestEntries,
        editingSections,
        warnings,
        stats: {
          total: allValues.length,
          latest: latestEntries.length,
          limited: limitedCount,
          editingPending,
        },
        addedFactoryKeys: prev.addedFactoryKeys,
        pinnedSortieKeys: prev.pinnedSortieKeys,
      };

      return {
        ok: true,
        state: nextState,
        sources: sourceReports,
        warnings,
      };
    });
  }

  // ==================== 内置库索引、未收录雷达与统筹联动 ====================

  let cachedKnownIndex = null;
  function buildKnownQuestIndex() {
    if (cachedKnownIndex) return cachedKnownIndex;
    const byId = new Set();
    const byCode = new Set();
    const byJp = new Set();
    const factoryIds = new Set();
    const factoryJp = new Set();
    const plannerIds = new Set();

    const add = (id, code, jp) => {
      if (Number(id) > 0) byId.add(Number(id));
      if (code) byCode.add(String(code).trim().toUpperCase());
      if (jp) {
        const n = normalizeTitle(jp);
        if (n) byJp.add(n);
      }
    };

    ((QuestDB && QuestDB.QUESTS) || []).forEach((q) => {
      add(q.api_no, q.code, q.jpName);
      if (Number(q.api_no) > 0) plannerIds.add(Number(q.api_no));
    });
    ((Factory && Factory.SCRAP_QUESTS) || []).forEach((q) => {
      add(q.api_no, q.code, q.jpName);
      if (Number(q.api_no) > 0) factoryIds.add(Number(q.api_no));
      if (q.jpName) factoryJp.add(normalizeTitle(q.jpName));
    });
    ((HighValueQuests && HighValueQuests.HIGH_VALUE_QUESTS) || []).forEach((q) => {
      add(q.api_no, q.code, q.jpName);
    });

    cachedKnownIndex = { byId, byCode, byJp, factoryIds, factoryJp, plannerIds };
    return cachedKnownIndex;
  }

  function isInBuiltinCatalog(entry, known) {
    const k = known || buildKnownQuestIndex();
    if (!entry) return false;
    if (Number(entry.api_no) > 0 && k.byId.has(Number(entry.api_no))) return true;
    if (entry.code && k.byCode.has(String(entry.code).trim().toUpperCase())) return true;
    if (entry.jpName && k.byJp.has(normalizeTitle(entry.jpName))) return true;
    return false;
  }

  function isInBuiltinFactory(entry, known) {
    const k = known || buildKnownQuestIndex();
    if (!entry) return false;
    if (Number(entry.api_no) > 0 && k.factoryIds.has(Number(entry.api_no))) return true;
    if (entry.jpName && k.factoryJp.has(normalizeTitle(entry.jpName))) return true;
    return false;
  }

  function collectLiveQuestMap(rawQuests, observedQuests) {
    const map = {};
    const activeQuests = (rawQuests && rawQuests.activeQuests) || {};
    const observed = observedQuests || {};

    const put = (qObj) => {
      if (!qObj || typeof qObj !== 'object') return;
      const id = Number(qObj.api_no);
      if (!id || id <= 0) return;
      const st = Number(qObj.api_state);
      let status = 'unknown';
      if (qObj._claimed === true || st === 3) status = 'completed';
      else if (st === 2) status = 'active';
      else if (st === 1) status = 'unlocked';
      const prev = map[id];
      const progressText =
        Number(qObj.api_progress_flag) === 2 ? '80%+' : Number(qObj.api_progress_flag) === 1 ? '50%+' : '';
      map[id] = {
        api_no: id,
        api_title: qObj.api_title || (prev && prev.api_title) || '',
        api_detail: qObj.api_detail || (prev && prev.api_detail) || '',
        api_category: qObj.api_category || (prev && prev.api_category) || 0,
        status: status !== 'unknown' ? status : (prev && prev.status) || 'unknown',
        claimed: Boolean(qObj._claimed || (prev && prev.claimed)),
        progressText: progressText || (prev && prev.progressText) || '',
      };
    };

    Object.keys(activeQuests).forEach((qid) => {
      const a = activeQuests[qid];
      if (a && a.detail) put(a.detail);
    });
    Object.keys(observed).forEach((qid) => put(observed[qid]));
    return map;
  }

  function findSyncedEntryForLive(liveItem, syncState) {
    if (!liveItem || !syncState) return null;
    const byId = syncState.catalogById || {};
    if (liveItem.api_no && byId[liveItem.api_no]) return byId[liveItem.api_no];
    if (liveItem.api_title) {
      const norm = normalizeTitle(liveItem.api_title);
      if (norm) {
        const latest = syncState.latestEntries || [];
        for (let i = 0; i < latest.length; i++) {
          const e = latest[i];
          if ((e.jpName && normalizeTitle(e.jpName) === norm) || (e.name && normalizeTitle(e.name) === norm)) {
            return e;
          }
        }
        const vals = Object.values(byId);
        for (let i = 0; i < vals.length; i++) {
          const e = vals[i];
          if (e.jpName && normalizeTitle(e.jpName) === norm) return e;
        }
      }
    }
    return null;
  }

  function detectUncatalogedLiveQuests(rawQuests, observedQuests, syncState) {
    const known = buildKnownQuestIndex();
    const state = hydrateSyncState(syncState);
    const liveMap = collectLiveQuestMap(rawQuests, observedQuests);
    const out = [];

    Object.values(liveMap).forEach((lv) => {
      if (lv.claimed) return;
      if (known.byId.has(lv.api_no)) return;
      if (lv.api_title && known.byJp.has(normalizeTitle(lv.api_title))) return;
      if (!lv.api_title && !state.catalogById[lv.api_no]) return;

      const synced = findSyncedEntryForLive(lv, state);
      if (synced) {
        out.push({
          ...synced,
          api_no: synced.api_no || lv.api_no,
          jpName: synced.jpName || lv.api_title,
          liveStatus: lv.status,
          progressText: lv.progressText,
          isUncataloged: true,
          matched: true,
        });
      } else {
        const cat = inferCategoryFromApiType(lv.api_category);
        const maps = extractMapCodes(lv.api_detail, '', '', cat);
        const scrapInfo = extractScrapRequirements(lv.api_detail, '', '', cat);
        out.push({
          key: `id_${lv.api_no}`,
          api_no: lv.api_no,
          code: '',
          name: lv.api_title || `未收录任务 #${lv.api_no}`,
          jpName: lv.api_title || '',
          desc: normalizeCompact(lv.api_detail || ''),
          memo: '',
          reward: '',
          pre: [],
          category: cat,
          period: 'once',
          isLimitedTime: /期間限定|秋刀魚|クリスマス|Xmas|節分|菱餅|梅雨|南瓜|新春/i.test(lv.api_title || ''),
          maps,
          scraps: scrapInfo.scraps,
          resources: scrapInfo.resources,
          hasPrepare: scrapInfo.hasPrepare,
          isConversion: scrapInfo.isConversion,
          inLatest: false,
          sectionTitle: '',
          sources: ['questlist'],
          liveStatus: lv.status,
          progressText: lv.progressText,
          isUncataloged: true,
          matched: false,
        });
      }
    });

    out.sort((a, b) => {
      if (a.isLimitedTime !== b.isLimitedTime) return a.isLimitedTime ? -1 : 1;
      const rank = (s) => (s === 'active' ? 0 : s === 'unlocked' ? 1 : 2);
      const ra = rank(a.liveStatus);
      const rb = rank(b.liveStatus);
      if (ra !== rb) return ra - rb;
      return compareByNaturalOrder(a, b);
    });
    return out;
  }

  function toFactoryScrapQuest(entry) {
    if (!entry || !Array.isArray(entry.scraps) || entry.scraps.length === 0) return null;
    const validPeriods = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'];
    const period = entry.isLimitedTime
      ? 'limited'
      : validPeriods.includes(entry.period)
      ? entry.period
      : 'once';
    return {
      id: `sync_${entry.key}`,
      syncKey: entry.key,
      api_no: entry.api_no || null,
      code: entry.code || (entry.api_no ? `#${entry.api_no}` : '同步'),
      period,
      name: entry.code ? `${entry.name}` : entry.name,
      jpName: entry.jpName || entry.name,
      isConversion: Boolean(entry.isConversion),
      hasPrepare: Boolean(entry.hasPrepare),
      secretaryGroup: 'any',
      secretaryLabel: entry.isConversion ? '请对照原任务说明核对秘书舰及装备槽位' : '',
      scraps: entry.scraps.map((s) => ({ ...s })),
      prepare: [],
      resources: Array.isArray(entry.resources) ? entry.resources.map((r) => ({ ...r })) : [],
      reward: entry.reward || '（见原任务说明）',
      note: `[在线同步解析·待核对] ${entry.desc || ''}${entry.memo ? ' ｜ ' + entry.memo : ''}`,
      isSynced: true,
      isLimitedTime: Boolean(entry.isLimitedTime),
      dateRangeText: entry.dateRangeText || '',
      endDate: entry.endDate || null,
      expiryInfo: entry.expiryInfo || null,
      needsVerify: true,
    };
  }

  function buildGroupedSyncSections(entries, nowMs) {
    const groupsMap = new Map();

    const getGroupKeyAndMeta = (e) => {
      if (e.isLimitedTime) {
        const cleanTitle = e.cleanSectionTitle || parseSectionMeta(e.sectionTitle || '').cleanSectionTitle;
        if (cleanTitle) {
          return {
            id: `lim_sec:${cleanTitle}`,
            kind: 'limited',
            title: cleanTitle,
            dateRangeText: e.dateRangeText || '',
            endDate: e.endDate || null,
            sectionDate: Number(e.sectionDate || 0),
            sectionOrder: typeof e.sectionOrder === 'number' ? e.sectionOrder : 999,
            ym: parseCodeSortKey(e.code).ym || 0,
            hasInLatest: Boolean(e.inLatest),
          };
        }
        const kc = parseCodeSortKey(e.code);
        if (kc.hasYm) {
          const yy = Math.floor(kc.ym / 100);
          const mm = kc.ym % 100;
          return {
            id: `lim_ym:${kc.ym}`,
            kind: 'limited',
            title: `20${pad2(yy)}年${mm}月限时任务`,
            dateRangeText: '',
            endDate: null,
            sectionDate: (2000 + yy) * 10000 + mm * 100,
            sectionOrder: 999,
            ym: kc.ym,
            hasInLatest: Boolean(e.inLatest),
          };
        }
        return {
          id: 'lim_other',
          kind: 'limited',
          title: '其他期间限定 / 季节任务',
          dateRangeText: e.dateRangeText || '',
          endDate: e.endDate || null,
          sectionDate: Number(e.sectionDate || 0),
          sectionOrder: 999,
          ym: 0,
          hasInLatest: Boolean(e.inLatest),
        };
      }

      const cleanTitle = e.cleanSectionTitle || parseSectionMeta(e.sectionTitle || '').cleanSectionTitle;
      if (cleanTitle) {
        return {
          id: `perm_sec:${cleanTitle}`,
          kind: 'permanent',
          title: cleanTitle,
          dateRangeText: e.dateRangeText || '',
          endDate: null,
          sectionDate: Number(e.sectionDate || 0),
          sectionOrder: typeof e.sectionOrder === 'number' ? e.sectionOrder : 999,
          ym: 0,
          hasInLatest: Boolean(e.inLatest),
        };
      }
      if (e.isUncataloged) {
        return {
          id: 'live_uncataloged',
          kind: 'live',
          title: '游戏内新发现（内置库未收录）',
          dateRangeText: '',
          endDate: null,
          sectionDate: 0,
          sectionOrder: 500,
          ym: 0,
          hasInLatest: false,
        };
      }
      if (e.inLatest) {
        return {
          id: 'perm_latest_other',
          kind: 'permanent',
          title: '近期常驻新任务',
          dateRangeText: '',
          endDate: null,
          sectionDate: 0,
          sectionOrder: 800,
          ym: 0,
          hasInLatest: true,
        };
      }
      return {
        id: 'pinned_other',
        kind: 'pinned',
        title: '已加入统筹的其他任务',
        dateRangeText: '',
        endDate: null,
        sectionDate: 0,
        sectionOrder: 950,
        ym: 0,
        hasInLatest: false,
      };
    };

    (entries || []).forEach((e) => {
      const meta = getGroupKeyAndMeta(e);
      if (!groupsMap.has(meta.id)) {
        groupsMap.set(meta.id, { ...meta, items: [] });
      }
      const g = groupsMap.get(meta.id);
      g.items.push(e);
      if (e.inLatest) g.hasInLatest = true;
      if (typeof e.sectionOrder === 'number' && e.sectionOrder < g.sectionOrder) g.sectionOrder = e.sectionOrder;
      if (Number(e.sectionDate || 0) > g.sectionDate) g.sectionDate = Number(e.sectionDate || 0);
      if (!g.dateRangeText && e.dateRangeText) g.dateRangeText = e.dateRangeText;
      if (!g.endDate && e.endDate) g.endDate = e.endDate;
    });

    const kindRank = { limited: 0, live: 1, permanent: 2, pinned: 3 };
    const groups = Array.from(groupsMap.values()).map((g) => {
      const orderedItems = orderByPrerequisiteChain(g.items);
      const expiryInfo = g.kind === 'limited' ? computeExpiryInfo(g.endDate, g.dateRangeText, true, nowMs) : null;
      return {
        ...g,
        items: orderedItems,
        expiryInfo,
        hasChain: orderedItems.some((it) => it.chainTotal >= 2),
      };
    });

    groups.sort((a, b) => {
      const ka = kindRank[a.kind] !== undefined ? kindRank[a.kind] : 9;
      const kb = kindRank[b.kind] !== undefined ? kindRank[b.kind] : 9;
      if (ka !== kb) return ka - kb;
      if (a.hasInLatest !== b.hasInLatest) return a.hasInLatest ? -1 : 1;
      if (a.sectionOrder !== b.sectionOrder) return a.sectionOrder - b.sectionOrder;
      if (a.sectionDate !== b.sectionDate) return b.sectionDate - a.sectionDate;
      if (a.ym !== b.ym) return b.ym - a.ym;
      return String(a.title).localeCompare(String(b.title));
    });

    return groups;
  }

  function buildSyncedCatalogView(syncState, rawQuests, observedQuests, nowMsOverride) {
    const nowMs = nowMsOverride || Date.now();
    const state = hydrateSyncState(syncState);
    const known = buildKnownQuestIndex();
    const liveMap = collectLiveQuestMap(rawQuests, observedQuests);
    const liveByJp = {};
    Object.values(liveMap).forEach((lv) => {
      if (lv.api_title) liveByJp[normalizeTitle(lv.api_title)] = lv;
    });

    const addedFactorySet = new Set(state.addedFactoryKeys);
    const pinnedSortieSet = new Set(state.pinnedSortieKeys);

    const decorate = (rawEntry) => {
      const entry = enrichEntryMeta(rawEntry);
      let live = entry.api_no ? liveMap[entry.api_no] : null;
      if (!live && entry.jpName) live = liveByJp[normalizeTitle(entry.jpName)] || null;
      const inBuiltin = isInBuiltinCatalog(entry, known);
      const inBuiltinFac = isInBuiltinFactory(entry, known);
      const expiryInfo = computeExpiryInfo(entry.endDate, entry.dateRangeText, entry.isLimitedTime, nowMs);
      return {
        ...entry,
        api_no: entry.api_no || (live && live.api_no) || null,
        jpName: entry.jpName || (live && live.api_title) || '',
        liveStatus: live ? live.status : entry.liveStatus || 'unknown',
        claimed: Boolean(live && live.claimed),
        progressText: (live && live.progressText) || entry.progressText || '',
        expiryInfo,
        isBuiltin: inBuiltin,
        inBuiltinFactory: inBuiltinFac,
        inPlannerBuiltin: Boolean(entry.api_no && known.plannerIds.has(Number(entry.api_no))),
        canAddFactory: Array.isArray(entry.scraps) && entry.scraps.length > 0 && !inBuiltinFac,
        addedToFactory: addedFactorySet.has(entry.key),
        canPinSortie:
          ((Array.isArray(entry.maps) && entry.maps.length > 0) || entry.category === 'exercise') &&
          !(entry.api_no && known.plannerIds.has(Number(entry.api_no))),
        pinnedToSortie: pinnedSortieSet.has(entry.key),
        isUncataloged: Boolean(live && !live.claimed && !inBuiltin),
        matched: entry.matched !== false,
      };
    };

    const uncatalogedLive = detectUncatalogedLiveQuests(rawQuests, observedQuests, state).map(decorate);
    const mergedMap = new Map();

    // 优先录入 latestEntries（保持百科原序），再补全 catalogById 与 uncatalogedLive
    (state.latestEntries || []).forEach((e) => {
      const dec = decorate(e);
      mergedMap.set(dec.key, dec);
    });
    Object.values(state.catalogById).forEach((e) => {
      const dec = decorate(e);
      if (!mergedMap.has(dec.key)) mergedMap.set(dec.key, dec);
    });
    uncatalogedLive.forEach((e) => {
      if (!mergedMap.has(e.key)) mergedMap.set(e.key, e);
    });

    const allEntries = Array.from(mergedMap.values());

    // 1. 构建按「限时分节置顶 → 游戏内未收录 → 常驻新更新分节（新日期在前）」分组、组内严格按前置链正序的视图
    const latestPool = allEntries.filter((e) => e.inLatest);
    const latestSections = buildGroupedSyncSections(latestPool, nowMs);
    const latestQuests = latestSections.reduce((acc, g) => acc.concat(g.items), []);

    const limitedPool = allEntries.filter((e) => e.isLimitedTime);
    const limitedSections = buildGroupedSyncSections(limitedPool, nowMs);
    const limitedQuests = limitedSections.reduce((acc, g) => acc.concat(g.items), []);

    const smartMap = new Map();
    [...latestPool, ...uncatalogedLive, ...allEntries.filter((e) => e.addedToFactory || e.pinnedToSortie)].forEach((e) => {
      smartMap.set(e.key, e);
    });
    const smartSections = buildGroupedSyncSections(Array.from(smartMap.values()), nowMs);
    const smartQuests = smartSections.reduce((acc, g) => acc.concat(g.items), []);

    // 全量库：最新/限时/未收录按分组正序排在最前，其余历史任务按代号/ID 归类
    const smartKeySet = new Set(smartQuests.map((e) => e.key));
    const restLimited = limitedQuests.filter((e) => !smartKeySet.has(e.key));
    const restLimitedSet = new Set(restLimited.map((e) => e.key));
    const restPermanent = allEntries
      .filter((e) => !smartKeySet.has(e.key) && !restLimitedSet.has(e.key))
      .sort((a, b) => (Number(b.api_no || 0) - Number(a.api_no || 0)) || compareByNaturalOrder(a, b));
    const allSyncedQuests = [...smartQuests, ...restLimited, ...restPermanent];

    // 用带链号的最新装饰对象回写 byKey，确保出击统筹/详情页也能拿到 chainStep 与 expiryInfo
    const enrichedByKey = new Map(mergedMap);
    smartQuests.forEach((e) => enrichedByKey.set(e.key, e));
    limitedQuests.forEach((e) => {
      if (!enrichedByKey.has(e.key) || !enrichedByKey.get(e.key).chainTotal) {
        enrichedByKey.set(e.key, e);
      }
    });

    const extraFactoryQuests = [];
    state.addedFactoryKeys.forEach((k) => {
      const entry = enrichedByKey.get(k);
      if (!entry) return;
      const fq = toFactoryScrapQuest(entry);
      if (fq) extraFactoryQuests.push(fq);
    });

    // 出击 / 演习统筹候选映射（仅纳入：当前游戏内未收录且未完成 / 用户手动固定 / 百科最新限时）
    const plannerCandidatesByMap = {};
    const addCandidate = (mapCode, entry) => {
      if (!plannerCandidatesByMap[mapCode]) plannerCandidatesByMap[mapCode] = [];
      plannerCandidatesByMap[mapCode].push(entry);
    };
    const plannerCandidateSet = new Map();
    Array.from(enrichedByKey.values()).forEach((e) => {
      if (e.inPlannerBuiltin || e.claimed || e.liveStatus === 'completed') return;
      const eligible =
        (e.isUncataloged && (e.liveStatus === 'active' || e.liveStatus === 'unlocked')) ||
        e.pinnedToSortie ||
        (e.isLimitedTime && e.inLatest);
      if (!eligible) return;
      if (e.category === 'exercise') {
        addCandidate('PVP', e);
        plannerCandidateSet.set(e.key, e);
      } else if (Array.isArray(e.maps) && e.maps.length > 0) {
        e.maps.forEach((mc) => addCandidate(mc, e));
        plannerCandidateSet.set(e.key, e);
      }
    });
    // 每张海图内：限时任务绝对置顶，保持各分节已算好的前置链步骤号并按自然序正排
    Object.keys(plannerCandidatesByMap).forEach((mc) => {
      const list = plannerCandidatesByMap[mc];
      const lim = list.filter((e) => e.isLimitedTime).sort(compareByNaturalOrder);
      const perm = list.filter((e) => !e.isLimitedTime).sort(compareByNaturalOrder);
      plannerCandidatesByMap[mc] = [...lim, ...perm];
    });

    const editingPending = (state.editingSections || []).reduce((s, sec) => s + (sec.pendingCount || 0), 0);
    const latestLimitedCount = latestQuests.filter((e) => e.isLimitedTime && e.liveStatus !== 'completed').length;

    return {
      state,
      uncatalogedLive,
      latestQuests,
      latestSections,
      limitedQuests,
      limitedSections,
      smartQuests,
      smartSections,
      allSyncedQuests,
      extraFactoryQuests,
      plannerCandidatesByMap,
      plannerCandidates: Array.from(plannerCandidateSet.values()),
      editingSections: state.editingSections || [],
      editingPending,
      latestLimitedCount,
      byKey: enrichedByKey,
      badgeCount: uncatalogedLive.filter((e) => e.liveStatus !== 'completed').length,
    };
  }

  return {
    SCHEMA_VERSION,
    SOURCES,
    KCWIKI_LATEST_PAGE_URL,
    KCWIKI_MAIN_PAGE_URL,
    BUNDLED_LATEST_TIMESTAMP,
    BUNDLED_LATEST_SYNCED_AT,
    getBundledLatestSnapshot,
    PERIOD_LABELS,
    PERIOD_COLORS,
    CATEGORY_LABELS,
    normalizeTitle,
    parseCountToken,
    cleanWikiText,
    cleanKcQuestsText,
    extractMapCodes,
    extractScrapRequirements,
    parseKcQuestsJson,
    parseKcanotifyJson,
    parseKc3Json,
    parseKcwikiLatestWikitext,
    parseKcwikiApiResponse,
    httpGetTextSafe,
    createEmptySyncState,
    hydrateSyncState,
    compactSyncStateForStorage,
    syncOnlineQuests,
    detectUncatalogedLiveQuests,
    toFactoryScrapQuest,
    parseSectionMeta,
    computeExpiryInfo,
    parseCodeSortKey,
    compareByNaturalOrder,
    orderByPrerequisiteChain,
    buildGroupedSyncSections,
    buildSyncedCatalogView,
    formatSyncTime,
  };
});
