/**
 * Poi 插件标准入口 (兼容 Poi 10 / 11 / 12+ 动态 import() 与 CommonJS require())
 * 严格遵循 Poi "只读不写 (Read-Only)" 安全规范：
 * - 优先直连 Poi 原生 Redux Store (views/create-store)，同时兼容内嵌底部横栏与独立弹出窗口
 * - 被动监听 window 'game.response' 中的任务列表、提督经验、海图进点/Boss结算与人事表排行榜数据
 * - 绝不发送任何模拟点击或主动网络请求，100% 零封号风险
 */
'use strict';

// 支持在 Poi「设置 -> 插件」中开关重载时实时刷新子模块缓存，免重启生效
if (typeof require !== 'undefined' && require.cache) {
  Object.keys(require.cache).forEach((k) => {
    if (k.startsWith(__dirname) && k !== __filename) {
      delete require.cache[k];
    }
  });
}

const React = require('react');
const { createSmartPlannerComponent } = require('./ui/AppView');
const mockPortModule = require('./demo/mockPortData');

let poiDirectStore = null;
try {
  const storeMod = require('views/create-store');
  if (storeMod && storeMod.store && typeof storeMod.store.getState === 'function') {
    poiDirectStore = storeMod.store;
  }
} catch (_e) {
  poiDirectStore = null;
}

const BasePlannerComponent = createSmartPlannerComponent(React);

function extractMappedState(rootState) {
  const info = (rootState && rootState.info) || {};
  const kConst = (rootState && rootState.const) || {};
  let fallbackServer = null;
  if ((!info.server || !Object.keys(info.server).length) && typeof window !== 'undefined' && typeof window.getStore === 'function') {
    try {
      fallbackServer = window.getStore('info.server') || null;
    } catch (_e) {
      fallbackServer = null;
    }
  }
  return {
    server: (info.server && Object.keys(info.server).length ? info.server : fallbackServer) || {},
    basic: info.basic || {},
    ships: info.ships || {},
    equips: info.equips || {},
    fleets: info.fleets || [],
    repairs: info.repairs || [],
    quests: info.quests || {},
    maps: info.maps || {},
    resources: info.resources || null,
    useitems: info.useitems || {},
    $ships: kConst.$ships || {},
    $equips: kConst.$equips || {},
    $shipTypes: kConst.$shipTypes || {},
    $equipShip: kConst.$equipShip || {},
    $useitems: kConst.$useitems || {},
  };
}

// 维护在任务界面翻页时被动捕获到的可见任务表 (api_no -> quest item) 及战果实时事件流
let observedQuestsCache = {};
let activeSortieNode = null; // { mapCode: '7-1', isBoss: bool }
let senkaEventSeq = 0;
let lastSenkaEvent = null;
let gameEventSeq = 0;
let lastGameEvent = null;
const subscribers = new Set();

function notifySubscribers() {
  subscribers.forEach((fn) =>
    fn({
      observedQuests: observedQuestsCache,
      senkaEvent: lastSenkaEvent,
      gameEvent: lastGameEvent,
    })
  );
}

function emitSenkaEvent(payload) {
  senkaEventSeq += 1;
  lastSenkaEvent = { seq: senkaEventSeq, time: Date.now(), ...payload };
  notifySubscribers();
}

function emitGameEvent(payload) {
  gameEventSeq += 1;
  lastGameEvent = { seq: gameEventSeq, time: Date.now(), ...payload };
  notifySubscribers();
}

function handleGameResponse(e) {
  try {
    const detail = (e && e.detail) || {};
    const path = detail.path || '';
    const body = detail.body || {};

    if (path === '/kcsapi/api_get_member/questlist' && Array.isArray(body.api_list)) {
      let updated = false;
      body.api_list.forEach((q) => {
        if (q && typeof q === 'object' && q.api_no) {
          observedQuestsCache = {
            ...observedQuestsCache,
            [q.api_no]: q,
          };
          updated = true;
        }
      });
      if (updated) notifySubscribers();
    } else if (path === '/kcsapi/api_req_quest/clearitemget') {
      const postBody = detail.postBody || {};
      const clearedId = Number(postBody.api_quest_id);
      if (clearedId > 0) {
        observedQuestsCache = {
          ...observedQuestsCache,
          [clearedId]: { api_no: clearedId, api_state: 3, _claimed: true },
        };
        emitGameEvent({ type: 'quest_clear', questId: clearedId });
      }
    } else if (path === '/kcsapi/api_req_map/start') {
      const area = Number(body.api_maparea_id || 0);
      const no = Number(body.api_mapinfo_no || 0);
      if (area > 0 && no > 0) {
        const mapCode = `${area}-${no}`;
        const isBoss = Number(body.api_event_id) === 5;
        activeSortieNode = { mapCode, isBoss };
        emitSenkaEvent({ type: 'sortie_start', mapCode });
      }
    } else if (path === '/kcsapi/api_req_map/next') {
      if (activeSortieNode) {
        activeSortieNode = {
          ...activeSortieNode,
          isBoss: Number(body.api_event_id) === 5,
        };
      }
    } else if (
      path === '/kcsapi/api_req_sortie/battleresult' ||
      path === '/kcsapi/api_req_combined_battle/battleresult'
    ) {
      const memberExp = typeof body.api_member_exp === 'number' ? Number(body.api_member_exp) : null;
      const winRank = body.api_win_rank || 'B';
      const bossMapCode = activeSortieNode && activeSortieNode.isBoss ? activeSortieNode.mapCode : null;
      if (bossMapCode) {
        activeSortieNode = null;
      }
      emitSenkaEvent({
        type: 'battle_result',
        memberExp,
        bossMapCode,
        winRank,
      });
    } else if (path === '/kcsapi/api_port/port') {
      activeSortieNode = null;
      const portExp =
        body.api_basic && typeof body.api_basic.api_experience === 'number'
          ? Number(body.api_basic.api_experience)
          : null;
      if (portExp !== null) {
        senkaEventSeq += 1;
        lastSenkaEvent = { seq: senkaEventSeq, time: Date.now(), type: 'exp_only', memberExp: portExp };
      }
      emitGameEvent({ type: 'port' });
    } else if (path === '/kcsapi/api_get_member/useitem') {
      emitGameEvent({ type: 'useitem_sync' });
    } else if (path === '/kcsapi/api_req_member/itemuse' || path === '/kcsapi/api_req_member/itemuse_cond') {
      const postBody = detail.postBody || {};
      emitGameEvent({
        type: 'item_use',
        useitemId: Number(postBody.api_useitem_id || 0) || null,
      });
    } else if (path.startsWith('/kcsapi/api_req_ranking/') && Array.isArray(body.api_list)) {
      emitSenkaEvent({ type: 'ranking_list', apiList: body.api_list });
    }
  } catch (_err) {
    // 静默容错，绝不影响 Poi 主程序运行
  }
}

class PoiPluginWrapper extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      observedQuests: observedQuestsCache,
      senkaEvent: lastSenkaEvent,
      gameEvent: lastGameEvent,
      directReduxSlice: poiDirectStore ? extractMappedState(poiDirectStore.getState()) : null,
    };
    this.unsubscribeStore = null;
    this.onCacheUpdate = (payload) => {
      this.setState({
        observedQuests: payload.observedQuests,
        senkaEvent: payload.senkaEvent,
        gameEvent: payload.gameEvent,
      });
    };
  }

  componentDidMount() {
    subscribers.add(this.onCacheUpdate);
    if (poiDirectStore && typeof poiDirectStore.subscribe === 'function') {
      this.unsubscribeStore = poiDirectStore.subscribe(() => {
        const nextSlice = extractMappedState(poiDirectStore.getState());
        const prevSlice = this.state.directReduxSlice;
        if (
          !prevSlice ||
          prevSlice.server !== nextSlice.server ||
          prevSlice.basic !== nextSlice.basic ||
          prevSlice.ships !== nextSlice.ships ||
          prevSlice.equips !== nextSlice.equips ||
          prevSlice.fleets !== nextSlice.fleets ||
          prevSlice.repairs !== nextSlice.repairs ||
          prevSlice.quests !== nextSlice.quests ||
          prevSlice.maps !== nextSlice.maps ||
          prevSlice.resources !== nextSlice.resources ||
          prevSlice.useitems !== nextSlice.useitems ||
          prevSlice.$ships !== nextSlice.$ships ||
          prevSlice.$equips !== nextSlice.$equips ||
          prevSlice.$shipTypes !== nextSlice.$shipTypes ||
          prevSlice.$equipShip !== nextSlice.$equipShip ||
          prevSlice.$useitems !== nextSlice.$useitems
        ) {
          this.setState({ directReduxSlice: nextSlice });
        }
      });
    }
  }

  componentWillUnmount() {
    subscribers.delete(this.onCacheUpdate);
    if (this.unsubscribeStore) {
      this.unsubscribeStore();
      this.unsubscribeStore = null;
    }
  }

  render() {
    const reduxProps = this.state.directReduxSlice || this.props;
    return React.createElement(BasePlannerComponent, {
      ...this.props,
      ...reduxProps,
      observedQuests: this.state.observedQuests,
      senkaEvent: this.state.senkaEvent,
      gameEvent: this.state.gameEvent,
      demoPortData: mockPortModule.MOCK_PORT_DATA,
    });
  }
}

let ExportedReactClass = PoiPluginWrapper;
if (!poiDirectStore) {
  try {
    const { connect } = require('react-redux');
    if (typeof connect === 'function') {
      ExportedReactClass = connect(extractMappedState)(PoiPluginWrapper);
    }
  } catch (_e) {
    ExportedReactClass = PoiPluginWrapper;
  }
}

function pluginDidLoad() {
  if (typeof window !== 'undefined') {
    window.addEventListener('game.response', handleGameResponse);
  }
}

function pluginWillUnload() {
  if (typeof window !== 'undefined') {
    window.removeEventListener('game.response', handleGameResponse);
  }
  subscribers.clear();
}

// 显式声明 CJS 命名导出，确保 Poi 12+ 的动态 `await import()` 能够静态解析出全部顶级属性
exports.windowMode = false;
exports.reactClass = ExportedReactClass;
exports.pluginDidLoad = pluginDidLoad;
exports.pluginWillUnload = pluginWillUnload;
