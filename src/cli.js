#!/usr/bin/env node
import { Command } from 'commander';
import {
  VERSION,
  currentDate,
  cityCodes,
  stationCodes,
  stationsInCity,
  stationByTelecode,
  queryTickets,
  queryInterline,
  queryRoute,
  formatTicketsText,
  formatTicketsCsv,
  formatInterlinesText,
  formatRouteText,
} from './core.js';

const program = new Command();

function collectCommonOptions(cmd) {
  return cmd
    .option('-f, --filter <flags>', '车次筛选：G/D/Z/T/K/O/F/S，可组合，例如 GD、GFS', '')
    .option('--g', '等同于 --filter G')
    .option('--from-hour <hour>', '最早出发小时 0-24', parseNumber, 0)
    .option('--to-hour <hour>', '最迟出发小时 0-24', parseNumber, 24)
    .option('--sort <field>', '排序：startTime/arriveTime/duration', '')
    .option('--reverse', '逆序排序', false)
    .option('-n, --limit <number>', '限制返回数量，0 表示不限', parseNumber, 0)
    .option('--json', '输出 JSON')
    .option('--csv', '输出 CSV（仅 tickets 支持）');
}

function parseNumber(value) {
  const n = Number(value);
  if (Number.isNaN(n)) throw new Error(`不是数字：${value}`);
  return n;
}

function commonOptions(opts) {
  const flags = opts.g ? mergeFlags(opts.filter, 'G') : opts.filter;
  return {
    trainFilterFlags: flags,
    earliestStartTime: opts.fromHour,
    latestStartTime: opts.toHour,
    sortFlag: opts.sort,
    sortReverse: Boolean(opts.reverse),
    limitedNum: opts.limit,
  };
}

function mergeFlags(a = '', b = '') {
  return [...new Set(`${a}${b}`.split(''))].join('');
}

function outputValue(value, opts, formatter) {
  if (opts.json) console.log(JSON.stringify(value, null, 2));
  else console.log(formatter(value));
}

async function run(fn) {
  try {
    await fn();
  } catch (error) {
    console.error(`Error: ${error.message || error}`);
    process.exitCode = 1;
  }
}

program
  .name('12306')
  .description('纯 CLI 的 12306 余票/车站/经停查询工具（无 MCP 依赖）')
  .version(VERSION);

program
  .command('date')
  .description('显示上海时区今天日期')
  .action(() => console.log(currentDate()));

program
  .command('stations <city>')
  .description('查询城市内所有火车站及 station_code')
  .option('--json', '输出 JSON')
  .action((city, opts) => run(async () => outputValue(await stationsInCity(city), opts, (rows) => rows.map(x => `${x.station_name}\t${x.station_code}`).join('\n'))));

program
  .command('city-code <cities>')
  .description('查询城市代表站 station_code，多个城市用 | 分隔')
  .option('--json', '输出 JSON')
  .action((cities, opts) => run(async () => outputValue(await cityCodes(cities), opts, (obj) => Object.entries(obj).map(([k,v]) => `${k}\t${v.station_name || v.error}\t${v.station_code || ''}`).join('\n'))));

program
  .command('station-code <names>')
  .alias('code')
  .description('查询具体车站 station_code，多个车站用 | 分隔')
  .option('--json', '输出 JSON')
  .action((names, opts) => run(async () => outputValue(await stationCodes(names), opts, (obj) => Object.entries(obj).map(([k,v]) => `${k}\t${v.station_name || v.error}\t${v.station_code || ''}`).join('\n'))));

program
  .command('telecode <code>')
  .description('通过 telecode 查询车站完整信息')
  .option('--json', '输出 JSON')
  .action((code, opts) => run(async () => outputValue(await stationByTelecode(code), opts, (x) => `${x.station_name}\t${x.station_code}\t${x.city}\t${x.station_pinyin}`)));

collectCommonOptions(
  program
    .command('tickets <fromStation> <toStation>')
    .description('查询直达余票')
    .requiredOption('-d, --date <date>', '日期：YYYY-MM-DD/YYYYMMDD/今天/明天/后天')
).action((fromStation, toStation, opts) => run(async () => {
  const data = await queryTickets({ fromStation, toStation, date: opts.date, ...commonOptions(opts) });
  if (opts.json) console.log(JSON.stringify(data, null, 2));
  else if (opts.csv) console.log(formatTicketsCsv(data));
  else console.log(formatTicketsText(data));
}));

collectCommonOptions(
  program
    .command('interline <fromStation> <toStation>')
    .description('查询中转余票')
    .requiredOption('-d, --date <date>', '日期：YYYY-MM-DD/YYYYMMDD/今天/明天/后天')
    .option('-m, --middle <station>', '中转站，可选')
    .option('--show-wz', '显示无座车', false)
).action((fromStation, toStation, opts) => run(async () => {
  const data = await queryInterline({
    fromStation,
    toStation,
    middleStation: opts.middle || '',
    showWZ: Boolean(opts.showWz),
    date: opts.date,
    ...commonOptions(opts),
    limitedNum: opts.limit || 10,
  });
  if (opts.json) console.log(JSON.stringify(data, null, 2));
  else console.log(formatInterlinesText(data));
}));

program
  .command('route <trainCode>')
  .description('查询指定车次经停站')
  .requiredOption('-d, --date <date>', '日期：YYYY-MM-DD/YYYYMMDD/今天/明天/后天')
  .option('--json', '输出 JSON')
  .action((trainCode, opts) => run(async () => {
    const data = await queryRoute(trainCode, opts.date);
    if (opts.json) console.log(JSON.stringify(data, null, 2));
    else console.log(formatRouteText(data));
  }));

program.parseAsync(process.argv);
