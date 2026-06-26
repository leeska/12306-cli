import axios from 'axios';
import { format, parse, addMinutes, addDays } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

export const VERSION = '0.1.0';
const API_BASE = 'https://kyfw.12306.cn';
const SEARCH_API_BASE = 'https://search.12306.cn';
const WEB_URL = 'https://www.12306.cn/index/';
const LCQUERY_INIT_URL = 'https://kyfw.12306.cn/otn/lcQuery/init';

const TICKET_DATA_KEYS = [
  'secret_Sstr','button_text_info','train_no','station_train_code','start_station_telecode','end_station_telecode','from_station_telecode','to_station_telecode','start_time','arrive_time','lishi','canWebBuy','yp_info','start_train_date','train_seat_feature','location_code','from_station_no','to_station_no','is_support_card','controlled_train_flag','gg_num','gr_num','qt_num','rw_num','rz_num','tz_num','wz_num','yb_num','yw_num','yz_num','ze_num','zy_num','swz_num','srrb_num','yp_ex','seat_types','exchange_train_flag','houbu_train_flag','houbu_seat_limit','yp_info_new','40','41','42','43','44','45','dw_flag','47','stopcheckTime','country_flag','local_arrive_time','local_start_time','52','bed_level_info','seat_discount_info','sale_time','56'
];

const STATION_DATA_KEYS = ['station_id','station_name','station_code','station_pinyin','station_short','station_index','code','city','r1','r2'];

const MISSING_STATIONS = [
  {station_id:'@cdd', station_name:'成  都东', station_code:'WEI', station_pinyin:'chengdudong', station_short:'cdd', station_index:'', code:'1707', city:'成都', r1:'', r2:''},
];

const SEAT_TYPES = {
  '9': { name: '商务座', short: 'swz' },
  P: { name: '特等座', short: 'tz' },
  M: { name: '一等座', short: 'zy' },
  D: { name: '优选一等座', short: 'zy' },
  O: { name: '二等座', short: 'ze' },
  S: { name: '二等包座', short: 'ze' },
  '6': { name: '高级软卧', short: 'gr' },
  A: { name: '高级动卧', short: 'gr' },
  '4': { name: '软卧', short: 'rw' },
  I: { name: '一等卧', short: 'rw' },
  F: { name: '动卧', short: 'rw' },
  '3': { name: '硬卧', short: 'yw' },
  J: { name: '二等卧', short: 'yw' },
  '2': { name: '软座', short: 'rz' },
  '1': { name: '硬座', short: 'yz' },
  W: { name: '无座', short: 'wz' },
  WZ: { name: '无座', short: 'wz' },
  H: { name: '其他', short: 'qt' },
};

const DW_FLAGS = ['智能动车组','复兴号','静音车厢','温馨动卧','动感号','支持选铺','老年优惠'];

const TRAIN_FILTERS = {
  G: (t) => t.start_train_code?.startsWith('G') || t.start_train_code?.startsWith('C'),
  D: (t) => t.start_train_code?.startsWith('D'),
  Z: (t) => t.start_train_code?.startsWith('Z'),
  T: (t) => t.start_train_code?.startsWith('T'),
  K: (t) => t.start_train_code?.startsWith('K'),
  O: (t) => !(TRAIN_FILTERS.G(t) || TRAIN_FILTERS.D(t) || TRAIN_FILTERS.Z(t) || TRAIN_FILTERS.T(t) || TRAIN_FILTERS.K(t)),
  F: (t) => ('dw_flag' in t ? t.dw_flag : t.ticketList?.[0]?.dw_flag || []).includes('复兴号'),
  S: (t) => ('dw_flag' in t ? t.dw_flag : t.ticketList?.[0]?.dw_flag || []).includes('智能动车组'),
};

const SORTERS = {
  startTime: (a, b) => compareDateTime(a.start_date, a.start_time, b.start_date, b.start_time),
  arriveTime: (a, b) => compareDateTime(a.arrive_date, a.arrive_time, b.arrive_date, b.arrive_time),
  duration: (a, b) => durationMinutes(a.lishi) - durationMinutes(b.lishi),
};

let stationCache;
let cityStationsCache;
let cityCodesCache;
let nameStationsCache;
let lcQueryPathCache;

function compareDateTime(ad, at, bd, bt) {
  return new Date(`${ad}T${at}:00`).getTime() - new Date(`${bd}T${bt}:00`).getTime();
}

function durationMinutes(lishi) {
  const [h = '0', m = '0'] = String(lishi || '0:0').split(':');
  return Number(h) * 60 + Number(m);
}

export function currentDate() {
  return format(toZonedTime(new Date(), 'Asia/Shanghai'), 'yyyy-MM-dd');
}

export function normalizeDate(input) {
  if (!input || input === 'today' || input === '今天') return currentDate();
  if (input === 'tomorrow' || input === '明天') return format(addDays(new Date(`${currentDate()}T00:00:00`), 1), 'yyyy-MM-dd');
  if (input === '后天') return format(addDays(new Date(`${currentDate()}T00:00:00`), 2), 'yyyy-MM-dd');
  if (/^\d{8}$/.test(input)) return `${input.slice(0,4)}-${input.slice(4,6)}-${input.slice(6,8)}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
  throw new Error(`日期格式不支持：${input}，请使用 YYYY-MM-DD、YYYYMMDD、今天、明天、后天`);
}

export function checkDate(date) {
  const today = new Date(`${currentDate()}T00:00:00+08:00`);
  const input = new Date(`${date}T00:00:00+08:00`);
  return input >= today;
}

async function request(url, params = {}, headers = {}) {
  const res = await axios.get(url, {
    params,
    headers: {
      'User-Agent': 'Mozilla/5.0 12306-cli/0.1.0',
      ...headers,
    },
    timeout: 20000,
  });
  return res.data;
}

function parseCookies(headers) {
  const cookies = {};
  for (const cookie of headers || []) {
    const [kv] = cookie.split(';');
    const idx = kv.indexOf('=');
    if (idx > 0) cookies[kv.slice(0, idx).trim()] = kv.slice(idx + 1).trim();
  }
  return cookies;
}

function formatCookies(cookies) {
  return Object.entries(cookies).map(([k,v]) => `${k}=${v}`).join('; ');
}

async function getCookie() {
  const res = await axios.get(`${API_BASE}/otn/leftTicket/init`, { timeout: 20000, headers: { 'User-Agent': 'Mozilla/5.0 12306-cli/0.1.0' } });
  return parseCookies(res.headers['set-cookie']);
}

function parseStationsData(rawData) {
  const result = {};
  const dataArray = rawData.split('|');
  for (let i = 0; i < Math.floor(dataArray.length / 10); i++) {
    const group = dataArray.slice(i * 10, i * 10 + 10);
    const station = {};
    STATION_DATA_KEYS.forEach((key, index) => station[key] = group[index]);
    if (station.station_code) result[station.station_code] = station;
  }
  return result;
}

export async function getStations() {
  if (stationCache) return stationCache;
  const html = await request(WEB_URL);
  const match = String(html).match(/script\s+src="([^\"]+station_name[^\"]+\.js)"/);
  if (!match) throw new Error('未能从 12306 首页定位 station_name JS 文件');
  const js = await request(new URL(match[1], WEB_URL).toString());
  const dataMatch = String(js).match(/'([^']+)'/);
  if (!dataMatch) throw new Error('未能解析 station_name 数据');
  stationCache = parseStationsData(dataMatch[1]);
  for (const station of MISSING_STATIONS) stationCache[station.station_code] ??= station;
  return stationCache;
}

export async function getDerivedStations() {
  const stations = await getStations();
  if (cityStationsCache && cityCodesCache && nameStationsCache) return { stations, cityStations: cityStationsCache, cityCodes: cityCodesCache, nameStations: nameStationsCache };
  const cityStations = {};
  const cityCodes = {};
  const nameStations = {};
  for (const station of Object.values(stations)) {
    cityStations[station.city] ??= [];
    cityStations[station.city].push({ station_code: station.station_code, station_name: station.station_name });
    if (station.station_name === station.city && !cityCodes[station.city]) cityCodes[station.city] = { station_code: station.station_code, station_name: station.station_name };
    nameStations[station.station_name] = { station_code: station.station_code, station_name: station.station_name };
  }
  cityStationsCache = cityStations;
  cityCodesCache = cityCodes;
  nameStationsCache = nameStations;
  return { stations, cityStations, cityCodes, nameStations };
}

export async function stationsInCity(city) {
  const { cityStations } = await getDerivedStations();
  if (!(city in cityStations)) throw new Error(`未检索到城市：${city}`);
  return cityStations[city];
}

export async function cityCodes(cities) {
  const { cityCodes } = await getDerivedStations();
  const result = {};
  for (const city of cities.split('|')) result[city] = cityCodes[city] || { error: '未检索到城市' };
  return result;
}

export async function stationCodes(names) {
  const { nameStations } = await getDerivedStations();
  const result = {};
  for (let name of names.split('|')) {
    if (name.endsWith('站')) name = name.slice(0, -1);
    result[name] = nameStations[name] || { error: '未检索到车站' };
  }
  return result;
}

export async function stationByTelecode(code) {
  const stations = await getStations();
  if (!stations[code]) throw new Error(`未检索到车站 telecode：${code}`);
  return stations[code];
}

export async function parseStationCode(station) {
  const { stations, nameStations } = await getDerivedStations();
  if (/^[A-Z]+$/.test(station) && stations[station]) return station;
  let name = station.endsWith('站') ? station.slice(0, -1) : station;
  if (nameStations[name]) return nameStations[name].station_code;
  return null;
}

function parseTicketsData(rawData) {
  return rawData.map((item) => {
    const values = item.split('|');
    const entry = {};
    TICKET_DATA_KEYS.forEach((key, index) => entry[key] = values[index]);
    return entry;
  });
}

function extractDWFlags(flagStr = '') {
  const flags = flagStr.split('#');
  const result = [];
  if (flags[0] === '5') result.push(DW_FLAGS[0]);
  if (flags.length > 1 && flags[1] === '1') result.push(DW_FLAGS[1]);
  if (flags.length > 2) {
    if (flags[2]?.startsWith('Q')) result.push(DW_FLAGS[2]);
    else if (flags[2]?.startsWith('R')) result.push(DW_FLAGS[3]);
  }
  if (flags.length > 5 && flags[5] === 'D') result.push(DW_FLAGS[4]);
  if (flags.length > 6 && flags[6] !== 'z') result.push(DW_FLAGS[5]);
  if (flags.length > 7 && flags[7] !== 'z') result.push(DW_FLAGS[6]);
  return result;
}

function extractPrices(ypInfo = '', seatDiscountInfo = '', ticketData = {}) {
  const prices = [];
  const discounts = {};
  for (let i = 0; i < seatDiscountInfo.length / 5; i++) {
    const s = seatDiscountInfo.slice(i * 5, (i + 1) * 5);
    discounts[s[0]] = Number.parseInt(s.slice(1), 10);
  }
  for (let i = 0; i < ypInfo.length / 10; i++) {
    const s = ypInfo.slice(i * 10, (i + 1) * 10);
    let seatTypeCode;
    if (Number.parseInt(s.slice(6, 10), 10) >= 3000) seatTypeCode = 'W';
    else if (!Object.hasOwn(SEAT_TYPES, s[0])) seatTypeCode = 'H';
    else seatTypeCode = s[0];
    const seatType = SEAT_TYPES[seatTypeCode];
    prices.push({
      seat_name: seatType.name,
      short: seatType.short,
      seat_type_code: seatTypeCode,
      num: ticketData[`${seatType.short}_num`] || '',
      price: Number.parseInt(s.slice(1, 6), 10) / 10,
      discount: Object.hasOwn(discounts, seatTypeCode) ? discounts[seatTypeCode] : null,
    });
  }
  return prices;
}

function parseTicketsInfo(ticketsData, map) {
  return ticketsData.map((ticket) => {
    const startDate = parse(ticket.start_train_date, 'yyyyMMdd', new Date());
    const [sh, sm] = ticket.start_time.split(':').map(Number);
    startDate.setHours(sh, sm, 0, 0);
    const arriveDate = addMinutes(startDate, durationMinutes(ticket.lishi));
    return {
      train_no: ticket.train_no,
      start_date: format(startDate, 'yyyy-MM-dd'),
      arrive_date: format(arriveDate, 'yyyy-MM-dd'),
      start_train_code: ticket.station_train_code,
      start_time: ticket.start_time,
      arrive_time: ticket.arrive_time,
      lishi: ticket.lishi,
      from_station: map[ticket.from_station_telecode],
      to_station: map[ticket.to_station_telecode],
      from_station_telecode: ticket.from_station_telecode,
      to_station_telecode: ticket.to_station_telecode,
      prices: extractPrices(ticket.yp_info_new, ticket.seat_discount_info, ticket),
      dw_flag: extractDWFlags(ticket.dw_flag),
    };
  });
}

export function filterItems(items, { trainFilterFlags = '', earliestStartTime = 0, latestStartTime = 24, sortFlag = '', sortReverse = false, limitedNum = 0 } = {}) {
  let result = items;
  if (trainFilterFlags) {
    result = result.filter((item) => [...trainFilterFlags].some((flag) => TRAIN_FILTERS[flag]?.(item)));
  }
  result = result.filter((item) => {
    const hour = Number.parseInt(item.start_time.split(':')[0], 10);
    return hour >= earliestStartTime && hour < latestStartTime;
  });
  if (SORTERS[sortFlag]) {
    result = [...result].sort(SORTERS[sortFlag]);
    if (sortReverse) result.reverse();
  }
  return limitedNum ? result.slice(0, limitedNum) : result;
}

export async function queryTickets(options) {
  const date = normalizeDate(options.date);
  if (!checkDate(date)) throw new Error('查询日期不能早于今天');
  const from = await parseStationCode(options.fromStation);
  const to = await parseStationCode(options.toStation);
  if (!from || !to) throw new Error(`未检索到车站：from=${options.fromStation}, to=${options.toStation}`);
  const cookies = await getCookie();
  if (!Object.keys(cookies).length) throw new Error('获取 12306 Cookie 失败');
  const data = await request(`${API_BASE}/otn/leftTicket/query`, {
    'leftTicketDTO.train_date': date,
    'leftTicketDTO.from_station': from,
    'leftTicketDTO.to_station': to,
    purpose_codes: 'ADULT',
  }, { Cookie: formatCookies(cookies) });
  const tickets = parseTicketsInfo(parseTicketsData(data.data.result), data.data.map);
  return filterItems(tickets, options);
}

function extractLishi(text) {
  const match = String(text).match(/(?:(\d+)小时)?(\d+?)分钟/);
  if (!match) throw new Error(`无法解析历时：${text}`);
  return `${String(match[1] || '0').padStart(2, '0')}:${String(match[2]).padStart(2, '0')}`;
}

function parseInterlineTicketInfo(items) {
  return items.map((ticket) => {
    const startDate = parse(ticket.start_train_date, 'yyyyMMdd', new Date());
    const [sh, sm] = ticket.start_time.split(':').map(Number);
    startDate.setHours(sh, sm, 0, 0);
    const arriveDate = addMinutes(startDate, durationMinutes(ticket.lishi));
    return {
      train_no: ticket.train_no,
      start_train_code: ticket.station_train_code,
      start_date: format(startDate, 'yyyy-MM-dd'),
      arrive_date: format(arriveDate, 'yyyy-MM-dd'),
      start_time: ticket.start_time,
      arrive_time: ticket.arrive_time,
      lishi: ticket.lishi,
      from_station: ticket.from_station_name,
      to_station: ticket.to_station_name,
      from_station_telecode: ticket.from_station_telecode,
      to_station_telecode: ticket.to_station_telecode,
      prices: extractPrices(ticket.yp_info, ticket.seat_discount_info, ticket),
      dw_flag: extractDWFlags(ticket.dw_flag),
    };
  });
}

function parseInterlinesInfo(items) {
  return items.map((ticket) => {
    const ticketList = parseInterlineTicketInfo(ticket.fullList || []);
    return {
      lishi: extractLishi(ticket.all_lishi),
      start_time: ticket.start_time,
      start_date: ticket.train_date,
      middle_date: ticket.middle_date,
      arrive_date: ticket.arrive_date,
      arrive_time: ticket.arrive_time,
      from_station_code: ticket.from_station_code,
      from_station_name: ticket.from_station_name,
      middle_station_code: ticket.middle_station_code,
      middle_station_name: ticket.middle_station_name,
      end_station_code: ticket.end_station_code,
      end_station_name: ticket.end_station_name,
      start_train_code: ticketList[0]?.start_train_code || '',
      first_train_no: ticket.first_train_no,
      second_train_no: ticket.second_train_no,
      train_count: ticket.train_count,
      ticketList,
      same_station: ticket.same_station === '0',
      same_train: ticket.same_train === 'Y',
      wait_time: ticket.wait_time,
    };
  });
}

async function getLcQueryPath() {
  if (lcQueryPathCache) return lcQueryPathCache;
  const html = await request(LCQUERY_INIT_URL);
  const match = String(html).match(/var\s+lc_search_url\s*=\s*'(.+?)'/) || String(html).match(/lc_search_url\s*=\s*['\"](.+?)['\"]/);
  if (!match) throw new Error('未能获取 12306 中转查询接口路径');
  lcQueryPathCache = match[1];
  return lcQueryPathCache;
}

export async function queryInterline(options) {
  const date = normalizeDate(options.date);
  if (!checkDate(date)) throw new Error('查询日期不能早于今天');
  const from = await parseStationCode(options.fromStation);
  const to = await parseStationCode(options.toStation);
  const middle = options.middleStation ? await parseStationCode(options.middleStation) : '';
  if (!from || !to || (options.middleStation && !middle)) throw new Error(`未检索到车站：from=${options.fromStation}, to=${options.toStation}, middle=${options.middleStation || ''}`);
  const cookies = await getCookie();
  const queryUrl = `${API_BASE}${await getLcQueryPath()}`;
  const limit = options.limitedNum || 10;
  const params = {
    train_date: date,
    from_station_telecode: from,
    to_station_telecode: to,
    middle_station: middle || '',
    result_index: '0',
    can_query: 'Y',
    isShowWZ: options.showWZ ? 'Y' : 'N',
    purpose_codes: '00',
    channel: 'E',
  };
  let interlineData = [];
  while (interlineData.length < limit) {
    const data = await request(queryUrl, params, { Cookie: formatCookies(cookies) });
    if (typeof data.data === 'string') throw new Error(`未查到相关中转余票：${data.errorMsg || data.data}`);
    interlineData = interlineData.concat(data.data.middleList || []);
    if (data.data.can_query === 'N') break;
    params.result_index = String(data.data.result_index);
  }
  return filterItems(parseInterlinesInfo(interlineData), { ...options, limitedNum: limit });
}

function parseRouteStationsInfo(items) {
  return items.map((r, index) => ({
    ...(index === 0 ? { train_class_name: r.train_class_name, service_type: r.service_type, end_station_name: r.end_station_name } : {}),
    station_name: r.station_name,
    station_train_code: r.station_train_code,
    arrive_time: r.arrive_time,
    start_time: r.start_time,
    lishi: r.running_time,
    arrive_day_str: r.arrive_day_str,
  }));
}

export async function queryRoute(trainCode, departDate) {
  const date = normalizeDate(departDate);
  const search = await request(`${SEARCH_API_BASE}/search/v1/train/search`, { keyword: trainCode, date: date.replaceAll('-', '') });
  if (!search.data?.length) throw new Error(`未查询到车次：${trainCode}`);
  const train = search.data[0];
  const cookies = await getCookie();
  const data = await request(`${API_BASE}/otn/queryTrainInfo/query`, {
    'leftTicketDTO.train_no': train.train_no,
    'leftTicketDTO.train_date': date,
    rand_code: '',
  }, { Cookie: formatCookies(cookies) });
  if (!data.data?.data) throw new Error('获取列车经停信息失败');
  return parseRouteStationsInfo(data.data.data);
}

export function formatTicketStatus(num) {
  if (/^\d+$/.test(num)) return Number(num) === 0 ? '无票' : `剩余${num}张票`;
  switch (num) {
    case '有':
    case '充足': return '有票';
    case '无':
    case '--':
    case '': return '无票';
    case '候补': return '无票需候补';
    default: return `${num}票`;
  }
}

export function formatTicketsText(items) {
  if (!items.length) return '没有查询到相关车次信息';
  let out = '车次|出发站 -> 到达站|出发时间 -> 到达时间|历时\n';
  for (const t of items) {
    out += `${t.start_train_code} ${t.from_station}(telecode:${t.from_station_telecode}) -> ${t.to_station}(telecode:${t.to_station_telecode}) ${t.start_time} -> ${t.arrive_time} 历时：${t.lishi}`;
    for (const p of t.prices) out += `\n- ${p.seat_name}: ${formatTicketStatus(p.num)} ${p.price}元`;
    if (t.dw_flag?.length) out += `\n标签：${t.dw_flag.join('&')}`;
    out += '\n';
  }
  return out.trimEnd();
}

export function formatTicketsCsv(items) {
  if (!items.length) return '没有查询到相关车次信息';
  const rows = ['车次,出发站,到达站,出发时间,到达时间,历时,票价,特色标签'];
  for (const t of items) rows.push(`${t.start_train_code},${t.from_station}(telecode:${t.from_station_telecode}),${t.to_station}(telecode:${t.to_station_telecode}),${t.start_time},${t.arrive_time},${t.lishi},"${t.prices.map(p => `${p.seat_name}: ${formatTicketStatus(p.num)}${p.price}元`).join(';')}",${t.dw_flag?.join('&') || '/'}`);
  return rows.join('\n');
}

export function formatInterlinesText(items) {
  if (!items.length) return '没有查询到相关中转方案';
  let out = '出发时间 -> 到达时间 | 出发车站 -> 中转车站 -> 到达车站 | 换乘标志 | 换乘等待时间 | 总历时\n\n';
  for (const x of items) {
    out += `${x.start_date} ${x.start_time} -> ${x.arrive_date} ${x.arrive_time} | ${x.from_station_name} -> ${x.middle_station_name} -> ${x.end_station_name} | ${x.same_train ? '同车换乘' : x.same_station ? '同站换乘' : '换站换乘'} | ${x.wait_time} | ${x.lishi}\n`;
    out += formatTicketsText(x.ticketList).split('\n').map(line => `  ${line}`).join('\n') + '\n\n';
  }
  return out.trimEnd();
}

export function formatRouteText(items) {
  if (!items.length) return '没有经停信息';
  const first = items[0];
  let out = `${first.station_train_code}次列车（${first.train_class_name || ''} ${first.service_type === '0' ? '无空调' : '有空调'}）\n站序|车站|车次|到达时间|出发时间|历时(hh:mm)\n`;
  items.forEach((r, i) => out += `${i + 1}|${r.station_name}|${r.station_train_code}|${r.arrive_time}|${r.start_time}|${r.arrive_day_str} ${r.lishi}\n`);
  return out.trimEnd();
}

export function output(data, formatName, formatter) {
  if (formatName === 'json') return JSON.stringify(data, null, 2);
  if (formatName === 'csv') return formatTicketsCsv(data);
  return formatter(data);
}
