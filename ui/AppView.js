/**
 * 主交互界面组件 (v1.3 极简减负清爽版 · 内置分栏A / 极简B 双模式)
 * 核心体验优化：
 * 1. 去口水文案：换船与换装全部提炼为「槽位 · 名称 · 位置」三列对齐短行，按舰娘分组聚合
 * 2. 渐进披露：默认聚焦「待换步骤」，「完整6舰阵容」与「带路说明」按需点开，拒绝满屏文字轰炸
 * 3. 去视觉噪音：移除刺眼 Emoji 墙与括号数字串，柔和留白不累眼
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('../core/constants'),
      require('../core/questDatabase'),
      require('../core/mapTemplates'),
      require('../core/locatorEngine'),
      require('../core/loadoutMatcher'),
      require('../core/plannerEngine'),
      require('../core/diffEngine'),
      require('../core/sauryModule'),
      require('../core/eventTracker'),
      require('../core/factoryCoordinator'),
      require('../core/highValueQuests'),
      require('../core/scrapAdvisor'),
      require('../core/deckBuilderImporter'),
      require('../core/eoTracker'),
      require('../core/akashiRadar'),
      require('../core/senkaTracker'),
      require('../core/questSync'),
      require('./styles')
    );
  } else {
    root.KCSmartAppView = factory(
      root.KCSmartConstants,
      root.KCSmartQuestDB,
      root.KCSmartMapTemplates,
      root.KCSmartLocator,
      root.KCSmartLoadout,
      root.KCSmartPlanner,
      root.KCSmartDiff,
      root.KCSmartSaury,
      root.KCSmartEventTracker,
      root.KCSmartFactory,
      root.KCSmartHighValueQuests,
      root.KCSmartScrapAdvisor,
      root.KCSmartDeckBuilder,
      root.KCSmartEOTracker,
      root.KCSmartAkashiRadar,
      root.KCSmartSenka,
      root.KCSmartQuestSync,
      root.KCSmartStyles
    );
  }
})(
  typeof self !== 'undefined' ? self : this,
  function (Constants, _QuestDB, MapTemplates, Locator, Loadout, Planner, Diff, Saury, EventTracker, Factory, HighValueQuests, ScrapAdvisor, DeckBuilder, EOTracker, AkashiRadar, SenkaTracker, QuestSync, Styles) {
    'use strict';

    const STORAGE_KEY_OVERRIDES = 'kc_smart_planner_quest_overrides_v1';
    const STORAGE_KEY_EO_OVERRIDES = 'kc_smart_planner_eo_overrides_v1';
    const STORAGE_KEY_SAVED_DECKS = 'kc_smart_planner_saved_decks_v1';
    const STORAGE_KEY_SENKA = 'kc_smart_planner_senka_v1';
    const STORAGE_KEY_EVENTS = 'kc_smart_planner_events_v1';
    const STORAGE_KEY_FACTORY_SEL = 'kc_smart_planner_factory_sel_v1';
    const STORAGE_KEY_QUEST_SYNC = 'kc_smart_planner_quest_sync_v1';
    const STORAGE_KEY_SORT = 'kc_smart_planner_sort_mode_v1';
    const STORAGE_KEY_LAYOUT = 'kc_smart_planner_layout_mode_v1';

    function openExternalUrl(url) {
      if (!url) return;
      try {
        if (typeof require === 'function') {
          const el = require('electron');
          if (el && el.shell && typeof el.shell.openExternal === 'function') {
            el.shell.openExternal(url);
            return;
          }
        }
      } catch (_e) {
        // fallback to window.open
      }
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    }

    function copyToClipboardSafe(txt) {
      if (!txt) return false;
      try {
        if (typeof require === 'function') {
          const el = require('electron');
          if (el && el.clipboard && typeof el.clipboard.writeText === 'function') {
            el.clipboard.writeText(txt);
            return true;
          }
        }
      } catch (_e) {
        // ignore
      }
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt);
          return true;
        }
        if (typeof document !== 'undefined') {
          const ta = document.createElement('textarea');
          ta.value = txt;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          return true;
        }
      } catch (_e2) {
        // ignore
      }
      return false;
    }

    function readFromClipboardSafe() {
      try {
        if (typeof require === 'function') {
          const el = require('electron');
          if (el && el.clipboard && typeof el.clipboard.readText === 'function') {
            return Promise.resolve(el.clipboard.readText() || '');
          }
        }
      } catch (_e) {
        // fallback to browser clipboard
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.readText) {
        return navigator.clipboard.readText();
      }
      return Promise.reject(new Error('当前环境不支持自动读取剪贴板，请在下方输入框直接按 Cmd+V / Ctrl+V 粘贴'));
    }

    function buildInitialSenkaState(props) {
      const saved = safeLoadJson(STORAGE_KEY_SENKA, null);
      if (saved && typeof saved === 'object') {
        return Object.assign(SenkaTracker.createEmptySenkaState(), saved);
      }
      const demoSeed = props && props.demoPortData && props.demoPortData.demoSenkaSeed;
      const base = SenkaTracker.createEmptySenkaState();
      if (demoSeed && !(props && props.ships && Object.keys(props.ships).length > 0)) {
        const win = SenkaTracker.computeSenkaWindows();
        const curExp =
          (props.demoPortData.basic && props.demoPortData.basic.api_experience) || 24865000;
        base.monthKey = win.monthKey;
        base.dayKey = win.dayKey;
        base.periodKey = win.periodKey;
        base.lastPeriodLabel = win.periodLabel;
        base.latestExp = curExp;
        base.periodStartExp = curExp - (demoSeed.periodDeltaExp || 0);
        base.dayStartExp = curExp - (demoSeed.dayDeltaExp || 0);
        base.monthStartExp = curExp - (demoSeed.monthDeltaExp || 0);
        base.periodSorties = demoSeed.periodSorties || {};
        base.monthSorties = demoSeed.monthSorties || {};
        base.periodHistory = demoSeed.periodHistory || [];
        base.serverCutoffsCache = demoSeed.serverCutoffsCache || {};
        base.cutoffs = demoSeed.cutoffs || { 1: 0, 5: 0, 20: 0, 100: 0, 500: 0 };
        base.myRank = demoSeed.myRank || 0;
        base.myDisplayedSenka = demoSeed.myDisplayedSenka || null;
        base.displayedAtPeriodKey = win.periodKey;
        base.targetSenka = demoSeed.targetSenka || 2943;
      }
      return base;
    }

    function buildInitialEventState(props) {
      const saved = safeLoadJson(STORAGE_KEY_EVENTS, null);
      const isLive = Boolean(props && props.ships && Object.keys(props.ships).length > 0);
      const hydrated = EventTracker.hydrateEventState(saved, { demoMode: !isLive });
      if (
        saved &&
        (!saved.migrations || !saved.migrations.saury_2026_ended_v2) &&
        hydrated.migrations &&
        hydrated.migrations.saury_2026_ended_v2
      ) {
        safeSaveJson(STORAGE_KEY_EVENTS, hydrated);
      }
      return hydrated;
    }

    function buildInitialFactorySelection(props) {
      const saved = safeLoadJson(STORAGE_KEY_FACTORY_SEL, null);
      if (Array.isArray(saved)) return saved;
      const rawQuests = (props && props.quests) || {};
      const obs = (props && props.observedQuests) || {};
      return Factory.getDefaultSelectedIds(rawQuests, obs);
    }

    function safeLoadJson(key, fallback) {
      try {
        const raw = typeof localStorage !== 'undefined' && localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (_e) {
        return fallback;
      }
    }

    function safeSaveJson(key, val) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(key, JSON.stringify(val));
          return true;
        }
      } catch (_e) {
        return false;
      }
      return false;
    }

    function saveQuestSyncState(state) {
      if (!QuestSync) return false;
      if (safeSaveJson(STORAGE_KEY_QUEST_SYNC, state)) return true;
      return safeSaveJson(STORAGE_KEY_QUEST_SYNC, QuestSync.compactSyncStateForStorage(state));
    }

    // 精简海图短标题（去掉冗余前缀修饰词，保留干净可读名称）
    function cleanShortTitle(rawTitle) {
      if (!rawTitle) return '';
      return rawTitle
        .replace(/^[0-9A-Za-z-]+\s+/, '')
        .replace(/^.*?·\s*/, '')
        .replace(/（.*?）/g, '')
        .trim();
    }

    function cleanFormationText(rawFmt) {
      if (!rawFmt) return '';
      return rawFmt.split('！')[0].replace(/【|】/g, '');
    }

    function cleanShipLocShort(loc) {
      if (!loc) return '';
      if (loc.fleetBadge) return loc.fleetBadge.replace(' (远征中锁死!)', ' 远征锁');
      return (loc.primary || '')
        .replace(/^\[(.+?)Tab·Lv顺\]\s*/, '$1 ')
        .replace(/^\[(.+?)\]\s*/, '$1 ')
        .replace(/第\s*(\d+)\s*页\s*[·\s]*第\s*(\d+)\s*行/, '$1页 $2行');
    }

    function cleanEquipLocShort(eloc) {
      if (!eloc) return { cls: '', text: '' };
      if (eloc.kind === 'already_on_self') {
        return { cls: '', text: '已就位' };
      }
      if (eloc.kind === 'on_other_ship') {
        return { cls: 'other', text: `他舰 · ${eloc.holderShipName || ''}` };
      }
      if (eloc.kind === 'free_stock') {
        const m = eloc.badgeText.match(/\[(.+?)\]\s*第\s*(\d+)\s*页.*?第\s*(\d+)\s*行/);
        return {
          cls: '',
          text: m ? `${m[1].split('/')[0]} ${m[2]}页 ${m[3]}行` : '空闲仓库',
        };
      }
      return { cls: 'danger', text: eloc.badgeText };
    }

    function createSmartPlannerComponent(React) {
      const h = React.createElement;

      return class SmartPlannerApp extends React.Component {
        constructor(props) {
          super(props);
          this.state = {
            activeTab: 'planner', // 'planner' | 'saury' | 'templates' | 'quests' | 'locator'
            layoutMode: safeLoadJson(STORAGE_KEY_LAYOUT, 'A'), // 'A' (双栏列表) | 'B' (单图极简)
            sortMode: safeLoadJson(STORAGE_KEY_SORT, 'lv'),
            detailSubView: 'diff', // 'diff' (仅看待换步骤) | 'roster' (看完整6舰阵容)
            showRouteNote: false,
            showBatchQuests: false,
            showYumemiModal: false,
            showAlertDrawer: false,
            enabledPeriods: {
              daily: true,
              weekly: true,
              monthly: true,
              quarterly: true,
            },
            batchTypeFilter: 'ALL',
            plannerSubTab: 'sortie', // 'sortie' | 'factory' | 'pvp'
            factorySelectedIds: buildInitialFactorySelection(props),
            factoryPeriods: { limited: true, daily: true, weekly: true, monthly: true, quarterly: true, yearly: true, once: true },
            showFactoryOther: false,
            questSyncState: QuestSync.hydrateSyncState(safeLoadJson(STORAGE_KEY_QUEST_SYNC, null)),
            syncingQuests: false,
            questSyncNotice: '',
            questSyncNoticeLevel: 'notice', // 'notice' | 'warn'
            questSyncFilter: 'smart', // 'smart' | 'live' | 'limited' | 'all'
            questSyncSearch: '',
            expandedSyncKey: null,
            showPvpRhythm: false,
            selectedBatchId: null,
            templateAreaFilter: 'ALL',
            selectedTemplateId: MapTemplates.TEMPLATES[0].id,
            selectedSauryId: Saury.SAURY_TEMPLATES[0].id,
            saurySubTab: 'ledger', // 'ledger' ('cook' 兼容别名) | 'hunt' | 'gear' | 'settings'
            sauryGearCat: 'active_sonar',
            sauryFishOverride: null,
            sauryQuestsCleared: false,
            eventState: buildInitialEventState(props),
            showEventMetaEditor: false,
            showEventJsonModal: false,
            eventJsonText: '',
            eventJsonError: '',
            eventJsonNotice: '',
            eventBannerToast: null,
            eventBannerQueue: [],
            dismissedDetectIds: [],
            newEntryType: 'exchange',
            newEntryName: '',
            newEntryCost: '1',
            newEntryQty: '1',
            newEntryQuestId: '',
            newEntryPriority: 'must',
            editingEventCount: false,
            eventCountDraft: '',
            expandedShipPosB: -1, // 模式 B 右侧舰娘行按需展开单舰装备
            questSubTab: 'periodic', // 'periodic' | 'high_value' | 'eo' | 'sync'
            hvFilter: 'ready', // 'ready' | 'almost' | 'missing' | 'all'
            hvTierFilter: 'ALL', // 'ALL' | 'catapult' | 'expansion' | 'report' | 'yearly'
            expandedHvId: null,
            eoOverrides: safeLoadJson(STORAGE_KEY_EO_OVERRIDES, {}),
            questPeriodFilter: 'ALL',
            questCatFilter: 'ALL',
            questSearch: '',
            locatorMode: 'equip', // 'equip' | 'ship' | 'scrap' | 'akashi'
            scrapOnlyUnlocked: false,
            akashiFilterMode: 'actionable', // 'actionable' | 'upgradeable' | 'lack_mat' | 'catalog'
            akashiCatFilter: 'ALL',
            akashiRecOnly: false,
            akashiDayOverride: null, // null 表示自动取日本时间今日星期
            locatorQuery: '',
            senkaSubTab: 'calc', // 'calc' | 'mini'
            senkaState: buildInitialSenkaState(props),
            fetchingSenkaServer: false,
            editSenkaCutoffs: false,
            senkaSyncNotice: '',
            lastHandledSenkaSeq: 0,
            savedDecks: safeLoadJson(STORAGE_KEY_SAVED_DECKS, []),
            showDeckModal: false,
            deckTitleInput: '',
            deckCodeInput: '',
            deckAllowFallback: true,
            deckError: '',
            deckNotice: '',
            manualOverrides: safeLoadJson(STORAGE_KEY_OVERRIDES, {}),
            showImportModal: false,
            importText: '',
            importError: '',
            customPortData: null,
            simPortData: null,
          };
          this.lastHandledGameSeq = 0;
          this.lastQuestClearTs = 0;
          this._unmounted = false;
        }

        setLayoutMode(mode) {
          safeSaveJson(STORAGE_KEY_LAYOUT, mode);
          this.setState({ layoutMode: mode });
        }

        setSortMode(mode) {
          safeSaveJson(STORAGE_KEY_SORT, mode);
          this.setState({ sortMode: mode });
        }

        componentDidMount() {
          const { source, data } = this.getEffectiveRawPort();
          const srvInfo = SenkaTracker.resolveServerInfo(
            data && data.server,
            this.state.senkaState && this.state.senkaState.manualServerId
          );
          this.syncServerCutoffs(srvInfo.serverId, false);
          if (source === 'poi_live') {
            this.syncEventStateWithLive({ type: 'mount', isLive: true });
          }
        }

        componentWillUnmount() {
          this._unmounted = true;
        }

        componentDidUpdate(prevProps) {
          const ev = this.props.senkaEvent;
          if (ev && ev.seq && ev.seq !== this.state.lastHandledSenkaSeq) {
            this.consumeSenkaEvent(ev);
          } else if (
            this.props.basic &&
            prevProps.basic &&
            this.props.basic.api_experience !== prevProps.basic.api_experience &&
            typeof this.props.basic.api_experience === 'number'
          ) {
            this.updateSenkaState((cur) =>
              SenkaTracker.recordExpCheckpoint(cur, this.props.basic.api_experience, Date.now())
            );
          }
          if (this.props.server !== prevProps.server && this.props.server) {
            const nextAutoId = SenkaTracker.detectServerIdFromRaw(this.props.server);
            if (nextAutoId && !(this.state.senkaState && this.state.senkaState.manualServerId)) {
              this.syncServerCutoffs(nextAutoId, false);
            }
          }

          const isLive = Boolean(this.props.ships && Object.keys(this.props.ships).length > 0);
          const wasLive = Boolean(prevProps.ships && Object.keys(prevProps.ships).length > 0);
          const gEv = this.props.gameEvent;
          if (gEv && gEv.seq && gEv.seq !== this.lastHandledGameSeq) {
            this.lastHandledGameSeq = gEv.seq;
            if (gEv.type === 'quest_clear' && gEv.questId > 0) {
              this.lastQuestClearTs = gEv.time || Date.now();
              this.syncEventStateWithLive({
                type: 'quest_clear',
                claimedQuestId: gEv.questId,
                recentQuestClear: true,
                isLive,
              });
            } else if (gEv.type === 'port') {
              this.syncEventStateWithLive({ type: 'port', isLive });
            } else if (gEv.type === 'useitem_sync' || gEv.type === 'item_use') {
              this.syncEventStateWithLive({ type: 'useitem_sync', isLive });
            }
          } else if (isLive && (!wasLive || this.props.useitems !== prevProps.useitems || this.props.$useitems !== prevProps.$useitems)) {
            this.syncEventStateWithLive({ type: !wasLive ? 'mount' : 'useitem_sync', isLive: true });
          }
        }

        syncServerCutoffs(serverId, forceManual) {
          const sid = Number(serverId) || 1;
          // 纯离线本地 file:// 浏览器预览且无 Node 环境时不发跨域请求，直接使用内置 20 服快照
          if (
            !forceManual &&
            typeof require === 'undefined' &&
            typeof window !== 'undefined' &&
            window.location &&
            window.location.protocol === 'file:'
          ) {
            return;
          }
          if (this._inflightSenkaSid === sid) return;
          const cached =
            this.state.senkaState &&
            this.state.senkaState.serverCutoffsCache &&
            this.state.senkaState.serverCutoffsCache[sid];
          if (
            !forceManual &&
            cached &&
            cached.source === 'live' &&
            Date.now() - Number(cached.fetchedAt || 0) < 20 * 60 * 1000
          ) {
            return;
          }

          const myNick =
            (this.props.basic && this.props.basic.api_nickname) || '';
          this._inflightSenkaSid = sid;
          this.setState({ fetchingSenkaServer: true });

          SenkaTracker.fetchLiveServerCutoffs(sid, myNick)
            .then((res) => {
              this._inflightSenkaSid = null;
              if (res && res.ok && res.cutoffs) {
                const nowTs = Date.now();
                this.updateSenkaState((cur) => {
                  const nextCache = { ...(cur.serverCutoffsCache || {}) };
                  if (res.allServers && typeof res.allServers === 'object') {
                    Object.keys(res.allServers).forEach((k) => {
                      nextCache[k] = {
                        ...res.allServers[k],
                        source: 'live',
                        fetchedAt: nowTs,
                      };
                    });
                  }
                  nextCache[sid] = {
                    serverId: sid,
                    cutoffs: res.cutoffs,
                    deltas: res.deltas || (nextCache[sid] && nextCache[sid].deltas) || {},
                    predictions: res.predictions || {},
                    updatedAt: res.updatedAt || nowTs,
                    source: 'live',
                    fetchedAt: nowTs,
                  };
                  const nextState = {
                    ...cur,
                    serverCutoffsCache: nextCache,
                  };
                  if (res.matchedPlayer && res.matchedPlayer.senka > 0) {
                    const win = SenkaTracker.computeSenkaWindows(nowTs);
                    nextState.myRank = res.matchedPlayer.rank;
                    nextState.myDisplayedSenka = res.matchedPlayer.senka;
                    nextState.displayedAtPeriodKey = win.periodKey;
                  }
                  return nextState;
                });
                if (forceManual) {
                  this.setState({
                    fetchingSenkaServer: false,
                    senkaSyncNotice: '已同步最新本服档位线',
                  });
                  setTimeout(() => this.setState({ senkaSyncNotice: '' }), 2800);
                } else {
                  this.setState({ fetchingSenkaServer: false });
                }
              } else {
                this.setState({
                  fetchingSenkaServer: false,
                  senkaSyncNotice: forceManual ? '当前离线，已展示本地基准线（可点手改校准）' : '',
                });
                if (forceManual) {
                  setTimeout(() => this.setState({ senkaSyncNotice: '' }), 3200);
                }
              }
            })
            .catch(() => {
              this._inflightSenkaSid = null;
              this.setState({ fetchingSenkaServer: false });
            });
        }

        updateSenkaState(updaterFn) {
          this.setState((prev) => {
            const nextSenka = updaterFn(prev.senkaState || SenkaTracker.createEmptySenkaState());
            safeSaveJson(STORAGE_KEY_SENKA, nextSenka);
            return { senkaState: nextSenka };
          });
        }

        consumeSenkaEvent(ev) {
          this.setState((prev) => {
            let next = Object.assign(
              SenkaTracker.createEmptySenkaState(),
              prev.senkaState || {}
            );
            const ts = ev.time || Date.now();
            if (ev.type === 'sortie_start' && ev.mapCode) {
              next = SenkaTracker.recordSortieEvent(next, { kind: 'start', mapCode: ev.mapCode }, ts);
            } else if (ev.type === 'battle_result') {
              if (ev.bossMapCode) {
                next = SenkaTracker.recordSortieEvent(
                  next,
                  { kind: 'boss_result', mapCode: ev.bossMapCode, winRank: ev.winRank },
                  ts
                );
              }
              if (typeof ev.memberExp === 'number' && ev.memberExp > 0) {
                next = SenkaTracker.recordExpCheckpoint(next, ev.memberExp, ts);
              }
            } else if (ev.type === 'exp_only' && typeof ev.memberExp === 'number') {
              next = SenkaTracker.recordExpCheckpoint(next, ev.memberExp, ts);
            } else if (ev.type === 'ranking_list' && Array.isArray(ev.apiList)) {
              const myNick =
                (this.props.basic && this.props.basic.api_nickname) || '';
              const decoded = SenkaTracker.decodeRankingList(ev.apiList, myNick);
              if (decoded) {
                next.cutoffs = { ...(next.cutoffs || {}), ...decoded.cutoffs };
                const curSrv = SenkaTracker.resolveServerInfo(
                  this.props.server || (this.props.demoPortData && this.props.demoPortData.server),
                  next.manualServerId
                );
                const sid = curSrv.serverId;
                const prevEntry = (next.serverCutoffsCache && next.serverCutoffsCache[sid]) || {
                  serverId: sid,
                  cutoffs: { ...(curSrv.server.seedCutoff || {}) },
                  deltas: {},
                  predictions: {},
                };
                next.serverCutoffsCache = {
                  ...(next.serverCutoffsCache || {}),
                  [sid]: {
                    ...prevEntry,
                    cutoffs: { ...(prevEntry.cutoffs || {}), ...decoded.cutoffs },
                    updatedAt: ts,
                    source: 'ingame',
                  },
                };
                if (decoded.myRecord) {
                  const win = SenkaTracker.computeSenkaWindows(ts);
                  next.myRank = decoded.myRecord.rank;
                  next.myDisplayedSenka = decoded.myRecord.senka;
                  next.displayedAtPeriodKey = win.periodKey;
                }
              }
            }
            safeSaveJson(STORAGE_KEY_SENKA, next);
            return {
              senkaState: next,
              lastHandledSenkaSeq: ev.seq,
            };
          });
        }

        cycleSenkaEoPlan(mapId, curPlanStatus) {
          if (curPlanStatus === 'fired') return;
          const nextVal = curPlanStatus === 'plan' ? 'hold' : 'plan';
          this.updateSenkaState((cur) => ({
            ...cur,
            eoPlanMap: { ...(cur.eoPlanMap || {}), [mapId]: nextVal },
          }));
        }

        cycleSenkaCannonPlan(apiNo, curPlanStatus) {
          const order = { hold: 'plan', plan: 'fired', fired: 'hold' };
          const nextVal = order[curPlanStatus] || 'plan';
          this.updateSenkaState((cur) => ({
            ...cur,
            cannonPlanMap: { ...(cur.cannonPlanMap || {}), [apiNo]: nextVal },
          }));
        }

        togglePinSenkaMap(mapCode) {
          this.updateSenkaState((cur) => {
            const list = Array.isArray(cur.pinnedMaps) ? cur.pinnedMaps.slice() : [];
            const idx = list.indexOf(mapCode);
            if (idx >= 0) list.splice(idx, 1);
            else list.unshift(mapCode);
            return { ...cur, pinnedMaps: list };
          });
        }

        handleExportToNoro6(rawData) {
          try {
            const url = DeckBuilder.buildNoro6ExportUrl(rawData);
            copyToClipboardSafe(url);
            openExternalUrl(url);
            this.setState({ deckNotice: '已复制母港+现编舰队链接并尝试打开制空模拟器' });
            setTimeout(() => this.setState({ deckNotice: '' }), 3500);
          } catch (_e) {
            // ignore
          }
        }

        handlePasteAndImportDeck() {
          readFromClipboardSafe()
            .then((clipText) => {
              if (!clipText || !clipText.trim()) {
                this.setState({ deckError: '剪贴板为空，请先在制空权模拟器点击「共有 → デッキビルダー形式 → コピー」' });
                return;
              }
              this.setState({ deckCodeInput: clipText, deckError: '' }, () => {
                this.handleImportDeckBuilder();
              });
            })
            .catch((err) => {
              this.setState({ deckError: err.message || '请在下方文本框按 Cmd+V / Ctrl+V 粘贴后点击生成' });
            });
        }

        togglePeriod(pKey) {
          this.setState((prev) => ({
            enabledPeriods: {
              ...prev.enabledPeriods,
              [pKey]: !prev.enabledPeriods[pKey],
            },
          }));
        }

        cycleQuestOverride(apiNo, currentStatus) {
          const nextMap = {
            unlocked: 'active',
            locked: 'active',
            active: 'completed',
            completed: null,
          };
          const nextVal = nextMap[currentStatus] !== undefined ? nextMap[currentStatus] : 'active';
          this.setState((prev) => {
            const updated = { ...prev.manualOverrides };
            if (nextVal === null) delete updated[apiNo];
            else updated[apiNo] = nextVal;
            safeSaveJson(STORAGE_KEY_OVERRIDES, updated);
            return { manualOverrides: updated };
          });
        }

        clearAllOverrides() {
          safeSaveJson(STORAGE_KEY_OVERRIDES, {});
          this.setState({ manualOverrides: {} });
        }

        toggleHvCompleted(apiNo, isCompleted, ev) {
          if (ev && typeof ev.stopPropagation === 'function') {
            ev.stopPropagation();
          }
          this.setState((prev) => {
            const updated = { ...prev.manualOverrides };
            if (isCompleted) delete updated[apiNo];
            else updated[apiNo] = 'completed';
            safeSaveJson(STORAGE_KEY_OVERRIDES, updated);
            return { manualOverrides: updated };
          });
        }

        toggleEoCleared(mapId, currentlyCleared) {
          this.setState((prev) => {
            const updated = { ...prev.eoOverrides };
            const targetVal = currentlyCleared ? 'active' : 'cleared';
            if (updated[mapId] === targetVal) delete updated[mapId];
            else updated[mapId] = targetVal;
            safeSaveJson(STORAGE_KEY_EO_OVERRIDES, updated);
            return { eoOverrides: updated };
          });
        }

        jumpToEoTemplate(templateId) {
          this.setState({
            activeTab: 'templates',
            templateAreaFilter: 'ALL',
            selectedTemplateId: templateId,
            detailSubView: 'diff',
          });
        }

        handleSyncOnlineQuests(customOptions) {
          if (this.state.syncingQuests || this._inflightQuestSync) return Promise.resolve(null);
          this._inflightQuestSync = true;
          this.setState({ syncingQuests: true, questSyncNotice: '', questSyncNoticeLevel: 'notice' });
          return QuestSync.syncOnlineQuests({
            ...(customOptions || {}),
            prevState: this.state.questSyncState,
          }).then((res) => {
            this._inflightQuestSync = false;
            if (this._unmounted) return res;
            if (res && res.ok && res.state) {
              saveQuestSyncState(res.state);
              const wikiOk = (res.sources || []).some((s) => s.id === 'kcwiki_latest' && s.ok);
              const st = res.state.stats || {};
              const srcSummary =
                res.state.primarySourceLabel +
                (wikiOk && res.state.primarySource !== 'kcwiki_latest' ? ' + 舰娘百科最新' : '');
              const parts = [`已同步 ${st.total || 0} 条（${srcSummary}）`];
              if (st.latest > 0) parts.push(`最新 ${st.latest} 条`);
              if (st.limited > 0) parts.push(`限时 ${st.limited} 条`);
              if (st.editingPending > 0) parts.push(`百科编辑中占位 ${st.editingPending} 条`);
              const hasWarn = Array.isArray(res.warnings) && res.warnings.length > 0;
              this.setState({
                syncingQuests: false,
                questSyncState: res.state,
                questSyncNotice: parts.join(' · ') + (hasWarn ? `（${res.warnings[0]}）` : ''),
                questSyncNoticeLevel: hasWarn ? 'warn' : 'notice',
              });
            } else {
              this.setState({
                syncingQuests: false,
                questSyncNotice: (res && res.error) || '在线同步失败，请稍后重试。',
                questSyncNoticeLevel: 'warn',
              });
            }
            return res;
          });
        }

        toggleSyncedFactoryQuest(entry) {
          if (!entry || !entry.key) return;
          const curState = QuestSync.hydrateSyncState(this.state.questSyncState);
          const exists = curState.addedFactoryKeys.includes(entry.key);
          const nextKeys = exists
            ? curState.addedFactoryKeys.filter((k) => k !== entry.key)
            : [...curState.addedFactoryKeys, entry.key];
          const nextState = { ...curState, addedFactoryKeys: nextKeys };
          saveQuestSyncState(nextState);
          const facId = `sync_${entry.key}`;
          const curSel = Array.isArray(this.state.factorySelectedIds) ? this.state.factorySelectedIds : [];
          const nextSel = exists
            ? curSel.filter((id) => id !== facId)
            : Array.from(new Set([...curSel, facId]));
          safeSaveJson(STORAGE_KEY_FACTORY_SEL, nextSel);
          this.setState({
            questSyncState: nextState,
            factorySelectedIds: nextSel,
          });
        }

        togglePinnedSortieQuest(entry) {
          if (!entry || !entry.key) return;
          const curState = QuestSync.hydrateSyncState(this.state.questSyncState);
          const exists = curState.pinnedSortieKeys.includes(entry.key);
          const nextKeys = exists
            ? curState.pinnedSortieKeys.filter((k) => k !== entry.key)
            : [...curState.pinnedSortieKeys, entry.key];
          const nextState = { ...curState, pinnedSortieKeys: nextKeys };
          saveQuestSyncState(nextState);
          this.setState({ questSyncState: nextState });
        }

        clearSyncedQuestCache() {
          const empty = {
            ...QuestSync.createEmptySyncState(),
            skippedBundledAt: QuestSync.BUNDLED_LATEST_SYNCED_AT || 0,
          };
          saveQuestSyncState(empty);
          const curSel = Array.isArray(this.state.factorySelectedIds) ? this.state.factorySelectedIds : [];
          const nextSel = curSel.filter((id) => !String(id).startsWith('sync_'));
          safeSaveJson(STORAGE_KEY_FACTORY_SEL, nextSel);
          this.setState({
            questSyncState: empty,
            factorySelectedIds: nextSel,
            questSyncNotice: '已清空本地在线任务缓存。',
            questSyncNoticeLevel: 'notice',
            expandedSyncKey: null,
          });
        }

        jumpToMapOrSyncDetail(mapCode, entryKey) {
          if (mapCode === 'PVP') {
            this.setState({ activeTab: 'planner', plannerSubTab: 'pvp' });
            return;
          }
          const tpl = (MapTemplates.TEMPLATES || []).find((t) => t.map === mapCode);
          if (tpl) {
            this.jumpToEoTemplate(tpl.id);
            return;
          }
          this.setState({
            activeTab: 'quests',
            questSubTab: 'sync',
            expandedSyncKey: entryKey || null,
          });
        }

        openSyncedQuestDetail(entryKey, filterMode) {
          this.setState({
            activeTab: 'quests',
            questSubTab: 'sync',
            questSyncFilter: filterMode || 'smart',
            expandedSyncKey: entryKey || null,
          });
        }

        handleImportDeckBuilder() {
          try {
            const parsed = DeckBuilder.parseDeckBuilderInput(this.state.deckCodeInput);
            const firstFleet = parsed.fleets[0];
            const id = `DECK_${Date.now()}`;
            const title =
              (this.state.deckTitleInput || '').trim() ||
              `模拟器作业 (${firstFleet.ships.length}艘)`;
            const newEntry = {
              id,
              title,
              rawCode: this.state.deckCodeInput.trim(),
              fleetKey: firstFleet.fleetKey,
              allowFallback: this.state.deckAllowFallback,
            };
            this.setState((prev) => {
              const nextDecks = [newEntry, ...(prev.savedDecks || [])].slice(0, 30);
              safeSaveJson(STORAGE_KEY_SAVED_DECKS, nextDecks);
              return {
                savedDecks: nextDecks,
                activeTab: 'templates',
                templateAreaFilter: 'ALL',
                selectedTemplateId: id,
                detailSubView: 'diff',
                showDeckModal: false,
                deckError: '',
                deckTitleInput: '',
                deckCodeInput: '',
              };
            });
          } catch (err) {
            this.setState({ deckError: err.message || '配队代码解析失败' });
          }
        }

        deleteSavedDeck(deckId) {
          this.setState((prev) => {
            const nextDecks = (prev.savedDecks || []).filter((d) => d.id !== deckId);
            safeSaveJson(STORAGE_KEY_SAVED_DECKS, nextDecks);
            return {
              savedDecks: nextDecks,
              selectedTemplateId:
                prev.selectedTemplateId === deckId
                  ? MapTemplates.TEMPLATES[0].id
                  : prev.selectedTemplateId,
            };
          });
        }

        handleImportJson() {
          try {
            const parsed = JSON.parse(this.state.importText);
            const fallbackMst = this.props.fallbackMasters || {
              $ships: this.props.$ships || {},
              $equips: this.props.$equips || {},
            };
            const normalized = Locator.parseExternalJson(parsed, fallbackMst);
            this.setState({
              customPortData: normalized,
              simPortData: null,
              showImportModal: false,
              importError: '',
            });
          } catch (err) {
            this.setState({ importError: err.message || 'JSON 解析失败，请检查格式' });
          }
        }

        getBaseRawPort() {
          if (this.state.customPortData) {
            return { source: 'imported', data: this.state.customPortData };
          }
          const hasLivePoiShips =
            this.props.ships && Object.keys(this.props.ships).length > 0;
          if (hasLivePoiShips) {
            return {
              source: 'poi_live',
              data: {
                server: this.props.server || {},
                basic: this.props.basic || {},
                ships: this.props.ships,
                equips: this.props.equips || {},
                fleets: this.props.fleets || [],
                repairs: this.props.repairs || [],
                quests: this.props.quests || {},
                maps: this.props.maps || {},
                resources: this.props.resources || null,
                useitems: this.props.useitems || {},
                $ships: this.props.$ships || {},
                $equips: this.props.$equips || {},
                $shipTypes: this.props.$shipTypes || {},
                $equipShip: this.props.$equipShip || {},
                $useitems: this.props.$useitems || {},
              },
            };
          }
          return {
            source: 'mock_demo',
            data: this.props.demoPortData || { ships: {}, equips: {}, fleets: [], quests: {} },
          };
        }

        getEffectiveRawPort() {
          const base = this.getBaseRawPort();
          if (base.source !== 'poi_live' && this.state.simPortData) {
            return { source: base.source, data: this.state.simPortData };
          }
          return base;
        }

        handleSimSingleStep(simAction) {
          const cur = this.getEffectiveRawPort();
          if (cur.source === 'poi_live' || !simAction) return;
          const nextData = Diff.applySimActionToPortData(cur.data, simAction);
          this.setState({ simPortData: nextData });
        }

        handleSimApplyAll(template) {
          const cur = this.getEffectiveRawPort();
          if (cur.source === 'poi_live' || !template) return;
          const nextData = Diff.applyAllDiffStepsToPortData(cur.data, template, {
            sortMode: this.state.sortMode,
            LoadoutModule: Loadout,
          });
          this.setState({ simPortData: nextData });
        }

        getEffectiveSauryCount(rawData) {
          if (this.state.sauryFishOverride !== null && this.state.sauryFishOverride !== '') {
            return Number(this.state.sauryFishOverride) || 0;
          }
          const evState = this.state.eventState;
          const sauryEv = evState && (evState.events || []).find((e) => e.kind === 'saury');
          if (sauryEv) {
            const stock = EventTracker.resolveEventItemStock(
              sauryEv,
              (rawData && rawData.useitems) || this.props.useitems || {},
              (rawData && rawData.$useitems) || this.props.$useitems || {},
              evState.progressByEvent && evState.progressByEvent[sauryEv.id]
            );
            return stock.effectiveCount;
          }
          const useitems = (rawData && rawData.useitems) || this.props.useitems || {};
          if (useitems[68] && typeof useitems[68].api_count === 'number') {
            return Number(useitems[68].api_count);
          }
          return 0;
        }

        // ==================== 限时活动状态持久化与主动提醒调度 ====================
        updateEventState(updaterFn) {
          this.setState((prev) => {
            const cur = prev.eventState || EventTracker.createDefaultEventState();
            const next = updaterFn(cur);
            if (!next || next === cur) return null;
            safeSaveJson(STORAGE_KEY_EVENTS, next);
            return { eventState: next };
          });
        }

        mutateEventById(eventId, mutateFn) {
          this.updateEventState((cur) => ({
            ...cur,
            events: (cur.events || []).map((ev) => (ev.id === eventId ? mutateFn(ev) : ev)),
          }));
        }

        markEventQuestClaimed(questId) {
          const qid = Number(questId);
          if (!qid) return;
          this.updateEventState((cur) => {
            let changed = false;
            const nextEvents = (cur.events || []).map((ev) => {
              let evChanged = false;
              const nextItems = (ev.items || []).map((it) => {
                if ((it.type === 'consume_quest' || it.type === 'hold_quest') && Number(it.questId) === qid && !it.done) {
                  evChanged = true;
                  changed = true;
                  return { ...it, done: true };
                }
                return it;
              });
              return evChanged ? { ...ev, items: nextItems } : ev;
            });
            return changed ? { ...cur, events: nextEvents } : cur;
          });
        }

        dismissEventBanner() {
          this.setState((prev) => {
            const q = Array.isArray(prev.eventBannerQueue) ? prev.eventBannerQueue : [];
            if (q.length > 0) {
              return { eventBannerToast: q[0], eventBannerQueue: q.slice(1) };
            }
            return { eventBannerToast: null, eventBannerQueue: [] };
          });
        }

        disableEventFromBanner(eventId) {
          if (eventId) {
            this.mutateEventById(eventId, (ev) => ({ ...ev, enabled: false }));
          }
          this.setState((prev) => {
            const q = (Array.isArray(prev.eventBannerQueue) ? prev.eventBannerQueue : []).filter(
              (it) => !eventId || it.eventId !== eventId
            );
            if (q.length > 0) {
              return { eventBannerToast: q[0], eventBannerQueue: q.slice(1) };
            }
            return { eventBannerToast: null, eventBannerQueue: [] };
          });
        }

        dispatchEventNotification(item, opts) {
          if (!item) return;
          const allowReq = Boolean(opts && opts.allowRequestPermission);
          const settings =
            (this.state.eventState && this.state.eventState.reminderSettings) ||
            EventTracker.DEFAULT_REMINDER_SETTINGS;

          // 插件内提醒条常驻展示，绝不自动消失，必须由用户手动点击关闭；若已有未关闭提醒则排入队列防覆盖
          const bannerItem = { ...item, ts: Date.now() };
          this.setState((prev) => {
            const cur = prev.eventBannerToast;
            const q = Array.isArray(prev.eventBannerQueue) ? prev.eventBannerQueue : [];
            if (!cur || (cur.key && cur.key === bannerItem.key)) {
              return { eventBannerToast: bannerItem };
            }
            const dedupedQ = q.filter((x) => !(bannerItem.key && x.key === bannerItem.key));
            return { eventBannerQueue: [...dedupedQ, bannerItem] };
          });

          if (typeof window !== 'undefined' && typeof window.toast === 'function') {
            try {
              const toastType =
                item.level === 'danger'
                  ? 'error'
                  : item.level === 'warn'
                  ? 'warning'
                  : item.level === 'success'
                  ? 'success'
                  : 'info';
              window.toast(`${item.title}：${item.body}`, {
                type: toastType,
                title: '限时活动提醒',
                sticky: true,
                timeout: 0,
              });
            } catch (_e) {
              // ignore Poi toast error
            }
          }

          if (!settings.enableSystemNotify) return;

          if (typeof window !== 'undefined' && typeof window.notify === 'function') {
            try {
              window.notify(item.body, {
                type: 'others',
                title: item.title,
                sticky: true,
                requireInteraction: true,
              });
              return;
            } catch (_e2) {
              // fallback to Web Notification
            }
          }

          if (typeof Notification !== 'undefined') {
            try {
              if (Notification.permission === 'granted') {
                new Notification(item.title, { body: item.body, requireInteraction: true });
              } else if (Notification.permission === 'default' && allowReq && typeof Notification.requestPermission === 'function') {
                Notification.requestPermission().then((perm) => {
                  if (perm === 'granted') {
                    new Notification(item.title, { body: item.body, requireInteraction: true });
                  }
                });
              }
            } catch (_e3) {
              // ignore system notification error
            }
          }
        }

        syncEventStateWithLive(signal, nowMsOverride) {
          const nowMs = nowMsOverride || Date.now();
          const cur = this.state.eventState || EventTracker.createDefaultEventState();
          const { source, data } = this.getBaseRawPort();
          const isLive = signal && typeof signal.isLive === 'boolean' ? signal.isLive : source === 'poi_live';
          const useitems = (data && data.useitems) || this.props.useitems || {};
          const $useitems = (data && data.$useitems) || this.props.$useitems || {};
          const quests = (data && data.quests) || this.props.quests || {};
          const observedQuests = this.props.observedQuests || (data && data.observedQuests) || {};

          let working = cur;
          // 防止 Poi 停在登录页时先生成了演示种子（或跳过了历史迁移），登录后首次接入实机时立即切换为实机状态
          if (
            isLive &&
            (working._isDemoSeed || !working.migrations || !working.migrations.saury_2026_ended_v2)
          ) {
            const seedOrSaved = working._isDemoSeed ? safeLoadJson(STORAGE_KEY_EVENTS, null) : working;
            working = EventTracker.hydrateEventState(seedOrSaved, { demoMode: false, nowMs });
          }
          if (signal && signal.claimedQuestId > 0) {
            const qid = Number(signal.claimedQuestId);
            let qChanged = false;
            const nextEvents = (working.events || []).map((ev) => {
              let evChanged = false;
              const nextItems = (ev.items || []).map((it) => {
                if ((it.type === 'consume_quest' || it.type === 'hold_quest') && Number(it.questId) === qid && !it.done) {
                  evChanged = true;
                  qChanged = true;
                  return { ...it, done: true };
                }
                return it;
              });
              return evChanged ? { ...ev, items: nextItems } : ev;
            });
            if (qChanged) {
              working = { ...working, events: nextEvents };
            }
          }
          let deltas = [];
          if (isLive) {
            const synced = EventTracker.syncLiveInventoryDeltas(working, useitems, $useitems, nowMs);
            working = synced.nextState;
            deltas = synced.deltas;
          }

          const evalPack = EventTracker.evaluateAllEvents(working, {
            useitems,
            $useitems,
            quests,
            observedQuests,
            nowMs,
          });

          const allDue = [];
          let nextLog = working.reminderLog || {};
          const baseCheck = EventTracker.collectDueReminders(
            working,
            evalPack.list,
            { ...(signal || {}), isLive },
            nowMs
          );
          if (baseCheck.due.length > 0) allDue.push(...baseCheck.due);
          nextLog = baseCheck.nextReminderLog;

          const recentQuestClear =
            Boolean(signal && signal.recentQuestClear) || nowMs - (this.lastQuestClearTs || 0) <= 6000;
          const fromMount = Boolean(signal && signal.type === 'mount');
          deltas.forEach((d) => {
            const subSig = {
              type: d.delta > 0 ? 'stock_update' : 'stock_drop',
              eventId: d.eventId,
              prevCount: d.prevCount,
              nextCount: d.nextCount,
              delta: d.delta,
              crossDayReset: Boolean(d.crossDayReset),
              fromMount,
              recentQuestClear,
              isLive,
            };
            const resCheck = EventTracker.collectDueReminders(
              { ...working, reminderLog: nextLog },
              evalPack.list,
              subSig,
              nowMs
            );
            if (resCheck.due.length > 0) allDue.push(...resCheck.due);
            nextLog = resCheck.nextReminderLog;
          });

          const logChanged = Object.keys(nextLog).length !== Object.keys(working.reminderLog || {}).length;
          if (logChanged) {
            working = { ...working, reminderLog: nextLog };
          }
          if (working !== cur) {
            safeSaveJson(STORAGE_KEY_EVENTS, working);
            this.setState({ eventState: working });
          }

          // 同一次回港至多弹出 1 条最紧急的，避免多条通知同时轰炸
          if (allDue.length > 0) {
            const levelRank = { danger: 4, warn: 3, success: 2, info: 1 };
            allDue.sort((a, b) => (levelRank[b.level] || 0) - (levelRank[a.level] || 0));
            this.dispatchEventNotification(allDue[0], { allowRequestPermission: false });
          }
          return allDue;
        }

        handleAddEventEntry(eventId) {
          const name = String(this.state.newEntryName || '').trim();
          const cost = Math.max(0, Math.floor(Number(this.state.newEntryCost) || 0));
          if (!name || cost <= 0) return;
          const type = this.state.newEntryType || 'exchange';
          const qty = Math.max(1, Math.floor(Number(this.state.newEntryQty) || 1));
          const questIdNum = Number(this.state.newEntryQuestId || 0);
          const entry = EventTracker.normalizeEntry(
            type === 'exchange'
              ? { type: 'exchange', name, cost, qty, doneQty: 0, priority: this.state.newEntryPriority || 'must' }
              : { type, name, cost, questId: questIdNum > 0 ? Math.floor(questIdNum) : null, done: false },
            Date.now() % 1000
          );
          this.mutateEventById(eventId, (ev) => ({
            ...ev,
            items: [...(ev.items || []), entry],
          }));
          this.setState({
            newEntryName: '',
            newEntryCost: '1',
            newEntryQty: '1',
            newEntryQuestId: '',
          });
        }

        handleCreateCustomEvent() {
          const created = EventTracker.normalizeEvent(
            {
              name: '新限时活动',
              shortName: '新活动',
              kind: 'custom',
              enabled: true,
              itemName: '活动道具',
              unit: '个',
              endAt: '',
              note: '请展开「编辑活动信息」填写道具名称（或 useitem ID）与截止日期。',
              items: [],
            },
            Date.now() % 100
          );
          this.updateEventState((cur) => ({
            ...cur,
            activeEventId: created.id,
            events: [created, ...(cur.events || [])],
          }));
          this.setState({ saurySubTab: 'ledger', showEventMetaEditor: true });
        }

        handleImportEventJson(overrideText) {
          try {
            const srcText = typeof overrideText === 'string' ? overrideText : this.state.eventJsonText;
            const imported = EventTracker.parseEventImportJson(srcText);
            const firstId = imported[0].id;
            this.updateEventState((cur) => {
              const existing = [...(cur.events || [])];
              imported.forEach((imp) => {
                const idx = existing.findIndex((e) => e.id === imp.id);
                if (idx >= 0) existing[idx] = imp;
                else existing.unshift(imp);
              });
              return {
                ...cur,
                activeEventId: firstId,
                events: existing,
              };
            });
            this.setState({
              showEventJsonModal: false,
              eventJsonError: '',
              eventJsonNotice: '',
              saurySubTab: 'ledger',
            });
          } catch (err) {
            this.setState({ eventJsonError: err.message || 'JSON 导入失败' });
          }
        }

        handlePasteAndImportEventJson() {
          readFromClipboardSafe()
            .then((txt) => {
              if (txt && txt.trim()) {
                this.setState({ eventJsonText: txt, eventJsonError: '' });
                this.handleImportEventJson(txt);
              } else {
                this.setState({ eventJsonError: '剪贴板为空，请先复制活动清单 JSON' });
              }
            })
            .catch((err) => {
              this.setState({ eventJsonError: err.message || '读取剪贴板失败' });
            });
        }

        // ==================== 极简三列对齐待换清单（按舰聚合，零废话） ====================
        renderCleanDiffView(diff, matchedResult, unhookedQuests, source) {
          if (!diff) return null;
          const isLive = source === 'poi_live';
          const unhooked = unhookedQuests || [];
          const hasStealStep = diff.pendingEquipSteps.some((s) => s.whereKind === 'other');

          return h('div', { key: 'clean-diff' }, [
            // 大破或未补给提醒
            diff.taihaShips.length > 0
              ? h(
                  'div',
                  { key: 'th', className: 'kcsp-notice danger' },
                  `大破或入渠中：${diff.taihaShips.map((s) => s.zhName).join('、')}（请先修理再出击）`
                )
              : null,
            diff.needSupplyShips.length > 0
              ? h(
                  'div',
                  { key: 'sup', className: 'kcsp-notice' },
                  `未补给油弹：${diff.needSupplyShips.map((s) => s.zhName).join('、')}`
                )
              : null,

            // 漏勾任务温和提醒（只写任务名，不刷长串编号和日文）
            unhooked.length > 0
              ? h(
                  'div',
                  { key: 'unh', className: 'kcsp-notice' },
                  [
                    h(
                      'span',
                      { key: 'txt' },
                      `出击前可顺路勾选任务：${unhooked.map((q) => `${q.code} ${q.name}`).join('、')}`
                    ),
                  ]
                )
              : null,

            // 降级替补与航速等配装提示（不再静默塞入替补装备）
            matchedResult && matchedResult.fallbackCount > 0
              ? h(
                  'div',
                  { key: 'fbw', className: 'kcsp-notice' },
                  `有 ${matchedResult.fallbackCount} 个槽位因仓库缺少原配或格位受限已降级为替补装备（切至「完整阵容」或点右侧舰娘可查看「替补」标记）。`
                )
              : null,
            ...(matchedResult && Array.isArray(matchedResult.warnings) && matchedResult.warnings.length > 0
              ? matchedResult.warnings.map((w, wi) =>
                  h('div', { key: `mw_${wi}`, className: 'kcsp-notice' }, w)
                )
              : []),

            // 全部就绪态
            diff.isFleetMatched
              ? h('div', { key: 'rdy', className: 'kcsp-notice ready' }, [
                  h(
                    'span',
                    { key: '1' },
                    unhooked.length > 0
                      ? '✓ 第一舰队船只与装备已全部就位（勾选上方任务后即可出击）'
                      : '✓ 第一舰队已全部就位，可直接出击'
                  ),
                  !isLive && this.state.simPortData
                    ? h('button', { key: 'rst', className: 'kcsp-text-btn', onClick: () => this.setState({ simPortData: null }) }, '还原演示')
                    : null,
                ])
              : h('div', { key: 'todo' }, [
                  // 1. 编成待换船只
                  diff.pendingShipSteps.length > 0
                    ? h('div', { key: 's-sec' }, [
                        h('div', { key: 'sh', className: 'kcsp-section-head' }, [
                          h('span', { key: 'l' }, `编成调整（${diff.pendingShipSteps.length} 处）`),
                          !isLive
                            ? h(
                                'button',
                                {
                                  key: 'all',
                                  className: 'kcsp-text-btn',
                                  onClick: () => this.handleSimApplyAll(matchedResult.template),
                                },
                                '演示：一键配齐'
                              )
                            : null,
                        ]),
                        h(
                          'div',
                          { key: 's-box', className: 'kcsp-clean-group' },
                          diff.pendingShipSteps.map((st) => {
                            const isDanger = st.actionKind === 'remove_extra_ship' || st.status === 'blocked';
                            return h('div', { key: st.id, className: 'kcsp-clean-row', title: st.subDetail || '' }, [
                              h('div', { key: 'l', className: 'kcsp-row-left' }, [
                                h('span', { key: 'sl', className: 'kcsp-slot-pill' }, st.slotTag || `#${st.slotNumber}`),
                                h('span', { key: 'nm', className: `kcsp-item-main ${isDanger ? 'danger' : ''}` }, st.itemText || st.title),
                              ]),
                              h('div', { key: 'r', className: 'kcsp-row-right' }, [
                                h(
                                  'span',
                                  {
                                    key: 'w',
                                    className: `kcsp-where ${isDanger ? 'danger' : st.actionKind === 'drag_fleet1' ? 'self' : ''}`,
                                  },
                                  st.whereText || st.badge
                                ),
                                !isLive && st.simAction
                                  ? h('button', { key: 'b', className: 'kcsp-text-btn', onClick: () => this.handleSimSingleStep(st.simAction) }, '完成')
                                  : null,
                              ]),
                            ]);
                          })
                        ),
                      ])
                    : null,

                  // 2. 改装待换装备（按舰娘分组聚合！）
                  diff.groupedEquipSteps && diff.groupedEquipSteps.length > 0
                    ? h('div', { key: 'e-sec' }, [
                        h('div', { key: 'eh', className: 'kcsp-section-head' }, [
                          h('span', { key: 'l' }, `装备调整（共 ${diff.pendingEquipSteps.length} 格，其余已在位装备自动隐藏）`),
                          diff.pendingShipSteps.length === 0 && !isLive
                            ? h(
                                'button',
                                {
                                  key: 'all',
                                  className: 'kcsp-text-btn',
                                  onClick: () => this.handleSimApplyAll(matchedResult.template),
                                },
                                '演示：一键配齐'
                              )
                            : hasStealStep
                            ? h('span', { key: 'tip' }, '「他舰」装备可在改装右下角勾「他艦娘装備中」直接换上')
                            : null,
                        ]),
                        ...diff.groupedEquipSteps.map((grp) =>
                          h('div', { key: grp.shipRosterId || grp.shipName, className: 'kcsp-clean-group' }, [
                            h('div', { key: 'gt', className: 'kcsp-ship-group-title' }, `#${grp.shipPos} ${grp.shipName}`),
                            ...grp.steps.map((st) =>
                              h('div', { key: st.id, className: 'kcsp-clean-row', title: st.subDetail || '' }, [
                                h('div', { key: 'l', className: 'kcsp-row-left' }, [
                                  h('span', { key: 'sl', className: 'kcsp-slot-pill' }, st.shortSlot || st.slotLabel),
                                  h('span', { key: 'nm', className: `kcsp-item-main ${st.whereKind === 'danger' ? 'danger' : ''}` }, st.itemText || st.title),
                                ]),
                                h('div', { key: 'r', className: 'kcsp-row-right' }, [
                                  h('span', { key: 'w', className: `kcsp-where ${st.whereKind || ''}` }, st.whereText || st.badge),
                                  !isLive && st.simAction
                                    ? h('button', { key: 'b', className: 'kcsp-text-btn', onClick: () => this.handleSimSingleStep(st.simAction) }, '完成')
                                    : null,
                                ]),
                              ])
                            ),
                          ])
                        ),
                      ])
                    : null,
                ]),
          ]);
        }

        // 完整 6 舰参考网格（仅在用户切换到「完整阵容」时展示，平时不抢视线）
        renderCleanFullRoster(slotResults) {
          return h(
            'div',
            { key: 'roster', className: 'kcsp-roster-grid' },
            slotResults.map((sr) => {
              if (!sr.ship) {
                return h('div', { key: sr.slotNumber, className: 'kcsp-roster-card' }, [
                  h('div', { key: 'm', style: { color: '#ff7b72' } }, `#${sr.slotNumber} 缺：${sr.missingReason}`),
                ]);
              }
              const ship = sr.ship;
              const allEqs = sr.exEquip ? [...sr.equips, sr.exEquip] : sr.equips;
              return h('div', { key: sr.slotNumber, className: 'kcsp-roster-card' }, [
                h('div', { key: 'hd', className: 'kcsp-roster-head' }, [
                  h('div', { key: 'l' }, [
                    h('strong', { key: 'nm', style: { color: '#fff', fontSize: '13.5px' } }, `#${sr.slotNumber} ${ship.zhName}`),
                    h('span', { key: 'lv', style: { color: '#7d8590', fontSize: '11.5px', marginLeft: '6px' } }, `Lv.${ship.lv}`),
                  ]),
                  h(
                    'span',
                    { key: 'loc', style: { fontSize: '11.5px', color: sr.shipLocation.isInFleet1 ? '#56d364' : '#79c0ff' } },
                    cleanShipLocShort(sr.shipLocation)
                  ),
                ]),
                ...allEqs.map((er, idx) => {
                  const eq = er.equip;
                  const shortLoc = cleanEquipLocShort(er.location);
                  return h('div', { key: idx, className: 'kcsp-roster-eq' }, [
                    h('span', { key: 'nm', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, [
                      er.slotIdx === '孔' ? '[孔] ' : '',
                      eq ? eq.zhName : `缺 ${er.roleLabel}`,
                      eq && eq.starText ? h('span', { key: 'st', style: { color: '#56d364', marginLeft: '4px' } }, eq.starText) : null,
                      er.isFallback
                        ? h(
                            'span',
                            {
                              key: 'fb',
                              className: 'kcsp-fb-badge',
                              title: `原需求：${er.roleLabel}（已降级替补为：${er.actualRoleLabel || '同类装'}）`,
                            },
                            '替补'
                          )
                        : null,
                    ]),
                    h(
                      'span',
                      {
                        key: 'loc',
                        style: {
                          fontSize: '11px',
                          color: shortLoc.cls === 'other' ? '#e3b341' : shortLoc.text === '已就位' ? '#6e7681' : '#79c0ff',
                          flexShrink: 0,
                        },
                      },
                      shortLoc.text
                    ),
                  ]);
                }),
              ]);
            })
          );
        }

        // ==================== 可展开/收起的「多吃任务明细」卡片 ====================
        renderBatchQuestsCard(batchInfo, activeCapacity, syncedBatchQuests) {
          if (!batchInfo) return null;
          const active = batchInfo.activeQuests || [];
          const unhooked = batchInfo.unhookedQuests || [];
          const locked = batchInfo.lockedFollowups || [];
          const syncedList = Array.isArray(syncedBatchQuests) ? syncedBatchQuests : [];
          const syncedLimited = syncedList.filter((q) => q.isLimitedTime);
          const syncedPerm = syncedList.filter((q) => !q.isLimitedTime);
          const urgentLimExpiry = syncedLimited.find((q) => q.expiryInfo && q.expiryInfo.urgency === 'danger');
          const allDirect = [...active, ...unhooked];
          const cap = Number(activeCapacity) > 0 ? Number(activeCapacity) : 6;
          const mapLabel = batchInfo.map === 'PVP' ? '演习' : batchInfo.map;
          const isOneShot = (q) => {
            if (!q || Number(q.countReq || 0) !== 1) return false;
            if (['CV', 'AP', 'SS'].includes(q.enemyTarget)) return false;
            const maps = Array.isArray(q.maps) ? q.maps : [];
            return maps.length === 0 || maps.includes('ANY') || (maps.length === 1 && maps[0] === batchInfo.map);
          };
          const oneShotCount = allDirect.filter(isOneShot).length;
          const open = Boolean(this.state.showBatchQuests);
          const rewardParts = [];
          if (batchInfo.totalScrews > 0) rewardParts.push(`★螺丝 +${batchInfo.totalScrews}`);
          if (batchInfo.totalRanking > 0) rewardParts.push(`战果 +${batchInfo.totalRanking}`);
          if (batchInfo.totalMedals > 0) rewardParts.push(`勋章 +${batchInfo.totalMedals}`);

          const renderQRow = (q, isUnhooked) => {
            const pm = Constants.PERIOD_META[q.period] || { label: q.period, badgeColor: '#6e7681' };
            return h('div', { key: q.api_no, className: 'kcsp-batch-qrow', title: `${q.jpName || ''}${q.desc ? '\n' + q.desc : ''}` }, [
              h('div', { key: 'l', className: 'kcsp-batch-qrow-left' }, [
                h('span', { key: 'p', className: 'kcsp-period-badge', style: { background: pm.badgeColor } }, pm.label),
                h('span', { key: 'c', style: { color: '#79c0ff', fontWeight: 700, flexShrink: 0 } }, q.code),
                h('span', { key: 'n', style: { color: '#e6edf3', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, q.name),
                isUnhooked
                  ? h('span', { key: 'u', className: 'kcsp-tag warn', style: { fontSize: '10.5px', padding: '0 5px' } }, '待勾选')
                  : null,
              ]),
              h('div', { key: 'r', className: 'kcsp-batch-qrow-right' }, [
                q.progressText ? h('span', { key: 'pr', style: { color: '#56d364', fontWeight: 600 } }, q.progressText) : null,
                q.countReq > 1 && !q.progressText ? h('span', { key: 'cr' }, `需 ${q.countReq} 次`) : null,
                q.rewards && q.rewards.summary ? h('span', { key: 'rw' }, q.rewards.summary) : null,
              ]),
            ]);
          };

          return h('div', { key: 'batch-card', className: 'kcsp-batch-card' }, [
            h(
              'button',
              {
                key: 'bar',
                className: 'kcsp-batch-bar',
                onClick: () => this.setState((p) => ({ showBatchQuests: !p.showBatchQuests })),
              },
              [
                h('span', { key: 'l', className: 'kcsp-batch-bar-left' }, [
                  h('span', { key: 'ar', style: { color: '#79c0ff', width: '10px', display: 'inline-block' } }, open ? '▾' : '▸'),
                  h('strong', { key: 't', style: { color: '#f0f6fc' } }, `本趟可同时推进 ${batchInfo.stackCount} 个任务`),
                  h('span', { key: 'st', style: { color: '#9da7b3', fontSize: '12px' } }, `（已勾 ${active.length} · 待勾 ${unhooked.length}${oneShotCount > 0 ? ` · 单次类 ${oneShotCount}` : ''}${locked.length > 0 ? ` · 未解锁 ${locked.length}` : ''}）`),
                  syncedLimited.length > 0
                    ? h(
                        'span',
                        {
                          key: 'synl',
                          className: 'kcsp-badge-limited',
                          title: '含期间限定任务（来自在线同步，展开后请核对编成限定）',
                        },
                        `⏳ 含 ${syncedLimited.length} 项限时${urgentLimExpiry ? ` · ${urgentLimExpiry.expiryInfo.badgeText}` : ''}`
                      )
                    : null,
                  syncedPerm.length > 0
                    ? h(
                        'span',
                        {
                          key: 'synp',
                          className: 'kcsp-badge-perm',
                          title: '含新增常驻任务（来自在线同步，展开后请核对编成限定）',
                        },
                        `+${syncedPerm.length} 常驻新增`
                      )
                    : null,
                ]),
                h('span', { key: 'r', className: 'kcsp-batch-bar-right' }, [
                  ...rewardParts.map((rp, i) =>
                    h('span', { key: i, className: 'kcsp-tag ok', style: { fontSize: '11px', padding: '1px 6px' } }, rp)
                  ),
                  h('span', { key: 'tg', style: { color: '#79c0ff', fontWeight: 600 } }, open ? '收起' : '展开明细'),
                ]),
              ]
            ),
            open
              ? h('div', { key: 'body', className: 'kcsp-batch-body' }, [
                  h(
                    'div',
                    { key: 'intro', className: 'kcsp-batch-intro' },
                    `使用本队出击 ${mapLabel}，可同时推进 ${batchInfo.stackCount} 个任务（其中 ${active.length} 个已在任务栏勾选、${unhooked.length} 个已解锁待勾选${
                      oneShotCount > 0
                        ? `；含 ${oneShotCount} 个单次要求类任务，其余需累计多场或跨多图`
                        : '；均需累计多场或跨多图推进'
                    }）。鼠标悬停单行可查看日文原名与要求。`
                  ),
                  batchInfo.stackCount > cap
                    ? h(
                        'div',
                        { key: 'cap', className: 'kcsp-batch-cap-warn' },
                        `注意：当前任务栏上限为 ${cap} 格，单次出击最多同时勾选 ${cap} 个，建议优先勾高奖励或临近完成的任务。`
                      )
                    : null,
                  active.length > 0
                    ? h('div', { key: 'ag' }, [
                        h('div', { key: 'h', className: 'kcsp-batch-group-title' }, `已勾选 · 本趟直接生效（${active.length}）`),
                        ...active.map((q) => renderQRow(q, false)),
                      ])
                    : null,
                  unhooked.length > 0
                    ? h('div', { key: 'ug' }, [
                        h('div', { key: 'h', className: 'kcsp-batch-group-title' }, `已解锁 · 出击前请先去任务栏勾选（${unhooked.length}）`),
                        ...unhooked.map((q) => renderQRow(q, true)),
                      ])
                    : null,
                  syncedList.length > 0
                    ? h('div', { key: 'sg' }, [
                        h(
                          'div',
                          {
                            key: 'h',
                            className: 'kcsp-batch-group-title',
                            style: { color: syncedLimited.length > 0 ? '#ff9bce' : '#79c0ff' },
                          },
                          `在线同步 · ${syncedLimited.length > 0 ? `⏳ 限时 ${syncedLimited.length} 项` : ''}${syncedLimited.length > 0 && syncedPerm.length > 0 ? ' + ' : ''}${syncedPerm.length > 0 ? `常驻新增 ${syncedPerm.length} 项` : ''}（待核对编成，未计入上方叠吃数）`
                        ),
                        ...syncedList.map((sq) =>
                          h(
                            'div',
                            {
                              key: sq.key,
                              className: `kcsp-batch-qrow ${sq.isLimitedTime ? 'limited' : ''}`,
                              title: `${sq.jpName || ''}${sq.desc ? '\n' + sq.desc : ''}${sq.memo ? '\n' + sq.memo : ''}`,
                            },
                            [
                              h('div', { key: 'l', className: 'kcsp-batch-qrow-left' }, [
                                sq.chainTotal >= 2
                                  ? h('span', { key: 'st', className: `kcsp-step-pill ${sq.isLimitedTime ? 'limited' : ''}`, title: `任务链第 ${sq.chainStep} / ${sq.chainTotal} 步` }, `${sq.chainStep}/${sq.chainTotal}`)
                                  : null,
                                sq.isLimitedTime
                                  ? h('span', { key: 'p', className: 'kcsp-badge-limited' }, sq.period === 'weekly' ? '⏳ 限时周常' : '⏳ 限时')
                                  : h('span', { key: 'p', className: 'kcsp-badge-perm' }, '常驻新增'),
                                sq.code ? h('span', { key: 'c', style: { color: sq.isLimitedTime ? '#ff9bce' : '#79c0ff', fontWeight: 700, flexShrink: 0 } }, sq.code) : null,
                                h('span', { key: 'n', style: { color: '#e6edf3', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, sq.name),
                                sq.expiryInfo && sq.expiryInfo.state !== 'unknown'
                                  ? h('span', { key: 'ex', className: `kcsp-badge-expiry ${sq.expiryInfo.urgency || ''}` }, sq.expiryInfo.badgeText)
                                  : null,
                                h('span', { key: 'nv', className: 'kcsp-tag', style: { fontSize: '10px', padding: '0 4px' } }, '待核对编成'),
                                sq.liveStatus === 'active'
                                  ? h('span', { key: 'ls', className: 'kcsp-tag ok', style: { fontSize: '10px', padding: '0 4px' } }, '进行中')
                                  : sq.liveStatus === 'unlocked'
                                  ? h('span', { key: 'ls', className: 'kcsp-tag warn', style: { fontSize: '10px', padding: '0 4px' } }, '未接')
                                  : null,
                              ]),
                              h('div', { key: 'r', className: 'kcsp-batch-qrow-right' }, [
                                sq.progressText ? h('span', { key: 'pr', style: { color: '#56d364' } }, sq.progressText) : null,
                                h(
                                  'button',
                                  {
                                    key: 'dt',
                                    className: 'kcsp-text-btn',
                                    style: { fontSize: '10.5px', padding: '1px 6px' },
                                    onClick: () => this.openSyncedQuestDetail(sq.key, sq.isLimitedTime ? 'limited' : 'smart'),
                                  },
                                  '核对详情'
                                ),
                              ]),
                            ]
                          )
                        ),
                      ])
                    : null,
                  locked.length > 0
                    ? h('div', { key: 'lg', style: { marginTop: '7px', fontSize: '11px', color: '#6e7681', lineHeight: 1.5 } }, [
                        `前置未解 · 暂不可叠吃（${locked.length}）：`,
                        locked
                          .map((q) => {
                            const pre = (q.missingPrereqs || []).map((p) => p.code).join('/');
                            return `${q.code} ${q.name}${pre ? `(缺${pre})` : ''}`;
                          })
                          .join('、'),
                      ])
                    : null,
                ])
              : null,
          ]);
        }

        // ==================== 通用 A / B 双模式清爽配装工作区 ====================
        renderAbLoadoutCockpit(config) {
          const {
            filterBarNodes,
            mapItems,
            selectedId,
            onSelectId,
            matchedResult,
            portIndex,
            unhookedQuests,
            source,
            extraTagText,
            headerExtraBtn,
            batchInfo,
            activeCapacity,
            syncedBatchQuests,
          } = config;

          if (!matchedResult) {
            return h('div', { className: 'kcsp-body', style: { padding: '20px' } }, [
              h('div', { key: 'f', style: { marginBottom: '12px' } }, filterBarNodes),
              h('div', { key: 'e', style: { color: '#8b949e' } }, '当前筛选下暂无配装项目。'),
            ]);
          }

          const { template, slotResults, airStatus } = matchedResult;
          const unhooked = unhookedQuests || [];
          const diff = Diff.buildFleetDiffSteps(matchedResult, portIndex, {
            sortMode: this.state.sortMode,
            unhookedQuests: unhooked,
          });

          const airTagText =
            matchedResult.targetAirPower > 0
              ? `制空 ${matchedResult.totalAirPower}/${matchedResult.targetAirPower}`
              : matchedResult.totalAirPower > 0
              ? `制空 ${matchedResult.totalAirPower}`
              : null;
          const fmtShort = cleanFormationText(template.formationAdvice);
          const mapKeyUpper = String(template.map || '').trim().toUpperCase();
          const hasDirectYumemi = mapKeyUpper === 'PVP' || Boolean(MapTemplates.YUMEMI_GUIDE && MapTemplates.YUMEMI_GUIDE.maps[mapKeyUpper]);
          const yumemiUrl = MapTemplates.getYumemiGuideUrl(template.map);
          const yumemiBtnLabel = hasDirectYumemi ? '梦美攻略↗' : '梦美目录↗';
          const yumemiBtnTitle =
            mapKeyUpper === 'PVP'
              ? '打开 NGA 梦美 v3.0「基础知识(含演习等)」对应楼层'
              : hasDirectYumemi
              ? `打开 NGA 梦美 v3.0 攻略【${mapKeyUpper}】对应楼层（含多套路线/配装/带路详解）`
              : '打开 NGA 梦美 v3.0 常规图攻略主楼目录';

          const renderRouteNoteBox = (fontSize) =>
            h('div', { key: 'rn-box', className: 'kcsp-clean-group', style: { padding: '8px 12px', color: '#9da7b3', fontSize: fontSize || '12px', lineHeight: 1.55 } }, [
              h('div', { key: 'tx' }, `${template.speedReq ? template.speedReq + ' — ' : ''}${template.routingNotes || ''}`),
              template.losReq
                ? h('div', { key: 'los', style: { color: '#79c0ff', marginTop: '4px', fontSize: '11.5px' } }, `索敌要求（33式）：${template.losReq}`)
                : null,
              h('div', { key: 'lks', style: { display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px', alignItems: 'center' } }, [
                h('span', { key: 'lb', style: { fontSize: '11px', color: '#7d8590' } }, 'NGA 梦美 v3.0 参考：'),
                h(
                  'button',
                  { key: 'cur', className: 'kcsp-text-btn', style: { fontSize: '11px', padding: '1.5px 7px' }, onClick: () => openExternalUrl(yumemiUrl) },
                  hasDirectYumemi ? `本图楼层(${mapKeyUpper === 'PVP' ? '演习/基础' : mapKeyUpper})↗` : '主楼目录↗'
                ),
                h(
                  'button',
                  { key: 'qs', className: 'kcsp-text-btn', style: { fontSize: '11px', padding: '1.5px 7px' }, onClick: () => openExternalUrl(MapTemplates.YUMEMI_GUIDE.general.quests.url) },
                  '日/周/月/季/年常推荐↗'
                ),
                h(
                  'button',
                  { key: 'rt', className: 'kcsp-text-btn', style: { fontSize: '11px', padding: '1.5px 7px' }, onClick: () => openExternalUrl(MapTemplates.YUMEMI_GUIDE.root) },
                  '主楼制空/索敌总表↗'
                ),
                h(
                  'button',
                  { key: 'all', className: 'kcsp-text-btn', style: { fontSize: '11px', padding: '1.5px 7px', color: '#79c0ff' }, onClick: () => this.setState({ showYumemiModal: true }) },
                  '全 37 图索引'
                ),
              ]),
            ]);

          // ==================== 极简 B 模式：顶部下拉选图 + 左右清爽对开 ====================
          if (this.state.layoutMode === 'B') {
            return h('div', { className: 'kcsp-body' }, [
              h('div', { key: 'bh', className: 'kcsp-modeb-header' }, [
                h('div', { key: 'l', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' } }, [
                  filterBarNodes ? h('div', { key: 'fb', style: { display: 'flex', gap: '3px' } }, filterBarNodes) : null,
                  h(
                    'select',
                    {
                      key: 'sel',
                      className: 'kcsp-target-select',
                      value: String(selectedId),
                      onChange: (e) => onSelectId(e.target.value),
                    },
                    mapItems.map((it) =>
                      h('option', { key: it.id, value: String(it.id) }, `[${it.code}] ${it.name}  (${it.countLabel})`)
                    )
                  ),
                ]),
                h('div', { key: 'r', className: 'kcsp-subtle-pills' }, [
                  airTagText ? h('span', { key: 'air', className: `kcsp-tag ${airStatus.ok ? 'ok' : 'warn'}` }, airTagText) : null,
                  fmtShort ? h('span', { key: 'fmt', className: 'kcsp-tag' }, fmtShort) : null,
                  extraTagText ? h('span', { key: 'ex', className: 'kcsp-tag ok' }, extraTagText) : null,
                  h(
                    'button',
                    {
                      key: 'rn',
                      className: 'kcsp-text-btn',
                      onClick: () => this.setState((p) => ({ showRouteNote: !p.showRouteNote })),
                    },
                    this.state.showRouteNote ? '收起说明' : '带路说明'
                  ),
                  h(
                    'button',
                    {
                      key: 'ym',
                      className: 'kcsp-text-btn',
                      title: yumemiBtnTitle,
                      onClick: () => openExternalUrl(yumemiUrl),
                    },
                    yumemiBtnLabel
                  ),
                  headerExtraBtn || null,
                ]),
              ]),

              h('div', { key: 'bcols', className: 'kcsp-modeb-columns' }, [
                // 左栏：极简待换步骤
                h('div', { key: 'bl', className: 'kcsp-modeb-left kcsp-scroll' }, [
                  this.state.showRouteNote ? renderRouteNoteBox('12px') : null,
                  this.renderBatchQuestsCard(batchInfo, activeCapacity, syncedBatchQuests),
                  this.renderCleanDiffView(diff, matchedResult, batchInfo && this.state.showBatchQuests ? [] : unhooked, source),
                ]),

                // 右栏：6 舰轻量列表（默认仅显示船名与位置，点击展开单船装备）
                h('div', { key: 'br', className: 'kcsp-modeb-right kcsp-scroll' }, [
                  h('div', { key: 'rh', style: { fontSize: '12px', color: '#7d8590', marginBottom: '6px' } }, `推荐阵容（${slotResults.length} 艘 · 点击舰娘查看配装）`),
                  ...slotResults.map((sr) => {
                    if (!sr.ship) {
                      return h('div', { key: sr.slotNumber, className: 'kcsp-mini-roster-row', style: { color: '#ff7b72' } }, `#${sr.slotNumber} ${sr.missingReason}`);
                    }
                    const open = this.state.expandedShipPosB === sr.slotNumber;
                    const allEqs = sr.exEquip ? [...sr.equips, sr.exEquip] : sr.equips;
                    return h(
                      'div',
                      {
                        key: sr.slotNumber,
                        className: 'kcsp-mini-roster-row',
                        onClick: () =>
                          this.setState((p) => ({
                            expandedShipPosB: p.expandedShipPosB === sr.slotNumber ? -1 : sr.slotNumber,
                          })),
                      },
                      [
                        h('div', { key: 't', className: 'kcsp-mini-roster-top' }, [
                          h('span', { key: 'nm', style: { fontWeight: 600, color: '#f0f6fc' } }, `#${sr.slotNumber}  ${sr.ship.zhName}`),
                          h(
                            'span',
                            { key: 'loc', style: { fontSize: '12px', color: sr.shipLocation.isInFleet1 ? '#56d364' : '#79c0ff' } },
                            cleanShipLocShort(sr.shipLocation)
                          ),
                        ]),
                        open
                          ? h(
                              'div',
                              { key: 'eqs', style: { marginTop: '6px', paddingTop: '5px', borderTop: '1px solid rgba(255,255,255,0.05)' } },
                              allEqs.map((er, i) => {
                                const eq = er.equip;
                                const sl = cleanEquipLocShort(er.location);
                                return h('div', { key: i, className: 'kcsp-roster-eq' }, [
                                  h('span', { key: 'l' }, [
                                    `${er.slotIdx === '孔' ? '[孔] ' : ''}${eq ? eq.zhName : er.roleLabel}${eq && eq.starText ? ' ' + eq.starText : ''}`,
                                    er.isFallback
                                      ? h(
                                          'span',
                                          {
                                            key: 'fb',
                                            className: 'kcsp-fb-badge',
                                            title: `原需求：${er.roleLabel}（已降级替补为：${er.actualRoleLabel || '同类装'}）`,
                                          },
                                          '替补'
                                        )
                                      : null,
                                  ]),
                                  h('span', { key: 'r', style: { fontSize: '11px', color: sl.cls === 'other' ? '#e3b341' : '#7d8590' } }, sl.text),
                                ]);
                              })
                            )
                          : null,
                      ]
                    );
                  }),
                ]),
              ]),
            ]);
          }

          // ==================== 分栏 A 模式：左极简海图列 + 右宽敞留白工作区 ====================
          return h('div', { className: 'kcsp-split-a' }, [
            // 左栏：极简单行海图单
            h('div', { key: 'side', className: 'kcsp-sidebar' }, [
              filterBarNodes ? h('div', { key: 'sf', className: 'kcsp-sidebar-filter' }, filterBarNodes) : null,
              h(
                'div',
                { key: 'sl', className: 'kcsp-sidebar-list kcsp-scroll' },
                mapItems.map((it) =>
                  h(
                    'div',
                    {
                      key: it.id,
                      className: `kcsp-map-item ${it.id === selectedId ? 'selected' : ''}`,
                      onClick: () => onSelectId(it.id),
                    },
                    [
                      h('span', { key: 'c', className: 'kcsp-map-code' }, it.code),
                      h('span', { key: 'n', className: 'kcsp-map-name', title: it.name }, it.name),
                      h('span', { key: 'k', className: `kcsp-map-count ${it.hasLimited ? 'limited' : ''}` }, it.countLabel),
                    ]
                  )
                )
              ),
            ]),

            // 右栏：大留白单焦点内容区
            h('div', { key: 'main', className: 'kcsp-main-pane kcsp-scroll' }, [
              h('div', { key: 'in', className: 'kcsp-main-inner' }, [
                // 简洁标题行
                h('div', { key: 'tr', className: 'kcsp-title-row' }, [
                  h('div', { key: 'tl', className: 'kcsp-subtle-pills' }, [
                    h('h2', { key: 'h', className: 'kcsp-h2' }, `${template.map === 'PVP' ? '演习' : template.map}  ${cleanShortTitle(template.title)}`),
                    airTagText ? h('span', { key: 'air', className: `kcsp-tag ${airStatus.ok ? 'ok' : 'warn'}` }, airTagText) : null,
                    fmtShort ? h('span', { key: 'fmt', className: 'kcsp-tag' }, fmtShort) : null,
                    extraTagText ? h('span', { key: 'ex', className: 'kcsp-tag ok' }, extraTagText) : null,
                  ]),
                  h('div', { key: 'tr-ops', className: 'kcsp-subtle-pills' }, [
                    h('div', { key: 'seg', className: 'kcsp-seg' }, [
                      h(
                        'button',
                        {
                          key: 'd',
                          className: `kcsp-seg-btn ${this.state.detailSubView === 'diff' ? 'active' : ''}`,
                          onClick: () => this.setState({ detailSubView: 'diff' }),
                        },
                        diff && diff.totalPendingCount > 0 ? `待换步骤 (${diff.totalPendingCount})` : '待换步骤 (已齐)'
                      ),
                      h(
                        'button',
                        {
                          key: 'r',
                          className: `kcsp-seg-btn ${this.state.detailSubView === 'roster' ? 'active' : ''}`,
                          onClick: () => this.setState({ detailSubView: 'roster' }),
                        },
                        `完整阵容 (${slotResults.length})`
                      ),
                    ]),
                    h(
                      'button',
                      {
                        key: 'rn',
                        className: 'kcsp-text-btn',
                        onClick: () => this.setState((p) => ({ showRouteNote: !p.showRouteNote })),
                      },
                      this.state.showRouteNote ? '收起说明' : '带路说明'
                    ),
                    h(
                      'button',
                      {
                        key: 'ym',
                        className: 'kcsp-text-btn',
                        title: yumemiBtnTitle,
                        onClick: () => openExternalUrl(yumemiUrl),
                      },
                      yumemiBtnLabel
                    ),
                    headerExtraBtn || null,
                  ]),
                ]),

                // 按需展开的带路详情与多吃任务明细
                this.state.showRouteNote ? renderRouteNoteBox('12.5px') : null,
                this.renderBatchQuestsCard(batchInfo, activeCapacity, syncedBatchQuests),

                // 默认仅渲染极简待换步骤；点「完整阵容」才切换看 6 舰全表
                this.state.detailSubView === 'roster'
                  ? this.renderCleanFullRoster(slotResults)
                  : this.renderCleanDiffView(diff, matchedResult, batchInfo && this.state.showBatchQuests ? [] : unhooked, source),
              ]),
            ]),
          ]);
        }

        // ==================== Tab 1：任务统筹（出击 / 工厂拆装合并 / 演习节奏） ====================
        setFactorySelectedIds(nextIds) {
          const uniq = Array.from(new Set(Array.isArray(nextIds) ? nextIds : []));
          safeSaveJson(STORAGE_KEY_FACTORY_SEL, uniq);
          this.setState({ factorySelectedIds: uniq });
        }

        renderQuestSyncNoticeBanner() {
          if (!this.state.questSyncNotice) return null;
          const cls = this.state.questSyncNoticeLevel === 'warn' ? 'warn' : 'notice';
          return h('div', { key: 'qsn', className: `kcsp-sync-strip ${cls}` }, [
            h('span', { key: 'm', style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' } }, this.state.questSyncNotice),
            h('div', { key: 'a', style: { display: 'flex', gap: '6px', flexShrink: 0 } }, [
              this.state.activeTab !== 'quests' || this.state.questSubTab !== 'sync'
                ? h(
                    'button',
                    {
                      key: 'go',
                      className: 'kcsp-text-btn',
                      style: { color: '#79c0ff' },
                      onClick: () => this.openSyncedQuestDetail(null, 'smart'),
                    },
                    '查看同步列表'
                  )
                : null,
              h('button', { key: 'x', className: 'kcsp-text-btn', onClick: () => this.setState({ questSyncNotice: '' }) }, '关闭'),
            ]),
          ]);
        }

        renderSyncToolbarBtn(syncView) {
          const syncedAt = syncView && syncView.state && syncView.state.syncedAt;
          const timeTxt = syncedAt ? QuestSync.formatSyncTime(syncedAt) : '';
          const srcLabel = (syncView && syncView.state && syncView.state.primarySourceLabel) || '';
          const title = syncedAt
            ? `上次同步：${timeTxt}（${srcLabel}，共 ${(syncView.state.stats && syncView.state.stats.total) || 0} 条）· 点击拉取最新任务`
            : '从 kcQuests / 舰娘百科最新任务 拉取最新与限时任务（纯只读）';
          return h(
            'button',
            {
              key: 'qsync',
              className: 'kcsp-text-btn kcsp-sync-btn-primary',
              disabled: Boolean(this.state.syncingQuests),
              title,
              onClick: () => this.handleSyncOnlineQuests(),
            },
            this.state.syncingQuests ? '同步中...' : '同步最新任务'
          );
        }

        renderFactoryPlannerView(portIndex, questRes, rawData, subSwitch, activeCapacity, syncView) {
          const rawQuests = (rawData && rawData.quests) || this.props.quests || {};
          const observedQuests = this.props.observedQuests || (rawData && rawData.observedQuests) || {};
          const extraFactoryQuests = (syncView && syncView.extraFactoryQuests) || [];
          const plan = Factory.buildScrapPlan(
            this.state.factorySelectedIds,
            portIndex,
            rawQuests,
            observedQuests,
            activeCapacity,
            extraFactoryQuests
          );
          const fPeriods = this.state.factoryPeriods || { limited: true, daily: true, weekly: true, monthly: true, quarterly: true, yearly: true, once: true };
          const presentPeriods = new Set(plan.questRows.map((q) => q.period));
          const visibleQuests = plan.questRows.filter((q) => fPeriods[q.period] !== false);
          const scrapGuideUrl = MapTemplates.YUMEMI_GUIDE.general.scrap.url;

          const periodChips = Object.keys(Factory.PERIOD_META)
            .filter((pk) => (pk !== 'limited' && pk !== 'once') || presentPeriods.has(pk))
            .map((pk) => {
              const on = fPeriods[pk] !== false;
              return h(
                'button',
                {
                  key: pk,
                  className: `kcsp-filter-chip ${on ? 'on' : ''}`,
                  onClick: () =>
                    this.setState((p) => ({
                      factoryPeriods: { ...(p.factoryPeriods || fPeriods), [pk]: !on },
                    })),
                },
                Factory.PERIOD_META[pk].label
              );
            });

          const formatScrapChip = (s) => {
            if (s.kind === 'any') return `任意×${s.count}${s.byAction ? '次' : ''}`;
            if (s.kind === 'specific') return `${s.label}×${s.count}`;
            const cm = Factory.SCRAP_CATEGORIES[s.key];
            return `${cm ? cm.label : s.key}×${s.count}`;
          };

          const qMap = (questRes && questRes.questMapById) || {};

          return h('div', { className: 'kcsp-body' }, [
            h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
              h('div', { key: 'l', style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, [
                subSwitch,
                h('div', { key: 'pc', style: { display: 'flex', gap: '2px' } }, periodChips),
              ]),
              h('div', { key: 'r', style: { display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' } }, [
                this.renderSyncToolbarBtn(syncView),
                h(
                  'button',
                  {
                    key: 'sync',
                    className: 'kcsp-text-btn',
                    title: '勾选当前在游戏任务栏已接取的拆装任务',
                    onClick: () => {
                      const actIds = plan.questRows.filter((q) => q.liveStatus === 'active').map((q) => q.id);
                      if (actIds.length > 0) this.setFactorySelectedIds(actIds);
                    },
                  },
                  '同步已接'
                ),
                h('button', { key: 'dw', className: 'kcsp-text-btn', onClick: () => this.setFactorySelectedIds(Factory.getPresetSelectedIds('daily_weekly')) }, '日+周'),
                h('button', { key: 'reg', className: 'kcsp-text-btn', onClick: () => this.setFactorySelectedIds(Factory.getPresetSelectedIds('regular')) }, '常规拆装'),
                h('button', { key: 'clr', className: 'kcsp-text-btn', onClick: () => this.setFactorySelectedIds([]) }, '清空'),
                h(
                  'button',
                  {
                    key: 'sc',
                    className: 'kcsp-text-btn',
                    style: { color: '#79c0ff' },
                    onClick: () => this.setState({ activeTab: 'locator', locatorMode: 'scrap' }),
                  },
                  '去断舍离'
                ),
                h('button', { key: 'ym', className: 'kcsp-text-btn', onClick: () => openExternalUrl(scrapGuideUrl) }, '梦美3楼↗'),
              ]),
            ]),
            this.renderQuestSyncNoticeBanner(),

            h('div', { key: 'cols', className: 'kcsp-modeb-columns', style: { gridTemplateColumns: 'minmax(0, 1.05fr) minmax(0, 0.95fr)' } }, [
              // 左栏：21 项周期拆装备任务勾选表
              h('div', { key: 'l', className: 'kcsp-modeb-left kcsp-scroll' }, [
                h('div', { key: 'lh', className: 'kcsp-section-head', style: { marginTop: 0 } }, [
                  h('span', { key: 't' }, `勾选要同时接取的拆装任务（共 ${visibleQuests.length} 项）`),
                  h('span', { key: 's' }, '同拆共享废弃计数'),
                ]),
                h(
                  'div',
                  { key: 'ql', className: 'kcsp-clean-group' },
                  visibleQuests.map((q) => {
                    const pm = Factory.PERIOD_META[q.period] || { label: q.period, badgeColor: '#6e7681' };
                    const isDone = q.liveStatus === 'completed';
                    const isActive = q.liveStatus === 'active';
                    return h(
                      'div',
                      {
                        key: q.id,
                        className: `kcsp-ev-row ${isDone ? 'done' : ''}`,
                        style: { cursor: 'pointer', alignItems: 'flex-start' },
                        title: `${q.jpName}\n${q.note}${q.secretaryLabel ? '\n秘书舰：' + q.secretaryLabel : ''}\n奖励：${q.reward}`,
                        onClick: () => {
                          const cur = this.state.factorySelectedIds || [];
                          this.setFactorySelectedIds(q.selected ? cur.filter((id) => id !== q.id) : [...cur, q.id]);
                        },
                      },
                      [
                        h('div', { key: 'left', style: { display: 'flex', alignItems: 'flex-start', gap: '8px', minWidth: 0, flex: 1 } }, [
                          h('span', { key: 'ck', className: `kcsp-ev-check ${q.selected ? 'on' : ''}`, style: { marginTop: '1px' } }, q.selected ? '✓' : ''),
                          h('div', { key: 'info', style: { minWidth: 0, flex: 1 } }, [
                            h('div', { key: 'top', style: { display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' } }, [
                              h('span', { key: 'p', className: 'kcsp-period-badge', style: { background: pm.badgeColor } }, q.month ? `年常·${q.month}月` : pm.label),
                              h('span', { key: 'nm', style: { fontWeight: 600, color: '#e6edf3' } }, q.name),
                              q.isSynced
                                ? q.isLimitedTime
                                  ? h('span', { key: 'syn', className: 'kcsp-badge-limited', title: '在线同步限时任务，请核对原文后废弃' }, '⏳ 限时·待核对')
                                  : h('span', { key: 'syn', className: 'kcsp-badge-perm', title: '来自在线任务同步保守解析，请核对原文后废弃' }, '常驻同步·待核对')
                                : null,
                              q.isSynced && q.expiryInfo && q.expiryInfo.state !== 'unknown'
                                ? h('span', { key: 'ex', className: `kcsp-badge-expiry ${q.expiryInfo.urgency || ''}` }, q.expiryInfo.badgeText)
                                : null,
                              q.isConversion
                                ? h('span', { key: 'cv', className: 'kcsp-tag', style: { fontSize: '10px', padding: '0 4px' } }, '转换/上交')
                                : null,
                              isActive
                                ? h('span', { key: 'st', className: 'kcsp-tag ok', style: { fontSize: '10px', padding: '0 4px' } }, '进行中')
                                : q.liveLabel && q.liveStatus !== 'unknown'
                                ? h('span', { key: 'st', className: 'kcsp-tag warn', style: { fontSize: '10px', padding: '0 4px' } }, q.liveLabel)
                                : null,
                            ]),
                            h('div', { key: 'chips', style: { display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '3px', fontSize: '11px' } }, [
                              ...(q.scraps || []).map((s, si) =>
                                h('span', { key: `s${si}`, style: { color: '#79c0ff', background: 'rgba(56,139,253,0.1)', padding: '0 5px', borderRadius: '4px' } }, formatScrapChip(s))
                              ),
                              ...(q.prepare || []).map((pr, pi) =>
                                h('span', { key: `p${pi}`, style: { color: '#e3b341', background: 'rgba(210,153,34,0.12)', padding: '0 5px', borderRadius: '4px' } }, `留:${pr.key}×${pr.count}`)
                              ),
                              ...(q.resources || []).map((rs, ri) =>
                                h('span', { key: `r${ri}`, style: { color: '#8b949e' } }, `${rs.label}-${rs.amount}`)
                              ),
                            ]),
                            h('div', { key: 'rw', style: { fontSize: '11px', color: '#7d8590', marginTop: '1px' } }, `奖：${q.reward}`),
                          ]),
                        ]),
                        q.isSynced && q.syncKey
                          ? h(
                              'button',
                              {
                                key: 'rm',
                                className: 'kcsp-text-btn',
                                style: { fontSize: '11px', padding: '0 5px', flexShrink: 0 },
                                title: '从工厂拆装列表移除该同步任务',
                                onClick: (e) => {
                                  if (e && e.stopPropagation) e.stopPropagation();
                                  this.toggleSyncedFactoryQuest({ key: q.syncKey });
                                },
                              },
                              '×'
                            )
                          : null,
                      ]
                    );
                  })
                ),
              ]),

              // 右栏：合并后的最优废弃清单 + 上交清单 + 其他非拆装叠吃
              h('div', { key: 'r', className: 'kcsp-modeb-right kcsp-scroll' }, [
                h('div', { key: 'kpis', className: 'kcsp-ev-kpis', style: { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' } }, [
                  h('div', { key: 'k1', className: 'kcsp-ev-kpi' }, [
                    h('div', { key: 'l', className: 'kcsp-ev-kpi-label' }, '已选拆装任务'),
                    h('div', { key: 'v', className: 'kcsp-ev-kpi-val', style: { color: plan.selectedCount > plan.activeCapacity ? '#e3b341' : '#f0f6fc' } }, `${plan.selectedCount} 个`),
                    h('div', { key: 's', className: 'kcsp-ev-kpi-sub' }, `任务栏上限 ${plan.activeCapacity} 格`),
                  ]),
                  h('div', { key: 'k2', className: 'kcsp-ev-kpi' }, [
                    h('div', { key: 'l', className: 'kcsp-ev-kpi-label' }, '合并后最少需拆'),
                    h('div', { key: 'v', className: 'kcsp-ev-kpi-val', style: { color: '#79c0ff' } }, `${plan.optimalTotal} 件`),
                    h('div', { key: 's', className: 'kcsp-ev-kpi-sub' }, plan.hasByAction ? `分 ${plan.optimalTotal} 次单件拆` : '可与 Fw1 同勾'),
                  ]),
                  h('div', { key: 'k3', className: 'kcsp-ev-kpi' }, [
                    h('div', { key: 'l', className: 'kcsp-ev-kpi-label' }, '相比分开拆省下'),
                    h('div', { key: 'v', className: 'kcsp-ev-kpi-val', style: { color: plan.savedTotal > 0 ? '#56d364' : '#9da7b3' } }, `省 ${plan.savedTotal} 件`),
                    h('div', { key: 's', className: 'kcsp-ev-kpi-sub' }, `原合计 ${plan.naiveTotal} 件`),
                  ]),
                ]),

                ...plan.warnings.map((w, wi) =>
                  h('div', { key: `fw_${wi}`, className: `kcsp-notice ${w.level === 'danger' ? 'danger' : w.level === 'info' ? 'info' : ''}`, style: { fontSize: '11.5px', padding: '5px 9px', marginBottom: '6px' } }, w.text)
                ),

                plan.selectedCount === 0
                  ? h('div', { key: 'emp', className: 'kcsp-notice info' }, '请在左侧勾选想一起做的拆装备任务（或点上方「日+周 / 常规拆装」一键试算）。')
                  : h('div', { key: 'plan' }, [
                      // ① 指定名称装备（先拆）
                      plan.specificPlan.length > 0
                        ? h('div', { key: 'sp' }, [
                            h('div', { key: 'h', className: 'kcsp-section-head' }, '① 先拆指定名称装备（自动计入对应大类）'),
                            h(
                              'div',
                              { key: 'g', className: 'kcsp-clean-group' },
                              plan.specificPlan.map((sp) =>
                                h('div', { key: sp.key, className: 'kcsp-ev-row', title: `覆盖：${sp.quests.join('、')}\n分类：${sp.groupLabel}${sp.recipe ? '\n开发参考：' + sp.recipe : ''}` }, [
                                  h('div', { key: 'l', style: { minWidth: 0, flex: 1 } }, [
                                    h('div', { key: 'nm', style: { fontWeight: 600 } }, [
                                      `${sp.label} `,
                                      h('span', { key: 'c', style: { color: '#79c0ff' } }, `×${sp.count}`),
                                      sp.savedWithin > 0
                                        ? h('span', { key: 'sv', style: { color: '#56d364', fontSize: '11px', marginLeft: '5px' } }, `省${sp.savedWithin}`)
                                        : null,
                                      sp.keepNeed > 0
                                        ? h('span', { key: 'kp', style: { color: '#e3b341', fontSize: '11px', marginLeft: '5px' } }, `另留${sp.keepNeed}勿拆`)
                                        : null,
                                    ]),
                                    h('div', { key: 'sb', style: { fontSize: '11px', color: '#7d8590', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, `归入「${sp.categoryLabel}」· 覆盖 ${sp.quests.length} 任务`),
                                  ]),
                                  h('div', { key: 'r', style: { fontSize: '11px', textAlign: 'right', flexShrink: 0, color: sp.shortfall === 0 ? '#56d364' : '#e3b341' } }, [
                                    sp.shortfall === 0 ? `未锁★0:${sp.stockUnlocked} ✓` : `未锁★0:${sp.stockUnlocked} (缺${sp.shortfall})`,
                                    sp.stockLocked > 0 ? h('div', { key: 'lk', style: { color: '#7d8590' } }, `另已锁:${sp.stockLocked}`) : null,
                                  ]),
                                ])
                              )
                            ),
                          ])
                        : null,

                      // ② 装备大类
                      plan.categoryPlan.length > 0
                        ? h('div', { key: 'cp' }, [
                            h('div', { key: 'h', className: 'kcsp-section-head' }, '② 再补齐装备大类（已扣除上面指定装）'),
                            h(
                              'div',
                              { key: 'g', className: 'kcsp-clean-group' },
                              plan.categoryPlan.map((cp) => {
                                const savedCat = cp.naiveSum - cp.count;
                                const fullyCovered = cp.count === 0;
                                return h('div', { key: cp.key, className: `kcsp-ev-row ${fullyCovered ? 'done' : ''}`, title: `覆盖：${cp.quests.join('、')}\n廃棄分类：${cp.groupLabel}\n开发参考：${cp.recipe}` }, [
                                  h('div', { key: 'l', style: { minWidth: 0, flex: 1 } }, [
                                    h('div', { key: 'nm', style: { fontWeight: 600 } }, [
                                      `${cp.label} `,
                                      h('span', { key: 'c', style: { color: fullyCovered ? '#56d364' : '#79c0ff' } }, fullyCovered ? '已由指定装覆盖' : `×${cp.count}`),
                                      savedCat > 0
                                        ? h('span', { key: 'sv', style: { color: '#56d364', fontSize: '11px', marginLeft: '5px' } }, `省${savedCat}`)
                                        : null,
                                    ]),
                                    h('div', { key: 'sb', style: { fontSize: '11px', color: '#7d8590', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, `${cp.groupLabel}${cp.coveredBySpecific > 0 ? ` · 指定装已含${cp.coveredBySpecific}` : ''} · 覆盖 ${cp.quests.length} 任务`),
                                  ]),
                                  h('div', { key: 'r', style: { fontSize: '11px', flexShrink: 0, color: fullyCovered || cp.stockUnlocked >= Math.max(cp.maxCount, cp.coveredBySpecific) ? '#56d364' : '#e3b341' } }, fullyCovered ? '无需另拆' : `未锁★0:${cp.stockUnlocked}`),
                                ]);
                              })
                            ),
                          ])
                        : null,

                      // ③ 任意装备补齐 (Fw1)
                      plan.anyPlan
                        ? h('div', { key: 'ap', className: 'kcsp-clean-group', style: { padding: '6px 12px', fontSize: '12px' } }, [
                            h('strong', { key: 't' }, '③ 任意狗粮补齐（Fw1 24次）：'),
                            plan.anyPlan.extraCount > 0
                              ? h('span', { key: 'v', style: { color: '#79c0ff', fontWeight: 600 } }, `再拆 ${plan.anyPlan.extraCount} 件任意狗粮`)
                              : h('span', { key: 'v', style: { color: '#56d364', fontWeight: 600 } }, '以上指定/大类已满 24 次，无需另拆！'),
                            h('span', { key: 's', style: { color: '#7d8590', marginLeft: '6px', fontSize: '11px' } }, `（已覆盖 ${plan.anyPlan.coveredByTyped}/${plan.anyPlan.maxCount}）`),
                          ])
                        : null,

                      // ④ 保留上交与消耗资源（累加，勿拆！）
                      plan.preparePlan.length > 0 || plan.resourcePlan.length > 0
                        ? h('div', { key: 'pp' }, [
                            h('div', { key: 'h', className: 'kcsp-section-head' }, '④ 需保留上交的装备与资源（累加 · 勿拆！）'),
                            h('div', { key: 'g', className: 'kcsp-clean-group' }, [
                              ...plan.preparePlan.map((pr) =>
                                h('div', { key: pr.key, className: 'kcsp-ev-row', title: `需求：${pr.quests.join('、')}` }, [
                                  h('span', { key: 'l', style: { fontWeight: 600, color: '#e3b341' } }, `${pr.label} ×${pr.totalCount}`),
                                  h('span', { key: 'r', style: { fontSize: '11px', color: pr.shortfall === 0 ? '#56d364' : '#ff7b72' } }, `未锁★0:${pr.stockUnlocked}${pr.stockLocked > 0 ? ` / 锁:${pr.stockLocked}` : ''}`),
                                ])
                              ),
                              plan.resourcePlan.length > 0
                                ? h('div', { key: 'res', style: { padding: '5px 0', fontSize: '11.5px', color: '#9da7b3', display: 'flex', flexWrap: 'wrap', gap: '8px' } },
                                    plan.resourcePlan.map((rs) => h('span', { key: rs.key }, `${rs.label} -${rs.totalAmount}`))
                                  )
                                : null,
                            ]),
                          ])
                        : null,

                      h('div', { key: 'safe', style: { fontSize: '11px', color: '#6e7681', marginBottom: '8px' } }, '安全说明：库存仅统计「空闲 + 未上锁 + ★0」装备，绝不计入穿戴中或带星装备；悬停条目可看开发公式与覆盖任务。'),
                    ]),

                // ⑤ 可折叠：其他工厂流水线 / 近代化 / 远征叠吃
                h('div', { key: 'oth', className: 'kcsp-batch-card' }, [
                  h(
                    'button',
                    {
                      key: 'bar',
                      className: 'kcsp-batch-bar',
                      onClick: () => this.setState((p) => ({ showFactoryOther: !p.showFactoryOther })),
                    },
                    [
                      h('span', { key: 'l', className: 'kcsp-batch-bar-left' }, [
                        h('span', { key: 'a', style: { color: '#79c0ff' } }, this.state.showFactoryOther ? '▾' : '▸'),
                        h('strong', { key: 't' }, '其他叠吃：工厂日常流水线 / 近代化 / 远征'),
                      ]),
                      h('span', { key: 'r', className: 'kcsp-batch-bar-right' }, this.state.showFactoryOther ? '收起' : '展开'),
                    ]
                  ),
                  this.state.showFactoryOther
                    ? h('div', { key: 'bd', className: 'kcsp-batch-body' },
                        plan.otherGroups.map((og) =>
                          h('div', { key: og.id, style: { marginBottom: '7px' } }, [
                            h('div', { key: 't', style: { fontWeight: 600, color: '#e6edf3', marginBottom: '2px' } }, og.title),
                            h('div', { key: 'p', style: { color: '#9da7b3', fontSize: '11.5px', lineHeight: 1.5, marginBottom: '3px' } }, og.tip),
                            h('div', { key: 'qs', style: { display: 'flex', flexWrap: 'wrap', gap: '4px' } },
                              og.questIds
                                .map((qid) => qMap[qid])
                                .filter(Boolean)
                                .map((q) =>
                                  h(
                                    'span',
                                    {
                                      key: q.api_no,
                                      className: `kcsp-tag ${q.status === 'completed' ? '' : q.status === 'active' ? 'ok' : q.status === 'unlocked' ? 'warn' : ''}`,
                                      style: { fontSize: '10.5px', padding: '0 5px', opacity: q.status === 'completed' ? 0.4 : 1 },
                                      title: `${q.name}（${q.status}）`,
                                    },
                                    `${q.code}${q.status === 'completed' ? '✓' : q.status === 'active' ? '●' : ''}`
                                  )
                                )
                            ),
                          ])
                        )
                      )
                    : null,
                ]),
              ]),
            ]),
          ]);
        }

        renderPlannerTab(planResult, portIndex, source, questRes, rawData, syncView) {
          const { batches } = planResult;
          const sortieBatches = batches.filter((b) => b.map !== 'PVP');
          const pvpBatches = batches.filter((b) => b.map === 'PVP');
          const sub = this.state.plannerSubTab || 'sortie';
          const activeCapacity = planResult.activeCapacity || (questRes && questRes.activeCapacity) || 6;
          const candidatesByMap = (syncView && syncView.plannerCandidatesByMap) || {};
          const extraFactoryCount = (syncView && syncView.extraFactoryQuests && syncView.extraFactoryQuests.length) || 0;

          const subSwitch = h(
            'div',
            { key: 'pss', className: 'kcsp-seg' },
            [
              ['sortie', `出击 (${sortieBatches.length})`],
              ['factory', extraFactoryCount > 0 ? `工厂拆装 (+${extraFactoryCount})` : '工厂拆装'],
              ['pvp', `演习 (${pvpBatches.length})`],
            ].map(([k, lbl]) =>
              h(
                'button',
                {
                  key: k,
                  className: `kcsp-seg-btn ${sub === k ? 'active' : ''}`,
                  onClick: () => this.setState({ plannerSubTab: k }),
                },
                lbl
              )
            )
          );

          if (sub === 'factory') {
            return this.renderFactoryPlannerView(portIndex, questRes, rawData, subSwitch, activeCapacity, syncView);
          }

          const filteredBatches = sub === 'pvp' ? pvpBatches : sortieBatches;
          const activeBatch =
            filteredBatches.find((b) => b.batchId === this.state.selectedBatchId) ||
            filteredBatches[0] ||
            null;

          const matchedLoadout = activeBatch
            ? Loadout.matchTemplateToPort(activeBatch.template, portIndex, {
                sortMode: this.state.sortMode,
              })
            : null;

          const periodNodes = Object.keys(Constants.PERIOD_META).map((pk) => {
            const on = this.state.enabledPeriods[pk];
            return h(
              'button',
              {
                key: pk,
                className: `kcsp-filter-chip ${on ? 'on' : ''}`,
                onClick: () => this.togglePeriod(pk),
              },
              Constants.PERIOD_META[pk].label
            );
          });

          const mapItems = filteredBatches.map((b) => {
            const list = candidatesByMap[b.map] || [];
            const limCnt = list.filter((e) => e.isLimitedTime).length;
            const permCnt = list.length - limCnt;
            let countLabel = `${b.stackCount}吃`;
            if (limCnt > 0) countLabel = `${b.stackCount}吃 · ⏳${limCnt}限时`;
            else if (permCnt > 0) countLabel = `${b.stackCount}吃 · +${permCnt}新`;
            return {
              id: b.batchId,
              code: b.map === 'PVP' ? '演习' : b.map,
              name: cleanShortTitle(b.title),
              countLabel,
              hasLimited: limCnt > 0,
            };
          });

          const activeSyncedQuests = activeBatch ? candidatesByMap[activeBatch.map] || [] : [];
          const existingSortieMaps = new Set(sortieBatches.map((b) => b.map));
          const orphanMapEntries = [];
          if (sub === 'sortie') {
            Object.keys(candidatesByMap).forEach((mc) => {
              if (mc === 'PVP' || existingSortieMaps.has(mc)) return;
              const list = candidatesByMap[mc] || [];
              if (list.length > 0) {
                orphanMapEntries.push({
                  mapCode: mc,
                  quests: list,
                  hasLimited: list.some((e) => e.isLimitedTime),
                });
              }
            });
            orphanMapEntries.sort((a, b) => {
              if (a.hasLimited !== b.hasLimited) return a.hasLimited ? -1 : 1;
              const ord = QuestSync.compareByNaturalOrder(a.quests[0], b.quests[0]);
              if (ord !== 0) return ord;
              const [a1, a2] = a.mapCode.split('-').map(Number);
              const [b1, b2] = b.mapCode.split('-').map(Number);
              return a1 !== b1 ? a1 - b1 : a2 - b2;
            });
          }

          const pvpRhythm = sub === 'pvp' ? Factory.buildPvpRhythmGuide(questRes) : null;
          const cockpit = this.renderAbLoadoutCockpit({
            filterBarNodes: null,
            mapItems,
            selectedId: activeBatch ? activeBatch.batchId : '',
            onSelectId: (id) => this.setState({ selectedBatchId: id }),
            matchedResult: matchedLoadout,
            portIndex,
            unhookedQuests: activeBatch ? activeBatch.unhookedQuests : [],
            source,
            extraTagText: null,
            batchInfo: activeBatch,
            activeCapacity,
            syncedBatchQuests: activeSyncedQuests,
          });

          return h('div', { className: 'kcsp-body' }, [
            h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
              h('div', { key: 'l', style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, [
                subSwitch,
                h('div', { key: 'pn', style: { display: 'flex', gap: '2px' } }, periodNodes),
              ]),
              h('div', { key: 'r', style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } }, [
                syncView && syncView.latestLimitedCount > 0
                  ? h(
                      'button',
                      {
                        key: 'lim',
                        className: 'kcsp-text-btn limited',
                        title: '查看当前正在进行的期间限定任务（按前置链排序）',
                        onClick: () => this.openSyncedQuestDetail(null, 'limited'),
                      },
                      `⏳ 限时 (${syncView.latestLimitedCount})`
                    )
                  : null,
                syncView && syncView.badgeCount > 0
                  ? h(
                      'button',
                      {
                        key: 'unc',
                        className: 'kcsp-text-btn warn',
                        title: '检测到游戏任务栏中有内置库尚未收录的任务，点击查看',
                        onClick: () => this.openSyncedQuestDetail(null, 'live'),
                      },
                      `未收录 ${syncView.badgeCount}`
                    )
                  : null,
                this.renderSyncToolbarBtn(syncView),
                sub === 'pvp'
                  ? h(
                      'button',
                      {
                        key: 'pr',
                        className: 'kcsp-text-btn',
                        onClick: () => this.setState((p) => ({ showPvpRhythm: !p.showPvpRhythm })),
                      },
                      this.state.showPvpRhythm ? '收起演习节奏' : '演习节奏提示'
                    )
                  : null,
                sub === 'pvp'
                  ? h(
                      'button',
                      {
                        key: 'pg',
                        className: 'kcsp-text-btn',
                        onClick: () => openExternalUrl(MapTemplates.YUMEMI_GUIDE.general.basics.url),
                      },
                      '梦美4楼(演习)↗'
                    )
                  : h(
                      'button',
                      {
                        key: 'ymq',
                        className: 'kcsp-text-btn',
                        onClick: () => openExternalUrl(MapTemplates.YUMEMI_GUIDE.general.quests.url),
                      },
                      '梦美任务总表↗'
                    ),
              ]),
            ]),
            this.renderQuestSyncNoticeBanner(),
            orphanMapEntries.length > 0
              ? h('div', { key: 'orph', className: 'kcsp-sync-strip' }, [
                  h('div', { key: 'l', style: { display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' } }, [
                    h('span', { key: 't', style: { color: orphanMapEntries.some((o) => o.hasLimited) ? '#ff9bce' : '#79c0ff', fontWeight: 600 } }, '⏳ 限时/新增额外海图（当前无周期任务）：'),
                    ...orphanMapEntries.slice(0, 8).map((om) => {
                      const firstCode = (om.quests[0] && om.quests[0].code) || '';
                      return h(
                        'button',
                        {
                          key: om.mapCode,
                          className: `kcsp-sync-map-pill ${om.hasLimited ? 'limited' : ''}`,
                          title: om.quests.map((q) => `${q.isLimitedTime ? '[限时] ' : '[常驻] '}${q.code || ''} ${q.name}`).join('\n'),
                          onClick: () => this.jumpToMapOrSyncDetail(om.mapCode, om.quests[0].key),
                        },
                        om.hasLimited
                          ? `⏳ ${om.mapCode}${firstCode ? ` (${firstCode})` : ` (${om.quests.length}限时)`}`
                          : `${om.mapCode}${firstCode ? ` (${firstCode})` : ` (+${om.quests.length}新)`}`
                      );
                    }),
                  ]),
                  h('button', { key: 'm', className: 'kcsp-text-btn', onClick: () => this.openSyncedQuestDetail(null, 'smart') }, '管理'),
                ])
              : null,
            sub === 'pvp' && pvpRhythm && this.state.showPvpRhythm
              ? h('div', { key: 'prb', style: { flex: '0 0 auto', padding: '7px 14px', background: '#121a24', borderBottom: '1px solid rgba(255,255,255,0.06)', fontSize: '12px', color: '#9da7b3', lineHeight: 1.55 } }, [
                  h('div', { key: 'rn', style: { color: '#79c0ff', fontWeight: 600, marginBottom: '2px' } }, pvpRhythm.refreshNote),
                  ...pvpRhythm.steps.map((st, i) => h('div', { key: i }, st)),
                ])
              : null,
            cockpit,
          ]);
        }

        // ==================== Tab 2：限时活动（通用道具账本 + 秋刀鱼专属渔场/查渔具） ====================
        renderSauryTab(portIndex, questRes, rawData, source, eventEvalPack) {
          const evState = this.state.eventState || EventTracker.createDefaultEventState();
          const events = evState.events || [];
          const curEvent = events.find((e) => e.id === evState.activeEventId) || events[0];
          const evalRes =
            (eventEvalPack && curEvent && eventEvalPack.byId[curEvent.id]) ||
            (curEvent
              ? EventTracker.evaluateEvent(curEvent, {
                  useitems: (rawData && rawData.useitems) || this.props.useitems || {},
                  $useitems: (rawData && rawData.$useitems) || this.props.$useitems || {},
                  quests: (rawData && rawData.quests) || this.props.quests || {},
                  observedQuests: this.props.observedQuests || (rawData && rawData.observedQuests) || {},
                  progress: evState.progressByEvent && evState.progressByEvent[curEvent.id],
                })
              : null);

          const isSaury = Boolean(curEvent && curEvent.kind === 'saury');
          const rawSub = this.state.saurySubTab === 'cook' ? 'ledger' : this.state.saurySubTab;
          const activeSub = !isSaury && (rawSub === 'hunt' || rawSub === 'gear') ? 'ledger' : rawSub;

          const eventSelect = h(
            'select',
            {
              key: 'evsel',
              className: 'kcsp-quiet-select',
              style: { fontWeight: 600, color: '#f0f6fc', maxWidth: '190px' },
              value: curEvent ? curEvent.id : '',
              onChange: (e) => {
                const nextId = e.target.value;
                this.updateEventState((cur) => ({ ...cur, activeEventId: nextId }));
                this.setState({ editingEventCount: false });
              },
            },
            events.map((ev) =>
              h('option', { key: ev.id, value: ev.id }, `${ev.icon} ${ev.name}${ev.enabled ? ' · 追踪中' : ' · 已暂停'}`)
            )
          );

          const subTabs = [
            ['ledger', '道具账本'],
            ...(isSaury
              ? [
                  ['hunt', '渔场配装'],
                  ['gear', '查渔具'],
                ]
              : []),
            ['settings', '提醒设置'],
          ];

          const subSwitch = h(
            'div',
            { key: 'ss', className: 'kcsp-seg' },
            subTabs.map(([k, lbl]) =>
              h(
                'button',
                {
                  key: k,
                  className: `kcsp-seg-btn ${activeSub === k ? 'active' : ''}`,
                  onClick: () => this.setState({ saurySubTab: k }),
                },
                lbl
              )
            )
          );

          // 秋刀鱼专属子页：查渔具
          if (activeSub === 'gear') {
            const audit = Saury.auditPortSauryGear(portIndex, this.state.sortMode);
            const cats = [
              ['active_sonar', `三式探信仪 (${audit.counts.activeSonar})`],
              ['searchlight', `探照灯 (${audit.counts.searchlight})`],
              ['lookout', `见张员 (${audit.counts.lookout})`],
              ['aircraft', `探鱼飞机 (${audit.counts.aircraft})`],
              ['trap_passive_sonar', `四式/九三式无效水听 (${audit.counts.passiveSonarTrap})`],
            ];
            const rows = audit.groups[this.state.sauryGearCat] || [];

            return h('div', { className: 'kcsp-body' }, [
              h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
                h('div', { key: 'l', style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, [eventSelect, subSwitch]),
                h(
                  'div',
                  { key: 'cats', style: { display: 'flex', flexWrap: 'wrap', gap: '4px' } },
                  cats.map(([ck, clbl]) =>
                    h(
                      'button',
                      {
                        key: ck,
                        className: `kcsp-filter-chip ${this.state.sauryGearCat === ck ? 'on' : ''}`,
                        onClick: () => this.setState({ sauryGearCat: ck }),
                      },
                      clbl
                    )
                  )
                ),
              ]),
              h('div', { key: 'lw', className: 'kcsp-list-wrap kcsp-scroll' }, [
                this.state.sauryGearCat === 'trap_passive_sonar'
                  ? h('div', { key: 'w', className: 'kcsp-notice' }, '被动听音机（四式/九三式）对秋刀鱼掉率为 0 加成，捞鱼时请改带三式水中探信仪。')
                  : null,
                ...rows.map((r) => {
                  const sl = cleanEquipLocShort(r.location);
                  return h('div', { key: r.equip.rosterId, className: 'kcsp-list-row' }, [
                    h('span', { key: 'nm', style: { fontWeight: 600 } }, `${r.equip.zhName}${r.equip.starText ? ' ' + r.equip.starText : ''}`),
                    h('span', { key: 'loc', className: `kcsp-where ${sl.cls}` }, r.location.badgeText),
                  ]);
                }),
              ]),
            ]);
          }

          // 秋刀鱼专属子页：渔场配装
          if (activeSub === 'hunt') {
            const curSauryTpl =
              Saury.SAURY_TEMPLATE_BY_ID[this.state.selectedSauryId] ||
              Saury.SAURY_TEMPLATES[0];
            const matchedSaury = Loadout.matchTemplateToPort(curSauryTpl, portIndex, {
              sortMode: this.state.sortMode,
            });
            const fleetEval = Saury.evaluateMatchedSauryFleet(matchedSaury);
            const unhookedForSaury = (curSauryTpl.compatibleQuests || [])
              .map((qid) => questRes.questMapById[qid])
              .filter((q) => q && q.status === 'unlocked');

            const mapItems = Saury.SAURY_TEMPLATES.map((stpl, idx) => ({
              id: stpl.id,
              code: stpl.map,
              name: cleanShortTitle(stpl.title),
              countLabel: `#${idx + 1}`,
            }));

            const cockpit = this.renderAbLoadoutCockpit({
              filterBarNodes: null,
              mapItems,
              selectedId: curSauryTpl.id,
              onSelectId: (id) => this.setState({ selectedSauryId: id }),
              matchedResult: matchedSaury,
              portIndex,
              unhookedQuests: unhookedForSaury,
              source,
              extraTagText: fleetEval ? `渔具 ${fleetEval.totalEffective}件 · 零爆雷` : null,
            });

            return h('div', { className: 'kcsp-body' }, [
              h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
                h('div', { key: 'l', style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, [eventSelect, subSwitch]),
                evalRes
                  ? h(
                      'span',
                      { key: 'r', style: { fontSize: '12px', color: evalRes.shortfallMust > 0 ? '#e3b341' : '#56d364', fontWeight: 600 } },
                      `${curEvent.icon} ${evalRes.pillText}`
                    )
                  : null,
              ]),
              cockpit,
            ]);
          }

          // 通用子页：提醒设置
          if (activeSub === 'settings') {
            const settings = Object.assign({}, EventTracker.DEFAULT_REMINDER_SETTINGS, evState.reminderSettings || {});
            const notifPerm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
            const toggleSetting = (key) => {
              const nextVal = !settings[key];
              if (
                key === 'enableSystemNotify' &&
                nextVal &&
                typeof Notification !== 'undefined' &&
                Notification.permission === 'default' &&
                typeof Notification.requestPermission === 'function'
              ) {
                try {
                  Notification.requestPermission();
                } catch (_e) {
                  // ignore
                }
              }
              this.updateEventState((cur) => ({
                ...cur,
                reminderSettings: { ...EventTracker.DEFAULT_REMINDER_SETTINGS, ...(cur.reminderSettings || {}), [key]: nextVal },
              }));
            };

            const rows = [
              ['showTopbarCapsule', '顶栏常驻进度胶囊', '启用活动后，在插件顶栏持续显示「当前/目标 · 差额 · 剩余天数」，切任何页签都可见'],
              ['enablePopups', '主动弹窗提醒（总开关）', '触发时在插件顶部常驻提醒条与系统通知展示，需手动点击关闭（不会自动消失）；已截止活动自动静默'],
              ['enableSystemNotify', '同步发送系统通知（macOS / Electron）', `优先调用 Poi 原生通知（请求常驻交互），否则回退浏览器 Notification（当前权限：${notifPerm}）`],
              ['dailyFirstPort', '每日首次回港提醒', '每天第一次回到母港时提示当日缺口与日均需刷数量'],
              ['deadline72h', '截止前 72 小时预警', '距离设定截止时间不足 3 天且仍有必拿缺口时提醒'],
              ['deadline24h', '截止前 24 小时强提醒', '距离截止不足 24 小时且仍有必拿缺口时红色强提醒（截止后自动停止）'],
              ['targetReached', '达标提醒', '道具增加并刚好凑齐「保底必拿」或「全换毕业」时提醒领奖/兑换'],
              ['warnEarlySpend', '提前消耗预警', '未清完任务且非刚交任务时检测到道具减少，立即提醒防误换/误料理'],
            ];

            return h('div', { className: 'kcsp-body' }, [
              h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
                h('div', { key: 'l', style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, [eventSelect, subSwitch]),
                h('div', { key: 'r', style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, [
                  h(
                    'button',
                    {
                      key: 'test',
                      className: 'kcsp-text-btn',
                      style: { background: 'rgba(56, 139, 253, 0.16)', color: '#79c0ff', fontWeight: 600 },
                      onClick: () => {
                        const target = evalRes;
                        this.dispatchEventNotification(
                          {
                            key: `test_${Date.now()}`,
                            eventId: curEvent ? curEvent.id : '',
                            level: target && target.urgency === 'danger' ? 'danger' : 'info',
                            title: target ? `${target.event.icon} 测试提醒 · ${target.event.name}` : '测试提醒 · 限时活动',
                            body: target
                              ? `当前进度 ${target.overallCoveredMust}/${target.overallTotalMust} ${target.unit}，必拿差 ${target.shortfallMust} ${target.unit}（${target.timeLeftText}${target.dailyMust > 0 ? `，日均 ${target.dailyMust} ${target.unit}` : ''}）。`
                              : '通知通道正常。',
                          },
                          { allowRequestPermission: true }
                        );
                      },
                    },
                    '发送测试提醒'
                  ),
                  h(
                    'button',
                    {
                      key: 'clr',
                      className: 'kcsp-text-btn',
                      onClick: () => {
                        this.updateEventState((cur) => ({ ...cur, reminderLog: {} }));
                        this.dispatchEventNotification(
                          {
                            key: `clr_${Date.now()}`,
                            level: 'success',
                            title: '去重记录已重置',
                            body: '下次满足条件（如回港）时会重新触发一次提醒。',
                          },
                          { allowRequestPermission: false }
                        );
                      },
                    },
                    '重置提醒去重记录'
                  ),
                ]),
              ]),
              h('div', { key: 'sw', className: 'kcsp-main-pane kcsp-scroll' }, [
                h('div', { key: 'in', className: 'kcsp-main-inner' }, [
                  h(
                    'div',
                    { key: 'grp', className: 'kcsp-clean-group' },
                    rows.map(([k, title, desc]) =>
                      h('div', { key: k, className: 'kcsp-ev-toggle-row' }, [
                        h('div', { key: 'tx', style: { minWidth: 0 } }, [
                          h('div', { key: 't', style: { fontWeight: 600, color: '#e6edf3' } }, title),
                          h('div', { key: 'd', style: { fontSize: '11.5px', color: '#8b949e' } }, desc),
                        ]),
                        h(
                          'button',
                          {
                            key: 'btn',
                            className: `kcsp-text-btn ${settings[k] ? '' : 'warn'}`,
                            style: settings[k]
                              ? { background: 'rgba(46, 160, 67, 0.18)', color: '#56d364', fontWeight: 600 }
                              : {},
                            onClick: () => toggleSetting(k),
                          },
                          settings[k] ? '已开启' : '已关闭'
                        ),
                      ])
                    )
                  ),
                  h(
                    'div',
                    { key: 'tip', style: { fontSize: '11.5px', color: '#7d8590', marginTop: '6px' } },
                    '提示：自动弹窗仅在「已连接 Poi 实机」时触发，离线演示模式不会打扰你（可点上方「发送测试提醒」预览效果）。已关联 questId 的消耗/持有任务在游戏内领奖后会自动打勾并抑制误报。'
                  ),
                ]),
              ]),
            ]);
          }

          // 默认通用子页：道具账本 (ledger / cook)
          if (!curEvent || !evalRes) {
            return h('div', { className: 'kcsp-body' }, [
              h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
                h('button', { key: 'new', className: 'kcsp-text-btn', onClick: () => this.handleCreateCustomEvent() }, '+ 新建限时活动'),
              ]),
            ]);
          }

          const unit = evalRes.unit;
          const useitems = (rawData && rawData.useitems) || this.props.useitems || {};
          const $useitems = (rawData && rawData.$useitems) || this.props.$useitems || {};
          const detectedHits = EventTracker.detectBackpackSeasonalEvents(events, useitems, $useitems).filter(
            (hit) => !(this.state.dismissedDetectIds || []).includes(hit.eventId)
          );
          const availUseitems = this.state.showEventMetaEditor
            ? EventTracker.listAvailableUseitems(useitems, $useitems)
            : [];

          const barCls =
            evalRes.urgency === 'done' || evalRes.urgency === 'must_done'
              ? 'ok'
              : evalRes.urgency === 'danger' || evalRes.urgency === 'expired'
              ? 'danger'
              : evalRes.urgency === 'warn'
              ? 'warn'
              : '';

          const renderQuestRow = (row) =>
            h('div', { key: row.id, className: `kcsp-ev-row ${row.done ? 'done' : ''}` }, [
              h('div', { key: 'l', className: 'kcsp-ev-row-left' }, [
                h(
                  'button',
                  {
                    key: 'ck',
                    className: `kcsp-ev-check ${row.done ? 'on' : ''}`,
                    title: row.autoDone ? '已通过游戏交任务自动标记' : '切换完成状态',
                    onClick: () => {
                      this.mutateEventById(curEvent.id, (ev) => ({
                        ...ev,
                        items: (ev.items || []).map((it) => (it.id === row.id ? { ...it, done: !it.done } : it)),
                      }));
                    },
                  },
                  row.done ? '✓' : ''
                ),
                h('span', { key: 'nm', style: { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, row.name),
                row.questId
                  ? h('span', { key: 'qid', className: 'kcsp-tag', style: { fontSize: '10.5px', padding: '0 5px' } }, `#${row.questId}`)
                  : null,
                row.questStatusLabel && !row.done
                  ? h(
                      'span',
                      {
                        key: 'qs',
                        className: `kcsp-tag ${row.questStatus === 'ready' ? 'ok' : row.questStatus === 'active' ? 'warn' : ''}`,
                        style: { fontSize: '10.5px', padding: '0 5px' },
                      },
                      row.questStatusLabel
                    )
                  : null,
                row.autoDone
                  ? h('span', { key: 'ad', className: 'kcsp-tag ok', style: { fontSize: '10.5px', padding: '0 5px' } }, '已交')
                  : null,
                row.note
                  ? h('span', { key: 'nt', style: { fontSize: '11px', color: '#7d8590', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, row.note)
                  : null,
              ]),
              h('div', { key: 'r', className: 'kcsp-ev-row-right' }, [
                h(
                  'span',
                  {
                    key: 'cost',
                    style: {
                      fontWeight: 700,
                      color: row.done ? '#6e7681' : row.type === 'hold_quest' ? '#79c0ff' : '#e6edf3',
                    },
                  },
                  row.type === 'hold_quest' ? `持有 ${row.cost}${unit}` : `-${row.cost}${unit}`
                ),
                h(
                  'button',
                  {
                    key: 'del',
                    className: 'kcsp-ev-del',
                    title: '删除条目',
                    onClick: () => {
                      this.mutateEventById(curEvent.id, (ev) => ({
                        ...ev,
                        items: (ev.items || []).filter((it) => it.id !== row.id),
                      }));
                    },
                  },
                  '×'
                ),
              ]),
            ]);

          const renderExchangeRow = (ex) => {
            const pMeta = EventTracker.PRIORITY_META[ex.priority] || EventTracker.PRIORITY_META.must;
            const hintColor =
              ex.safetyLevel === 'danger'
                ? '#ff7b72'
                : ex.safetyLevel === 'warn'
                ? '#e3b341'
                : ex.safetyLevel === 'ok'
                ? '#56d364'
                : '#6e7681';
            const setDoneQty = (nextDone) => {
              const clamped = Math.max(0, Math.min(ex.qty, nextDone));
              this.mutateEventById(curEvent.id, (ev) => ({
                ...ev,
                items: (ev.items || []).map((it) => (it.id === ex.id ? { ...it, doneQty: clamped } : it)),
              }));
            };

            return h(
              'div',
              { key: ex.id, className: `kcsp-ev-row ${ex.done ? 'done' : ''} ${ex.priority === 'skip' ? 'skip' : ''}` },
              [
                h('div', { key: 'l', className: 'kcsp-ev-row-left' }, [
                  ex.qty === 1
                    ? h(
                        'button',
                        {
                          key: 'ck',
                          className: `kcsp-ev-check ${ex.done ? 'on' : ''}`,
                          onClick: () => setDoneQty(ex.done ? 0 : 1),
                        },
                        ex.done ? '✓' : ''
                      )
                    : h('span', { key: 'st', className: 'kcsp-ev-stepper' }, [
                        h('button', { key: 'm', className: 'kcsp-ev-step-btn', onClick: () => setDoneQty(ex.doneQty - 1) }, '-'),
                        h('span', { key: 'v', style: { fontSize: '11px', padding: '0 3px', color: '#e6edf3' } }, `${ex.doneQty}/${ex.qty}`),
                        h('button', { key: 'p', className: 'kcsp-ev-step-btn', onClick: () => setDoneQty(ex.doneQty + 1) }, '+'),
                      ]),
                  h('span', { key: 'nm', style: { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, ex.name),
                  ex.note
                    ? h('span', { key: 'nt', style: { fontSize: '11px', color: '#7d8590', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, ex.note)
                    : null,
                ]),
                h('div', { key: 'r', className: 'kcsp-ev-row-right' }, [
                  ex.safetyHint
                    ? h('span', { key: 'sh', style: { fontSize: '11px', color: hintColor, whiteSpace: 'nowrap' } }, ex.safetyHint)
                    : null,
                  h(
                    'button',
                    {
                      key: 'pr',
                      className: `kcsp-ev-prio ${ex.priority}`,
                      title: '点击切换：必换 → 选换 → 放弃',
                      onClick: () => {
                        this.mutateEventById(curEvent.id, (ev) => ({
                          ...ev,
                          items: (ev.items || []).map((it) => (it.id === ex.id ? { ...it, priority: pMeta.next } : it)),
                        }));
                      },
                    },
                    pMeta.label
                  ),
                  h(
                    'span',
                    { key: 'cost', style: { fontWeight: 700, color: ex.done || ex.priority === 'skip' ? '#6e7681' : '#e6edf3', minWidth: '52px', textAlign: 'right' } },
                    ex.qty > 1 ? `${ex.cost}×${ex.remQty}` : `${ex.cost}${unit}`
                  ),
                  h(
                    'button',
                    {
                      key: 'del',
                      className: 'kcsp-ev-del',
                      title: '删除条目',
                      onClick: () => {
                        this.mutateEventById(curEvent.id, (ev) => ({
                          ...ev,
                          items: (ev.items || []).filter((it) => it.id !== ex.id),
                        }));
                      },
                    },
                    '×'
                  ),
                ]),
              ]
            );
          };

          const cookPlan = isSaury
            ? Saury.calcSauryCookingPlan(
                evalRes.allItemsDone ? evalRes.current : evalRes.surplusAfterAll > 0 && evalRes.maxRemHold === 0 && evalRes.remConsumeQuest === 0 ? evalRes.surplusAfterAll : evalRes.current,
                evalRes.allItemsDone,
                {
                  targetTotal: evalRes.overallTotalAll,
                  remainingMust: evalRes.shortfallMust,
                  remainingAll: evalRes.shortfallAll,
                }
              )
            : null;

          const curProg = (evState.progressByEvent && evState.progressByEvent[curEvent.id]) || EventTracker.createEmptyProgress();
          const hasManualOverride = curProg.manualCountOverride !== null && curProg.manualCountOverride !== undefined && curProg.manualCountOverride !== '';
          const stockTag =
            evalRes.stock.countSource === 'manual'
              ? '手动校准'
              : evalRes.stock.countSource === 'live'
              ? evalRes.stock.resolvedId
                ? `实时 #${evalRes.stock.resolvedId}`
                : '实时'
              : source === 'poi_live'
              ? '未匹配道具'
              : '未连接';

          return h('div', { className: 'kcsp-body' }, [
            h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
              h('div', { key: 'l', style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, [eventSelect, subSwitch]),
              h('div', { key: 'r', style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } }, [
                h(
                  'button',
                  {
                    key: 'en',
                    className: `kcsp-text-btn ${curEvent.enabled ? '' : 'warn'}`,
                    style: curEvent.enabled ? { background: 'rgba(46, 160, 67, 0.16)', color: '#56d364' } : {},
                    title: '控制是否显示在顶栏胶囊并触发主动提醒',
                    onClick: () => this.mutateEventById(curEvent.id, (ev) => ({ ...ev, enabled: !ev.enabled })),
                  },
                  curEvent.enabled ? '追踪中' : '已暂停'
                ),
                h(
                  'button',
                  {
                    key: 'ed',
                    className: 'kcsp-text-btn',
                    onClick: () => this.setState((p) => ({ showEventMetaEditor: !p.showEventMetaEditor })),
                  },
                  this.state.showEventMetaEditor ? '收起信息' : '编辑活动'
                ),
                h(
                  'button',
                  {
                    key: 'io',
                    className: 'kcsp-text-btn',
                    onClick: () =>
                      this.setState({
                        showEventJsonModal: true,
                        eventJsonText: EventTracker.exportEventJson(curEvent),
                        eventJsonError: '',
                        eventJsonNotice: '',
                      }),
                  },
                  '导入/导出'
                ),
                h(
                  'button',
                  {
                    key: 'new',
                    className: 'kcsp-text-btn',
                    onClick: () => this.handleCreateCustomEvent(),
                  },
                  '+ 新建'
                ),
              ]),
            ]),

            h('div', { key: 'cw', className: 'kcsp-main-pane kcsp-scroll' }, [
              h('div', { key: 'in', className: 'kcsp-main-inner' }, [
                // 背包自动检测到未启用的季节道具
                ...detectedHits.map((hit) =>
                  h('div', { key: `det_${hit.eventId}`, className: 'kcsp-notice info' }, [
                    h('span', { key: 't' }, `检测到背包中有 ${hit.icon}「${hit.itemName}」×${hit.count}${hit.unit}（#${hit.resolvedId}），当前尚未启用追踪。`),
                    h('div', { key: 'bs', style: { display: 'flex', gap: '6px', flexShrink: 0 } }, [
                      h(
                        'button',
                        {
                          key: 'on',
                          className: 'kcsp-text-btn',
                          style: { background: '#1f6feb', color: '#fff' },
                          onClick: () => {
                            this.updateEventState((cur) => ({
                              ...cur,
                              activeEventId: hit.eventId,
                              events: (cur.events || []).map((e) => (e.id === hit.eventId ? { ...e, enabled: true } : e)),
                            }));
                          },
                        },
                        '一键启用'
                      ),
                      h(
                        'button',
                        {
                          key: 'ig',
                          className: 'kcsp-text-btn',
                          onClick: () =>
                            this.setState((p) => ({
                              dismissedDetectIds: [...(p.dismissedDetectIds || []), hit.eventId],
                            })),
                        },
                        '忽略'
                      ),
                    ]),
                  ])
                ),

                // 可折叠活动基本信息编辑器
                this.state.showEventMetaEditor
                  ? h('div', { key: 'meta', className: 'kcsp-clean-group', style: { paddingBottom: '10px', marginBottom: '10px' } }, [
                      h('div', { key: 'g', className: 'kcsp-ev-grid2' }, [
                        h('label', { key: 'nm', className: 'kcsp-ev-field' }, [
                          '活动名称',
                          h('input', {
                            className: 'kcsp-ev-input',
                            value: curEvent.name,
                            onChange: (e) => {
                              const v = e.target.value;
                              this.mutateEventById(curEvent.id, (ev) => ({ ...ev, name: v }));
                            },
                          }),
                        ]),
                        h('label', { key: 'sn', className: 'kcsp-ev-field' }, [
                          '顶栏简称',
                          h('input', {
                            className: 'kcsp-ev-input',
                            value: curEvent.shortName,
                            onChange: (e) => {
                              const v = e.target.value;
                              this.mutateEventById(curEvent.id, (ev) => ({ ...ev, shortName: v }));
                            },
                          }),
                        ]),
                        h('label', { key: 'inm', className: 'kcsp-ev-field' }, [
                          '匹配道具名（逗号分隔，自动匹配游戏 $useitems）',
                          h('input', {
                            className: 'kcsp-ev-input',
                            value: (curEvent.itemNames || []).join(', '),
                            onChange: (e) => {
                              const parts = e.target.value.split(/[,，/]/).map((s) => s.trim()).filter(Boolean);
                              this.mutateEventById(curEvent.id, (ev) => ({
                                ...ev,
                                itemName: parts[0] || ev.itemName,
                                itemNames: parts,
                              }));
                            },
                          }),
                        ]),
                        h('div', { key: 'idu', style: { display: 'flex', gap: '6px' } }, [
                          h('label', { key: 'id', className: 'kcsp-ev-field', style: { flex: 1 } }, [
                            'useitem ID（可留空）',
                            h('input', {
                              className: 'kcsp-ev-input',
                              type: 'number',
                              placeholder: '自动',
                              value: curEvent.itemId ? String(curEvent.itemId) : '',
                              onChange: (e) => {
                                const n = Number(e.target.value);
                                this.mutateEventById(curEvent.id, (ev) => ({
                                  ...ev,
                                  itemId: Number.isFinite(n) && n > 0 ? Math.floor(n) : null,
                                }));
                              },
                            }),
                          ]),
                          h('label', { key: 'u', className: 'kcsp-ev-field', style: { width: '72px' } }, [
                            '单位',
                            h('input', {
                              className: 'kcsp-ev-input',
                              value: curEvent.unit,
                              onChange: (e) => {
                                const v = e.target.value || '个';
                                this.mutateEventById(curEvent.id, (ev) => ({ ...ev, unit: v }));
                              },
                            }),
                          ]),
                          h('label', { key: 'kd', className: 'kcsp-ev-field', style: { width: '110px' } }, [
                            '类型',
                            h(
                              'select',
                              {
                                className: 'kcsp-quiet-select',
                                value: curEvent.kind,
                                onChange: (e) => {
                                  const kObj = EventTracker.EVENT_KINDS.find((k) => k.id === e.target.value) || EventTracker.EVENT_KINDS[5];
                                  this.mutateEventById(curEvent.id, (ev) => ({ ...ev, kind: kObj.id, icon: kObj.icon }));
                                },
                              },
                              EventTracker.EVENT_KINDS.map((k) => h('option', { key: k.id, value: k.id }, `${k.icon} ${k.label}`))
                            ),
                          ]),
                        ]),
                        h('label', { key: 'end', className: 'kcsp-ev-field' }, [
                          '截止时间（支持 YYYY-MM-DD 或 YYYY-MM-DD HH:mm，单日默认 11:00 JST）',
                          h('input', {
                            className: 'kcsp-ev-input',
                            placeholder: '例：2027-02-28 或 2027-02-28T11:00:00+09:00',
                            value: curEvent.endAt || '',
                            onChange: (e) => {
                              const v = e.target.value;
                              this.mutateEventById(curEvent.id, (ev) => ({ ...ev, endAt: v }));
                            },
                          }),
                        ]),
                        availUseitems.length > 0
                          ? h('label', { key: 'pick', className: 'kcsp-ev-field' }, [
                              '从当前背包 / 游戏道具快速选择',
                              h(
                                'select',
                                {
                                  className: 'kcsp-quiet-select',
                                  value: '',
                                  onChange: (e) => {
                                    const pickedId = Number(e.target.value);
                                    const picked = availUseitems.find((x) => x.id === pickedId);
                                    if (!picked) return;
                                    this.mutateEventById(curEvent.id, (ev) => ({
                                      ...ev,
                                      itemId: picked.id,
                                      itemName: picked.name,
                                      itemNames: ev.itemNames.includes(picked.name) ? ev.itemNames : [picked.name, ...ev.itemNames],
                                    }));
                                  },
                                },
                                [
                                  h('option', { key: 'none', value: '' }, '选择绑定道具...'),
                                  ...availUseitems.map((u) =>
                                    h('option', { key: u.id, value: String(u.id) }, `#${u.id} ${u.name}${u.inBag ? ` (现有 ${u.count})` : ''}`)
                                  ),
                                ]
                              ),
                            ])
                          : null,
                        h('label', { key: 'nt', className: 'kcsp-ev-field', style: availUseitems.length > 0 ? { gridColumn: '1 / -1' } : {} }, [
                          '备注',
                          h('input', {
                            className: 'kcsp-ev-input',
                            value: curEvent.note || '',
                            onChange: (e) => {
                              const v = e.target.value;
                              this.mutateEventById(curEvent.id, (ev) => ({ ...ev, note: v }));
                            },
                          }),
                        ]),
                      ]),
                      h('div', { key: 'mact', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } }, [
                        h('span', { key: 'st', style: { fontSize: '11px', color: '#7d8590' } }, curEvent.note || ''),
                        h('div', { key: 'bs', style: { display: 'flex', gap: '6px' } }, [
                          EventTracker.getPresetById(curEvent.id)
                            ? h(
                                'button',
                                {
                                  key: 'rst',
                                  className: 'kcsp-text-btn',
                                  onClick: () => {
                                    const preset = EventTracker.getPresetById(curEvent.id);
                                    if (preset) {
                                      this.mutateEventById(curEvent.id, () => ({ ...preset, enabled: curEvent.enabled }));
                                    }
                                  },
                                },
                                '恢复预设清单'
                              )
                            : null,
                          events.length > 1
                            ? h(
                                'button',
                                {
                                  key: 'rm',
                                  className: 'kcsp-text-btn danger',
                                  onClick: () => {
                                    this.updateEventState((cur) => {
                                      const rest = (cur.events || []).filter((e) => e.id !== curEvent.id);
                                      return {
                                        ...cur,
                                        events: rest,
                                        activeEventId: rest[0] ? rest[0].id : '',
                                      };
                                    });
                                    this.setState({ showEventMetaEditor: false });
                                  },
                                },
                                '删除此活动'
                              )
                            : null,
                        ]),
                      ]),
                    ])
                  : null,

                // 顶部 4 格紧凑 KPI 看板
                h('div', { key: 'kpis', className: 'kcsp-ev-kpis' }, [
                  h('div', { key: 'k1', className: 'kcsp-ev-kpi' }, [
                    h('div', { key: 'l', className: 'kcsp-ev-kpi-label' }, [
                      h('span', { key: 't' }, `当前背包 (${stockTag})`),
                      hasManualOverride
                        ? h(
                            'button',
                            {
                              key: 'auto',
                              className: 'kcsp-ev-del',
                              style: { color: '#79c0ff', fontSize: '10.5px' },
                              onClick: () => {
                                this.updateEventState((cur) => ({
                                  ...cur,
                                  progressByEvent: {
                                    ...(cur.progressByEvent || {}),
                                    [curEvent.id]: { ...curProg, manualCountOverride: null },
                                  },
                                }));
                                this.setState({ editingEventCount: false });
                              },
                            },
                            '恢复实时'
                          )
                        : h(
                            'button',
                            {
                              key: 'cal',
                              className: 'kcsp-ev-del',
                              style: { color: '#8b949e', fontSize: '10.5px' },
                              onClick: () =>
                                this.setState((p) => ({
                                  editingEventCount: !p.editingEventCount,
                                  eventCountDraft: String(evalRes.current),
                                })),
                            },
                            this.state.editingEventCount ? '取消' : '校准'
                          ),
                    ]),
                    this.state.editingEventCount
                      ? h('div', { key: 'ed', style: { display: 'flex', gap: '4px', alignItems: 'center' } }, [
                          h('input', {
                            key: 'inp',
                            type: 'number',
                            min: '0',
                            max: '9999',
                            className: 'kcsp-ev-input',
                            style: { width: '72px', fontWeight: 700 },
                            value: this.state.eventCountDraft,
                            onChange: (e) => this.setState({ eventCountDraft: e.target.value }),
                          }),
                          h(
                            'button',
                            {
                              key: 'ok',
                              className: 'kcsp-text-btn',
                              onClick: () => {
                                const val = Math.max(0, Math.floor(Number(this.state.eventCountDraft) || 0));
                                this.updateEventState((cur) => ({
                                  ...cur,
                                  progressByEvent: {
                                    ...(cur.progressByEvent || {}),
                                    [curEvent.id]: { ...curProg, manualCountOverride: val },
                                  },
                                }));
                                this.setState({ editingEventCount: false });
                              },
                            },
                            '确定'
                          ),
                        ])
                      : h('div', { key: 'v', className: 'kcsp-ev-kpi-val' }, `${evalRes.current} ${unit}`),
                    h(
                      'div',
                      { key: 's', className: 'kcsp-ev-kpi-sub' },
                      evalRes.todayGained > 0 || evalRes.todaySpent > 0
                        ? `今日 +${evalRes.todayGained} / -${evalRes.todaySpent} · 累计入 ${evalRes.totalGained}`
                        : `已完成扣除 ${evalRes.doneAll} ${unit}`
                    ),
                  ]),

                  h('div', { key: 'k2', className: 'kcsp-ev-kpi' }, [
                    h('div', { key: 'l', className: 'kcsp-ev-kpi-label' }, [
                      h('span', { key: 't' }, '保底必拿'),
                      h('span', { key: 'p' }, `${evalRes.percentMust}%`),
                    ]),
                    h(
                      'div',
                      {
                        key: 'v',
                        className: 'kcsp-ev-kpi-val',
                        style: {
                          color:
                            evalRes.shortfallMust === 0
                              ? '#56d364'
                              : evalRes.urgency === 'danger' || evalRes.urgency === 'expired'
                              ? '#ff7b72'
                              : evalRes.urgency === 'warn'
                              ? '#e3b341'
                              : '#f0f6fc',
                        },
                      },
                      `${evalRes.overallCoveredMust} / ${evalRes.overallTotalMust} ${unit}`
                    ),
                    h('div', { key: 'bar', className: 'kcsp-ev-bar' }, [
                      h('div', { className: `kcsp-ev-bar-fill ${barCls}`, style: { width: `${evalRes.percentMust}%` } }),
                    ]),
                    h(
                      'div',
                      { key: 's', className: 'kcsp-ev-kpi-sub' },
                      evalRes.shortfallMust > 0
                        ? `还差 ${evalRes.shortfallMust} ${unit}（任务${evalRes.remConsumeQuest}+必换${evalRes.remExchangeMust}）`
                        : evalRes.allMustDone
                        ? '必拿项已全部完成'
                        : `已凑齐，待消耗 ${evalRes.remConsumeMust} ${unit}`
                    ),
                  ]),

                  h('div', { key: 'k3', className: 'kcsp-ev-kpi' }, [
                    h('div', { key: 'l', className: 'kcsp-ev-kpi-label' }, [
                      h('span', { key: 't' }, evalRes.hasOptional ? '全换毕业（含选换）' : '任务 / 兑换拆分'),
                    ]),
                    h(
                      'div',
                      { key: 'v', className: 'kcsp-ev-kpi-val' },
                      evalRes.hasOptional
                        ? `${evalRes.overallCoveredAll} / ${evalRes.overallTotalAll} ${unit}`
                        : `${evalRes.plannedConsumeQuest} + ${evalRes.plannedExchangeMust}`
                    ),
                    h(
                      'div',
                      { key: 's', className: 'kcsp-ev-kpi-sub' },
                      evalRes.hasOptional
                        ? evalRes.shortfallAll > 0
                          ? `全换还差 ${evalRes.shortfallAll} ${unit}（选换剩 ${evalRes.remExchangeOpt}）`
                          : '全部必换+选换均已凑齐'
                        : evalRes.maxHoldAll > 0
                        ? `消耗任务 ${evalRes.plannedConsumeQuest} · 持有峰值 ${evalRes.maxHoldAll} · 兑换 ${evalRes.plannedExchangeMust}`
                        : `消耗任务 ${evalRes.plannedConsumeQuest} · 兑换 ${evalRes.plannedExchangeMust}`
                    ),
                  ]),

                  h('div', { key: 'k4', className: 'kcsp-ev-kpi' }, [
                    h('div', { key: 'l', className: 'kcsp-ev-kpi-label' }, [
                      h('span', { key: 't' }, '截止倒计时'),
                      h(
                        'button',
                        {
                          key: 'setd',
                          className: 'kcsp-ev-del',
                          style: { color: '#79c0ff', fontSize: '10.5px' },
                          onClick: () => this.setState({ showEventMetaEditor: true }),
                        },
                        curEvent.endAt ? '改期' : '设置'
                      ),
                    ]),
                    h(
                      'div',
                      {
                        key: 'v',
                        className: 'kcsp-ev-kpi-val',
                        style: {
                          color:
                            evalRes.urgency === 'danger' || evalRes.urgency === 'expired'
                              ? '#ff7b72'
                              : evalRes.urgency === 'warn'
                              ? '#e3b341'
                              : '#f0f6fc',
                        },
                      },
                      evalRes.timeLeftText
                    ),
                    h(
                      'div',
                      { key: 's', className: 'kcsp-ev-kpi-sub' },
                      evalRes.endMs
                        ? evalRes.dailyMust > 0
                          ? `日均必拿 ${evalRes.dailyMust} ${unit} · 止 ${evalRes.deadlineDisplay}`
                          : `止 ${evalRes.deadlineDisplay}`
                        : '设置截止日期后自动算日均'
                    ),
                  ]),
                ]),

                // 防呆与顺序指引条
                h(
                  'div',
                  {
                    key: 'adv',
                    className: `kcsp-notice ${evalRes.adviceLevel === 'ready' ? 'ready' : evalRes.adviceLevel === 'danger' ? 'danger' : evalRes.adviceLevel === 'info' ? 'info' : ''}`,
                    style: evalRes.adviceLevel === 'ready' ? { padding: '8px 12px', fontSize: '12.5px' } : {},
                  },
                  evalRes.adviceText
                ),

                // 分组 1：消耗型任务
                evalRes.consumeQuests.length > 0
                  ? h('div', { key: 'cq-sec' }, [
                      h('div', { key: 'h', className: 'kcsp-section-head' }, [
                        h('span', { key: 't' }, `消耗型任务（领奖扣除 · 累加，剩余 ${evalRes.remConsumeQuest} / ${evalRes.plannedConsumeQuest} ${unit}）`),
                      ]),
                      h('div', { key: 'g', className: 'kcsp-clean-group' }, evalRes.consumeQuests.map(renderQuestRow)),
                    ])
                  : null,

                // 分组 2：持有判定任务
                evalRes.holdQuests.length > 0
                  ? h('div', { key: 'hq-sec' }, [
                      h('div', { key: 'h', className: 'kcsp-section-head' }, [
                        h('span', { key: 't' }, `持有判定任务（不扣道具 · 取峰值，未完成最高需持有 ${evalRes.maxRemHold} ${unit}）`),
                      ]),
                      h('div', { key: 'g', className: 'kcsp-clean-group' }, evalRes.holdQuests.map(renderQuestRow)),
                    ])
                  : null,

                // 分组 3：兑换清单
                h('div', { key: 'ex-sec' }, [
                  h('div', { key: 'h', className: 'kcsp-section-head' }, [
                    h(
                      'span',
                      { key: 't' },
                      `兑换清单（点击「必换/选换/放弃」切换 · 必换剩 ${evalRes.remExchangeMust}${evalRes.hasOptional ? ` / 选换剩 ${evalRes.remExchangeOpt}` : ''} ${unit}）`
                    ),
                  ]),
                  h('div', { key: 'g', className: 'kcsp-clean-group' }, [
                    ...(evalRes.exchanges.length > 0
                      ? evalRes.exchanges.map(renderExchangeRow)
                      : [
                          h(
                            'div',
                            { key: 'empty', style: { padding: '8px 0', fontSize: '12px', color: '#6e7681' } },
                            '暂无兑换项，在下方直接添加或点右上角「导入/导出」粘贴活动清单 JSON。'
                          ),
                        ]),
                    // 行内快速添加条
                    h('div', { key: 'add', className: 'kcsp-ev-addbar' }, [
                      h(
                        'select',
                        {
                          key: 'tp',
                          className: 'kcsp-quiet-select',
                          value: this.state.newEntryType,
                          onChange: (e) => this.setState({ newEntryType: e.target.value }),
                        },
                        [
                          h('option', { key: 'ex', value: 'exchange' }, '兑换项'),
                          h('option', { key: 'cq', value: 'consume_quest' }, '消耗任务'),
                          h('option', { key: 'hq', value: 'hold_quest' }, '持有任务'),
                        ]
                      ),
                      h('input', {
                        key: 'nm',
                        className: 'kcsp-ev-input',
                        style: { flex: 1, minWidth: '140px' },
                        placeholder: this.state.newEntryType === 'exchange' ? '兑换物名称（如：银河 / 大件装备）' : '任务名称',
                        value: this.state.newEntryName,
                        onChange: (e) => this.setState({ newEntryName: e.target.value }),
                      }),
                      h('input', {
                        key: 'cs',
                        type: 'number',
                        min: '1',
                        className: 'kcsp-ev-input',
                        style: { width: '64px' },
                        title: `单次所需${unit}数`,
                        placeholder: '数量',
                        value: this.state.newEntryCost,
                        onChange: (e) => this.setState({ newEntryCost: e.target.value }),
                      }),
                      this.state.newEntryType === 'exchange'
                        ? h('input', {
                            key: 'qt',
                            type: 'number',
                            min: '1',
                            className: 'kcsp-ev-input',
                            style: { width: '56px' },
                            title: '计划兑换次数',
                            placeholder: '次数',
                            value: this.state.newEntryQty,
                            onChange: (e) => this.setState({ newEntryQty: e.target.value }),
                          })
                        : h('input', {
                            key: 'qid',
                            type: 'number',
                            min: '1',
                            className: 'kcsp-ev-input',
                            style: { width: '78px' },
                            title: '可选：填游戏任务 api_no 后交任务自动打勾',
                            placeholder: '任务ID(可选)',
                            value: this.state.newEntryQuestId,
                            onChange: (e) => this.setState({ newEntryQuestId: e.target.value }),
                          }),
                      this.state.newEntryType === 'exchange'
                        ? h(
                            'select',
                            {
                              key: 'pr',
                              className: 'kcsp-quiet-select',
                              value: this.state.newEntryPriority,
                              onChange: (e) => this.setState({ newEntryPriority: e.target.value }),
                            },
                            [
                              h('option', { key: 'm', value: 'must' }, '必换'),
                              h('option', { key: 'o', value: 'optional' }, '选换'),
                            ]
                          )
                        : null,
                      h(
                        'button',
                        {
                          key: 'btn',
                          className: 'kcsp-text-btn',
                          style: { background: '#1f6feb', color: '#fff', fontWeight: 600 },
                          onClick: () => this.handleAddEventEntry(curEvent.id),
                        },
                        '+ 添加'
                      ),
                    ]),
                  ]),
                ]),

                // 秋刀鱼专属：结课后料理精算与避坑要点
                isSaury && cookPlan
                  ? h('div', { key: 'cook-sec' }, [
                      h('div', { key: 'h', className: 'kcsp-section-head' }, '秋刀鱼专属 · 结课后料理精算'),
                      h(
                        'div',
                        {
                          key: 'hd',
                          className: `kcsp-notice ${cookPlan.lockedWarning ? '' : 'ready'}`,
                          style: cookPlan.lockedWarning ? {} : { padding: '8px 12px', fontSize: '12.5px' },
                        },
                        cookPlan.headline
                      ),
                      cookPlan.optionsSummary && cookPlan.optionsSummary.length > 0
                        ? h(
                            'div',
                            { key: 'ops', className: 'kcsp-clean-group', style: { padding: '4px 12px' } },
                            cookPlan.optionsSummary.map((ln, i) =>
                              h('div', { key: i, className: 'kcsp-clean-row', style: { fontSize: '12px' } }, ln)
                            )
                          )
                        : null,
                      h('div', { key: 'rl-title', className: 'kcsp-section-head' }, '打捞避坑要点'),
                      h('div', { key: 'rls', className: 'kcsp-clean-group' }, [
                        h('div', { key: '1', className: 'kcsp-clean-row' }, '1. 全部秋刀鱼任务与核心兑换清完前切勿提前做料理（兼顾持有判定与消耗型任务）'),
                        h('div', { key: '2', className: 'kcsp-clean-row' }, '2. 声呐仅「三式水中探信仪 / ASDIC」有效，四式与九三式水听无加成'),
                        h('div', { key: '3', className: 'kcsp-clean-row' }, '3. 严禁携带爆雷与投射机（会炸伤渔场导致掉率暴跌）'),
                        h('div', { key: '4', className: 'kcsp-clean-row' }, '4. 单图捞 3~4 条后按 1-4 → 3-3 → 6-5下路J撤退 → 1-5/7-4 轮换休渔'),
                      ]),
                    ])
                  : curEvent.note
                  ? h('div', { key: 'ev-note', style: { fontSize: '11.5px', color: '#7d8590', marginTop: '6px' } }, curEvent.note)
                  : null,
              ]),
            ]),
          ]);
        }

        // ==================== Tab 3：配装库（含 NGA 常规库 + 模拟器双向联动） ====================
        renderTemplatesTab(portIndex, questRes, rawData, source) {
          const areaFilter = this.state.templateAreaFilter;

          // 将保存的 DeckBuilder 代码实时水合为可匹配模板
          const customDeckTemplates = [];
          (this.state.savedDecks || []).forEach((entry) => {
            try {
              const parsed = DeckBuilder.parseDeckBuilderInput(entry.rawCode);
              const tpl = DeckBuilder.buildCustomTemplateFromDeck(
                parsed,
                entry.fleetKey,
                entry.title,
                entry.allowFallback !== false
              );
              tpl.id = entry.id;
              tpl.isSavedDeck = true;
              customDeckTemplates.push(tpl);
            } catch (_e) {
              // 忽略损坏的旧缓存项
            }
          });

          const allTemplates = [...customDeckTemplates, ...MapTemplates.TEMPLATES];
          const filteredTpls = allTemplates.filter((t) => {
            if (areaFilter === 'ALL') return true;
            if (areaFilter === 'DECK') return Boolean(t.isSavedDeck);
            if (t.isSavedDeck) return false;
            if (areaFilter === '5+') return ['5', '6', '7', 'P'].includes(t.map.charAt(0));
            return t.map.startsWith(areaFilter + '-');
          });

          const curTpl =
            filteredTpls.find((t) => t.id === this.state.selectedTemplateId) ||
            filteredTpls[0] ||
            allTemplates[0];

          const matched = curTpl
            ? Loadout.matchTemplateToPort(curTpl, portIndex, {
                sortMode: this.state.sortMode,
              })
            : null;

          const unhookedForTpl =
            curTpl && Array.isArray(curTpl.compatibleQuests) && questRes && questRes.questMapById
              ? curTpl.compatibleQuests
                  .map((qid) => questRes.questMapById[qid])
                  .filter((q) => q && q.status === 'unlocked')
              : [];

          const areaChips = [
            ['ALL', '全'],
            ['1', '1图'],
            ['2', '2图'],
            ['3', '3图'],
            ['4', '4图'],
            ['5+', '5~7'],
            ...(customDeckTemplates.length > 0 ? [['DECK', `导(${customDeckTemplates.length})`]] : []),
          ].map(([k, lbl]) =>
            h(
              'button',
              {
                key: k,
                className: `kcsp-filter-chip ${areaFilter === k ? 'on' : ''}`,
                onClick: () => this.setState({ templateAreaFilter: k }),
              },
              lbl
            )
          );

          areaChips.push(
            h(
              'button',
              {
                key: 'imp-deck',
                className: 'kcsp-filter-chip on',
                style: { marginLeft: '2px' },
                title: '粘贴或一键读取制空权模拟器 (noro6) 导出的 DeckBuilder 代码生成极速换装单',
                onClick: () => this.setState({ showDeckModal: true, deckError: '' }),
              },
              '+导码'
            )
          );

          const mapItems = filteredTpls.map((t) => ({
            id: t.id,
            code: t.isSavedDeck ? '作业' : t.map === 'PVP' ? '演习' : t.map,
            name: t.isSavedDeck ? t.title : cleanShortTitle(t.title),
            countLabel: t.targetAirPower > 0 ? `${t.targetAirPower}` : '',
          }));

          const extraHeaderNodes = h(
            'span',
            { key: 'noro-ops', style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } },
            [
              this.state.deckNotice
                ? h('span', { key: 'ntc', className: 'kcsp-tag ok' }, this.state.deckNotice)
                : null,
              h(
                'button',
                {
                  key: 'ym-idx',
                  className: 'kcsp-text-btn',
                  title: '查看 NGA 梦美 v3.0 全部 37 张常规图对应楼层直达链接',
                  onClick: () => this.setState({ showYumemiModal: true }),
                },
                '全图索引'
              ),
              h(
                'button',
                {
                  key: 'exp-noro',
                  className: 'kcsp-text-btn',
                  title: '将当前母港舰娘、装备库存与第 1~4 舰队一键导出到制空权模拟器 (noro6)',
                  onClick: () => this.handleExportToNoro6(rawData),
                },
                '去模拟器↗'
              ),
              h(
                'button',
                {
                  key: 'imp-noro',
                  className: 'kcsp-text-btn',
                  style: { background: 'rgba(56, 139, 253, 0.16)', color: '#79c0ff', fontWeight: 600 },
                  onClick: () => this.setState({ showDeckModal: true, deckError: '' }),
                },
                '+导配队码'
              ),
              curTpl && curTpl.isSavedDeck
                ? h(
                    'button',
                    {
                      key: 'del-dk',
                      className: 'kcsp-text-btn danger',
                      onClick: () => this.deleteSavedDeck(curTpl.id),
                    },
                    '删除作业'
                  )
                : null,
            ]
          );

          return this.renderAbLoadoutCockpit({
            filterBarNodes: areaChips,
            mapItems,
            selectedId: curTpl ? curTpl.id : '',
            onSelectId: (id) => this.setState({ selectedTemplateId: id }),
            matchedResult: matched,
            portIndex,
            unhookedQuests: unhookedForTpl,
            source,
            extraTagText: curTpl && curTpl.isSavedDeck ? '模拟器作业' : null,
            headerExtraBtn: extraHeaderNodes,
          });
        }

        // ==================== Tab 4：任务列表（含周期任务 + 大奖雷达 + 月度 EO 海域） ====================
        renderQuestSyncView(syncView, subSeg) {
          const state = syncView.state || QuestSync.createEmptySyncState();
          const filterMode = this.state.questSyncFilter || 'smart';
          const qLower = (this.state.questSyncSearch || '').trim().toLowerCase();

          const matchesSearch = (e) => {
            if (!qLower) return true;
            const hay = `${e.code || ''} ${e.api_no || ''} ${e.name || ''} ${e.jpName || ''} ${e.desc || ''} ${e.memo || ''} ${(e.maps || []).join(' ')} ${e.sectionTitle || ''} ${e.cleanSectionTitle || ''}`.toLowerCase();
            return hay.includes(qLower);
          };

          const useGrouped = filterMode === 'smart' || filterMode === 'limited';
          const rawSections = filterMode === 'limited' ? syncView.limitedSections || [] : syncView.smartSections || [];
          const visibleSections = useGrouped
            ? rawSections
                .map((sec) => ({ ...sec, items: (sec.items || []).filter(matchesSearch) }))
                .filter((sec) => sec.items.length > 0)
            : [];

          let flatPool = [];
          if (!useGrouped) {
            flatPool = (filterMode === 'live' ? syncView.uncatalogedLive : syncView.allSyncedQuests).filter(matchesSearch);
          }

          const capLimit = 120;
          const truncated = !useGrouped && !qLower && flatPool.length > capLimit;
          const visibleFlat = truncated ? flatPool.slice(0, capLimit) : flatPool;
          const allVisibleItems = useGrouped
            ? visibleSections.reduce((acc, g) => acc.concat(g.items), [])
            : visibleFlat;
          const totalVisibleCount = allVisibleItems.length;

          // 右栏默认选中当前可见列表第一条（点击左栏任意任务即时切换，彻底释放纵向空间）
          const activeEntry =
            allVisibleItems.find((e) => e.key === this.state.expandedSyncKey) ||
            allVisibleItems[0] ||
            null;

          const wikiSrc = (state.sources || []).find((s) => s.id === 'kcwiki_latest');
          const syncedTimeTxt = state.syncedAt ? QuestSync.formatSyncTime(state.syncedAt) : '未同步';

          const formatScrapMini = (s) => {
            if (s.kind === 'any') return `任意×${s.count}${s.byAction ? '次' : ''}`;
            if (s.kind === 'specific') return `${s.label}×${s.count}`;
            const cm = Factory.SCRAP_CATEGORIES[s.key];
            return `${cm ? cm.label : s.key}×${s.count}`;
          };

          const formatRewardLines = (rewardText) => {
            if (!rewardText) return [];
            return String(rewardText)
              .replace(/\s*(以下奖励[二三四]选一\s*[:：])/g, '\n$1')
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean);
          };

          const liveBadge = (e) => {
            if (e.liveStatus === 'active') return h('span', { key: 'lv', className: 'kcsp-tag ok', style: { fontSize: '10px', padding: '0 4px' } }, '进行中');
            if (e.liveStatus === 'unlocked') return h('span', { key: 'lv', className: 'kcsp-tag warn', style: { fontSize: '10px', padding: '0 4px' } }, '未接');
            if (e.liveStatus === 'completed') return h('span', { key: 'lv', className: 'kcsp-tag', style: { fontSize: '10px', padding: '0 4px' } }, '已完成');
            return null;
          };

          const renderCompactRow = (e, inGroupedCard) => {
            const isSel = Boolean(activeEntry && activeEntry.key === e.key);
            const cls = `${inGroupedCard ? 'kcsp-sync-row' : 'kcsp-sync-row-flat'} ${e.isLimitedTime ? 'limited' : ''} ${isSel ? 'selected' : ''} ${e.liveStatus === 'completed' ? 'done' : ''}`;
            const showFlatType = !inGroupedCard;
            return h(
              'div',
              {
                key: e.key,
                className: cls,
                title: `${e.code || ''} ${e.name}${e.jpName ? '\n' + e.jpName : ''}`,
                onClick: () => this.setState({ expandedSyncKey: e.key }),
              },
              [
                h('div', { key: 'l', style: { display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0, flex: 1 } }, [
                  e.chainTotal >= 2
                    ? h('span', { key: 'step', className: `kcsp-step-pill ${e.isLimitedTime ? 'limited' : ''}` }, `${e.chainStep}/${e.chainTotal}`)
                    : null,
                  showFlatType
                    ? e.isLimitedTime
                      ? h('span', { key: 'pb', className: 'kcsp-badge-limited', style: { fontSize: '10px', padding: '0 4px' } }, '⏳限时')
                      : h('span', { key: 'pb', className: 'kcsp-badge-perm', style: { fontSize: '10px', padding: '0 4px' } }, '常驻')
                    : null,
                  e.code
                    ? h('strong', { key: 'c', style: { color: e.isLimitedTime ? '#ff9bce' : '#79c0ff', flexShrink: 0, fontSize: '11.5px' } }, e.code)
                    : null,
                  h(
                    'span',
                    {
                      key: 'n',
                      style: {
                        color: isSel ? '#ffffff' : '#e6edf3',
                        fontWeight: isSel ? 600 : 500,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      },
                    },
                    e.name
                  ),
                ]),
                h('div', { key: 'r', style: { display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 } }, [
                  liveBadge(e),
                  ...(e.maps || []).slice(0, 3).map((mc) =>
                    h('span', { key: `m_${mc}`, className: `kcsp-sync-map-pill ${e.isLimitedTime ? 'limited' : ''}`, style: { cursor: 'pointer', fontSize: '10px' } }, mc)
                  ),
                  (e.maps || []).length > 3
                    ? h('span', { key: 'mm', style: { fontSize: '10px', color: '#8b949e' } }, `+${e.maps.length - 3}`)
                    : null,
                  (e.maps || []).length === 0 && (e.scraps || []).length > 0
                    ? h('span', { key: 'sc', style: { fontSize: '10px', color: '#79c0ff' } }, `拆装`)
                    : null,
                  (e.maps || []).length === 0 && (e.scraps || []).length === 0 && e.category === 'exercise'
                    ? h('span', { key: 'ex', style: { fontSize: '10px', color: '#56d364' } }, '演习')
                    : null,
                ]),
              ]
            );
          };

          const renderGroupCard = (sec) => {
            const headPill =
              sec.kind === 'limited'
                ? h('span', { key: 'kp', className: 'kcsp-badge-limited', style: { fontSize: '10px', padding: '0 5px' } }, '⏳ 限时')
                : sec.kind === 'live'
                ? h('span', { key: 'kp', className: 'kcsp-tag warn', style: { fontSize: '10px', padding: '0 5px' } }, '未收录')
                : sec.kind === 'pinned'
                ? h('span', { key: 'kp', className: 'kcsp-tag', style: { fontSize: '10px', padding: '0 5px' } }, '已标')
                : h('span', { key: 'kp', className: 'kcsp-badge-perm', style: { fontSize: '10px', padding: '0 5px' } }, '📌 常驻');

            return h('div', { key: sec.id, className: `kcsp-sync-group ${sec.kind}` }, [
              h('div', { key: 'hd', className: 'kcsp-sync-group-head' }, [
                h('div', { key: 'l', style: { display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap', minWidth: 0 } }, [
                  headPill,
                  h('strong', { key: 'tt', style: { color: '#f0f6fc' } }, sec.title),
                  sec.expiryInfo && sec.expiryInfo.state !== 'unknown'
                    ? h('span', { key: 'ex', className: `kcsp-badge-expiry ${sec.expiryInfo.urgency || ''}`, style: { fontSize: '10px', padding: '0 5px' } }, sec.expiryInfo.shortText)
                    : null,
                ]),
                h('span', { key: 'r', style: { fontSize: '10.5px', color: '#8b949e', flexShrink: 0 } }, `${sec.items.length}项${sec.hasChain ? '·链' : ''}`),
              ]),
              h('div', { key: 'bd' }, sec.items.map((e) => renderCompactRow(e, true))),
            ]);
          };

          const renderDetailPane = (e) => {
            if (!e) {
              return h('div', { style: { padding: '24px 8px', textAlign: 'center', color: '#7d8590', fontSize: '12px' } }, '点击左侧任意任务查看完整编成要求与奖励明细');
            }
            const catLabel = QuestSync.CATEGORY_LABELS[e.category] || '其他';
            const wikiLink = e.code
              ? `${e.inLatest ? QuestSync.KCWIKI_LATEST_PAGE_URL : QuestSync.KCWIKI_MAIN_PAGE_URL}#${encodeURIComponent(e.code)}`
              : QuestSync.KCWIKI_LATEST_PAGE_URL;
            const rewardLines = formatRewardLines(e.reward);

            return h('div', { className: 'kcsp-sync-pane-card' }, [
              // 顶部标签与标题
              h('div', { key: 'hd' }, [
                h('div', { key: 'tags', style: { display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap', marginBottom: '4px' } }, [
                  e.chainTotal >= 2
                    ? h('span', { key: 'step', className: `kcsp-step-pill ${e.isLimitedTime ? 'limited' : ''}` }, `第 ${e.chainStep}/${e.chainTotal} 步`)
                    : null,
                  e.isLimitedTime
                    ? h('span', { key: 'pb', className: 'kcsp-badge-limited' }, e.period === 'weekly' ? '⏳ 限时周常' : '⏳ 限时任务')
                    : h('span', { key: 'pb', className: 'kcsp-badge-perm' }, QuestSync.PERIOD_LABELS[e.period] === '单次' ? '常驻任务' : (QuestSync.PERIOD_LABELS[e.period] || '常驻任务')),
                  h('span', { key: 'cat', className: 'kcsp-tag', style: { fontSize: '10.5px', padding: '0 5px' } }, catLabel),
                  e.code ? h('strong', { key: 'c', style: { color: e.isLimitedTime ? '#ff9bce' : '#79c0ff', fontSize: '12.5px' } }, e.code) : null,
                  e.api_no ? h('span', { key: 'id', style: { fontSize: '11.5px', color: '#7d8590' } }, `#${e.api_no}`) : null,
                  e.isLimitedTime && e.expiryInfo && e.expiryInfo.state !== 'unknown'
                    ? h('span', { key: 'ex', className: `kcsp-badge-expiry ${e.expiryInfo.urgency || ''}` }, e.expiryInfo.shortText)
                    : null,
                  liveBadge(e),
                  e.progressText ? h('span', { key: 'pr', style: { fontSize: '11px', color: '#56d364', fontWeight: 600 } }, e.progressText) : null,
                  e.isUncataloged && !e.matched
                    ? h('span', { key: 'um', className: 'kcsp-tag warn', style: { fontSize: '10px', padding: '0 4px' } }, '待百科更新')
                    : null,
                ]),
                h('div', { key: 'nm', style: { fontSize: '14px', fontWeight: 700, color: '#f0f6fc', lineHeight: 1.35 } }, e.name),
                e.jpName
                  ? h('div', { key: 'jp', style: { fontSize: '11.5px', color: '#8b949e', marginTop: '2px' } }, e.jpName)
                  : null,
              ]),

              // 操作行 + 快捷跳海图配装
              h('div', { key: 'ops', style: { display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' } }, [
                ...(e.maps || []).map((mc) =>
                  h(
                    'button',
                    {
                      key: `m_${mc}`,
                      className: `kcsp-sync-map-pill ${e.isLimitedTime ? 'limited' : ''}`,
                      style: { padding: '2px 7px', fontSize: '11px' },
                      title: `跳转到 ${mc} 配装模板`,
                      onClick: () => this.jumpToMapOrSyncDetail(mc, e.key),
                    },
                    `${mc} 配装↗`
                  )
                ),
                e.canAddFactory
                  ? h(
                      'button',
                      {
                        key: 'af',
                        className: `kcsp-text-btn ${e.addedToFactory ? 'warn' : ''}`,
                        onClick: () => this.toggleSyncedFactoryQuest(e),
                      },
                      e.addedToFactory ? '移出工厂拆装' : '+ 加入工厂拆装'
                    )
                  : null,
                e.canPinSortie
                  ? h(
                      'button',
                      {
                        key: 'ps',
                        className: `kcsp-text-btn ${e.pinnedToSortie ? 'warn' : ''}`,
                        onClick: () => this.togglePinnedSortieQuest(e),
                      },
                      e.pinnedToSortie ? '取消统筹标记' : e.category === 'exercise' ? '标到演习统筹' : '标到出击统筹'
                    )
                  : null,
                h('button', { key: 'wk', className: 'kcsp-text-btn', onClick: () => openExternalUrl(wikiLink) }, '打开百科↗'),
              ]),

              // 达成条件 / 编成要求（高亮重点区域）
              e.memo || (e.pre && e.pre.length > 0) || (e.scraps && e.scraps.length > 0)
                ? h('div', { key: 'req', className: `kcsp-sync-pane-box req ${e.isLimitedTime ? 'limited' : ''}` }, [
                    h('div', { key: 'lb', className: 'kcsp-sync-pane-label', style: { color: e.isLimitedTime ? '#ff9bce' : '#79c0ff' } }, '达成条件与编成 / 拆装要求'),
                    e.pre && e.pre.length > 0
                      ? h('div', { key: 'pre', style: { marginBottom: '4px', fontSize: '11.5px', color: '#e3b341' } }, `前置任务：${e.pre.join(' + ')}`)
                      : null,
                    (e.scraps || []).length > 0
                      ? h('div', { key: 'sc', style: { display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '4px' } }, [
                          ...e.scraps.map((s, si) =>
                            h('span', { key: `s_${si}`, className: 'kcsp-tag', style: { color: '#79c0ff', fontSize: '11px' } }, `废弃：${formatScrapMini(s)}`)
                          ),
                          ...(e.resources || []).map((r, ri) =>
                            h('span', { key: `r_${ri}`, className: 'kcsp-tag warn', style: { fontSize: '11px' } }, `准备：${r.label}×${r.amount}`)
                          ),
                          e.isConversion ? h('span', { key: 'cv', className: 'kcsp-tag warn', style: { fontSize: '11px' } }, '含旗舰装备/上交') : null,
                        ])
                      : null,
                    e.memo ? h('div', { key: 'mm', style: { color: '#f0f6fc' } }, e.memo) : null,
                  ])
                : null,

              // 任务奖励（多选奖励自动分行，清晰不挤）
              rewardLines.length > 0
                ? h('div', { key: 'rw', className: 'kcsp-sync-pane-box reward' }, [
                    h('div', { key: 'lb', className: 'kcsp-sync-pane-label', style: { color: '#56d364' } }, '任务奖励'),
                    ...rewardLines.map((ln, idx) =>
                      h('div', { key: idx, style: { color: idx === 0 && !ln.startsWith('以下') ? '#c9d1d9' : '#e6edf3' } }, ln)
                    ),
                  ])
                : null,

              // 原文说明
              e.desc
                ? h('div', { key: 'ds', className: 'kcsp-sync-pane-box' }, [
                    h('div', { key: 'lb', className: 'kcsp-sync-pane-label' }, '游戏任务说明'),
                    h('div', { key: 'tx' }, e.desc),
                  ])
                : null,

              h(
                'div',
                { key: 'meta', style: { fontSize: '11px', color: '#6e7681', lineHeight: 1.5 } },
                `${e.sectionTitle ? `分节：${e.sectionTitle} ｜ ` : ''}来源：${(e.sources || []).join(' + ') || '本地缓存'}`
              ),
            ]);
          };

          return h('div', { className: 'kcsp-body' }, [
            // 单行紧凑工具栏（合并页签、筛选、搜索与同步按钮，最大化释放任务浏览高度）
            h('div', { key: 'tb', className: 'kcsp-sync-toolbar' }, [
              h('div', { key: 'l', style: { display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' } }, [
                subSeg,
                ...[
                  ['smart', `最新(${syncView.smartQuests.length})`],
                  ['limited', `⏳限时(${syncView.limitedQuests.length})`],
                  ['live', `未收录(${syncView.uncatalogedLive.length})`],
                  ['all', `全库(${syncView.allSyncedQuests.length})`],
                ].map(([k, lbl]) =>
                  h(
                    'button',
                    {
                      key: k,
                      className: `kcsp-filter-chip ${filterMode === k ? 'on' : ''}`,
                      onClick: () => this.setState({ questSyncFilter: k }),
                    },
                    lbl
                  )
                ),
              ]),
              h('div', { key: 'r', style: { display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' } }, [
                h('input', {
                  key: 'inp',
                  className: 'kcsp-search',
                  style: { width: '132px', padding: '3px 8px', fontSize: '12px' },
                  placeholder: '搜代号/海域/名...',
                  value: this.state.questSyncSearch || '',
                  onChange: (e) => this.setState({ questSyncSearch: e.target.value }),
                }),
                this.renderSyncToolbarBtn(syncView),
              ]),
            ]),

            // 仅在异常警告或百科编辑占位时展示紧凑条，正常同步完成不额外占用顶部行
            this.state.questSyncNotice && this.state.questSyncNoticeLevel === 'warn'
              ? this.renderQuestSyncNoticeBanner()
              : null,

            (syncView.editingSections || []).length > 0
              ? h('div', { key: 'ed', className: 'kcsp-sync-strip warn' }, [
                  h(
                    'span',
                    { key: 'm' },
                    `百科编辑中：${syncView.editingSections.map((s) => `${s.title}(${s.pendingCount}占位)`).join('；')}，稍后再点同步即可。`
                  ),
                ])
              : null,

            // 左右双栏工作区：左紧凑分节任务链 + 右完整详情阅读面
            totalVisibleCount === 0
              ? h('div', { key: 'empty', className: 'kcsp-list-wrap kcsp-scroll', style: { padding: '24px 14px', textAlign: 'center', color: '#8b949e', fontSize: '12.5px', lineHeight: 1.7 } }, [
                  !state.syncedAt && syncView.uncatalogedLive.length === 0
                    ? '尚未同步在线任务库。点击右上角「同步最新任务」，将自动拉取 kcQuests 与舰娘百科「最新任务」。'
                    : filterMode === 'live'
                    ? '当前已翻阅/接取的游戏任务均已收录在内置库中。若刚更新新任务，请先在游戏任务栏翻到对应页。'
                    : '当前筛选条件下暂无任务条目。',
                ])
              : h('div', { key: 'split', className: 'kcsp-sync-split' }, [
                  h('div', { key: 'left', className: 'kcsp-sync-left kcsp-scroll' }, [
                    ...(useGrouped
                      ? visibleSections.map(renderGroupCard)
                      : visibleFlat.map((e) => renderCompactRow(e, false))),
                    truncated
                      ? h('div', { key: 'tr', style: { padding: '6px', textAlign: 'center', fontSize: '11px', color: '#8b949e' } }, `仅展示前 ${capLimit} 条，输入关键词可搜全部 ${flatPool.length} 条`)
                      : null,
                    h('div', { key: 'ft', className: 'kcsp-sync-footer' }, [
                      h(
                        'span',
                        { key: 'inf' },
                        `同步 ${syncedTimeTxt}${state.primarySourceLabel ? ` · ${state.primarySourceLabel}` : ''}${wikiSrc && wikiSrc.ok ? ` · 百科✓(${wikiSrc.count})` : ''}${this.state.questSyncNotice && this.state.questSyncNoticeLevel !== 'warn' ? ` · ${this.state.questSyncNotice}` : ''}`
                      ),
                      h('div', { key: 'ops', style: { display: 'flex', gap: '6px' } }, [
                        h('button', { key: 'wk', className: 'kcsp-text-btn', style: { fontSize: '11px', padding: '1px 5px' }, onClick: () => openExternalUrl(QuestSync.KCWIKI_LATEST_PAGE_URL) }, '百科最新↗'),
                        state.syncedAt
                          ? h('button', { key: 'cl', className: 'kcsp-text-btn', style: { fontSize: '11px', padding: '1px 5px' }, onClick: () => this.clearSyncedQuestCache() }, '清缓存')
                          : null,
                      ]),
                    ]),
                  ]),
                  h('div', { key: 'right', className: 'kcsp-sync-right kcsp-scroll' }, [
                    renderDetailPane(activeEntry),
                  ]),
                ]),
          ]);
        }

        renderQuestsTab(questResolution, portIndex, rawData, syncView) {
          const hvRes = HighValueQuests.evaluateHighValueQuests(
            portIndex,
            (rawData && rawData.quests) || this.props.quests || {},
            this.props.observedQuests || (rawData && rawData.observedQuests) || {},
            this.state.manualOverrides,
            this.state.sortMode
          );
          const eoRes = EOTracker.evaluateEoProgress(
            (rawData && rawData.maps) || this.props.maps || {},
            questResolution,
            this.state.eoOverrides
          );

          const subMode = this.state.questSubTab; // 'periodic' | 'high_value' | 'eo'
          const qLower = (this.state.questSearch || '').trim().toLowerCase();

          const subSeg = h('div', { key: 'qseg', className: 'kcsp-seg' }, [
            h(
              'button',
              {
                key: 'per',
                className: `kcsp-seg-btn ${subMode === 'periodic' ? 'active' : ''}`,
                onClick: () => this.setState({ questSubTab: 'periodic' }),
              },
              '周期'
            ),
            h(
              'button',
              {
                key: 'hv',
                className: `kcsp-seg-btn ${subMode === 'high_value' ? 'active' : ''}`,
                onClick: () => this.setState({ questSubTab: 'high_value' }),
              },
              `大奖(${hvRes.counts.ready})`
            ),
            h(
              'button',
              {
                key: 'eo',
                className: `kcsp-seg-btn ${subMode === 'eo' ? 'active' : ''}`,
                onClick: () => this.setState({ questSubTab: 'eo' }),
              },
              eoRes.remainingMedals > 0 ? `EO(剩${eoRes.remainingMedals})` : 'EO(清)'
            ),
            h(
              'button',
              {
                key: 'sync',
                className: `kcsp-seg-btn ${subMode === 'sync' ? 'active' : ''}`,
                onClick: () => this.setState({ questSubTab: 'sync' }),
              },
              syncView && (syncView.latestLimitedCount > 0 || syncView.badgeCount > 0)
                ? `同步(${[
                    syncView.latestLimitedCount > 0 ? `⏳${syncView.latestLimitedCount}` : '',
                    syncView.badgeCount > 0 ? `${syncView.badgeCount}新` : '',
                  ]
                    .filter(Boolean)
                    .join('·')})`
                : syncView && syncView.editingPending > 0
                ? '同步(编辑中)'
                : '同步'
            ),
          ]);

          if (subMode === 'sync' && syncView) {
            return this.renderQuestSyncView(syncView, subSeg);
          }

          // ── 子视图 C：月度 EO 勋章海图进度与一键跳配装 ──
          if (subMode === 'eo') {
            return h('div', { className: 'kcsp-body' }, [
              h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
                h('div', { key: 'l', style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' } }, [
                  subSeg,
                  h(
                    'span',
                    { key: 'stat', className: 'kcsp-tag' },
                    `本月已斩 ${eoRes.clearedCount}/${eoRes.totalCount}`
                  ),
                ]),
                h('div', { key: 'r', className: 'kcsp-subtle-pills' }, [
                  eoRes.remainingMedals > 0 || eoRes.remainingRanking > 0
                    ? h(
                        'span',
                        { key: 'rem', className: 'kcsp-tag warn' },
                        `本月待拿：勋章×${eoRes.remainingMedals}  战果+${eoRes.remainingRanking}`
                      )
                    : h('span', { key: 'done', className: 'kcsp-tag ok' }, '✓ 本月全部 EO 勋章与战果已拿满'),
                  eoRes.earnedMedals > 0 || eoRes.earnedRanking > 0
                    ? h(
                        'span',
                        { key: 'got', className: 'kcsp-tag ok' },
                        `已入账：勋章×${eoRes.earnedMedals}  战果+${eoRes.earnedRanking}`
                      )
                    : null,
                ]),
              ]),

              h(
                'div',
                { key: 'lw', className: 'kcsp-list-wrap kcsp-scroll' },
                eoRes.rows.map((eo) =>
                  h(
                    'div',
                    {
                      key: eo.mapId,
                      className: `kcsp-list-row ${eo.cleared ? 'done' : ''}`,
                      title: eo.shortTip,
                    },
                    [
                      h('div', { key: 'l', className: 'kcsp-row-left', style: { flexWrap: 'wrap' } }, [
                        h('strong', { key: 'cd', style: { color: '#79c0ff', minWidth: '34px' } }, eo.code),
                        h('span', { key: 'nm', className: 'kcsp-item-main' }, eo.name),
                        h(
                          'span',
                          {
                            key: 'gg',
                            className: `kcsp-tag ${eo.cleared ? 'ok' : 'warn'}`,
                          },
                          eo.gaugeText
                        ),
                        eo.stackableQuests.length > 0 && !eo.cleared
                          ? h(
                              'span',
                              { key: 'sq', style: { fontSize: '12px', color: '#e3b341' } },
                              `可顺路：${eo.stackableQuests.map((sq) => `${sq.code} ${sq.name}`).join(' / ')}`
                            )
                          : h('span', { key: 'tip', style: { fontSize: '12px', color: '#7d8590' } }, eo.shortTip),
                      ]),
                      h('div', { key: 'r', className: 'kcsp-row-right' }, [
                        h('span', { key: 'rw', className: 'kcsp-tag' }, eo.rewardSummary),
                        h(
                          'button',
                          {
                            key: 'tg',
                            className: 'kcsp-text-btn',
                            onClick: () => this.toggleEoCleared(eo.mapId, eo.cleared),
                          },
                          eo.cleared ? '标未斩' : '标已斩'
                        ),
                        h(
                          'button',
                          {
                            key: 'ym',
                            className: 'kcsp-text-btn',
                            title: `打开 NGA 梦美 v3.0【${eo.code}】攻略楼层`,
                            onClick: () => openExternalUrl(MapTemplates.getYumemiGuideUrl(eo.code)),
                          },
                          '攻略↗'
                        ),
                        h(
                          'button',
                          {
                            key: 'go',
                            className: 'kcsp-text-btn',
                            style: { background: 'rgba(56, 139, 253, 0.18)', color: '#79c0ff', fontWeight: 600 },
                            onClick: () => this.jumpToEoTemplate(eo.preferTemplateId),
                          },
                          '去配装'
                        ),
                      ]),
                    ]
                  )
                )
              ),
            ]);
          }

          // ── 子视图 B：年常 / 高价值单次任务可立即变现雷达 ──
          if (subMode === 'high_value') {
            const hvFiltered = hvRes.items.filter((it) => {
              if (this.state.hvFilter === 'ready') {
                if (it.isCompleted || it.readiness !== 'ready') return false;
              } else if (this.state.hvFilter === 'almost') {
                if (it.isCompleted || it.readiness !== 'almost') return false;
              } else if (this.state.hvFilter === 'missing') {
                if (it.isCompleted || it.readiness !== 'missing') return false;
              }
              if (this.state.hvTierFilter !== 'ALL' && it.tier !== this.state.hvTierFilter) {
                return false;
              }
              if (qLower) {
                const hay = `${it.code} ${it.api_no} ${it.name} ${it.jpName} ${it.rewardBadge} ${it.mapsText} ${it.choiceTip}`.toLowerCase();
                if (!hay.includes(qLower)) return false;
              }
              return true;
            });

            return h('div', { className: 'kcsp-body' }, [
              h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
                h('div', { key: 'l', style: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' } }, [
                  subSeg,
                  ...[
                    ['ready', `船已齐可打 (${hvRes.counts.ready})`],
                    ['almost', `差改造/练度 (${hvRes.counts.almost})`],
                    ['missing', `缺舰 (${hvRes.counts.missing})`],
                    ['all', '全部'],
                  ].map(([k, lbl]) =>
                    h(
                      'button',
                      {
                        key: k,
                        className: `kcsp-filter-chip ${this.state.hvFilter === k ? 'on' : ''}`,
                        onClick: () => this.setState({ hvFilter: k }),
                      },
                      lbl
                    )
                  ),
                ]),
                h('div', { key: 'r', style: { display: 'flex', alignItems: 'center', gap: '8px' } }, [
                  h(
                    'select',
                    {
                      key: 'tf',
                      className: 'kcsp-quiet-select',
                      value: this.state.hvTierFilter,
                      onChange: (e) => this.setState({ hvTierFilter: e.target.value }),
                    },
                    [
                      h('option', { key: 'all', value: 'ALL' }, '全部大奖'),
                      h('option', { key: 'cat', value: 'catapult' }, '甲板 / 蓝图'),
                      h('option', { key: 'exp', value: 'expansion' }, '打孔 / 仓库位'),
                      h('option', { key: 'rep', value: 'report' }, '详报 / 顶级装'),
                      h('option', { key: 'yr', value: 'yearly' }, '年常资材'),
                    ]
                  ),
                  h('input', {
                    key: 'inp',
                    className: 'kcsp-search',
                    style: { width: '210px' },
                    placeholder: '搜甲板 / 大和 / By10...',
                    value: this.state.questSearch,
                    onChange: (e) => this.setState({ questSearch: e.target.value }),
                  }),
                ]),
              ]),

              h('div', { key: 'lw', className: 'kcsp-list-wrap kcsp-scroll' }, [
                hvFiltered.length === 0
                  ? h('div', { key: 'emp', style: { color: '#8b949e', padding: '12px 4px' } }, '当前筛选下没有匹配的大奖任务。')
                  : null,
                ...hvFiltered.map((it) => {
                  const isOpen = this.state.expandedHvId === it.api_no;
                  const rewardCls =
                    it.tier === 'catapult' ? 'warn' : it.tier === 'expansion' ? 'ok' : '';
                  return h(
                    'div',
                    {
                      key: it.api_no,
                      className: `kcsp-hv-card ${it.isCompleted ? 'done' : ''}`,
                      onClick: () =>
                        this.setState((p) => ({
                          expandedHvId: p.expandedHvId === it.api_no ? null : it.api_no,
                        })),
                    },
                    [
                      h('div', { key: 'top', className: 'kcsp-hv-top' }, [
                        h('div', { key: 'l', className: 'kcsp-row-left' }, [
                          h('strong', { key: 'cd', style: { color: '#79c0ff', minWidth: '42px' } }, it.code),
                          it.isYearly
                            ? h('span', { key: 'cy', className: 'kcsp-tag', style: { padding: '1px 6px', fontSize: '11px' } }, it.cycleLabel)
                            : null,
                          h('span', { key: 'nm', className: 'kcsp-item-main' }, it.name),
                          h('span', { key: 'mp', style: { color: '#7d8590', fontSize: '12px', whiteSpace: 'nowrap' } }, it.mapsText),
                        ]),
                        h('div', { key: 'r', className: 'kcsp-row-right' }, [
                          it.questStatus === 'active'
                            ? h('span', { key: 'ac', className: 'kcsp-tag ok' }, it.progressFlagText ? `进行中 ${it.progressFlagText}` : '进行中')
                            : it.questStatus === 'unlocked'
                            ? h('span', { key: 'ul', className: 'kcsp-tag warn' }, '已刷出可勾')
                            : null,
                          it.readiness !== 'ready'
                            ? h(
                                'span',
                                {
                                  key: 'gap',
                                  className: `kcsp-where ${it.readiness === 'almost' ? 'other' : 'danger'}`,
                                },
                                it.readiness === 'almost' ? '差改造/练度' : '缺指定舰'
                              )
                            : null,
                          h('span', { key: 'rw', className: `kcsp-tag ${rewardCls}` }, it.rewardBadge),
                          h(
                            'button',
                            {
                              key: 'done',
                              className: 'kcsp-text-btn',
                              onClick: (ev) => this.toggleHvCompleted(it.api_no, it.isCompleted, ev),
                            },
                            it.isCompleted ? '撤销已做' : '标为已做'
                          ),
                        ]),
                      ]),

                      isOpen
                        ? h('div', { key: 'det', className: 'kcsp-hv-detail' }, [
                            it.matchedShips.length > 0
                              ? h(
                                  'div',
                                  { key: 'ships', className: 'kcsp-ship-chips' },
                                  it.matchedShips.map((ms) =>
                                    h('span', { key: ms.rosterId, className: 'kcsp-ship-chip' }, [
                                      `${ms.zhName} Lv.${ms.lv}`,
                                      h('span', { key: 'w' }, ms.whereText),
                                    ])
                                  )
                                )
                              : null,
                            it.gapSummary
                              ? h('div', { key: 'gp', style: { color: it.readiness === 'almost' ? '#e3b341' : '#ff7b72' } }, `待补齐：${it.gapSummary}`)
                              : null,
                            h('div', { key: 'jp' }, `日文原名：${it.jpName}`),
                            h('div', { key: 'adv', style: { color: '#c9d1d9' } }, `领奖建议：${it.choiceTip}`),
                          ])
                        : null,
                    ]
                  );
                }),
              ]),
            ]);
          }

          // ── 子视图 A：日常/周常/月常/季常周期任务列表 ──
          const list = questResolution.quests.filter((q) => {
            if (this.state.questPeriodFilter !== 'ALL' && q.period !== this.state.questPeriodFilter) return false;
            if (this.state.questCatFilter !== 'ALL' && q.category !== this.state.questCatFilter) return false;
            if (qLower) {
              const hay = `${q.code} ${q.api_no} ${q.name} ${q.jpName} ${q.desc}`.toLowerCase();
              if (!hay.includes(qLower)) return false;
            }
            return true;
          });

          const statusText = {
            active: '进行中',
            unlocked: '待勾选',
            locked: '未解锁',
            completed: '已完成',
          };

          return h('div', { className: 'kcsp-body' }, [
            h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
              h('div', { key: 'l', style: { display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' } }, [
                subSeg,
                ...[
                  ['ALL', '全部'],
                  ['daily', '日常'],
                  ['weekly', '周常'],
                  ['monthly', '月常'],
                  ['quarterly', '季常'],
                ].map(([k, lbl]) =>
                  h(
                    'button',
                    {
                      key: k,
                      className: `kcsp-filter-chip ${this.state.questPeriodFilter === k ? 'on' : ''}`,
                      onClick: () => this.setState({ questPeriodFilter: k }),
                    },
                    lbl
                  )
                ),
                Object.keys(this.state.manualOverrides).length > 0
                  ? h('button', { key: 'rst', className: 'kcsp-text-btn warn', onClick: () => this.clearAllOverrides() }, '重置标记')
                  : null,
              ]),
              h('input', {
                key: 'inp',
                className: 'kcsp-search',
                placeholder: '搜索任务代号(Bm7) / 海域(2-5) / 名称...',
                value: this.state.questSearch,
                onChange: (e) => this.setState({ questSearch: e.target.value }),
              }),
            ]),

            h(
              'div',
              { key: 'lw', className: 'kcsp-list-wrap kcsp-scroll' },
              list.map((q) =>
                h(
                  'div',
                  {
                    key: q.api_no,
                    className: `kcsp-list-row ${q.status === 'completed' ? 'done' : ''}`,
                    title: `日文：${q.jpName}\n奖励：${q.rewards.summary}${q.rewards.choiceAdvice ? '\n建议：' + q.rewards.choiceAdvice : ''}`,
                  },
                  [
                    h('div', { key: 'l', style: { minWidth: 0, flex: 1 } }, [
                      h('div', { key: '1', style: { display: 'flex', alignItems: 'center', gap: '8px' } }, [
                        h('strong', { key: 'c', style: { color: '#79c0ff' } }, q.code),
                        h('strong', { key: 'n' }, q.name),
                        q.progressText ? h('span', { key: 'p', style: { fontSize: '11.5px', color: '#e3b341' } }, q.progressText) : null,
                      ]),
                      h('div', { key: '2', style: { fontSize: '12px', color: '#8b949e', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, `${q.desc}  |  ${q.rewards.summary}`),
                    ]),
                    h(
                      'button',
                      {
                        key: 'btn',
                        className: `kcsp-text-btn ${q.status === 'unlocked' ? 'warn' : ''}`,
                        onClick: () => this.cycleQuestOverride(q.api_no, q.status),
                      },
                      statusText[q.status] || '待勾选'
                    ),
                  ]
                )
              )
            ),
          ]);
        }

        // ==================== Tab 5：战果工作台（本服5档战果线 + 档位差距 + 迷你战果 + 战果计算器） ====================
        renderServerTierStrip(dash) {
          const sid = dash.serverInfo.serverId;
          const srv = dash.serverInfo.server;
          const cts = dash.currentTierStatus;
          const ft = dash.focusedTier;
          const srcLabels = {
            live: 'Senka实时',
            ingame: '游戏内榜单',
            manual: '手动校准',
            seed: '基准快照',
          };
          const srcTxt = srcLabels[dash.serverDataSource] || '实时';
          const fmtIntSigned = (v) => {
            if (v === null || v === undefined) return '-';
            const r = Math.round(Number(v));
            return r >= 0 ? `+${r}` : `${r}`;
          };
          const timeMatch = (dash.serverUpdatedText || '').match(/(\d{2}:\d{2})/);
          const shortTime = timeMatch ? timeMatch[1] : '';
          const shortZone = cts ? cts.zoneLabel.split(' ')[0] : '圈外';

          return h('div', { key: 'srv-tiers' }, [
            // 单行精简顶栏：本服简称 + 当前所处档位及距线差值 + 更新时刻 + 手改按钮（零折行）
            h('div', { key: 'th', className: 'kcsp-tier-head' }, [
              h('div', { key: 'l', className: 'kcsp-tier-head-left' }, [
                h('strong', { key: 'sv', style: { color: '#c9d1d9', flexShrink: 0 } }, `${srv.id}服 ${srv.shortZh}`),
                cts
                  ? cts.inRank
                    ? h('span', { key: 'st', style: { color: '#56d364', fontWeight: 600 } }, [
                        `${shortZone}`,
                        cts.floorTier ? ` 超${fmtIntSigned(cts.floorTier.gap)}` : '',
                        cts.nextTier
                          ? h(
                              'span',
                              { key: 'nx', style: { color: '#79c0ff', marginLeft: '6px', fontWeight: 500 } },
                              `距${cts.nextTier.label.slice(0, 2)} ${fmtIntSigned(cts.nextTier.gap)}`
                            )
                          : null,
                      ])
                    : h('span', { key: 'st', style: { color: '#ff7b72', fontWeight: 600 } }, [
                        cts.nextTier ? `圈外 (距三群 ${fmtIntSigned(cts.nextTier.gap)})` : '圈外',
                        dash.totalPlannedBonus > 0 && ft && ft.diffWithBonus !== null
                          ? h(
                              'span',
                              {
                                key: 'pb',
                                style: {
                                  color: ft.diffWithBonus >= 0 ? '#56d364' : '#e3b341',
                                  marginLeft: '6px',
                                  fontWeight: 500,
                                },
                              },
                              `含炮${ft.label}${fmtIntSigned(ft.diffWithBonus)}`
                            )
                          : null,
                      ])
                  : null,
              ]),
              h('div', { key: 'r', className: 'kcsp-tier-head-right' }, [
                this.state.senkaSyncNotice
                  ? h('span', { key: 'ntc', style: { color: '#56d364', fontSize: '11px' } }, '已同步')
                  : shortTime
                  ? h(
                      'span',
                      {
                        key: 'tm',
                        style: { color: '#6e7681', fontSize: '11px' },
                        title: `数据源：${srcTxt} (${dash.serverUpdatedText})\n点击下方任意档位卡片即可设为目标战果`,
                      },
                      shortTime
                    )
                  : null,
                h(
                  'button',
                  {
                    key: 'ed',
                    className: `kcsp-text-btn ${this.state.editSenkaCutoffs ? 'warn' : ''}`,
                    style: { padding: '1px 6px', fontSize: '11px' },
                    onClick: () =>
                      this.setState((p) => ({ editSenkaCutoffs: !p.editSenkaCutoffs })),
                  },
                  this.state.editSenkaCutoffs ? '完成' : '手改'
                ),
              ]),
            ]),

            // 5 等分紧凑单行卡片：每行仅放短词，严禁横向拥挤折行
            h(
              'div',
              { key: 'strip', className: 'kcsp-tier-strip' },
              dash.tierRows.map((tr) => {
                const isTarget =
                  !this.state.editSenkaCutoffs &&
                  ((ft && ft.rank === tr.rank) || (dash.targetSenka === tr.cutoff && tr.cutoff > 0));
                const gapInt = tr.diffFromMe !== null ? Math.round(tr.diffFromMe) : null;
                let gapCls = '';
                let gapText = '-';
                if (gapInt !== null) {
                  if (gapInt >= 0) {
                    gapCls = 'above';
                    gapText = `超 +${gapInt}`;
                  } else if (Math.abs(gapInt) <= 250) {
                    gapCls = 'close';
                    gapText = `差 ${gapInt}`;
                  } else {
                    gapCls = 'behind';
                    gapText = `差 ${gapInt}`;
                  }
                }

                return h(
                  'div',
                  {
                    key: tr.rank,
                    className: `kcsp-tier-card ${isTarget ? 'active' : ''}`,
                    title: `${srv.zhName} ${tr.label} (${tr.badge}) 当前线：${tr.cutoff}\n我的总战果 (${dash.estimatedCurrentTotal}) 与该线差距：${fmtIntSigned(
                      tr.diffFromMe
                    )}${
                      dash.totalPlannedBonus > 0
                        ? `\n计入计划EO/大炮后差距：${fmtIntSigned(tr.diffWithBonus)}`
                        : ''
                    }${
                      tr.delta !== null ? `\n较上一轮结算涨幅：${fmtIntSigned(tr.delta)}` : ''
                    }${tr.prediction ? `\n月末预测线：${tr.prediction}` : ''}\n点击设为目标战果`,
                    onClick: () => {
                      if (this.state.editSenkaCutoffs || !tr.cutoff) return;
                      this.updateSenkaState((cur) => ({
                        ...cur,
                        focusTierRank: tr.rank,
                        targetSenka: tr.cutoff,
                      }));
                    },
                  },
                  [
                    h('div', { key: 'top', className: 'kcsp-tier-top' }, [
                      h('strong', { key: 'lb' }, tr.label),
                      tr.delta !== null && tr.delta !== 0
                        ? h(
                            'span',
                            { key: 'd', className: 'kcsp-tier-delta' },
                            tr.delta > 0 ? `↑${tr.delta}` : `↓${Math.abs(tr.delta)}`
                          )
                        : null,
                    ]),
                    this.state.editSenkaCutoffs
                      ? h('input', {
                          key: 'inp',
                          type: 'number',
                          className: 'kcsp-search',
                          style: { width: '100%', padding: '1px 4px', margin: '2px 0', fontSize: '12.5px', fontWeight: 700 },
                          value: tr.cutoff || '',
                          onClick: (e) => e.stopPropagation(),
                          onChange: (e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            this.updateSenkaState((cur) => {
                              const prevSrv = (cur.serverCutoffsCache && cur.serverCutoffsCache[sid]) || {
                                serverId: sid,
                                cutoffs: { ...(srv.seedCutoff || {}) },
                                deltas: {},
                                predictions: {},
                              };
                              return {
                                ...cur,
                                cutoffs: { ...(cur.cutoffs || {}), [tr.rank]: val },
                                serverCutoffsCache: {
                                  ...(cur.serverCutoffsCache || {}),
                                  [sid]: {
                                    ...prevSrv,
                                    cutoffs: { ...(prevSrv.cutoffs || {}), [tr.rank]: val },
                                    updatedAt: Date.now(),
                                    source: 'manual',
                                  },
                                },
                              };
                            });
                          },
                        })
                      : h('div', { key: 'val', className: 'kcsp-tier-val' }, [
                          h('span', { key: 'n', className: 'kcsp-tier-num' }, tr.cutoff || '-'),
                          tr.prediction
                            ? h('span', { key: 'p', style: { fontSize: '10px', color: '#8b949e' } }, `预${tr.prediction}`)
                            : null,
                        ]),
                    h('div', { key: 'gap', className: `kcsp-tier-gap ${gapCls}` }, gapText),
                  ]
                );
              })
            ),
          ]);
        }

        renderSenkaTab(rawData, questRes) {
          const dash = SenkaTracker.evaluateSenkaDashboard(
            this.state.senkaState,
            rawData,
            questRes,
            this.state.eoOverrides
          );
          const sub = this.state.senkaSubTab; // 'calc' | 'mini'
          const win = dash.windows;
          const srvInfo = dash.serverInfo;
          const autoSrvObj = srvInfo.autoDetectedId
            ? SenkaTracker.KC_SERVERS[srvInfo.autoDetectedId - 1]
            : null;

          const subSeg = h('div', { key: 'sseg', className: 'kcsp-seg' }, [
            h(
              'button',
              {
                key: 'calc',
                className: `kcsp-seg-btn ${sub === 'calc' ? 'active' : ''}`,
                onClick: () => this.setState({ senkaSubTab: 'calc' }),
              },
              '战果计算器'
            ),
            h(
              'button',
              {
                key: 'mini',
                className: `kcsp-seg-btn ${sub === 'mini' ? 'active' : ''}`,
                onClick: () => this.setState({ senkaSubTab: 'mini' }),
              },
              '迷你战果简报'
            ),
          ]);

          const serverSelect = h(
            'select',
            {
              key: 'srvsel',
              className: 'kcsp-quiet-select',
              title: '自动识别当前所在镇守府服务器，也可手动切换查看其他服务器战果线',
              value: srvInfo.isManual ? String(srvInfo.serverId) : 'AUTO',
              onChange: (e) => {
                const v = e.target.value;
                const nextManual = v === 'AUTO' ? null : Number(v);
                const nextResolved = SenkaTracker.resolveServerInfo(
                  rawData && rawData.server,
                  nextManual
                );
                this.updateSenkaState((cur) => ({
                  ...cur,
                  manualServerId: nextManual,
                }));
                this.syncServerCutoffs(nextResolved.serverId, false);
              },
            },
            [
              h(
                'option',
                { key: 'auto', value: 'AUTO' },
                autoSrvObj
                  ? `自动: ${autoSrvObj.id}服 ${autoSrvObj.shortZh}`
                  : `当前: ${srvInfo.server.id}服 ${srvInfo.server.shortZh}`
              ),
              ...SenkaTracker.KC_SERVERS.map((sv) =>
                h('option', { key: sv.id, value: String(sv.id) }, `${sv.id}服 ${sv.zhName}`)
              ),
            ]
          );

          const cutoffBanner = win.isMonthEndDeadZone
            ? h('span', { key: 'cd', className: 'kcsp-tag warn' }, `${win.periodLabel} (距解封 ${win.countdownText})`)
            : h(
                'span',
                { key: 'cd', className: 'kcsp-tag' },
                `${win.periodLabel}  |  距结算 ${win.countdownText} (剩 ${win.daysLeftCeil} 天)`
              );

          const toolbar = h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
            h('div', { key: 'l', style: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' } }, [
              subSeg,
              serverSelect,
              h(
                'button',
                {
                  key: 'sync',
                  className: 'kcsp-text-btn',
                  title: '从 Senka Viewer 同步所在服务器最新五档战果线',
                  onClick: () => this.syncServerCutoffs(srvInfo.serverId, true),
                },
                this.state.fetchingSenkaServer ? '同步中...' : '刷新档位'
              ),
              h(
                'button',
                {
                  key: 'sweb',
                  className: 'kcsp-text-btn',
                  title: `打开 ${srvInfo.server.zhName} 战果走势页 (${srvInfo.senkaUrl})`,
                  onClick: () => openExternalUrl(srvInfo.senkaUrl),
                },
                '榜单↗'
              ),
              h('span', { key: 'per', className: 'kcsp-tag ok' }, `本轮 +${dash.periodExpSenka}`),
              h('span', { key: 'day', className: 'kcsp-tag' }, `今日 +${dash.todayExpSenka}`),
              h(
                'span',
                { key: 'tot', className: 'kcsp-tag', style: { color: '#79c0ff', fontWeight: 600 } },
                `总战果 ${dash.estimatedCurrentTotal}${dash.myRank > 0 ? ` (#${dash.myRank})` : ''}`
              ),
            ]),
            h('div', { key: 'r', className: 'kcsp-subtle-pills' }, [cutoffBanner]),
          ]);

          // ── 子视图 B：迷你战果（各海域出击/Boss/S胜统计 + 本服档位 + 半日周期历史） ──
          if (sub === 'mini') {
            const quickPinCandidates = ['7-1', '3-2', '3-4', '4-4', '4-5', '7-4', '5-5', '6-5'];
            return h('div', { className: 'kcsp-body' }, [
              toolbar,
              h('div', { key: 'cols', className: 'kcsp-modeb-columns' }, [
                h('div', { key: 'l', className: 'kcsp-modeb-left kcsp-scroll' }, [
                  h('div', { key: 'sh', className: 'kcsp-section-head', style: { marginTop: 0 } }, [
                    h('span', { key: 't' }, '各海域出击与 S 胜统计（点 ★ 置顶盯防）'),
                    h('div', { key: 'qp', style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } }, [
                      ...quickPinCandidates.map((mc) => {
                        const pinned = (this.state.senkaState.pinnedMaps || []).includes(mc);
                        return h(
                          'button',
                          {
                            key: mc,
                            className: `kcsp-filter-chip ${pinned ? 'on' : ''}`,
                            onClick: () => this.togglePinSenkaMap(mc),
                          },
                          mc
                        );
                      }),
                    ]),
                  ]),
                  dash.sortieRows.length === 0
                    ? h('div', { key: 'emp', style: { color: '#8b949e', padding: '12px 0' } }, '暂无出击记录，出击后将自动被动统计进图次数与 Boss S 胜。')
                    : h(
                        'div',
                        { key: 'grp', className: 'kcsp-clean-group' },
                        dash.sortieRows.map((r) =>
                          h('div', { key: r.mapCode, className: 'kcsp-clean-row' }, [
                            h('div', { key: 'rl', className: 'kcsp-row-left' }, [
                              h(
                                'button',
                                {
                                  key: 'pin',
                                  className: 'kcsp-text-btn',
                                  style: {
                                    padding: '1px 6px',
                                    color: r.pinned ? '#e3b341' : '#6e7681',
                                    background: 'transparent',
                                  },
                                  title: r.pinned ? '取消置顶' : '置顶该海域',
                                  onClick: () => this.togglePinSenkaMap(r.mapCode),
                                },
                                r.pinned ? '★' : '☆'
                              ),
                              h('strong', { key: 'mc', style: { color: '#79c0ff', minWidth: '36px' } }, r.mapCode),
                              h(
                                'span',
                                { key: 'pstat', style: { fontSize: '12.5px', color: '#e6edf3' } },
                                `本轮 ${r.periodCount} 出击 / Boss ${r.periodBoss} / S胜 ${r.periodS}`
                              ),
                            ]),
                            h('div', { key: 'rr', className: 'kcsp-row-right' }, [
                              h(
                                'span',
                                { key: 'mstat', className: 'kcsp-where' },
                                `本月累计 ${r.monthCount} 周 (S胜 ${r.monthS})`
                              ),
                            ]),
                          ])
                        )
                      ),
                ]),

                h('div', { key: 'r', className: 'kcsp-modeb-right kcsp-scroll' }, [
                  this.renderServerTierStrip(dash),
                  h(
                    'div',
                    { key: 'rh', className: 'kcsp-section-head' },
                    '12 小时结算周期战果记录 (JST 02:00 / 14:00)'
                  ),
                  h('div', { key: 'hgrp', className: 'kcsp-clean-group' }, [
                    h('div', { key: 'cur', className: 'kcsp-clean-row' }, [
                      h('div', { key: 'l', className: 'kcsp-row-left' }, [
                        h('span', { key: 'tag', className: 'kcsp-tag ok' }, '进行中'),
                        h('span', { key: 'lb', className: 'kcsp-item-main' }, win.periodLabel),
                      ]),
                      h('div', { key: 'r', className: 'kcsp-row-right' }, [
                        h('strong', { key: 'v', style: { color: '#56d364' } }, `+${dash.periodExpSenka}`),
                      ]),
                    ]),
                    ...dash.periodHistory.map((ph, idx) =>
                      h('div', { key: ph.key || idx, className: 'kcsp-clean-row' }, [
                        h('div', { key: 'l', className: 'kcsp-row-left' }, [
                          h('span', { key: 'lb', style: { color: '#c9d1d9' } }, ph.label),
                          ph.runs > 0
                            ? h('span', { key: 'rn', style: { fontSize: '12px', color: '#7d8590' } }, `出击 ${ph.runs} 周`)
                            : null,
                        ]),
                        h('div', { key: 'r', className: 'kcsp-row-right' }, [
                          h('span', { key: 'v', className: 'kcsp-tag' }, `+${ph.senka}`),
                        ]),
                      ])
                    ),
                  ]),
                ]),
              ]),
            ]);
          }

          // ── 子视图 A：战果计算器（本服5档战果线 + 目标缺口 + 周回海图局数 + EO与战果炮规划） ──
          const cannonStatusMeta = {
            hold: { text: '保留', cls: '' },
            plan: { text: '本月放', cls: 'warn' },
            fired: { text: '已交', cls: 'ok' },
          };

          return h('div', { className: 'kcsp-body' }, [
            toolbar,
            h('div', { key: 'cols', className: 'kcsp-modeb-columns' }, [
              // 左栏：本服 5 档战果线横排看板 + 目标设定 + 6 大刷图圣地局数换算表
              h('div', { key: 'l', className: 'kcsp-modeb-left kcsp-scroll' }, [
                this.renderServerTierStrip(dash),

                h('div', { key: 'cfg', className: 'kcsp-clean-group', style: { padding: '6px 10px' } }, [
                  h(
                    'div',
                    {
                      key: 'r1',
                      style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' },
                    },
                    [
                      h('div', { key: 'tl', style: { display: 'flex', alignItems: 'center', gap: '6px' } }, [
                        h('span', { key: 'lbl', style: { color: '#9da7b3', fontSize: '12px', whiteSpace: 'nowrap' } }, '目标战果'),
                        h('input', {
                          key: 'tinp',
                          type: 'number',
                          className: 'kcsp-search',
                          style: { width: '74px', padding: '2px 6px', fontWeight: 600 },
                          value: dash.targetSenka,
                          onChange: (e) =>
                            this.updateSenkaState((cur) => ({
                              ...cur,
                              targetSenka: Math.max(0, Number(e.target.value) || 0),
                            })),
                        }),
                      ]),
                      h('div', { key: 'tr', style: { display: 'flex', alignItems: 'center', gap: '6px' } }, [
                        h('span', { key: 'dlbl', style: { color: '#9da7b3', fontSize: '12px', whiteSpace: 'nowrap' } }, '人事表战果'),
                        h('input', {
                          key: 'dinp',
                          type: 'number',
                          className: 'kcsp-search',
                          style: { width: '78px', padding: '2px 6px' },
                          placeholder: '自动/手填',
                          value: dash.myDisplayedSenka === null || dash.myDisplayedSenka === undefined ? '' : dash.myDisplayedSenka,
                          onChange: (e) => {
                            const raw = e.target.value;
                            this.updateSenkaState((cur) => ({
                              ...cur,
                              myDisplayedSenka: raw === '' ? null : Number(raw),
                              displayedAtPeriodKey: win.periodKey,
                            }));
                          },
                        }),
                      ]),
                    ]
                  ),
                  h(
                    'div',
                    {
                      key: 'r2',
                      style: {
                        marginTop: '5px',
                        paddingTop: '5px',
                        borderTop: '1px solid rgba(255,255,255,0.05)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '12px',
                      },
                    },
                    dash.netExpSenkaNeeded <= 0
                      ? [
                          h(
                            'span',
                            { key: 'ok', style: { color: '#56d364', fontWeight: 600 } },
                            `✓ 含计划 EO/大炮 (+${dash.totalPlannedBonus}) 已覆盖目标 ${dash.targetSenka}`
                          ),
                        ]
                      : [
                          h(
                            'span',
                            { key: 'nd', style: { color: '#e6edf3' } },
                            `扣除计划项 (+${dash.totalPlannedBonus}) 还需刷：${dash.netExpSenkaNeeded}`
                          ),
                          h(
                            'span',
                            { key: 'dq', className: 'kcsp-tag warn', style: { fontWeight: 600, padding: '1px 7px' } },
                            `日均 ${dash.dailyQuota}/天`
                          ),
                        ]
                  ),
                ]),

                h('div', { key: 'mh', className: 'kcsp-section-head' }, [
                  h('span', { key: 't' }, '二期主流战果图周回换算表'),
                  h('span', { key: 's' }, '按剩余净缺口折算'),
                ]),
                h(
                  'div',
                  { key: 'mgrp', className: 'kcsp-clean-group' },
                  dash.mapRunTable.map((fm) =>
                    h('div', { key: fm.map, className: 'kcsp-clean-row' }, [
                      h('div', { key: 'l', className: 'kcsp-row-left' }, [
                        h('strong', { key: 'mc', style: { color: '#79c0ff', minWidth: '34px' } }, fm.map),
                        h('span', { key: 'nm', className: 'kcsp-item-main' }, fm.name),
                        h('span', { key: 'sp', style: { fontSize: '12px', color: '#7d8590' } }, `+${fm.senkaPerRun}/周`),
                      ]),
                      h('div', { key: 'r', className: 'kcsp-row-right' }, [
                        h('span', { key: 'tot', style: { fontSize: '12px', color: '#9da7b3' } }, `共 ${fm.totalRuns} 周`),
                        h(
                          'span',
                          { key: 'dly', className: 'kcsp-where' },
                          `日均 ${fm.dailyRuns} 周 (${fm.dailyHours}h)`
                        ),
                        h(
                          'button',
                          {
                            key: 'ym',
                            className: 'kcsp-text-btn',
                            title: `打开 NGA 梦美 v3.0【${fm.map}】攻略楼层`,
                            onClick: () => openExternalUrl(MapTemplates.getYumemiGuideUrl(fm.map)),
                          },
                          '攻略↗'
                        ),
                        fm.templateId
                          ? h(
                              'button',
                              {
                                key: 'go',
                                className: 'kcsp-text-btn',
                                onClick: () => this.jumpToEoTemplate(fm.templateId),
                              },
                              '去配装'
                            )
                          : null,
                      ]),
                    ])
                  )
                ),
              ]),

              // 右栏：EO 海图开关 + 9门战果炮开关
              h('div', { key: 'r', className: 'kcsp-modeb-right kcsp-scroll' }, [
                h('div', { key: 'eoh', className: 'kcsp-section-head', style: { marginTop: 0 } }, [
                  h('span', { key: 't' }, '本月 EO 海域战果（点选切换本月斩/留）'),
                  h('span', { key: 'v', style: { color: '#79c0ff' } }, `计划 +${dash.plannedEoPoints} / 已斩 +${dash.earnedEoPoints}`),
                ]),
                h(
                  'div',
                  { key: 'eogrp', className: 'kcsp-ship-chips', style: { marginBottom: '10px' } },
                  dash.eoItems.map((eo) => {
                    const isFired = eo.planStatus === 'fired';
                    const isPlan = eo.planStatus === 'plan';
                    return h(
                      'button',
                      {
                        key: eo.mapId,
                        className: isFired
                          ? 'kcsp-tag ok'
                          : `kcsp-filter-chip ${isPlan ? 'on' : ''}`,
                        style: {
                          cursor: isFired ? 'default' : 'pointer',
                          border: isFired ? 'none' : '1px solid rgba(255,255,255,0.08)',
                          padding: '3px 8px',
                        },
                        title: `${eo.code} ${eo.name} (${eo.gaugeText})`,
                        onClick: () => this.cycleSenkaEoPlan(eo.mapId, eo.planStatus),
                      },
                      `${isFired ? '✓ ' : isPlan ? '+ ' : ''}${eo.code} (+${eo.points})`
                    );
                  })
                ),

                h('div', { key: 'cnh', className: 'kcsp-section-head' }, [
                  h('span', { key: 't' }, '季常与6月年常战果炮（点击切换：保留 / 本月放 / 已交）'),
                  h('span', { key: 'v', style: { color: '#e3b341' } }, `计划 +${dash.plannedCannonPoints}`),
                ]),
                h(
                  'div',
                  { key: 'cngrp', className: 'kcsp-clean-group' },
                  dash.cannonItems.map((can) => {
                    const meta = cannonStatusMeta[can.planStatus] || cannonStatusMeta.hold;
                    return h(
                      'div',
                      {
                        key: can.api_no,
                        className: 'kcsp-clean-row',
                        style: { cursor: 'pointer', opacity: can.planStatus === 'fired' ? 0.55 : 1 },
                        title: `[${can.cycle}] ${can.code} ${can.name} (+${can.points})\n海域：${can.maps}`,
                        onClick: () => this.cycleSenkaCannonPlan(can.api_no, can.planStatus),
                      },
                      [
                        h('div', { key: 'l', className: 'kcsp-row-left' }, [
                          h('strong', { key: 'cd', style: { color: '#79c0ff', minWidth: '38px', fontSize: '12px' } }, can.code),
                          h('span', { key: 'nm', className: 'kcsp-item-main', style: { fontSize: '12.5px' } }, can.name),
                        ]),
                        h('div', { key: 'r', className: 'kcsp-row-right' }, [
                          h('span', { key: 'pt', style: { fontSize: '12px', color: '#c9d1d9', fontWeight: 600 } }, `+${can.points}`),
                          h('span', { key: 'st', className: `kcsp-tag ${meta.cls}` }, meta.text),
                        ]),
                      ]
                    );
                  })
                ),
              ]),
            ]),
          ]);
        }

        // ==================== Tab 6：查仓库（含装备 / 舰娘 / 断舍离清仓 / 明石工坊今日可改） ====================
        renderLocatorTab(portIndex, rawData) {
          const q = (this.state.locatorQuery || '').trim().toLowerCase();
          const mode = this.state.locatorMode; // 'equip' | 'ship' | 'scrap' | 'akashi'
          const scrapAll = ScrapAdvisor.analyzeSafeScrap(portIndex, { onlyUnlocked: false });
          const scrapUnlockedOnly = ScrapAdvisor.analyzeSafeScrap(portIndex, { onlyUnlocked: true });
          const activeScrap = this.state.scrapOnlyUnlocked ? scrapUnlockedOnly : scrapAll;

          const akashiRes = AkashiRadar.evaluateTodayAkashi(portIndex, rawData, {
            dayOverride: this.state.akashiDayOverride,
            sortMode: this.state.sortMode,
          });

          const modeSeg = h('div', { key: 'seg', className: 'kcsp-seg' }, [
            h(
              'button',
              {
                key: 'eq',
                className: `kcsp-seg-btn ${mode === 'equip' ? 'active' : ''}`,
                onClick: () => this.setState({ locatorMode: 'equip' }),
              },
              `装备 (${portIndex.totalEquips})`
            ),
            h(
              'button',
              {
                key: 'sh',
                className: `kcsp-seg-btn ${mode === 'ship' ? 'active' : ''}`,
                onClick: () => this.setState({ locatorMode: 'ship' }),
              },
              `舰娘 (${portIndex.totalShips})`
            ),
            h(
              'button',
              {
                key: 'sc',
                className: `kcsp-seg-btn ${mode === 'scrap' ? 'active' : ''}`,
                onClick: () => this.setState({ locatorMode: 'scrap' }),
              },
              scrapAll.totalSlotsFreed > 0
                ? `断舍离 (+${scrapAll.totalSlotsFreed})`
                : '断舍离'
            ),
            h(
              'button',
              {
                key: 'ak',
                className: `kcsp-seg-btn ${mode === 'akashi' ? 'active' : ''}`,
                onClick: () => this.setState({ locatorMode: 'akashi' }),
              },
              `今日可改 (${akashiRes.counts.actionable})`
            ),
          ]);

          // ── 子视图 D：接入明石工坊 (akashi-list.me 全量 383 项) 的「今日可改」雷达 ──
          if (mode === 'akashi') {
            const shortDays = ['日', '一', '二', '三', '四', '五', '六'];
            const fMode = this.state.akashiFilterMode || 'actionable';
            const upgMatchCount = akashiRes.items.filter(
              (x) => x.status === 'upgradeable' || (x.ownedCount > 0 && Boolean(x.upgradeBadge))
            ).length;

            const akList = akashiRes.items.filter((it) => {
              if (fMode === 'actionable' && it.status !== 'actionable') return false;
              if (
                fMode === 'upgradeable' &&
                !(it.status === 'upgradeable' || (it.ownedCount > 0 && Boolean(it.upgradeBadge)))
              ) {
                return false;
              }
              if (
                fMode === 'lack_mat' &&
                it.status !== 'lack_mat' &&
                it.status !== 'lack_helper'
              ) {
                return false;
              }
              if (this.state.akashiCatFilter !== 'ALL' && it.cat !== this.state.akashiCatFilter) {
                return false;
              }
              if (this.state.akashiRecOnly && !it.isRecommended) return false;
              if (q) {
                const hay = `${it.zhName} ${it.jpName} ${it.catLabel} ${it.fodderSummary} ${
                  it.upgTargetZh
                } ${it.helperShip ? it.helperShip.zhName : it.requiredHelperHint}`.toLowerCase();
                if (!hay.includes(q)) return false;
              }
              return true;
            });

            return h('div', { className: 'kcsp-body' }, [
              h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
                h('div', { key: 'l', style: { display: 'flex', flexWrap: 'wrap', gap: '5px', alignItems: 'center' } }, [
                  modeSeg,
                  ...[
                    ['actionable', `立即可改 (${akashiRes.counts.actionable})`],
                    ['upgradeable', `可进化 (${upgMatchCount})`],
                    ['lack_mat', `差狗粮/舰 (${akashiRes.counts.lackMatOrHelper})`],
                    ['catalog', `工坊全表 (${akashiRes.counts.totalTodayRoutes})`],
                  ].map(([mk, ml]) =>
                    h(
                      'button',
                      {
                        key: mk,
                        className: `kcsp-filter-chip ${fMode === mk ? 'on' : ''}`,
                        onClick: () => this.setState({ akashiFilterMode: mk }),
                      },
                      ml
                    )
                  ),
                  h(
                    'button',
                    {
                      key: 'rec',
                      className: `kcsp-filter-chip ${this.state.akashiRecOnly ? 'on' : ''}`,
                      title: '对应 akashi-list.me 的 おすすめ (主力优先改修推荐)',
                      onClick: () => this.setState((p) => ({ akashiRecOnly: !p.akashiRecOnly })),
                    },
                    '仅主力推荐'
                  ),
                  h('div', { key: 'days', className: 'kcsp-seg' }, [
                    ...shortDays.map((dl, dIdx) =>
                      h(
                        'button',
                        {
                          key: dIdx,
                          className: `kcsp-seg-btn ${akashiRes.day === dIdx ? 'active' : ''}`,
                          title:
                            dIdx === akashiRes.jstToday
                              ? `日本时间今日 (${AkashiRadar.JST_DAY_LABELS[dIdx]})`
                              : AkashiRadar.JST_DAY_LABELS[dIdx],
                          onClick: () =>
                            this.setState({
                              akashiDayOverride: dIdx === akashiRes.jstToday ? null : dIdx,
                            }),
                        },
                        dIdx === akashiRes.jstToday ? `今(${dl})` : dl
                      )
                    ),
                  ]),
                ]),
                h('div', { key: 'r', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' } }, [
                  h(
                    'select',
                    {
                      key: 'cat',
                      className: 'kcsp-quiet-select',
                      value: this.state.akashiCatFilter,
                      onChange: (e) => this.setState({ akashiCatFilter: e.target.value }),
                    },
                    AkashiRadar.AKASHI_CATEGORIES.map((c) =>
                      h('option', { key: c.key, value: c.key }, c.label)
                    )
                  ),
                  h('input', {
                    key: 'inp',
                    className: 'kcsp-search',
                    style: { width: '165px' },
                    placeholder: '搜装备 / 二号舰 / 进化...',
                    value: this.state.locatorQuery,
                    onChange: (e) => this.setState({ locatorQuery: e.target.value }),
                  }),
                  h(
                    'span',
                    {
                      key: 'aka',
                      className: `kcsp-tag ${akashiRes.akashiInfo.owned ? 'ok' : 'warn'}`,
                    },
                    akashiRes.akashiInfo.owned
                      ? `${akashiRes.akashiInfo.zhName} (${akashiRes.akashiInfo.whereText})`
                      : akashiRes.akashiInfo.whereText
                  ),
                  akashiRes.screws !== null
                    ? h(
                        'span',
                        { key: 'scr', className: 'kcsp-tag' },
                        `螺丝 ${akashiRes.screws}${akashiRes.devMats !== null ? ` / 资材 ${akashiRes.devMats}` : ''}`
                      )
                    : null,
                  h(
                    'button',
                    {
                      key: 'home',
                      className: 'kcsp-text-btn',
                      title: '打开明石の改修工廠早見表 (https://akashi-list.me/)',
                      onClick: () => openExternalUrl('https://akashi-list.me/'),
                    },
                    '明石工坊↗'
                  ),
                ]),
              ]),

              h('div', { key: 'lw', className: 'kcsp-list-wrap kcsp-scroll' }, [
                akList.length === 0
                  ? h(
                      'div',
                      { key: 'emp', style: { color: '#8b949e', padding: '12px 4px' } },
                      '当前筛选条件下没有匹配的改修条目，可切换至「差狗粮/舰」或「工坊全表」查看全部 383 项改修班表。'
                    )
                  : h(
                      'div',
                      { key: 'grp', className: 'kcsp-clean-group' },
                      akList.slice(0, 140).map((it) => {
                        const isReady = it.status === 'actionable' || it.status === 'upgradeable';
                        const costText = `开发 ${it.devCost}(必${it.devSureCost}) 螺丝 ${it.screwCost}(必${it.screwSureCost})  |  ${it.fodderSummary}`;
                        return h(
                          'div',
                          {
                            key: it.id,
                            className: 'kcsp-clean-row',
                            title: `日文：${it.jpName} (#${it.equipId})${
                              it.targetWhere ? '\n底材位置：' + it.targetWhere : ''
                            }`,
                          },
                          [
                            h('div', { key: 'l', className: 'kcsp-row-left', style: { flexWrap: 'wrap' } }, [
                              h('span', { key: 'cat', className: 'kcsp-slot-pill' }, it.catLabel),
                              h('span', { key: 'nm', className: 'kcsp-item-main' }, it.zhName),
                              it.isRecommended
                                ? h(
                                    'span',
                                    {
                                      key: 'rec',
                                      className: 'kcsp-tag',
                                      style: { fontSize: '11px', padding: '1px 6px', color: '#79c0ff' },
                                    },
                                    '主力'
                                  )
                                : null,
                              h(
                                'span',
                                {
                                  key: 'st',
                                  className: `kcsp-tag ${isReady ? 'ok' : ''}`,
                                },
                                it.stageLabel
                              ),
                              it.upgradeBadge && it.status !== 'upgradeable'
                                ? h(
                                    'span',
                                    {
                                      key: 'upg',
                                      className: 'kcsp-tag warn',
                                      style: { fontSize: '11px', padding: '1px 6px' },
                                    },
                                    it.upgradeBadge
                                  )
                                : null,
                              h(
                                'span',
                                {
                                  key: 'cost',
                                  style: {
                                    fontSize: '12px',
                                    color:
                                      it.ownedCount > 0 && (!it.fodderOk || !it.screwsOk)
                                        ? '#e3b341'
                                        : '#8b949e',
                                  },
                                },
                                costText
                              ),
                            ]),
                            h('div', { key: 'r', className: 'kcsp-row-right' }, [
                              it.noHelperRequired
                                ? h('span', { key: 'nh', className: 'kcsp-where' }, '明石单舰可改')
                                : it.helperShip
                                ? h(
                                    'span',
                                    { key: 'hp', className: 'kcsp-where' },
                                    `二号舰 ${it.helperShip.zhName} (${it.helperShip.whereText})`
                                  )
                                : h(
                                    'span',
                                    { key: 'nhp', className: 'kcsp-where danger' },
                                    `缺二号舰 ${it.requiredHelperHint}`
                                  ),
                              h(
                                'button',
                                {
                                  key: 'go',
                                  className: 'kcsp-text-btn',
                                  title: `打开明石工坊详情页 ${it.akashiUrl}`,
                                  onClick: () => openExternalUrl(it.akashiUrl),
                                },
                                '工坊↗'
                              ),
                            ]),
                          ]
                        );
                      })
                    ),
              ]),
            ]);
          }

          // ── 子视图 C：装备爆仓「安全断舍离」清仓顾问 ──
          if (mode === 'scrap') {
            const gainParts = [];
            if (activeScrap.totalGain.fuel > 0) gainParts.push(`油+${activeScrap.totalGain.fuel}`);
            if (activeScrap.totalGain.ammo > 0) gainParts.push(`弹+${activeScrap.totalGain.ammo}`);
            if (activeScrap.totalGain.steel > 0) gainParts.push(`钢+${activeScrap.totalGain.steel}`);
            if (activeScrap.totalGain.bauxite > 0) gainParts.push(`铝+${activeScrap.totalGain.bauxite}`);

            const filteredRecs = activeScrap.recommendations.filter((rec) => {
              if (!q) return true;
              return `${rec.zhName} ${rec.jpName} ${rec.filterGroupLabel} ${rec.note}`.toLowerCase().includes(q);
            });

            return h('div', { className: 'kcsp-body' }, [
              h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
                h('div', { key: 'l', style: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' } }, [
                  modeSeg,
                  h(
                    'button',
                    {
                      key: 'f-all',
                      className: `kcsp-filter-chip ${!this.state.scrapOnlyUnlocked ? 'on' : ''}`,
                      onClick: () => this.setState({ scrapOnlyUnlocked: false }),
                    },
                    `全部冗余 (${scrapAll.totalSlotsFreed})`
                  ),
                  h(
                    'button',
                    {
                      key: 'f-un',
                      className: `kcsp-filter-chip ${this.state.scrapOnlyUnlocked ? 'on' : ''}`,
                      onClick: () => this.setState({ scrapOnlyUnlocked: true }),
                    },
                    `仅未锁直拆 (${scrapUnlockedOnly.totalSlotsFreed})`
                  ),
                ]),
                h('div', { key: 'r', style: { display: 'flex', alignItems: 'center', gap: '8px' } }, [
                  gainParts.length > 0
                    ? h('span', { key: 'gn', className: 'kcsp-tag ok' }, `预计腾出 ${activeScrap.totalSlotsFreed} 位 (${gainParts.join(' ')})`)
                    : null,
                  h('input', {
                    key: 'inp',
                    className: 'kcsp-search',
                    style: { width: '190px' },
                    placeholder: '筛选清仓装备名...',
                    value: this.state.locatorQuery,
                    onChange: (e) => this.setState({ locatorQuery: e.target.value }),
                  }),
                ]),
              ]),

              h('div', { key: 'lw', className: 'kcsp-list-wrap kcsp-scroll' }, [
                activeScrap.recommendations.length === 0
                  ? h(
                      'div',
                      { key: 'ok', className: 'kcsp-notice ready' },
                      '✓ 当前空闲仓库非常清爽，没有超出明石改修安全保留定额的 ★0 常规狗粮。'
                    )
                  : h('div', { key: 'wrap' }, [
                      h(
                        'div',
                        { key: 'nt', style: { fontSize: '12px', color: '#7d8590', marginBottom: '8px' } },
                        activeScrap.protectedNote
                      ),
                      h(
                        'div',
                        { key: 'grp', className: 'kcsp-clean-group' },
                        filteredRecs.map((rec) =>
                          h(
                            'div',
                            {
                              key: rec.jpName,
                              className: 'kcsp-clean-row',
                              title: `${rec.note}\n未筛选总表位置：${rec.whereAllText}`,
                            },
                            [
                              h('div', { key: 'l', className: 'kcsp-row-left' }, [
                                h(
                                  'span',
                                  {
                                    key: 'cnt',
                                    className: 'kcsp-tag ok',
                                    style: { minWidth: '58px', textAlign: 'center', fontWeight: 600 },
                                  },
                                  `拆 ${rec.scrapCount} 件`
                                ),
                                h('span', { key: 'nm', className: 'kcsp-item-main' }, rec.zhName),
                                h(
                                  'span',
                                  { key: 'qt', style: { fontSize: '12px', color: '#8b949e', whiteSpace: 'nowrap' } },
                                  `空闲 ${rec.totalFreeZeroStar} / 留 ${rec.keepQuota}${
                                    rec.scrapLockedCount > 0 ? ` (含已锁 ${rec.scrapLockedCount} 件需先解锁)` : ''
                                  }`
                                ),
                              ]),
                              h('div', { key: 'r', className: 'kcsp-row-right' }, [
                                h(
                                  'span',
                                  { key: 'w', className: `kcsp-where ${rec.scrapLockedCount > 0 ? 'other' : ''}` },
                                  `廃棄筛选 ${rec.whereGroupText}`
                                ),
                              ]),
                            ]
                          )
                        )
                      ),
                    ]),
              ]),
            ]);
          }

          // ── 子视图 A/B：装备或舰娘快速定位 ──
          const isEquip = mode === 'equip';
          const items = isEquip
            ? portIndex.equips.filter((e) => {
                if (!q) return true;
                return `${e.zhName} ${e.jpName} ${e.type2Name} ${e.holder ? e.holder.shipName : ''}`
                  .toLowerCase()
                  .includes(q);
              })
            : portIndex.ships.filter((s) => {
                if (!q) return true;
                return `${s.zhName} ${s.jpName} ${s.stypeName} ${s.stypeShort}`.toLowerCase().includes(q);
              });

          return h('div', { className: 'kcsp-body' }, [
            h('div', { key: 'tb', className: 'kcsp-toolbar' }, [
              modeSeg,
              h('input', {
                key: 'inp',
                className: 'kcsp-search',
                placeholder: isEquip ? '输入装备名（如：探照灯、三式探信仪、水战...）' : '输入舰娘名（如：夕张、由良、海防...）',
                value: this.state.locatorQuery,
                onChange: (e) => this.setState({ locatorQuery: e.target.value }),
              }),
            ]),

            h(
              'div',
              { key: 'lw', className: 'kcsp-list-wrap kcsp-scroll' },
              items.slice(0, 80).map((item) => {
                if (isEquip) {
                  const loc = Locator.formatEquipLocation(item, null, this.state.sortMode);
                  const sl = cleanEquipLocShort(loc);
                  return h('div', { key: item.rosterId, className: 'kcsp-list-row' }, [
                    h('span', { key: 'nm', style: { fontWeight: 600 } }, `${item.zhName}${item.starText ? ' ' + item.starText : ''}`),
                    h('span', { key: 'loc', className: `kcsp-where ${sl.cls}` }, loc.badgeText),
                  ]);
                }
                const sloc = Locator.formatShipLocation(item, this.state.sortMode);
                return h('div', { key: item.rosterId, className: 'kcsp-list-row' }, [
                  h('span', { key: 'nm', style: { fontWeight: 600 } }, `${item.zhName}  Lv.${item.lv}`),
                  h('span', { key: 'loc', className: 'kcsp-where' }, cleanShipLocShort(sloc)),
                ]);
              })
            ),
          ]);
        }

        renderDeckModal() {
          if (!this.state.showDeckModal) return null;
          return h('div', { className: 'kcsp-modal-mask', onClick: () => this.setState({ showDeckModal: false }) }, [
            h('div', { className: 'kcsp-modal', onClick: (e) => e.stopPropagation() }, [
              h('div', { key: 'hd', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' } }, [
                h('strong', { key: 't' }, '导入制空权模拟器 (noro6 / DeckBuilder) 作业代码'),
                h('div', { key: 'smp', style: { display: 'flex', gap: '6px' } }, [
                  ...DeckBuilder.SAMPLE_DECK_CODES.map((smp, idx) =>
                    h(
                      'button',
                      {
                        key: idx,
                        className: 'kcsp-text-btn',
                        onClick: () =>
                          this.setState({
                            deckTitleInput: smp.title,
                            deckCodeInput: smp.code,
                            deckError: '',
                          }),
                      },
                      `填入示例${idx + 1}`
                    )
                  ),
                ]),
              ]),
              h(
                'div',
                {
                  key: 'guide',
                  style: {
                    background: 'rgba(56, 139, 253, 0.08)',
                    borderRadius: '6px',
                    padding: '7px 10px',
                    fontSize: '12px',
                    color: '#9da7b3',
                    marginBottom: '8px',
                    lineHeight: 1.55,
                  },
                },
                '取码三步：① 在制空权模拟器 (noro6.github.io/kc-web) 配好阵容后点击右上角「共有」 → ② 在弹出面板找到「デッキビルダー形式」点击「コピー」 → ③ 回到此处点击下方「一键读剪贴板生成」（也支持直接粘贴共有 URL）。'
              ),
              h('div', { key: 'row1', style: { display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '6px' } }, [
                h('input', {
                  key: 'nm',
                  className: 'kcsp-search',
                  style: { flex: 1, width: 'auto' },
                  placeholder: '可选备注名（如：5-5 大和高速+ / E2P2 破甲队）',
                  value: this.state.deckTitleInput,
                  onChange: (e) => this.setState({ deckTitleInput: e.target.value }),
                }),
                h(
                  'button',
                  {
                    key: 'fb',
                    className: `kcsp-text-btn ${this.state.deckAllowFallback ? '' : 'warn'}`,
                    onClick: () => this.setState((p) => ({ deckAllowFallback: !p.deckAllowFallback })),
                  },
                  this.state.deckAllowFallback ? '缺同款装：自动同类替补' : '缺同款装：严格报缺'
                ),
              ]),
              h('textarea', {
                key: 'ta',
                className: 'kcsp-textarea',
                placeholder:
                  '直接粘贴 {"version":4,"f1":{...}} 代码，或粘贴 https://noro6.github.io/kc-web#import:... 分享链接',
                value: this.state.deckCodeInput,
                onChange: (e) => this.setState({ deckCodeInput: e.target.value }),
              }),
              this.state.deckError
                ? h('div', { key: 'err', style: { color: '#ff7b72', fontSize: '12px', marginBottom: '8px' } }, this.state.deckError)
                : null,
              h('div', { key: 'act', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } }, [
                h(
                  'button',
                  {
                    key: 'clip',
                    className: 'kcsp-text-btn',
                    style: { background: 'rgba(63, 185, 80, 0.16)', color: '#56d364', fontWeight: 600 },
                    onClick: () => this.handlePasteAndImportDeck(),
                  },
                  '一键读剪贴板并生成'
                ),
                h('div', { key: 'rbtns', style: { display: 'flex', gap: '8px' } }, [
                  h('button', { key: 'c', className: 'kcsp-text-btn', onClick: () => this.setState({ showDeckModal: false }) }, '取消'),
                  h(
                    'button',
                    {
                      key: 'ok',
                      className: 'kcsp-text-btn',
                      style: { background: '#1f6feb', color: '#fff', fontWeight: 600 },
                      onClick: () => this.handleImportDeckBuilder(),
                    },
                    '生成极速换装单'
                  ),
                ]),
              ]),
            ]),
          ]);
        }

        renderYumemiModal() {
          if (!this.state.showYumemiModal) return null;
          const guide = MapTemplates.YUMEMI_GUIDE;
          const worlds = [
            ['1', '1图 · 镇守府海域'],
            ['2', '2图 · 南西诸岛海域'],
            ['3', '3图 · 北方海域'],
            ['4', '4图 · 西方海域'],
            ['5', '5图 · 南方海域'],
            ['6', '6图 · 中部海域'],
            ['7', '7图 · 南西海域'],
          ];
          const mapCodes = Object.keys(guide.maps);

          return h('div', { className: 'kcsp-modal-mask', onClick: () => this.setState({ showYumemiModal: false }) }, [
            h('div', { className: 'kcsp-modal', style: { maxWidth: '640px', maxHeight: '86vh', display: 'flex', flexDirection: 'column' }, onClick: (e) => e.stopPropagation() }, [
              h('div', { key: 'hd', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '8px' } }, [
                h('strong', { key: 't' }, `NGA ${guide.title} · 全图楼层直达`),
                h('div', { key: 'bs', style: { display: 'flex', gap: '6px' } }, [
                  h('button', { key: 'root', className: 'kcsp-text-btn', style: { color: '#79c0ff' }, onClick: () => openExternalUrl(guide.root) }, '主楼目录↗'),
                  h('button', { key: 'x', className: 'kcsp-text-btn', onClick: () => this.setState({ showYumemiModal: false }) }, '关闭'),
                ]),
              ]),
              h('div', { key: 'gen', style: { display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '8px' } },
                Object.keys(guide.general).map((gk) => {
                  const g = guide.general[gk];
                  return h(
                    'button',
                    { key: gk, className: 'kcsp-text-btn', style: { background: 'rgba(56, 139, 253, 0.12)', color: '#a5d6ff' }, onClick: () => openExternalUrl(g.url) },
                    `${g.label}↗`
                  );
                })
              ),
              h('div', { key: 'bd', className: 'kcsp-scroll', style: { paddingRight: '4px' } },
                worlds.map(([wPrefix, wTitle]) => {
                  const codes = mapCodes.filter((c) => c.startsWith(`${wPrefix}-`));
                  return h('div', { key: wPrefix, style: { marginBottom: '7px' } }, [
                    h('div', { key: 'wh', style: { fontSize: '11.5px', color: '#8b949e', marginBottom: '3px' } }, wTitle),
                    h('div', { key: 'wc', style: { display: 'flex', flexWrap: 'wrap', gap: '5px' } },
                      codes.map((code) => {
                        const info = guide.maps[code];
                        return h(
                          'button',
                          {
                            key: code,
                            className: 'kcsp-text-btn',
                            title: `${code} ${info.name} — ${info.url}`,
                            onClick: () => openExternalUrl(info.url),
                          },
                          `${code} ${info.name}↗`
                        );
                      })
                    ),
                  ]);
                })
              ),
            ]),
          ]);
        }

        renderEventJsonModal() {
          if (!this.state.showEventJsonModal) return null;
          return h('div', { className: 'kcsp-modal-mask', onClick: () => this.setState({ showEventJsonModal: false }) }, [
            h('div', { className: 'kcsp-modal', onClick: (e) => e.stopPropagation() }, [
              h('div', { key: 'hd', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px' } }, [
                h('strong', { key: 't' }, '导入 / 导出限时活动清单 JSON'),
                h('div', { key: 'bs', style: { display: 'flex', gap: '6px' } }, [
                  h(
                    'button',
                    {
                      key: 'cp',
                      className: 'kcsp-text-btn',
                      onClick: () => {
                        const ok = copyToClipboardSafe(this.state.eventJsonText);
                        this.setState({ eventJsonNotice: ok ? '已复制到剪贴板' : '复制失败，请手动全选复制', eventJsonError: '' });
                      },
                    },
                    '复制 JSON'
                  ),
                  h(
                    'button',
                    {
                      key: 'smp',
                      className: 'kcsp-text-btn',
                      onClick: () =>
                        this.setState({
                          eventJsonText: EventTracker.buildSampleImportJson(),
                          eventJsonError: '',
                          eventJsonNotice: '已填入节分豆示例，可直接修改后导入',
                        }),
                    },
                    '填入示例'
                  ),
                ]),
              ]),
              h(
                'div',
                { key: 'g', style: { fontSize: '11.5px', color: '#8b949e', marginBottom: '4px' } },
                '支持单个活动对象或数组；条目 type 支持 consume_quest（消耗任务）、hold_quest（持有任务）、exchange（兑换项）。同 id 导入会覆盖更新，新 id 会新增并立即启用。'
              ),
              h('textarea', {
                key: 'ta',
                className: 'kcsp-textarea',
                style: { height: '180px' },
                value: this.state.eventJsonText,
                onChange: (e) => this.setState({ eventJsonText: e.target.value, eventJsonError: '' }),
              }),
              this.state.eventJsonError
                ? h('div', { key: 'err', style: { color: '#ff7b72', fontSize: '12px', marginBottom: '6px' } }, this.state.eventJsonError)
                : this.state.eventJsonNotice
                ? h('div', { key: 'ok', style: { color: '#56d364', fontSize: '12px', marginBottom: '6px' } }, this.state.eventJsonNotice)
                : null,
              h('div', { key: 'act', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } }, [
                h(
                  'button',
                  {
                    key: 'clip',
                    className: 'kcsp-text-btn',
                    style: { background: 'rgba(63, 185, 80, 0.16)', color: '#56d364', fontWeight: 600 },
                    onClick: () => this.handlePasteAndImportEventJson(),
                  },
                  '一键读剪贴板导入'
                ),
                h('div', { key: 'r', style: { display: 'flex', gap: '8px' } }, [
                  h('button', { key: 'c', className: 'kcsp-text-btn', onClick: () => this.setState({ showEventJsonModal: false }) }, '取消'),
                  h(
                    'button',
                    {
                      key: 'go',
                      className: 'kcsp-text-btn',
                      style: { background: '#1f6feb', color: '#fff', fontWeight: 600 },
                      onClick: () => this.handleImportEventJson(),
                    },
                    '导入并启用'
                  ),
                ]),
              ]),
            ]),
          ]);
        }

        renderImportModal() {
          if (!this.state.showImportModal) return null;
          return h('div', { className: 'kcsp-modal-mask', onClick: () => this.setState({ showImportModal: false }) }, [
            h('div', { className: 'kcsp-modal', onClick: (e) => e.stopPropagation() }, [
              h('div', { key: 'h', style: { fontWeight: 700, marginBottom: '6px' } }, '导入母港 JSON 数据'),
              h('textarea', {
                key: 'ta',
                className: 'kcsp-textarea',
                placeholder: '{"ships": {...}, "equips": {...}, "fleets": [...]}',
                value: this.state.importText,
                onChange: (e) => this.setState({ importText: e.target.value }),
              }),
              this.state.importError
                ? h('div', { key: 'err', style: { color: '#ff7b72', fontSize: '12px', marginBottom: '8px' } }, this.state.importError)
                : null,
              h('div', { key: 'act', style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' } }, [
                h('button', { key: 'c', className: 'kcsp-text-btn', onClick: () => this.setState({ showImportModal: false }) }, '取消'),
                h('button', { key: 'ok', className: 'kcsp-text-btn', style: { background: '#1f6feb', color: '#fff' }, onClick: () => this.handleImportJson() }, '确定'),
              ]),
            ]),
          ]);
        }

        render() {
          const { source, data } = this.getEffectiveRawPort();
          const portIndex = Locator.buildPortIndex(data);
          const questRes = Planner.resolveQuestStates(
            data.quests || this.props.quests || {},
            this.props.observedQuests || data.observedQuests || {},
            this.state.manualOverrides,
            this.state.enabledPeriods
          );
          const planResult = Planner.buildSmartBatches(questRes, portIndex, this.state.enabledPeriods);
          const syncView = QuestSync.buildSyncedCatalogView(
            this.state.questSyncState,
            (data && data.quests) || this.props.quests || {},
            this.props.observedQuests || (data && data.observedQuests) || {}
          );

          const evState = this.state.eventState || EventTracker.createDefaultEventState();
          const eventEvalPack = EventTracker.evaluateAllEvents(evState, {
            useitems: (data && data.useitems) || this.props.useitems || {},
            $useitems: (data && data.$useitems) || this.props.$useitems || {},
            quests: (data && data.quests) || this.props.quests || {},
            observedQuests: this.props.observedQuests || (data && data.observedQuests) || {},
          });
          const topbarEvent = EventTracker.pickTopbarEventSummary(eventEvalPack.list);
          const showEventPill =
            Boolean(topbarEvent) &&
            (!evState.reminderSettings || evState.reminderSettings.showTopbarCapsule !== false);
          const activeEventObj =
            (evState.events || []).find((e) => e.id === evState.activeEventId) || (evState.events || [])[0];
          const isSauryHuntSub =
            this.state.activeTab === 'saury' &&
            activeEventObj &&
            activeEventObj.kind === 'saury' &&
            this.state.saurySubTab === 'hunt';
          const eventDotCls =
            topbarEvent && (topbarEvent.primary.urgency === 'danger' || topbarEvent.primary.urgency === 'expired')
              ? 'danger'
              : topbarEvent && topbarEvent.primary.urgency === 'warn'
              ? 'warn'
              : '';

          const taihaAlert = planResult.alerts.find((a) => a.level === 'danger');
          const showAbSwitch =
            (this.state.activeTab === 'planner' && this.state.plannerSubTab !== 'factory') ||
            this.state.activeTab === 'templates' ||
            isSauryHuntSub;

          return h('div', { className: 'kcsp-root' }, [
            h('style', { key: 'css' }, Styles.CSS_TEXT),

            // 38px 干净顶栏
            h('div', { key: 'top', className: 'kcsp-topbar' }, [
              h('div', { key: 'nav', className: 'kcsp-nav-group' }, [
                ...[
                  ['planner', '任务统筹'],
                  ['saury', '限时活动'],
                  ['templates', '配装库'],
                  ['quests', '任务'],
                  ['senka', '战果'],
                  ['locator', '查仓库'],
                ].map(([tKey, tLabel]) =>
                  h(
                    'button',
                    {
                      key: tKey,
                      className: `kcsp-nav-item ${this.state.activeTab === tKey ? 'active' : ''}`,
                      onClick: () => this.setState({ activeTab: tKey }),
                    },
                    tKey === 'saury' && eventDotCls
                      ? [tLabel, h('span', { key: 'dot', className: `kcsp-nav-dot ${eventDotCls}` })]
                      : tLabel
                  )
                ),
              ]),

              h('div', { key: 'tools', className: 'kcsp-top-tools' }, [
                showEventPill
                  ? h(
                      'button',
                      {
                        key: 'evpill',
                        className: `kcsp-event-pill ${topbarEvent.primary.urgency}`,
                        title: `${topbarEvent.primary.event.name} | 必拿 ${topbarEvent.primary.overallCoveredMust}/${topbarEvent.primary.overallTotalMust}${topbarEvent.primary.unit}（差 ${topbarEvent.primary.shortfallMust}${topbarEvent.primary.unit}）| ${topbarEvent.primary.timeLeftText}${topbarEvent.primary.dailyMust > 0 ? `，日均 ${topbarEvent.primary.dailyMust}${topbarEvent.primary.unit}` : ''}${topbarEvent.enabledCount > 1 ? ` | 共 ${topbarEvent.enabledCount} 个追踪中` : ''} | 点击打开账本`,
                        onClick: () => {
                          const pid = topbarEvent.primary.event.id;
                          this.updateEventState((cur) => (cur.activeEventId === pid ? cur : { ...cur, activeEventId: pid }));
                          this.setState({ activeTab: 'saury', saurySubTab: 'ledger' });
                        },
                      },
                      `${topbarEvent.primary.event.icon} ${topbarEvent.primary.pillText}${topbarEvent.enabledCount > 1 ? ` +${topbarEvent.enabledCount - 1}` : ''}`
                    )
                  : null,

                taihaAlert
                  ? h('span', { key: 'th', className: 'kcsp-text-btn danger', title: taihaAlert.detail }, '大破警告')
                  : null,

                showAbSwitch
                  ? h('div', { key: 'ab', className: 'kcsp-seg' }, [
                      h(
                        'button',
                        {
                          key: 'a',
                          className: `kcsp-seg-btn ${this.state.layoutMode === 'A' ? 'active' : ''}`,
                          onClick: () => this.setLayoutMode('A'),
                        },
                        '分栏 A'
                      ),
                      h(
                        'button',
                        {
                          key: 'b',
                          className: `kcsp-seg-btn ${this.state.layoutMode === 'B' ? 'active' : ''}`,
                          onClick: () => this.setLayoutMode('B'),
                        },
                        '极简 B'
                      ),
                    ])
                  : null,

                h(
                  'select',
                  {
                    key: 'srt',
                    className: 'kcsp-quiet-select',
                    value: this.state.sortMode,
                    onChange: (e) => this.setSortMode(e.target.value),
                  },
                  [
                    h('option', { key: 'lv', value: 'lv' }, '选船：Lv顺'),
                    h('option', { key: 'tab_lv', value: 'tab_lv' }, '选船：舰种Tab'),
                    h('option', { key: 'stype', value: 'stype' }, '选船：艦種顺'),
                    h('option', { key: 'new', value: 'new' }, '选船：NEW顺'),
                  ]
                ),

                h('span', { key: 'st' }, [
                  h('span', { key: 'd', className: source === 'poi_live' ? 'kcsp-dot-live' : 'kcsp-dot-demo' }),
                  source === 'poi_live' ? '已连接' : '演示',
                ]),

                source !== 'poi_live'
                  ? h('button', { key: 'imp', className: 'kcsp-text-btn', onClick: () => this.setState({ showImportModal: true }) }, '导入')
                  : null,
              ]),
            ]),

            // 插件内手动关闭型提醒条（绝不自动消失，直到提督手动点击关闭或查看账本）
            this.state.eventBannerToast
              ? h('div', { key: 'evt', className: `kcsp-ev-toast ${this.state.eventBannerToast.level || 'info'}` }, [
                  h('span', { key: 'msg', style: { minWidth: 0, flex: 1, whiteSpace: 'normal', lineHeight: 1.45 } }, [
                    h('strong', { key: 't', style: { marginRight: '6px' } }, this.state.eventBannerToast.title),
                    this.state.eventBannerToast.body,
                    Array.isArray(this.state.eventBannerQueue) && this.state.eventBannerQueue.length > 0
                      ? h(
                          'span',
                          { key: 'q', className: 'kcsp-tag', style: { marginLeft: '6px', fontSize: '10.5px', padding: '0 5px' } },
                          `还有 +${this.state.eventBannerQueue.length} 条`
                        )
                      : null,
                  ]),
                  h('div', { key: 'act', style: { display: 'flex', gap: '6px', flexShrink: 0, alignItems: 'center' } }, [
                    this.state.eventBannerToast.eventId
                      ? h(
                          'button',
                          {
                            key: 'go',
                            className: 'kcsp-text-btn',
                            onClick: () => {
                              const eid = this.state.eventBannerToast.eventId;
                              this.updateEventState((cur) => (cur.activeEventId === eid ? cur : { ...cur, activeEventId: eid }));
                              this.setState({ activeTab: 'saury', saurySubTab: 'ledger' });
                              this.dismissEventBanner();
                            },
                          },
                          '查看账本'
                        )
                      : null,
                    this.state.eventBannerToast.eventId
                      ? h(
                          'button',
                          {
                            key: 'stop',
                            className: 'kcsp-text-btn',
                            title: '若该活动已结束，点此停用并关闭提醒',
                            onClick: () => this.disableEventFromBanner(this.state.eventBannerToast.eventId),
                          },
                          '停用活动'
                        )
                      : null,
                    h(
                      'button',
                      {
                        key: 'x',
                        className: 'kcsp-text-btn',
                        style: { fontWeight: 600 },
                        onClick: () => this.dismissEventBanner(),
                      },
                      '✕ 关闭'
                    ),
                  ]),
                ])
              : null,

            // 主体内容
            this.state.activeTab === 'planner'
              ? this.renderPlannerTab(planResult, portIndex, source, questRes, data, syncView)
              : this.state.activeTab === 'saury'
              ? this.renderSauryTab(portIndex, questRes, data, source, eventEvalPack)
              : this.state.activeTab === 'templates'
              ? this.renderTemplatesTab(portIndex, questRes, data, source)
              : this.state.activeTab === 'quests'
              ? this.renderQuestsTab(questRes, portIndex, data, syncView)
              : this.state.activeTab === 'senka'
              ? this.renderSenkaTab(data, questRes)
              : this.renderLocatorTab(portIndex, data),

            this.renderDeckModal(),
            this.renderYumemiModal(),
            this.renderEventJsonModal(),
            this.renderImportModal(),
          ]);
        }
      };
    }

    return { createSmartPlannerComponent };
  }
);
