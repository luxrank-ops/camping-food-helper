// 비밀의 정원 116곳 맞춤 팁 초안(docs/enrichment/garden-tips-2026-12-26.json) 가드 테스트 (node --test)
// 목적: 검토용 초안이 스키마를 지키고, 지어낸 전화번호·가격·운영시간 표현이나 복사·중복 문장이 섞이지 않았는지 CI에서 확인한다.
// 이 데이터는 아직 앱에 표시하지 않는 초안이다(운영 데이터는 Firestore의 secretGardens 그대로).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_PATH = path.join(ROOT, 'docs', 'enrichment', 'garden-tips-2026-12-26.json');
const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));

const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const CAUTIONS = ['wind', 'condensation', 'level'];
const CATEGORIES = new Set(['noji', 'car', 'water', 'camp', 'backpack']);

// 금지 패턴 — 생성 문구에 지어낸 실물·변동 정보(전화·가격·시각·요금·예약)가 없어야 한다.
const BANNED = [
  [/0\d{1,2}\s*[-.)]?\s*\d{3,4}\s*[-.]?\s*\d{4}/, 'phone'],
  [/\d[\d,]*\s*원/, 'price_krw'],
  [/\$\s*\d/, 'price_usd'],
  [/\d{1,2}\s*:\s*\d{2}/, 'clock'],
  [/\d{1,2}\s*[~∼\-–]\s*\d{1,2}\s*시/, 'hour_range'],
  [/무료/, 'free'],
  [/유료/, 'paid'],
  [/입장료|주차료|주차\s?요금|운영\s?시간|개방\s?시간|개장\s?시간|영업\s?시간|매표|요금|전화\s?번호|예약(?!\s?없)/, 'ops_info']
];

function tipTexts(tip) {
  const out = [];
  for (const k of SEASONS) out.push(tip.seasonal[k]);
  for (const k of CAUTIONS) out.push(tip.cautions[k]);
  out.push(tip.colorado.fit);
  out.push(...tip.colorado.checklist);
  for (const m of tip.meals) {
    out.push(m.name);
    out.push(m.why);
  }
  return out;
}

test('맞춤 팁 초안: 116곳 커버리지·고유 114곳', () => {
  assert.ok(data.meta && typeof data.meta === 'object', 'meta 누락');
  assert.equal(data.meta.coverage.gardenEntries, 116);
  assert.equal(data.meta.coverage.uniqueSpots, 114);
  assert.equal(data.meta.coverage.tipsRecords, 116);
  assert.equal(Array.isArray(data.tips), true);
  assert.equal(data.tips.length, 116);

  const nos = data.tips.map((t) => t.no);
  assert.deepEqual(nos, Array.from({ length: 116 }, (_, i) => i + 1), 'no는 1~116 순서여야 한다');
  const keys = new Map();
  const dups = [];
  for (const tip of data.tips) {
    if (tip.duplicateOf) {
      dups.push(tip.no);
      const first = data.tips.find((t) => t.no === tip.duplicateOf);
      assert.ok(first, `duplicateOf 대상 없음: ${tip.no}`);
      assert.equal(tip.key, first.key);
      assert.deepEqual(tip.seasonal, first.seasonal);
      assert.deepEqual(tip.cautions, first.cautions);
      assert.deepEqual(tip.colorado, first.colorado);
      assert.deepEqual(tip.meals, first.meals);
    } else {
      assert.equal(keys.has(tip.key), false, `key 중복: ${tip.key}`);
      keys.set(tip.key, tip.no);
    }
  }
  assert.deepEqual(dups, [55, 56], '중복 등록 2쌍은 duplicateOf 표기를 유지한다');
  assert.equal(keys.size, 114);
  assert.equal(data.meta.coverage.duplicateEntries.length, 2);
});

test('맞춤 팁 초안: 항목 스키마', () => {
  for (const tip of data.tips) {
    assert.equal(typeof tip.name, 'string');
    assert.ok(tip.name.length > 0);
    assert.ok(CATEGORIES.has(tip.category), `category: ${tip.no} ${tip.category}`);
    assert.equal(typeof tip.createdAt, 'string');
    assert.equal(typeof tip.region, 'string');

    assert.deepEqual(Object.keys(tip.seasonal).sort(), [...SEASONS].sort());
    for (const k of SEASONS) {
      assert.equal(typeof tip.seasonal[k], 'string');
      const len = tip.seasonal[k].length;
      assert.ok(len >= 20 && len <= 140, `seasonal.${k} 길이 ${len} (no=${tip.no})`);
    }
    assert.deepEqual(Object.keys(tip.cautions).sort(), [...CAUTIONS].sort());
    for (const k of CAUTIONS) {
      assert.equal(typeof tip.cautions[k], 'string');
      const len = tip.cautions[k].length;
      assert.ok(len >= 20 && len <= 140, `cautions.${k} 길이 ${len} (no=${tip.no})`);
    }

    assert.equal(typeof tip.colorado.fit, 'string');
    assert.ok(tip.colorado.fit.length >= 20, `colorado.fit 짧음 no=${tip.no}`);
    assert.ok(Array.isArray(tip.colorado.checklist));
    assert.ok(tip.colorado.checklist.length >= 3 && tip.colorado.checklist.length <= 6);
    for (const item of tip.colorado.checklist) {
      assert.equal(typeof item, 'string');
      assert.ok(item.length >= 3, `checklist 항목 짧음 no=${tip.no}`);
    }

    assert.ok(Array.isArray(tip.meals));
    assert.ok(tip.meals.length >= 2 && tip.meals.length <= 3);
    for (const meal of tip.meals) {
      assert.equal(typeof meal.name, 'string');
      assert.equal(typeof meal.why, 'string');
      assert.ok(meal.name.length >= 2 && meal.why.length >= 10);
    }
  }
});

test('맞춤 팁 초안: 금지 패턴(지어낸 전화·가격·운영시간 등) 0건', () => {
  const hits = [];
  for (const tip of data.tips) {
    for (const text of tipTexts(tip)) {
      for (const [re, tag] of BANNED) {
        if (re.test(text)) hits.push({ no: tip.no, tag, text: text.slice(0, 90) });
      }
    }
  }
  assert.deepEqual(hits, [], `금지 패턴 발견: ${JSON.stringify(hits.slice(0, 5))}`);
});

test('맞춤 팁 초안: 장소 간 문장 복사 없음(고유 114곳 기준)', () => {
  const owner = new Map();
  const dups = [];
  for (const tip of data.tips) {
    if (tip.duplicateOf) continue;
    for (const text of tipTexts(tip)) {
      for (const sentence of text.split(/(?<=[.!?。])\s+/)) {
        const s = sentence.trim();
        if (s.length < 18) continue;
        if (owner.has(s) && owner.get(s) !== tip.no) dups.push({ sentence: s, nos: [owner.get(s), tip.no] });
        else owner.set(s, tip.no);
      }
    }
  }
  assert.deepEqual(dups, [], `중복 문장: ${JSON.stringify(dups.slice(0, 3))}`);
});

test('맞춤 팁 초안: 생성 모델·출처·비용 메타가 기록되어 있다', () => {
  assert.equal(data.meta.model, 'gemini-3.8-flash');
  assert.match(data.meta.endpoint, /^https:\/\/api\.arena\.ai\/v1\/chat\/completions$/);
  assert.equal(data.meta.source.url, 'https://camping-food-helper.luxrank.workers.dev/api/secret-gardens');
  assert.equal(data.meta.source.gardenCount, 116);
  assert.ok(data.meta.usage.requests >= 1);
  assert.ok(data.meta.usage.cost_usd > 0 && data.meta.usage.cost_usd < 8, '예산 $8 이하');
  assert.equal(data.meta.validation.missing, 0);
  assert.equal(data.meta.validation.bannedPatterns, 0);
  assert.equal(data.meta.validation.facilityConflicts, 0);
});
