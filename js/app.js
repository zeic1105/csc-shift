/**
 * 輪班對照通 PWA — 主應用邏輯
 * 負責：主要股別記憶、單月行事曆渲染、滑動換月、今日與過年看板、多維度查詢、國定假日自動同步與 iOS 小工具產生
 */

(function () {
  'use strict';

  const STORAGE_KEY_GROUP = 'workshift_primary_group_v1';

  const now = new Date();
  const todayObj = {
    y: now.getFullYear(),
    m: now.getMonth() + 1,
    d: now.getDate(),
    key: ShiftEngine.formatDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate())
  };

  const state = {
    primaryGroup: (window.__INITIAL_GROUP__ || localStorage.getItem(STORAGE_KEY_GROUP) || 'E'),
    viewYear: todayObj.y,
    viewMonth: todayObj.m,
    pickerYear: todayObj.y,
    selectedDateKey: todayObj.key,
    upcomingCNY: null
  };

  // DOM 參照
  const el = {
    currentGroupBadge: document.getElementById('currentGroupBadge'),
    todayDateText: document.getElementById('todayDateText'),
    todayShiftSummary: document.getElementById('todayShiftSummary'),
    todaySummaryCard: document.getElementById('todaySummaryCard'),
    cnyCountdownBar: document.getElementById('cnyCountdownBar'),
    cnyBannerText: document.getElementById('cnyBannerText'),
    currentYearMonthText: document.getElementById('currentYearMonthText'),
    monthHolidaySourceTag: document.getElementById('monthHolidaySourceTag'),
    calendarSwipeArea: document.getElementById('calendarSwipeArea'),
    calendarGrid: document.getElementById('calendarGrid'),
    selectedDayBar: document.getElementById('selectedDayBar'),
    syncDot: document.getElementById('syncDot'),

    // Buttons
    btnGroupPicker: document.getElementById('btnGroupPicker'),
    btnPrevMonth: document.getElementById('btnPrevMonth'),
    btnNextMonth: document.getElementById('btnNextMonth'),
    btnJumpToday: document.getElementById('btnJumpToday'),
    btnMonthYearPicker: document.getElementById('btnMonthYearPicker'),
    btnOpenSearch: document.getElementById('btnOpenSearch'),
    btnOpenSync: document.getElementById('btnOpenSync'),
    btnOpenWidget: document.getElementById('btnOpenWidget'),

    // Modals
    modalGroup: document.getElementById('modalGroup'),
    modalMonthPicker: document.getElementById('modalMonthPicker'),
    modalDayDetail: document.getElementById('modalDayDetail'),
    modalSearch: document.getElementById('modalSearch'),
    modalSync: document.getElementById('modalSync'),
    modalWidget: document.getElementById('modalWidget'),

    // Month Picker
    pickerYearDisplay: document.getElementById('pickerYearDisplay'),
    pickerMonthGrid: document.getElementById('pickerMonthGrid'),
    btnPickerPrevYear: document.getElementById('btnPickerPrevYear'),
    btnPickerNextYear: document.getElementById('btnPickerNextYear'),
    btnJump2026CNY: document.getElementById('btnJump2026CNY'),
    btnJump2027CNY: document.getElementById('btnJump2027CNY'),
    btnJump2028CNY: document.getElementById('btnJump2028CNY'),

    // Detail Modal
    detailModalTitle: document.getElementById('detailModalTitle'),
    detailModalBody: document.getElementById('detailModalBody'),

    // Search Modal
    inputDirectDate: document.getElementById('inputDirectDate'),
    btnGoDirectDate: document.getElementById('btnGoDirectDate'),
    searchYearSelect: document.getElementById('searchYearSelect'),
    searchMonthSelect: document.getElementById('searchMonthSelect'),
    searchMyShift: document.getElementById('searchMyShift'),
    searchMeetGroup: document.getElementById('searchMeetGroup'),
    searchHolidayType: document.getElementById('searchHolidayType'),
    searchKeyword: document.getElementById('searchKeyword'),
    searchResultCount: document.getElementById('searchResultCount'),
    searchResultsList: document.getElementById('searchResultsList'),

    // Sync Modal
    syncCoveredYears: document.getElementById('syncCoveredYears'),
    syncLastTime: document.getElementById('syncLastTime'),
    btnTriggerSyncNow: document.getElementById('btnTriggerSyncNow'),
    syncFeedbackMsg: document.getElementById('syncFeedbackMsg'),
    inputImportIcs: document.getElementById('inputImportIcs'),
    btnExportIcs: document.getElementById('btnExportIcs'),

    // Widget Modal
    widgetGuideGroupName: document.getElementById('widgetGuideGroupName'),
    btnCopyWidgetCode: document.getElementById('btnCopyWidgetCode'),
    btnDownloadWidgetJs: document.getElementById('btnDownloadWidgetJs'),
    widgetCopyMsg: document.getElementById('widgetCopyMsg')
  };

  function getShiftColorClass(shift) {
    if (shift === '早') return 'shift-bg-morning';
    if (shift === '中') return 'shift-bg-afternoon';
    if (shift === '夜') return 'shift-bg-night';
    if (shift === '休' || shift === '常休') return 'shift-bg-off';
    return 'shift-bg-regwork';
  }

  function formatGroupDisplayName(g) {
    if (g === 'EFG_ALL') return '三班三輪(各股)';
    if (g === 'ABCD_ALL') return '四班三輪(各股)';
    if (g === '常日') return '常日班';
    return `${g} 股`;
  }

  function renderInlinePairBadge(r) {
    if (!r.left && !r.right) {
      return `<span class="mini-pill ${getShiftColorClass(r.shift)}">${r.shift}</span>`;
    }
    const leftBadge = r.left
      ? `<strong class="grp-${r.left.length > 1 ? 'MULTI' : r.left}" style="padding:1px 4px;border-radius:4px;font-weight:900;margin-right:1px;">${r.left}</strong>`
      : '';
    return `<span class="mini-pill ${getShiftColorClass(r.shift)}" style="display:inline-flex;align-items:center;gap:1px;padding:2px 6px;">${leftBadge}<span>${r.shift}</span><span style="font-weight:600;opacity:0.9;">${r.right || ''}</span></span>`;
  }

  // ===== 頂部今日即時看板與農曆過年倒數 =====
  function renderTopDashboard() {
    el.currentGroupBadge.textContent = formatGroupDisplayName(state.primaryGroup);
    if (el.widgetGuideGroupName) {
      el.widgetGuideGroupName.textContent = formatGroupDisplayName(state.primaryGroup);
    }

    const legendHint = document.getElementById('legendOrderHint');
    if (legendHint) {
      if (state.primaryGroup === 'EFG_ALL') {
        legendHint.textContent = '三班(粗彩)在前·四班在後';
      } else if (state.primaryGroup === 'ABCD_ALL') {
        legendHint.textContent = '四班(粗彩)在前·三班在後';
      } else if (['E', 'F', 'G'].includes(state.primaryGroup)) {
        legendHint.textContent = `${state.primaryGroup}股(粗彩)在前·遇四班在後`;
      } else if (['A', 'B', 'C', 'D'].includes(state.primaryGroup)) {
        legendHint.textContent = `${state.primaryGroup}股(粗彩)在前·遇三班在後`;
      } else {
        legendHint.textContent = '常日班放假對照';
      }
    }

    const todayData = ShiftEngine.getDayData(todayObj.y, todayObj.m, todayObj.d, state.primaryGroup);
    const holSuffix = todayData.badgeText && (todayData.isNationalHoliday || todayData.isNewYear)
      ? ` · ${todayData.badgeText}`
      : '';
    el.todayDateText.textContent = `${todayObj.m}/${todayObj.d} (週${todayData.weekdayName})${holSuffix}`;

    const pairsHtml = todayData.displayRows
      .filter((r) => todayData.isMultiGroup ? r.shift !== '休' : true)
      .map((r) => renderInlinePairBadge(r))
      .join('');

    const regHtml = todayData.regularIsOff
      ? `<span class="mini-pill mini-pill-reg-off">常日放假</span>`
      : `<span class="mini-pill mini-pill-reg-work">常日上班</span>`;

    el.todayShiftSummary.innerHTML = `${pairsHtml}${regHtml}`;

    // 過年年份紀錄（供查詢彈窗預設年份用）＋ 若頁首仍有過年倒數元素則同步更新
    state.upcomingCNY = ShiftEngine.getUpcomingLunarNewYear(todayObj.y, todayObj.m, todayObj.d);
    if (el.cnyBannerText && state.upcomingCNY) {
      const c = state.upcomingCNY;
      const rangeStr = `${c.holidayStart.m}/${c.holidayStart.d}~${c.holidayEnd.m}/${c.holidayEnd.d}`;
      if (c.isOngoing) {
        el.cnyBannerText.textContent = `新春過年期間！常日連休 ${rangeStr} (${c.totalOffDays}天)`;
      } else if (c.daysUntilEve === 0) {
        el.cnyBannerText.textContent = `今天是除夕！常日春節連休 ${rangeStr} (${c.totalOffDays}天)`;
      } else {
        el.cnyBannerText.textContent = `${c.year}過年：${c.eve.m}/${c.eve.d}除夕 (倒數${c.daysUntilEve}天) · 常休 ${rangeStr}`;
      }
    }
  }

  // ===== 渲染單月行事曆 =====
  function renderMonthCalendar() {
    el.currentYearMonthText.textContent = `${state.viewYear} 年 ${state.viewMonth} 月`;

    const grid = ShiftEngine.getMonthGrid(state.viewYear, state.viewMonth, state.primaryGroup);

    // 檢查當月假日資料來源（已核對/已同步 vs 未來法定預估）
    const sampleJan1 = ShiftEngine.getDayData(state.viewYear, 1, 1, state.primaryGroup);
    if (sampleJan1.holidaySource === 'estimated') {
      el.monthHolidaySourceTag.textContent = '法定推算(待公告覆蓋)';
      el.monthHolidaySourceTag.classList.add('estimated');
    } else {
      el.monthHolidaySourceTag.textContent = sampleJan1.holidaySource === 'synced' ? '雲端已同步' : '官方假日已核對';
      el.monthHolidaySourceTag.classList.remove('estimated');
    }

    const isMultiMode = state.primaryGroup === 'EFG_ALL' || state.primaryGroup === 'ABCD_ALL';
    const htmlParts = [];

    for (const cell of grid.cells) {
      const d = cell.data;
      const classes = ['day-cell'];
      if (!isMultiMode) classes.push('mode-single');
      if (!cell.inCurrentMonth) classes.push('other-month');
      if (d.key === todayObj.key) classes.push('is-today');
      if (d.key === state.selectedDateKey) classes.push('is-selected');
      if (d.isNewYear) classes.push('is-newyear-bg');
      else if (d.regularIsOff) classes.push('is-holiday-bg');

      // 1. 頂列：日期數字 + 常日放假/上班標示
      const dateColorClass = d.regularIsOff ? 'text-holiday' : '';
      let regTagHtml = '';
      if (d.isNationalHoliday || d.isNewYear) {
        regTagHtml = `<span class="reg-tag reg-tag-holiday">常休</span>`;
      } else if (d.regularIsOff) {
        regTagHtml = `<span class="reg-tag reg-tag-off">常休</span>`;
      } else if (d.isMakeUpWorkday) {
        regTagHtml = `<span class="reg-tag reg-tag-holiday">補班</span>`;
      } else {
        regTagHtml = `<span class="reg-tag reg-tag-work">常日</span>`;
      }

      // 2. 節日 / 過年 / 農曆列
      let festClass = 'fest-lunar';
      let festText = d.badgeText || d.lunar.shortText || '';
      if (d.badgeType === 'newyear') festClass = 'fest-newyear';
      else if (d.badgeType === 'holiday') festClass = 'fest-holiday';
      else if (d.badgeType === 'workday') festClass = 'fest-workday';
      else if (d.badgeType === 'solar') festClass = 'fest-solar';

      // 3. 依所選模式渲染班別對照
      let shiftContentHtml = '';
      if (isMultiMode) {
        // 三班三輪(各股) 或 四班三輪(各股)：固定四列 (夜 / 早 / 中 / 休)，左方所選班制粗體彩底對齊
        const rowsHtml = d.displayRows.map((r) => {
          const leftHtml = !r.left
            ? `<span class="pair-left is-empty"></span>`
            : (r.left.length > 1
              ? `<span class="pair-left grp-MULTI is-multi-txt">${r.left}</span>`
              : `<span class="pair-left grp-${r.left}">${r.left}</span>`);
          const rightHtml = r.right && r.right.length > 1
            ? `<span class="pair-right is-multi-txt">${r.right}</span>`
            : `<span class="pair-right">${r.right || ''}</span>`;
          return `
            <div class="pair-row ${getShiftColorClass(r.shift)}">
              ${leftHtml}
              <span class="pair-shift">${r.shift}</span>
              ${rightHtml}
            </div>
          `;
        }).join('');
        shiftContentHtml = `<div class="pair-stack">${rowsHtml}</div>`;
      } else if (state.primaryGroup === '常日') {
        shiftContentHtml = `
          <div class="pair-stack-single">
            <div class="pair-row-regular ${getShiftColorClass(d.regularShift)}">${d.regularShift}</div>
          </div>
        `;
      } else {
        // 只選單一個股：日期下只顯示個股會遇到誰（如 E中C、D早F；休假為 E休、B休）
        const r = d.displayRows[0];
        shiftContentHtml = `
          <div class="pair-stack-single">
            <div class="pair-row-single ${getShiftColorClass(r.shift)}">
              <span class="pair-left grp-${r.left}">${r.left}</span>
              <span class="pair-shift">${r.shift}</span>
              ${r.right ? `<span class="pair-right">${r.right}</span>` : ''}
            </div>
          </div>
        `;
      }

      htmlParts.push(`
        <div class="${classes.join(' ')}" data-date="${d.key}" data-in-month="${cell.inCurrentMonth ? '1' : '0'}" role="gridcell">
          <div class="cell-top-row">
            <span class="date-num ${dateColorClass}">${d.day}</span>
            ${regTagHtml}
          </div>
          <div class="cell-festival-row">
            <span class="fest-label ${festClass}${festText.length >= 3 ? ' fest-long' : ''}">${festText}</span>
          </div>
          ${shiftContentHtml}
        </div>
      `);
    }

    el.calendarGrid.innerHTML = htmlParts.join('');
    renderSelectedDayFooter();
  }

  // ===== 底部選中日期即時摘要列 =====
  function renderSelectedDayFooter() {
    const { y, m, d } = ShiftEngine.parseDateKey(state.selectedDateKey);
    const info = ShiftEngine.getDayData(y, m, d, state.primaryGroup);

    const holLabel = info.holidayName
      ? ` · <strong style="color:#dc2626">${info.holidayName}</strong>`
      : (info.lunar.fullText ? ` · 農曆${info.lunar.fullText}` : '');

    let badgesHtml = '';
    let meetLine = '';

    if (info.isMultiGroup) {
      badgesHtml = info.displayRows.map((r) => renderInlinePairBadge(r)).join(' ');
      meetLine = `常日班：${info.regularIsOff ? '放假' : '上班'} ｜ 順序：夜 ➔ 早 ➔ 中 ➔ 休`;
    } else if (state.primaryGroup === '常日') {
      badgesHtml = `<span class="mini-pill ${getShiftColorClass(info.myShift)}">${info.myShift}</span>`;
      meetLine = `常日班：${info.regularIsOff ? '放假' : '上班'} ｜ 對照：${info.efgFirstRows.map((r) => r.text).join(' · ')}`;
    } else {
      badgesHtml = renderInlinePairBadge(info.displayRows[0]);
      if (info.myShift === '休') {
        meetLine = `${info.primaryGroup}股今日輪休 ｜ 常日班：${info.regularIsOff ? '放假' : '上班'}`;
      } else {
        const handover = info.prevHandoverGroup ? `（接${info.prevHandoverGroup} ➔ 交${info.nextHandoverGroup}）` : '';
        meetLine = `同班遇 ${info.meetGroup || '無(對方輪休)'} ${handover} ｜ 常日${info.regularIsOff ? '放假' : '上班'}`;
      }
    }

    el.selectedDayBar.innerHTML = `
      <div class="sel-bar-info">
        <div class="sel-bar-title">
          <span>${info.month}/${info.day} (週${info.weekdayName})${holLabel}</span>
          ${badgesHtml}
        </div>
        <div class="sel-bar-sub">${meetLine}</div>
      </div>
      <button id="btnOpenDayModal" class="btn-detail-open" type="button">詳細對照</button>
    `;

    const btnDetail = document.getElementById('btnOpenDayModal');
    if (btnDetail) {
      btnDetail.addEventListener('click', () => openDayDetailModal(state.selectedDateKey));
    }
  }

  // ===== 單日完整對照與交接班彈窗 =====
  function openDayDetailModal(dateKey) {
    const { y, m, d } = ShiftEngine.parseDateKey(dateKey);
    const info = ShiftEngine.getDayData(y, m, d, state.primaryGroup);

    el.detailModalTitle.textContent = `${y}年${m}月${d}日（星期${info.weekdayName}）`;

    const regStatusBadge = info.regularIsOff
      ? `<span class="mini-pill shift-bg-off">🎉 常日班：放假${info.holidayName ? ' (' + info.holidayName + ')' : ' (例休)'}</span>`
      : `<span class="mini-pill shift-bg-regwork">🏢 常日班：正常上班</span>`;

    const preferredRows = ['A', 'B', 'C', 'D', 'ABCD_ALL'].includes(state.primaryGroup)
      ? info.abcdFirstRows
      : info.efgFirstRows;
    const orderDesc = ['A', 'B', 'C', 'D', 'ABCD_ALL'].includes(state.primaryGroup)
      ? '四班三輪在前 × 三班三輪在後'
      : '三班三輪在前 × 四班三輪在後';

    const mainSummaryHtml = info.isMultiGroup
      ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">${info.displayRows.map((r) => renderInlinePairBadge(r)).join('')}</div>`
      : `<div class="detail-main-grid">
          <div class="detail-stat-box">
            <div class="detail-stat-label">所選股別 (${formatGroupDisplayName(state.primaryGroup)})</div>
            <div class="detail-stat-val">${renderInlinePairBadge(info.displayRows[0])} <small style="display:block;margin-top:4px;font-size:11px;font-weight:600;color:#475569">${info.myShiftTime}</small></div>
          </div>
          <div class="detail-stat-box">
            <div class="detail-stat-label">同班遇到股別</div>
            <div class="detail-stat-val" style="color:#1d4ed8">${
              state.primaryGroup === '常日'
                ? info.efgFirstRows.slice(0, 3).map((r) => r.text).join(' / ')
                : (info.myShift === '休' ? '今日輪休' : (info.meetGroup ? `${info.meetGroup} 股` : '無 (對方休假)'))
            }</div>
          </div>
        </div>`;

    const handoverBlock = (!info.isMultiGroup && info.myShift !== '休' && state.primaryGroup !== '常日' && info.prevHandoverGroup)
      ? `<div class="detail-handover-row">🔄 <strong>交接對照：</strong>上一班接 <strong>${info.prevHandoverGroup}</strong> ➔ 同班 <strong>${info.displayRows[0].text}</strong> ➔ 下一班交給 <strong>${info.nextHandoverGroup}</strong></div>`
      : '';

    el.detailModalBody.innerHTML = `
      <div class="detail-hero-card">
        <div class="detail-hero-top">
          <span class="detail-lunar-text">農曆${info.lunar.fullText}${info.solarTerm ? ' · 節氣：' + info.solarTerm : ''}</span>
          ${regStatusBadge}
        </div>
        ${mainSummaryHtml}
        ${handoverBlock}
      </div>

      <div class="detail-matrix-title">當日各班完整對照（${orderDesc}）</div>
      <div class="detail-shift-row">
        ${preferredRows.map((r) => `
          <div class="detail-badge-card ${getShiftColorClass(r.shift)}" style="display:flex;align-items:center;justify-content:center;gap:3px;">
            ${r.left ? `<span class="grp-${r.left.length > 1 ? 'MULTI' : r.left}" style="padding:1px 5px;border-radius:4px;font-weight:900;">${r.left}</span>` : ''}
            <span>${r.shift}</span>
            <span style="font-weight:600;">${r.right || ''}</span>
          </div>
        `).join('')}
      </div>
    `;

    openModal('modalDayDetail');
  }

  // ===== 月份切換與手勢滑動 =====
  function changeMonth(delta) {
    let y = state.viewYear;
    let m = state.viewMonth + delta;
    if (m < 1) {
      m = 12;
      y--;
    } else if (m > 12) {
      m = 1;
      y++;
    }
    jumpToYearMonth(y, m);
  }

  function jumpToYearMonth(y, m, selectDay) {
    state.viewYear = y;
    state.viewMonth = m;
    if (selectDay) {
      state.selectedDateKey = ShiftEngine.formatDateKey(y, m, selectDay);
    } else if (y === todayObj.y && m === todayObj.m) {
      state.selectedDateKey = todayObj.key;
    } else {
      state.selectedDateKey = ShiftEngine.formatDateKey(y, m, 1);
    }
    renderMonthCalendar();
  }

  function setupTouchSwipe() {
    let startX = 0;
    let startY = 0;
    el.calendarSwipeArea.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    }, { passive: true });

    el.calendarSwipeArea.addEventListener('touchend', (e) => {
      if (!e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        changeMonth(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
  }

  // ===== 查詢與篩選面板 =====
  function initSearchModalControls() {
    const years = [];
    for (let y = todayObj.y - 2; y <= todayObj.y + 6; y++) {
      years.push(y);
    }
    el.searchYearSelect.innerHTML = years
      .map(y => `<option value="${y}">${y} 年</option>`)
      .join('');

    // 若目前已年底(11~12月)，預設查詢下一次過年所在年份方便看即將到來的春節！
    const defaultQueryYear = (state.upcomingCNY && state.upcomingCNY.year) || todayObj.y;
    el.searchYearSelect.value = String(defaultQueryYear);
    el.inputDirectDate.value = state.selectedDateKey;

    const triggerQuery = () => runSearchQuery();
    el.searchYearSelect.addEventListener('change', triggerQuery);
    el.searchMonthSelect.addEventListener('change', triggerQuery);
    el.searchMyShift.addEventListener('change', triggerQuery);
    el.searchMeetGroup.addEventListener('change', triggerQuery);
    el.searchHolidayType.addEventListener('change', triggerQuery);
    el.searchKeyword.addEventListener('input', triggerQuery);

    // 快捷 Preset Pills
    document.querySelectorAll('.q-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.q-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const preset = btn.dataset.preset;
        if (preset === 'NEWYEAR') {
          el.searchMonthSelect.value = 'ALL';
          el.searchMyShift.value = 'ALL';
          el.searchMeetGroup.value = 'ALL';
          el.searchHolidayType.value = 'NEWYEAR';
          el.searchKeyword.value = '';
        } else if (preset === 'NATIONAL') {
          el.searchMonthSelect.value = 'ALL';
          el.searchMyShift.value = 'ALL';
          el.searchMeetGroup.value = 'ALL';
          el.searchHolidayType.value = 'NATIONAL';
          el.searchKeyword.value = '';
        } else {
          el.searchMonthSelect.value = String(state.viewMonth);
          el.searchHolidayType.value = 'ALL';
        }
        runSearchQuery();
      });
    });

    el.btnGoDirectDate.addEventListener('click', () => {
      const val = el.inputDirectDate.value;
      if (!val) return;
      const { y, m, d } = ShiftEngine.parseDateKey(val);
      if (y && m && d) {
        closeModal('modalSearch');
        jumpToYearMonth(y, m, d);
        openDayDetailModal(val);
      }
    });
  }

  function runSearchQuery() {
    const year = Number(el.searchYearSelect.value) || todayObj.y;
    const monthVal = el.searchMonthSelect.value;
    const month = monthVal === 'ALL' ? null : Number(monthVal);

    const list = ShiftEngine.querySchedule({
      year,
      month,
      primaryGroup: state.primaryGroup,
      myShiftFilter: el.searchMyShift.value,
      meetGroupFilter: el.searchMeetGroup.value,
      holidayFilter: el.searchHolidayType.value,
      keyword: el.searchKeyword.value
    });

    el.searchResultCount.textContent = `共找到 ${list.length} 天符合條件（點擊任一筆可跳至該月）`;

    if (list.length === 0) {
      el.searchResultsList.innerHTML = `<div style="padding:20px;text-align:center;color:#64748b;font-size:13px;">沒有符合條件的日期，請調整篩選條件或年份。</div>`;
      return;
    }

    el.searchResultsList.innerHTML = list.slice(0, 180).map(item => {
      const holBadge = item.badgeText
        ? `<span style="color:#dc2626;font-weight:800;">[${item.badgeText}]</span> `
        : '';
      const regText = item.regularIsOff ? '常日放假' : '常日上班';
      const rightBadges = item.displayRows
        .filter((r) => item.isMultiGroup ? r.shift !== '休' : true)
        .map((r) => renderInlinePairBadge(r))
        .join('');
      const fullLine = (['A', 'B', 'C', 'D', 'ABCD_ALL'].includes(state.primaryGroup)
        ? item.abcdFirstRows
        : item.efgFirstRows
      ).map((r) => r.text).join(' · ');

      return `
        <button type="button" class="search-item-card" data-jump="${item.key}">
          <div class="search-item-left">
            <div class="search-item-date">${item.year}/${item.month}/${item.day} (週${item.weekdayName}) ${holBadge}</div>
            <div class="search-item-sub">${regText} ｜ ${fullLine} ｜ 農曆${item.lunar.fullText}</div>
          </div>
          <div class="search-item-right" style="flex-wrap:wrap;justify-content:flex-end;">
            ${rightBadges}
          </div>
        </button>
      `;
    }).join('');

    el.searchResultsList.querySelectorAll('.search-item-card').forEach(card => {
      card.addEventListener('click', () => {
        const key = card.dataset.jump;
        const { y, m, d } = ShiftEngine.parseDateKey(key);
        closeModal('modalSearch');
        jumpToYearMonth(y, m, d);
      });
    });
  }

  // ===== 國定假日雲端自動同步與匯出入 =====
  function updateSyncStatusUI() {
    const meta = ShiftEngine.getSyncMeta();
    el.syncCoveredYears.textContent = (meta.syncedYears || [2025, 2026, 2027]).join(', ');
    if (meta.lastSyncAt) {
      const dt = new Date(meta.lastSyncAt);
      el.syncLastTime.textContent = `${dt.getFullYear()}/${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    } else {
      el.syncLastTime.textContent = '內建官方核對版';
    }
  }

  async function triggerCloudHolidaySync(isSilent) {
    el.syncDot.classList.add('syncing');
    if (!isSilent) {
      el.syncFeedbackMsg.textContent = '正在連線台灣政府行事曆開源 CDN 檢查最新年份資料...';
    }
    try {
      const meta = await ShiftEngine.syncHolidaysFromCloud();
      updateSyncStatusUI();
      renderTopDashboard();
      renderMonthCalendar();
      if (!isSilent) {
        if (meta.updatedYears && meta.updatedYears.length > 0) {
          el.syncFeedbackMsg.textContent = `✅ 同步成功！已更新年份：${meta.updatedYears.join(', ')} 年（更遠年份將自動以法定規則推算並在官方公告後覆蓋）。`;
        } else {
          el.syncFeedbackMsg.textContent = '✅ 目前已是最新國定假日資料（離線時亦自動啟用內建核對表）。';
        }
      }
    } catch (e) {
      if (!isSilent) {
        el.syncFeedbackMsg.textContent = '⚠️ 目前處於離線環境，已自動使用內建 2025~2027 官方核對假日與農曆推算資料。';
      }
    } finally {
      el.syncDot.classList.remove('syncing');
    }
  }

  // ===== Modal 開關輔助 =====
  function openModal(id) {
    const m = document.getElementById(id);
    if (m) m.classList.remove('hidden');
  }

  function closeModal(id) {
    const m = document.getElementById(id);
    if (m) m.classList.add('hidden');
  }

  function updateGroupButtonsActive() {
    document.querySelectorAll('.group-option-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.group === state.primaryGroup);
    });
  }

  function renderMonthPickerGrid() {
    el.pickerYearDisplay.textContent = `${state.pickerYear} 年`;
    const btns = [];
    for (let m = 1; m <= 12; m++) {
      const isAct = state.pickerYear === state.viewYear && m === state.viewMonth;
      btns.push(`<button type="button" class="month-pick-btn ${isAct ? 'active' : ''}" data-m="${m}">${m} 月</button>`);
    }
    el.pickerMonthGrid.innerHTML = btns.join('');
    el.pickerMonthGrid.querySelectorAll('.month-pick-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const m = Number(btn.dataset.m);
        closeModal('modalMonthPicker');
        jumpToYearMonth(state.pickerYear, m);
      });
    });
  }

  // ===== 事件綁定與初始化 =====
  function bindEvents() {
    // 點擊月曆格子：第一次點選中並更新底部列；若已選中再點一次直接開詳細對照彈窗
    el.calendarGrid.addEventListener('click', (e) => {
      const cell = e.target.closest('.day-cell');
      if (!cell) return;
      const dateKey = cell.dataset.date;
      const inMonth = cell.dataset.inMonth === '1';

      if (!inMonth) {
        const { y, m, d } = ShiftEngine.parseDateKey(dateKey);
        jumpToYearMonth(y, m, d);
        return;
      }

      if (state.selectedDateKey === dateKey) {
        openDayDetailModal(dateKey);
      } else {
        state.selectedDateKey = dateKey;
        el.calendarGrid.querySelectorAll('.day-cell').forEach(c => {
          c.classList.toggle('is-selected', c.dataset.date === dateKey);
        });
        renderSelectedDayFooter();
      }
    });

    el.btnPrevMonth.addEventListener('click', () => changeMonth(-1));
    el.btnNextMonth.addEventListener('click', () => changeMonth(1));
    el.btnJumpToday.addEventListener('click', () => jumpToYearMonth(todayObj.y, todayObj.m, todayObj.d));

    // 點擊今日看板 -> 跳回今天並開詳情
    el.todaySummaryCard.addEventListener('click', () => {
      jumpToYearMonth(todayObj.y, todayObj.m, todayObj.d);
      openDayDetailModal(todayObj.key);
    });

    // 點擊過年倒數列（若存在）-> 直接跳到即將到來的過年月份並選中除夕！
    if (el.cnyCountdownBar) {
      el.cnyCountdownBar.addEventListener('click', () => {
        if (state.upcomingCNY) {
          const eve = state.upcomingCNY.eve;
          jumpToYearMonth(eve.y, eve.m, eve.d);
        }
      });
    }

    // 鍵盤左右鍵支援
    document.addEventListener('keydown', (e) => {
      if (document.querySelector('.modal-backdrop:not(.hidden)')) return;
      if (e.key === 'ArrowLeft') changeMonth(-1);
      if (e.key === 'ArrowRight') changeMonth(1);
    });

    // 主要股別切換
    el.btnGroupPicker.addEventListener('click', () => {
      updateGroupButtonsActive();
      openModal('modalGroup');
    });

    document.querySelectorAll('.group-option-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.primaryGroup = btn.dataset.group;
        try { localStorage.setItem(STORAGE_KEY_GROUP, state.primaryGroup); } catch (e) {}
        if (window.__IS_SCRIPTABLE_APP__) {
          try {
            window.location.href = 'workshift://group/' + encodeURIComponent(state.primaryGroup);
          } catch (e) {}
        }
        updateGroupButtonsActive();
        closeModal('modalGroup');
        renderTopDashboard();
        renderMonthCalendar();
      });
    });

    // 年月選擇器
    el.btnMonthYearPicker.addEventListener('click', () => {
      state.pickerYear = state.viewYear;
      renderMonthPickerGrid();
      openModal('modalMonthPicker');
    });
    el.btnPickerPrevYear.addEventListener('click', () => {
      state.pickerYear--;
      renderMonthPickerGrid();
    });
    el.btnPickerNextYear.addEventListener('click', () => {
      state.pickerYear++;
      renderMonthPickerGrid();
    });
    el.btnJump2026CNY.addEventListener('click', () => {
      closeModal('modalMonthPicker');
      jumpToYearMonth(2026, 2, 16);
    });
    el.btnJump2027CNY.addEventListener('click', () => {
      closeModal('modalMonthPicker');
      jumpToYearMonth(2027, 2, 5);
    });
    el.btnJump2028CNY.addEventListener('click', () => {
      closeModal('modalMonthPicker');
      jumpToYearMonth(2028, 1, 25);
    });

    // 查詢面板
    el.btnOpenSearch.addEventListener('click', () => {
      el.inputDirectDate.value = state.selectedDateKey;
      runSearchQuery();
      openModal('modalSearch');
    });

    // 假日同步面板
    el.btnOpenSync.addEventListener('click', () => {
      updateSyncStatusUI();
      el.syncFeedbackMsg.textContent = '';
      openModal('modalSync');
    });
    el.btnTriggerSyncNow.addEventListener('click', () => triggerCloudHolidaySync(false));

    el.inputImportIcs.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const count = ShiftEngine.importIcsHolidays(String(reader.result || ''));
        updateSyncStatusUI();
        renderTopDashboard();
        renderMonthCalendar();
        el.syncFeedbackMsg.textContent = `✅ 已成功從 .ics 匯入 ${count} 筆行事曆假日設定！`;
      };
      reader.readAsText(file);
    });

    el.btnExportIcs.addEventListener('click', () => {
      const ics = ShiftEngine.generateICS(state.viewYear, state.primaryGroup);
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `輪班對照表_${state.viewYear}_${state.primaryGroup}股.ics`;
      a.click();
      URL.revokeObjectURL(url);
    });

    // iOS 桌面小工具面板
    el.btnOpenWidget.addEventListener('click', () => {
      el.widgetCopyMsg.textContent = '';
      el.widgetGuideGroupName.textContent = formatGroupDisplayName(state.primaryGroup);
      openModal('modalWidget');
    });

    el.btnCopyWidgetCode.addEventListener('click', async () => {
      const code = window.generateIosWidgetScript
        ? window.generateIosWidgetScript(state.primaryGroup)
        : '';
      try {
        await navigator.clipboard.writeText(code);
        el.widgetCopyMsg.textContent = `✅ 已複製 iOS Scriptable 程式碼（預設主要股別：${formatGroupDisplayName(state.primaryGroup)}）！請打開 Scriptable App 貼上即可。`;
      } catch (err) {
        // Fallback copy
        const ta = document.createElement('textarea');
        ta.value = code;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        el.widgetCopyMsg.textContent = `✅ 已複製程式碼（預設：${formatGroupDisplayName(state.primaryGroup)}）！`;
      }
    });

    el.btnDownloadWidgetJs.addEventListener('click', () => {
      const code = window.generateIosWidgetScript
        ? window.generateIosWidgetScript(state.primaryGroup)
        : '';
      const blob = new Blob([code], { type: 'application/javascript;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `C中C輪班表_桌面小工具_${state.primaryGroup}股.js`;
      a.click();
      URL.revokeObjectURL(url);
    });

    // 關閉彈窗按鈕與背景點擊
    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    setupTouchSwipe();
  }

  function registerServiceWorker() {
    if ('caches' in window) {
      caches.keys().then((keys) => {
        keys.forEach((k) => {
          if (k !== 'workshift-pwa-v7') caches.delete(k);
        });
      }).catch(() => {});
    }
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js?v=20261213v7').then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});
    }
  }

  function autoBackgroundSyncIfNeeded() {
    const meta = ShiftEngine.getSyncMeta();
    const lastMs = meta.lastSyncAt ? new Date(meta.lastSyncAt).getTime() : 0;
    // 若超過 24 小時未同步，背景自動嘗試更新國定假日
    if (Date.now() - lastMs > 24 * 3600 * 1000) {
      setTimeout(() => triggerCloudHolidaySync(true), 600);
    }
  }

  // 啟動
  renderTopDashboard();
  renderMonthCalendar();
  initSearchModalControls();
  bindEvents();
  registerServiceWorker();
  autoBackgroundSyncIfNeeded();
})();
