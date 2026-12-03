# MeowLog Review Pack Review Comments（Round 4，2026-12-03）

**Review 对象：** `MeowLog_Review_Pack_2026-12-03.zip`（Desktop，202 个文件，sha256 开头 `8da3dee9` — 同桌面份 file 完全 match，确认系 FINAL 版）
**Review 方法：** 全部数字同声称都同 repo（HEAD `09860f1`）、Word COM、live site probe 实测核对，唔靠记忆。

---

## 一句话总评

内容已经好完整、好自洽 — 上一 round 嘅 fix 全部落实咗，commit hash、suite 数字、throttle 数值全部对得上代码。**剩低嘅问题集中喺 Part 1 docx 最后埋尾（3 处）同 live site 未部署最新 build**，冇一件系大手术，但有两件系 marker 一眼就见到嘅 credibilty 位。

---

## 验证记录（实测，全部通过 ✅）

| 检查项 | 结果 |
|---|---|
| pack 入面 MeowLogApp vs repo `09860f1` | 所有 git-tracked 文件齐全，md5 抽样全部 match；多出来嘅只有 `frontend/dist/`（build 证据，OK） |
| Table 5 引用嘅 11 个 commit hash（1d1dcf6 … 626b8d5） | 全部真实存在，日期同描述吻合 |
| Suite 数字 266 API / 54 PWA / 65 component | README、PROJECT_STATUS、docx 三处一致；ci.yml 真系每次 push 行 lint+build+component suite |
| Throttle / limits vs 代码 | login 5 次 fail/15 min ✓；e-mail code 3 send + 5 wrong/15 min ✓；reset link 3600 秒（"one-hour single-use" ✓）；comments 50 per post、3 per user per post ✓；MeowAssist 10/15 min ✓ |
| Lighthouse（tools/lighthouse-live-2026-11-26.json） | performance / accessibility / best-practices / SEO 四项全部 100，mobile 模式 ✓ |
| 字数（Word COM 实测） | 全文（连 cover）2161；cover 后正文 2027；11 页。cover 申报 2029 — 差 2 字，2200 上限内 ✅ |
| 8 张 figure | 全部嵌入；Fig 1/2/7 标 AI-generated、Fig 3-6 标 Figma author-created，同 AI 声明吻合 |
| Secrets 卫生 | pack 冇任何真实 credential；得 `config.example.php`（冇 password）；seed 4 个账户全部 bcrypt hash；.gitignore 正确忽略 config.php / config.nuwebspace.php / _deploy |
| Brief 关键条款 | Part 1 = 14 Jan 2027 16:00 ✓、Part 2 = 21 Jan 16:00 ✓、2000 字 +10% ✓、AI 声明必须有 ✓ |
| Live site probe | session 200+csrf ✓、posts 5 笔 ✓、config.php 403 ✓、icon 200 ✓、`/timeline` deep link 返 app shell ✓、404 fallback ✓、anon admin 401 ✓ |

---

## 🔴 交件前必须处理（直接影响分数 / 诚信）

### 1. §4.1 张 placeholder sentence 仲喺正文度

Docx 依家有一段：

> "The GitHub project board screenshot (issue #28) is pasted here before PDF export."

呢句系**提醒自己嘅 to-do，唔系报告内容** — marker 会当佢系正文睇。做法：喺呢个位贴埋 GitHub Project board 截图，**删走呢句**，再为张图加个短 caption（caption 会计字数，image 本身唔计）。贴完重新计一次字数先 export PDF。

### 2. Live site 仲行旧版（最紧要嘅一件）

实测：live 而家 serve 紧 `sw.js` 版本 **meowlog-v31**（最后部署系 2026-11-28，commit `eeb23f5`），index.html refer 嘅 JS bundle 都系旧 hash（`index-B2DrxodO.js`，本地 dist 已经系 `index-C5VnbTUZ.js`）。即系话：

- v32–v36 所有修复（2FA 关闭要 current password、draft key per-user、fail-closed register、stale 2FA mark、reset form 标签、/me 保留 assist）都**未上线**；
- `migrate-v11.sql`（`verify_sends` 表）**未喺 live DB 行过** — 呢个会令 code send limit 失效，即系 live 嘅 e-mail code 流程同你 demo script 讲嘅唔同。

而 Part 1 Table 5 写住 "Every feedback point has been actioned and **re-verified live**"。喺你重新 deploy 之前，呢句系唔成立嘅 — viva 问句 "即开 live site 示范下" 就着字。

跟 `MeowLog_Fix_Report_2026-12-01.md` 入面嘅 live deployment checklist 行：
1. phpMyAdmin 行 `db/migrate-v11.sql` **一次**（咪再行 v10）；
2. upload 新 `dist/*` 去 web root + `api/`（md5 verify）；
3. 再行一次 verification ladder（session→posts→config 403→deep link）+ PWA suite against live；
4. 顺手 re-run mobile Lighthouse，换走 tools/ 份 2026-11-26 旧 report。

### 3. Cover AI 声明同 §4.4 自相矛盾

Cover 写：得 **Perplexity** 做 ideas / criticism / images，而且 "**All writing, architecture, and coding were done independently by the student**"。
但 §4.4 自己写：AI coding tools "speed up drafting and boilerplate, but introduced subtle faults…"；而 pack 入面就摆住 `Cline_Prompt.md`（12.5KB 完整 coding-agent prompt）。

Brief 明确要求 AI 声明要 specific，亦写明 required information 缺失/不实可以 zero。建议：cover 声明补返一句 AI coding assistant（Cline）用喺 code drafting、所有输出经自己 review + 自动化 test suite gate — 同 §4.4 同一个口径。呢个系 content / 学术诚信问题，唔系 grammar。

---

## 🟠 应该改（事实表述唔一致，viva 陷阱位）

### 4. Table R4 个括号 "(nginx ignores .htaccess)" 同你嘅实测记录矛盾

你自己嘅 `DEPLOY_nuwebspace.md` 写住「**已實證**：per-directory .htaccess 真係俾 Apache 讀 — deny rule 實測 403、deep link 實測 200」（我今天 probe live 都再证实）。README 个 "cannot be relied on for rewrites" 都过强。建议统一口径：

> "Routing travels as `?meowlog_route=` query string (the proven-safe mode on this host); `.htaccess` provides the files-deny rule and SPA deep-link fallback, both verified live (403 / 200); security headers and CSP are sent from PHP because the nginx front end drops header directives set in `.htaccess`."

咁样既保留 commit `dfe44db` 个真实发现（header 要喺 PHP send），又唔同份文件互相打面。

### 5. CI 范围写到太大

Table R5 "CI re-runs lint, build and **the suite**" 同 §4.3 "re-run in CI and against the deployed site" — 实际 ci.yml 净系行 **component suite**（smoke 266 同 PWA 54 需要 running API + Chrome，README 自己都注明 left local）。Marker 打开 GitHub Actions 见到嘅只会系 lint + build + Vitest。改成：

> "component suite runs in CI on every push; the API and PWA suites re-run locally and against the deployed site."

### 6. Lighthouse evidence 过期

份 report 系 2026-11-26，早过 Round 2/3 所有改动。数字大概率仲系 100，但第 2 项 redeploy 之后顺手 re-run 换档最稳阵。

---

## 🟡 Nitpick（得闲先做，唔会死）

7. **字数申报**：cover 2029 vs Word 实测正文 2027。贴完 board screenshot 之后用同一方法（page 2 起计）重计，将申报值 update 到同 marker 嘅 recount 相差 ±3 之内。
8. §2.2 "capped at 50 per post and **three per account**" — code 系 3 per account **per post**。加返 "per post" 三个字，防止 viva 追问。
9. `tools/_dbg_reg.py`、`tools/_rm_check.py`、`tools/_e2e_clean_flow.py` 三个 debug 脚本喺 README tools 表冇列 — review pack 冇问题，但 **Part 2 交件 zip 记得排除**（或者补返一行说明）。
10. Table R10 最后一个 cell 结尾 "…decks re-exported to match" 少咗个句句号。
11. Figma share link（`ShareLink_AnyoneCanView.txt`）交件前用 browser 匿名开一次，确认未变 login wall。

---

## 建议执行顺序（预计 2–3 小时，全部唔使改 application code）

1. **docx 三处**：§4.1 贴 screenshot + 删 placeholder 句；AI 声明补 Cline 口径；R4 / R5 / §4.3 表述修正（+ nitpick 8/10）→ 重新计字数写返入 cover → export PDF。
2. **Live deploy**：migrate-v11 once → upload dist + api → verification ladder + PWA suite live → Lighthouse re-run。
3. **收尾**：Table 5 / PROJECT_STATUS 确认 "deployed and re-verified" 成真；GitHub issue #21（片）、#22（packages）、#28（Part 1 submit）跟进。

---

*以上全部结论有实测记录支撑；对上一 round（2026-12-03 Round 2 review comments）嘅 14 项逐一对过 — 全部已经喺 pack 入面落实。*
