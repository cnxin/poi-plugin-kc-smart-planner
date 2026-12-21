/**
 * 制空权模拟器 (noro6 / kc-web / DeckBuilder) 配队代码解析与母港 Diff 适配引擎 (Feature 1)
 * 核心能力：
 * 1. 兼容多种输入形态：
 *    - 标准 DeckBuilder JSON：{"version":4,"f1":{"s1":{"id":911,"lv":125,"items":{"i1":{"id":465,"rf":8},...}}}}
 *    - noro6 / kancolle-calc 分享长链接（自动提取 URL 中的 ?predeck= / #import: JSON）
 *    - 包装在 {"predeck": ...} 内的导出对象
 * 2. 自动关联提督真实母港 (portIndex)：
 *    - 优先精确匹配同 masterId / 同日文名舰娘，若当前处于同舰其他改造形态（如加贺改二戊 <-> 加贺改二）自动智能替补并提示
 *    - 装备优先挑选星级一致/最接近且未远征锁死的实例，并赋予本舰在穿粘性加分减少拆装
 *    - 支持「缺稀有装时自动按同类最佳装备替补」开关
 * 3. 输出与 Loadout.matchTemplateToPort 100% 同构的结果，无缝复用分栏A / 极简B 与三列实时消步 Diff 清单
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./locatorEngine'),
      require('./loadoutMatcher'),
      require('./nameTranslator'),
      require('./highValueQuests')
    );
  } else {
    root.KCSmartDeckBuilder = factory(
      root.KCSmartLocator,
      root.KCSmartLoadout,
      root.KCSmartTranslator,
      root.KCSmartHighValueQuests
    );
  }
})(
  typeof self !== 'undefined' ? self : this,
  function (Locator, Loadout, Translator, HighValueQuests) {
    'use strict';

    // 官方图鉴 ID -> 日文原名离线兜底字典（在 Poi 实机下会优先读取服务端最新 $ships / $equips）
    const OFFICIAL_SHIP_JP = {"641": "松", "174": "Z1", "553": "伊勢改二", "397": "Intrepid改", "158": "川内改二", "881": "伊201", "670": "親潮改二", "144": "夕立改二", "506": "最上改二特", "899": "鳳翔改二戦", "628": "Fletcher Mk.II", "511": "Гангут", "607": "伊47改", "86": "比叡", "97": "満潮", "38": "初春", "568": "黒潮改二", "251": "荒潮改", "908": "天霧改二丁", "356": "鹿島改", "27": "山城", "231": "曙改", "972": "伊41", "36": "雷", "77": "伊勢", "649": "高波改二", "1": "睦月", "961": "時雨改三", "63": "那智", "403": "伊401改", "271": "摩耶改", "475": "旗風", "573": "陸奥改二", "101": "木曾", "696": "Fletcher改", "186": "時津風", "160": "那珂改二", "546": "武蔵改二", "579": "Gotland改", "303": "巻雲改", "457": "山風", "498": "村雨改二", "622": "夕張改二特", "136": "大和改", "130": "熊野改", "189": "筑摩改二", "662": "能代改二", "216": "多摩改", "17": "陽炎", "40": "若葉", "94": "漣", "180": "Z3zwei", "132": "秋雲", "903": "天霧改二", "237": "電改", "400": "伊8改", "655": "Northampton", "359": "沖波改", "564": "風雲改二", "525": "松輪", "173": "Bismarckzwei", "718": "玉波改", "599": "赤城改二戊", "201": "吹雪改", "254": "睦月改", "84": "加賀", "125": "熊野", "534": "神鷹", "949": "平安丸改", "894": "鳳翔改二", "731": "C.Cappellini改", "695": "秋霜改", "556": "浦風丁改", "393": "Ark Royal改", "503": "鈴谷改二", "631": "薄雲", "916": "大和改二重", "133": "夕雲", "127": "伊58", "489": "満潮改二", "663": "矢矧改二乙", "402": "まるゆ改", "108": "千歳航", "123": "衣笠", "100": "多摩", "284": "隼鷹改", "176": "Prinz Eugen", "424": "高波", "404": "雲龍", "390": "天霧改", "12": "磯波", "246": "五月雨改", "54": "川内", "43": "時雨", "236": "雷改", "154": "香取", "163": "まるゆ", "411": "扶桑改二", "345": "高波改", "930": "Langley改", "488": "由良改二", "653": "Scirocco", "895": "昭南", "256": "皐月改", "235": "響改", "19": "黒潮", "76": "龍驤", "532": "涼月", "207": "綾波改", "572": "Rodney", "82": "伊勢改", "30": "菊月", "60": "加古", "524": "択捉", "15": "曙", "576": "Nelson改", "584": "八丈", "589": "L.d.S.D.d. Abruzzi", "887": "伊203改", "432": "Graf Zeppelin", "14": "敷波", "730": "稲木改", "500": "神威改母", "353": "Graf Zeppelin改", "429": "天城改", "288": "翔鶴改", "91": "飛龍", "275": "長門改", "398": "伊168改", "462": "瑞鶴改二", "111": "瑞鶴", "529": "大鷹改二", "149": "金剛改二", "691": "G.Garibaldi改", "954": "迅鯨改", "499": "神威改", "571": "Nelson", "182": "明石", "455": "萩風", "59": "古鷹", "443": "Libeccio", "901": "Javelin", "465": "鹿島", "596": "Fletcher", "203": "初雪改", "519": "Jervis", "561": "Samuel B.Roberts", "636": "伊47", "47": "涼風", "586": "日進甲", "941": "Heywood L.E.", "37": "電", "706": "竹改", "642": "竹", "450": "秋津洲改", "522": "八幡丸", "274": "筑摩改", "177": "Prinz Eugen改", "717": "山汐丸改", "889": "雲鷹改二", "109": "千代田航", "518": "国後", "196": "飛龍改二", "612": "屋代", "587": "海風改二", "297": "千代田航改二", "155": "伊401", "909": "能美改", "531": "佐渡", "293": "夕張改", "473": "春風", "330": "秋月改", "480": "狭霧", "418": "皐月改二", "66": "高雄", "667": "山風改二丁", "384": "松輪改", "281": "龍驤改", "312": "浜風改", "459": "江風", "88": "日向改", "347": "Libeccio改", "701": "第四号海防艦改", "515": "Ark Royal", "959": "深雪改二", "267": "足柄改", "719": "伊201改", "81": "陸奥", "604": "De Ruyter", "324": "早霜改", "29": "文月", "262": "古鷹改", "71": "利根", "469": "江風改二", "295": "衣笠改", "533": "冬月", "493": "伊400", "458": "海風", "16": "潮", "287": "山城改", "665": "曙改二", "976": "伊36改", "343": "香取改", "230": "朧改", "217": "木曾改", "197": "蒼龍改二", "126": "伊168", "692": "Fletcher改", "545": "SaratogaMk.II", "316": "天津風改", "501": "最上改二特", "137": "阿賀野", "328": "山雲改", "417": "加古改二", "348": "瑞穂改", "211": "榛名改", "64": "足柄", "520": "Janus", "399": "伊58改", "372": "Commandant Teste改", "118": "大井改二", "320": "磯風改", "322": "時津風改", "302": "夕雲改", "107": "千代田甲", "721": "夏雲改", "893": "Janus改", "122": "舞風", "883": "龍鳳改二戊", "41": "初霜", "423": "初月", "693": "L.d.S.D.d. Abruzzi改", "93": "朧", "51": "天龍", "170": "浜風", "387": "旗風改", "243": "時雨改", "508": "鈴谷航改二", "420": "叢雲改二", "313": "谷風改", "6": "長月", "502": "三隈改二", "321": "大淀改", "463": "朝潮改二", "220": "由良改", "536": "神鷹改二", "245": "夕立改", "367": "伊26改", "32": "初雪", "491": "Commandant Teste", "419": "初霜改二", "206": "磯波改", "509": "熊野航改二", "468": "朝潮改二丁", "142": "衣笠改二", "943": "熊野丸", "528": "早波", "560": "瑞鳳改二乙", "931": "Ranger", "609": "De Ruyter改", "57": "大井改", "58": "北上改", "408": "隼鷹改二", "648": "秋雲改二", "161": "あきつ丸", "619": "Grecale改", "446": "Italia", "478": "龍田改二", "598": "Honolulu", "678": "日振改", "727": "第百一号輸送艦改", "105": "千代田改", "543": "長波改二", "514": "Sheffield", "70": "最上", "239": "子日改", "567": "不知火改二", "630": "Gotlandandra", "264": "青葉改", "439": "Warspite", "444": "Aquila", "139": "矢矧", "13": "綾波", "454": "嵐", "25": "北上", "542": "夕雲改二", "654": "Washington", "319": "妙高改二", "707": "Gambier BayMk.II", "548": "文月改二", "286": "扶桑改", "266": "那智改", "698": "加賀改二", "647": "浦波改二", "627": "敷波改二", "224": "那珂改", "277": "赤城改", "214": "龍田改", "496": "Zaradue", "238": "初春改", "221": "名取改", "383": "択捉改", "671": "巻波", "344": "朝霜改", "195": "綾波改二", "46": "五月雨", "253": "霞改", "229": "島風改", "208": "敷波改", "977": "伊41改", "273": "利根改", "240": "若葉改", "99": "球磨", "638": "第三〇号海防艦", "541": "長門改二", "373": "藤波改", "152": "霧島改二", "95": "朝潮", "504": "熊野改二", "570": "平戸", "485": "藤波", "635": "長鯨", "156": "大鳳改", "72": "筑摩", "430": "葛城改", "416": "古鷹改二", "146": "木曾改二", "361": "Pola改", "684": "平戸改", "369": "山風改", "78": "金剛", "461": "翔鶴改二", "282": "祥鳳改", "242": "白露改", "618": "Perth改", "435": "如月改二", "449": "Pola", "606": "伊400改", "165": "卯月", "715": "Scamp改", "308": "弥生改", "83": "赤城", "69": "鳥海", "198": "霰改二", "362": "親潮改", "530": "伊504", "31": "望月", "615": "Helena", "332": "葛城", "689": "Johnston改", "603": "Hornet", "272": "鳥海改", "577": "Rodney改", "213": "天龍改", "129": "鈴谷改", "415": "野分", "18": "不知火", "877": "Conte di Cavour", "644": "桃", "171": "Bismarck", "935": "Jean Bart", "681": "Samuel B.Roberts改", "364": "Warspite改", "517": "占守", "106": "千歳甲", "495": "伊14", "709": "巻波改", "79": "榛名", "22": "五十鈴", "600": "Houston改", "396": "Gambier Bay改", "300": "初風改", "279": "蒼龍改", "11": "深雪", "268": "羽黒改", "192": "那智改二", "550": "SaratogaMk.II Mod.2", "551": "日振", "714": "昭南改", "346": "照月改", "414": "山雲", "178": "Bismarckdrei", "490": "荒潮改二", "96": "大潮", "905": "倉橋", "934": "C.Cappellini", "476": "神風改", "401": "伊19改", "380": "大鷹改", "85": "霧島", "933": "Massachusetts", "913": "Maryland", "193": "足柄改二", "103": "千代田", "326": "初春改二", "112": "瑞鶴改", "565": "福江", "232": "漣改", "569": "沖波改二", "124": "鈴谷", "185": "龍鳳", "925": "Langley", "637": "第四号海防艦", "9": "吹雪", "392": "Richelieu改", "426": "吹雪改二", "563": "巻雲改二", "547": "多摩改二", "223": "神通改", "395": "Ташкент改", "540": "対馬", "294": "舞風改", "260": "三日月改", "131": "大和", "135": "長波", "656": "雪風改二", "252": "霰改", "611": "御蔵", "56": "那珂", "10": "白雪", "484": "浜波", "370": "朝風改", "26": "扶桑", "49": "霞", "879": "Conte di Cavournuovo", "549": "Intrepid", "445": "秋津洲", "309": "卯月改", "349": "風雲改", "888": "龍鳳改二", "472": "朝風", "265": "妙高改", "296": "千歳航改二", "928": "Tuscaloosa改", "304": "長波改", "255": "如月改", "633": "夕暮", "52": "龍田", "183": "大淀", "209": "金剛改", "241": "初霜改", "219": "五十鈴改", "234": "暁改", "92": "隼鷹", "331": "天城", "258": "長月改", "249": "大潮改", "407": "潮改二", "325": "清霜改", "379": "石垣改", "280": "飛龍改", "205": "叢雲改", "431": "U-511", "166": "あきつ丸改", "710": "涼波改", "690": "日進改", "938": "Massachusetts改", "460": "速吸", "699": "加賀改二戊", "184": "大鯨", "467": "瑞鶴改二甲", "98": "荒潮", "724": "Jean Bart改", "578": "朝霜改二", "955": "清霜改二", "164": "弥生", "68": "摩耶", "601": "Colorado", "181": "天津風", "440": "Iowa", "924": "Nevada", "75": "飛鷹", "650": "宗谷南極観測", "244": "村雨改", "915": "早潮改二", "686": "岸波改", "923": "Tuscaloosa", "687": "峯雲改", "537": "涼月改", "80": "長門", "62": "妙高", "327": "朝雲改", "918": "Maryland改", "421": "秋月", "921": "鵜来", "617": "屋代改", "39": "子日", "958": "朝日改", "33": "叢雲", "187": "明石改", "652": "球磨改二", "114": "阿武隈", "148": "武蔵改", "289": "鬼怒改", "886": "早潮", "562": "Johnston", "1496": "Colorado改", "624": "夕張改二丁", "352": "速吸改", "386": "対馬改", "391": "狭霧改", "940": "伊503", "728": "第二十二号海防艦改", "944": "平安丸", "381": "神鷹改", "447": "Roma改", "464": "霞改二", "575": "Maestrale", "35": "響", "729": "白雲改", "143": "武蔵", "427": "鳥海改二", "583": "峯雲", "891": "Salmon", "434": "睦月改二", "623": "夕張改二丁", "355": "萩風改", "544": "Gambier Bay", "620": "Helena改", "159": "神通改二", "513": "Гангутдва", "438": "Saratoga改", "605": "Luigi Torelli改", "703": "有明改", "310": "Z1改", "368": "浦波改", "351": "江風改", "360": "Iowa改", "939": "UIT-24", "723": "Ranger改", "42": "白露", "945": "第百一号輸送艦", "406": "雲龍改", "646": "加賀改二護", "557": "磯風乙改", "299": "Scamp", "250": "満潮改", "920": "Samuel B.RobertsMk.II", "116": "瑞鳳", "613": "Perth", "626": "神州丸改", "477": "天龍改二", "651": "丹陽", "674": "玉波", "705": "Sheffield改", "7": "三日月", "153": "大鳳", "711": "Honolulu改", "494": "伊13", "437": "暁改二", "200": "阿武隈改二", "50": "島風", "726": "Heywood L.E.改", "120": "三隈", "602": "South Dakota", "597": "Atlanta", "301": "秋雲改", "413": "朝雲", "202": "白雪改", "48": "霰", "897": "Salmon改", "228": "雪風改", "640": "長鯨改", "645": "宗谷灯台補給", "700": "薄雲改", "376": "占守改", "20": "雪風", "479": "天霧", "45": "夕立", "291": "千歳航改", "929": "Nevada改", "732": "Drum改", "594": "赤城改二", "470": "霞改二乙", "215": "球磨改", "34": "暁", "452": "沖波", "621": "神州丸", "412": "山城改二", "590": "G.Garibaldi", "2": "如月", "226": "不知火改", "102": "千歳", "526": "大鷹", "162": "神威", "261": "望月改", "657": "球磨改二丁", "169": "谷風", "204": "深雪改", "592": "比叡改二丙", "481": "水無月", "708": "桃改", "629": "FletcherMk.II", "948": "熊野丸改", "405": "春雨", "610": "加賀改二戊", "334": "U-511改", "487": "鬼怒改二", "713": "Victorious改", "666": "磯波改二", "964": "白雲", "314": "酒匂改", "521": "春日丸", "145": "時雨改二", "172": "Bismarck改", "658": "Scirocco改", "210": "比叡改", "150": "比叡改二", "582": "夏雲", "580": "Maestrale改", "896": "Brooklyn", "538": "冬月改", "554": "日向改二", "634": "迅鯨", "566": "陽炎改二", "581": "日進", "971": "伊36", "222": "川内改", "248": "朝潮改", "358": "Zara改", "436": "呂500", "151": "榛名改二", "89": "鳳翔", "290": "阿武隈改", "892": "Drum", "588": "山風改二", "425": "朝霜", "910": "倉橋改", "140": "酒匂", "305": "阿賀野改", "725": "夕暮改", "375": "伊14改", "382": "雲鷹改", "233": "潮改", "953": "朝日", "292": "千代田航改", "115": "夕張", "433": "Saratoga", "24": "大井", "906": "Javelin改", "227": "黒潮改", "474": "松風", "951": "天津風改二", "87": "日向", "428": "摩耶改二", "311": "Z3改", "269": "高雄改", "898": "第二十二号海防艦", "688": "早波改", "357": "初月改", "486": "浦波", "574": "Gotland", "377": "国後改", "179": "Z1zwei", "614": "Grecale", "270": "愛宕改", "259": "菊月改", "593": "榛名改二乙", "527": "岸波", "175": "Z3", "625": "秋霜", "318": "龍鳳改", "507": "三隈改二特", "385": "佐渡改", "512": "Октябрьская революция", "21": "長良", "157": "龍驤改二", "65": "羽黒", "616": "御蔵改", "716": "梅改", "722": "Brooklyn改", "306": "能代改", "466": "翔鶴改二甲", "113": "鬼怒", "591": "金剛改二丙", "668": "矢矧改二乙", "194": "羽黒改二", "283": "飛鷹改", "55": "神通", "371": "松風改", "422": "照月", "516": "Ташкент", "366": "水無月改", "471": "神風", "911": "大和改二", "121": "三隈改", "595": "Houston", "675": "涼波", "960": "伊47改", "138": "能代", "394": "Jervis改", "67": "愛宕", "643": "梅", "685": "福江改", "878": "Conte di Cavour改", "558": "浜風乙改", "497": "白露改二", "704": "Hornet改", "483": "伊26", "552": "大東", "712": "第三〇号海防艦改", "188": "利根改二", "191": "伊19", "926": "鵜来改", "442": "Roma", "378": "八丈改", "456": "親潮", "247": "涼風改", "141": "五十鈴改二", "884": "雲鷹", "73": "最上改", "363": "春風改", "365": "Aquila改", "212": "霧島改", "199": "大潮改二", "632": "有明", "128": "伊8", "74": "祥鳳", "278": "加賀改", "882": "伊203", "559": "谷風丁改", "110": "翔鶴", "23": "由良", "936": "Nevada改 Mod.2", "585": "石垣", "441": "Littorio", "409": "早霜", "117": "瑞鳳改", "167": "磯風", "90": "蒼龍", "904": "能美", "922": "稲木", "147": "Верный", "323": "春雨改", "451": "瑞穂", "61": "青葉", "257": "文月改", "44": "村雨", "285": "鳳翔改", "190": "初風", "350": "海風改", "453": "風雲", "168": "浦風", "900": "山汐丸", "639": "迅鯨改", "329": "野分改", "535": "Luigi Torelli", "448": "Zara", "885": "Victorious", "134": "巻雲", "697": "South Dakota改", "225": "陽炎改", "680": "浜波改", "492": "Richelieu", "720": "早潮改", "317": "浦風改", "410": "清霜", "374": "伊13改", "660": "Northampton改", "555": "瑞鳳改二", "119": "北上改二", "263": "加古改", "679": "大東改", "28": "皐月", "104": "千歳改", "702": "松改", "307": "矢矧改", "276": "陸奥改", "659": "Washington改", "53": "名取", "354": "嵐改", "539": "UIT-25", "218": "長良改", "969": "榛名改二乙", "979": "榛名改二丙", "986": "時雨改三"};
    const OFFICIAL_EQUIP_JP = {"431": "SM.79", "471": "Loire 130M", "204": "艦本新設計 増設バルジ(大型艦)", "25": "零式水上偵察機", "298": "16inch Mk.I三連装砲", "116": "一式徹甲弾", "19": "九六式艦戦", "61": "二式艦上偵察機", "88": "22号対水上電探改四", "430": "65mm/64 単装速射砲改", "284": "5inch単装砲 Mk.30", "168": "九六式陸攻", "184": "Re.2001 OR改", "248": "Skua", "107": "艦隊司令部施設", "350": "Me163B", "44": "九四式爆雷投射機", "244": "Swordfish Mk.III(熟練)", "352": "秋水", "497": "九七式中戦車(チハ)", "63": "12.7cm連装砲B型改二", "404": "四式重爆 飛龍(熟練)", "240": "22号対水上電探改四(後期調整型)", "202": "紫電二一型 紫電改", "324": "オ号観測機改", "310": "14cm連装砲改", "464": "10cm連装高角砲群 集中配備", "496": "陸軍歩兵部隊", "490": "試製 夜間瑞雲(攻撃装備)", "313": "5inch単装砲 Mk.30改", "281": "51cm連装砲", "336": "烈風改二", "142": "15m二重測距儀+21号電探改二", "407": "15.2cm連装砲改二", "171": "OS2U", "237": "瑞雲(六三四空/熟練)", "245": "38cm四連装砲", "149": "四式水中聴音機", "87": "新型高温高圧缶", "73": "増設バルジ(大型艦)", "441": "21inch艦首魚雷発射管6門(後期型)", "55": "紫電改二", "412": "水雷戦隊 熟練見張員", "333": "烈風改", "178": "PBY-5A Catalina", "389": "TBM-3W+3S", "10": "12.7cm連装高角砲", "345": "九七式艦攻改(熟練) 試製三号戊型(空六号電探改装備機)", "31": "32号対水上電探", "338": "烈風改二戊型", "27": "13号対空電探", "136": "プリエーゼ式水中防御隔壁", "296": "12.7cm連装砲B型改四(戦時改修)+高射装置", "306": "Ju87C改二(KMX搭載機/熟練)", "47": "三式水中探信儀", "37": "7.7mm機銃", "186": "一式陸攻 三四型", "213": "後期型艦首魚雷(6門)", "494": "特大発動艇+チハ", "434": "Corsair Mk.II", "263": "紫電改(三四三空) 戦闘301", "84": "2cm 四連装FlaK 38", "123": "SKC34 20.3cm連装砲", "64": "Ju87C改", "71": "10cm連装高角砲(砲架)", "92": "毘式40mm連装機銃", "458": "後期型電探&逆探+シュノーケル装備", "402": "寒冷地装備&甲板要員", "173": "Bofors 40mm四連装機関砲", "467": "15.5cm三連装副砲改二", "12": "15.5cm三連装副砲", "58": "61cm五連装(酸素)魚雷", "232": "30.5cm三連装砲改", "487": "零式艦戦64型(熟練爆戦)", "72": "増設バルジ(中型艦)", "312": "二式陸上偵察機(熟練)", "420": "SB2C-3", "486": "零式艦戦64型(制空戦闘機仕様)", "60": "零式艦戦62型(爆戦)", "370": "Swordfish Mk.II改(水偵型)", "104": "35.6cm連装砲(ダズル迷彩)", "315": "SG レーダー(初期型)", "318": "41cm連装砲改二", "185": "三式戦 飛燕一型丁", "344": "九七式艦攻改 試製三号戊型(空六号電探改装備機)", "246": "38cm四連装砲改", "26": "瑞雲", "209": "彩雲(輸送用分解済)", "77": "15cm連装副砲", "190": "38.1cm Mk.I連装砲", "56": "震電改", "102": "九八式水上偵察機(夜偵)", "243": "Swordfish Mk.II(熟練)", "268": "北方迷彩(+北方装備)", "439": "Hedgehog(初期型)", "150": "秋刀魚の缶詰", "201": "紫電一一型", "428": "320mm/44 連装砲", "220": "8cm高角砲改+増設機銃", "42": "応急修理要員", "198": "F4F-4", "307": "GFCS Mk.37", "2": "12.7cm連装砲", "140": "96式150cm探照灯", "339": "烈風改二戊型(一航戦/熟練)", "217": "強風改", "223": "一式戦 隼III型甲(54戦隊)", "33": "改良型艦本式タービン", "362": "5inch連装両用砲(集中配備)", "143": "九七式艦攻(村田隊)", "17": "天山", "489": "一式戦 隼II型改(20戦隊)", "133": "381mm/50 三連装砲", "160": "10.5cm連装砲", "45": "三式爆雷投射機", "380": "12.7cm連装高角砲改二", "89": "21号対空電探改", "304": "S9 Osprey", "265": "紫電改(三四三空) 戦闘407", "182": "零式艦戦32型(熟練)", "386": "6inch三連装速射砲 Mk.16", "399": "6inch Mk.XXIII三連装砲", "68": "大発動艇", "289": "35.6cm三連装砲改(ダズル迷彩仕様)", "191": "QF 2ポンド8連装ポンポン砲", "95": "潜水艦53cm艦首魚雷(8門)", "200": "橘花改", "463": "15.5cm三連装副砲改二", "396": "深山改", "411": "42号対空電探改二", "169": "一式陸攻", "59": "零式水上観測機", "236": "41cm三連装砲改", "398": "現地改装10cm連装高角砲", "18": "流星", "368": "Swordfish Mk.III改(水上機型)", "163": "Ro.43水偵", "383": "後期型53cm艦首魚雷(8門)", "423": "Fulmar(戦闘偵察/熟練)", "125": "61cm三連装(酸素)魚雷", "52": "流星改", "421": "SB2C-5", "446": "二式複戦 屠龍 丙型", "183": "16inch三連装砲 Mk.7+GFCS", "485": "強風改二", "410": "21号対空電探改二", "180": "一式陸攻 二二型甲", "151": "試製景雲(艦偵型)", "161": "16inch三連装砲 Mk.7", "493": "一式陸攻(八幡部隊)", "23": "九九式艦爆", "153": "零戦52型丙(付岩井小隊)", "418": "零式艦戦22型(251空)", "154": "零戦62型(爆戦/岩井隊)", "282": "130mm B-13連装砲", "455": "試製 長12.7cm連装砲A型改四", "495": "特大発動艇+チハ改", "164": "Ro.44水上戦闘機", "375": "XF5U", "432": "SM.79 bis", "400": "533mm 三連装魚雷(53-39型)", "417": "零式艦戦32型(台南空)", "335": "烈風改(試製艦載型)", "156": "零戦52型甲(付岩本小隊)", "90": "20.3cm(2号)連装砲", "403": "四式重爆 飛龍", "67": "53cm艦首(酸素)魚雷", "460": "15m二重測距儀改+21号電探改二+熟練射撃指揮所", "454": "キ102乙改+イ号一型乙 誘導弾", "276": "46cm三連装砲改", "477": "熟練甲板要員", "239": "零式水上偵察機11型乙(熟練)", "172": "5inch連装砲 Mk.28 mod.2", "470": "12.7cm連装砲C型改三", "13": "61cm三連装魚雷", "381": "16inch三連装砲 Mk.6", "38": "12.7mm単装機銃", "128": "試製51cm連装砲", "122": "10cm連装高角砲+高射装置", "469": "零式水上偵察機11型乙改(夜偵)", "80": "瑞雲12型", "371": "Fairey Seafox改", "229": "12.7cm単装高角砲(後期型)", "479": "Mosquito FB Mk.VI", "424": "Barracuda Mk.II", "367": "Swordfish(水上機型)", "426": "305mm/46 連装砲", "343": "流星改(一航戦/熟練)", "384": "後期型潜水艦搭載電探&逆探", "340": "152mm/55 三連装速射砲", "117": "試製46cm連装砲", "409": "武装大発", "287": "三式爆雷投射機 集中配備", "466": "15m二重測距儀改+21号電探改二+熟練射撃指揮所", "341": "152mm/55 三連装速射砲改", "270": "東海(九〇一空)", "436": "大発動艇(II号戦車/北アフリカ仕様)", "75": "ドラム缶(輸送用)", "218": "四式戦 疾風", "459": "B-25", "199": "噴式景雲改", "188": "Re.2001 G改", "481": "Mosquito TR Mk.33", "152": "零式艦戦52型(熟練)", "393": "120mm/50 連装砲 mod.1936", "451": "三式指揮連絡機改", "478": "熟練甲板要員+航空整備員", "472": "Mk.32 対潜魚雷(Mk.2落射機)", "492": "零戦52型丙(八幡部隊)", "113": "流星(六〇一空)", "377": "RUR-4A Weapon Alpha改", "50": "20.3cm(3号)連装砲", "157": "零式艦戦53型(岩本隊)", "461": "熟練聴音員+後期型艦首魚雷(4門)", "491": "一式戦 隼III型改(熟練/20戦隊)", "16": "九七式艦攻", "158": "Bf109T改", "109": "零戦52型丙(六〇一空)", "351": "試製 秋水", "468": "10cm連装高角砲群 集中配備", "437": "試製 陣風", "233": "F4U-1D", "134": "OTO 152mm三連装速射砲", "228": "九六式艦戦改", "445": "二式複戦 屠龍", "252": "Seafire Mk.III改", "406": "Do 217 K-2+Fritz-X", "360": "Bofors 15cm連装速射砲 Mk.9 Model 1938", "376": "533mm五連装魚雷(後期型)", "387": "6inch三連装速射砲 Mk.16 mod.2", "51": "12cm30連装噴進砲", "91": "12.7cm連装高角砲(後期型)", "82": "九七式艦攻(九三一空)", "484": "四式重爆 飛龍(熟練)+イ号一型甲 誘導弾", "302": "九七式艦攻(九三一空/熟練)", "444": "四式重爆 飛龍+イ号一型甲 誘導弾", "452": "キ96", "194": "Laté 298B", "103": "試製35.6cm三連装砲", "85": "3.7cm FlaK M42", "222": "一式戦 隼III型甲", "119": "14cm連装砲", "11": "15.2cm単装砲", "226": "九五式爆雷", "146": "洋上補給", "112": "天山(六〇一空)", "320": "彗星一二型(三一号光電管爆弾搭載機)", "427": "305mm/46 三連装砲", "40": "25mm三連装機銃", "440": "21inch艦首魚雷発射管6門(初期型)", "272": "遊撃部隊 艦隊司令部", "283": "533mm 三連装魚雷", "139": "15.2cm連装砲改", "100": "彗星(江草隊)", "97": "九九式艦爆(熟練)", "413": "精鋭水雷戦隊 司令部", "130": "12.7cm高角砲+高射装置", "394": "120mm/50 連装砲改 A.mod.1937", "141": "32号対水上電探改", "435": "Corsair Mk.II(Ace)", "8": "41cm連装砲", "144": "天山一二型(村田隊)", "308": "5inch単装砲 Mk.30改+GFCS Mk.37", "14": "61cm四連装魚雷", "145": "戦闘糧食", "354": "Fw190 D-9", "301": "20連装7inch UP Rocket Launchers", "358": "5inch 単装高角砲群", "277": "FM-2", "474": "F4U-4", "346": "二式12cm迫撃砲改", "207": "瑞雲(六三一空)", "328": "35.6cm連装砲改", "1": "12cm単装砲", "30": "21号対空電探", "356": "8inch三連装砲 Mk.9", "70": "三式指揮連絡機(対潜)", "323": "瑞雲改二(六三四空/熟練)", "473": "F4U-2 Night Corsair", "369": "Swordfish Mk.III改(水上機型/熟練)", "118": "紫雲", "187": "銀河", "105": "試製41cm三連装砲", "175": "雷電", "359": "6inch 連装速射砲 Mk.XXI", "271": "紫電改四", "483": "三式弾改二", "195": "SBD", "115": "Ar196改", "39": "25mm連装機銃", "203": "艦本新設計 増設バルジ(中型艦)", "499": "陸軍歩兵部隊+チハ改", "254": "F6F-3N", "15": "61cm四連装(酸素)魚雷", "189": "Re.2005 改", "357": "8inch三連装砲 Mk.9 mod.2", "332": "16inch Mk.VIII連装砲改", "261": "Type144/147 ASDIC", "405": "Do 217 E-5+Hs293初期型", "337": "烈風改二(一航戦/熟練)", "291": "彗星二二型(六三四空)", "35": "三式弾", "167": "特二式内火艇", "349": "四式20cm対地噴進砲 集中配備", "129": "熟練見張員", "280": "QF 4.7inch砲 Mk.XII改", "137": "381mm/50 三連装砲改", "238": "零式水上偵察機11型乙", "303": "Bofors 15.2cm連装砲 Model 1930", "264": "紫電改(三四三空) 戦闘701", "249": "Fulmar", "132": "零式水中聴音機", "319": "彗星一二型(六三四空/三号爆弾搭載機)", "314": "533mm五連装魚雷(初期型)", "127": "試製FaT仕様九五式酸素魚雷改", "329": "35.6cm連装砲改二", "159": "Fw190T改", "401": "Do 17 Z-2", "7": "35.6cm連装砲", "457": "後期型艦首魚雷(4門)", "322": "瑞雲改二(六三四空)", "234": "15.5cm三連装副砲改", "395": "深山", "83": "天山(九三一空)", "212": "彩雲(東カロリン空)", "165": "二式水戦改", "290": "41cm三連装砲改二", "347": "二式12cm迫撃砲改 集中配備", "257": "TBM-3D", "309": "甲標的 丙型", "453": "キ102乙", "251": "Spitfire Mk.V", "126": "WG42 (Wurfgerät 42)", "66": "8cm高角砲", "382": "12cm単装高角砲E型", "81": "瑞雲12型(六三四空)", "334": "烈風改(三五二空/熟練)", "205": "F6F-3", "49": "25mm単装機銃", "110": "烈風(六〇一空)", "21": "零式艦戦52型", "162": "203mm/53 連装砲", "69": "カ号観測機", "390": "16inch三連装砲 Mk.6+GFCS", "215": "Ro.44水上戦闘機bis", "442": "潜水艦後部魚雷発射管4門(初期型)", "54": "彩雲", "210": "潜水艦搭載電探&水防式望遠鏡", "286": "61cm四連装(酸素)魚雷後期型", "267": "12.7cm連装砲D型改二", "316": "Re.2001 CB改", "275": "10cm連装高角砲改+増設機銃", "235": "15.5cm三連装砲改", "221": "一式戦 隼II型", "174": "53cm連装魚雷", "269": "試製東海", "465": "51cm連装砲", "259": "夜間作戦航空要員+熟練甲板員", "408": "装甲艇(AB艇)", "262": "HF/DF + Type144/147 ASDIC", "193": "特大発動艇", "482": "特大発動艇+Ⅲ号戦車(北アフリカ仕様)", "480": "Mosquito PR Mk.IV", "397": "現地改装12.7cm連装高角砲", "124": "FuMO25 レーダー", "53": "烈風 一一型", "299": "16inch Mk.I三連装砲+AFCT改", "79": "瑞雲(六三四空)", "416": "零式艦戦21型(台南空)", "9": "46cm三連装砲", "364": "甲標的 丁型改(蛟龍改)", "196": "TBD", "181": "零式艦戦32型", "208": "晴嵐(六三一空)", "43": "応急修理女神", "374": "天山一二型甲改(熟練/空六号電探改装備機)", "65": "15.2cm連装砲", "5": "15.5cm三連装砲", "288": "試製15cm9連装対潜噴進砲", "28": "22号対水上電探", "365": "一式徹甲弾改", "317": "三式弾改", "258": "夜間作戦航空要員", "443": "潜水艦後部魚雷発射管4門(後期型)", "274": "12cm30連装噴進砲改二", "148": "試製南山", "372": "天山一二型甲", "422": "FR-1 Fireball", "177": "三式戦 飛燕(飛行第244戦隊)", "29": "33号対水上電探", "108": "熟練艦載機整備員", "57": "彗星一二型甲", "166": "大発動艇(八九式中戦車&陸戦隊)", "176": "三式戦 飛燕", "348": "艦載型 四式20cm対地噴進砲", "392": "九九式艦爆二二型(熟練)", "114": "38cm連装砲改", "32": "42号対空電探", "41": "甲標的 甲型", "292": "彗星二二型(六三四空/熟練)", "76": "38cm連装砲", "379": "12.7cm単装高角砲改二", "295": "12.7cm連装砲A型改三(戦時改修)+高射装置", "155": "零戦21型(付岩本小隊)", "498": "九七式中戦車 新砲塔(チハ改)", "241": "戦闘糧食(特別なおにぎり)", "96": "零式艦戦21型(熟練)", "425": "Barracuda Mk.III", "135": "90mm単装高角砲", "414": "SOC Seagull", "106": "13号対空電探改", "120": "91式高射装置", "6": "20.3cm連装砲", "138": "二式大艇", "255": "F6F-5N", "230": "特大発動艇+戦車第11連隊", "214": "熟練聴音員+後期型艦首魚雷(6門)", "250": "Spitfire Mk.I", "46": "九三式水中聴音機", "131": "25mm三連装機銃 集中配備", "305": "Ju87C改二(KMX搭載機)", "4": "14cm単装砲", "353": "Fw190 A-5改(熟練)", "300": "16inch Mk.I三連装砲改+FCR type284", "361": "Bofors 15cm連装速射砲 Mk.9改+単装速射砲 Mk.10改 Model 1938", "219": "零式艦戦63型(爆戦)", "326": "S-51J", "433": "SM.79 bis(熟練)", "438": "三式水中探信儀改", "256": "TBF", "273": "彩雲(偵四)", "378": "対潜短魚雷(試作初期型)", "179": "試製61cm六連装(酸素)魚雷", "62": "試製晴嵐", "78": "12.7cm単装砲", "419": "SBD-5", "279": "SK+SG レーダー", "342": "流星改(一航戦)", "391": "九九式艦爆二二型", "294": "12.7cm連装砲A型改二", "355": "M4A1 DD", "456": "SG レーダー(後期型)", "327": "S-51J改", "111": "彗星(六〇一空)", "86": "艦艇修理施設", "192": "38.1cm Mk.I/N連装砲改", "101": "照明弾", "34": "強化型艦本式缶", "278": "SK レーダー", "385": "16inch三連装砲 Mk.6 mod.2", "429": "試製51cm三連装砲", "285": "61cm三連装(酸素)魚雷後期型", "94": "天山一二型(友永隊)", "447": "零式艦戦64型(複座KMX搭載機)", "450": "13号対空電探改(後期型)", "22": "試製烈風 後期型", "216": "二式水戦改(熟練)", "197": "F4F-3", "266": "12.7cm連装砲C型改二", "476": "F4U-7", "242": "Swordfish", "99": "九九式艦爆(江草隊)", "297": "12.7cm連装砲A型", "388": "銀河(江草隊)", "363": "GFCS Mk.37+5inch連装両用砲(集中配備)", "74": "探照灯", "98": "九七式艦攻(熟練)", "331": "16inch Mk.V連装砲", "224": "爆装一式戦 隼III型改(65戦隊)", "48": "12cm単装高角砲", "325": "オ号観測機改二", "449": "三式水中探信儀改", "330": "16inch Mk.I連装砲", "475": "AU-1", "227": "二式爆雷", "20": "零式艦戦21型", "373": "天山一二型甲改(空六号電探改装備機)", "3": "10cm連装高角砲", "147": "120mm/50 連装砲", "293": "12cm単装砲改二", "366": "12.7cm連装砲D型改三", "253": "Spitfire Mk.IX(熟練)", "24": "彗星", "260": "Type124 ASDIC", "93": "九七式艦攻(友永隊)", "36": "九一式徹甲弾", "225": "一式戦 隼II型(64戦隊)", "211": "潜水艦搭載電探&逆探(E27)", "231": "30.5cm三連装砲", "206": "F6F-5", "247": "15.2cm三連装砲", "415": "SO3C Seamew改", "121": "94式高射装置", "170": "一式陸攻(野中隊)", "488": "二式爆雷改二", "311": "二式陸上偵察機"};

    // 内置示例 DeckBuilder 作业码（方便离线与实机一键体验）
    const SAMPLE_DECK_CODES = [
      {
        label: '示例1：5-5 大和一航战精锐机动队',
        title: '5-5 大和一航战精锐机动队 (DeckBuilder)',
        code: JSON.stringify({
          version: 4,
          f1: {
            s1: {
              id: 911,
              lv: 125,
              items: {
                i1: { id: 290, rf: 8 },
                i2: { id: 290, rf: 8 },
                i3: { id: 239, rf: 0, mas: 7 },
                i4: { id: 116, rf: 9 },
                i5: { id: 315, rf: 3 },
                ix: { id: 173, rf: 4 },
              },
            },
            s2: {
              id: 594,
              lv: 115,
              items: {
                i1: { id: 144, rf: 0, mas: 7 },
                i2: { id: 319, rf: 0, mas: 7 },
                i3: { id: 157, rf: 10, mas: 7 },
                i4: { id: 336, rf: 0, mas: 7 },
                ix: { id: 173, rf: 4 },
              },
            },
            s3: {
              id: 698,
              lv: 114,
              items: {
                i1: { id: 343, rf: 0, mas: 7 },
                i2: { id: 271, rf: 6, mas: 7 },
                i3: { id: 343, rf: 0, mas: 7 },
                i4: { id: 212, rf: 0, mas: 7 },
              },
            },
            s4: {
              id: 663,
              lv: 118,
              items: {
                i1: { id: 50, rf: 9 },
                i2: { id: 216, rf: 10, mas: 7 },
                i3: { id: 309, rf: 0 },
                i4: { id: 88, rf: 8 },
                ix: { id: 173, rf: 4 },
              },
            },
            s5: {
              id: 330,
              lv: 99,
              items: {
                i1: { id: 122, rf: 10 },
                i2: { id: 122, rf: 10 },
                i3: { id: 106, rf: 10 },
              },
            },
            s6: {
              id: 144,
              lv: 99,
              items: {
                i1: { id: 266, rf: 10 },
                i2: { id: 266, rf: 10 },
                i3: { id: 29, rf: 4 },
                ix: { id: 412, rf: 4 },
              },
            },
          },
        }),
      },
      {
        label: '示例2：3-2 高速+水雷战果速刷队',
        title: '3-2 高速+水雷战果队 (DeckBuilder)',
        code: JSON.stringify({
          version: 4,
          f1: {
            s1: {
              id: 622,
              lv: 99,
              items: {
                i1: { id: 309, rf: 0 },
                i2: { id: 266, rf: 10 },
                i3: { id: 266, rf: 10 },
                i4: { id: 33, rf: 0 },
                i5: { id: 87, rf: 4 },
              },
            },
            s2: {
              id: 144,
              lv: 99,
              items: { i1: { id: 266, rf: 10 }, i2: { id: 33, rf: 0 }, i3: { id: 87, rf: 4 } },
            },
            s3: {
              id: 195,
              lv: 99,
              items: { i1: { id: 266, rf: 10 }, i2: { id: 33, rf: 0 }, i3: { id: 87, rf: 4 } },
            },
            s4: {
              id: 543,
              lv: 98,
              items: { i1: { id: 267, rf: 6 }, i2: { id: 33, rf: 0 }, i3: { id: 87, rf: 4 } },
            },
            s5: {
              id: 464,
              lv: 98,
              items: { i1: { id: 266, rf: 10 }, i2: { id: 33, rf: 0 }, i3: { id: 87, rf: 4 } },
            },
            s6: {
              id: 578,
              lv: 93,
              items: { i1: { id: 267, rf: 6 }, i2: { id: 267, rf: 6 }, i3: { id: 29, rf: 4 } },
            },
          },
        }),
      },
    ];

    /**
     * 从原始文本或分享 URL 中提取并解析标准 DeckBuilder 对象
     */
    function extractJsonObject(rawInput) {
      if (!rawInput || typeof rawInput !== 'string') {
        throw new Error('请粘贴制空权模拟器导出的 DeckBuilder 配队代码或分享链接');
      }
      let txt = rawInput.trim();

      // 情况 1：noro6 / kancolle-calc URL 中含 predeck= 或 #import:
      if (/^https?:\/\//i.test(txt) || txt.includes('predeck=') || txt.includes('#import:')) {
        try {
          const predeckMatch = txt.match(/[?&#]predeck=([^&#]+)/i);
          if (predeckMatch && predeckMatch[1]) {
            txt = decodeURIComponent(predeckMatch[1]);
          } else {
            const impIdx = txt.indexOf('#import:');
            if (impIdx !== -1) {
              txt = decodeURIComponent(txt.slice(impIdx + 8));
            }
          }
        } catch (_e) {
          // 继续尝试花括号截取
        }
      } else if (txt.startsWith('%7B') || txt.startsWith('%7b')) {
        try {
          txt = decodeURIComponent(txt);
        } catch (_e) {
          // ignore
        }
      }

      const firstBrace = txt.indexOf('{');
      const lastBrace = txt.lastIndexOf('}');
      if (firstBrace === -1 || lastBrace <= firstBrace) {
        throw new Error('未检测到有效的 JSON 花括号结构，请复制「デッキビルダー形式」代码');
      }

      let obj;
      try {
        obj = JSON.parse(txt.slice(firstBrace, lastBrace + 1));
      } catch (_err) {
        throw new Error('JSON 解析失败，请确认粘贴的配队代码完整无截断');
      }

      if (obj && obj.predeck && typeof obj.predeck === 'object') {
        obj = obj.predeck;
      }
      return obj;
    }

    function normalizeItemSpec(rawIt) {
      if (!rawIt || typeof rawIt !== 'object') return null;
      const id = Number(rawIt.id || rawIt.api_slotitem_id || 0);
      if (!id || id <= 0) return null;
      return {
        id,
        rf: Math.max(0, Math.min(10, Number(rawIt.rf ?? rawIt.level ?? rawIt.star ?? 0))),
        mas: Math.max(0, Math.min(7, Number(rawIt.mas ?? rawIt.alv ?? 0))),
      };
    }

    /**
     * 解析 DeckBuilder 数据，返回包含 f1..f4 非空舰队规格的结构
     */
    function parseDeckBuilderInput(rawInput) {
      const obj = extractJsonObject(rawInput);
      const fleets = [];

      ['f1', 'f2', 'f3', 'f4'].forEach((fk, fIdx) => {
        const fObj = obj[fk];
        if (!fObj || typeof fObj !== 'object') return;

        const shipSpecs = [];
        ['s1', 's2', 's3', 's4', 's5', 's6', 's7'].forEach((sk, sIdx) => {
          const sObj = fObj[sk];
          if (!sObj || typeof sObj !== 'object') return;
          const shipId = Number(sObj.id || sObj.ship_id || sObj.api_ship_id || 0);
          if (!shipId || shipId <= 0) return;

          const itemsObj = sObj.items || {};
          const mainItems = [];
          ['i1', 'i2', 'i3', 'i4', 'i5'].forEach((ik) => {
            const norm = normalizeItemSpec(itemsObj[ik]);
            if (norm) mainItems.push(norm);
          });
          const exItem = normalizeItemSpec(itemsObj.ix || itemsObj.i6);

          shipSpecs.push({
            slotNumber: sIdx + 1,
            shipId,
            lv: Number(sObj.lv || 99),
            mainItems,
            exItem,
          });
        });

        if (shipSpecs.length > 0) {
          fleets.push({
            fleetKey: fk,
            fleetLabel: `第${fIdx + 1}舰队 (${shipSpecs.length}艘)`,
            ships: shipSpecs,
          });
        }
      });

      if (fleets.length === 0) {
        throw new Error('代码中未找到包含有效舰娘的舰队 (f1~f4)，请确认导出前已在模拟器编入舰娘');
      }

      return {
        version: Number(obj.version || 4),
        hqlv: Number(obj.hqlv || 120),
        fleets,
      };
    }

    function resolveTargetShipJp(shipId, portIndex) {
      const mstShips = (portIndex && portIndex.mstShips) || {};
      const isLiveFullMaster = Object.keys(mstShips).length > 150;
      if (isLiveFullMaster && mstShips[shipId] && mstShips[shipId].api_name) {
        return mstShips[shipId].api_name;
      }
      if (OFFICIAL_SHIP_JP[shipId]) return OFFICIAL_SHIP_JP[shipId];
      if (mstShips[shipId] && mstShips[shipId].api_name) return mstShips[shipId].api_name;
      return '';
    }

    function resolveTargetEquipInfo(equipId, portIndex) {
      const mstEquips = (portIndex && portIndex.mstEquips) || {};
      const isLiveFullMaster = Object.keys(mstEquips).length > 150;
      if (isLiveFullMaster && mstEquips[equipId] && mstEquips[equipId].api_name) {
        const mst = mstEquips[equipId];
        const t2 = Array.isArray(mst.api_type) ? Number(mst.api_type[2] || 0) : 0;
        return { jpName: mst.api_name, type2: t2 };
      }
      const jpName =
        OFFICIAL_EQUIP_JP[equipId] ||
        (mstEquips[equipId] && mstEquips[equipId].api_name) ||
        '';
      let inferredType2 = 0;
      if (jpName && portIndex && Array.isArray(portIndex.equips)) {
        const sample = portIndex.equips.find((e) => e.jpName === jpName);
        if (sample) inferredType2 = sample.type2;
      }
      return { jpName, type2: inferredType2 };
    }

    /**
     * 将单支 DeckBuilder 舰队与提督真实母港进行最优匹配
     */
    function matchDeckFleetToPort(fleetSpec, templateMeta, portIndex, options) {
      const opts = options || {};
      const sortMode = opts.sortMode || 'lv';
      const allowFallback = opts.allowFallback !== false;

      const allShips = (portIndex && portIndex.ships) || [];
      const usableEquips = ((portIndex && portIndex.equips) || []).filter((e) => !e.onExpedition);

      const usedShipIds = new Set();
      const usedEquipIds = new Set();
      const warnings = [];
      const slotResults = [];
      let totalAirPower = 0;

      // 第一步：为每个位置选出母港最匹配的舰娘
      const matchedShipRows = fleetSpec.ships.map((sp) => {
        const targetJp = resolveTargetShipJp(sp.shipId, portIndex);
        const targetZh = targetJp ? Translator.toZhShipName(targetJp) : `舰娘#${sp.shipId}`;
        const targetBaseJp = targetJp ? HighValueQuests.getCanonicalBaseJp(targetJp) : '';

        const candidates = allShips.filter((s) => !usedShipIds.has(s.rosterId));

        function sortPool(pool) {
          return pool.slice().sort((a, b) => {
            const availA = !a.onExpedition && !a.inDock && a.damageState !== 'taiha' ? 1 : 0;
            const availB = !b.onExpedition && !b.inDock && b.damageState !== 'taiha' ? 1 : 0;
            if (availA !== availB) return availB - availA;
            const f1A = a.fleetInfo && a.fleetInfo.fleetId === 1 ? 1 : 0;
            const f1B = b.fleetInfo && b.fleetInfo.fleetId === 1 ? 1 : 0;
            if (f1A !== f1B) return f1B - f1A;
            return b.lv - a.lv;
          });
        }

        // 优先级 1：完全相同的日文名（兼容真实图鉴 ID 与离线演示 ID）或完全相同 masterId（且无名称冲突）
        let exactPool = candidates.filter(
          (s) => (targetJp && s.jpName === targetJp) || (!targetJp && s.masterId === sp.shipId)
        );
        let fallbackNote = null;

        // 优先级 2：同基础舰娘的其他改造形态（如加贺改二戊 <-> 加贺改二，大和改二重 <-> 大和改二）
        if (exactPool.length === 0 && targetBaseJp) {
          exactPool = candidates.filter(
            (s) => HighValueQuests.getCanonicalBaseJp(s.jpName) === targetBaseJp
          );
          if (exactPool.length > 0) {
            fallbackNote = `同舰形态替代（原作业：${targetZh}）`;
          }
        }

        const chosen = exactPool.length > 0 ? sortPool(exactPool)[0] : null;
        if (chosen) {
          usedShipIds.add(chosen.rosterId);
        }
        return { sp, chosen, targetZh, fallbackNote };
      });

      // 第二步：按作业装备槽位精确匹配装备实例
      function pickEquipForSpec(itemSpec, ship, targetSlotIdx) {
        if (!itemSpec || !ship) return { equip: null, roleLabel: '' };
        const { jpName: targetEqJp, type2: targetType2 } = resolveTargetEquipInfo(itemSpec.id, portIndex);
        const baseZh = targetEqJp ? Translator.toZhEquipName(targetEqJp) : `装备#${itemSpec.id}`;
        const starSuffix = itemSpec.rf >= 10 ? ' ★max' : itemSpec.rf > 0 ? ` ★+${itemSpec.rf}` : '';
        const targetLabel = `${baseZh}${starSuffix}`;

        // 1. 查找同名/同ID装备
        const exactMatches = usableEquips.filter(
          (e) =>
            !usedEquipIds.has(e.rosterId) &&
            ((targetEqJp && e.jpName === targetEqJp) || (!targetEqJp && e.masterId === itemSpec.id)) &&
            Loadout.canShipEquipItem(ship, e)
        );

        if (exactMatches.length > 0) {
          exactMatches.sort((a, b) => {
            const score = (eq) => {
              let sc = 1000;
              if (eq.level === itemSpec.rf) sc += 160;
              else if (eq.level > itemSpec.rf) sc += 140 - (eq.level - itemSpec.rf) * 4;
              else sc += 100 - (itemSpec.rf - eq.level) * 12;

              if (itemSpec.mas > 0) sc += Math.min(eq.alv, itemSpec.mas) * 4;

              // 本舰已穿粘性优先（大幅减少无谓拆装！）
              if (eq.holder && eq.holder.shipRosterId === ship.rosterId) {
                sc += eq.holder.slotIndex === targetSlotIdx ? 75 : 45;
              } else if (!eq.isEquipped) {
                sc += 15;
              }
              return sc;
            };
            return score(b) - score(a);
          });
          const picked = exactMatches[0];
          usedEquipIds.add(picked.rosterId);
          return { equip: picked, roleLabel: targetLabel, isFallback: false };
        }

        // 2. 若允许同类替补，查找同 type2 的最高属性可用装备
        if (allowFallback && targetType2 > 0) {
          const sameCat = usableEquips.filter(
            (e) =>
              !usedEquipIds.has(e.rosterId) &&
              e.type2 === targetType2 &&
              Loadout.canShipEquipItem(ship, e)
          );
          if (sameCat.length > 0) {
            sameCat.sort((a, b) => {
              const val = (eq) =>
                (eq.tyku + eq.houg + eq.raig + eq.tais + eq.saku + eq.baku) * 8 +
                eq.level * 5 +
                (eq.holder && eq.holder.shipRosterId === ship.rosterId ? 35 : !eq.isEquipped ? 10 : 0);
              return val(b) - val(a);
            });
            const fb = sameCat[0];
            usedEquipIds.add(fb.rosterId);
            return { equip: fb, roleLabel: `替补(原:${baseZh})`, isFallback: true };
          }
        }

        return { equip: null, roleLabel: targetLabel, isFallback: false };
      }

      matchedShipRows.forEach(({ sp, chosen, targetZh, fallbackNote }) => {
        if (!chosen) {
          const missMsg = `母港缺少指定舰娘：${targetZh}`;
          warnings.push(`#${sp.slotNumber} ${missMsg}`);
          slotResults.push({
            slotNumber: sp.slotNumber,
            roleLabel: targetZh,
            ship: null,
            shipLocation: null,
            missingReason: missMsg,
            equips: [],
            exEquip: null,
            shipAirPower: 0,
            oaswStatus: null,
          });
          return;
        }

        if (fallbackNote) warnings.push(`${chosen.zhName}：${fallbackNote}`);

        const maxSlots = Math.min(chosen.slotNum || 4, sp.mainItems.length);
        const assignedEquips = [];
        let shipAirPower = 0;

        for (let i = 0; i < maxSlots; i++) {
          const itemSpec = sp.mainItems[i];
          const pickedRes = pickEquipForSpec(itemSpec, chosen, i + 1);
          const onslotSize = chosen.onslot[i] || 0;
          const fp = Loadout.calcSlotFighterPower(pickedRes.equip, onslotSize);
          shipAirPower += fp;

          assignedEquips.push({
            slotIdx: i + 1,
            onslot: onslotSize,
            roleKey: 'DECK_EXACT',
            roleLabel: pickedRes.roleLabel,
            equip: pickedRes.equip,
            fighterPower: fp,
            location: Locator.formatEquipLocation(pickedRes.equip, chosen.rosterId, sortMode),
          });
        }

        // 若作业溢出了第 5 格而当前舰娘是 4 格且开启了打孔，智能检查是否原本是打孔装备
        let exSpec = sp.exItem;
        if (!exSpec && sp.mainItems.length > (chosen.slotNum || 4)) {
          exSpec = sp.mainItems[chosen.slotNum || 4];
        }

        let exAssigned = null;
        if (exSpec && chosen.hasExSlot) {
          const exRes = pickEquipForSpec(exSpec, chosen, '补强孔');
          exAssigned = {
            slotIdx: '孔',
            roleKey: 'DECK_EXACT_EX',
            roleLabel: exRes.roleLabel,
            equip: exRes.equip,
            location: Locator.formatEquipLocation(exRes.equip, chosen.rosterId, sortMode),
          };
        }

        totalAirPower += shipAirPower;
        slotResults.push({
          slotNumber: sp.slotNumber,
          roleLabel: `${targetZh} (Lv.${sp.lv})`,
          ship: chosen,
          fallbackReason: fallbackNote,
          shipLocation: Locator.formatShipLocation(chosen, sortMode),
          equips: assignedEquips,
          exEquip: exAssigned,
          shipAirPower,
          oaswStatus: null,
        });
      });

      return {
        template: templateMeta,
        slotResults,
        totalAirPower,
        targetAirPower: 0,
        airStatus: { ok: true, label: `配出制空 ${totalAirPower}` },
        warnings,
      };
    }

    /**
     * 将解析后的 DeckBuilder 单舰队包装为可直接交由 Cockpit 渲染与 Diff 消步的模板对象
     */
    function buildCustomTemplateFromDeck(parsedDeck, fleetKey, customTitle, allowFallback = true) {
      const fleetSpec =
        parsedDeck.fleets.find((f) => f.fleetKey === fleetKey) || parsedDeck.fleets[0];
      const tplId = `DECK_${Date.now()}_${fleetSpec.fleetKey}`;
      const cleanName = (customTitle || '').trim() || `模拟器作业 ${fleetSpec.fleetLabel}`;

      const templateObj = {
        id: tplId,
        map: '作业',
        title: cleanName,
        sourceTag: 'DeckBuilder 导入',
        compatibleQuests: [],
        targetAirPower: 0,
        losReq: null,
        speedReq: `共 ${fleetSpec.ships.length} 艘（来自制空权模拟器代码）`,
        formationAdvice: '按模拟器点位要求选择阵型',
        routingNotes: allowFallback
          ? '已开启缺装同类替补：若母港暂无完全同款装备，自动使用同类最高属性装备顶替。'
          : '严格同名匹配模式：仅匹配母港完全同款的装备。',
        slots: fleetSpec.ships,
        isDeckBuilderCustom: true,
        fleetKey: fleetSpec.fleetKey,
      };

      templateObj.customMatcher = function (portIndex, options) {
        return matchDeckFleetToPort(fleetSpec, templateObj, portIndex, {
          ...(options || {}),
          allowFallback,
        });
      };

      return templateObj;
    }

    /**
     * 将当前母港第 1~4 舰队导出为标准 DeckBuilder v4 JSON 对象
     */
    function buildCurrentFleetDeckBuilder(rawData) {
      const shipsMap = (rawData && rawData.ships) || {};
      const equipsMap = (rawData && rawData.equips) || {};
      const fleetsArr = (rawData && rawData.fleets) || [];
      const hqlv =
        (rawData && rawData.basic && Number(rawData.basic.api_level)) || 120;

      const predeck = { version: 4, hqlv };
      fleetsArr.slice(0, 4).forEach((fl, fIdx) => {
        if (!fl || !Array.isArray(fl.api_ship)) return;
        const fObj = {};
        let hasShip = false;
        fl.api_ship.forEach((sRosterId, sIdx) => {
          if (sRosterId <= 0 || !shipsMap[sRosterId]) return;
          const s = shipsMap[sRosterId];
          const items = {};
          if (Array.isArray(s.api_slot)) {
            s.api_slot.forEach((eqRosterId, eqIdx) => {
              if (eqRosterId > 0 && equipsMap[eqRosterId]) {
                const eq = equipsMap[eqRosterId];
                const itemNode = {
                  id: Number(eq.api_slotitem_id),
                  rf: Number(eq.api_level || 0),
                };
                if (eq.api_alv) itemNode.mas = Number(eq.api_alv);
                items[`i${eqIdx + 1}`] = itemNode;
              }
            });
          }
          if (s.api_slot_ex > 0 && equipsMap[s.api_slot_ex]) {
            const exEq = equipsMap[s.api_slot_ex];
            const exNode = {
              id: Number(exEq.api_slotitem_id),
              rf: Number(exEq.api_level || 0),
            };
            if (exEq.api_alv) exNode.mas = Number(exEq.api_alv);
            items.ix = exNode;
          }
          fObj[`s${sIdx + 1}`] = {
            id: Number(s.api_ship_id),
            lv: Number(s.api_lv || 1),
            luck: Array.isArray(s.api_lucky) ? Number(s.api_lucky[0]) : -1,
            items,
          };
          hasShip = true;
        });
        if (hasShip) predeck[`f${fIdx + 1}`] = fObj;
      });

      return predeck;
    }

    /**
     * 生成一键携带「当前第1~4舰队 + 母港全舰娘 + 全装备」直达制空权模拟器 v2 (noro6) 的导入链接
     */
    function buildNoro6ExportUrl(rawData) {
      const shipsMap = (rawData && rawData.ships) || {};
      const equipsMap = (rawData && rawData.equips) || {};
      const shipArr = Object.values(shipsMap)
        .filter((s) => s && s.api_ship_id)
        .map((s) => {
          const node = {
            id: Number(s.api_ship_id),
            lv: Number(s.api_lv || 1),
            st: Array.isArray(s.api_kyouka) ? s.api_kyouka : [0, 0, 0, 0, 0],
            exp: Array.isArray(s.api_exp) ? s.api_exp : [0, 0, 0],
            ex: s.api_slot_ex && Number(s.api_slot_ex) !== 0 ? 1 : 0,
          };
          if (s.api_sally_area) node.area = Number(s.api_sally_area);
          return node;
        });

      const itemArr = Object.values(equipsMap)
        .filter((e) => e && e.api_slotitem_id)
        .map((e) => {
          const node = {
            id: Number(e.api_slotitem_id),
            lv: Number(e.api_level || 0),
          };
          return node;
        });

      const predeck = buildCurrentFleetDeckBuilder(rawData);
      const payload = JSON.stringify({
        predeck,
        ships: shipArr,
        items: itemArr,
      });
      return `https://noro6.github.io/kc-web#import:${payload}`;
    }

    return {
      SAMPLE_DECK_CODES,
      parseDeckBuilderInput,
      buildCustomTemplateFromDeck,
      buildCurrentFleetDeckBuilder,
      buildNoro6ExportUrl,
    };
  }
);
