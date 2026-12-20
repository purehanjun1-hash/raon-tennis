// 라온 테니스 조편성: 서버·로그인 없이 이 기기 안에서만 동작
(function () {
  const $ = (s) => document.querySelector(s);
  const KEY = "raon_matches_v1";

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add("hidden"), 2800);
  }

  // ---------- 경기 기록 (이 기기에만 저장) ----------
  const isScore = (n) => Number.isInteger(n) && n >= 0 && n <= 99;
  const isTeam = (t) => Array.isArray(t) && t.length > 0 && t.every((n) => typeof n === "string" && n);
  const isNo = (n) => Number.isInteger(n) && n > 0;
  const valid = (m) => !!m && /^\d{4}-\d{2}-\d{2}$/.test(m.play_date) && isNo(m.game_no) && isNo(m.court_no)
    && isTeam(m.team_a) && isTeam(m.team_b) && isScore(m.score_a) && isScore(m.score_b);
  const tidy = (m) => ({
    play_date: m.play_date, game_no: m.game_no, court_no: m.court_no, match_type: String(m.match_type || ""),
    team_a: m.team_a, team_b: m.team_b, score_a: m.score_a, score_b: m.score_b,
  });
  const order = (a, b) => a.play_date.localeCompare(b.play_date) || a.game_no - b.game_no || a.court_no - b.court_no;
  const store = {
    all() {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : [];
    },
    _save(list) { localStorage.setItem(KEY, JSON.stringify(list.sort(order))); },
    saveDayMatches(date, rows) {
      this._save(this.all().filter((m) => m.play_date !== date).concat(rows.map((r) => tidy(Object.assign({ play_date: date }, r)))));
    },
    // 이 기기에 없는 날짜만 더함 (이미 있는 날의 기록은 건드리지 않음). 반환: 더한 경기 수
    merge(rows) {
      if (!Array.isArray(rows) || !rows.every(valid)) throw new Error("경기 기록 파일이 아니에요.");
      const cur = this.all(), have = new Set(cur.map((m) => m.play_date));
      const add = rows.filter((m) => !have.has(m.play_date)).map(tidy);
      if (add.length) this._save(cur.concat(add));
      return add.length;
    },
  };

  // ---------- 예전 서버 기록을 한 번만 옮겨 오기 ----------
  // 예전 앱에 로그인돼 있던 기기에서만 동작. 실패하면 로그인 정보를 남겨 두고 다음에 열 때 다시 시도.
  const OLD_URL = "https://eetlhxyhynyazwaxisga.supabase.co";
  const OLD_KEY = "sb_publishable_EhTEpmMYqQXoSz4SwXMVHg_p0sn_UL4";
  const OLD_SESSION = "sb-eetlhxyhynyazwaxisga-auth-token";
  async function call(path, opt) {
    const res = await fetch(OLD_URL + path, opt);
    if (!res.ok) throw new Error("서버 응답 " + res.status);
    return res.json();
  }
  async function migrate() {
    const raw = localStorage.getItem(OLD_SESSION);
    if (!raw) return null;
    let s = JSON.parse(raw);
    if (!(s.expires_at * 1000 > Date.now() + 60000)) {
      s = await call("/auth/v1/token?grant_type=refresh_token", {
        method: "POST", headers: { apikey: OLD_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: s.refresh_token }),
      });
      if (!s.expires_at) s.expires_at = Math.floor(Date.now() / 1000) + (s.expires_in || 3600);
      localStorage.setItem(OLD_SESSION, JSON.stringify(s));
    }
    const rows = [];
    for (;;) {
      const page = await call(`/rest/v1/matches?select=*&order=play_date,game_no,court_no&limit=500&offset=${rows.length}`, {
        headers: { apikey: OLD_KEY, Authorization: "Bearer " + s.access_token },
      });
      rows.push(...page);
      if (!page.length) break;
    }
    const n = store.merge(rows);
    localStorage.removeItem(OLD_SESSION);
    return n;
  }

  const draw = () => window.RaonLineup.render($("#view"), { toast, store });
  draw();
  migrate().then((n) => {
    if (n === null) return;
    const y = window.scrollY; draw(); window.scrollTo(0, y);
    toast(n ? `예전 경기 기록 ${n}개를 이 기기로 옮겼어요.` : "예전 서버 확인을 마쳤어요. 새로 옮길 기록은 없어요.");
  }).catch(() => toast("예전 경기 기록을 아직 못 옮겼어요. 다음에 열 때 다시 해 볼게요."));

  // 휴대폰이 저장 공간을 정리할 때 기록을 지우지 않도록 부탁
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    // 새 버전이 올라오면 자동으로 한 번 새로고침
    const hadCtl = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadCtl && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => reg.update()).catch(() => {});
  }
})();
