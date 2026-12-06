#!/usr/bin/env node
// 무중단 헬스체크: 프런트엔드, 헬스체크 API, 게스트 API, 회원 API 가드, 외부 날씨 API(Open-Meteo)를 점검한다.
//
// 판정 규칙
//  - 기대한 상태 코드가 아니거나, 응답이 5초(SLOW_MS)를 넘거나, 연결이 실패하면 장애.
//  - 장애로 보이면 3초 뒤 한 번 더 확인한다(일시적인 콜드 스타트 오탐 방지).
//  - 외부 API(Open-Meteo)는 critical:false — 재시도를 한 번 더 하고, 그래도 실패하면 '경고'로만
//    남긴다(종료 코드 0, 텔레그램 미발송). 2026-11~12 실패 4건이 모두 GitHub 러너→Open-Meteo
//    연결 시간 초과(UND_ERR_CONNECT_TIMEOUT)였고 앱 자체는 정상이었다. 앱은 예보 캐시로 대체한다.
//  - /api/health 는 Firestore 연결까지 확인하는 공개 엔드포인트다(개인 데이터 없음).
//  - 게스트도 앱을 쓸 수 있으므로 /api/sample · /api/generate-image 는 토큰 없는 빈 요청에
//    400(프롬프트 없음)을 돌려주는 것이 정상이다. Gemini는 호출되지 않아 쿼터를 쓰지 않는다.
//  - /api/secret-gardens 는 게스트에게도 공개 목록을 주되, 비밀번호 필드가 새면 장애로 본다.
//  - /api/auth/me 는 토큰 없이 부르면 401 auth_required 여야 한다(회원 API 가드 확인).
//
// 알림
//  - 장애가 있으면 TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID로 텔레그램 메시지를 보낸다.
//  - 실패 시 종료 코드 1로 끝나므로 GitHub Actions 실패 메일도 함께 받는다.
//
// 환경변수 (모두 선택)
//  UPTIME_BASE_URL     기본 https://camping-food-helper.luxrank.workers.dev (Cloudflare Workers 운영 주소)
//  UPTIME_WEATHER_URL  기본 Open-Meteo 가평 좌표 예보 URL
//  TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID

import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const BASE_URL = (process.env.UPTIME_BASE_URL || 'https://camping-food-helper.luxrank.workers.dev').replace(/\/+$/, '');
const WEATHER_URL = process.env.UPTIME_WEATHER_URL
  || 'https://api.open-meteo.com/v1/forecast?latitude=37.8311&longitude=127.5097&current=temperature_2m';

export const SLOW_MS = 5000;
const REQUEST_TIMEOUT_MS = 15000;
const RETRY_DELAY_MS = 3000;

// 서버가 반환한 임의의 본문/오류 메시지는 로그에 남기지 않는다.
// 운영자가 조치할 수 있는 공개 설정 코드만 고정 목록으로 표시한다.
const CONFIG_PROBLEMS = {
  storage_not_configured: 'FIREBASE_SERVICE_ACCOUNT 미설정: Vercel Production 환경변수 등록 후 재배포 필요',
  firebase_credentials_invalid: 'FIREBASE_SERVICE_ACCOUNT 형식/필수 항목/키 유효성 확인 필요',
  firebase_project_not_configured: 'FIREBASE_PROJECT_ID 또는 서비스 계정 project_id 설정 필요',
  firestore_database_missing: 'Firestore 데이터베이스가 없음: Firebase 콘솔에서 기본 Firestore 데이터베이스 생성 필요',
  firestore_permission_denied: 'Firestore 권한 거부: 서비스 계정에 대상 프로젝트의 Firestore 권한(예: Cloud Datastore User/Editor) 부여 필요',
};

export function statusReason(status, expected, text) {
  let detail = '';
  try {
    const code = JSON.parse(text)?.code;
    if (Object.hasOwn(CONFIG_PROBLEMS, code)) detail = ` — ${code}: ${CONFIG_PROBLEMS[code]}`;
  } catch { /* 비 JSON 응답은 상태 코드만 기록한다 */ }
  return `HTTP ${status} (기대값 ${expected})${detail}`;
}

export const CHECKS = [
  {
    name: '프론트엔드 (메인 페이지)',
    method: 'GET',
    url: `${BASE_URL}/`,
    expectStatus: 200,
  },
  {
    name: '헬스체크 /api/health (Firestore 연결)',
    method: 'GET',
    url: `${BASE_URL}/api/health`,
    expectStatus: 200,
    validateBody: (text) => {
      const json = JSON.parse(text);
      if (json?.ok !== true) return '헬스체크 응답이 ok:true가 아님';
      if (!['firestore', 'local'].includes(json?.storage)) return '저장소 상태가 올바르지 않음';
      return null;
    },
  },
  {
    name: '게스트 API /api/sample',
    method: 'POST',
    url: `${BASE_URL}/api/sample`,
    body: {},
    expectStatus: 400, // 빈 요청 → 400이면 정상 (Gemini 미호출, 게스트도 호출 가능)
  },
  {
    name: '게스트 API /api/generate-image',
    method: 'POST',
    url: `${BASE_URL}/api/generate-image`,
    body: {},
    expectStatus: 400, // 빈 요청 → 400이면 정상 (이미지 생성 미호출)
  },
  {
    name: '게스트 API /api/secret-gardens (Firestore 읽기)',
    method: 'GET',
    url: `${BASE_URL}/api/secret-gardens`,
    expectStatus: 200,
    validateBody: (text) => {
      const json = JSON.parse(text);
      if (!Array.isArray(json?.gardens)) return '스팟 목록 응답이 올바르지 않음';
      // 공개 응답에 인증 정보가 새어 나오면 그 자체가 장애로 본다.
      const leaked = json.gardens.some(
        (garden) => garden && (Object.hasOwn(garden, 'password') || Object.hasOwn(garden, 'passwordHash'))
      );
      return leaked ? '공개 스팟 목록에 비밀번호 필드가 포함됨' : null;
    },
  },
  {
    name: '회원 API 가드 /api/auth/me (비로그인 401)',
    method: 'GET',
    url: `${BASE_URL}/api/auth/me`,
    expectStatus: 401,
    validateBody: (text) => {
      const json = JSON.parse(text);
      return json?.code === 'auth_required' ? null : '토큰 없는 회원 API 요청이 401 auth_required가 아님';
    },
  },
  {
    name: 'Open-Meteo 날씨 API',
    method: 'GET',
    critical: false,
    retries: 2,
    url: WEATHER_URL,
    expectStatus: 200,
    validateBody: (text) => {
      const json = JSON.parse(text);
      return typeof json?.current?.temperature_2m === 'number' ? null : '응답에 current.temperature_2m이 없음';
    },
  },
];

/** 한 번 요청해서 결과 객체를 만든다. 예외를 던지지 않는다. */
export async function probe(check, fetchImpl = fetch) {
  const started = Date.now();
  try {
    const init = {
      method: check.method,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { 'User-Agent': 'camping-food-helper-uptime/1.0' },
    };
    if (check.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(check.body);
    }
    const res = await fetchImpl(check.url, init);
    const text = await res.text();
    const elapsedMs = Date.now() - started;

    if (res.status !== check.expectStatus) {
      return { ok: false, elapsedMs, reason: statusReason(res.status, check.expectStatus, text) };
    }
    if (check.validateBody) {
      let problem = null;
      try { problem = check.validateBody(text); } catch (e) { problem = `본문 파싱 실패: ${e.message}`; }
      if (problem) return { ok: false, elapsedMs, reason: problem };
    }
    if (elapsedMs > SLOW_MS) {
      return { ok: false, elapsedMs, reason: `응답 지연 ${elapsedMs}ms (기준 ${SLOW_MS}ms 초과)` };
    }
    return { ok: true, elapsedMs, reason: `HTTP ${res.status}` };
  } catch (e) {
    const elapsedMs = Date.now() - started;
    const reason = e?.name === 'TimeoutError' || e?.name === 'AbortError'
      ? `연결 시간 초과 (${REQUEST_TIMEOUT_MS}ms)`
      : `요청 실패: ${e?.cause?.code || e?.message || e}`;
    return { ok: false, elapsedMs, reason };
  }
}

/** 실패하면 한 번 더 확인하고, 두 번째 결과를 최종 결과로 쓴다. */
export async function checkWithRetry(check, fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms))) {
  const first = await probe(check, fetchImpl);
  if (first.ok) return { ...first, retried: false };
  const retries = Math.max(1, check.retries || 1);
  let last = first;
  for (let i = 0; i < retries; i++) {
    await sleep(RETRY_DELAY_MS * (i + 1));
    last = await probe(check, fetchImpl);
    if (last.ok) break;
  }
  return { ...last, retried: true, firstReason: first.reason };
}

/** critical:false 인 점검(외부 API)은 실패해도 장애로 세지 않는다. */
export function splitFailures(results) {
  const failed = results.filter((r) => !r.ok);
  return {
    failures: failed.filter((r) => r.critical !== false),
    warnings: failed.filter((r) => r.critical === false),
  };
}

export function buildAlertText(failures, when = new Date()) {
  const lines = failures.map((f) => `• ${f.name}: ${f.reason} (${f.elapsedMs}ms)`);
  return [
    `🚨 캠핑음식 도우미 장애 감지`,
    `시각: ${when.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} (KST)`,
    ...lines,
    `확인: ${BASE_URL}`,
  ].join('\n');
}

async function sendTelegram(text, fetchImpl = fetch) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.warn('::warning::TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID가 없어 텔레그램 알림을 보내지 않았습니다.');
    return false;
  }
  const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    // 토큰이 로그에 남지 않도록 응답 본문은 출력하지 않는다
    console.error(`텔레그램 전송 실패: HTTP ${res.status}`);
    return false;
  }
  return true;
}

function writeSummary(results) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const rows = results.map((r) =>
    `| ${r.ok ? '✅' : '❌'} | ${r.name} | ${r.reason}${r.retried ? ' (재확인)' : ''} | ${r.elapsedMs}ms |`);
  appendFileSync(file, [
    `### 헬스체크 ${new Date().toISOString()}`,
    '',
    '| 결과 | 대상 | 상세 | 응답 시간 |',
    '|---|---|---|---|',
    ...rows,
    '',
  ].join('\n'));
}

// 로그 다운로드가 제한된 환경에서도 Checks API로 실패 원인을 확인할 수 있다.
export function failureAnnotation(result) {
  const escape = (value) => String(value).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  return `::error::${escape(`${result.name}: ${result.reason} (${result.elapsedMs}ms)${result.retried ? ` [첫 시도: ${result.firstReason}]` : ''}`)}`;
}

async function main() {
  const results = [];
  for (const check of CHECKS) {
    const r = await checkWithRetry(check);
    results.push({ name: check.name, critical: check.critical, ...r });
    if (!r.ok) {
      const line = failureAnnotation({ name: check.name, ...r });
      console.error(check.critical === false ? line.replace(/^::error::/, '::warning::') : line);
    }
    console.log(`${r.ok ? 'OK  ' : check.critical === false ? 'WARN' : 'FAIL'} ${check.name} — ${r.reason} (${r.elapsedMs}ms)${r.retried ? ' [재확인 후 결과]' : ''}`);
  }
  writeSummary(results);

  const { failures, warnings } = splitFailures(results);
  if (failures.length === 0) {
    console.log(warnings.length ? `✔ 앱 점검 통과 (외부 API 경고 ${warnings.length}건)` : '✔ 모든 점검 통과');
    return;
  }

  try {
    await sendTelegram(buildAlertText(failures));
  } catch (e) {
    console.error(`텔레그램 전송 중 오류: ${e?.name || 'Error'}`);
  }
  console.error(`✖ 장애 ${failures.length}건`);
  process.exit(1);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await main();
}
