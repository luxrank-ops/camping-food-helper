// 콘텐츠 가이드 회귀 테스트 (node --test)
// 대상: camp-guides.js 의 순수 로직(장보기 합산·식중독 경고·장비 필터·체크리스트 템플릿·동계 판정·
//       남은 재료 매칭·동시 조리 역산)과 index.html 화면 연결.
// 로컬 실행: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const src = fs.readFileSync(path.join(ROOT, 'camp-guides.js'), 'utf8');

// 브라우저와 같은 방식(window.CampGuides)으로 불러온다.
const sandbox = { window: {} };
vm.runInNewContext(src, sandbox, { filename: 'camp-guides.js' });
const G = sandbox.window.CampGuides;
// vm 컨텍스트의 배열은 realm 이 달라 deepEqual 전에 평범한 값으로 바꾼다.
const plain = (v) => JSON.parse(JSON.stringify(v));

// index.html 의 내장 레시피(CAMP_RECIPES)를 그대로 꺼내 실제 데이터로 검증한다.
function loadRecipes() {
  const start = html.indexOf('var CAMP_RECIPES=[');
  const end = html.indexOf('];', start);
  assert.ok(start > -1 && end > start, '내장 레시피 배열을 찾아야 한다');
  return vm.runInNewContext('(' + html.slice(start + 'var CAMP_RECIPES='.length, end + 1) + ')');
}
const RECIPES = loadRecipes();

test('camp-guides.js 가 index.html·배포 번들·정적 허용 목록에 연결된다', () => {
  assert.ok(G && typeof G.aggregateShopping === 'function', 'window.CampGuides 가 노출돼야 한다');
  assert.match(html, /<script src="coupang-partners\.js"><\/script>\n<script src="camp-guides\.js"><\/script>/);
  const build = fs.readFileSync(path.join(ROOT, 'scripts', 'build-hosting.mjs'), 'utf8');
  assert.match(build, /'camp-guides\.js'/);
  const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(server, /'\/camp-guides\.js'/);
});

test('장보기 리스트: 끼니 재료 × 인원을 같은 이름끼리 합치고 g→kg, ml→L 로 표시한다', () => {
  const meals = [
    { dish: '삼겹 구이', base: [{ n: '통삼겹살', q: 200, u: 'g' }, { n: '배추김치', q: 80, u: 'g' }] },
    { dish: '김치볶음밥', base: [{ n: '통삼겹살', q: 120, u: 'g' }, { n: '배추김치', q: 0.1, u: 'kg' }, { n: '달걀', q: 1, u: '개' }] },
    { dish: '하이볼', base: [{ n: '탄산수', q: 300, u: 'ml' }] }
  ];
  const shop = G.aggregateShopping(meals, 4);
  const pork = shop.items.find((x) => x.name === '통삼겹살');
  assert.equal(pork.amount, '1.3kg', '200g+120g = 320g × 4명 = 1280g → 1.3kg');
  assert.deepEqual(plain(pork.dishes), ['삼겹 구이', '김치볶음밥']);
  assert.equal(shop.items.find((x) => x.name === '배추김치').amount, '720g', 'kg 로 적힌 재료도 g 로 바꿔 합친다');
  assert.equal(shop.items.find((x) => x.name === '달걀').amount, '4개');
  assert.equal(shop.items.find((x) => x.name === '탄산수').amount, '1.2L');
  assert.equal(shop.items.filter((x) => x.name === '통삼겹살').length, 1, '중복 재료는 한 줄이어야 한다');
  assert.equal(pork.cat, 'meat');
  assert.equal(shop.mealCount, 3);
  // 단위 계열이 다르면 억지로 더하지 않는다
  const mixed = G.aggregateShopping([{ dish: 'a', base: [{ n: '대파', q: 1, u: '대' }] }, { dish: 'b', base: [{ n: '대파', q: 30, u: 'g' }] }], 2);
  assert.equal(mixed.items[0].amount, '2대 + 60g');
  // 인원은 1명 이상으로 보정
  assert.equal(G.aggregateShopping(meals, 0).people, 1);
  const text = G.shoppingText(shop, '테스트');
  assert.match(text, /🛒 테스트 \(4명 · 3끼\)/);
  assert.match(text, /☐ 통삼겹살 1\.3kg/);
});

test('장보기 리스트: 식단표(plan) 끼니가 그대로 모이고 쿠팡 파트너스 블록을 재사용한다', () => {
  const plan = { people: 2, days: [{ meals: [{ dish: RECIPES[0].name, base: RECIPES[0].base }] }, { meals: [{ dish: RECIPES[1].name, base: RECIPES[1].base }] }] };
  const meals = G.planMeals(plan);
  assert.equal(meals.length, 2);
  const shop = G.aggregateShopping(meals, plan.people);
  assert.ok(shop.items.length >= RECIPES[0].base.length);
  const fn = html.slice(html.indexOf('function planShoppingHtml('), html.indexOf('function coolerGuideCardHtml('));
  assert.match(fn, /var cp=window\.CampCoupang&&CampCoupang\.config&&CampCoupang\.config\.enabled&&CampCoupang\.searchUrl\?CampCoupang:null;/);
  assert.match(fn, /cp\.searchUrl\(it\.name,'shop-list'\)/, '기존 searchUrl(같은 partnerId)로 링크를 만들어야 한다');
  assert.match(fn, /rel="sponsored noopener"/);
  assert.match(fn, /CampCoupang\.disclosure/, '공정위 대가성 문구를 함께 보여야 한다');
  assert.ok(!/AF\d{5,}/.test(fn), '새 파트너스 ID를 하드코딩하지 않는다');
  assert.match(html, /h\+=planShoppingHtml\(plan\);/, '식단표 화면에 장보기 리스트가 붙어야 한다');
  assert.match(html, /if\(a==='plan-shop-copy'\)\{/, '장보기 리스트 복사 액션이 있어야 한다');
});

test('아이스박스 경고: 25℃·32℃ 기준으로 단계가 바뀌고 32℃ 이상은 1시간 규칙', () => {
  assert.equal(G.coolerWarnings(null).level, 'none');
  assert.equal(G.coolerWarnings({ temp: 18, feels: 17, days: [{ tmax: 22 }] }).level, 'none');
  const warm = G.coolerWarnings({ temp: 23, feels: 25.2, hours: [] });
  assert.equal(warm.level, 'warm');
  assert.equal(warm.limitHours, 2);
  assert.ok(warm.lines.some((l) => /첫날 저녁/.test(l)), '생고기는 첫날 저녁에 먼저 먹으라고 안내한다');
  assert.ok(warm.lines.some((l) => /얼음/.test(l)), '얼음 보충을 안내한다');
  assert.equal(G.coolerWarnings({ temp: 27, feels: 30 }).level, 'hot');
  // 지금은 덜 더워도 오늘 최고기온이 32℃ 이상이면 위험 단계(가장 더운 값 기준)
  const danger = G.coolerWarnings({ temp: 26, feels: 27, days: [{ tmax: 33 }] });
  assert.equal(danger.level, 'danger');
  assert.equal(danger.limitHours, 1);
  assert.match(danger.lines[0], /1시간/);
  // 정적 안내는 보수적 기준(4℃ 이하, 2시간/32℃ 1시간, 중심 75℃)을 담는다
  const guide = JSON.stringify(G.COOLER_GUIDE);
  assert.match(guide, /4℃ 이하/);
  assert.match(guide, /2시간/);
  assert.match(guide, /32℃ 이상인 날은 1시간/);
  assert.match(guide, /75℃/);
  assert.match(guide, /다시 얼리지/);
  assert.match(html, /CG\.coolerWarnings\(profile\.wxAware!==false\?ui\.wx:null\)/, '날씨 데이터(ui.wx)와 연동해야 한다');
});

test('장비별 레시피 필터: 화로·버너·더치오븐·내 장비 기준으로 걸러지고 짧은 순으로 정렬', () => {
  const fire = G.filterByEquipment(RECIPES, 'fire', []);
  assert.ok(fire.length > 0 && fire.every((r) => r.equipment.some((g) => g === '숯·화로대' || g === '그릴망')));
  const dutch = G.filterByEquipment(RECIPES, 'dutch', []);
  assert.ok(dutch.length >= 1 && dutch.every((r) => r.equipment.includes('더치오븐')));
  const burner = G.filterByEquipment(RECIPES, 'burner', []);
  for (let i = 1; i < burner.length; i++) assert.ok(burner[i - 1].minutes <= burner[i].minutes, '조리 시간 짧은 순');
  const mine = G.filterByEquipment(RECIPES, 'mine', ['버너', '코펠']);
  assert.ok(mine.length > 0 && mine.every((r) => r.equipment.every((g) => g === '버너' || g === '코펠')));
  assert.deepEqual(plain(G.filterByEquipment(RECIPES, 'nope', [])), []);
  assert.match(html, /data-a="rec-equip"/);
  assert.match(html, /h\+=equipRecipesCardHtml\(\);/);
});

test('장비 체크리스트 템플릿: 4종이 있고 기존 준비물에 중복 없이 합쳐진다', () => {
  assert.deepEqual(plain(G.GEAR_TEMPLATES.map((t) => t.k)), ['auto', 'backpack', 'car', 'winter']);
  const existing = [{ id: 'x', group: '장비', text: '랜턴', checked: true }, { id: 'y', group: '소모품', text: '부탄가스', checked: false }];
  const res = G.mergeTemplateItems(existing, 'auto', 1000);
  assert.equal(existing.length, 2, '원본 배열은 바꾸지 않는다');
  assert.equal(res.items.length, 2 + res.added);
  assert.equal(res.items.filter((x) => x.text === '부탄가스').length, 1, '이미 있는 항목은 건너뛴다');
  assert.ok(res.items.every((x) => x.group === '장비' || x.group === '소모품'), '기존 체크리스트 그룹을 그대로 쓴다');
  const again = G.mergeTemplateItems(res.items, 'auto', 2000);
  assert.equal(again.added, 0, '두 번 눌러도 늘어나지 않는다');
  const ids = new Set(res.items.map((x) => x.id));
  assert.equal(ids.size, res.items.length, 'id 가 겹치지 않아야 한다');
  assert.ok(G.gearTemplate('winter').items.some((p) => /일산화탄소 경보기/.test(p[1])));
  assert.match(html, /store\.set\('cc\.list',list\);\s*ui\.tab='list';ui\.confirmClear=false;\s*showNotice\(res\.template\.label/, '기존 준비물 저장소(cc.list)를 재사용한다');
});

test('동계 안전 카드: 11~2월이거나 체감·최저 5℃ 이하일 때 앞에 띄운다', () => {
  for (const m of [11, 12, 1, 2]) assert.equal(G.winterSafetyActive(m, null), true, m + '월');
  assert.equal(G.winterSafetyActive(7, null), false);
  assert.equal(G.winterSafetyActive(4, { temp: 9, feels: 4 }), true);
  assert.equal(G.winterSafetyActive(10, { temp: 12, feels: 11, days: [{ tmin: 3 }] }), true);
  assert.equal(G.winterSafetyActive(5, { temp: 18, feels: 17, days: [{ tmin: 10 }] }), false);
  const all = JSON.stringify(G.WINTER_SAFETY);
  for (const kw of ['일산화탄소 경보기', '환기창', '결로', '저체온', '119']) assert.ok(all.includes(kw), kw + ' 안내가 있어야 한다');
  const rec = html.slice(html.indexOf('function recView(){'), html.indexOf("h+='<section class=\"card\" id=\"rec-cta\">"));
  assert.match(rec, /h\+=winterSafetyCardHtml\(false\);/, '첫 화면 조건 카드 위에 동계 카드를 띄운다');
});

test('남은 재료 매칭: 입력 재료로 내장 레시피를 찾고 있는/더 필요한 재료를 나눈다', () => {
  assert.deepEqual(plain(G.parseLeftovers('양파, 두부  계란/햇반')), ['양파', '두부', '계란', '햇반']);
  assert.deepEqual(plain(G.matchLeftovers([], RECIPES)), []);
  const res = G.matchLeftovers(G.parseLeftovers('순두부, 다진 돼지고기, 계란'), RECIPES, 5);
  assert.ok(res.length > 0);
  const top = res[0];
  assert.equal(top.name, '코펠 순두부찌개 & 계란말이', '재료가 가장 많이 맞는 요리가 먼저');
  assert.equal(top.need.length, 0, '모든 재료가 있으면 더 필요한 재료가 없다');
  assert.ok(res.every((r) => r.have.length > 0));
  for (let i = 1; i < res.length; i++) assert.ok(res[i - 1].score >= res[i].score, '점수 높은 순');
  // 동의어(계란↔달걀, 햇반↔즉석밥)
  assert.ok(G.matchLeftovers(['햇반'], RECIPES).some((r) => r.have.some((h) => h.includes('즉석밥'))));
  assert.match(html, /data-form="leftover"/);
  assert.match(html, /if\(kind==='leftover'\)\{/);
  assert.match(html, /🧊 쿨러백 털기/, '기존 쿨러백 카드 안에 들어간다');
});

test('동시 조리 순서: 먹을 시각에서 거꾸로 시작 시각을 계산한다', () => {
  const plan = G.scheduleCooking([{ name: '스튜', minutes: 50 }, { name: '감바스', minutes: 15 }, { name: '꼬치', minutes: 25 }], '18:30');
  assert.equal(plan.ok, true);
  assert.deepEqual(plain(plan.steps.map((s) => [s.name, s.start, s.offset])), [['스튜', '17:40', 0], ['꼬치', '18:05', 25], ['감바스', '18:15', 35]]);
  assert.equal(plan.firstStart, '17:40');
  assert.equal(plan.serve, '18:30');
  assert.equal(plan.totalMinutes, 50);
  assert.equal(plan.burners, 3);
  // 자정 넘김
  const early = G.scheduleCooking([{ name: '스튜', minutes: 50 }], '00:20');
  assert.equal(early.steps[0].start, '23:30');
  // 담는 여유 시간
  assert.equal(G.scheduleCooking([{ name: 'a', minutes: 10 }], '12:00', { restMin: 5 }).steps[0].start, '11:45');
  // 잘못된 입력
  assert.equal(G.scheduleCooking([{ name: 'a', minutes: 10 }], '25:00').ok, false);
  assert.equal(G.scheduleCooking([], '12:00').ok, false);
  assert.equal(G.scheduleCooking([{ name: 'a', minutes: 0 }], '12:00').ok, false);
  assert.equal(G.parseHHMM('7:05'), 425);
  assert.equal(G.fmtHHMM(-30), '23:30');
  assert.match(html, /data-form="cook-schedule"/);
  assert.match(html, /<input id="cook-serve" type="time"/);
});

test('새 버튼은 모두 type 을 갖고, 빠른 길잡이 4버튼 규칙을 건드리지 않는다', () => {
  const start = html.indexOf('/* ============================================================\n     콘텐츠 가이드');
  const end = html.indexOf('  function recView(){', start);
  assert.ok(start > -1 && end > start);
  const block = html.slice(start, end);
  const buttons = block.match(/<button\b[^>]*>/g) || [];
  assert.ok(buttons.length > 5);
  for (const b of buttons) assert.match(b, /type="(button|submit)"/, b);
  assert.ok(!block.includes('class="quick-btn"'), '빠른 길잡이 버튼을 늘리지 않는다');
  assert.match(html, /\.shop-cp:focus-visible/, '링크·드롭다운에도 포커스 표시가 있어야 한다');
});
