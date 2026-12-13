/**
 * 鋼鐵輪班智慧通 — 核心排班、農曆過年與台灣國定假日同步引擎
 *
 * 已完整對照驗證：
 * 1. 三班三輪 (EFG)：21 天循環（早班週 日休/一~六早 ➔ 夜班週 日一休/二~六夜 ➔ 中班週 日休/一~五中/六休）
 * 2. 四班三輪 (ABCD)：20 天循環（5夜 ➔ 2休 ➔ 5中 ➔ 1休 ➔ 5早 ➔ 2休）
 * 3. 常日班：週休二日 + 行政院人事行政總處國定假日/補假（含勞動節、小年夜、教師節、光復節、行憲紀念日）
 * 4. 未來國定假日自動同步：支援 jsDelivr / GitHub TaiwanCalendar CDN 自動更新 + 本機快取 + 內建農曆與法定補假推算引擎
 */

(function (global) {
  'use strict';

  const EPOCH_UTC = Date.UTC(2026, 0, 1); // 2026-01-01 (週四) 基準點
  const DAY_MS = 86400000;

  // 四班三輪 (ABCD) 20 天循環
  const ABCD_CYCLE = [
    '夜', '夜', '夜', '夜', '夜',
    '休', '休',
    '中', '中', '中', '中', '中',
    '休',
    '早', '早', '早', '早', '早',
    '休', '休'
  ];

  // 2026-01-01 各股於 20 天循環之起始索引
  const ABCD_OFFSETS = {
    A: 19, // 1/1 休, 1/2~1/6 夜
    B: 4,  // 1/1 夜, 1/2~1/3 休
    C: 9,  // 1/1~1/3 中, 1/4 休
    D: 14  // 1/1~1/4 早, 1/5~1/6 休
  };

  // 三班三輪 (EFG) 21 天循環（每段 7 天皆由週日開始：日 一 二 三 四 五 六）
  const EFG_CYCLE = [
    // 早班週 (0..6)
    '休', '早', '早', '早', '早', '早', '早',
    // 夜班週 (7..13)
    '休', '休', '夜', '夜', '夜', '夜', '夜',
    // 中班週 (14..20)
    '休', '中', '中', '中', '中', '中', '休'
  ];

  // 2026-01-01 (週四) 各股於 21 天循環之起始索引
  const EFG_OFFSETS = {
    E: 11, // 夜班週週四 (7 + 4)
    F: 18, // 中班週週四 (14 + 4)
    G: 4   // 早班週週四 (0 + 4)
  };

  const SHIFT_TIMES = {
    '早': '07:00 - 15:00',
    '中': '15:00 - 23:00',
    '夜': '23:00 - 07:00',
    '休': '輪休 / 放假',
    '常日': '08:00 - 17:00',
    '常休': '例休 / 國定假日'
  };

  const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

  const LUNAR_MONTH_NAMES = [
    '', '正月', '二月', '三月', '四月', '五月', '六月',
    '七月', '八月', '九月', '十月', '冬月', '臘月'
  ];

  const LUNAR_DAY_NAMES = [
    '', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
  ];

  /**
   * 內建已核對官方國定假日資料（2025 ~ 2027）
   * 格式: 'YYYY-MM-DD': { isHoliday: boolean, name: string, isNewYear?: boolean }
   */
  const BUILTIN_HOLIDAYS = {
    // === 2025 重要國定假日 ===
    '2025-01-01': { isHoliday: true, name: '元旦' },
    '2025-01-25': { isHoliday: true, name: '春節連假', isNewYear: true },
    '2025-01-26': { isHoliday: true, name: '春節連假', isNewYear: true },
    '2025-01-27': { isHoliday: true, name: '小年夜', isNewYear: true },
    '2025-01-28': { isHoliday: true, name: '除夕', isNewYear: true },
    '2025-01-29': { isHoliday: true, name: '初一', isNewYear: true },
    '2025-01-30': { isHoliday: true, name: '初二', isNewYear: true },
    '2025-01-31': { isHoliday: true, name: '初三', isNewYear: true },
    '2025-02-01': { isHoliday: true, name: '初四', isNewYear: true },
    '2025-02-02': { isHoliday: true, name: '初五', isNewYear: true },
    '2025-02-08': { isHoliday: false, name: '補班日' },
    '2025-02-28': { isHoliday: true, name: '228紀念日' },
    '2025-04-03': { isHoliday: true, name: '兒童補假' },
    '2025-04-04': { isHoliday: true, name: '兒童清明' },
    '2025-05-01': { isHoliday: true, name: '勞動節' },
    '2025-05-30': { isHoliday: true, name: '端午補假' },
    '2025-05-31': { isHoliday: true, name: '端午節' },
    '2025-09-28': { isHoliday: true, name: '教師節' },
    '2025-09-29': { isHoliday: true, name: '教師補假' },
    '2025-10-06': { isHoliday: true, name: '中秋節' },
    '2025-10-10': { isHoliday: true, name: '國慶日' },
    '2025-10-24': { isHoliday: true, name: '光復補假' },
    '2025-10-25': { isHoliday: true, name: '光復節' },
    '2025-12-25': { isHoliday: true, name: '行憲紀念' },

    // === 2026 完整核對（100% 對應使用者提供之 2026 常日輪班表） ===
    '2026-01-01': { isHoliday: true, name: '元旦' },
    '2026-02-15': { isHoliday: true, name: '小年夜', isNewYear: true },
    '2026-02-16': { isHoliday: true, name: '除夕', isNewYear: true },
    '2026-02-17': { isHoliday: true, name: '初一', isNewYear: true },
    '2026-02-18': { isHoliday: true, name: '初二', isNewYear: true },
    '2026-02-19': { isHoliday: true, name: '初三', isNewYear: true },
    '2026-02-20': { isHoliday: true, name: '初四補假', isNewYear: true },
    '2026-02-21': { isHoliday: true, name: '初五', isNewYear: true },
    '2026-02-27': { isHoliday: true, name: '228補假' },
    '2026-02-28': { isHoliday: true, name: '和平紀念' },
    '2026-04-03': { isHoliday: true, name: '兒童補假' },
    '2026-04-04': { isHoliday: true, name: '兒童節' },
    '2026-04-05': { isHoliday: true, name: '清明節' },
    '2026-04-06': { isHoliday: true, name: '清明補假' },
    '2026-05-01': { isHoliday: true, name: '勞動節' },
    '2026-06-19': { isHoliday: true, name: '端午節' },
    '2026-09-25': { isHoliday: true, name: '中秋節' },
    '2026-09-28': { isHoliday: true, name: '教師節' },
    '2026-10-09': { isHoliday: true, name: '國慶補假' },
    '2026-10-10': { isHoliday: true, name: '國慶日' },
    '2026-10-25': { isHoliday: true, name: '光復節' },
    '2026-10-26': { isHoliday: true, name: '光復補假' },
    '2026-12-25': { isHoliday: true, name: '行憲紀念' },

    // === 2027（民國116年行政院人事行政總處公告辦公日曆表） ===
    '2027-01-01': { isHoliday: true, name: '元旦' },
    '2027-02-04': { isHoliday: true, name: '小年夜', isNewYear: true },
    '2027-02-05': { isHoliday: true, name: '除夕', isNewYear: true },
    '2027-02-06': { isHoliday: true, name: '初一', isNewYear: true },
    '2027-02-07': { isHoliday: true, name: '初二', isNewYear: true },
    '2027-02-08': { isHoliday: true, name: '初三', isNewYear: true },
    '2027-02-09': { isHoliday: true, name: '初四補假', isNewYear: true },
    '2027-02-10': { isHoliday: true, name: '初五補假', isNewYear: true },
    '2027-02-28': { isHoliday: true, name: '和平紀念' },
    '2027-03-01': { isHoliday: true, name: '228補假' },
    '2027-04-04': { isHoliday: true, name: '兒童節' },
    '2027-04-05': { isHoliday: true, name: '清明節' },
    '2027-04-06': { isHoliday: true, name: '兒童補假' },
    '2027-04-30': { isHoliday: true, name: '勞動補假' },
    '2027-05-01': { isHoliday: true, name: '勞動節' },
    '2027-06-09': { isHoliday: true, name: '端午節' },
    '2027-09-15': { isHoliday: true, name: '中秋節' },
    '2027-09-28': { isHoliday: true, name: '教師節' },
    '2027-10-10': { isHoliday: true, name: '國慶日' },
    '2027-10-11': { isHoliday: true, name: '國慶補假' },
    '2027-10-25': { isHoliday: true, name: '光復節' },
    '2027-12-24': { isHoliday: true, name: '行憲補假' },
    '2027-12-25': { isHoliday: true, name: '行憲紀念' },
    '2027-12-31': { isHoliday: true, name: '元旦補假' }
  };

  const BUILTIN_YEARS = new Set([2025, 2026, 2027]);

  // 雲端同步與手動覆蓋快取
  const STORAGE_KEY_HOLIDAYS = 'workshift_synced_holidays_v2';
  const STORAGE_KEY_SYNC_META = 'workshift_sync_meta_v2';

  let syncedHolidaysMap = {}; // { 'YYYY-MM-DD': { isHoliday, name, isNewYear, source: 'cloud' } }
  let syncedYearsSet = new Set();
  let estimatedYearCache = {}; // { [year]: { 'YYYY-MM-DD': {...} } }

  function mod(n, m) {
    return ((n % m) + m) % m;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatDateKey(y, m, d) {
    return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return { y, m, d };
  }

  function addDays(y, m, d, delta) {
    const dt = new Date(Date.UTC(y, m - 1, d + delta));
    return {
      y: dt.getUTCFullYear(),
      m: dt.getUTCMonth() + 1,
      d: dt.getUTCDate()
    };
  }

  function getWeekday(y, m, d) {
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }

  function getDaysInMonth(y, m) {
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }

  // ===== 農曆換算引擎（利用原生 Intl Chinese Calendar + 台灣中央氣象署朔望月邊界校正） =====
  let lunarFormatter = null;
  try {
    lunarFormatter = new Intl.DateTimeFormat('en-u-ca-chinese', {
      timeZone: 'Asia/Taipei',
      month: 'numeric',
      day: 'numeric'
    });
  } catch (e) {
    lunarFormatter = null;
  }

  const lunarMemo = new Map();

  function getRawLunarMonthDay(y, m, d) {
    // 2027 正月初一合朔時間為 2027-02-06 23:56 (UTC+8)，校正 ICU 近似曆法 4 分鐘跨日誤差，與台灣中央氣象署及人事總處完全一致
    const utc = Date.UTC(y, m - 1, d);
    const cny2027Start = Date.UTC(2027, 1, 6); // 2027-02-06 正月初一
    const cny2027End = Date.UTC(2027, 2, 7);   // 2027-03-07 正月三十
    if (utc >= cny2027Start && utc <= cny2027End) {
      return {
        month: 1,
        day: Math.round((utc - cny2027Start) / DAY_MS) + 1,
        isLeap: false
      };
    }

    if (!lunarFormatter) return { month: 0, day: 0, isLeap: false };
    try {
      const dt = new Date(Date.UTC(y, m - 1, d, 4, 0, 0)); // 12:00 Asia/Taipei
      const parts = lunarFormatter.formatToParts(dt);
      let month = 0;
      let day = 0;
      let isLeap = false;
      for (const p of parts) {
        if (p.type === 'month') {
          isLeap = /bis|leap|閏/i.test(p.value);
          month = parseInt(p.value.replace(/[^\d]/g, ''), 10) || 0;
        } else if (p.type === 'day') {
          day = parseInt(p.value.replace(/[^\d]/g, ''), 10) || 0;
        }
      }
      return { month, day, isLeap };
    } catch (err) {
      return { month: 0, day: 0, isLeap: false };
    }
  }

  function getLunarInfo(y, m, d) {
    const key = formatDateKey(y, m, d);
    if (lunarMemo.has(key)) return lunarMemo.get(key);

    const raw = getRawLunarMonthDay(y, m, d);
    const month = raw.month;
    const day = raw.day;
    const isLeap = raw.isLeap;

    const monthText = month ? (isLeap ? '閏' : '') + (LUNAR_MONTH_NAMES[month] || `${month}月`) : '';
    const dayText = LUNAR_DAY_NAMES[day] || (day ? `${day}日` : '');

    // 判斷是否為除夕或小年夜（往後看 1~2 天是否為正月初一）
    let festival = '';
    let isNewYearPeriod = false;

    if (!isLeap && month === 1 && day >= 1 && day <= 5) {
      festival = dayText; // 初一 ~ 初五
      isNewYearPeriod = true;
    } else if (!isLeap && month === 1 && day === 15) {
      festival = '元宵';
    } else if (!isLeap && month === 5 && day === 5) {
      festival = '端午節';
    } else if (!isLeap && month === 8 && day === 15) {
      festival = '中秋節';
    } else if (month === 12 && day >= 27) {
      // 檢查明天或後天是否為農曆正月初一
      const next1 = addDays(y, m, d, 1);
      const next2 = addDays(y, m, d, 2);
      const l1 = getRawLunarMonthDay(next1.y, next1.m, next1.d);
      const l2 = getRawLunarMonthDay(next2.y, next2.m, next2.d);
      if (!l1.isLeap && l1.month === 1 && l1.day === 1) {
        festival = '除夕';
        isNewYearPeriod = true;
      } else if (!l2.isLeap && l2.month === 1 && l2.day === 1) {
        festival = '小年夜';
        isNewYearPeriod = true;
      }
    }

    const info = {
      month,
      day,
      isLeap,
      monthText,
      dayText,
      fullText: monthText && dayText ? `${monthText}${dayText}` : '',
      shortText: day === 1 ? monthText : dayText,
      festival,
      isNewYearPeriod
    };

    lunarMemo.set(key, info);
    return info;
  }

  // ===== 簡易 24 節氣近似計算（供月曆輔助顯示，如冬至、清明、立春） =====
  // 採用壽星萬年曆通式 (2000~2099)
  const SOLAR_TERMS = [
    { m: 1, c: 5.4055, name: '小寒' },
    { m: 1, c: 20.12, name: '大寒' },
    { m: 2, c: 3.87, name: '立春' },
    { m: 2, c: 18.73, name: '雨水' },
    { m: 3, c: 5.63, name: '驚蟄' },
    { m: 3, c: 20.646, name: '春分' },
    { m: 4, c: 4.81, name: '清明' },
    { m: 4, c: 20.1, name: '穀雨' },
    { m: 5, c: 5.52, name: '立夏' },
    { m: 5, c: 21.04, name: '小滿' },
    { m: 6, c: 5.678, name: '芒種' },
    { m: 6, c: 21.37, name: '夏至' },
    { m: 7, c: 7.108, name: '小暑' },
    { m: 7, c: 22.83, name: '大暑' },
    { m: 8, c: 7.5, name: '立秋' },
    { m: 8, c: 23.13, name: '處暑' },
    { m: 9, c: 7.646, name: '白露' },
    { m: 9, c: 23.042, name: '秋分' },
    { m: 10, c: 8.318, name: '寒露' },
    { m: 10, c: 23.438, name: '霜降' },
    { m: 11, c: 7.438, name: '立冬' },
    { m: 11, c: 22.36, name: '小雪' },
    { m: 12, c: 7.18, name: '大雪' },
    { m: 12, c: 21.94, name: '冬至' }
  ];

  const solarTermCache = {};
  function getSolarTerm(y, m, d) {
    if (y < 2000 || y > 2099) return '';
    if (!solarTermCache[y]) {
      const map = {};
      const yy = y - 2000;
      for (let i = 0; i < SOLAR_TERMS.length; i++) {
        const st = SOLAR_TERMS[i];
        const leapDays = i < 4 ? Math.floor((yy - 1) / 4) : Math.floor(yy / 4);
        const day = Math.floor(yy * 0.2422 + st.c) - Math.max(0, leapDays);
        map[formatDateKey(y, st.m, day)] = st.name;
      }
      solarTermCache[y] = map;
    }
    return solarTermCache[y][formatDateKey(y, m, d)] || '';
  }

  /**
   * 未來年份（例如 2028+ 尚未同步到人事總處 JSON 時）法定國定假日自動推算引擎
   * 依現行《紀念日及節日實施條例》「只補假、不補班」原則推算：
   * - 逢週六於前一上班日（週五）補假；逢週日於次一上班日（週一）補假
   * - 農曆春節（小年夜、除夕、初一~初三，共 5 日國定假日，遇週末順延補假）
   */
  function buildEstimatedHolidaysForYear(year) {
    if (estimatedYearCache[year]) return estimatedYearCache[year];
    const map = {};

    function markHoliday(y, m, d, name, isNewYear) {
      const key = formatDateKey(y, m, d);
      map[key] = {
        isHoliday: true,
        name,
        isNewYear: Boolean(isNewYear),
        estimated: true
      };
    }

    function addFixedWithComp(y, m, d, name, compName) {
      markHoliday(y, m, d, name, false);
      const wd = getWeekday(y, m, d);
      if (wd === 6) {
        const prev = addDays(y, m, d, -1);
        if (!map[formatDateKey(prev.y, prev.m, prev.d)]) {
          markHoliday(prev.y, prev.m, prev.d, compName || `${name}補假`, false);
        }
      } else if (wd === 0) {
        const next = addDays(y, m, d, 1);
        if (!map[formatDateKey(next.y, next.m, next.d)]) {
          markHoliday(next.y, next.m, next.d, compName || `${name}補假`, false);
        }
      }
    }

    // 固定國曆假日
    addFixedWithComp(year, 1, 1, '元旦', '元旦補假');
    addFixedWithComp(year, 2, 28, '和平紀念', '228補假');
    addFixedWithComp(year, 5, 1, '勞動節', '勞動補假');
    addFixedWithComp(year, 9, 28, '教師節', '教師補假');
    addFixedWithComp(year, 10, 10, '國慶日', '國慶補假');
    addFixedWithComp(year, 10, 25, '光復節', '光復補假');
    addFixedWithComp(year, 12, 25, '行憲紀念', '行憲補假');

    // 跨年：若隔年 1/1 為週六，12/31 週五補假
    if (getWeekday(year + 1, 1, 1) === 6) {
      markHoliday(year, 12, 31, '元旦補假', false);
    }

    // 兒童節 (4/4) 與 清明節 (4/4 或 4/5)
    const qingmingDay = getSolarTerm(year, 4, 4) === '清明' ? 4 : 5;
    if (qingmingDay === 4) {
      // 兒童清明同日 (4/4)
      markHoliday(year, 4, 4, '兒童清明', false);
      const wd = getWeekday(year, 4, 4);
      if (wd === 4) {
        markHoliday(year, 4, 3, '兒童補假', false);
      } else if (wd === 6) {
        markHoliday(year, 4, 3, '兒童補假', false);
        markHoliday(year, 4, 6, '清明補假', false);
      } else if (wd === 0) {
        markHoliday(year, 4, 3, '兒童補假', false);
        markHoliday(year, 4, 5, '清明補假', false);
      } else {
        const prev = addDays(year, 4, 4, -1);
        markHoliday(prev.y, prev.m, prev.d, '兒童補假', false);
      }
    } else {
      addFixedWithComp(year, 4, 4, '兒童節', '兒童補假');
      const qmWd = getWeekday(year, 4, 5);
      markHoliday(year, 4, 5, '清明節', false);
      if (qmWd === 6) {
        markHoliday(year, 4, 3, '清明補假', false);
      } else if (qmWd === 0) {
        markHoliday(year, 4, 6, '清明補假', false);
      } else if (getWeekday(year, 4, 4) === 0) {
        // 4/4(日)兒童節與 4/5(一)清明節重疊順延至 4/6(二)
        markHoliday(year, 4, 6, '兒童補假', false);
      }
    }

    // 掃描全年農曆節日：春節（小年夜、除夕、初一~初三）、端午、中秋
    let cnyStart = null;
    for (let m = 1; m <= 12; m++) {
      const dim = getDaysInMonth(year, m);
      for (let d = 1; d <= dim; d++) {
        const lunar = getLunarInfo(year, m, d);
        if (lunar.festival === '小年夜') {
          cnyStart = { y: year, m, d };
        } else if (lunar.festival === '端午節') {
          addFixedWithComp(year, m, d, '端午節', '端午補假');
        } else if (lunar.festival === '中秋節') {
          addFixedWithComp(year, m, d, '中秋節', '中秋補假');
        }
      }
    }

    if (cnyStart) {
      const labels = ['小年夜', '除夕', '初一', '初二', '初三'];
      let weekendOverlap = 0;
      for (let i = 0; i < 5; i++) {
        const cur = addDays(cnyStart.y, cnyStart.m, cnyStart.d, i);
        markHoliday(cur.y, cur.m, cur.d, labels[i], true);
        const wd = getWeekday(cur.y, cur.m, cur.d);
        if (wd === 0 || wd === 6) weekendOverlap++;
      }
      // 順延補假於初四、初五...（跳過週六日）
      let offset = 5;
      let remain = weekendOverlap;
      while (remain > 0 && offset < 12) {
        const cur = addDays(cnyStart.y, cnyStart.m, cnyStart.d, offset);
        const wd = getWeekday(cur.y, cur.m, cur.d);
        const lunar = getLunarInfo(cur.y, cur.m, cur.d);
        if (wd !== 0 && wd !== 6) {
          markHoliday(cur.y, cur.m, cur.d, `${lunar.dayText || '春節'}補假`, true);
          remain--;
        } else {
          markHoliday(cur.y, cur.m, cur.d, lunar.dayText || '春節', true);
        }
        offset++;
      }
    }

    estimatedYearCache[year] = map;
    return map;
  }

  // ===== 本機儲存載入與雲端同步 =====
  function loadSyncedHolidaysFromStorage() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY_HOLIDAYS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          syncedHolidaysMap = parsed.days || {};
          syncedYearsSet = new Set(parsed.years || []);
        }
      }
    } catch (e) {
      // ignore storage error
    }
  }

  function saveSyncedHolidaysToStorage(metaUpdate) {
    try {
      if (!global.localStorage) return;
      global.localStorage.setItem(
        STORAGE_KEY_HOLIDAYS,
        JSON.stringify({
          years: Array.from(syncedYearsSet),
          days: syncedHolidaysMap
        })
      );
      if (metaUpdate) {
        global.localStorage.setItem(STORAGE_KEY_SYNC_META, JSON.stringify(metaUpdate));
      }
    } catch (e) {
      // ignore
    }
  }

  function getSyncMeta() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY_SYNC_META);
      if (raw) return JSON.parse(raw);
    } catch (e) {
      // ignore
    }
    return {
      lastSyncAt: null,
      syncedYears: Array.from(new Set([...BUILTIN_YEARS, ...syncedYearsSet])).sort(),
      status: 'builtin'
    };
  }

  /**
   * 簡化並美化人事行政總處 JSON 的節日名稱，方便在手機月曆小格子清晰顯示
   */
  function normalizeHolidayDescription(desc, y, m, d, isHoliday) {
    const lunar = getLunarInfo(y, m, d);
    const dStr = (desc || '').trim();

    if (lunar.isNewYearPeriod) {
      if (dStr.includes('補假') && !lunar.festival.includes('補')) {
        return {
          shortName: lunar.dayText ? `${lunar.dayText}補假` : '春節補假',
          fullName: dStr || `${lunar.festival}（春節連假）`,
          isNewYear: true
        };
      }
      return {
        shortName: lunar.festival || '春節',
        fullName: dStr ? `${lunar.festival}（${dStr}）` : lunar.festival,
        isNewYear: true
      };
    }

    if (!dStr) {
      return { shortName: '', fullName: '', isNewYear: false };
    }

    let shortName = dStr
      .replace('中華民國開國紀念日', '元旦')
      .replace('開國紀念日', '元旦')
      .replace('和平紀念日', '和平紀念')
      .replace('兒童節及民族掃墓節', '兒童清明')
      .replace('民族掃墓節', '清明節')
      .replace('端午節', '端午節')
      .replace('中秋節', '中秋節')
      .replace('孔子誕辰紀念日', '教師節')
      .replace('教師節', '教師節')
      .replace('臺灣光復暨金門古寧頭大捷紀念日', '光復節')
      .replace('台灣光復節', '光復節')
      .replace('行憲紀念日', '行憲紀念')
      .replace('農曆除夕', '除夕')
      .replace('春節', lunar.dayText || '春節')
      .replace('調整放假', '彈性放假')
      .replace('補行上班', '補班日');

    if (shortName.includes('補假') && shortName.length > 4) {
      shortName = '補假';
    }
    if (shortName.length > 4) {
      shortName = shortName.slice(0, 4);
    }

    const isNY = /小年夜|除夕|春節|初一|初二|初三|初四|初五/.test(dStr) || lunar.isNewYearPeriod;
    return {
      shortName,
      fullName: dStr,
      isNewYear: isNY
    };
  }

  /**
   * 從開源台灣政府行事曆 CDN 同步指定年份清單（支援未來人事總處新公告年份自動覆蓋）
   */
  async function syncHolidaysFromCloud(targetYears) {
    const nowYear = new Date().getFullYear();
    const yearsToTry = targetYears || [nowYear - 1, nowYear, nowYear + 1, nowYear + 2];
    const updatedYears = [];
    const errors = [];

    for (const y of yearsToTry) {
      const urls = [
        `https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/${y}.json`,
        `https://raw.githubusercontent.com/ruyut/TaiwanCalendar/master/data/${y}.json`
      ];

      let data = null;
      for (const url of urls) {
        try {
          const resp = await fetch(url, { cache: 'no-cache' });
          if (resp.ok) {
            const json = await resp.json();
            if (Array.isArray(json) && json.length >= 360) {
              data = json;
              break;
            }
          }
        } catch (err) {
          // try backup URL
        }
      }

      if (data) {
        // 清除該年舊同步紀錄再寫入最新結果
        const prefix = `${y}-`;
        for (const k of Object.keys(syncedHolidaysMap)) {
          if (k.startsWith(prefix)) delete syncedHolidaysMap[k];
        }

        for (const item of data) {
          if (!item || !item.date || item.date.length !== 8) continue;
          const yy = Number(item.date.slice(0, 4));
          const mm = Number(item.date.slice(4, 6));
          const dd = Number(item.date.slice(6, 8));
          const key = formatDateKey(yy, mm, dd);
          const wd = getWeekday(yy, mm, dd);
          const isWeekend = wd === 0 || wd === 6;
          const desc = (item.description || '').trim();
          const isHol = Boolean(item.isHoliday);

          // 儲存平日放假、週末補班、或有節日說明的日子
          if (desc || (isHol && !isWeekend) || (!isHol && isWeekend)) {
            const norm = normalizeHolidayDescription(desc, yy, mm, dd, isHol);
            syncedHolidaysMap[key] = {
              isHoliday: isHol,
              name: norm.shortName || (isHol && !isWeekend ? '國定假日' : ''),
              fullName: norm.fullName || desc,
              isNewYear: norm.isNewYear
            };
          }
        }

        // 勞工常日班保障：5/1 勞動節固定放假
        const may1Key = formatDateKey(y, 5, 1);
        if (!syncedHolidaysMap[may1Key] || !syncedHolidaysMap[may1Key].isHoliday) {
          syncedHolidaysMap[may1Key] = {
            isHoliday: true,
            name: '勞動節',
            fullName: '五一勞動節',
            isNewYear: false
          };
        }

        syncedYearsSet.add(y);
        updatedYears.push(y);
      } else {
        errors.push(y);
      }
    }

    const meta = {
      lastSyncAt: new Date().toISOString(),
      syncedYears: Array.from(new Set([...BUILTIN_YEARS, ...syncedYearsSet])).sort(),
      updatedYears,
      pendingFutureYears: errors,
      status: updatedYears.length > 0 ? 'synced' : 'offline_or_latest'
    };

    if (updatedYears.length > 0) {
      saveSyncedHolidaysToStorage(meta);
    }

    return meta;
  }

  /**
   * 匯入使用者自訂 JSON 或 .ics 行事曆假日（支援企業內部特殊假日或未來手動匯入）
   */
  function importIcsHolidays(icsText) {
    if (!icsText || typeof icsText !== 'string') return 0;
    const events = icsText.split('BEGIN:VEVENT').slice(1);
    let count = 0;
    for (const ev of events) {
      const dtMatch = ev.match(/DTSTART(?:;[^:]*)?:(\d{4})(\d{2})(\d{2})/);
      const sumMatch = ev.match(/SUMMARY(?:;[^:]*)?:([^\r\n]+)/);
      if (!dtMatch || !sumMatch) continue;
      const y = Number(dtMatch[1]);
      const m = Number(dtMatch[2]);
      const d = Number(dtMatch[3]);
      const summary = sumMatch[1].trim();
      const isWorkday = /補班|上班/.test(summary);
      const norm = normalizeHolidayDescription(summary, y, m, d, !isWorkday);
      const key = formatDateKey(y, m, d);
      syncedHolidaysMap[key] = {
        isHoliday: !isWorkday,
        name: norm.shortName || summary.slice(0, 4),
        fullName: summary,
        isNewYear: norm.isNewYear
      };
      syncedYearsSet.add(y);
      count++;
    }
    if (count > 0) {
      saveSyncedHolidaysToStorage({
        lastSyncAt: new Date().toISOString(),
        syncedYears: Array.from(new Set([...BUILTIN_YEARS, ...syncedYearsSet])).sort(),
        status: 'ics_imported'
      });
    }
    return count;
  }

  /**
   * 取得單日完整班表、常日放假、農曆過年、四班三輪/三班三輪對照資訊
   */
  function getDayData(y, m, d, primaryGroup = 'E') {
    const key = formatDateKey(y, m, d);
    const utcMs = Date.UTC(y, m - 1, d);
    const diffDays = Math.round((utcMs - EPOCH_UTC) / DAY_MS);
    const weekday = getWeekday(y, m, d);
    const isWeekend = weekday === 0 || weekday === 6;

    // 1. 四班三輪 ABCD
    const abcd = {
      A: ABCD_CYCLE[mod(ABCD_OFFSETS.A + diffDays, 20)],
      B: ABCD_CYCLE[mod(ABCD_OFFSETS.B + diffDays, 20)],
      C: ABCD_CYCLE[mod(ABCD_OFFSETS.C + diffDays, 20)],
      D: ABCD_CYCLE[mod(ABCD_OFFSETS.D + diffDays, 20)]
    };

    // 反向索引：四班三輪中誰上早、誰上中、誰上夜、誰輪休
    const abcdByShift = { '早': '', '中': '', '夜': '', '休': '' };
    for (const g of ['A', 'B', 'C', 'D']) {
      abcdByShift[abcd[g]] = g;
    }

    // 2. 三班三輪 EFG
    const efg = {
      E: EFG_CYCLE[mod(EFG_OFFSETS.E + diffDays, 21)],
      F: EFG_CYCLE[mod(EFG_OFFSETS.F + diffDays, 21)],
      G: EFG_CYCLE[mod(EFG_OFFSETS.G + diffDays, 21)]
    };

    const efgByShift = { '早': '', '中': '', '夜': '', '休': [] };
    for (const g of ['E', 'F', 'G']) {
      if (efg[g] === '休') {
        efgByShift['休'].push(g);
      } else {
        efgByShift[efg[g]] = g;
      }
    }

    // 3. 農曆、節氣與國定假日判定（優先順序：雲端同步 > 內建核對表 > 未來法定推算）
    const lunar = getLunarInfo(y, m, d);
    const solarTerm = getSolarTerm(y, m, d);

    let holidayRecord = null;
    let holidaySource = 'official';

    if (syncedHolidaysMap[key]) {
      holidayRecord = syncedHolidaysMap[key];
      holidaySource = 'synced';
    } else if (BUILTIN_HOLIDAYS[key]) {
      holidayRecord = BUILTIN_HOLIDAYS[key];
      holidaySource = 'builtin';
    } else if (!syncedYearsSet.has(y) && !BUILTIN_YEARS.has(y)) {
      const estMap = buildEstimatedHolidaysForYear(y);
      if (estMap[key]) {
        holidayRecord = estMap[key];
        holidaySource = 'estimated';
      }
    }

    // 常日班是否放假？
    let regularIsOff = isWeekend;
    if (holidayRecord && typeof holidayRecord.isHoliday === 'boolean') {
      regularIsOff = holidayRecord.isHoliday;
    }

    const regularShift = regularIsOff ? '常休' : '常日';
    const isNationalHoliday = Boolean(holidayRecord && holidayRecord.isHoliday && holidayRecord.name);
    const isMakeUpWorkday = Boolean(holidayRecord && holidayRecord.isHoliday === false);
    const isNewYear = Boolean((holidayRecord && holidayRecord.isNewYear) || lunar.isNewYearPeriod);

    // 顯示在月曆格子上的節日 / 過年 / 節氣標籤
    let badgeText = '';
    let badgeType = ''; // 'newyear' | 'holiday' | 'workday' | 'solar' | 'lunar'

    if (isNewYear) {
      badgeText = (holidayRecord && holidayRecord.name) || lunar.festival || lunar.dayText;
      badgeType = 'newyear';
    } else if (isNationalHoliday) {
      badgeText = holidayRecord.name;
      badgeType = 'holiday';
    } else if (isMakeUpWorkday) {
      badgeText = holidayRecord.name || '補班日';
      badgeType = 'workday';
    } else if (lunar.festival) {
      badgeText = lunar.festival;
      badgeType = 'lunar';
    } else if (solarTerm) {
      badgeText = solarTerm;
      badgeType = 'solar';
    } else if (lunar.day === 1) {
      badgeText = lunar.monthText;
      badgeType = 'lunar';
    }

    // 4. 主要股別與「今天上班遇到哪一股」及前後交接班計算
    const isEFGAll = primaryGroup === 'EFG_ALL';
    const isABCDAll = primaryGroup === 'ABCD_ALL';
    const isMultiGroup = isEFGAll || isABCDAll;
    const isEFGPrimary = ['E', 'F', 'G'].includes(primaryGroup);
    const isABCDPrimary = ['A', 'B', 'C', 'D'].includes(primaryGroup);

    let myShift = '';
    let meetGroup = ''; // 同班遇到的股別
    let prevHandoverGroup = ''; // 接誰的班
    let nextHandoverGroup = ''; // 交班給誰

    if (isEFGPrimary) {
      myShift = efg[primaryGroup];
      if (myShift !== '休') {
        meetGroup = abcdByShift[myShift] || '';
      }
    } else if (isABCDPrimary) {
      myShift = abcd[primaryGroup];
      if (myShift !== '休') {
        meetGroup = efgByShift[myShift] || '';
      }
    } else if (isMultiGroup) {
      myShift = '各股';
      meetGroup = '';
    } else {
      // 常日班為主要股別
      myShift = regularShift;
      meetGroup = abcdByShift['早'] || '';
    }

    // 計算交接班（早班：接前一日夜班、交今日中班；中班：接今日早班、交今日夜班；夜班：接今日中班、交隔日早班）
    if (myShift === '早') {
      const prev = addDays(y, m, d, -1);
      const prevAbcdNight = getQuickABCDByShift(prev.y, prev.m, prev.d)['夜'];
      prevHandoverGroup = `${prevAbcdNight}夜 (昨夜)`;
      nextHandoverGroup = `${abcdByShift['中']}中`;
    } else if (myShift === '中') {
      prevHandoverGroup = `${abcdByShift['早']}早`;
      nextHandoverGroup = `${abcdByShift['夜']}夜`;
    } else if (myShift === '夜') {
      const next = addDays(y, m, d, 1);
      const nextAbcdMorning = getQuickABCDByShift(next.y, next.m, next.d)['早'];
      prevHandoverGroup = `${abcdByShift['中']}中`;
      nextHandoverGroup = `${nextAbcdMorning}早 (明早)`;
    }

    // 5. 依使用者設定產生月曆格內對照列（順序固定：夜 ➔ 早 ➔ 中 ➔ 休）
    const efgRestStr = efgByShift['休'].join('');
    // 三班在前、四班在後 (如 12/9: G夜A, F早D, E中C, 休B)
    const efgFirstRows = [
      { left: efgByShift['夜'], shift: '夜', right: abcdByShift['夜'] },
      { left: efgByShift['早'], shift: '早', right: abcdByShift['早'] },
      { left: efgByShift['中'], shift: '中', right: abcdByShift['中'] },
      { left: efgRestStr, shift: '休', right: abcdByShift['休'] }
    ].map((r) => ({ ...r, text: `${r.left}${r.shift}${r.right}` }));

    // 四班在前、三班在後 (如 12/9: A夜G, D早F, C中E, B休)
    const abcdFirstRows = [
      { left: abcdByShift['夜'], shift: '夜', right: efgByShift['夜'] },
      { left: abcdByShift['早'], shift: '早', right: efgByShift['早'] },
      { left: abcdByShift['中'], shift: '中', right: efgByShift['中'] },
      { left: abcdByShift['休'], shift: '休', right: efgRestStr }
    ].map((r) => ({ ...r, text: `${r.left}${r.shift}${r.right}` }));

    let displayRows = [];
    if (isEFGAll) {
      displayRows = efgFirstRows;
    } else if (isABCDAll) {
      displayRows = abcdFirstRows;
    } else if (isEFGPrimary || isABCDPrimary) {
      // 只選單一個股：日期下只顯示該個股會遇到誰（如 E中C、D早F；輪休則為 E休、B休）
      const rightPart = myShift === '休' ? '' : (meetGroup || '');
      displayRows = [
        {
          left: primaryGroup,
          shift: myShift,
          right: rightPart,
          text: `${primaryGroup}${myShift}${rightPart}`
        }
      ];
    } else {
      // 常日班
      displayRows = [
        { left: '', shift: regularShift, right: '', text: regularShift }
      ];
    }

    return {
      key,
      year: y,
      month: m,
      day: d,
      weekday,
      weekdayName: WEEKDAY_NAMES[weekday],
      isWeekend,
      abcd,
      abcdByShift,
      efg,
      efgByShift,
      regularIsOff,
      regularShift,
      isNationalHoliday,
      isMakeUpWorkday,
      isNewYear,
      holidayName: (holidayRecord && (holidayRecord.fullName || holidayRecord.name)) || '',
      holidaySource,
      lunar,
      solarTerm,
      badgeText,
      badgeType,
      primaryGroup,
      isMultiGroup,
      myShift,
      myShiftTime: SHIFT_TIMES[myShift] || '',
      meetGroup,
      prevHandoverGroup,
      nextHandoverGroup,
      efgFirstRows,
      abcdFirstRows,
      displayRows
    };
  }

  function getQuickABCDByShift(y, m, d) {
    const diffDays = Math.round((Date.UTC(y, m - 1, d) - EPOCH_UTC) / DAY_MS);
    const res = {};
    for (const g of ['A', 'B', 'C', 'D']) {
      res[ABCD_CYCLE[mod(ABCD_OFFSETS[g] + diffDays, 20)]] = g;
    }
    return res;
  }

  /**
   * 取得指定月份完整矩陣（固定以週日為每週第一天，回傳當月所有天數與前後補齊格）
   */
  function getMonthGrid(y, m, primaryGroup = 'E') {
    const daysInMonth = getDaysInMonth(y, m);
    const firstWeekday = getWeekday(y, m, 1);
    const cells = [];

    // 前一個月補位（空白或淡化）
    for (let i = 0; i < firstWeekday; i++) {
      const prev = addDays(y, m, 1, -(firstWeekday - i));
      cells.push({
        inCurrentMonth: false,
        data: getDayData(prev.y, prev.m, prev.d, primaryGroup)
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        inCurrentMonth: true,
        data: getDayData(y, m, d, primaryGroup)
      });
    }

    const trailing = (7 - (cells.length % 7)) % 7;
    for (let i = 1; i <= trailing; i++) {
      const next = addDays(y, m, daysInMonth, i);
      cells.push({
        inCurrentMonth: false,
        data: getDayData(next.y, next.m, next.d, primaryGroup)
      });
    }

    return {
      year: y,
      month: m,
      daysInMonth,
      firstWeekday,
      weeksCount: cells.length / 7,
      cells
    };
  }

  /**
   * 尋找距離指定日期最近的下一次（或當下正在進行中的）農曆過年（除夕與春節連假區間）
   */
  function getUpcomingLunarNewYear(fromY, fromM, fromD) {
    const startUtc = Date.UTC(fromY, fromM - 1, fromD);
    // 往後搜尋最多 420 天找出小年夜/除夕/初一與常日春節連假範圍
    let eveDate = null;
    let day1Date = null;

    for (let offset = -5; offset <= 410; offset++) {
      const cur = addDays(fromY, fromM, fromD, offset);
      const info = getDayData(cur.y, cur.m, cur.d, 'E');
      if (info.lunar.festival === '除夕') {
        const curUtc = Date.UTC(cur.y, cur.m - 1, cur.d);
        // 若今天還在初五以內（offset >= -5），顯示當次過年；否則找下一次除夕
        if (curUtc >= startUtc - 5 * DAY_MS) {
          eveDate = cur;
          day1Date = addDays(cur.y, cur.m, cur.d, 1);
          break;
        }
      }
    }

    if (!eveDate) return null;

    // 向前後展開找出常日班春節連續放假起訖日
    let holStart = eveDate;
    for (let back = 1; back <= 5; back++) {
      const p = addDays(eveDate.y, eveDate.m, eveDate.d, -back);
      const pd = getDayData(p.y, p.m, p.d, 'E');
      if (pd.regularIsOff) {
        holStart = p;
      } else {
        break;
      }
    }

    let holEnd = day1Date;
    for (let fwd = 0; fwd <= 10; fwd++) {
      const n = addDays(eveDate.y, eveDate.m, eveDate.d, fwd);
      const nd = getDayData(n.y, n.m, n.d, 'E');
      if (nd.regularIsOff) {
        holEnd = n;
      } else {
        break;
      }
    }

    const eveUtc = Date.UTC(eveDate.y, eveDate.m - 1, eveDate.d);
    const holEndUtc = Date.UTC(holEnd.y, holEnd.m - 1, holEnd.d);
    const daysUntilEve = Math.round((eveUtc - startUtc) / DAY_MS);
    const totalOffDays = Math.round((holEndUtc - Date.UTC(holStart.y, holStart.m - 1, holStart.d)) / DAY_MS) + 1;

    return {
      year: day1Date.y,
      eve: eveDate,
      day1: day1Date,
      holidayStart: holStart,
      holidayEnd: holEnd,
      totalOffDays,
      daysUntilEve,
      isOngoing: startUtc >= Date.UTC(holStart.y, holStart.m - 1, holStart.d) && startUtc <= holEndUtc
    };
  }

  /**
   * 查詢引擎：支援關鍵字（過年、春節、中秋、元旦...）、指定股別同班篩選、常日放假篩選
   */
  function querySchedule({
    year,
    month, // optional: null = 整年查詢
    primaryGroup = 'E',
    myShiftFilter = 'ALL', // 'ALL' | '早' | '中' | '夜' | '休'
    meetGroupFilter = 'ALL', // 'ALL' | 'A' | 'B' | 'C' | 'D'
    holidayFilter = 'ALL', // 'ALL' | 'NATIONAL' | 'NEWYEAR' | 'REGULAR_OFF' | 'REGULAR_WORK'
    keyword = ''
  }) {
    const results = [];
    const kw = (keyword || '').trim().toLowerCase();
    const startM = month ? month : 1;
    const endM = month ? month : 12;

    for (let m = startM; m <= endM; m++) {
      const dim = getDaysInMonth(year, m);
      for (let d = 1; d <= dim; d++) {
        const day = getDayData(year, m, d, primaryGroup);

        if (day.isMultiGroup) {
          if (myShiftFilter !== 'ALL' && meetGroupFilter !== 'ALL') {
            const hit = day.displayRows.some(
              (r) => r.shift === myShiftFilter && (r.left.includes(meetGroupFilter) || r.right.includes(meetGroupFilter))
            );
            if (!hit) continue;
          } else if (meetGroupFilter !== 'ALL') {
            const hit = day.displayRows.some(
              (r) => r.shift !== '休' && (r.left.includes(meetGroupFilter) || r.right.includes(meetGroupFilter))
            );
            if (!hit) continue;
          }
        } else {
          if (myShiftFilter !== 'ALL' && day.myShift !== myShiftFilter) continue;
          if (meetGroupFilter !== 'ALL' && day.meetGroup !== meetGroupFilter) continue;
        }

        if (holidayFilter === 'NATIONAL' && !day.isNationalHoliday && !day.isNewYear) continue;
        if (holidayFilter === 'NEWYEAR' && !day.isNewYear) continue;
        if (holidayFilter === 'REGULAR_OFF' && !day.regularIsOff) continue;
        if (holidayFilter === 'REGULAR_WORK' && day.regularIsOff) continue;

        if (kw) {
          const searchable = [
            day.key,
            `${day.month}/${day.day}`,
            `${day.month}月${day.day}日`,
            `週${day.weekdayName}`,
            `星期${day.weekdayName}`,
            day.badgeText,
            day.holidayName,
            day.lunar.fullText,
            day.lunar.festival,
            day.solarTerm,
            day.isNewYear ? '過年 春節 農曆年 連假' : '',
            day.isNationalHoliday ? '國定假日 放假' : '',
            day.displayRows.map((r) => r.text).join(' '),
            day.efgFirstRows.map((r) => r.text).join(' '),
            day.abcdFirstRows.map((r) => r.text).join(' '),
            day.meetGroup ? `遇${day.meetGroup} ${day.meetGroup}股` : ''
          ].join(' ').toLowerCase();

          if (!searchable.includes(kw)) continue;
        }

        results.push(day);
      }
    }

    return results;
  }

  /**
   * 產生 iPhone 行事曆 (.ics) 檔案內容（選配功能：匯入 iOS 內建行事曆）
   */
  function generateICS(year, primaryGroup = 'E') {
    const titleLabel = primaryGroup === 'EFG_ALL'
      ? '三班三輪(各股)'
      : (primaryGroup === 'ABCD_ALL' ? '四班三輪(各股)' : `${primaryGroup}股`);
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//SteelWorkshift//TW',
      'CALSCALE:GREGORIAN',
      `X-WR-CALNAME:${year}年 ${titleLabel}輪班對照表`
    ];

    for (let m = 1; m <= 12; m++) {
      const dim = getDaysInMonth(year, m);
      for (let d = 1; d <= dim; d++) {
        const info = getDayData(year, m, d, primaryGroup);
        const dtStart = `${year}${pad2(m)}${pad2(d)}`;
        const next = addDays(year, m, d, 1);
        const dtEnd = `${next.y}${pad2(next.m)}${pad2(next.d)}`;

        const rowSummary = info.displayRows.map((r) => r.text).join(' ');
        const regText = info.regularIsOff ? '常休' : '常日';
        const holText = info.badgeText ? ` [${info.badgeText}]` : '';
        const summary = `${rowSummary}｜${regText}${holText}`;
        const desc = [
          `主要股別：${info.primaryGroup}股 ${info.myShift} (${info.myShiftTime})`,
          info.meetGroup ? `同班四班三輪：${info.meetGroup}股 (${info.meetGroup}${info.myShift})` : '今日您輪休',
          `四班三輪當日：早${info.abcdByShift['早']} / 中${info.abcdByShift['中']} / 夜${info.abcdByShift['夜']} / 休${info.abcdByShift['休']}`,
          `三班三輪當日：E${info.efg.E} / F${info.efg.F} / G${info.efg.G}`,
          `常日班：${info.regularIsOff ? '放假' : '上班'}${info.holidayName ? ' (' + info.holidayName + ')' : ''}`,
          `農曆：${info.lunar.fullText}`
        ].join('\\n');

        lines.push(
          'BEGIN:VEVENT',
          `UID:workshift-${primaryGroup}-${dtStart}@local`,
          `DTSTART;VALUE=DATE:${dtStart}`,
          `DTEND;VALUE=DATE:${dtEnd}`,
          `SUMMARY:${summary}`,
          `DESCRIPTION:${desc}`,
          'END:VEVENT'
        );
      }
    }

    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  // 初始化載入本機已同步之假日快取
  loadSyncedHolidaysFromStorage();

  global.ShiftEngine = {
    SHIFT_TIMES,
    WEEKDAY_NAMES,
    formatDateKey,
    parseDateKey,
    addDays,
    getDaysInMonth,
    getLunarInfo,
    getDayData,
    getMonthGrid,
    getUpcomingLunarNewYear,
    querySchedule,
    syncHolidaysFromCloud,
    getSyncMeta,
    importIcsHolidays,
    generateICS
  };
})(typeof window !== 'undefined' ? window : globalThis);
