// ===========================================
// 参数与初始化
// 支持组合订阅，订阅中包含多个机场的节点
// 节点名称格式：🇸🇬 airportName Singapore 01 ---------- originProxyNodes 、 proxyNodes
// ===========================================

// 从外部参数中解构获取 type 和 name
const { type, name } = $arguments;
// mark=RES+IPLC：仅对声明的特殊标记生成地区子组；不传则只生成基础地区组。

// 机场 AUTO 的成员层级。
// 默认 AUTO 按地区测速，也可以通过 auto=node 平铺节点。
// 只接受 region 或 node，其他值按默认值处理，避免生成空策略组。
const GROUP_LAYOUT = { REGION: "region", NODE: "node" };
const AUTO_LAYOUT = $arguments.auto === GROUP_LAYOUT.NODE
  ? GROUP_LAYOUT.NODE
  : GROUP_LAYOUT.REGION;

// 自动选择类型：默认 urltest，显式传 autotype=smart 时使用 smart。
const AUTO_TYPE = $arguments.autotype === "smart" ? "smart" : "urltest";

// 测速间隔，同时作用于 <机场> AUTO、地区组。以下测速说明针对 urltest。
// 不传就不写这个字段，用 sing-box 自己的默认值（C.DefaultURLTestInterval = 3 分钟）。
//
// 它决定的是「节点挂了多久能被换走」的上限 —— 拨号失败时 sing-box 不会换节点
// 重试，只删掉失败节点的测速记录，要等下一轮定时测速才会重选。
//
// 别设太小：失败的节点每个要等满 C.TCPTimeout = 15 秒，而一轮没跑完时
// 下一个 tick 会被 g.checking.Swap(true) 直接丢弃。地区组 ~19 个节点、
// 并发 10，全挂时一轮就要 2×15=30 秒 —— 设 5 秒和设 30 秒没有区别，
// 只是在正常时把测速频率抬高了 6 倍，容易撞机场的限流。
const AUTO_INTERVAL = $arguments.autointerval;
// 默认不生成节点级 SMART 选择组；需要 sing-box-smart 面板时显式传 smart=on。
const SMART_ENABLED = $arguments.smart === "on";

// 根据 type 值匹配，转换为内部使用的类型
let internalType = /^1$|col/i.test(type) ? "collection" : "subscription";

// 定义一个兼容兜底的直连策略
const compatible_outbound = {
  tag: "COMPATIBLE",
  type: "direct",
};

let compatible; // 标记是否已添加 compatible_outbound
let config = JSON.parse($files[0]); // 读取初始配置文件



// 生成原始代理节点列表
let originProxyNodes = await produceArtifact({
  name,
  type: internalType,
  platform: "sing-box",
  produceType: "internal",
});

// ===========================================
// tag -> 机场 索引
// ===========================================
//
// 机场名原本是从节点名里数出来的（第 2 个词），这有三个隐含前提：第 0 个词是
// 国旗、机场名正好一个词、最后一段是编号。任何一条不成立都会静默出错 ——
// 不报错，只是分组悄悄错乱。订阅名带空格是最容易踩的（rename.js 现在默认
// 拿订阅名当前缀）。
//
// 这里改成：挨个订阅单独取一遍，取到什么就记什么是谁的。机场身份从「猜」
// 变成「已知」。
//
// 节点来源仍然是组合订阅那一次取回，没有改 —— 只按订阅取的话，会跳过组合
// 订阅自己那层的节点操作。这里的逐订阅取回只用来建索引，不参与产出。
const airportOfTag = new Map();
if (internalType === "collection") {
  const col = ($substore.read("collections") || []).find((c) => c.name === name);
  if (!col) throw new Error(`找不到组合订阅「${name}」`);
  for (const subName of col.subscriptions || []) {
    // 取不到就让它抛出去。这一步失败意味着后面分不清节点归属，硬撑下去只会
    // 产出一份看着正常、实际分组错乱的配置
    const subNodes = await produceArtifact({
      name: subName,
      type: "subscription",
      platform: "sing-box",
      produceType: "internal",
    });
    subNodes.forEach((node) => {
      // 两个订阅出现同名节点说明前缀撞了（都手写了同一个 name=）。
      // sing-box 对重复的 outbound tag 不报错，后面的会静默覆盖前面的，
      // 等于悄悄少节点 —— 在这里拦住
      const owner = airportOfTag.get(node.tag);
      if (owner && owner !== subName) {
        throw new Error(
          `订阅「${owner}」和「${subName}」都有节点「${node.tag}」，` +
            `给它们的 rename.js 设置不同的 name= 前缀`
        );
      }
      airportOfTag.set(node.tag, subName);
    });
  }
} else {
  // 单订阅：机场就是它自己，不用问
  originProxyNodes.forEach((node) => airportOfTag.set(node.tag, name));
}

// 查不到就报错。会走到这里只有一种情况：组合订阅自己的【节点操作】改了节点名，
// 于是这里的名字和逐订阅取回时的名字对不上。
// 不猜、不退回旧的词序解析 —— 猜错的结果是一份看着正常、分组却是错的配置，
// 而那种错误你可能几天都发现不了
function airportOf(tag) {
  const known = airportOfTag.get(tag);
  if (!known) {
    throw new Error(
      `节点「${tag}」对不上任何订阅。` +
        `组合订阅「${name}」自己的【节点操作】里如果有会改节点名的，去掉它 —— ` +
        `改名只该发生在各个订阅上`
    );
  }
  return known;
}

// ===========================================
// 预处理节点
// ===========================================

// ECH 兼容开关：默认保留订阅提供的 ECH。
//
// 部分订阅的 ECH 节点要求客户端查询 HTTPS DNS 记录获取 ECH 配置；
// 如果用户的 DNS 规则主动屏蔽 HTTPS/SVCB 记录，这类节点会报
// "no ECH config found in DNS records"。用户可以显式传入 strip-ech=on，
// 让这些节点回退到普通 TLS。只删除 tls.ech，保留服务器地址、SNI、
// TLS、WebSocket 等其他节点参数。
const STRIP_ECH = $arguments["strip-ech"] === "on";

function stripEchFromNodes(nodes) {
  if (!STRIP_ECH) return nodes;

  return nodes.map((node) => {
    if (!node || !node.tls || !node.tls.ech) return node;

    // Sub-Store 运行环境不依赖 structuredClone，使用 JSON 深拷贝避免
    // 直接修改 produceArtifact 返回的节点对象。
    const copy = JSON.parse(JSON.stringify(node));
    delete copy.tls.ech;
    return copy;
  });
}

let proxyNodes = stripEchFromNodes(originProxyNodes);
// 机场清单：从索引来，不再从节点名解析。
// 只收真的有节点的 —— 订阅拉到 0 个节点时不该建一个空的 <机场> AUTO
let airports = new Set(proxyNodes.map((node) => airportOf(node.tag)).filter(Boolean));

// ===========================================
// 地区识别与精确分组
// ===========================================
// 地区数据来自本仓库 scripts/rename.js（FG / EN / ZH / QC，按 EN 下标一一对应）。
// 国旗可由 EN 代码直接生成，与 rename 的 FG 表逐项对应；台湾显示旗另行兼容。
const EN = 'HK MO TW JP KR SG US GB FR DE AU AE AF AL DZ AO AR AM AT AZ BH BD BY BE BZ BJ BT BO BA BW BR VG BN BG BF BI KH CM CA CV KY CF TD CL CO KM CG CD CR HR CY CZ DK DJ DO EC EG SV GQ ER EE ET FJ FI GA GM GE GH GR GL GT GN GY HT HN HU IS IN ID IR IQ IE IM IL IT CI JM JO KZ KE KW KG LA LV LB LS LR LY LT LU MK MG MW MY MV ML MT MR MU MX MD MC MN ME MA MZ MM NA NP NL NZ NI NE NG KP NO OM PK PA PY PE PH PT PR QA RO RU RW SM SA SN RS SL SK SI SO ZA ES LK SD SR SZ SE CH SY TJ TZ TH TG TO TT TN TR TM VI UG UA UY UZ VE VN YE ZM ZW AD RE PL GU VA LI CW SC AQ GI CU FO AX BM TL AS BS BB BV IO SB CX CC YT CK DM FK GS GF PF TF PS KI GD GP HM MQ MS NR SX BQ NC VU NU NF UM FM MH PW PN BL SH KN AI LC MF PM VC ST SS EH SJ TK TC TV GG JE WF MP AG AW WS PG GW CN'.split(' ');
const ZH = '香港|澳门|台湾|日本|韩国|新加坡|美国|英国|法国|德国|澳大利亚|阿联酋|阿富汗|阿尔巴尼亚|阿尔及利亚|安哥拉|阿根廷|亚美尼亚|奥地利|阿塞拜疆|巴林|孟加拉国|白俄罗斯|比利时|伯利兹|贝宁|不丹|玻利维亚|波斯尼亚和黑塞哥维那|博茨瓦纳|巴西|英属维京群岛|文莱|保加利亚|布基纳法索|布隆迪|柬埔寨|喀麦隆|加拿大|佛得角|开曼群岛|中非共和国|乍得|智利|哥伦比亚|科摩罗|刚果(布)|刚果(金)|哥斯达黎加|克罗地亚|塞浦路斯|捷克|丹麦|吉布提|多米尼加共和国|厄瓜多尔|埃及|萨尔瓦多|赤道几内亚|厄立特里亚|爱沙尼亚|埃塞俄比亚|斐济|芬兰|加蓬|冈比亚|格鲁吉亚|加纳|希腊|格陵兰|危地马拉|几内亚|圭亚那|海地|洪都拉斯|匈牙利|冰岛|印度|印尼|伊朗|伊拉克|爱尔兰|马恩岛|以色列|意大利|科特迪瓦|牙买加|约旦|哈萨克斯坦|肯尼亚|科威特|吉尔吉斯斯坦|老挝|拉脱维亚|黎巴嫩|莱索托|利比里亚|利比亚|立陶宛|卢森堡|马其顿|马达加斯加|马拉维|马来|马尔代夫|马里|马耳他|毛利塔尼亚|毛里求斯|墨西哥|摩尔多瓦|摩纳哥|蒙古|黑山共和国|摩洛哥|莫桑比克|缅甸|纳米比亚|尼泊尔|荷兰|新西兰|尼加拉瓜|尼日尔|尼日利亚|朝鲜|挪威|阿曼|巴基斯坦|巴拿马|巴拉圭|秘鲁|菲律宾|葡萄牙|波多黎各|卡塔尔|罗马尼亚|俄罗斯|卢旺达|圣马力诺|沙特阿拉伯|塞内加尔|塞尔维亚|塞拉利昂|斯洛伐克|斯洛文尼亚|索马里|南非|西班牙|斯里兰卡|苏丹|苏里南|斯威士兰|瑞典|瑞士|叙利亚|塔吉克斯坦|坦桑尼亚|泰国|多哥|汤加|特立尼达和多巴哥|突尼斯|土耳其|土库曼斯坦|美属维尔京群岛|乌干达|乌克兰|乌拉圭|乌兹别克斯坦|委内瑞拉|越南|也门|赞比亚|津巴布韦|安道尔|留尼汪|波兰|关岛|梵蒂冈|列支敦士登|库拉索|塞舌尔|南极|直布罗陀|古巴|法罗群岛|奥兰群岛|百慕达|东帝汶|美属萨摩亚|巴哈马|巴巴多斯|布韦岛|英属印度洋领地|所罗门群岛|圣诞岛|科科斯（基林）群岛|马约特|库克群岛|多米尼克|福克兰群岛|南乔治亚和南桑威奇群岛|法属圭亚那|法属波利尼西亚|法属南部和南极领地|巴勒斯坦|基里巴斯|格林纳达|瓜德罗普|赫德岛和麦克唐纳群岛|马提尼克|蒙特塞拉特|瑙鲁|荷属圣马丁|荷兰加勒比区|新喀里多尼亚|瓦努阿图|纽埃|诺福克岛|美国本土外小岛屿|密克罗尼西亚联邦|马绍尔群岛|帕劳|皮特凯恩群岛|圣巴泰勒米|圣赫勒拿|圣基茨和尼维斯|安圭拉|圣卢西亚|法属圣马丁|圣皮埃尔和密克隆|圣文森特和格林纳丁斯|圣多美和普林西比|南苏丹|西撒哈拉|斯瓦尔巴和扬马延|托克劳|特克斯和凯科斯群岛|图瓦卢|根西岛|泽西岛|瓦利斯和富图纳|北马里亚纳|Antigua and Barbuda|Aruba|Samoa|Papua New Guinea|几内亚比绍|China'.split('|');
const QC = 'Hong Kong|Macao|Taiwan|Japan|Korea|Singapore|United States|United Kingdom|France|Germany|Australia|Dubai|Afghanistan|Albania|Algeria|Angola|Argentina|Armenia|Austria|Azerbaijan|Bahrain|Bangladesh|Belarus|Belgium|Belize|Benin|Bhutan|Bolivia|Bosnia and Herzegovina|Botswana|Brazil|British Virgin Islands|Brunei|Bulgaria|Burkina-faso|Burundi|Cambodia|Cameroon|Canada|CapeVerde|CaymanIslands|Central African Republic|Chad|Chile|Colombia|Comoros|Congo-Brazzaville|Congo-Kinshasa|CostaRica|Croatia|Cyprus|Czech Republic|Denmark|Djibouti|Dominican Republic|Ecuador|Egypt|EISalvador|Equatorial Guinea|Eritrea|Estonia|Ethiopia|Fiji|Finland|Gabon|Gambia|Georgia|Ghana|Greece|Greenland|Guatemala|Guinea|Guyana|Haiti|Honduras|Hungary|Iceland|India|Indonesia|Iran|Iraq|Ireland|Isle of Man|Israel|Italy|Ivory Coast|Jamaica|Jordan|Kazakstan|Kenya|Kuwait|Kyrgyzstan|Laos|Latvia|Lebanon|Lesotho|Liberia|Libya|Lithuania|Luxembourg|Macedonia|Madagascar|Malawi|Malaysia|Maldives|Mali|Malta|Mauritania|Mauritius|Mexico|Moldova|Monaco|Mongolia|Montenegro|Morocco|Mozambique|Myanmar|Namibia|Nepal|Netherlands|New Zealand|Nicaragua|Niger|Nigeria|NorthKorea|Norway|Oman|Pakistan|Panama|Paraguay|Peru|Philippines|Portugal|PuertoRico|Qatar|Romania|Russia|Rwanda|SanMarino|SaudiArabia|Senegal|Serbia|SierraLeone|Slovakia|Slovenia|Somalia|SouthAfrica|Spain|SriLanka|Sudan|Suriname|Swaziland|Sweden|Switzerland|Syria|Tajikstan|Tanzania|Thailand|Togo|Tonga|TrinidadandTobago|Tunisia|Turkey|Turkmenistan|U.S.Virgin Islands|Uganda|Ukraine|Uruguay|Uzbekistan|Venezuela|Vietnam|Yemen|Zambia|Zimbabwe|Andorra|Reunion|Poland|Guam|Vatican|Liechtensteins|Curacao|Seychelles|Antarctica|Gibraltar|Cuba|Faroe Islands|Ahvenanmaa|Bermuda|Timor-Leste|American Samoa|Bahamas|Barbados|Bouvet Island|British Indian Ocean Territory|Solomon Islands|Christmas Island|Cocos (Keeling) Islands|Mayotte|Cook Islands|Dominica|Falkland Islands (Malvinas)|South Georgia and the South Sandwich Islands|French Guiana|French Polynesia|French Southern Territories|Palestine, State of|Kiribati|Grenada|Guadeloupe|Heard Island and McDonald Islands|Martinique|Montserrat|Nauru|Sint Maarten (Dutch part)|Bonaire, Sint Eustatius and Saba|New Caledonia|Vanuatu|Niue|Norfolk Island|United States Minor Outlying Islands|Micronesia, Federated States of|Marshall Islands|Palau|Pitcairn|Saint Barthélemy|Saint Helena, Ascension and Tristan da Cunha|Saint Kitts and Nevis|Anguilla|Saint Lucia|Saint Martin (French part)|Saint Pierre and Miquelon|Saint Vincent and the Grenadines|Sao Tome and Principe|South Sudan|Western Sahara|Svalbard and Jan Mayen|Tokelau|Turks and Caicos Islands|Tuvalu|Guernsey|Jersey|Wallis and Futuna|Northern Mariana Islands|Antigua and Barbuda|Aruba|Samoa|Papua New Guinea|Guinea-Bissau|China'.split('|');
const FG = EN.map(code => String.fromCodePoint(...Array.from(code, c => c.charCodeAt(0) + 127397)));
if (EN.length !== 249 || ZH.length !== EN.length || QC.length !== EN.length || new Set(EN).size !== EN.length) {
  throw new Error('地区对照表长度或地区代码异常');
}

// 仅对识别文本做标准化，不改变原始节点 tag。标记本身按字面值匹配。
const normalizeRegionText = text => String(text).normalize('NFKC');
function regionTokens(text) {
  const tokens = [];
  for (const m of text.matchAll(/[\u{1F1E6}-\u{1F1FF}]{2}|[\p{L}\p{N}\p{M}]+/gu)) {
    // sn="" 时 rename 会直接追加至少两位编号，例如 JP01 / Japan01。
    // 仅视为可选边界，不从删除后的剩余字符串推断地区。
    const split = m.index + m[0].length === text.length && m[0].match(/^(.+?[^\d])(\d{2,})$/u);
    const words = split ? [split[1], split[2]] : [m[0]];
    let start = m.index;
    for (const raw of words) {
      tokens.push({ value: raw.toLowerCase(), raw, start, end: start + raw.length });
      start += raw.length;
    }
  }
  return tokens;
}
const regionDictionary = new Map();
const regionInfo = new Map();
let maxRegionLength = 0;
EN.forEach((id, i) => {
  regionInfo.set(id, { flag: FG[i], name: QC[i] });
  for (const [alias, kind] of [[FG[i], 'flag'], [id, 'code'], [ZH[i], 'name'], [QC[i], 'name']]) {
    // 不额外维护别名：允许标准地区名的空格和标点有所变化，仍按完整词匹配。
    const key = regionTokens(normalizeRegionText(alias)).map(t => t.value).join('');
    if (!regionDictionary.has(key)) regionDictionary.set(key, []);
    regionDictionary.get(key).push({ id, kind });
    maxRegionLength = Math.max(maxRegionLength, key.length);
  }
});
// mark 只接受用户声明的值；大小写不敏感、保留参数中的拼写和顺序。
const marks = [];
const seenMarks = new Set();
for (const value of String($arguments.mark ?? '').split('+').map(s => s.trim()).filter(Boolean)) {
  const key = normalizeRegionText(value).toLowerCase();
  if (!seenMarks.has(key)) { seenMarks.add(key); marks.push(value); }
}
const markPatterns = marks.map((value, order) => ({
  value, order, pattern: new RegExp(escapeRegExp(normalizeRegionText(value)), 'giu')
}));
const overlap = (a, b) => a.start < b.end && b.start < a.end;
const sameSpan = (a, b) => a.start === b.start && a.end === b.end;
const containsSpan = (a, b) => a.start <= b.start && a.end >= b.end;
function longestSpans(items) {
  const sorted = [...items].sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  const result = [];
  for (const item of sorted) {
    // 同一位置如果字典存在不同 ID，保留候选，交给冲突处理。
    if (!result.some(x => overlap(x, item) && !sameSpan(x, item))) result.push(item);
  }
  return result.sort((a, b) => a.start - b.start);
}
function findRegionCandidates(text) {
  const tokens = regionTokens(text);
  const found = [];
  for (let i = 0; i < tokens.length; i++) {
    let key = '';
    for (let j = i; j < tokens.length; j++) {
      // 地区全称允许多个完整词连接；代码、国旗必须单独成字段。
      if (j > i && (!/^[\p{L}\p{M}]+$/u.test(tokens[j].raw) || !/^[\p{L}\p{M}]+$/u.test(tokens[i].raw))) break;
      key += tokens[j].value;
      if (key.length > maxRegionLength) break;
      for (const entry of regionDictionary.get(key) || []) {
        if (j > i && entry.kind !== 'name') continue;
        const start = tokens[i].start, end = tokens[j].end;
        found.push({ ...entry, start, end, raw: text.slice(start, end) });
      }
    }
  }
  return found.filter((x, i, all) => all.findIndex(y => y.id === x.id && y.kind === x.kind && sameSpan(x, y)) === i);
}
function findMarkCandidates(text) {
  const found = [];
  for (const { value, order, pattern } of markPatterns) {
    pattern.lastIndex = 0;
    for (const m of text.matchAll(pattern)) {
      const start = m.index, end = start + m[0].length;
      // 完整边界：RES 不命中 RESIDENTIAL，US 不命中 AUS；标点是字面值。
      const tail = text.slice(end);
      if (/[\p{L}\p{N}\p{M}]$/u.test(text.slice(0, start)) || (/^[\p{L}\p{N}\p{M}]/u.test(tail) && !/^\d{2,}$/.test(tail))) continue;
      // 纯数字 Mark 与末尾序号同形，不能把每个 01 都当成特殊属性；
      // 只有它位于独立编号之前、且不是倍率/小数的一部分时才认作 Mark。
      if (/^\d+$/.test(m[0]) && (!tail.trim() || /^\d+$/.test(tail) || /^[×%.]/u.test(tail) || /\d[.]$/u.test(text.slice(0, start)))) continue;
      found.push({ value, order, start, end });
    }
  }
  return longestSpans(found);
}
function withoutAirportPrefix(text, airport) {
  const prefix = normalizeRegionText(airport).trim();
  if (!prefix) return text;
  // rename 的机场前缀只可能在开头，或在开头的国旗之后；不删除名称中间的同名词。
  const leading = text.match(/^\s*([\u{1F1E6}-\u{1F1FF}]{2})/u);
  const starts = leading ? [0, leading[0].length] : [0];
  for (const start of starts) {
    const m = text.slice(start).match(new RegExp('^[\\s_\\-·|/.:]*' + escapeRegExp(prefix) + '(?![\\p{L}\\p{N}\\p{M}])', 'iu'));
    if (!m) continue;
    const end = start + m[0].length;
    // 订阅名本身也可能是地区名。若其后没有独立地区字段，不能把地区文字
    // 当成机场前缀盲目删除（例如订阅 Taiwan 的 🇨🇳 Taiwan）。
    const prefixIsRegion = findRegionCandidates(prefix).length > 0;
    if (prefixIsRegion && !findRegionCandidates(text.slice(end)).some(r =>
      !findMarkCandidates(text.slice(end)).some(m => overlap(r, m)))) {
      if (start > 0) return text;
      // 机场名与唯一地区字段同名而没有其他证据，后续会作为未知节点处理。
      return text.slice(0, start) + ' '.repeat(m[0].length) + text.slice(end);
    }
    return text.slice(0, start) + ' '.repeat(m[0].length) + text.slice(end);
  }
  return text;
}
function resolveRegion(tag, airport) {
  const text = withoutAirportPrefix(normalizeRegionText(tag), airport);
  const regions = findRegionCandidates(text);
  const markHits = findMarkCandidates(text);
  const ids = list => [...new Set(list.map(r => r.id))];
  const flagMatches = (id, flagId) => id === flagId || (id === 'TW' && flagId === 'CN');
  // 地区完整名称优先保护其内部的短标记；其余重叠暂视为 Mark。
  let clean = regions.filter(r => !markHits.some(m => overlap(r, m) && !(r.kind === 'name' && containsSpan(r, m) && !sameSpan(r, m))));
  const flagIds = ids(clean.filter(r => r.kind === 'flag'));
  // 若国旗支持较短地区、较长名称的多余部分又明确是用户 Mark，则按独立证据拆分。
  // 例如 🇸🇩 South Sudan（mark=South）可确认 Sudan，而不是 South Sudan。
  clean = longestSpans(clean.filter(r => !(r.kind === 'name' && flagIds.length &&
    flagIds.some(f => !flagMatches(r.id, f)) && clean.some(s =>
      s.id !== r.id && containsSpan(r, s) && !sameSpan(r, s) &&
      flagIds.every(f => flagMatches(s.id, f)) &&
      markHits.some(m => containsSpan(r, m) && !overlap(s, m))))));
  const names = clean.filter(r => r.kind === 'name');
  const flags = clean.filter(r => r.kind === 'flag');
  // 英文缩写可能是自然语言或机场属性。小写缩写只在没有其他未知文字时单独采用。
  const codes = clean.filter(r => r.kind === 'code' && (r.raw === r.raw.toUpperCase() ||
    regionTokens(text).every(t => /^\d+$/.test(t.raw) || clean.some(c => containsSpan(c, t)) || markHits.some(m => containsSpan(m, t)))));
  const nameIds = ids(names), codeIds = ids(codes);
  let id;
  if (nameIds.length > 1) return null;
  if (nameIds.length === 1) {
    id = nameIds[0];
    if (flagIds.some(f => !flagMatches(id, f))) return null;
    // 已有完整名称时，尾部二字母代码可能是未声明的保留属性；不让其覆盖地区。
    // 若冲突代码在完整地区名之前且没有一致国旗，则缺乏足够证据。
    if (!flags.some(f => flagMatches(id, f)) && codes.some(c => c.id !== id && c.start < names[0].start)) return null;
  } else if (flagIds.length) {
    const possible = flagIds.includes('TW') && flagIds.every(f => flagMatches('TW', f)) ? ['TW'] : flagIds;
    if (possible.length !== 1) return null;
    id = possible[0];
    if (id === 'CN' && codes[0]?.id === 'TW') id = 'TW';
    // 🇨🇳 TW 且 TW 本身又是 Mark 时，无法区分台湾地区和中国地区的 TW 标记。
    if (id === 'CN' && !codes.some(c => c.id === 'CN')) {
      const markedText = longestSpans(regions).filter(r => r.kind !== 'flag' && markHits.some(m => sameSpan(r, m)));
      // 若 CN 与 TW 均声明为 Mark，CN 文字在前可独立确认中国；
      // 只有 CN 旗 + TW 文字则仍然无法判断该 TW 是地区还是属性。
      if (markedText.some(r => r.id === 'TW') && markedText[0]?.id !== 'CN') return null;
    }
    // 国旗与紧随其后的第一个地区代码冲突时不猜测。后续代码可能是其它保留属性。
    const sameRegionText = regions.find(r => r.id === id && r.kind !== 'flag' && markHits.some(m => sameSpan(r, m)));
    if (codes.length && codes[0].id !== id && !(sameRegionText && sameRegionText.start < codes[0].start)) return null;
  } else {
    if (codeIds.length !== 1) return null;
    id = codeIds[0];
  }
  const protectedRegions = clean.filter(r => r.id === id);
  // 国旗独立确认地区、但文字代码恰好与 Mark 同名时，保护第一处同地区文字。
  // 例如 🇺🇸 US（mark=US）不能把 US 误当成属性。
  if (!protectedRegions.some(r => r.kind !== 'flag')) {
    const matchingText = longestSpans(regions).find(r => r.id === id && r.kind !== 'flag' && markHits.some(m => sameSpan(r, m)));
    if (matchingText) protectedRegions.push(matchingText);
  }
  // 若用户将国旗本身设为 Mark，前置且与已确认地区一致的国旗仍是地区字段；
  // 其他位置的同名旗可作为独立 Mark（rename 正常会把属性放在地区之后）。
  if (!protectedRegions.some(r => r.kind === 'flag')) {
    const textRegion = protectedRegions.find(r => r.kind !== 'flag');
    const leadingFlag = textRegion && regions.find(r => r.kind === 'flag' && flagMatches(id, r.id) && r.start < textRegion.start && markHits.some(m => sameSpan(r, m)));
    if (leadingFlag) protectedRegions.push(leadingFlag);
  }
  const acceptedMarks = markHits.filter(m => !protectedRegions.some(r => overlap(r, m)));
  return { id, marks: marks.filter(value => acceptedMarks.some(m => m.value === value)) };
}

// 真实节点 tag 与模板 tag 必须唯一；无编号单节点可能和策略组同名，给组加后缀而非改节点。
const reservedTags = new Set();
for (const outbound of [...config.outbounds, ...proxyNodes]) {
  if (typeof outbound.tag !== 'string' || !outbound.tag.trim()) throw new Error('节点或模板存在空 tag');
  if (reservedTags.has(outbound.tag)) throw new Error(`重复 outbound tag：「${outbound.tag}」`);
  if (outbound.tag === compatible_outbound.tag) {
    if (!config.outbounds.includes(outbound) || outbound.type !== 'direct') throw new Error(`节点或模板与兜底策略冲突：「${outbound.tag}」`);
    compatible = true;
  }
  reservedTags.add(outbound.tag);
}
reservedTags.add(compatible_outbound.tag);
for (const airport of airports) {
  for (const tag of [`${airport} AUTO`, ...(SMART_ENABLED ? [`${airport} SMART`] : [])]) {
    if (reservedTags.has(tag)) throw new Error(`机场策略组 tag 冲突：「${tag}」`);
    reservedTags.add(tag);
  }
}
function reserveRegionTag(preferred) {
  let tag = preferred;
  let n = 0;
  while (reservedTags.has(tag)) {
    n++;
    tag = `${preferred} [地区${n === 1 ? '' : n}]`;
  }
  reservedTags.add(tag);
  return tag;
}
const regionBuckets = new Map();
const unknownOfAirport = new Map();
for (const node of proxyNodes) {
  const airport = airportOf(node.tag);
  const result = resolveRegion(node.tag, airport);
  if (!result) {
    if (!unknownOfAirport.has(airport)) unknownOfAirport.set(airport, []);
    unknownOfAirport.get(airport).push(node.tag);
    continue;
  }
  if (!regionBuckets.has(airport)) regionBuckets.set(airport, new Map());
  const bucket = regionBuckets.get(airport);
  if (!bucket.has(result.id)) bucket.set(result.id, { all: [], byMark: new Map() });
  const region = bucket.get(result.id);
  region.all.push(node.tag);
  for (const mark of result.marks) {
    if (!region.byMark.has(mark)) region.byMark.set(mark, []);
    region.byMark.get(mark).push(node.tag);
  }
}
// 未识别的节点不丢弃；记录少量样例，便于排查命名冲突。
if (typeof console !== 'undefined' && typeof console.warn === 'function') {
  for (const [airport, tags] of unknownOfAirport) {
    console.warn(`[sing-box-col] ${airport} 有 ${tags.length} 个节点地区不明确，保留为真实节点：${tags.slice(0, 5).join('、')}${tags.length > 5 ? '…' : ''}`);
  }
}
// 真实节点展示顺序：机场 -> 地区 -> 普通节点 -> 特殊标记节点。
// 机场、地区按首次出现顺序；普通节点及同一 Mark 内部保留原始订阅顺序；
// 多个 Mark 按 mark 参数顺序排列。无法识别地区的节点放在所属机场末尾。
// 同时调整 region.all，使基础地区组内部也采用相同的普通/特殊节点顺序。
const displayNodeTags = [];
for (const airport of airports) {
  const regions = regionBuckets.get(airport) || new Map();
  for (const region of regions.values()) {
    const markedTags = new Set();
    for (const mark of marks) {
      for (const tag of region.byMark.get(mark) || []) markedTags.add(tag);
    }

    const ordinaryTags = region.all.filter(tag => !markedTags.has(tag));
    const specialTags = [];
    const addedSpecialTags = new Set();
    for (const mark of marks) {
      for (const tag of region.byMark.get(mark) || []) {
        // 一个节点可能同时命中多个 Mark，在平铺展示中只出现一次。
        if (!addedSpecialTags.has(tag)) {
          addedSpecialTags.add(tag);
          specialTags.push(tag);
        }
      }
    }

    region.all = [...ordinaryTags, ...specialTags];
    displayNodeTags.push(...region.all);
  }

  // 未识别地区的节点不丢弃，保留原始相对顺序并放在该机场末尾。
  displayNodeTags.push(...(unknownOfAirport.get(airport) || []));
}

// 建立排序后的节点对象列表，供 AUTO(node)、SMART 和共享策略组使用。
// 前面的重复 tag 检查已经完成，节点 tag 可以安全地作为索引键。
if (displayNodeTags.length !== proxyNodes.length || new Set(displayNodeTags).size !== proxyNodes.length) {
  throw new Error('真实节点展示排序异常：节点数量不一致或存在重复节点');
}
const nodeByTag = new Map(proxyNodes.map(node => [node.tag, node]));
const displayProxyNodes = displayNodeTags.map(tag => {
  const node = nodeByTag.get(tag);
  if (!node) throw new Error(`展示排序找不到节点：「${tag}」`);
  return node;
});

// 机场和地区按首次出现顺序，普通组在前、特殊组按参数顺序。
// 地区组名固定使用订阅名 + 标准显示国旗 + QC，确保同一地区跨输出语言仍用同一个组名。
const regionGroups = new Map();
const countriesOfAirport = new Map();
for (const airport of airports) {
  const groups = [];
  for (const [id, region] of regionBuckets.get(airport) || []) {
    const info = regionInfo.get(id);
    const base = `${airport} ${id === 'TW' ? '🇨🇳' : info.flag} ${info.name}`;
    const baseTag = reserveRegionTag(base);
    regionGroups.set(baseTag, region.all);
    groups.push(baseTag);
    for (const mark of marks) {
      const members = region.byMark.get(mark);
      if (!members?.length) continue;
      const markTag = reserveRegionTag(`${base} ${mark}`);
      regionGroups.set(markTag, members);
      groups.push(markTag);
    }
  }
  countriesOfAirport.set(airport, groups);
}

// 返回某个机场在指定层级下的成员。
// region：机场 -> 地区组；node：机场 -> 真实节点。
function airportMembers(airport, layout) {
  if (layout === GROUP_LAYOUT.NODE) {
    return displayProxyNodes
      .filter((node) => airportOf(node.tag) === airport)
      .map((node) => node.tag);
  }
  // 无法可靠识别的节点直接留在机场组中，避免被遗漏。
  return [...(countriesOfAirport.get(airport) || []), ...(unknownOfAirport.get(airport) || [])];
}

// ===========================================
// 策略组构造函数
// ===========================================
function Policy(tag, type) {
  this.tag = tag;
  this.type = type;
  this.outbounds = []; // 子节点或分组
  // 切换节点时掐断已有连接。
  //
  // 不掐的代价是实的：组已经切到活节点了，你手上的连接还挂在死节点上，直到
  // 自己超时。手动切换同理 —— 点了新节点，正在跑的连接还走着老的。
  //
  // 官方文档：「Only inbound connections are affected by this setting,
  // internal connections will always be interrupted.」受影响的是从入站进来
  // 的连接，也就是你实际上网的那些；sing-box 自己发起的内部连接本来就一律掐。
  this.interrupt_exist_connections = true;
  if (type === "smart") {
    this.expected_status = "204";
  }
}

// ===========================================
// 策略组初始化
// ===========================================

// AUTO 默认装【地区组】，也可以通过 auto=node 改为直接装节点。以下分析针对 urltest。
//
// 曾经改成过扁平（直接装该机场所有节点），理由是少一道 tolerance 门槛、
// 延迟判断更准。后来读 sing-box 源码发现那个理由站不住，而代价很实在：
//
// ① tolerance 根本不参与故障切换。protocol/group/urltest.go 的 Select 里：
//        history := g.history.LoadURLTestHistory(RealTag(...));
//        if history == nil { continue }                        // 死节点在这里就被跳过
//        if minDelay == 0 || minDelay > history.Delay+g.tolerance { ... }
//    死节点的测速记录在拨号失败时已被 DeleteURLTestHistory 删掉，走不到
//    tolerance 那一行。所以扁平化换来的只是「两个都活着时换不换」的灵敏度。
//
// ② 扁平让一轮测速慢 3 倍多。嵌套时每层各建自己的 batch，并发各算各的：
//        b, _ := batch.New(ctx, batch.WithConcurrencyNum[any](10))
//    69 个节点扁平 = 1 个 batch 跑 7 波；装 5 个地区组 = 5 个内层 batch 并行，
//    每个 ~14 个节点跑 2 波。而失败的节点每个要等满 C.TCPTimeout = 15 秒，
//    波数直接决定一轮要多久 —— 也就决定 interval 能设多短才真正生效。
//
// ③ 嵌套多一个逃生口：某个地区组冻在死节点上（它的 RealTag 没有 history），
//    AUTO 会跳过它换到别的地区组。扁平就没有这一层。
//
// 机场稳定时两者差别不大，机场抖动时扁平是最坏的结构。
let autoPolicies = Array.from(airports, (airport) => {
  let policy = new Policy(`${airport} AUTO`, AUTO_TYPE);
  if (AUTO_INTERVAL) policy.interval = AUTO_INTERVAL;

  policy.outbounds.push(...airportMembers(airport, AUTO_LAYOUT));

  return policy;
});

// SMART 装【节点】，供外部 sing-box-smart 程序选择具体节点。
// 默认关闭，避免普通订阅无条件生成节点级策略组。
//
// 为什么需要节点级 SMART 组：urltest 只按延迟选，没有「可靠性」这个概念。
// protocol/group/urltest.go 里 Select 的判据只有 history.Delay 一个量，而
// URLTestHistory 这个结构里也确实只有 Delay —— 成功率根本没有地方存。
// 结果就是一个延迟低但丢包的节点，会稳定赢过延迟略高但不掉线的节点。
//
// 实测（pei 69 个节点，两轮各 12 次探测，间隔 20 分钟）：
//   一次探测能通的 51 个 → 12 次全通的 37 个 → 延迟极差 ≤100ms 的只有 17 个
// 也就是说「成功率满分」的 37 个里有 20 个在抖，而这 20 个 urltest 完全看不见。
//
// 既然 sing-box 内部选不出来，就只能在外部选完再写回去。而 clash API 的
// PUT /proxies/{name} 只接受 selector（experimental/clashapi/proxies.go）：
//     selector, ok := proxy.(*group.Selector)
//     if !ok { render.JSON(w, r, newError("Must be a Selector")) }
// 实测确认：对 urltest 组 PUT 返回 400 "Must be a Selector"。
//
// 所以 SMART 存在的唯一理由，是给外部程序一个能钉到节点这一层的抓手。
let smartPolicies = SMART_ENABLED ? Array.from(airports, (airport) => {
  let policy = new Policy(`${airport} SMART`, "selector");

  policy.outbounds.push(
    ...displayProxyNodes
      .filter((node) => airportOf(node.tag) === airport)
      .map((node) => node.tag),
  );

  return policy;
}) : [];

/**
// ===========================================
// 国家策略组：默认 urltest 类型，autotype=smart 时为 smart
// {
//   "tag": "🇨🇳 B Taiwan",
//   "type": "urltest",
//   "outbounds": [
//     "🇨🇳 B Taiwan 01",
//     "🇨🇳 B Taiwan 02",
//     "🇨🇳 B Taiwan 03",
//     "🇨🇳 B Taiwan 04",
//     "🇨🇳 B Taiwan 05"
//   ],
//   "interrupt_exist_connections": false
// }
*/
let countryPolicies = Array.from(regionGroups, ([countryName, members]) => {
  // 创建策略组
  let countryPolicy = new Policy(countryName, AUTO_TYPE);
  if (AUTO_INTERVAL) countryPolicy.interval = AUTO_INTERVAL;

  // 成员来自结构化索引，不再对完整 tag 做模糊匹配。
  countryPolicy.outbounds.push(...members);

  return countryPolicy;
});

// ===========================================
// 构建策略组的节点引用关系
// ===========================================

// 主代理组与业务组共享机场 AUTO、SMART、地区组及真实节点。
const sharedMembers = [...new Set([
  ...autoPolicies.map(p => p.tag),
  ...smartPolicies.map(p => p.tag),
  ...countryPolicies.map(p => p.tag),
  ...displayProxyNodes.map(p => p.tag)
])];

// 模板中 outbounds 为空数组的 selector，由脚本自动填充。
// proxy 直接选择共享成员，业务组额外支持跟随 proxy 和直连。
// 已有成员的自定义策略组保持不变。
config.outbounds.forEach((outbound) => {
  if (outbound.type !== "selector") return;

  if (Array.isArray(outbound.outbounds) && outbound.outbounds.length === 0) {
    outbound.outbounds = outbound.tag === "proxy"
      ? [...sharedMembers]
      : ["proxy", "direct", ...sharedMembers];
  }

  outbound.interrupt_exist_connections ??= true;
});

/**
 * 添加策略组到配置
 */
config.outbounds.push(
  ...autoPolicies,
  ...smartPolicies,
  ...countryPolicies,
  ...proxyNodes
);

/**
 * 兜底处理：空策略组补一个 COMPATIBLE(direct)
 *
 * 必须放在 push 之后，确保模板策略组及动态生成的策略组都已完成构建。
 *
 * 空的 selector / urltest / smart 可能导致 sing-box 无法启动。触发场景
 * 是实打实的：订阅拉到 0 个节点（机场跑路、续费忘了、拉订阅时断网）。
 */
config.outbounds.forEach((outbound) => {
  if (Array.isArray(outbound.outbounds) && outbound.outbounds.length === 0) {
    if (!compatible) {
      config.outbounds.push(compatible_outbound);
      compatible = true;
    }
    outbound.outbounds.push(compatible_outbound.tag);
  }
});

/**
 * 输出配置
 */

$content = JSON.stringify(config, null, 2);

// ===========================================
// 工具函数
// ===========================================

/**
 * 转义正则元字符，把字符串当字面量匹配
 *
 * 用于地区识别阶段的机场前缀和自定义 Mark。标记中的括号、点等
 * 都是普通文字，不应作为正则语法解释。地区组成员本身从索引取得。
 */
function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 获取排除指定正则的节点 tag
 * @param {Array} proxies - 节点数组
 * @param {RegExp} regex - 匹配规则
 * @returns {Array} - 节点 tag 数组
 * 
 * 示例:
 * extractProxyTagsExcluding([{tag:"🇸🇬 SG 01"}, {tag:"🇭🇰 HK 02"}], /HK/)
 * // => ["🇸🇬 SG 01"]
 */
function extractProxyTagsExcluding(proxies, regex) {
  return (regex ? proxies.filter((p) => !regex.test(p.tag)) : proxies).map(
    (p) => p.tag,
  );
}

/**
 * 获取符合指定正则的节点 tag
 * @param {Array} proxies - 节点数组
 * @param {RegExp} regex - 匹配规则
 * @returns {Array} - 节点 tag 数组
 * 
 * 示例:
 * extractProxyTagsMatching([{tag:"🇸🇬 SG 01"}, {tag:"🇭🇰 HK 02"}], /HK/)
 * // => ["🇭🇰 HK 02"]
 */
function extractProxyTagsMatching(proxies, regex) {
  return (regex ? proxies.filter((p) => regex.test(p.tag)) : proxies).map(
    (p) => p.tag,
  );
}
