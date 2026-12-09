# 수면모드 웹앱 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 등록된 유튜브 영상 중 랜덤으로 재생하고 설정 시간(기본 30분) 후 페이드아웃·정지하는 안드로이드용 PWA.

**Architecture:** 빌드 도구 없는 정적 사이트(vanilla JS ES 모듈). 순수 로직(링크 파싱, 랜덤 선택, 타이머/볼륨 계산, 저장)은 `src/`의 작은 모듈로 분리해 `node --test`로 검증하고, `src/app.js`가 DOM·YouTube IFrame API·Wake Lock을 연결한다. GitHub Pages로 배포.

**Tech Stack:** HTML/CSS/JS(ES2020 모듈), YouTube IFrame Player API, Screen Wake Lock API, Service Worker, Node 20+ `node:test`, Playwright(스모크 테스트, 사전 설치됨).

**Spec:** `docs/superpowers/specs/2026-12-09-sleep-mode-design.md`

## Global Constraints

- 대상: 안드로이드 크롬, 홈 화면 추가(PWA). 서버·로그인·DB 없음.
- 기본 시간 30분, 설정에서 변경 가능(1–180분 정수).
- 종료 전 마지막 10초(10000ms) 동안 볼륨을 선형으로 0까지 줄인 뒤 정지.
- 타이머 동안 Wake Lock 유지, 종료/중지 시 해제.
- 데이터는 localStorage 키 `sleepmode.settings` 하나에 JSON으로 저장.
- UI 문구는 한국어, 매우 어두운 테마(배경 `#000`, 글자 `#555` 계열).
- 외부 런타임 의존성 없음(package.json은 테스트 스크립트용만).

## Review Focus

1. **등록 영상 0개에서 시작** → 시작 버튼 비활성 + "설정에서 영상을 등록하세요" 안내. (Task 3 테스트)
2. **영상 1개만 등록, 30분 전에 끝남** → 같은 영상을 다시 재생(멈추지 않음). (Task 1 `pickNext` 테스트)
3. **모든 영상이 재생 불가(퍼가기 금지)** → 무한 건너뛰기 대신 연속 실패가 등록 수에 도달하면 세션 종료 + "재생 가능한 영상이 없어요" 표시. (Task 3 `Session` 테스트)
4. **화면 잠깐 껐다 켬/탭 전환 후 복귀** → Wake Lock 재획득, 남은 시간은 벽시계 기준이라 정확. (Task 1 `remainingMs` 테스트 + Task 3 visibilitychange 처리)
5. **잘못된/중복 링크 등록** → 잘못된 링크는 "유튜브 링크가 아니에요", 중복은 추가하지 않고 "이미 등록된 영상이에요". (Task 1 `addVideo` 테스트)

---

### Task 1: 순수 로직 모듈

**Files:**
- Create: `package.json` (`"type": "module"`, `"scripts": {"test": "node --test tests/"}`)
- Create: `src/youtube.js`, `src/playlist.js`, `src/timer.js`, `src/storage.js`
- Test: `tests/youtube.test.js`, `tests/playlist.test.js`, `tests/timer.test.js`, `tests/storage.test.js`

**Interfaces:**
- Produces:
  - `parseVideoId(url: string) -> string | null` — `watch?v=`, `youtu.be/`, `shorts/`, `embed/`, `m.youtube.com`, `music.youtube.com` 지원; ID는 `/^[A-Za-z0-9_-]{11}$/`.
  - `pickNext(ids: string[], lastId: string | null, rng = Math.random) -> string | null` — 빈 배열이면 null, 1개면 그 ID, 2개 이상이면 `lastId` 제외 후 균등 선택.
  - `remainingMs(startMs: number, durationMs: number, nowMs: number) -> number` (0 미만이면 0)
  - `volumeAt(remainingMs: number, fadeMs = 10000, base = 100) -> number` (정수, 0–base)
  - `formatRemaining(ms: number) -> string` ("mm:ss", 올림 초; 60분 이상이면 "h:mm:ss")
  - `DEFAULT_SETTINGS = { videos: [], minutes: 30 }`; `videos` 원소는 `{ id: string, url: string }`
  - `loadSettings(storage: Storage) -> Settings` — 키 없음/깨진 JSON/잘못된 형태면 `DEFAULT_SETTINGS` 복사본
  - `saveSettings(storage: Storage, settings: Settings) -> void`
  - `addVideo(settings, url) -> { settings, error: null | "invalid" | "duplicate" }` (불변 갱신)
  - `removeVideo(settings, id) -> Settings`
  - `setMinutes(settings, minutes) -> Settings` (1–180 범위로 clamp, 정수 반올림, NaN이면 30)

- [ ] **Step 1: 실패하는 테스트 작성** — 핵심 단언:
```js
assert.equal(parseVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10'), 'dQw4w9WgXcQ');
assert.equal(parseVideoId('https://youtu.be/dQw4w9WgXcQ?si=x'), 'dQw4w9WgXcQ');
assert.equal(parseVideoId('https://youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
assert.equal(parseVideoId('hello'), null);
assert.equal(pickNext([], null), null);
assert.equal(pickNext(['a'], 'a'), 'a');                       // Review Focus 2
assert.equal(pickNext(['a', 'b'], 'a', () => 0.99), 'b');
assert.equal(pickNext(['a', 'b', 'c'], null, () => 0), 'a');
assert.equal(remainingMs(1000, 30*60000, 1000 + 31*60000), 0);  // Review Focus 4
assert.equal(volumeAt(20000), 100); assert.equal(volumeAt(5000), 50); assert.equal(volumeAt(0), 0);
assert.equal(formatRemaining(29*60000 + 41000), '29:41'); assert.equal(formatRemaining(400), '00:01');
// storage: 가짜 Storage({getItem,setItem})로 테스트
assert.deepEqual(loadSettings(fake('{broken')), { videos: [], minutes: 30 });
assert.equal(addVideo(DEFAULT_SETTINGS, 'nope').error, 'invalid');           // Review Focus 5
const r = addVideo(DEFAULT_SETTINGS, 'https://youtu.be/dQw4w9WgXcQ');
assert.equal(addVideo(r.settings, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ').error, 'duplicate');
assert.equal(setMinutes(DEFAULT_SETTINGS, 999).minutes, 180);
```
- [ ] **Step 2:** `npm test` → FAIL (모듈 없음)
- [ ] **Step 3:** 위 시그니처대로 4개 모듈 구현
- [ ] **Step 4:** `npm test` → 전부 PASS
- [ ] **Step 5:** 커밋 `feat: add pure logic modules`

### Task 2: 화면 구성과 설정(영상 등록)

**Files:**
- Create: `index.html`, `style.css`, `src/app.js`
- Test: `tests/e2e/smoke.mjs` (Playwright, `npm run e2e` = `node tests/e2e/smoke.mjs`; 로컬 `python3 -m http.server`로 서빙, `https://www.youtube.com/iframe_api` 요청은 route로 스텁)

**Interfaces:**
- Consumes: Task 1의 storage/youtube 함수 전부.
- Produces: DOM id — `#home`, `#start`, `#empty-hint`, `#settings-btn`, `#settings`, `#url-input`, `#add-btn`, `#add-error`, `#video-list`(각 항목에 `.remove` 버튼), `#minutes-input`, `#settings-close`, `#session`, `#player`(YT가 교체할 div), `#remaining`, `#stop`, `#message`. 화면 전환은 `hidden` 속성으로.

- [ ] **Step 1: 실패하는 스모크 테스트** — 단언: 처음 로드 시 `#start` disabled 이고 `#empty-hint` 보임(Review Focus 1); 설정 열고 `https://youtu.be/dQw4w9WgXcQ` 추가 → `#video-list li` 1개; 같은 ID 다시 추가 → `#add-error` 텍스트 "이미 등록된 영상이에요"; `nope` → "유튜브 링크가 아니에요"; 새로고침 후에도 목록 1개 유지; 닫으면 `#start` enabled; `.remove` 클릭 → 0개.
- [ ] **Step 2:** `npm run e2e` → FAIL
- [ ] **Step 3:** `index.html`(viewport meta, `theme-color #000`, `<script type="module" src="src/app.js">`), 어두운 `style.css`(큰 시작 버튼, 버튼 최소 48px 높이), `app.js`의 설정 화면 로직 구현. 목록 항목은 썸네일 `https://i.ytimg.com/vi/<id>/default.jpg` + ID 표시. 입력값 변경 즉시 `saveSettings`.
- [ ] **Step 4:** `npm run e2e` → PASS, `npm test` → PASS
- [ ] **Step 5:** 커밋 `feat: add home and settings screens`

### Task 3: 수면 세션(재생·타이머·페이드·Wake Lock)

**Files:**
- Create: `src/session.js`
- Modify: `src/app.js` (시작/중지 연결, YT API 로드)
- Test: `tests/session.test.js`, `tests/e2e/smoke.mjs` (세션 시나리오 추가)

**Interfaces:**
- Consumes: `pickNext`, `remainingMs`, `volumeAt`, `formatRemaining`.
- Produces: `createSession({ ids, durationMs, player, wakeLock, now, onTick, onEnd }) -> { start(): void, stop(reason?: string): void, handleEnded(): void, handleError(): void }`
  - `player`: `{ load(id), setVolume(n), stop() }` 어댑터 (app.js에서 YT.Player를 감쌈; `load`는 `loadVideoById`, `stop`은 `stopVideo`)
  - `wakeLock`: `{ acquire(): Promise<void>, release(): Promise<void> }` (app.js에서 `navigator.wakeLock` 감쌈; 미지원/거부 시 조용히 무시)
  - `onTick(remainingMs)` 매 500ms, `onEnd(reason: "timeout" | "stopped" | "no-playable")`
  - 틱마다 `player.setVolume(volumeAt(remaining))`; 남은 시간 0이면 `player.stop()`, `wakeLock.release()`, `onEnd("timeout")`.
  - `handleEnded()` → `pickNext(ids, current)` 로드, 연속 실패 카운터 0으로.
  - `handleError()` → 실패 카운터+1; `>= ids.length`이면 `stop`하고 `onEnd("no-playable")`(Review Focus 3), 아니면 다음 영상.
  - 실패 카운터는 영상이 실제 재생 상태(`PLAYING`)에 들어가면 0으로 — app.js가 `session.handlePlaying()` 호출(인터페이스에 포함: `handlePlaying(): void`).

- [ ] **Step 1: 실패하는 단위 테스트** (가짜 player/wakeLock/now, `setInterval` 대신 테스트에서 `tick()` 노출을 위해 `createSession`이 `scheduler` 옵션(`{ every(ms, fn) -> cancel }`) 받음, 기본값은 setInterval):
  - start → `wakeLock.acquire` 1회, `player.load`가 ids 중 하나로 1회.
  - now를 durationMs−5000으로 진행 후 tick → `setVolume(50)`.
  - durationMs 경과 tick → `player.stop` 1회, `wakeLock.release` 1회, `onEnd('timeout')`, 이후 tick 무반응.
  - ids `['a','b']`에서 `handleError` 2회 연속 → `onEnd('no-playable')`; 사이에 `handlePlaying` 있으면 종료 안 함.
  - `stop()` → `onEnd('stopped')`, release 1회.
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3:** `session.js` 구현. `app.js`: 시작 버튼 클릭(사용자 제스처 안에서) → YT.Player 생성/재사용(`playerVars: { autoplay: 1, playsinline: 1, rel: 0 }`), `onStateChange` ENDED→`handleEnded`, PLAYING→`handlePlaying`, `onError`→`handleError`. `#remaining`에 `formatRemaining`. `document.visibilitychange`가 visible이 되면 세션 중일 때 `wakeLock.acquire()` 재호출(Review Focus 4). 종료 시 `#home`으로 돌아가고, `no-playable`이면 `#message`에 "재생 가능한 영상이 없어요".
- [ ] **Step 4:** e2e에 추가 — 스텁 YT로 영상 1개 등록, 시작 → `#session` 보임, `#remaining` 이 `/^\d\d:\d\d$/`, `#stop` → `#home` 복귀. `npm test && npm run e2e` → PASS
- [ ] **Step 5:** 커밋 `feat: add sleep session with fade-out and wake lock`

### Task 4: PWA·배포

**Files:**
- Create: `manifest.webmanifest`, `sw.js`, `icons/icon.svg`, `icons/icon-192.png`, `icons/icon-512.png`, `README.md`
- Modify: `index.html` (manifest 링크, SW 등록)

**Interfaces:**
- manifest: `name "수면모드"`, `short_name "수면모드"`, `start_url "./"`, `scope "./"`, `display "standalone"`, `background_color/theme_color "#000000"`, 아이콘 192/512 PNG(`purpose "any maskable"`).
- `sw.js`: 앱 셸(`./`, `index.html`, `style.css`, `src/*.js`, manifest, 아이콘) 캐시 이름 `sleepmode-v1`; 네트워크 우선·캐시 폴백; youtube 도메인 요청은 가로채지 않음.
- 아이콘 PNG는 `icon.svg`(어두운 배경의 초승달)를 Playwright로 렌더해 생성.
- 모든 경로 상대경로(GitHub Pages 하위 경로 `/sleep_mode/` 대응).

- [ ] **Step 1:** e2e에 단언 추가 — `link[rel=manifest]` 로드 200, `navigator.serviceWorker.ready` 해결됨.
- [ ] **Step 2:** `npm run e2e` → FAIL
- [ ] **Step 3:** 위 파일 작성. README(한국어): GitHub Pages 켜는 법(Settings → Pages → 브랜치 선택), 안드로이드 크롬에서 "홈 화면에 추가", 화면 자동 꺼짐 시간 안내, 퍼가기 금지 영상은 건너뛴다는 안내.
- [ ] **Step 4:** `npm test && npm run e2e` → PASS
- [ ] **Step 5:** 커밋 `feat: make installable PWA and add README`
