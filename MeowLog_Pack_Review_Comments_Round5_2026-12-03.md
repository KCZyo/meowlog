# MeowLog Review Pack Review Comments（Round 5 第二轮深挖，2026-12-03）

**Review 对象：** 同一个 `MeowLog_Review_Pack_2026-12-03.zip`（sha `8da3dee9…`）
**呢轮 focus：** Round 4 未睇嘅位 — 全份 API security sweep、docx 内嵌 figure 逐张 vision QA、dist build 新旧核对、CSRF 流程、Vitest 独立 re-run、Figma 证据链。

---

## 结论

**呢轮冇新嘅 high-severity 发现。** 代码同证据链质素比预期仲好（见下面验证记录）。真正阻住交件嘅仍然系 Round 4 嗰三件：§4.1 placeholder、live site 未部署（sw v36 + migrate-v11）、cover AI 声明口径。下面先 record 咗呢轮 new 证实咗嘅嘢，再到 new findings。

---

## 呢轮新增嘅验证记录（全部实测 ✅）

| 检查项 | 结果 |
|---|---|
| **Vitest 独立 re-run**（唔系睇报告，系真行） | `npx vitest run`：**10 files / 65 tests 全绿**，5.45s — 同 README / PROJECT_STATUS / docx 讲嘅 65/10 完全一致 |
| **SQL injection sweep**（全部 api/*.php） | 89 个 `prepare()`；所有 concatenate 位置都系安全模式：`POST_FIELDS` 常量字段列表、`array_fill` placeholder 数组、整数字段（`ASSIST_WINDOW_SECONDS`）；两个 `query()` 系纯静态 SQL 冇用户输入；`LIMIT` 全部 bind param |
| **CSRF 覆盖** | Router 对所有 non-GET 统一 `require_csrf_token()`（`X-CSRF-Token` header + `hash_equals`）；我用 body 传 token 探 live 被 400 拒绝 — 证明呢个 guard 喺 live 都系行紧 |
| **Session 安全** | `session_regenerate_id()` 两处（login / 2FA redeem）、`HttpOnly+Secure+SameSite`、logout 销毁 |
| **HTTP headers**（PHP send） | CSP、HSTS、X-Content-Type-Options: nosniff、Referrer-Policy、Permissions-Policy、`Cache-Control: no-store` — 同 threat model 讲嘅一致 |
| **docx 内嵌 8 张图** | md5 全部 match：Fig 3/4/5/6 composites + Fig 8 schema = 最新 `figure-build/` PNG（即 Round 3 改好嗰版）；Fig 1/2/7 系 AI images；document order 正确 |
| **Vision QA — Figure 8（schema）** | `post_tags: tag VARCHAR(64) / UNIQUE(tag, post_id)` ✅（Round 3 fix 确认落咗去渲染后嘅图）；`verify_sends`、`password_resets(token_hash CHAR(64))`、`follows UNIQUE pair` 全部清晰冇叠字 |
| **Vision QA — Figure 7（architecture）** | 三框双向箭头：Browser/PWA (React+CSS+Emotion) ↔ PHP JSON API (Session+validation) ↔ MariaDB utf8mb4，标题 nuwebspace — 无乱码无矛盾 |
| **dist 新旧核对** | `dist/assets/index-C5VnbTUZ.js` 包含 v36 时代先有嘅 identifier（`meowlog-draft`、`onTwoFactorChanged`、`assistAvailable`、`twoFactor`）→ dist 系依家份 src 出嘅，唔系 stale ✅ |
| **SW 缓存策略 vs docx 声称** | `/api` 永远唔会入 cache（fetch handler 直接放行）；PAGE_CACHE 净存 navigation shell — docx "no user data is cached offline" 成立 ✅ |
| **README 常数 vs 代码** | timeline 5 per cursor page、search LIMIT 50、comments 50 per post / 3 per account、assist 10 per 15 min — 全部对得上 `posts.php` / `engagement.php` / `assist.php` 嘅 const |
| **sw precache list** | 5 个 shell 资源 + /pwa-icons/（唔系 Apache _RESERVED 嘅 /icons/）✅ |

---

## 🔴 仍然 open（Round 4 三件，未变 — 交件前必须处理）

1. **§4.1 placeholder sentence** 仲喺 docx 正文（"The GitHub project board screenshot (issue #28) is pasted here before PDF export."）→ 贴 board 截图 + 删句 + caption + 重计字数。
2. **Live site 系旧版**：live serve `meowlog-v31`（2026-11-28 build）；`migrate-v11.sql` 未行。**Round 5 补充证据**：`DEMO_SCRIPT_EN.md` 嘅 pre-record checklist 写住 "Live site loads from a fresh profile (hard refresh, **SW v36**)" — 以 live 依家嘅状态呢格 check 系填唔落嘅。Fix_Report 入面嗰份 "Consolidated live deployment checklist"（migrate-v11 once → upload 6 个 API 档 → upload dist + sw v36 → prune stale hashed assets → re-run PWA 54 + smoke against live → 5 个 manual spot-check）就系操作手册，行一次搞掂。
3. **Cover AI 声明 vs §4.4**（Perplexity-only + "coding done independently" vs §4.4 承认 AI coding tools + pack 入面嘅 `Cline_Prompt.md`）→ 两处统一口径。

## 🟠 Round 5 新增 / 补充

4. **README 自己打面自己**：同一份 README 有两句 — 一句 "runs nginx in front of PHP and **cannot be relied on for rewrites**"，另一句 "web root with a **rewrite fallback** plus an ErrorDocument 404 — **verified**"。Round 4 建议嘅统一口径同样适用于 README（rewrite fallback 实测 work；query-string API base 系 belt-and-braces 选择；header 要喺 PHP send 先到 client）。
5. **Figma link 匿名 re-check 做唔成**：我呢边两个 browser 去开 `figma.com/design/Pi0k95b1Huh0JwFsAP1EEf/...` 都俾 CloudFront 403 "Request blocked"（bot 防护，唔代表 link 坏；2026-11-28 曾匿名验证过系 Anyone-Can-View）。**要你喺自己部手机/其他装置用无痕模式人手开一次确认**。最坏情况都唔影响 Part 1（docx 已内嵌 composites，唔靠 link），只影响 viva 现场演示。
6. **"Figma prototyped layouts"（§4.2）用词**：pack 入面嘅 `PROTOTYPE_LINKS.md` 系一份 "点样喺 Figma 接 ~56 个 hotspot" 嘅 wiring 计划，但 pack 冇 record 话 prototype 模式最后接好咗未。Wireframe deck（26 artboards + PDF）已经足够支撑 §4.2 嘅 claim；但 viva 如果你讲 "clickable prototype"，要先自己入 Prototype mode 行一次 §C 嗰四条 demo path，接唔好就改讲 "wireframes"。

## 🟡 Nitpick 补充

7. **Figure 7 冇写 Vite / CSRF** — 架构 diagram 净系写 React + CSS + Emotion / Session + validation。唔使改（AI image 重写成本 > 好处），但 viva 被问 "Vite 喺边" 就答 "build tool，属于 frontend box"。
8. `tools/` 三个 `_` 前缀 debug 脚本（`_dbg_reg.py`、`_rm_check.py`、`_e2e_clean_flow.py`）喺 README tools 表冇列（Round 4 #9 重申）— **Part 2 backend/frontend zip 排除**；`db-cleanup.php`、`smtp-spy.php`、`ollama-spy.php` 就有列，呢三个保留冇问题。
9. Smoke suite against live 之后记得删 probe 留低嘅账户/帖（Fix_Report checklist 第 4 步已经写咗呢个 reminder，执行时要当真）。

---

## 两轮 review 合并后嘅「交件前」最短路径

| # | 动作 | 边度做 | 阻住乜 |
|---|---|---|---|
| 1 | 贴 board screenshot、删 placeholder 句、统一 AI 声明 / nginx / CI 三处表述 | Part1 v12 docx | Part 1 Turnitin（14 Jan 16:00） |
| 2 | 重计字数（Word）写返 cover → export PDF | docx | Part 1 |
| 3 | migrate-v11 once → upload API 6 档 + dist/sw v36 → prune old assets | WinSCP + phpMyAdmin | live 同 docx "re-verified live" 兑现；demo recording；Part 2 |
| 4 | Re-run PWA 54 + smoke against live + 5 manual spot-checks + Lighthouse mobile | tools/ | 证据换新版 |
| 5 | 手机无痕开 Figma link 确认 | 你部手机 | viva 演示 |
| 6 | 交 Part 2 zip 时排除 `_*.py` + 所有 config 档 | submission/ | Part 2（21 Jan 16:00） |

*代码层面呢轮真系搵唔到嘢：security sweep、CSRF、session、缓存策略、dist 新鲜度、figure 证据链全部通过。问题全部喺 docx 埋尾同部署尾。*
