/*!
 * 회원권 만료·미납 '오늘 연락할 명단' 딸깍
 * 오토플로우 계산소 — 100% 브라우저 로컬 처리 (서버 전송 없음)
 */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ==================================================================
     0. 유틸
  ================================================================== */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function todayStr() { return ymd(new Date()); }
  function dayNum(y, m, d) { return Math.floor(Date.UTC(y, m - 1, d) / 86400000); }
  function strToNum(s) { var p = s.split('-'); return dayNum(+p[0], +p[1], +p[2]); }
  function numToStr(n) {
    var d = new Date(n * 86400000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  function kDate(s) {
    if (!s) return '';
    var p = s.split('-');
    return p[0] + '년 ' + Number(p[1]) + '월 ' + Number(p[2]) + '일';
  }
  function fmtNum(n) {
    if (n == null || !isFinite(n)) return '';
    return Math.round(n).toLocaleString('ko-KR');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var toastTimer;
  function toast(msg) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }
  function copyText(text, okMsg) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        toast(ok ? (okMsg || '복사했어요') : '복사가 안 되면 길게 눌러 직접 복사해 주세요');
        return ok;
      } catch (e) {
        toast('복사가 안 되면 길게 눌러 직접 복사해 주세요');
        return false;
      }
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () {
        toast(okMsg || '복사했어요');
      }).catch(fallback);
      return true;
    }
    return fallback();
  }

  /* ==================================================================
     1. 열 정의 · 날짜/숫자 해석
  ================================================================== */
  var FIELDS = [
    { key: 'name', label: '이름', hints: ['이름', '성명', '회원명', '회원이름', '고객명', '수강생', '학생', '회원', 'name', 'member', '이름(회원)'] },
    { key: 'phone', label: '연락처', hints: ['휴대폰번호', '휴대폰', '핸드폰번호', '핸드폰', '전화번호', '연락처', '휴대전화', '폰번호', 'mobile', 'phone', 'tel', 'hp', '전화'] },
    { key: 'endDate', label: '만료일(종료일)', hints: ['회원권만료일', '이용종료일', '만료일자', '종료일자', '유효기간', '만료일', '종료일', '만기일', '만료', '종료', 'expiry', 'expire', 'expiration', 'enddate', 'end'] },
    { key: 'startDate', label: '시작일(등록일)', hints: ['시작일', '등록일', '가입일', '개시일', '결제일', 'startdate', 'start'] },
    { key: 'remaining', label: '잔여 횟수', hints: ['잔여횟수', '잔여회차', '남은횟수', '남은회차', '잔여', '남은', 'remaining', 'remain', '회차', '횟수'] },
    { key: 'total', label: '총 횟수', hints: ['총횟수', '전체횟수', '결제횟수', 'total', '총회차'] },
    { key: 'unpaid', label: '미납금', hints: ['미납금액', '미납금', '미납액', '미수금', '미결제금액', '미결제', '잔금', 'unpaid', '미납'] },
    { key: 'payStatus', label: '결제 상태', hints: ['결제상태', '납부상태', '납부여부', '결제여부', '수납상태', '수납', '상태', 'payment', 'status'] },
    { key: 'product', label: '회원권·종목', hints: ['회원권종류', '이용권종류', '회원권', '이용권', '수강권', '상품명', '상품', '종목', '강좌', '프로그램', 'membership', 'plan', 'product'] },
    { key: 'note', label: '메모·담당', hints: ['메모', '비고', '담당트레이너', '담당자', '담당', '트레이너', 'note', 'memo', 'remark'] }
  ];

  function norm(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/[\s_\-·.,()\[\]{}:;'"\/\\|]/g, '');
  }

  function parseDateCell(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v.getTime())) {
      return v.getUTCFullYear() + '-' + pad2(v.getUTCMonth() + 1) + '-' + pad2(v.getUTCDate());
    }
    if (typeof v === 'number' && isFinite(v)) {
      // 엑셀 날짜 일련번호 (1899-12-30 기준)
      if (v > 1 && v < 100000) {
        var n = Math.round(v);
        return numToStr(dayNum(1899, 12, 30) + n);
      }
      return null;
    }
    var s = String(v).trim();
    if (!s) return null;
    var m = s.match(/^(\d{4})\s*[-.\/년]\s*(\d{1,2})\s*[-.\/월]\s*(\d{1,2})/);
    if (!m) m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    var y, mo, d;
    if (m) {
      y = +m[1]; mo = +m[2]; d = +m[3];
    } else {
      var m2 = s.match(/^(\d{1,2})\s*[-.\/월]\s*(\d{1,2})\s*일?$/);
      if (!m2) return null;
      y = new Date().getFullYear(); mo = +m2[1]; d = +m2[2];
    }
    if (!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31)) return null;
    var probe = new Date(Date.UTC(y, mo - 1, d));
    if (probe.getUTCMonth() !== mo - 1) return null;
    return y + '-' + pad2(mo) + '-' + pad2(d);
  }

  function parseNum(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).trim();
    if (!s) return null;
    var neg = /^[-△▲]/.test(s);
    s = s.replace(/[^0-9.]/g, '');
    if (!s || s === '.') return null;
    var n = parseFloat(s);
    if (!isFinite(n)) return null;
    return neg ? -n : n;
  }

  var PHONE_RE = /^0\d{1,2}-?\d{3,4}-?\d{4}$/;
  function cleanPhone(v) {
    if (v == null) return '';
    var s = String(v).replace(/[^0-9+\-]/g, '').trim();
    if (!s) return '';
    if (/^\d{9,11}$/.test(s.replace(/-/g, ''))) {
      var d = s.replace(/-/g, '');
      if (d.length === 11) return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
      if (d.length === 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
      return d;
    }
    return s;
  }

  /* ==================================================================
     2. 표 파싱 (파일 · 붙여넣기)
  ================================================================== */
  function parseDelimitedText(text) {
    var lines = String(text).replace(/\r\n?/g, '\n').split('\n').filter(function (l) { return l.trim() !== ''; });
    if (!lines.length) return { header: [], rows: [] };
    var first = lines[0];
    var tabs = (first.match(/\t/g) || []).length;
    var commas = (first.match(/,/g) || []).length;
    var semis = (first.match(/;/g) || []).length;
    var delim = '\t';
    if (tabs >= commas && tabs >= semis && tabs > 0) delim = '\t';
    else if (commas >= semis && commas > 0) delim = ',';
    else if (semis > 0) delim = ';';
    else if (/\s{2,}/.test(first)) delim = 'MULTI';

    var grid = lines.map(function (line) {
      if (delim === 'MULTI') return line.trim().split(/\s{2,}/);
      if (delim !== ',') return line.split(delim).map(function (c) { return c.replace(/^"|"$/g, ''); });
      // CSV 따옴표 처리
      var out = [], cur = '', inQ = false;
      for (var i = 0; i < line.length; i++) {
        var ch = line[i];
        if (inQ) {
          if (ch === '"') {
            if (line[i + 1] === '"') { cur += '"'; i++; }
            else inQ = false;
          } else cur += ch;
        } else if (ch === '"') inQ = true;
        else if (ch === ',') { out.push(cur); cur = ''; }
        else cur += ch;
      }
      out.push(cur);
      return out.map(function (c) { return c.trim(); });
    });
    return gridToTable(grid);
  }

  function gridToTable(grid) {
    grid = grid.filter(function (r) { return r.some(function (c) { return String(c == null ? '' : c).trim() !== ''; }); });
    if (!grid.length) return { header: [], rows: [] };

    var isHeader = looksLikeHeader(grid[0]);
    var header, rows;
    if (isHeader) {
      header = grid[0].map(function (c, i) {
        var s = String(c == null ? '' : c).trim();
        return s || ('열' + (i + 1));
      });
      rows = grid.slice(1);
    } else {
      var width = Math.max.apply(null, grid.map(function (r) { return r.length; }));
      header = [];
      for (var i = 0; i < width; i++) header.push('열' + (i + 1));
      rows = grid.slice(0);
    }
    // 열 수 맞추기 + 따옴표 없이 들어간 금액(예: 50,000원) 복구
    var body = isHeader ? grid.slice(1) : grid.slice(0);
    rows = body.map(function (r) {
      var fixed = repairWideRow(r, header.length);
      var a = fixed.slice(0, header.length);
      while (a.length < header.length) a.push('');
      return a;
    });
    return { header: header, rows: rows };
  }

  /* 구분자 오인으로 잘린 금액 합치기 (50 + 000원 → 50,000원) */
  function repairWideRow(row, width) {
    var r = row.slice();
    var guard = 0;
    while (r.length > width && guard++ < 30) {
      var merged = false;
      for (var i = 1; i < r.length - 1; i++) {
        var a = String(r[i]).trim(), b = String(r[i + 1]).trim();
        if (/^-?\d{1,3}(\.\d+)?$/.test(a) && /^\d{3}(\.\d+)?(원|회|건|개월|일)?$/.test(b)) {
          r.splice(i, 2, a + ',' + b);
          merged = true;
          break;
        }
      }
      if (!merged) {
        if (String(r[r.length - 1]).trim() === '') { r.pop(); continue; }
        break;
      }
    }
    return r;
  }

  function looksLikeHeader(row) {
    var cells = row.map(function (c) { return String(c == null ? '' : c).trim(); });
    var keyword = cells.some(function (c) {
      var n = norm(c);
      if (!n || n.length > 12) return false;
      return FIELDS.some(function (f) {
        return f.hints.some(function (h) { return n === norm(h) || n.indexOf(norm(h)) >= 0; });
      });
    });
    if (keyword) return true;
    var hasDate = cells.some(function (c) { return !!parseDateCell(c); });
    var hasPhone = cells.some(function (c) { return PHONE_RE.test(String(c).replace(/[\s()]/g, '')); });
    if (hasDate || hasPhone) return false;
    // 숫자가 섞인 줄은 데이터로 본다 (예: PT 20회 / 120000)
    if (cells.some(function (c) { return /\d/.test(c); })) return false;
    return cells.some(function (c) { return c !== ''; });
  }

  function detectMapping(header) {
    var used = {};
    var map = {};
    FIELDS.forEach(function (f) {
      var best = -1, bestScore = 0;
      header.forEach(function (h, i) {
        if (used[i]) return;
        var n = norm(h);
        if (!n) return;
        f.hints.forEach(function (hint) {
          var hn = norm(hint);
          if (!hn) return;
          var score = 0;
          if (n === hn) score = 120 + hn.length;
          else if (n.indexOf(hn) >= 0) score = 60 + hn.length;
          else if (hn.indexOf(n) >= 0 && n.length >= 2) score = 25 + n.length;
          if (score > bestScore) { bestScore = score; best = i; }
        });
      });
      if (best >= 0) { map[f.key] = best; used[best] = true; }
      else map[f.key] = null;
    });
    return map;
  }

  /* ==================================================================
     3. 상태
  ================================================================== */
  var LS_KEY = 'afm-member-care-v1';
  var state = {
    header: [],
    rows: [],
    mapping: {},
    baseDate: todayStr(),
    warnDays: 14,
    remThreshold: 2,
    oldLimit: 90,
    centerName: '',
    optout: '',
    adFlag: true,
    filter: 'all',
    sourceLabel: '',
    templates: {}
  };

  var DEFAULT_TEMPLATES = {
    t1: '[{센터명}] {이름}님, 안녕하세요.\n{상황}\n재등록하시면 지금처럼 이어서 이용하실 수 있어요. 편하신 요일·시간대 알려주시면 자리 확인해서 안내드릴게요.\n{광고표기}',
    t2: '[{센터명}] {이름}님, 안녕하세요.\n{회원권} 이용권이 {만료일}에 종료되어 안내드려요. (오늘 기준 {경과일}일 지남)\n다시 시작하실 생각 있으시면 편하게 회신 주세요. 그동안의 일정에 맞춰 다시 짜드리겠습니다.\n{광고표기}',
    t3: '[{센터명}] {이름}님, 안녕하세요.\n{회원권} 관련 미납 금액 {미납금}원이 확인되어 안내드립니다.\n납부 확인 부탁드리고, 이미 납부하셨거나 금액이 다르면 이 문자에 회신 주세요.\n{광고표기}'
  };

  function loadPrefs() {
    try {
      var p = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
      if (p && typeof p === 'object') {
        if (p.centerName) state.centerName = p.centerName;
        if (p.optout) state.optout = p.optout;
        if (typeof p.adFlag === 'boolean') state.adFlag = p.adFlag;
        if (p.warnDays) state.warnDays = p.warnDays;
        if (typeof p.remThreshold === 'number') state.remThreshold = p.remThreshold;
        if (p.templates) state.templates = p.templates;
      }
    } catch (e) { /* noop */ }
    Object.keys(DEFAULT_TEMPLATES).forEach(function (k) {
      if (!state.templates[k]) state.templates[k] = DEFAULT_TEMPLATES[k];
    });
  }
  function savePrefs() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        centerName: state.centerName, optout: state.optout, adFlag: state.adFlag,
        warnDays: state.warnDays, remThreshold: state.remThreshold, templates: state.templates
      }));
    } catch (e) { /* noop */ }
  }

  /* ==================================================================
     4. 회원 만들기 · 분류
  ================================================================== */
  function cell(row, key) {
    var i = state.mapping[key];
    return (i == null || i < 0) ? '' : row[i];
  }

  function buildMembers() {
    var out = [];
    state.rows.forEach(function (r, idx) {
      var name = String(cell(r, 'name') == null ? '' : cell(r, 'name')).trim();
      var phone = cleanPhone(cell(r, 'phone'));
      if (!name && !phone) return;
      var end = parseDateCell(cell(r, 'endDate'));
      var start = parseDateCell(cell(r, 'startDate'));
      var rem = parseNum(cell(r, 'remaining'));
      var total = parseNum(cell(r, 'total'));
      var unpaid = parseNum(cell(r, 'unpaid'));
      var statusText = String(cell(r, 'payStatus') == null ? '' : cell(r, 'payStatus')).trim();
      var product = String(cell(r, 'product') == null ? '' : cell(r, 'product')).trim();
      var note = String(cell(r, 'note') == null ? '' : cell(r, 'note')).trim();

      var statusUnpaid = /미납|미결제|미수|연체|부분납|일부납|잔금|분납/.test(statusText) &&
        !/^(완납|납부완료|결제완료|정상|완료)/.test(statusText);

      out.push({
        idx: idx,
        name: name || phone || '이름없음',
        phone: phone,
        end: end,
        start: start,
        remaining: (rem != null && rem >= 0) ? rem : null,
        total: total,
        unpaid: (unpaid != null && unpaid > 0) ? unpaid : 0,
        statusText: statusText,
        unpaidFlag: (unpaid != null && unpaid > 0) || statusUnpaid,
        product: product,
        note: note,
        tags: [],
        kind: null
      });
    });
    return out;
  }

  function classify(members) {
    var base = strToNum(state.baseDate);
    var list = [];
    members.forEach(function (m) {
      var tags = [];
      var dday = null, age = null;
      if (m.end) {
        dday = strToNum(m.end) - base;
        m.dday = dday;
        if (dday < 0) { age = -dday; m.age = age; tags.push('expired'); }
        else if (dday <= state.warnDays) tags.push('imminent');
      } else { m.dday = null; m.age = null; }

      if (m.remaining != null && m.remaining <= state.remThreshold) tags.push('low');
      if (m.unpaidFlag) tags.push('unpaid');

      m.tags = tags;
      if (!tags.length) return;

      // 오래된 만료는 기본적으로 명단에서 제외
      if (tags.length === 1 && tags[0] === 'expired' && age != null && age > state.oldLimit) return;
      m.included = true;

      // 문구 종류
      m.kind = m.unpaidFlag ? 't3' : (dday != null && dday < 0 ? 't2' : 't1');

      // 정렬 순위: 만료 임박 → 잔여 부족 → 미납 → 만료
      var rank = 4;
      if (tags.indexOf('imminent') >= 0) rank = 0;
      else if (tags.indexOf('low') >= 0) rank = 1;
      else if (tags.indexOf('unpaid') >= 0) rank = 2;
      else rank = 3;
      m.rank = rank;
      m.sortKey = (dday != null && dday >= 0) ? dday : 9999;
      list.push(m);
    });
    list.sort(function (a, b) {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.sortKey !== b.sortKey) return a.sortKey - b.sortKey;
      if (a.age != null && b.age != null) return a.age - b.age;
      return String(a.name).localeCompare(String(b.name));
    });
    return list;
  }

  /* ==================================================================
     5. 문구
  ================================================================== */
  function adText() {
    if (!state.adFlag) return '';
    var tail = state.optout ? ('무료수신거부 ' + state.optout) : "무료수신거부: 이 번호로 '수신거부' 회신";
    return '(광고) ' + tail;
  }

  function situationSentence(m) {
    var prod = m.product ? m.product + ' ' : '';
    var parts = [];
    if (m.end && m.dday != null && m.dday >= 0) {
      if (m.dday === 0) parts.push(prod + '이용권이 오늘(' + kDate(m.end) + ') 만료됩니다.');
      else if (m.dday === 1) parts.push(prod + '이용권이 내일(' + kDate(m.end) + ') 만료됩니다.');
      else parts.push(prod + '이용권이 ' + kDate(m.end) + '에 만료됩니다. (오늘 기준 D-' + m.dday + ')');
    }
    if (m.remaining != null) {
      if (m.remaining === 0) parts.push('잔여 횟수가 모두 소진되었습니다.');
      else parts.push('잔여 횟수가 ' + m.remaining + '회 남았습니다.');
    }
    if (!parts.length) parts.push('회원권 만료 일정을 확인해 안내드립니다.');
    return parts.join(' ');
  }

  function renderMessage(m) {
    var tpl = state.templates[m.kind] || DEFAULT_TEMPLATES[m.kind];
    var tokens = {
      '이름': m.name,
      '센터명': state.centerName || '',
      '회원권': m.product || '',
      '상황': situationSentence(m),
      '만료일': m.end ? kDate(m.end) : '',
      '잔여횟수': m.remaining != null ? String(m.remaining) : '',
      '미납금': m.unpaid ? fmtNum(m.unpaid) : '',
      '경과일': m.age != null ? String(m.age) : '',
      'dday': m.dday != null ? String(Math.abs(m.dday)) : '',
      '광고표기': adText()
    };
    var out = String(tpl).replace(/\{([^{}]+)\}/g, function (all, key) {
      var k = String(key).trim();
      return Object.prototype.hasOwnProperty.call(tokens, k) ? tokens[k] : all;
    });
    out = out.split('\n').map(function (line) {
      return line.replace(/\[\s*\]\s*/g, '').replace(/[ \t]{2,}/g, ' ').replace(/\s+$/, '');
    }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    return out;
  }

  /* ==================================================================
     6. 렌더
  ================================================================== */
  var membersCache = [];
  var listCache = [];

  function refresh() {
    membersCache = buildMembers();
    listCache = classify(membersCache);
    renderSummary();
    renderChips();
    renderList();
    renderMapping();
    renderPreviewTable();
    $('#resultWrap').classList.remove('hide');
  }

  function currentFiltered() {
    if (state.filter === 'all') return listCache;
    return listCache.filter(function (m) { return m.tags.indexOf(state.filter) >= 0; });
  }

  function renderSummary() {
    var total = membersCache.length;
    $('#sumCount').innerHTML = listCache.length + '<span class="u">명</span>';
    $('#sumSub').textContent = '읽은 회원 ' + total + '명 중 · 만료 ' + state.oldLimit + '일 넘은 건 뺐습니다';
    $('#xlsxBtn').disabled = listCache.length === 0;
    $('#csvBtn').disabled = listCache.length === 0;
    $('#copyAllBtn').disabled = listCache.length === 0;
  }

  var FILTERS = [
    { key: 'all', label: '전체' },
    { key: 'imminent', label: '만료 임박' },
    { key: 'low', label: '잔여 부족' },
    { key: 'unpaid', label: '미납' },
    { key: 'expired', label: '이미 만료' }
  ];

  function countTag(tag) {
    return listCache.filter(function (m) { return m.tags.indexOf(tag) >= 0; }).length;
  }

  function renderChips() {
    var box = $('#chips');
    box.innerHTML = FILTERS.map(function (f) {
      var n = f.key === 'all' ? listCache.length : countTag(f.key);
      return '<button type="button" class="chip" data-f="' + f.key + '" aria-pressed="' +
        (state.filter === f.key ? 'true' : 'false') + '">' + f.label + ' <span class="c">' + n + '</span></button>';
    }).join('');
  }

  function tagHtml(tag, m) {
    if (tag === 'imminent') {
      var label = m.dday === 0 ? '오늘 만료' : (m.dday === 1 ? 'D-1 내일' : 'D-' + m.dday);
      return '<span class="tag imminent">' + label + '</span>';
    }
    if (tag === 'low') {
      return '<span class="tag low">' + (m.remaining === 0 ? '횟수 소진' : '잔여 ' + m.remaining + '회') + '</span>';
    }
    if (tag === 'unpaid') return '<span class="tag unpaid">미납' + (m.unpaid ? ' ' + fmtNum(m.unpaid) + '원' : '') + '</span>';
    if (tag === 'expired') return '<span class="tag expired">만료 ' + (m.age != null ? m.age + '일 경과' : '') + '</span>';
    return '';
  }

  function renderList() {
    var box = $('#mlist');
    var rows = currentFiltered();
    if (!membersCache.length) {
      box.innerHTML = '<div class="empty"><div class="ic">🔎</div><b>명단을 읽지 못했어요.</b><br>아래 <b>열 자동 인식 결과</b>에서 이름·연락처 열을 골라주세요.</div>';
      return;
    }
    if (!listCache.length) {
      box.innerHTML = '<div class="empty"><div class="ic">✅</div><b>오늘 연락할 회원이 없습니다.</b><br>모두 만료일과 잔여 횟수가 여유 있습니다.</div>';
      return;
    }
    if (!rows.length) {
      box.innerHTML = '<div class="empty"><div class="ic">🔍</div>이 조건에 해당하는 회원이 없습니다.<br>위의 <b>전체</b>를 눌러 보세요.</div>';
      return;
    }
    box.innerHTML = rows.map(function (m) {
      var info = [];
      if (m.phone) info.push('📞 <b>' + esc(m.phone) + '</b>');
      if (m.product) info.push('🎟 ' + esc(m.product));
      if (m.end) info.push('📅 <b>' + esc(m.end) + '</b>' + (m.dday != null ? (m.dday >= 0 ? ' (D-' + m.dday + ')' : ' (' + m.age + '일 경과)') : ''));
      if (m.remaining != null) info.push('🔢 잔여 <b>' + m.remaining + '회</b>');
      if (m.unpaid) info.push('<span class="money">💰 미납 ' + fmtNum(m.unpaid) + '원</span>');
      else if (m.statusText) info.push('💳 ' + esc(m.statusText));
      return '<article class="mcard" data-idx="' + m.idx + '">' +
        '<div class="mhead"><span class="nm">' + esc(m.name) + '</span><span class="tags">' +
        m.tags.map(function (t) { return tagHtml(t, m); }).join('') + '</span></div>' +
        '<div class="mbody">' + info.join(' ') + '</div>' +
        '<div class="mact">' +
        '<button type="button" class="btn sm primary" data-act="msg" data-idx="' + m.idx + '">💬 문구 복사</button>' +
        '<button type="button" class="btn sm" data-act="show" data-idx="' + m.idx + '">문구 보기</button>' +
        (m.phone ? '<button type="button" class="btn sm" data-act="phone" data-idx="' + m.idx + '">📞 번호 복사</button>' : '') +
        '</div><pre class="preview hide" data-prev="' + m.idx + '"></pre></article>';
    }).join('');
  }

  function findMember(idx) {
    for (var i = 0; i < listCache.length; i++) if (listCache[i].idx === idx) return listCache[i];
    return null;
  }

  /* 매핑 UI */
  function renderMapping() {
    var grid = $('#mapGrid');
    var opts = ['<option value="">(없음)</option>'].concat(state.header.map(function (h, i) {
      return '<option value="' + i + '">' + esc(h || ('열' + (i + 1))) + '</option>';
    })).join('');
    grid.innerHTML = FIELDS.filter(function (f) { return ['name', 'phone', 'endDate', 'remaining', 'unpaid', 'payStatus', 'product', 'startDate', 'note'].indexOf(f.key) >= 0; })
      .map(function (f) {
        var v = state.mapping[f.key];
        return '<div class="map-item"><label>' + f.label + '</label><select data-map="' + f.key + '" class="' + (v != null ? 'ok' : '') + '">' + opts + '</select></div>';
      }).join('');
    $$('#mapGrid select').forEach(function (sel) {
      var k = sel.getAttribute('data-map');
      sel.value = state.mapping[k] == null ? '' : String(state.mapping[k]);
    });
    var mapSummary = FIELDS.filter(function (f) { return state.mapping[f.key] != null; })
      .map(function (f) { return f.label.replace(/\(.*\)/, '') + '=' + (state.header[state.mapping[f.key]] || ''); }).join(' · ');
    var sum = $('#mapBox summary');
    if (sum) sum.textContent = '열 자동 인식 결과 · ' + (mapSummary || '인식된 열이 없습니다') + ' (틀렸으면 누르세요)';
  }

  function renderPreviewTable() {
    var tbl = $('#prevTbl');
    var head = state.header.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('');
    var body = state.rows.slice(0, 5).map(function (r) {
      return '<tr>' + r.map(function (c) {
        var s = String(c == null ? '' : c);
        return '<td>' + esc(s.length > 24 ? s.slice(0, 24) + '…' : s) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    tbl.innerHTML = '<thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody>';
  }

  /* 템플릿 UI */
  var TPL_META = [
    { key: 't1', title: '① 만료 임박 · 잔여 부족 → 재등록 안내' },
    { key: 't2', title: '② 이미 만료 → 복귀 안내' },
    { key: 't3', title: '③ 미납 → 미납 안내' }
  ];

  function renderTemplates() {
    var box = $('#tplBox');
    box.innerHTML = TPL_META.map(function (t) {
      var sample = t.key === 't2' ? listCache.filter(function (m) { return m.kind === 't2'; })[0]
        : (t.key === 't3' ? listCache.filter(function (m) { return m.kind === 't3'; })[0]
          : listCache.filter(function (m) { return m.kind === 't1'; })[0]);
      return '<div class="tpl"><h4>' + t.title + '</h4>' +
        '<div class="who">' + (sample ? '예시: ' + esc(sample.name) + '님' : '아래 명단에서 예시 회원을 찾으면 미리보기가 채워집니다') + '</div>' +
        '<textarea data-tpl="' + t.key + '" spellcheck="false">' + esc(state.templates[t.key]) + '</textarea>' +
        (sample ? '<pre class="preview" style="margin-top:8px">' + esc(renderMessage(sample)) + '</pre>' : '') +
        '<div class="tokens"><code>{이름}</code><code>{센터명}</code><code>{회원권}</code><code>{상황}</code><code>{만료일}</code><code>{잔여횟수}</code><code>{미납금}</code><code>{경과일}</code><code>{광고표기}</code></div>' +
        '<div class="actions" style="margin-top:8px"><button type="button" class="btn sm ghost" data-reset="' + t.key + '">기본 문구로 되돌리기</button></div>' +
        '</div>';
    }).join('');
  }

  /* ==================================================================
     7. 파일 읽기
  ================================================================== */
  function applyTable(table, sourceLabel) {
    if (!table.header.length || !table.rows.length) {
      toast('읽을 데이터가 없습니다. 표를 다시 확인해 주세요.');
      return;
    }
    state.header = table.header;
    state.rows = table.rows;
    state.mapping = detectMapping(table.header);
    state.sourceLabel = sourceLabel || '';
    state.filter = 'all';

    if (state.mapping.name == null && state.mapping.phone == null) {
      toast('이름·연락처 열을 찾지 못했어요. 아래에서 골라주세요.');
      $('#mapBox').open = true;
    }
    refresh();
    renderTemplates();
    $('#resultWrap').scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast(table.rows.length + '명을 읽었습니다');
  }

  function readFile(file) {
    var name = file.name || '';
    var isCsv = /\.csv$/i.test(name) || /text\/csv/.test(file.type || '');
    var reader = new FileReader();
    reader.onload = function (e) {
      try {
        var buf = e.target.result;
        if (isCsv) {
          var text = decodeBuffer(buf);
          applyTable(parseDelimitedText(text), name);
        } else {
          if (!window.XLSX) { toast('엑셀 라이브러리를 불러오지 못했습니다. CSV로 저장해 올려주세요.'); return; }
          var wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
          var sheetName = wb.SheetNames.filter(function (n) {
            var s = wb.Sheets[n];
            return s && s['!ref'];
          })[0];
          if (!sheetName) { toast('시트에서 데이터를 찾지 못했습니다.'); return; }
          var aoa = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, raw: true, defval: '', blankrows: false });
          applyTable(gridToTable(aoa), name);
        }
      } catch (err) {
        console.error(err);
        toast('파일을 읽지 못했습니다. (암호가 걸린 엑셀이면 암호를 풀고 저장해 주세요)');
      }
    };
    reader.onerror = function () { toast('파일을 읽지 못했습니다.'); };
    reader.readAsArrayBuffer(file);
  }

  function decodeBuffer(buf) {
    var bytes = new Uint8Array(buf);
    var text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (e) {
      try { text = new TextDecoder('euc-kr').decode(bytes); }
      catch (e2) { text = new TextDecoder('utf-8').decode(bytes); }
    }
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    return text;
  }

  /* ==================================================================
     8. 다운로드
  ================================================================== */
  function downloadRows() {
    return currentFiltered();
  }

  function categoryText(m) {
    var out = [];
    if (m.tags.indexOf('imminent') >= 0) out.push(m.dday === 0 ? '오늘 만료' : '만료 임박 D-' + m.dday);
    if (m.tags.indexOf('low') >= 0) out.push(m.remaining === 0 ? '횟수 소진' : '잔여 ' + m.remaining + '회');
    if (m.tags.indexOf('unpaid') >= 0) out.push('미납');
    if (m.tags.indexOf('expired') >= 0) out.push('만료 ' + (m.age != null ? m.age + '일 경과' : ''));
    return out.join(' · ');
  }

  function buildAoa() {
    var rows = downloadRows();
    var head = ['이름', '연락처', '구분', '만료일', 'D-day', '잔여횟수', '미납금', '회원권·종목', '담당·메모', '보낼 문구'];
    var body = rows.map(function (m) {
      return [
        m.name,
        m.phone,
        categoryText(m),
        m.end || '',
        m.dday == null ? '' : (m.dday >= 0 ? 'D-' + m.dday : m.dday),
        m.remaining == null ? '' : m.remaining,
        m.unpaid || 0,
        m.product,
        m.note,
        renderMessage(m)
      ];
    });
    return [head].concat(body);
  }

  function buildAllAoa() {
    var head = ['이름', '연락처', '만료일', 'D-day', '잔여횟수', '미납금', '결제상태', '회원권·종목', '명단 포함', '구분', '담당·메모'];
    var base = strToNum(state.baseDate);
    var body = membersCache.map(function (m) {
      var dd = m.end ? (strToNum(m.end) - base) : null;
      return [
        m.name, m.phone, m.end || '',
        dd == null ? '' : (dd >= 0 ? 'D-' + dd : dd),
        m.remaining == null ? '' : m.remaining,
        m.unpaid || 0, m.statusText, m.product,
        m.included ? '포함' : '제외',
        m.tags.length ? categoryText(m) : '',
        m.note
      ];
    });
    return [head].concat(body);
  }

  function downloadXlsx() {
    var rows = downloadRows();
    if (!rows.length) { toast('받을 명단이 없습니다.'); return; }
    if (!window.XLSX) { downloadCsv(); return; }
    var wb = XLSX.utils.book_new();
    var ws = XLSX.utils.aoa_to_sheet(buildAoa());
    ws['!cols'] = [{ wch: 10 }, { wch: 15 }, { wch: 18 }, { wch: 12 }, { wch: 8 }, { wch: 9 }, { wch: 11 }, { wch: 18 }, { wch: 14 }, { wch: 62 }];
    XLSX.utils.book_append_sheet(wb, ws, '오늘 연락할 명단');
    var ws2 = XLSX.utils.aoa_to_sheet(buildAllAoa());
    ws2['!cols'] = [{ wch: 10 }, { wch: 15 }, { wch: 12 }, { wch: 8 }, { wch: 9 }, { wch: 11 }, { wch: 10 }, { wch: 18 }, { wch: 9 }, { wch: 18 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws2, '전체 분류표');
    XLSX.writeFile(wb, '오늘연락할명단_' + state.baseDate + '.xlsx');
    toast(rows.length + '명 명단을 엑셀로 저장했습니다');
  }

  function downloadCsv() {
    var aoa = buildAoa();
    var csv = aoa.map(function (r) {
      return r.map(function (c) {
        var s = String(c == null ? '' : c);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
    var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '오늘연락할명단_' + state.baseDate + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast('CSV로 저장했습니다');
  }

  /* ==================================================================
     9. 샘플 데이터 (가상, 기준일 기준으로 생성)
  ================================================================== */
  function sampleTable() {
    var names = ['김서연', '이준호', '박민지', '최유진', '정현우', '강다은', '윤지훈', '임채원', '한수빈', '오세린', '서지아', '남기훈', '문가영', '류준영', '홍채린', '신동현', '배수아', '권태윤', '조은비', '황지원', '송민서', '안재현', '전소민', '고유정'];
    var offs = [-240, -95, -61, -33, -21, -14, -9, -5, -3, -1, 0, 1, 2, 4, 6, 8, 11, 13, 16, 19, 25, 34, -7, -2];
    var products = ['필라테스 3개월', 'PT 20회', '요가 10회', '헬스 6개월', 'PT 10회', '필라테스 10회', 'PT 20회', '요가 20회', '헬스 3개월', '필라테스 6개월', 'PT 30회', '요가 10회', '헬스 1개월', 'PT 10회', '필라테스 3개월', '요가 20회', '헬스 6개월', 'PT 20회', '필라테스 10회', '요가 10회', 'PT 10회', '헬스 3개월', '필라테스 6개월', 'PT 20회'];
    var rems = [null, null, null, null, 2, 1, null, null, null, null, 0, null, 1, null, 2, null, null, 0, null, 1, null, null, null, 3];
    var unpaids = [0, 0, 120000, 0, 0, 0, 0, '90,000', 0, 250000, 0, 0, 0, 0, 0, 0, 150000, 0, 0, 0, 0, 0, 0, 0];
    var statuses = ['완납', '완납', '미납', '완납', '완납', '완납', '완납', '미납', '완납', '부분납', '완납', '완납', '완납', '완납', '완납', '완납', '미납', '완납', '완납', '완납', '완납', '완납', '완납', '완납'];
    var coaches = ['김코치', '이코치', '박강사', '', '정코치', '김코치', '', '이강사', '박강사', '', '정코치', '', '김코치', '이코치', '', '박강사', '정코치', '', '김코치', '', '이강사', '', '박강사', ''];

    var base = strToNum(state.baseDate);
    var head = ['이름', '연락처', '회원권', '시작일', '종료일', '잔여횟수', '결제금액', '미납금', '결제상태', '담당'];
    var rows = names.map(function (nm, i) {
      var endNum = base + offs[i];
      var startNum = endNum - (offs[i] > 0 ? 90 : 180);
      var phone = '010-' + String(2100 + i * 7).slice(-4) + '-' + String(3000 + i * 137).slice(-4);
      return [nm, phone, products[i], numToStr(startNum), numToStr(endNum),
        rems[i] == null ? '' : rems[i], '', unpaids[i], statuses[i], coaches[i]];
    });
    return gridToTable([head].concat(rows));
  }

  /* ==================================================================
     10. 이벤트 · 초기화
  ================================================================== */
  function bind() {
    /* 테마 */
    (function initTheme() {
      var saved = null;
      try { saved = localStorage.getItem('afm-theme'); } catch (e) { }
      var t = (saved === 'dark' || saved === 'light') ? saved
        : ((window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light');
      document.documentElement.setAttribute('data-theme', t);
      var btn = $('#themeBtn');
      if (btn) {
        btn.textContent = t === 'dark' ? '☀️' : '🌙';
        btn.setAttribute('aria-pressed', t === 'dark' ? 'true' : 'false');
        btn.addEventListener('click', function () {
          var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
          document.documentElement.setAttribute('data-theme', next);
          btn.textContent = next === 'dark' ? '☀️' : '🌙';
          btn.setAttribute('aria-pressed', next === 'dark' ? 'true' : 'false');
          try { localStorage.setItem('afm-theme', next); } catch (e) { }
        });
      }
    })();

    /* 파일 */
    var drop = $('#drop'), file = $('#file');
    drop.addEventListener('click', function () { file.click(); });
    drop.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); }
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('hot'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('hot'); });
    });
    drop.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) readFile(f);
    });
    file.addEventListener('change', function () {
      if (file.files && file.files[0]) readFile(file.files[0]);
      file.value = '';
    });

    /* 붙여넣기 */
    $('#pasteBtn').addEventListener('click', function () {
      var text = $('#paste').value;
      if (!text.trim()) { toast('먼저 엑셀에서 복사한 표를 붙여넣어 주세요'); $('#paste').focus(); return; }
      applyTable(parseDelimitedText(text), '붙여넣은 표');
    });

    /* 샘플 */
    $('#sampleBtn').addEventListener('click', function () {
      applyTable(sampleTable(), '샘플 명단(가상)');
    });

    /* 설정 */
    $('#baseDate').addEventListener('change', function () {
      var v = this.value;
      if (!v) return;
      state.baseDate = v;
      refresh(); renderTemplates();
    });
    $('#remTh').addEventListener('change', function () {
      var v = parseInt(this.value, 10);
      state.remThreshold = isNaN(v) ? 2 : Math.max(0, Math.min(50, v));
      savePrefs(); refresh(); renderTemplates();
    });
    $$('.seg [data-warn]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.warnDays = parseInt(b.getAttribute('data-warn'), 10) || 14;
        $$('.seg [data-warn]').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
        savePrefs(); refresh(); renderTemplates();
      });
    });
    $('#centerName').addEventListener('input', function () {
      state.centerName = this.value.trim(); savePrefs(); renderTemplates();
    });
    $('#optout').addEventListener('input', function () {
      state.optout = this.value.trim(); savePrefs(); renderTemplates();
    });
    $('#adFlag').addEventListener('change', function () {
      state.adFlag = this.checked; savePrefs(); renderTemplates();
    });

    /* 필터 */
    $('#chips').addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      state.filter = btn.getAttribute('data-f');
      renderChips(); renderList();
    });

    /* 명단 액션 */
    $('#mlist').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var idx = parseInt(btn.getAttribute('data-idx'), 10);
      var m = findMember(idx);
      if (!m) return;
      var act = btn.getAttribute('data-act');
      if (act === 'msg') copyText(renderMessage(m), m.name + '님 문구를 복사했어요');
      else if (act === 'phone') copyText(m.phone, m.name + '님 번호를 복사했어요');
      else if (act === 'show') {
        var pre = $('pre[data-prev="' + idx + '"]');
        if (!pre) return;
        if (pre.classList.contains('hide')) {
          pre.textContent = renderMessage(m);
          pre.classList.remove('hide');
          btn.textContent = '문구 접기';
        } else {
          pre.classList.add('hide');
          btn.textContent = '문구 보기';
        }
      }
    });

    /* 다운로드 */
    $('#xlsxBtn').addEventListener('click', downloadXlsx);
    $('#csvBtn').addEventListener('click', downloadCsv);
    $('#copyAllBtn').addEventListener('click', function () {
      var rows = currentFiltered();
      if (!rows.length) { toast('복사할 명단이 없습니다'); return; }
      var text = rows.map(function (m) { return renderMessage(m); }).join('\n\n────────\n\n');
      copyText(text, rows.length + '명 문구를 복사했어요 (카톡에 순서대로 붙여넣기)');
    });

    /* 매핑 수정 */
    $('#mapGrid').addEventListener('change', function (e) {
      var sel = e.target.closest('select[data-map]');
      if (!sel) return;
      var k = sel.getAttribute('data-map');
      var v = sel.value === '' ? null : parseInt(sel.value, 10);
      // 같은 열 중복 방지
      if (v != null) {
        Object.keys(state.mapping).forEach(function (other) {
          if (other !== k && state.mapping[other] === v) state.mapping[other] = null;
        });
      }
      state.mapping[k] = v;
      refresh(); renderTemplates();
    });

    /* 템플릿 편집 */
    $('#tplBox').addEventListener('input', function (e) {
      var ta = e.target.closest('textarea[data-tpl]');
      if (!ta) return;
      state.templates[ta.getAttribute('data-tpl')] = ta.value;
      savePrefs();
      // 미리보기만 갱신 (포커스 유지)
      var wrap = ta.closest('.tpl');
      var sampleKey = ta.getAttribute('data-tpl');
      var sample = listCache.filter(function (m) { return m.kind === sampleKey; })[0];
      var pre = wrap && wrap.querySelector('pre.preview');
      if (sample && pre) pre.textContent = renderMessage(sample);
    });
    $('#tplBox').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-reset]');
      if (!btn) return;
      var k = btn.getAttribute('data-reset');
      state.templates[k] = DEFAULT_TEMPLATES[k];
      savePrefs(); renderTemplates(); toast('기본 문구로 되돌렸습니다');
    });
  }

  function init() {
    loadPrefs();
    bind();
    $('#baseDate').value = state.baseDate;
    $('#remTh').value = state.remThreshold;
    $('#centerName').value = state.centerName;
    $('#optout').value = state.optout;
    $('#adFlag').checked = state.adFlag;
    $$('.seg [data-warn]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(parseInt(b.getAttribute('data-warn'), 10) === state.warnDays));
    });
    renderTemplates();

    /* 테스트용 API */
    window.__memberCare = {
      parseDelimitedText: parseDelimitedText,
      gridToTable: gridToTable,
      parseDateCell: parseDateCell,
      parseNum: parseNum,
      detectMapping: detectMapping,
      buildMembers: buildMembers,
      classify: classify,
      renderMessage: renderMessage,
      sampleTable: sampleTable,
      state: state,
      refresh: refresh,
      getList: function () { return listCache; },
      getMembers: function () { return membersCache; }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
