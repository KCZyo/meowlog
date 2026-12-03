# MeowLog Review Pack Review Comments（Round 6 — 新版 pack 复查，2026-12-03）

**Review 对象：** `MeowLog_Review_Pack_2026-12-03.zip` — 注意 Desktop 份已经喺 **16:49 换咗新版**：212 entries、sha256 `1acb0841…`、多咗 **Part 1 成品 PDF**、`fig9_roadmap.png` + 新 Lighthouse JSON。旧版（202 entries、`8da3dee9…`）嘅 Round 4/5 comments 入面三件 🔴 已经喺呢版处理咗 — 以下全部实测确认。

---

## ✅ Round 4/5 red 全部 resolve（逐项实测）

| 之前嘅 problem | 新 pack 状态 |
|---|---|
| §4.1 placeholder sentence 喺正文 | **已删**，改成 Figure 9 GitHub board Roadmap 截图 + caption，md5 同 `figure-build/fig9_roadmap.png` 一致，位置喺 §4.1 正文后、timeline 表前 ✅ |
| Live site 旧版（sw v31、migrate-v11 未行） | **已 redeploy**：live `sw.js` = `meowlog-v36`、index 用 `index-C5VnbTUZ.js`（同 pack dist 一样）。完整 ladder 复跑：session+csrf 200 ✓、posts 5 笔 200 ✓、`config.php` **403** ✓、anon admin **401** ✓、`/u/alex` deep link 200 带 shell ✓、404 fallback ✓、icon512 200 ✓ |
| Cover AI 声明 vs §4.4 矛盾 | **已统一**：cover 而家写明 Perplexity（ideas/criticism/images）+ **Cline coding agent（student 写 brief、每份 diff 自己 review、suite gate 先 merge）**；§4.4 同一口径 ✅ |
| Table R4 "(nginx ignores .htaccess)" | 改成 "the nginx front end drops .htaccess **header directives**" — 同 live 403/fallback 证据吻合；README 个自相矛盾句都改咗 ✅ |
| Table R5/§4.3 CI 夸大 | "CI re-runs lint, build and the **component** suite; API and PWA suites re-run locally and against the deployed site" ✅ |
| "three per account" 含糊 | §2.2 已经系 "three per account **per post**" ✅ |
| `_*` debug 脚本冇列明 | README 现在列出三个 `_*.py` 做 "scratch, not part of any suite (**excluded from the Part 2 submission zip**)" ✅ |
| Lighthouse report 过期 | tools/ 有 `lighthouse-live-2026-12-03-mobile.json`（**93/100/100/100**）+ desktop（99/100/100/100）；docx Table R6 同步改成诚实数字 ✅ |
| 字数申报 | Word 实测正文（cover 后）**2098 = cover 申报 2098** 一字不差；全文 2251；**12 页**；pack 入面嘅 PDF 都系 12 页 ✅ |

Live 新 API 行为都 proof 咗：错密码 login → 401 "Invalid email or password."（冇泄露账户存在与否）、forgot → 200 通用答案（`forgot_attempts` throttle 表明显已经喺 live DB 行咗）。Fix_Report 都补咗 "Round 4" 章节记录成件事。Repo 到 `8083d72`，工作区干净。

---

## 🟠 Round 6 新发现（一件，Part 2 先用到）

### Submission zips 已经过期 — 交 Part 2 前必须 rebuild

`PROJECT_STATUS.md` 仲写住 `submission/meowlog-frontend.zip` + `meowlog-backend.zip` 系 **built 2026-11-28**。但 12 月头开始（Round 1 fix：`be922c1…93d27c2`、Round 2：`8d0bc93…4ade649`）改咗唔少 **API + frontend code** — fail-closed register、2FA 绑定、comment cap、draft namespace、schema 可重复等等。嗰两份 zip 入面系 **11-28 旧代码**。

做法（Part 2 deadline 前任何时间都得，但愈早愈好）：
1. 由 `8083d72`（或最终 freeze commit）重新打包：frontend zip 要含 `src/` 源码（**净 dist = zero**，brief 明文），backend zip 含 `api/` + `db/`；
2. 排除：`api/config.php` / `config.local.php` / `config.nuwebspace.php` / `config.smoke.php`、`_dbg_reg.py` / `_rm_check.py` / `_e2e_clean_flow.py`、`node_modules`；
3. 打包后 grep 一次 credential 扫描（Gmail app token、DB password 等）；
4. 更新 PROJECT_STATUS 嗰两行 "built" 日期 + 档案数。

## 🟡 建议（唔阻交件）

1. **Figure 9 可以影得更好**（可选，5 分钟）：依家张系成个浏览器窗口 — 见到 tab strip（仲有个 phpMyAdmin tab）、右面包数个 extension icon（橙 shield / 红三角），而且最顶行（#7）同最底行（#18 "Write one-page threat model…"）俾画面裁走一半。如果要重新 capture：用 Win+Shift+S 净 clip GitHub project 由标题到最后一行完整，唔好带 browser chrome；caption 唔使改（字数 2098 唔会变），换图后重新 export PDF 就得。依家版本都已经够用 — 路线图、issue 编号、Oct→Jan 时间轴、Today marker 都睇到。
2. **Lighthouse 措辞**：docx 已经 honest（mobile 93），viva 讲嘅时候咪顺口讲成 "all 100s" — desktop 先系 99/100×3。
3. **Figma share link**：另一个 session 已经 curl-200 验证过；viva 前用电话无痕模式人手开多次做 double-check 就稳阵。

---

## 而家仲剩低嘅嘢（全部 owner 动作，冇代码)

| # | 动作 | Deadline |
|---|---|---|
| 1 | Part 1：final proof →（可选：换 Fig9 截图再 export）→ Turnitin upload | **14 Jan 2027 16:00** |
| 2 | Rebuild submission zips（见上面 🟠）+ credential scan | 21 Jan 前 |
| 3 | 录 15 分钟 demo video（#21；剧本已对齐 sw v36 + live 新版）| 21 Jan 后先交（Part 2 之后）|
| 4 | Issue #22（packages）+ #28（proof+submit）跟住实际情况 close | — |

**总评：新版 pack 已经系 submit-ready 状态。** 两轮半 review 搵出嚟嘅问题全部清零；代码层（security sweep、CSRF、缓存、figure 证据链、测试数字）两轮都 pass。剩低全部系行政动作。
