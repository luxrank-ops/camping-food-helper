/* 캠핑 푸드 헬퍼 — 콘텐츠 가이드 모음 (순수 로직 + 정적 안내 데이터)
 *
 * index.html 이 화면을 그리고, 이 파일은 "계산"과 "안내 문구"만 맡는다.
 * 브라우저에서는 window.CampGuides, Node 테스트에서는 module.exports 로 같은 함수를 쓴다.
 * (DOM·localStorage·네트워크를 건드리지 않으므로 scripts/test-guides.mjs 에서 그대로 검증한다.)
 *
 *  1) aggregateShopping  : 식단(끼니별 재료) × 인원 → 중복 합산된 장보기 목록(g→kg, ml→L)
 *  2) coolerWarnings     : 날씨(체감·최고기온) → 아이스박스·식중독 경고 단계
 *  3) filterByEquipment  : 화로·버너·더치오븐 등 장비별 레시피 필터
 *  4) mergeTemplateItems : 오토·백패킹·차박·동계 장비 체크리스트 템플릿을 준비물 목록에 합치기
 *  5) winterSafetyActive : 동계(11~2월) 또는 추운 날씨면 동계 안전 카드를 앞에 보여 줄지
 *  6) matchLeftovers     : 남은 재료 → 내장 레시피 매칭(있는 재료·더 필요한 재료)
 *  7) scheduleCooking    : 여러 요리 + 먹을 시각 → 거꾸로 계산한 시작 시각
 *
 * 식품 안전 기준(보수적으로 잡음): 식품의약품안전처 식중독 예방 수칙, USDA FSIS
 *  - 냉장 보관은 5℃ 이하(가능하면 4℃ 이하), 냉동은 -18℃ 이하
 *  - 상하기 쉬운 음식은 실온(아이스박스 밖)에 2시간 넘게 두면 버린다. 32℃ 이상이면 1시간.
 *  - 고기 중심온도 75℃에서 1분 이상(닭·다짐육은 특히 속까지), 해산물 85℃ 1분 이상
 */
(function (root) {
  'use strict';

  /* ---------- 공통 ---------- */
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function round1(n) { return Math.round(n * 10) / 10; }
  function normName(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

  /* ---------- 1) 장보기 리스트 ---------- */
  // 같은 계열 단위는 기본 단위로 바꿔 더한다(g·kg → g, ml·L → ml). 나머지 단위(개·팩·큰술 등)는 그대로.
  var UNIT_BASE = { g: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], l: ['ml', 1000], L: ['ml', 1000] };
  function baseUnit(u) {
    var key = String(u || '').trim();
    var hit = UNIT_BASE[key] || UNIT_BASE[key.toLowerCase()];
    return hit ? { unit: hit[0], factor: hit[1] } : { unit: key, factor: 1 };
  }
  // 보기 좋은 표기: 1000g 이상은 kg, 1000ml 이상은 L (소수 첫째 자리까지)
  function formatQty(q, unit) {
    q = round1(num(q));
    if (unit === 'g' && q >= 1000) return round1(q / 1000) + 'kg';
    if (unit === 'ml' && q >= 1000) return round1(q / 1000) + 'L';
    return q + unit;
  }

  var SHOP_CATS = [
    { k: 'meat', label: '🥩 고기·해산물', re: /고기|삼겹|목살|돈마호크|스테이크|차돌|척아이롤|불고기|닭|오리|베이컨|햄|소시지|새우|바지락|어묵|해산물|오징어|조개|생선/ },
    { k: 'veg', label: '🥬 채소·두부·달걀', re: /채소|양파|마늘|대파|파|고추|감자|당근|버섯|숙주|콩나물|부추|깻잎|배추|토마토|오이|아스파라거스|새송이|팽이|표고|두부|순두부|달걀|계란|김치|열무/ },
    { k: 'carb', label: '🍚 밥·면·빵', re: /밥|면|라면|우동|국수|소면|칼국수|파스타|떡|식빵|바게트|누룽지|사리|크래커|나초/ },
    { k: 'etc', label: '🧂 양념·가공·기타', re: /./ }
  ];
  function shopCategory(name) {
    for (var i = 0; i < SHOP_CATS.length; i++) if (SHOP_CATS[i].re.test(name)) return SHOP_CATS[i].k;
    return 'etc';
  }

  /* meals: [{dish, base:[{n,q,u}], label?}] — 끼니 하나가 1인분 기준 재료 목록을 가진다.
   * people: 인원. 반환: {items:[{name,cat,amount,parts:[{q,unit}],dishes:[]}], byCat:{}, mealCount, people} */
  function aggregateShopping(meals, people) {
    var p = Math.max(1, Math.min(50, Math.round(num(people) || 1)));
    var map = {}; var order = [];
    (Array.isArray(meals) ? meals : []).forEach(function (m) {
      (m && Array.isArray(m.base) ? m.base : []).forEach(function (b) {
        var name = normName(b && b.n);
        if (!name) return;
        var bu = baseUnit(b.u);
        var q = num(b.q) * bu.factor * p;
        if (!map[name]) { map[name] = { name: name, cat: shopCategory(name), qty: {}, units: [], dishes: [] }; order.push(name); }
        var it = map[name];
        if (it.qty[bu.unit] == null) { it.qty[bu.unit] = 0; it.units.push(bu.unit); }
        it.qty[bu.unit] += q;
        var dish = normName(m.dish);
        if (dish && it.dishes.indexOf(dish) < 0) it.dishes.push(dish);
      });
    });
    var items = order.map(function (k) {
      var it = map[k];
      var parts = it.units.map(function (u) { return { q: round1(it.qty[u]), unit: u }; });
      return {
        name: it.name, cat: it.cat, dishes: it.dishes, parts: parts,
        amount: parts.map(function (x) { return formatQty(x.q, x.unit); }).join(' + ')
      };
    });
    var byCat = {};
    SHOP_CATS.forEach(function (c) { byCat[c.k] = []; });
    items.forEach(function (it) { byCat[it.cat].push(it); });
    return { items: items, byCat: byCat, mealCount: (Array.isArray(meals) ? meals.length : 0), people: p };
  }

  // 식단표(plan.days[].meals[]) → aggregateShopping 입력
  function planMeals(plan) {
    var out = [];
    ((plan && plan.days) || []).forEach(function (d) {
      ((d && d.meals) || []).forEach(function (m) { out.push({ dish: m.dish, base: m.base || [] }); });
    });
    return out;
  }

  function shoppingText(shop, title) {
    var lines = ['🛒 ' + (title || '캠핑 장보기 리스트') + ' (' + shop.people + '명 · ' + shop.mealCount + '끼)'];
    SHOP_CATS.forEach(function (c) {
      var arr = shop.byCat[c.k] || [];
      if (!arr.length) return;
      lines.push('');
      lines.push(c.label);
      arr.forEach(function (it) { lines.push('☐ ' + it.name + ' ' + it.amount); });
    });
    return lines.join('\n');
  }

  /* ---------- 2) 아이스박스 보관·식중독 경고 ---------- */
  // 날씨 값 중 가장 더운 값을 기준으로 삼는다(보수적).
  function hottestTemp(w) {
    if (!w) return null;
    var cands = [w.temp, w.feels];
    if (w.days && w.days[0]) cands.push(w.days[0].tmax);
    (w.hours || []).slice(0, 12).forEach(function (h) { if (h) cands.push(h.temp); });
    var best = null;
    cands.forEach(function (v) { if (v != null && isFinite(v) && (best == null || v > best)) best = Number(v); });
    return best;
  }
  /* 반환: {level:'none'|'warm'|'hot'|'danger', temp, limitHours, lines:[...]} */
  function coolerWarnings(w) {
    var t = hottestTemp(w);
    if (t == null) return { level: 'none', temp: null, limitHours: 2, lines: [] };
    var lines = [];
    var level = 'none';
    var limit = 2;
    if (t >= 32) {
      level = 'danger'; limit = 1;
      lines.push('오늘 최고 ' + Math.round(t) + '℃ — 고기·해산물·조리한 음식은 아이스박스 밖에 1시간 넘게 두지 마세요. 넘었다면 버리는 게 안전해요.');
    } else if (t >= 25) {
      level = t >= 29 ? 'hot' : 'warm';
      lines.push('오늘 ' + Math.round(t) + '℃ 이상 — 실온 2시간이 한계예요. 꺼낸 재료는 바로 굽고, 남은 건 곧장 아이스박스로.');
    }
    if (t >= 25) {
      lines.push('생고기·해산물은 첫날 저녁에 먼저 드세요. 2일차부터는 냉동·진공 포장 재료와 가공식품 위주로.');
      lines.push('얼음·아이스팩은 매일 보충하고, 아이스박스는 그늘에 두고 뚜껑 여는 횟수를 줄이세요(음료용 박스를 따로 두면 좋아요).');
    }
    return { level: level, temp: t, limitHours: limit, lines: lines };
  }

  // 정적 안내 — 보관 기간은 아이스박스 안이 4℃ 이하로 유지될 때 기준(보수적으로 잡음)
  var COOLER_GUIDE = {
    rules: [
      '아이스박스 안은 4℃ 이하로 유지하세요. 작은 온도계를 넣어 두면 확인이 쉬워요(5℃를 넘으면 위험 신호).',
      '아이스박스 밖(실온)에 2시간 넘게 둔 고기·해산물·달걀·조리 음식은 버리세요. 32℃ 이상인 날은 1시간.',
      '날고기·해산물은 지퍼백·밀폐용기에 담아 맨 아래 칸에, 바로 먹는 음식·채소는 위 칸에 두세요.',
      '녹은 얼음물에 식재료가 잠기지 않게 하고, 날고기용 집게·도마는 익은 음식과 따로 쓰세요.',
      '고기는 속까지 충분히 익히세요(중심 75℃·1분 이상). 닭고기·다짐육·소시지는 속이 분홍빛이면 더 익혀요.'
    ],
    order: [
      { when: '1일차 저녁', what: '생선·조개·새우 등 해산물, 다진 고기, 닭고기, 생고기 구이' },
      { when: '2일차', what: '얼려서 가져온 덩어리 고기, 진공 포장 양념육(냉동 출발 → 천천히 해동)' },
      { when: '3일차~', what: '햄·소시지·훈제오리 같은 가공육, 통조림, 즉석밥·라면 같은 상온 식품' }
    ],
    storage: [
      { item: '해산물·다진 고기·닭고기', keep: '출발 후 24시간 안(첫날 저녁)' },
      { item: '소·돼지 덩어리 생고기(냉장 출발)', keep: '1~2일 안' },
      { item: '냉동 출발 고기·양념육', keep: '얼음 상태 유지 시 2~3일차까지' },
      { item: '개봉한 햄·소시지·두부', keep: '개봉 후 1~2일, 남으면 밀폐' },
      { item: '조리하고 남은 음식', keep: '2시간 안에 식혀 아이스박스로, 다음 끼니에 다시 끓여서' }
    ],
    thaw: [
      '고기는 전날 집 냉장고에서 해동하거나, 꽁꽁 언 채로 아이스박스에 넣어 보냉제처럼 쓰면서 천천히 녹이세요.',
      '실온(햇볕·차 안)에 꺼내 두고 해동하지 마세요. 급하면 지퍼백째 찬물에 담그고 30분마다 물을 갈아요.',
      '한 번 녹인 고기는 다시 얼리지 말고 그 캠핑에서 다 드세요.'
    ],
    discard: '냄새·끈적임·색 변화가 있거나, 아이스박스 얼음이 다 녹아 미지근했다면 아까워도 버리세요.'
  };

  /* ---------- 3) 장비별 레시피 필터 ---------- */
  var EQUIP_FILTERS = [
    { k: 'fire', label: '🔥 화로·숯불', gear: ['숯·화로대', '그릴망'] },
    { k: 'burner', label: '🍳 버너', gear: ['버너'] },
    { k: 'dutch', label: '🍲 더치오븐', gear: ['더치오븐'] },
    { k: 'griddle', label: '🥓 그리들', gear: ['그리들'] },
    { k: 'skillet', label: '🍤 스킬렛·팬', gear: ['스킬렛', '프라이팬'] },
    { k: 'pot', label: '🥘 코펠', gear: ['코펠'] },
    { k: 'mine', label: '✅ 내 장비로 다 되는 요리', gear: null }
  ];
  function equipFilter(k) {
    for (var i = 0; i < EQUIP_FILTERS.length; i++) if (EQUIP_FILTERS[i].k === k) return EQUIP_FILTERS[i];
    return null;
  }
  /* key 가 'mine' 이면 레시피 장비가 전부 userGear 안에 있는 것만.
   * 아니면 그 장비 묶음 중 하나라도 쓰는 레시피. 조리 시간 짧은 순. */
  function filterByEquipment(recipes, key, userGear) {
    var f = equipFilter(key);
    if (!f) return [];
    var mine = Array.isArray(userGear) ? userGear : [];
    return (Array.isArray(recipes) ? recipes : []).filter(function (r) {
      var eq = (r && Array.isArray(r.equipment)) ? r.equipment : [];
      if (!eq.length) return false;
      if (f.gear === null) return eq.every(function (g) { return mine.indexOf(g) >= 0; });
      return eq.some(function (g) { return f.gear.indexOf(g) >= 0; });
    }).slice().sort(function (a, b) { return num(a.minutes) - num(b.minutes); });
  }

  /* ---------- 4) 장비 체크리스트 템플릿 ---------- */
  var GEAR_TEMPLATES = [
    { k: 'auto', label: '🚙 오토캠핑', items: [
      ['장비', '텐트·타프 + 팩·망치'], ['장비', '캠핑 테이블·의자'], ['장비', '침낭·매트(인원수)'], ['장비', '랜턴(메인·서브) + 보조배터리'],
      ['장비', '버너·코펠·조리도구'], ['장비', '아이스박스 + 아이스팩'], ['장비', '화로대·장갑·집게'], ['장비', '전기 릴선(전기 사이트)'],
      ['소모품', '부탄가스'], ['소모품', '쓰레기봉투·분리수거백'], ['소모품', '물티슈·키친타월'], ['소모품', '구급약·모기기피제']
    ] },
    { k: 'backpack', label: '🎒 백패킹', items: [
      ['장비', '경량 텐트(또는 쉘터)'], ['장비', '경량 침낭·에어매트'], ['장비', '배낭 + 레인커버'], ['장비', '헤드랜턴 + 여분 배터리'],
      ['장비', '소형 버너·이소가스·티타늄 코펠'], ['장비', '정수 필터 또는 식수 2L 이상'], ['장비', '보온·방수 겉옷'],
      ['소모품', '건조·동결건조 식품'], ['소모품', '쓰레기 되가져올 지퍼백'], ['소모품', '구급 키트·호루라기'], ['소모품', '휴대용 화장지']
    ] },
    { k: 'car', label: '🚗 차박', items: [
      ['장비', '차박 매트(평탄화)'], ['장비', '창문 가림막·방충망'], ['장비', '침낭·베개'], ['장비', '도킹 타프 또는 차량용 그늘막'],
      ['장비', '파워뱅크·인산철 배터리'], ['장비', '랜턴'], ['장비', '버너·코펠'], ['장비', '아이스박스'],
      ['소모품', '물·생수'], ['소모품', '쓰레기봉투'], ['소모품', '물티슈']
    ] },
    { k: 'winter', label: '❄️ 동계', items: [
      ['장비', '일산화탄소 경보기 2개 + 여분 배터리'], ['장비', '동계 침낭(컴포트 온도 확인)'], ['장비', '단열 매트 + 발포 매트 겹쳐 깔기'],
      ['장비', '난로·전기장판(정격 용량 확인)'], ['장비', '방풍 스커트 달린 텐트·스노우 팩'], ['장비', '보온병·핫팩'],
      ['장비', '결로 닦을 흡수 타월'], ['장비', '방한 장갑·비니·여벌 양말'],
      ['소모품', '동계용(이소부탄) 가스'], ['소모품', '등유(난로용, 전용 통)'], ['소모품', '핫팩 넉넉히']
    ] }
  ];
  function gearTemplate(k) {
    for (var i = 0; i < GEAR_TEMPLATES.length; i++) if (GEAR_TEMPLATES[i].k === k) return GEAR_TEMPLATES[i];
    return null;
  }
  /* 기존 준비물 items 에 템플릿 항목을 합친다(같은 그룹·같은 이름은 건너뜀). 원본 배열은 바꾸지 않는다. */
  function mergeTemplateItems(existing, key, stamp) {
    var t = gearTemplate(key);
    var items = Array.isArray(existing) ? existing.slice() : [];
    if (!t) return { items: items, added: 0, template: null };
    var base = num(stamp) || Date.now();
    var added = 0;
    t.items.forEach(function (pair, i) {
      var exists = items.some(function (x) { return x && x.group === pair[0] && normName(x.text) === normName(pair[1]); });
      if (exists) return;
      items.push({ id: 't' + key + (base + i), group: pair[0], text: pair[1], amount: '', price: '', alt: '', tag: pair[0] === '소모품' ? 'buy' : 'pack', checked: false, note: t.label + ' 템플릿' });
      added++;
    });
    return { items: items, added: added, template: t };
  }

  /* ---------- 5) 동계 안전 ---------- */
  // month: 1~12. 11·12·1·2월이거나 체감·최저기온이 5℃ 이하면 동계 카드를 앞에 띄운다.
  function winterSafetyActive(month, w) {
    var m = Math.round(num(month));
    if (m === 11 || m === 12 || m === 1 || m === 2) return true;
    if (!w) return false;
    var cands = [w.feels, w.temp];
    if (w.days && w.days[0]) cands.push(w.days[0].tmin);
    return cands.some(function (v) { return v != null && isFinite(v) && Number(v) <= 5; });
  }
  var WINTER_SAFETY = [
    { icon: '⚠️', title: '일산화탄소(CO) — 가장 위험해요', lines: [
      '텐트·차 안에서 숯·번개탄·화로대·가스 그릴은 절대 쓰지 마세요. 불이 꺼져 가는 숯에서도 일산화탄소가 나와요.',
      '난로를 쓸 때는 일산화탄소 경보기 2개 이상(잠자는 머리 높이 근처)을 켜고, 출발 전 작동·배터리를 확인하세요.',
      '두통·어지러움·메스꺼움·심한 졸림이 오면 바로 밖으로 나가 환기하고 119에 신고하세요.'
    ] },
    { icon: '🔥', title: '난로 환기', lines: [
      '난로를 켜 둔 동안에는 텐트 위·아래 환기창을 2곳 이상 늘 열어 두세요(위로 나가고 아래로 들어오게).',
      '잠들기 전에는 연소형 난로(등유·가스)를 끄고, 침낭·전기장판으로 보온하세요.',
      '난로 주변 1m 안에 옷·침낭·가스통을 두지 말고, 연료는 텐트 밖에서 식은 뒤 넣으세요.'
    ] },
    { icon: '💧', title: '결로', lines: [
      '결로는 환기로 줄여요. 환기창을 조금 열어 두고, 젖은 옷·신발은 텐트 안에서 말리지 마세요.',
      '아침에 흡수 타월로 벽면 물기를 닦고, 침낭은 벽에 닿지 않게 두세요(방수 커버가 있으면 좋아요).'
    ] },
    { icon: '🥶', title: '저체온', lines: [
      '얇은 옷을 여러 겹 입고 땀이나 눈에 젖은 옷은 바로 갈아입으세요. 바닥 냉기는 매트를 겹쳐 막아요.',
      '술은 몸을 데워 주는 것 같아도 체온을 더 떨어뜨려요. 따뜻한 물·국물로 데우세요.',
      '계속 떨림·말이 어눌함·판단이 흐려지면 저체온 의심 — 따뜻한 곳(차 안 히터 등)으로 옮기고 119에 연락하세요.'
    ] },
    { icon: '🔌', title: '전기·가스', lines: [
      '전기장판은 사이트 허용 전력(예: 600W) 안에서 쓰고, 접어서 쓰거나 이불을 두껍게 덮어 열이 갇히지 않게 하세요.',
      '부탄가스는 추우면 잘 안 나와요. 동계용(이소부탄) 가스를 쓰고, 가스통을 불·난로 가까이에서 데우지 마세요.'
    ] }
  ];

  /* ---------- 6) 남은 재료 활용 ---------- */
  // 입력 문자열 → 재료 토큰(쉼표·공백·가운뎃점 구분, 1글자 토큰은 오매칭이 많아 버림)
  var SYNONYMS = { '계란': '달걀', '달걀': '계란', '햇반': '즉석밥', '즉석밥': '햇반', '밥': '즉석밥', '스팸': '햄', '돼지고기': '삼겹', '삼겹': '돼지고기' };
  function parseLeftovers(text) {
    var seen = {}; var out = [];
    String(text == null ? '' : text).split(/[,，、·\/\n]+|\s+/).forEach(function (t) {
      t = t.trim();
      if (t.length < 2 && t !== '밥') return;
      if (seen[t]) return;
      seen[t] = 1; out.push(t);
    });
    return out.slice(0, 20);
  }
  function tokenHits(token, ingredient) {
    if (ingredient.indexOf(token) >= 0) return true;
    var syn = SYNONYMS[token];
    return !!(syn && ingredient.indexOf(syn) >= 0);
  }
  /* recipes: [{name, base:[{n}], minutes}] (내장 레시피). 각 재료 줄(예: '대파·청양고추')을 하나의 재료 묶음으로 본다.
   * 반환: 매칭 1개 이상인 레시피를 [{name, minutes, have:[], need:[], score}] 로, 많이 맞는 순. */
  function matchLeftovers(tokens, recipes, limit) {
    var toks = (Array.isArray(tokens) ? tokens : parseLeftovers(tokens)).filter(Boolean);
    if (!toks.length) return [];
    var out = [];
    (Array.isArray(recipes) ? recipes : []).forEach(function (r) {
      var groups = (r && Array.isArray(r.base) ? r.base : []).map(function (b) { return normName(b && b.n); }).filter(Boolean);
      if (!groups.length) return;
      var have = []; var need = [];
      groups.forEach(function (g) {
        var hit = toks.some(function (t) { return tokenHits(t, g); });
        (hit ? have : need).push(g);
      });
      if (!have.length) return;
      var ratio = have.length / groups.length;
      out.push({ name: r.name, minutes: num(r.minutes), have: have, need: need, ratio: ratio, score: have.length * 10 + Math.round(ratio * 10) });
    });
    out.sort(function (a, b) { return (b.score - a.score) || (a.need.length - b.need.length) || (a.minutes - b.minutes); });
    return out.slice(0, limit || 5);
  }

  /* ---------- 7) 동시 조리 타이머·순서 ---------- */
  function parseHHMM(s) {
    var m = String(s || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    var h = Number(m[1]), mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }
  function fmtHHMM(min) {
    var t = ((Math.round(min) % 1440) + 1440) % 1440;
    var h = Math.floor(t / 60), m = t % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }
  /* dishes: [{name, minutes}], serve: 'HH:MM', opts.restMin: 다 된 뒤 담는 여유(기본 0).
   * 모든 요리가 serve 시각에 동시에 끝나도록 시작 시각을 거꾸로 계산한다.
   * 반환: {ok, serve, steps:[{name,minutes,start,startMin,offset}], firstStart, totalMinutes, burners}
   *  - offset: 첫 시작으로부터 몇 분 뒤에 시작하는지(타이머 안내용)
   *  - burners: 마지막 요리를 올리는 순간 동시에 불 위에 있는 요리 수(= 필요한 화구 수) */
  function scheduleCooking(dishes, serve, opts) {
    var serveMin = parseHHMM(serve);
    var list = (Array.isArray(dishes) ? dishes : []).filter(function (d) { return d && normName(d.name) && num(d.minutes) > 0; });
    if (serveMin == null || !list.length) return { ok: false, serve: serve, steps: [], firstStart: null, totalMinutes: 0, burners: 0 };
    var rest = Math.max(0, num(opts && opts.restMin));
    var steps = list.map(function (d) {
      var mins = Math.round(num(d.minutes));
      var startMin = serveMin - rest - mins;
      return { name: normName(d.name), minutes: mins, startMin: startMin, start: fmtHHMM(startMin) };
    });
    steps.sort(function (a, b) { return (a.startMin - b.startMin) || a.name.localeCompare(b.name); });
    var first = steps[0].startMin;
    steps.forEach(function (s) { s.offset = s.startMin - first; });
    // 모두 같은 시각에 끝나므로, 가장 늦게 시작하는 요리를 올리는 순간 모든 요리가 불 위에 있다 → 필요한 화구 수
    return { ok: true, serve: fmtHHMM(serveMin), steps: steps, firstStart: fmtHHMM(first), totalMinutes: serveMin - first, burners: steps.length };
  }

  var api = {
    aggregateShopping: aggregateShopping, planMeals: planMeals, shoppingText: shoppingText, formatQty: formatQty, shopCategory: shopCategory, SHOP_CATS: SHOP_CATS,
    hottestTemp: hottestTemp, coolerWarnings: coolerWarnings, COOLER_GUIDE: COOLER_GUIDE,
    EQUIP_FILTERS: EQUIP_FILTERS, filterByEquipment: filterByEquipment,
    GEAR_TEMPLATES: GEAR_TEMPLATES, gearTemplate: gearTemplate, mergeTemplateItems: mergeTemplateItems,
    winterSafetyActive: winterSafetyActive, WINTER_SAFETY: WINTER_SAFETY,
    parseLeftovers: parseLeftovers, matchLeftovers: matchLeftovers,
    parseHHMM: parseHHMM, fmtHHMM: fmtHHMM, scheduleCooking: scheduleCooking
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CampGuides = api;
})(typeof window !== 'undefined' ? window : this);
