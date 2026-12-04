# MeowLog Review Pack Review Comments（Round 7 — 2026-12-04 深度扫荡）

**对象：** `MeowLog_Review_Pack_2026-12-03.zip` — pack 又更新咗一版（**sha `8ab32377…`**，多咗 Round5/6 comment 存档入 repo + PROJECT_STATUS 更新）。呢轮专门扫 Round 6 未逐份睇嘅嘢：threat model 全文、meowassist-setup、About 页、seed、smoke suite、handlers 逐行、README API 表逐格。

---

## ✅ Round 6 唯一嘅 🟠 已经 resolve

PROJECT_STATUS 现在写明 submission zips **REBUILT 2026-12-03 from `8083d72`**：frontend 60 files（含 src/ + `__tests__`，无 node_modules/dist）、backend 30 files（api/ + db/），两份都 record 咗 sha256 同 "byte-matched HEAD file by file"。同埋 Round 4/5/6 comment MD 摆咗入 repo 做 audit trail — 呢个做法本身加分（marker 见到 fix 逐轮有记录）。

## ✅ 呢轮新验证（全部 clean）

1. **Repo 无泄密**：`db.php` built-in defaults 全部空（`assist_url/assist_key` = ''，smtp 空）；`config.example.php` 用 `REPLACE_WITH_TUNNEL_SECRET` placeholder；`meowassist-setup.md` 都只用 placeholder。成个 pack grep 唔到真 token。
2. **Demo credentials 四个位完全一致**：About 页（live 睇到）== `seed-demo.sql`（4 accounts, `two_factor=0`）== README 表 == DEMO_SCRIPT_EN：alex/mia/sam + moderator，全部 `MeowLog2026!`。Marker 由任何一个入口入都唔会撞墙。
3. **PDF == docx 同步**：PDF 提取确认无 "pasted here"、有 Figure 9 + Roadmap 文字、2098、"per account per post"、Cline、"component suite" — Round 4–6 所有修复都落入 PDF；9 张图分布喺 12 页啱位。
4. **smoke suite 系 self-cleaning**：261 个 literal `check()` + dynamic loops = 266（同申报一致）；cleanup 段清晒 `login_attempts/forgot_attempts/verify_sends/...` 同 fixture email 嘅 row — 所以 README 讲 "against the deployed site" 真系做得到而唔污染 live DB。
5. **README §5 API 表 vs 代码逐格对**：13 个 router case 全部喺表入面，guardrails 描述（X-CSRF-Token header、`meowlog_session` HttpOnly/SameSite=Lax/Secure、`session_regenerate_id(true)`、email 从唔 SELECT）全部同 security.php/handlers 实测一致；"five per cursor page" == `TIMELINE_PAGE = 5`。
6. **Handlers 深挖冇 bug**：auth.php 有 **timing equalisation**（unknown email 都 over DUMMY_PASSWORD_HASH 做 password_verify — 连计时都唔泄露账户存在与否，呢啲 Detail 好漂亮）；register 用 UNIQUE key + SQLSTATE 23000 处理 race；password change 要 verify 旧密码；like 靠 UNIQUE key 转 "already liked"；search 用 LIKE wildcard escaping；hashtag regex 排除 C#/F#、cap 10 tags × 64 chars。posts.php ownership rule（WHERE 重复 `user_id = :uid`）贯彻。

## 🟡 两个小发现（一字改动级别，唔使急）

1. **`schema-nuwebspace.sql` 两个 table 唔一致**：`users` 同 `posts` 系 plain `CREATE TABLE`，其余 13 个 table 都有 `IF NOT EXISTS`。如果 marker 手误 import 多次，第 1 句就 error 中止（其他 table 反而静默 no-op）— 行为唔一致。修法：呢两个 table 加 `IF NOT EXISTS`（两处一字）；或者喺 import 步骤写明 "此档只可 import 一次"。Live DB 已经 import 咗，纯粹防手误。
2. **auth.php 无显式 transaction**：register 嘅 users insert + verification row insert 唔系原子操作；中间死咗会剩低 pending user（`email_verified=0`、冇 code row）— 但用户可以 `email/resend` 自愈，而且 code 入面注释都写明 UNIQUE keys 先系真正 guard。唔系 bug，系 design choice — **viva 可能被问** "边度用 transaction"，建议答案：coursework scale 下靠 UNIQUE key + ON DELETE CASCADE 保证一致性，partial failure 有自愈路径；如要 upgrade path 就 register 段包 BEGIN/COMMIT。

## ℹ️ 一个唔使理嘅嘢

docx metadata creator 写住 "Tsung Pak Li"（cover sheet template 原作者）+ lastModifiedBy 系你 — 呢个系学校 template 正常痕迹，Turnitin/评分唔睇 metadata，唔使改。

---

## 状态总结

代码层、文档层、证据链三轮扫荡都 clean。剩低动作冇变：

| # | 动作 | 时间 |
|---|---|---|
| 1 | Part 1 final proof（可选埋 schema 一字 fix + Fig9 重影）→ Turnitin upload | **14 Jan 2027 16:00** |
| 2 | 录 15 分钟 video（#21，剧本已对齐；meowassist-setup 入面仲有 demo checklist 第 5 步讲 honest caveat）| Part 2 前 |
| 3 | Issue #22/#28 按实况 close | — |

**结论：pack 维持 submit-ready；Round 7 净系搵到两啲 cosmetic 级别嘅嘢 — 收敛紧近零。**
