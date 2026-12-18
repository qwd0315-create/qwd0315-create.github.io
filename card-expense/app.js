/*!
 * 법인카드 지출결의서 딸깍 — 오토플로우 계산소
 * 100% 브라우저 로컬 처리 (서버 전송 없음)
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
  function dotDate(s) { return s ? String(s).replace(/-/g, '.') : ''; }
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
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }
  function loadJSON(k, def) {
    try { var s = localStorage.getItem(k); return s ? JSON.parse(s) : def; } catch (e) { return def; }
  }
  function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function normKey(s) { return String(s == null ? '' : s).toLowerCase().replace(/[\s\u00a0]+/g, '').replace(/[()\[\]{}]/g, ''); }

  /* 금액 → 한글 (일금 ○○○원정) */
  var DIG = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
  var SMALL = ['', '십', '백', '천'];
  var UNIT = ['', '만', '억', '조', '경'];
  function groupKor(g) {
    var s = '';
    for (var i = 0; i < 4; i++) {
      var d = Math.floor(g / Math.pow(10, 3 - i)) % 10;
      if (d) s += DIG[d] + SMALL[3 - i];
    }
    return s;
  }
  function numToKorean(n) {
    n = Math.round(Math.abs(n || 0));
    if (n === 0) return '영';
    var groups = [];
    while (n > 0) { groups.push(n % 10000); n = Math.floor(n / 10000); }
    var out = '';
    for (var i = groups.length - 1; i >= 0; i--) {
      if (groups[i]) out += groupKor(groups[i]) + UNIT[i];
    }
    return out;
  }

  function maskCard(v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return '';
    if (s.indexOf('*') >= 0) return s; // 이미 가려진 번호는 그대로 둔다
    var d = s.replace(/[^0-9]/g, '');
    if (d.length >= 12) return d.slice(0, 4) + '-****-****-' + d.slice(-4);
    if (d.length >= 9) return d.slice(0, 4) + '-****-' + d.slice(-4);
    if (d.length >= 5) return d.slice(0, 2) + '**-**' + d.slice(-2);
    return s;
  }

  /* ==================================================================
     1. 설정 · 규칙 (localStorage)
  ================================================================== */
  var SET_KEY = 'ce_settings_v1', RULE_KEY = 'ce_rules_v1', THEME_KEY = 'ce_theme';
  var settings = loadJSON(SET_KEY, {
    cName: '', cBizNo: '', cCeo: '', cDept: '', cReq: '', cPurpose: '',
    ap1: '', ap2: '', ap3: ''
  });
  var rules = loadJSON(RULE_KEY, {});
  var SET_FIELDS = [
    { k: 'cName', id: 'cName' }, { k: 'cBizNo', id: 'cBizNo' }, { k: 'cCeo', id: 'cCeo' },
    { k: 'cDept', id: 'cDept' }, { k: 'cReq', id: 'cReq' }, { k: 'cPurpose', id: 'cPurpose' },
    { k: 'ap1', id: 'cAp1' }, { k: 'ap2', id: 'cAp2' }, { k: 'ap3', id: 'cAp3' }
  ];

  function initSettingsUI() {
    SET_FIELDS.forEach(function (f) {
      var el = $('#' + f.id);
      if (!el) return;
      el.value = settings[f.k] || '';
      el.addEventListener('input', function () {
        settings[f.k] = el.value.trim();
        saveJSON(SET_KEY, settings);
        if (state.preview) buildSheet();
      });
    });
  }

  /* ==================================================================
     2. 계정과목 · 키워드 사전
  ================================================================== */
  var ACCOUNTS = [
    { name: '접대비', keys: ['주점', '술집', '호프', '이자카야', '노래방', '골프', '스크린골프', '골프연습', '포차', '막걸리', '와인바', '위스키', '접대', '연회', '상견례', '바베큐', '바비큐'] },
    { name: '차량유지비', keys: ['주유', '주유소', 'GS칼텍스', 'SK에너지', 'S-OIL', '에쓰오일', '현대오일뱅크', '오일뱅크', '알뜰주유', '셀프주유', '하이패스', '통행료', '톨게이트', '주차', '파킹', '세차', '정비', '카센터', '타이어', '오토오아시스', '블루핸즈', '스피드메이트', '렌터카', '쏘카', '그린카', '엔진오일'] },
    { name: '여비교통비', keys: ['택시', '카카오T', '카카오t', '우버', 'KTX', 'SRT', '코레일', '기차', '철도', '항공', '대한항공', '아시아나', '제주항공', '진에어', '티웨이', '에어부산', '에어서울', '버스', '고속버스', '시외버스', '지하철', '티머니', '캐시비', '공항', '호텔', '모텔', '리조트', '펜션', '숙박', '게스트하우스', '여행사', '하나투어', '모두투어'] },
    { name: '통신비', keys: ['KT', 'SKT', 'SK텔레콤', 'LG유플러스', '유플러스', '텔레콤', '통신요금', '통신비', '인터넷요금', '휴대폰', '핸드폰', '알뜰폰', '헬로모바일', '모바일요금', '브로드밴드'] },
    { name: '도서인쇄비', keys: ['교보문고', '영풍문고', '반디앤루니스', '예스24', '알라딘', '서점', '도서', '책방', '인쇄', '출력', '프린트', '명함', '북스캔', '복사'] },
    { name: '교육훈련비', keys: ['교육', '세미나', '강의', '학원', '클래스', '연수', '워크숍', '컨퍼런스', '인프런', '클래스101', '패스트캠퍼스', '스파르타'] },
    { name: '광고선전비', keys: ['네이버', '구글', 'google', '메타', '페이스북', '인스타', '광고', '애드', '쿠팡애즈', '배너', '현수막', '전단', '홍보', '프로모션'] },
    { name: '지급수수료', keys: ['택배', 'CJ대한통운', '롯데택배', '한진', '우체국', '배송', '수수료', '대행', '번역', '법무', '세무', '회계', '컨설팅', '구인', '채용', '구독', '정기결제', '클라우드', '노션', '슬랙', '줌'] },
    { name: '세금과공과', keys: ['국세', '지방세', '등기', '공과', '인지세', '면허', '협회비', '공제회', '보증보험'] },
    { name: '임차료', keys: ['임대', '월세', '코워킹', '공유오피스', '지점임차'] },
    { name: '수선비', keys: ['수리', '보수', '유지보수', '교체', '에어컨설치', '시설'] },
    { name: '소모품비', keys: ['다이소', '오피스디포', '알파문구', '문구', '사무용품', '소모품', '토너', '잉크', '복사용지', 'A4용지', '배터리', '생필품', '정리함', '스테이플러', '이케아', '청소용품', '화장지'] },
    { name: '복리후생비', keys: ['스타벅스', '커피', '카페', '이디야', '투썸', '메가커피', '컴포즈', '빽다방', '파리바게', '뚜레쥬르', '베이커리', '김밥', '분식', '국밥', '백반', '한식', '중식', '일식', '돈까스', '돈가스', '치킨', '피자', '버거', '맥도날드', '롯데리아', '서브웨이', '샐러드', '도시락', '식당', '음식점', '푸드', '구내식당', '정육', '삼겹', '고기', '뷔페', '편의점', 'GS25', '세븐일레븐', '이마트24', '간식', '마트', '과일', '주스', '본죽', '한솔'] }
  ];
  var ACC_NAMES = ACCOUNTS.map(function (a) { return a.name; }).concat(['미분류']);

  var VAT_HINT = {
    '복리후생비': { code: '불공제 참고', cls: 'chk' },
    '접대비': { code: '불공제', cls: 'out' },
    '차량유지비': { code: '불공제 참고', cls: 'out' },
    '여비교통비': { code: '면세/불공제 참고', cls: 'chk' },
    '통신비': { code: '공제 참고', cls: 'in' },
    '소모품비': { code: '공제 참고', cls: 'in' },
    '도서인쇄비': { code: '공제 참고', cls: 'in' },
    '지급수수료': { code: '공제 참고', cls: 'in' },
    '광고선전비': { code: '공제 참고', cls: 'in' },
    '교육훈련비': { code: '공제 참고', cls: 'in' },
    '세금과공과': { code: '확인 필요', cls: 'chk' },
    '임차료': { code: '공제 참고', cls: 'in' },
    '수선비': { code: '공제 참고', cls: 'in' },
    '미분류': { code: '확인 필요', cls: 'chk' }
  };
  function vatHint(acc) { return VAT_HINT[acc] || { code: '확인 필요', cls: 'chk' }; }

  function isShortAscii(k) { return /^[a-z0-9\-.+]+$/.test(k) && k.length <= 4; }

  function matchAccount(merchant, industry) {
    var key = normKey(merchant);
    if (key && rules[key]) return { account: rules[key], from: 'rule' };
    var hay = (String(merchant || '') + ' ' + String(industry || '')).toLowerCase();
    var hayNS = hay.replace(/[\s\u00a0]+/g, '');
    for (var i = 0; i < ACCOUNTS.length; i++) {
      var acc = ACCOUNTS[i];
      for (var j = 0; j < acc.keys.length; j++) {
        var k = acc.keys[j];
        var kn = k.toLowerCase().replace(/[\s\u00a0]+/g, '');
        if (isShortAscii(kn)) {
          var re = new RegExp('(^|[^a-z0-9])' + kn.replace(/[-.+]/g, '\\$&') + '([^a-z0-9]|$)');
          if (re.test(hay)) return { account: acc.name, from: 'keyword' };
        } else if (hayNS.indexOf(kn) >= 0) {
          return { account: acc.name, from: 'keyword' };
        }
      }
    }
    return { account: '미분류', from: 'none' };
  }

  /* ==================================================================
     3. 값 파싱 (날짜 · 금액)
  ================================================================== */
  function parseDateTime(v) {
    var out = { date: '', time: '' };
    if (v == null || v === '') return out;
    if (v instanceof Date && !isNaN(v)) {
      out.date = v.getFullYear() + '-' + pad2(v.getMonth() + 1) + '-' + pad2(v.getDate());
      if (v.getHours() || v.getMinutes()) out.time = pad2(v.getHours()) + ':' + pad2(v.getMinutes());
      return out;
    }
    if (typeof v === 'number' && isFinite(v)) {
      if (v > 20000 && v < 80000) { // 엑셀 시리얼
        var dt = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
        out.date = dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
        var frac = v - Math.floor(v);
        if (frac > 0.0007) {
          var mins = Math.round(frac * 1440);
          out.time = pad2(Math.floor(mins / 60) % 24) + ':' + pad2(mins % 60);
        }
        return out;
      }
      return out;
    }
    var s = String(v).trim();
    if (!s) return out;
    var m = s.match(/(\d{4})\s*[-.\/년]\s*(\d{1,2})\s*[-.\/월]\s*(\d{1,2})/);
    if (m) {
      out.date = m[1] + '-' + pad2(+m[2]) + '-' + pad2(+m[3]);
    } else if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) {
      out.date = m[1] + '-' + m[2] + '-' + m[3];
    } else if ((m = s.match(/^(\d{1,2})\s*[-.\/]\s*(\d{1,2})\s*$/))) {
      out.date = String(new Date().getFullYear()) + '-' + pad2(+m[1]) + '-' + pad2(+m[2]);
    }
    var t = s.match(/(\d{1,2}):(\d{2})/);
    if (t) out.time = pad2(+t[1]) + ':' + t[2];
    return out;
  }

  function parseNum(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).trim();
    if (!s) return null;
    var neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /-$/.test(s);
    s = s.replace(/[^0-9.]/g, '');
    if (!s) return null;
    var n = parseFloat(s);
    if (!isFinite(n)) return null;
    return neg ? -n : n;
  }

  /* ==================================================================
     4. 표 파싱 (파일 · 붙여넣기)
  ================================================================== */
  function splitLines(text) {
    return String(text).replace(/\r\n?/g, '\n').split('\n').filter(function (l) { return l.trim() !== ''; });
  }
  function splitCsvLine(line) {
    var out = [], cur = '', inQ = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (inQ) {
        if (ch === '"') {
          if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false;
        } else cur += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(function (c) { return c.trim(); });
  }

  function parseDelimitedText(text) {
    var lines = splitLines(text);
    if (!lines.length) return { header: [], rows: [] };
    // 구분자 판별: 첫 줄이 아니라 앞부분 20줄 전체에서 가장 많이 나온 구분자를 쓴다
    // (카드사 파일은 '○카드 이용대금 명세서' 같은 안내 줄이 표보다 먼저 오는 경우가 많다)
    var probe = lines.slice(0, 20);
    var tabs = 0, commas = 0, semis = 0;
    probe.forEach(function (l) {
      tabs += (l.match(/\t/g) || []).length;
      commas += (l.match(/,/g) || []).length;
      semis += (l.match(/;/g) || []).length;
    });
    var delim = '';
    if (tabs > 0 && tabs >= commas && tabs >= semis) delim = '\t';
    else if (commas > 0 && commas >= semis) delim = ',';
    else if (semis > 0) delim = ';';
    else if (probe.some(function (l) { return /\s{2,}/.test(l); })) delim = 'MULTI';
    else delim = '\t';

    var grid = lines.map(function (line) {
      if (delim === 'MULTI') return line.trim().split(/\s{2,}/).map(function (c) { return c.trim(); });
      if (delim === ',') return splitCsvLine(line);
      return line.split(delim).map(function (c) { return c.trim().replace(/^"|"$/g, ''); });
    });
    return gridToTable(grid);
  }

  var HDR_WORDS = ['이용', '가맹', '금액', '일자', '일시', '카드', '부서', '사용자', '업종', '부가세', '승인', '거래', '상호', '참고', '비고', '사용일', '결제', '청구', '이용자'];
  function headerScore(row) {
    var score = 0, nonEmpty = 0;
    (row || []).forEach(function (c) {
      var s = String(c == null ? '' : c).trim();
      if (!s) return;
      nonEmpty++;
      for (var i = 0; i < HDR_WORDS.length; i++) {
        if (s.indexOf(HDR_WORDS[i]) >= 0) { score += 3; break; }
      }
      if (/^[\d,.\-\s]+$/.test(s)) score -= 1;
    });
    if (nonEmpty >= 3) score += 2;
    return score;
  }

  function repairRow(cells, width) {
    var a = cells.slice();
    var guard = 0;
    while (a.length > width && guard++ < 60) {
      var done = false;
      for (var j = a.length - 2; j >= 0; j--) {
        var x = String(a[j]).trim(), y = String(a[j + 1]).trim();
        if (/^\d{1,3}(,\d{3})*$/.test(x) && /^\d{3}$/.test(y)) {
          a.splice(j, 2, x + ',' + y);
          done = true;
          break;
        }
      }
      if (!done) break;
    }
    return a;
  }

  function gridToTable(grid) {
    grid = grid.filter(function (r) {
      return r.some(function (c) { return String(c == null ? '' : c).trim() !== ''; });
    });
    if (!grid.length) return { header: [], rows: [] };

    var best = -1, bestScore = 0;
    var lim = Math.min(grid.length, 15);
    for (var i = 0; i < lim; i++) {
      var sc = headerScore(grid[i]);
      if (sc > bestScore) { bestScore = sc; best = i; }
    }

    var header, body;
    if (bestScore >= 5 && best >= 0) {
      header = (grid[best] || []).map(function (c, k) {
        var s = String(c == null ? '' : c).trim();
        return s || ('열' + (k + 1));
      });
      body = grid.slice(best + 1);
    } else {
      var width0 = grid.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
      header = [];
      for (var j = 0; j < width0; j++) header.push('열' + (j + 1));
      body = grid.slice(0);
    }
    var width = header.length;
    var rows = body.map(function (r) {
      var a = repairRow(r, width).slice(0, width);
      while (a.length < width) a.push('');
      return a;
    }).filter(function (r) {
      return r.some(function (c) { return String(c == null ? '' : c).trim() !== ''; });
    });
    return { header: header, rows: rows };
  }

  /* ==================================================================
     5. 열 자동 인식
  ================================================================== */
  var FIELDS = [
    { key: 'date', label: '이용일시', req: true, hints: ['이용일시', '이용일자', '거래일시', '거래일자', '승인일시', '승인일자', '사용일자', '사용일시', '매출일자', '이용날짜', '승인날짜', '거래일', '일시', '일자', '날짜', '사용일'] },
    { key: 'merchant', label: '가맹점명', req: true, hints: ['가맹점명', '가맹점', '이용가맹점', '사용처', '이용처', '상호명', '상호', '업체명', '거래처'] },
    { key: 'amount', label: '이용금액', req: true, hints: ['이용금액', '승인금액', '사용금액', '결제금액', '거래금액', '이용대금', '청구금액', '금액'] },
    { key: 'vat', label: '부가세', req: false, hints: ['부가세액', '부가세', '세액', '세금', 'vat'] },
    { key: 'industry', label: '업종/참고', req: false, hints: ['가맹점업종', '업종명', '업종', '취급업종', '업태', '분류', '참고'] },
    { key: 'card', label: '카드번호', req: false, hints: ['카드번호', '이용카드', '카드no', '카드', '승인카드'] },
    { key: 'user', label: '사용자', req: false, hints: ['사용자명', '사용자', '이용자명', '이용자', '사원명', '카드소지자', '소지자', '직원명', '성명', '이름'] },
    { key: 'dept', label: '부서', req: false, hints: ['부서명', '부서', '소속', '팀명', '팀', '조직'] }
  ];

  function detectMap(header) {
    var used = {};
    var map = {};
    FIELDS.forEach(function (f) {
      var bestIdx = -1, bestScore = -1;
      header.forEach(function (h, i) {
        if (used[i]) return;
        var nh = String(h).toLowerCase().replace(/[\s\u00a0]+/g, '');
        f.hints.forEach(function (hint, hi) {
          var nhint = hint.toLowerCase().replace(/[\s\u00a0]+/g, '');
          var sc = -1;
          if (nh === nhint) sc = 2000 - hi;
          else if (nh.indexOf(nhint) === 0) sc = 1200 - hi - Math.abs(nh.length - nhint.length);
          else if (nh.indexOf(nhint) >= 0) sc = 700 - hi - Math.abs(nh.length - nhint.length);
          if (sc > bestScore) { bestScore = sc; bestIdx = i; }
        });
      });
      if (bestIdx >= 0 && bestScore > 0) {
        map[f.key] = bestIdx;
        used[bestIdx] = true;
      } else {
        map[f.key] = -1;
      }
    });
    return map;
  }

  /* ==================================================================
     6. 상태 · 데이터 만들기
  ================================================================== */
  var state = {
    header: [], raw: [], rows: [], map: {}, source: '',
    filters: { dept: '', from: '', to: '', acc: '' },
    mask: true, preview: false
  };
  var RE_TOTAL = /^(합\s*계|소\s*계|총\s*계|누\s*계|total|계$)/i;

  function cell(row, idx) {
    if (idx == null || idx < 0) return '';
    var v = row[idx];
    return v == null ? '' : v;
  }

  function buildRows() {
    var map = state.map;
    var rows = [];
    state.raw.forEach(function (r) {
      var merchant = String(cell(r, map.merchant) || '').trim();
      if (!merchant) return;
      if (RE_TOTAL.test(merchant.replace(/\s+/g, ''))) return;
      var amount = parseNum(cell(r, map.amount));
      if (amount == null) return;
      var dt = parseDateTime(cell(r, map.date));
      var industry = String(cell(r, map.industry) || '').trim();
      var cardRaw = String(cell(r, map.card) || '').trim();
      var user = String(cell(r, map.user) || '').trim();
      var dept = String(cell(r, map.dept) || '').trim() || settings.cDept || '';
      var vatRaw = cell(r, map.vat);
      var vat = parseNum(vatRaw);
      if (vat != null && amount && Math.abs(vat) > Math.abs(amount)) vat = null;
      var cls = matchAccount(merchant, industry);
      var badDate = !dt.date;
      rows.push({
        id: rows.length + 1,
        no: 0,
        date: dt.date,
        time: dt.time,
        merchant: merchant,
        industry: industry,
        amount: amount,
        vat: vat,
        cardRaw: cardRaw,
        user: user,
        dept: dept,
        account: cls.account,
        autoAccount: cls.account,
        edited: false,
        from: cls.from,
        cancel: amount < 0,
        badDate: badDate
      });
    });

    rows.sort(function (a, b) {
      var ka = (a.date || '9999-99-99') + ' ' + (a.time || '');
      var kb = (b.date || '9999-99-99') + ' ' + (b.time || '');
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
    rows.forEach(function (r, i) { r.no = i + 1; r.id = i + 1; });
    state.rows = rows;
  }

  function applyTable(header, rows, source) {
    state.header = header;
    state.raw = rows;
    state.source = source || '';
    state.map = detectMap(header);
    buildRows();
    if (!state.rows.length) {
      toast('카드 사용내역 줄을 찾지 못했습니다. 열 연결을 확인해 주세요.');
      $('#step2').hidden = false;
      $('#step3').hidden = true;
      $('#step4').hidden = true;
      renderMap();
      return;
    }
    resetFilters();
    renderMap();
    renderAll();
    $('#step2').hidden = false;
    $('#step3').hidden = false;
    $('#step4').hidden = false;
    $('#step2').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function remakeRows() {
    buildRows();
    resetFilters();
    renderAll();
  }

  function resetFilters() {
    var dates = state.rows.map(function (r) { return r.date; }).filter(Boolean).sort();
    state.filters = {
      dept: '',
      acc: '',
      from: dates.length ? dates[0] : '',
      to: dates.length ? dates[dates.length - 1] : ''
    };
    $('#fFrom').value = state.filters.from;
    $('#fTo').value = state.filters.to;
    $('#fAcc').value = '';
    renderDeptOptions();
  }

  function filtered() {
    var f = state.filters;
    return state.rows.filter(function (r) {
      if (f.dept && r.dept !== f.dept) return false;
      if (f.from && r.date && r.date < f.from) return false;
      if (f.to && r.date && r.date > f.to) return false;
      if (f.acc && r.account !== f.acc) return false;
      return true;
    });
  }

  function sumField(rows, key) {
    return rows.reduce(function (s, r) {
      var v = r[key];
      return s + (v == null || !isFinite(v) ? 0 : v);
    }, 0);
  }

  function depts() {
    var set = {};
    state.rows.forEach(function (r) { if (r.dept) set[r.dept] = 1; });
    return Object.keys(set).sort();
  }

  /* ==================================================================
     7. 화면 그리기
  ================================================================== */
  function renderDeptOptions() {
    var sel = $('#fDept');
    var cur = sel.value;
    var list = depts();
    var html = '<option value="">전체 부서</option>' + list.map(function (d) {
      return '<option value="' + esc(d) + '">' + esc(d) + '</option>';
    }).join('');
    sel.innerHTML = html;
    if (cur && list.indexOf(cur) >= 0) sel.value = cur;

    var dl = $('#deptList');
    if (!dl) {
      dl = document.createElement('datalist');
      dl.id = 'deptList';
      document.body.appendChild(dl);
    }
    dl.innerHTML = list.map(function (d) { return '<option value="' + esc(d) + '">'; }).join('');
  }

  function renderMap() {
    var grid = $('#mapGrid');
    var header = state.header;
    var html = FIELDS.map(function (f) {
      var idx = state.map[f.key];
      idx = (idx == null) ? -1 : idx;
      var opts = '<option value="-1">사용 안 함</option>' + header.map(function (h, i) {
        return '<option value="' + i + '"' + (i === idx ? ' selected' : '') + '>' + esc(h || ('열' + (i + 1))) + '</option>';
      }).join('');
      var badge = idx >= 0 ? '<span class="ok-chip">자동 인식</span>' : (f.req ? '<span class="warn-chip">필수</span>' : '<span class="small" style="color:var(--muted)">선택</span>');
      return '<div class="mapitem"><div class="k"><span>' + f.label + '</span>' + badge + '</div>' +
        '<select data-key="' + f.key + '">' + opts + '</select></div>';
    }).join('');
    grid.innerHTML = html;
    $('#mapSrc').textContent = state.source ? '(' + state.source + ' · ' + state.header.length + '개 열 · ' + state.raw.length + '줄)' : '';
    var missing = FIELDS.filter(function (f) { return f.req && (state.map[f.key] == null || state.map[f.key] < 0); });
    var warn = $('#mapWarn');
    if (missing.length) {
      warn.hidden = false;
      warn.textContent = '필수 열이 비어 있습니다: ' + missing.map(function (f) { return f.label; }).join(', ') + ' — 열을 직접 골라 주세요.';
    } else {
      warn.hidden = true;
    }
  }

  function renderChips() {
    var rows = filtered();
    var total = sumField(rows, 'amount');
    var vat = sumField(rows, 'vat');
    var unm = rows.filter(function (r) { return r.account === '미분류'; }).length;
    var dates = rows.map(function (r) { return r.date; }).filter(Boolean).sort();
    var period = dates.length ? (dotDate(dates[0]) + ' ~ ' + dotDate(dates[dates.length - 1])) : '—';
    $('#chips').innerHTML =
      '<div class="chip"><div class="l">건수</div><div class="v">' + rows.length + '건</div></div>' +
      '<div class="chip money"><div class="l">합계 금액</div><div class="v">' + fmtNum(total) + '원</div></div>' +
      '<div class="chip"><div class="l">부가세 합계</div><div class="v">' + (vat ? fmtNum(vat) + '원' : '—') + '</div></div>' +
      '<div class="chip un"><div class="l">미분류</div><div class="v">' + unm + '건</div></div>' +
      '<div class="chip"><div class="l">기간</div><div class="v" style="font-size:13px">' + period + '</div></div>';
  }

  function aggregate(rows) {
    var byAcc = {}, byDept = {};
    rows.forEach(function (r) {
      var a = byAcc[r.account] || (byAcc[r.account] = { n: 0, amt: 0, vat: 0 });
      a.n++; a.amt += r.amount; a.vat += (r.vat || 0);
      var d = r.dept || '(부서 없음)';
      var b = byDept[d] || (byDept[d] = { n: 0, amt: 0, vat: 0 });
      b.n++; b.amt += r.amount; b.vat += (r.vat || 0);
    });
    var total = sumField(rows, 'amount') || 1;
    var accArr = Object.keys(byAcc).map(function (k) {
      return { k: k, n: byAcc[k].n, amt: byAcc[k].amt, vat: byAcc[k].vat, p: byAcc[k].amt / total };
    }).sort(function (a, b) { return b.amt - a.amt; });
    var deptArr = Object.keys(byDept).map(function (k) {
      return { k: k, n: byDept[k].n, amt: byDept[k].amt, vat: byDept[k].vat, p: byDept[k].amt / total };
    }).sort(function (a, b) { return b.amt - a.amt; });
    return { acc: accArr, dept: deptArr, total: sumField(rows, 'amount'), vat: sumField(rows, 'vat') };
  }

  function renderAgg() {
    var rows = filtered();
    var ag = aggregate(rows);
    function box(title, arr) {
      var body = arr.map(function (x) {
        return '<tr><td>' + esc(x.k) + ' <span class="small" style="color:var(--muted)">' + x.n + '건</span></td>' +
          '<td class="r">' + fmtNum(x.amt) + '</td><td class="p">' + (x.p * 100).toFixed(1) + '%</td></tr>';
      }).join('');
      return '<div class="aggbox"><h4>' + title + '</h4><table class="mini">' + body +
        '<tr class="tot"><td>합계</td><td class="r">' + fmtNum(ag.total) + '</td><td class="p">100%</td></tr></table></div>';
    }
    $('#aggBox').innerHTML = box('계정과목별 집계', ag.acc) + box('부서별 집계', ag.dept);
  }

  function shortDate(r) {
    if (!r.date) return '—';
    return r.date.slice(5) + (r.time ? ' ' + r.time : '');
  }

  function renderTable() {
    var rows = filtered();
    var html = rows.map(function (r) {
      var h = vatHint(r.account);
      var accCls = 'acc';
      if (r.account === '미분류') accCls += ' un';
      else if (r.edited) accCls += ' changed';
      var opts = ACC_NAMES.map(function (a) {
        return '<option value="' + a + '"' + (a === r.account ? ' selected' : '') + '>' + a + '</option>';
      }).join('');
      var note = r.cancel ? '<span class="bg out">취소</span> ' : '';
      if (r.badDate) note += '<span class="bg chk">일자 확인</span>';
      return '<tr' + (r.cancel ? ' class="cancel"' : '') + '>' +
        '<td class="mid">' + r.no + '</td>' +
        '<td class="mid">' + shortDate(r) + '</td>' +
        '<td class="mer" title="' + esc(r.merchant) + '">' + esc(r.merchant) + '</td>' +
        '<td class="ind col-opt col-ind" title="' + esc(r.industry) + '">' + esc(r.industry || '—') + '</td>' +
        '<td class="num">' + fmtNum(r.amount) + '</td>' +
        '<td class="num">' + (r.vat == null ? '—' : fmtNum(r.vat)) + '</td>' +
        '<td><select class="' + accCls + '" data-id="' + r.id + '" aria-label="계정과목">' + opts + '</select></td>' +
        '<td><input class="dept" data-id="' + r.id + '" value="' + esc(r.dept) + '" list="deptList" placeholder="부서" aria-label="부서"></td>' +
        '<td class="cardno col-opt">' + esc(state.mask ? maskCard(r.cardRaw) : (r.cardRaw || '—')) + '</td>' +
        '<td class="col-opt"><span class="bg ' + h.cls + '">' + h.code + '</span> ' + note + '</td>' +
        '</tr>';
    }).join('');
    $('#tbody').innerHTML = html || '<tr><td colspan="10" style="padding:20px;text-align:center;color:var(--muted)">조건에 맞는 내역이 없습니다.</td></tr>';
    var unm = rows.filter(function (r) { return r.account === '미분류'; }).length;
    $('#tblFoot').innerHTML = rows.length + '건 표시 중 · 전체 ' + state.rows.length + '건' +
      (unm ? ' · <b style="color:var(--amber)">미분류 ' + unm + '건</b>은 가맹점 업종을 보고 직접 골라주세요.' : ' · 미분류 없음 👍');
  }

  function renderOutRange() {
    var rows = filtered();
    var dates = rows.map(function (r) { return r.date; }).filter(Boolean).sort();
    var period = dates.length ? (dotDate(dates[0]) + ' ~ ' + dotDate(dates[dates.length - 1])) : '—';
    var total = sumField(rows, 'amount');
    var txt = '인쇄·엑셀 대상: <b>' + period + '</b> · ' + (state.filters.dept ? esc(state.filters.dept) : '전체 부서') +
      ' · <b>' + rows.length + '건</b> · 합계 <b>' + fmtNum(total) + '원</b>';
    if (state.filters.acc) {
      txt += '<br><span style="color:var(--amber);font-weight:800">계정과목 ‘' + esc(state.filters.acc) + '’만 대상입니다. 전체로 만들려면 계정과목 필터를 ‘전체 계정’으로 바꾸세요.</span>';
    }
    $('#outRange').innerHTML = txt;
  }

  function renderAll() {
    renderChips();
    renderAgg();
    renderTable();
    renderOutRange();
    if (state.preview) buildSheet();
  }

  /* ==================================================================
     8. 지출결의서 (A4)
  ================================================================== */
  function buildSheet() {
    var rows = filtered();
    var total = sumField(rows, 'amount');
    var vatSum = sumField(rows, 'vat');
    var dates = rows.map(function (r) { return r.date; }).filter(Boolean).sort();
    var period = dates.length ? (dotDate(dates[0]) + ' ~ ' + dotDate(dates[dates.length - 1])) : '';
    var today = new Date();
    var docNo = 'CE-' + today.getFullYear() + pad2(today.getMonth() + 1) + pad2(today.getDate()) + '-' + pad2(rows.length);

    var apNames = [settings.ap1 || settings.cReq || '', settings.ap2 || '', settings.ap3 || ''];
    var apRow = apNames.map(function (n) { return '<td class="nm">' + esc(n) + '</td>'; }).join('');

    var items = rows.map(function (r) {
      var h = vatHint(r.account);
      var note = '';
      if (r.cancel) note = '취소';
      else if (r.account === '미분류') note = '확인';
      var name = r.merchant + (r.industry ? ' (' + r.industry + ')' : '');
      return '<tr>' +
        '<td class="c">' + r.no + '</td>' +
        '<td class="c">' + (r.date ? dotDate(r.date) : '—') + '</td>' +
        '<td>' + esc(name) + '</td>' +
        '<td class="c">' + esc(r.account) + '</td>' +
        '<td class="c">' + esc(state.mask ? maskCard(r.cardRaw) : (r.cardRaw || '—')) + '</td>' +
        '<td class="r">' + fmtNum(r.amount) + '</td>' +
        '<td class="r">' + (r.vat == null ? '—' : fmtNum(r.vat)) + '</td>' +
        '<td class="c">' + esc(note) + '</td>' +
        '</tr>';
    }).join('');

    var deptTxt = state.filters.dept || settings.cDept || '—';
    var html =
      '<div class="doc-top">' +
        '<div>' +
          '<div class="doc-title">지 출 결 의 서</div>' +
          '<div class="doc-sub">' + esc(settings.cName || '') + (settings.cName ? ' · ' : '') + '법인카드 사용분 정산</div>' +
        '</div>' +
        '<table class="apv">' +
          '<tr><th>기안</th><th>검토</th><th>승인</th></tr>' +
          '<tr><td class="sig"></td><td class="sig"></td><td class="sig"></td></tr>' +
          '<tr>' + apRow + '</tr>' +
        '</table>' +
      '</div>' +
      '<table class="meta">' +
        '<tr><th>회사명</th><td>' + esc(settings.cName || '') + '</td><th>사업자번호</th><td>' + esc(settings.cBizNo || '') + '</td></tr>' +
        '<tr><th>사용부서</th><td>' + esc(deptTxt) + '</td><th>작성일</th><td>' + dotDate(ymd(today)) + '</td></tr>' +
        '<tr><th>사용기간</th><td>' + esc(period) + '</td><th>신청인</th><td>' + esc(settings.cReq || '') + '</td></tr>' +
        '<tr><th>사용목적</th><td colspan="3">' + esc(settings.cPurpose || '법인카드 사용분 정산') + '</td></tr>' +
      '</table>' +
      '<table class="items">' +
        '<thead><tr><th style="width:8mm">연번</th><th style="width:22mm">이용일자</th><th>가맹점 (업종)</th>' +
        '<th style="width:22mm">계정과목</th><th style="width:32mm">결제카드</th><th style="width:22mm">금액</th>' +
        '<th style="width:18mm">부가세</th><th style="width:18mm">비고</th></tr></thead>' +
        '<tbody>' + (items || '<tr><td colspan="8" class="c">내역 없음</td></tr>') + '</tbody>' +
        '<tfoot><tr><td colspan="5" class="c">합 계</td><td class="r">' + fmtNum(total) + '</td><td class="r">' +
        (vatSum ? fmtNum(vatSum) : '—') + '</td><td class="c"></td></tr></tfoot>' +
      '</table>' +
      '<div class="amt">일금 <b>' + numToKorean(total) + '원정</b> &nbsp;(&#8361;' + fmtNum(total) + ')</div>' +
      '<div class="meta2"><div>첨부서류 : 법인카드 매출전표 사본 1부</div><div>문서번호 : ' + esc(docNo) + '</div></div>' +
      '<div class="sign">위와 같이 지출결의서를 제출합니다.<br><br>신청인 : ' + esc(settings.cReq || '') + ' &nbsp;&nbsp;(인)</div>' +
      '<div class="warnbox">부가세 참고 표시는 계정과목 기준의 일반적인 안내이며 판단이 아닙니다. 실제 매입세액 공제 여부와 신고는 회사 규정과 세무대리인 판단이 우선합니다.</div>' +
      '<div class="foot">본 서식은 참고용 표준 양식입니다. 회사 회계 규정과 지정 서식이 있으면 그것을 우선하세요. · 오토플로우 계산소 지출결의서 딸깍 (브라우저 로컬 처리)</div>';

    $('#sheet').innerHTML = html;
  }

  /* ==================================================================
     9. 엑셀 · CSV 내보내기
  ================================================================== */
  function buildSummaryAoa(rows) {
    var ag = aggregate(rows);
    var dates = rows.map(function (r) { return r.date; }).filter(Boolean).sort();
    var period = dates.length ? (dotDate(dates[0]) + ' ~ ' + dotDate(dates[dates.length - 1])) : '';
    var today = ymd(new Date());
    var aoa = [
      ['법인카드 지출결의서 집계'],
      [],
      ['회사명', settings.cName || ''],
      ['사업자등록번호', settings.cBizNo || ''],
      ['사용부서', state.filters.dept || '전체'],
      ['사용기간', period],
      ['작성일', today],
      [],
      ['건수', rows.length, '합계금액', ag.total, '부가세 합계', ag.vat],
      [],
      ['계정과목별 집계'],
      ['계정과목', '건수', '금액', '부가세', '비중(%)']
    ];
    ag.acc.forEach(function (x) {
      aoa.push([x.k, x.n, x.amt, x.vat, Math.round(x.p * 1000) / 10]);
    });
    aoa.push(['합계', rows.length, ag.total, ag.vat, 100]);
    aoa.push([]);
    aoa.push(['부서별 집계']);
    aoa.push(['부서', '건수', '금액', '부가세']);
    ag.dept.forEach(function (x) { aoa.push([x.k, x.n, x.amt, x.vat]); });
    aoa.push(['합계', rows.length, ag.total, ag.vat]);
    aoa.push([]);
    aoa.push(['참고', '부가세 공제 여부는 회사 규정과 세무대리인 판단이 우선입니다. 이 파일은 참고 자료이며 세무·회계 자문이 아닙니다.']);
    return aoa;
  }

  function buildDetailAoa(rows) {
    var aoa = [['연번', '이용일시', '가맹점', '업종/참고', '이용금액', '부가세', '계정과목', '부서', '카드번호', '사용자', '부가세 참고', '비고']];
    rows.forEach(function (r) {
      aoa.push([
        r.no,
        (r.date || '') + (r.time ? ' ' + r.time : ''),
        r.merchant,
        r.industry,
        r.amount,
        r.vat == null ? '' : r.vat,
        r.account,
        r.dept,
        state.mask ? maskCard(r.cardRaw) : r.cardRaw,
        r.user,
        vatHint(r.account).code,
        r.cancel ? '취소' : (r.account === '미분류' ? '확인' : '')
      ]);
    });
    aoa.push([]);
    aoa.push(['합계', '', '', '', sumField(rows, 'amount'), sumField(rows, 'vat'), '', '', '', '', '', '']);
    return aoa;
  }

  function buildRuleAoa() {
    var aoa = [['계정과목', '기본 키워드', '부가세 참고']];
    ACCOUNTS.forEach(function (a) {
      aoa.push([a.name, a.keys.join(', '), vatHint(a.name).code]);
    });
    aoa.push(['미분류', '(어느 키워드에도 걸리지 않은 가맹점)', '확인 필요']);
    return aoa;
  }

  function setCols(ws, widths) {
    ws['!cols'] = widths.map(function (w) { return { wch: w }; });
  }

  function downloadXlsx() {
    var rows = filtered();
    if (!rows.length) { toast('내보낼 내역이 없습니다.'); return; }
    if (!window.XLSX) { downloadCsv(); return; }
    try {
      var wb = XLSX.utils.book_new();

      var ws1 = XLSX.utils.aoa_to_sheet(buildSummaryAoa(rows));
      setCols(ws1, [26, 12, 16, 14, 16, 14]);
      XLSX.utils.book_append_sheet(wb, ws1, '요약·집계');

      var ws2 = XLSX.utils.aoa_to_sheet(buildDetailAoa(rows));
      setCols(ws2, [6, 18, 30, 18, 13, 11, 13, 13, 20, 11, 16, 12]);
      XLSX.utils.book_append_sheet(wb, ws2, '상세 내역');

      var ws3 = XLSX.utils.aoa_to_sheet(buildRuleAoa());
      setCols(ws3, [14, 90, 18]);
      XLSX.utils.book_append_sheet(wb, ws3, '분류 기준');

      var d = new Date();
      var name = '지출결의서_집계_' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.xlsx';
      XLSX.writeFile(wb, name);
      toast('집계 엑셀 3개 시트를 내려받았습니다.');
    } catch (e) {
      downloadCsv();
    }
  }

  function downloadCsv() {
    var rows = filtered();
    if (!rows.length) { toast('내보낼 내역이 없습니다.'); return; }
    var aoa = buildDetailAoa(rows);
    var csv = aoa.map(function (r) {
      return r.map(function (c) {
        var s = String(c == null ? '' : c);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
    var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    var d = new Date();
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '지출결의서_상세내역_' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast('상세 내역 CSV를 내려받았습니다.');
  }

  /* ==================================================================
     10. 샘플 데이터 (가상)
  ================================================================== */
  function sampleTable() {
    var header = ['이용일시', '가맹점명', '업종', '이용금액', '부가세', '카드번호', '사용자', '부서'];
    var C1 = '5310-1234-5678-9012', C2 = '5409-8765-4321-3456', C3 = '9430-1122-3344-5566', C4 = '5310-9988-7766-5500';
    var raw = [
      ['스타벅스 강남2호점', '커피전문점', 12000, 1091, C1, '김경리', '경영지원팀', '08:52'],
      ['김밥천국 역삼점', '분식', 8500, 773, C1, '김경리', '경영지원팀', '12:31'],
      ['카카오T 택시', '택시운송', 14300, 0, C2, '이영업', '영업1팀', '09:14'],
      ['GS칼텍스 셀프주유소', '주유소', 78000, 7091, C2, '이영업', '영업1팀', '18:40'],
      ['다이소 강남점', '생활용품', 23400, 2127, C1, '김경리', '경영지원팀', '10:05'],
      ['한우마을 정육식당', '한식', 156000, 14182, C4, '박대표', '경영지원팀', '19:22'],
      ['교보문고 광화문점', '서점', 47000, 4273, C3, '최개발', '개발팀', '11:12'],
      ['코레일 KTX 서울역', '철도운송', 59800, 0, C2, '이영업', '영업1팀', '15:30'],
      ['KT 통신요금', '통신', 55000, 5000, C1, '김경리', '경영지원팀', '09:02'],
      ['서브웨이 역삼점', '패스트푸드', 9800, 891, C3, '최개발', '개발팀', '13:47'],
      ['노래방 스타', '노래방', 88000, 8000, C4, '박대표', '경영지원팀', '21:15'],
      ['오피스디포 강남', '사무용품', 64300, 5845, C1, '김경리', '경영지원팀', '10:20'],
      ['하이패스 충전', '통행료', 30000, 0, C2, '이영업', '영업1팀', '16:05'],
      ['본죽 선릉점', '죽전문점', 11000, 1000, C1, '김경리', '경영지원팀', '12:10'],
      ['네이버 광고', '광고대행', 330000, 30000, C4, '정마케팅', '마케팅팀', '17:44'],
      ['이디야커피 삼성점', '커피전문점', 6500, 591, C3, '최개발', '개발팀', '08:30'],
      ['대한항공 김포지점', '항공운송', 187000, 0, C2, '이영업', '영업1팀', '14:00'],
      ['알파문구 강남', '문구', 18600, 1691, C1, '김경리', '경영지원팀', '11:33'],
      ['서울골프연습장', '스포츠시설', 120000, 10909, C4, '박대표', '경영지원팀', '19:50'],
      ['GS25 역삼점', '편의점', 4300, 391, C3, '최개발', '개발팀', '09:41'],
      ['CJ대한통운 택배', '택배', 5500, 500, C1, '김경리', '경영지원팀', '13:15'],
      ['파리바게뜨 강남', '베이커리', 15000, 1364, C4, '정마케팅', '마케팅팀', '12:05'],
      ['역삼공영주차장', '주차장', 9000, 0, C2, '이영업', '영업1팀', '18:20'],
      ['한빛물산(주)', '도매업', 250000, 22727, C1, '김경리', '경영지원팀', '10:00'],
      ['예스24', '인터넷서점', 32400, 2945, C3, '최개발', '개발팀', '15:28'],
      ['인프런', '온라인교육', 99000, 9000, C3, '최개발', '개발팀', '11:11'],
      ['뚜레쥬르 삼성점', '베이커리', 13500, 1227, C1, '김경리', '경영지원팀', '12:45'],
      ['대성상사', '기타', 45000, 4091, C4, '정마케팅', '마케팅팀', '09:30'],
      ['스타벅스 강남2호점', '커피전문점', 21000, 1909, C1, '김경리', '경영지원팀', '16:00'],
      ['청기와 포차', '주점', 68000, 6182, C4, '박대표', '경영지원팀', '20:10']
    ];
    var today = new Date();
    var n = raw.length;
    var rows = raw.map(function (r, i) {
      var offset = Math.round((n - 1 - i) * 17 / (n - 1));
      var d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      var stamp = ymd(d) + ' ' + r[7];
      return [stamp, r[0], r[1], r[2], r[3], r[4], r[5], r[6]];
    });
    return { header: header, rows: rows };
  }

  /* ==================================================================
     11. 파일 읽기
  ================================================================== */
  function readArrayBuffer(file, cb) {
    var reader = new FileReader();
    reader.onload = function () { cb(new Uint8Array(reader.result)); };
    reader.onerror = function () { toast('파일을 읽지 못했습니다.'); };
    reader.readAsArrayBuffer(file);
  }

  function decodeText(buf) {
    var txt;
    try { txt = new TextDecoder('utf-8', { fatal: false }).decode(buf); } catch (e) { txt = ''; }
    if (!txt || txt.indexOf('\ufffd') >= 0) {
      try {
        var alt = new TextDecoder('euc-kr').decode(buf);
        if (alt && alt.indexOf('\ufffd') < 0) return alt;
      } catch (e) {}
    }
    return txt;
  }

  function handleFile(file) {
    if (!file) return;
    var name = file.name || '파일';
    var isCsv = /\.csv$/i.test(name) || /csv/i.test(file.type || '');
    readArrayBuffer(file, function (bytes) {
      if (isCsv) {
        var text = decodeText(bytes);
        var t = parseDelimitedText(text);
        if (!t.header.length) { toast('CSV에서 표를 찾지 못했습니다.'); return; }
        applyTable(t.header, t.rows, name);
        return;
      }
      if (!window.XLSX) { toast('엑셀 라이브러리를 불러오지 못했습니다. CSV로 저장해 올려주세요.'); return; }
      var wb;
      try { wb = XLSX.read(bytes, { type: 'array', cellDates: true }); }
      catch (e) { toast('엑셀을 열지 못했습니다. 비밀번호가 걸린 파일은 암호를 풀어 주세요.'); return; }
      var cands = wb.SheetNames.map(function (sn) {
        var ws = wb.Sheets[sn];
        var ref = ws && ws['!ref'];
        var rowsN = 0, colsN = 0;
        if (ref) {
          try {
            var rg = XLSX.utils.decode_range(ref);
            rowsN = rg.e.r - rg.s.r + 1;
            colsN = rg.e.c - rg.s.c + 1;
          } catch (e) {}
        }
        return { name: sn, ws: ws, score: rowsN * 10 + colsN };
      }).sort(function (a, b) { return b.score - a.score; });
      if (!cands.length) { toast('시트를 찾지 못했습니다.'); return; }

      // 여러 시트가 있으면 '이용일시·가맹점·금액'을 실제로 찾을 수 있는 시트를 고른다
      var pick = null;
      for (var si = 0; si < cands.length; si++) {
        var aoa;
        try {
          aoa = XLSX.utils.sheet_to_json(cands[si].ws, { header: 1, raw: true, defval: '', blankrows: false });
        } catch (e) { continue; }
        var tb = gridToTable(aoa);
        if (!tb.header.length || !tb.rows.length) continue;
        var mm = detectMap(tb.header);
        var okSheet = mm.date >= 0 && mm.merchant >= 0 && mm.amount >= 0;
        if (!pick) pick = { t: tb, name: cands[si].name };
        if (okSheet) { pick = { t: tb, name: cands[si].name }; break; }
      }
      if (!pick) { toast('표를 찾지 못했습니다. 첫 줄에 열 이름이 있는지 확인해 주세요.'); return; }
      var src = name + (cands.length > 1 ? ' · ' + pick.name : '');
      applyTable(pick.t.header, pick.t.rows, src);
    });
  }

  /* ==================================================================
     12. 이벤트
  ================================================================== */
  function init() {
    initSettingsUI();

    // 테마
    var savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme) document.documentElement.setAttribute('data-theme', savedTheme);
    $('#themeBtn').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? '' : 'dark';
      if (cur) document.documentElement.setAttribute('data-theme', cur);
      else document.documentElement.removeAttribute('data-theme');
      localStorage.setItem(THEME_KEY, cur);
    });

    // 파일
    var drop = $('#drop'), fileInput = $('#fileInput');
    drop.addEventListener('click', function () { fileInput.click(); });
    drop.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
    });
    fileInput.addEventListener('change', function () {
      handleFile(fileInput.files && fileInput.files[0]);
      fileInput.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('hot'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('hot'); });
    });
    drop.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFile(f);
    });

    // 붙여넣기
    $('#pasteToggleBtn').addEventListener('click', function () {
      var box = $('#pasteBox');
      box.hidden = !box.hidden;
      if (!box.hidden) $('#pasteArea').focus();
    });
    $('#pasteBtn').addEventListener('click', function () {
      var text = $('#pasteArea').value;
      if (!text.trim()) { toast('붙여넣은 내용이 없습니다.'); return; }
      var t = parseDelimitedText(text);
      if (!t.header.length || !t.rows.length) { toast('표를 읽지 못했습니다. 열이 탭이나 쉼표로 나뉘었는지 확인해 주세요.'); return; }
      applyTable(t.header, t.rows, '붙여넣은 표');
    });
    $('#pasteClearBtn').addEventListener('click', function () { $('#pasteArea').value = ''; });

    // 샘플
    $('#sampleBtn').addEventListener('click', function () {
      var t = sampleTable();
      applyTable(t.header, t.rows, '샘플 카드내역');
      toast('가상 법인카드 30건을 불러왔습니다.');
    });

    // 열 매핑
    $('#mapGrid').addEventListener('change', function (e) {
      var sel = e.target.closest('select');
      if (!sel) return;
      var key = sel.getAttribute('data-key');
      var val = parseInt(sel.value, 10);
      var f = FIELDS.filter(function (x) { return x.key === key; })[0];
      if (val < 0 && f && f.req) {
        toast(f.label + '은(는) 꼭 필요합니다.');
        renderMap();
        return;
      }
      state.map[key] = val;
      buildRows();
      resetFilters();
      renderAll();
      renderMap();
      if (!state.rows.length) toast('이 설정으로는 내역을 읽지 못했습니다. 열을 다시 확인해 주세요.');
    });
    $('#remapBtn').addEventListener('click', function () {
      buildRows();
      resetFilters();
      renderAll();
      renderMap();
      toast(state.rows.length + '건을 다시 분류했습니다.');
    });
    $('#resetBtn').addEventListener('click', function () {
      state.header = []; state.raw = []; state.rows = []; state.map = {}; state.source = '';
      state.preview = false;
      $('#step2').hidden = true; $('#step3').hidden = true; $('#step4').hidden = true;
      $('#printArea').classList.remove('preview');
      $('#pasteBox').hidden = true;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // 필터
    $('#fDept').addEventListener('change', function () { state.filters.dept = this.value; renderAll(); });
    $('#fFrom').addEventListener('change', function () { state.filters.from = this.value; renderAll(); });
    $('#fTo').addEventListener('change', function () { state.filters.to = this.value; renderAll(); });
    $('#fAcc').addEventListener('change', function () { state.filters.acc = this.value; renderAll(); });
    $('#fResetBtn').addEventListener('click', function () { resetFilters(); renderAll(); });
    $('#fAcc').innerHTML = '<option value="">전체 계정</option>' + ACC_NAMES.map(function (a) {
      return '<option value="' + a + '">' + a + '</option>';
    }).join('');

    // 표 안 편집
    var tbody = $('#tbody');
    tbody.addEventListener('change', function (e) {
      var sel = e.target.closest('select.acc');
      if (sel) {
        var id = parseInt(sel.getAttribute('data-id'), 10);
        var row = state.rows.filter(function (r) { return r.id === id; })[0];
        if (!row) return;
        var acc = sel.value;
        row.account = acc;
        row.edited = acc !== row.autoAccount;
        if (row.account !== row.autoAccount) {
          var key = normKey(row.merchant);
          if (key) { rules[key] = acc; saveJSON(RULE_KEY, rules); }
        }
        var same = 0;
        state.rows.forEach(function (r) {
          if (r.id !== row.id && normKey(r.merchant) === normKey(row.merchant)) {
            r.account = acc;
            r.edited = acc !== r.autoAccount;
            same++;
          }
        });
        renderAll();
        toast(same ? '같은 가맹점 ' + same + '건에 함께 적용하고 기억했습니다.' : '계정과목을 바꾸고 기억했습니다.');
        return;
      }
      var inp = e.target.closest('input.dept');
      if (inp) {
        var id2 = parseInt(inp.getAttribute('data-id'), 10);
        var r2 = state.rows.filter(function (r) { return r.id === id2; })[0];
        if (!r2) return;
        r2.dept = inp.value.trim();
        renderDeptOptions();
        renderAll();
      }
    });

    // 출력
    $('#maskChk').addEventListener('change', function () {
      state.mask = this.checked;
      renderAll();
    });
    $('#previewBtn').addEventListener('click', function () {
      state.preview = !state.preview;
      var area = $('#printArea');
      area.classList.toggle('preview', state.preview);
      if (state.preview) {
        buildSheet();
        area.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    $('#printBtn').addEventListener('click', function () {
      if (!filtered().length) { toast('인쇄할 내역이 없습니다.'); return; }
      buildSheet();
      state.preview = false;
      $('#printArea').classList.remove('preview');
      setTimeout(function () { window.print(); }, 60);
    });
    $('#xlsxBtn').addEventListener('click', downloadXlsx);
    $('#csvBtn').addEventListener('click', downloadCsv);

    // 인쇄 후 미리보기 복원 방지: 인쇄 전 미리보기 상태 기억 안 함
    window.addEventListener('beforeprint', function () { if (!$('#sheet').innerHTML) buildSheet(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
