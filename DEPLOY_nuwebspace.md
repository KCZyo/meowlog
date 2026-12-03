# MeowLog 上傳 nuwebspace — 步驟 + 驗證梯

> 兩段：A 你喺 WinSCP/phpMyAdmin 做嘅事（或者叫 agent 直接 SFTP 上，方法一樣）；B 上傳完成之後嘅 remote 驗證。
> 全部檔案已經 staging 喺 `MeowLogApp\_deploy\`，直接喺 WinSCP 拖，唔好由 project 其他位置拖（避免拖錯 dist 舊版或者 config.local.php）。
>
> > **目前狀態（2026-11-26 第二更）：MeowAssist 後端已上線但預設 OFF。** DB 已跑 `migrate-v8.sql`（assist_attempts throttle 表，agent 已用 one-off helper 喺 live 執行＋自刪，唔好再跑）。SW `meowlog-v19`（v18 = hashtag；v19 = assist）。新 route `POST assist`（shorten/summarise/help，10 次/15 分鐘/帳戶，`ASSIST_MAX_PER_WINDOW`）。live 而家 `assist_url` 係空：session 答案 assistAvailable=false，前端完全唔顯示 assist 掣 — 即 live 外觀零變化。開通方法：Mac mini 開 `ngrok http 11434`（免費 plan 嘅 stable hostname；舊文提過嘅 cloudflared quick tunnel 已唔用，會比 429），將 URL+model+key 填入 server 邊 `api/config.php` 嘅 assist_url/assist_model/assist_key（winSCP 改），即刻生效。步驟全文喺 `docs/meowassist-setup.md`。**Smoke 190/190（新 section 8f 用 tools/ollama-spy.php 假 Ollama 測成條 path，唔使 GPU）、PWA 54/54。**

> **2026-11-25 comment 功能上線實測**：後端 `posts/{id}/comments`（GET/POST）+ `attach_comment_counts`、前端 PostCard 💬 計數 link、seed-demo.sql 已加入 6 個 demo comments。本地 smoke **131/131**、PWA **53/53**、live ladder **10/10**（posts 全部帶 commentCount、post7=2 replies、stale bundle 已删）。**注意：live DB 嘅 comment 係經 API 加嘅，唔係 seed import；如果 ever re-seed，先清 post_comments 再 import，唔係 UNIQUE id 會撞。**

## A. 上傳步驟（順序唔好亂）

0. WinSCP：Options > Preferences > Panels > **Show hidden files**（否則 `.htaccess` 睇唔到）
1. phpMyAdmin（nuwebspace panel）→ 選 database `w26047798` → SQL tab：
   - **新 database**：貼 `db\schema-nuwebspace.sql` 全文 → Go，再貼 `db\seed-demo.sql`（4 個 demo 帳戶 alex/mia/sam/moderator + 8 個 post，錄影直接用）
   - **已經有 v1 數據**（之前上過無 admin 版）：貼 `db\migrate-v2-admin.sql` → Go（ADD 兩個 column + 加 moderator 帳戶；唔會刪數據）。呢檔唔可以跑两次，column 已存在會報錯 — 正常。
   - **已經有 v2 數據（2026-11-25 加）**：貼 `db\migrate-v3.sql` 再貼 `db\migrate-v4.sql` → Go（全部係 CREATE TABLE IF NOT EXISTS；可以重複跑，冇風險）。
2. WinSCP 連到 site root（public_html）：
   - `_deploy\webroot\` 入面全部 → 放到 web root 頂層（index.html、assets\、pwa-icons\、manifest.webmanifest、offline.html、sw.js）
     **留意：pwa-icons 個 FOLDER 要真係上咗去**（之前試過淨係拖檔案漏咗 folder → icon 404 唔俾 install）
     **唔好放返去叫 `icons\`**：host 把 URL path `/icons/` 留咗做自己嘅 error pages，個 folder 上咗_disk_都係 404。而家全部用 `/pwa-icons/`（manifest、sw precache、index.html favicon 都已經改好）
   - `_deploy\api` 成個 folder → 放 web root，變成 `api\`
   - 上傳 `_deploy\api\config.nuwebspace.php` 去 `api\`，然後 **rename 做 `config.php`**
3. **上傳 web root 頂層兩個 hidden dot file**（WinSCP 要 Show hidden files 先搶得到）：
   - `_deploy\webroot\.htaccess` → web root 頂層（SPA deep-link fallback：Rewrite 到 index.html + `ErrorDocument 404 /index.html`）。呢個檔嘅 canonical copy 而家喺 `deploy\webroot.htaccess`（repo 入面），唔好再淨係靠 _deploy（re-stage 會 rmtree webroot）
   - **已實證**：呢個 host 雖然前面有 nginx，但 per-directory `.htaccess` 真係俾 Apache 讀 — `api\.htaccess` 嘅 deny rule 實測回 403，web root fallback 實測 deep link 200。之前「nginx 所以 htaccess 冇用」嘅擔心係多慮。
   - 同時確保 web root 冇旧 `.htaccess` 留低打交
4. **唔好上傳**：`api\config.local.php`、`api\config.nuwebspace.php`（原名）、`node_modules`、`frontend\src`、OneDrive copy。`_deploy\` 已經係剔好嘅 copy。
5. 上傳完即刻跑 B 全部（叫 agent 跑就得，佢有 paramiko SFTP 直接上傳+驗證，md5 逐檔核對）。

### A′. 清除遠端 smoke/驗證賬戶（必做，phpMyAdmin → SQL tab）

遠端驗證跑完後可能留低驗證賬戶（`dep_verify_tmp`、`live_e2e_*` 之類）：

```sql
DELETE FROM posts WHERE user_id IN (SELECT id FROM users WHERE username LIKE 'dep_verify%' OR username LIKE 'live_e2e%');
DELETE FROM users WHERE username LIKE 'dep_verify%' OR username LIKE 'live_e2e%';
```

（API 冇 delete-account endpoint，所以要手動 SQL 清。alex/mia/sam/moderator 唔好刪，錄影用。）

## B. 驗證梯（remote 逐層證明；agent 有現成 script 跑）

| # | Check | 證明到咩 | 預期（已實測） |
|---|---|---|---|
| 1 | `GET /api/index.php?meowlog_route=session` | PHP 行到、query-string routing 正常 | JSON，含 csrfToken |
| 2 | `GET /api/index.php?meowlog_route=posts` | DB 連到、schema 已导入、utf8mb4 完好 | 8 個 seed posts，emoji 冇變 ??? |
| 3 | `GET /api/config.php` | deny rule 生效 | **403** ✅（htaccess 實證有效） |
| 4 | `GET /api/index.php?meowlog_route=users/alex` | handler 層全部正常 | alex + posts |
| 5 | 瀏覽器 sign in alex → post → refresh | session cookie Secure/HTTPS 正常、資料持久 | 保持登入、post 喺度 |
| 6 | address bar 直接入 `https://.../u/alex` | deep link 層 | 見到 @alex profile ✅（web root .htaccess fallback） |
| 7 | Chrome install 圖示 / chrome://install | PWA installable | 可 install；installed 版斷網 show offline 頁 ✅（CDP audit 12/12） |
| 8 | `GET /pwa-icons/icon-512.png` | icon 路徑冇撞 host reserved path | 200 + md5 同本地一致 |
| 9 | admin 三連：anon `admin/posts`→401；normal user→403；moderator→200 見全部 posts | role middleware 正常 | ✅（35/35 live regression 包含 hide→public 404→author badge→restore 保留 updated_at→admin delete） |
| 10 | Welcome gate flow： anon `/` 見 "Welcome to MeowLog"、`/timeline` 見 timeline；login→`/` 見 timeline；logout→返 Welcome | 新 auth flow live 正確 | ✅（Playwright 6/6 + 9/9） |

### Remote write probe 注意（自己 curl 先知道）

- register/login 都要先 GET `session` 攞 CSRF token（同 session cookie 一齊 send），唔係直接 POST 就得
- 呢個 API 嘅 write endpoints 回 **200 唔係 201** — 對照 smoke-api 時唔好當 regression
- 用完嘅 probe 帳戶即刻用 A′ 嘅 SQL 清走

## 改嘢之後要 bump 嘅嘢（quick reminder）

- 改 `frontend/` 任何嘢：`npm run build` → `frontend/public/sw.js` 頂部 `VERSION` 升一字頭（v8 而家）→ 重新 stage `_deploy\webroot\` → 上傳 → 清走遠端 `assets/` 入面舊 hash 檔
- 改 icon/logo：`powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1` → 都要 bump SW（icon 喺 precache 入面）→ 檢查 maskable safe zone（worst content radius ≤ 33% of size；make-icons.ps1 header 有寫點計）
- 改 `api/src/`：唔使 bump SW（API 從不 cache），但要重跑 smoke-api 對 live 嘅 base URL

## 交嘅時候（Part 2 submission，記住）

- backend zip：`api\` 入面**一定要剔除 `config.php` / `config.local.php` / `config.nuwebspace.php`**（zip 唔跟 .gitignore，要人手剔），保留 `config.example.php`
- frontend zip：全部 source，**冇 node_modules**，可以冇 dist
- URL + 兩個 zip + 15 分鐘片
- 錄影建議順序：Welcome gate → create account → post emoji → edit（驗證 timestamp）→ moderator login → admin panel hide post → 轉返 ordinary user 睇 timeline 冇咗條 post + 自己條 show hidden badge → deep link 試一個 404 → install PWA → 斷網重開 show offline

---

## SMTP / email 能力實測（2026-11-25，為 future password-reset 研究）

用 self-deleting helper（放 public_html root，跑完 self-unlink）實測 nuwebspace：

```
PHP: 8.1.2-1ubuntu2.14
mail() exists: yes
sendmail_path: /usr/sbin/sendmail -t -i
fsockopen smtp.gmail.com:465/587: OPEN   ← outbound TCP 25/465/587 無 firewall 擋
fsockopen localhost:25: blocked          ← 冇本地 sendmail daemon
mail() call returned: false              ← mail() 存在但無 MTA，實際送唔出
```

結論：
1. **mail() 不可靠** — 無本地 daemon，call 直接 false。
2. **但 outbound SMTP/SMTPS 到 Gmail (465/587) 係 OPEN** → future password-reset 技術上可行，做法係 PHP 直接 openssl socket + SMTP AUTH 到 Gmail App Password（唔使 third-party API key，免費，符合 taught stack）。
3. 代價：要喺 repo/config 儲一個 Gmail app password（config.nuwebspace.php 已 gitignore，可接受）；Gmail 對 send-only 帳號有 quota，demo 量完全夠。
4. 如 Part 2 時間不夠，現行 design（冇 self-service reset，admin 幫手 reset + login throttle 防撞庫）已經係 defensible 嘅 platform-constraint 決定，加唔加都講得通。

---

## SFTP 實際可通嘅路（2026-12-03 實測補記）

2026-12-03 redeploy 時發現：**直接 `paramiko` 連 `nuwebspace.co.uk:22` 開 SFTP 一定死**
（auth 成功但 subsystem EOF / exec denied —— edge 主機根本冇 SFTP subsystem）。
WinSCP 個 saved session `w26047798@w26047798` 之前就預咗正確玩法：
**先 SSH tunnel 去 `nuwebspace.co.uk`，再由 tunnel 內部連 `w26047798:22`，SFTP 喺個內層主機上面。**

paramiko 重現（2026-12-03 用呢個方法 upload 晒 25 檔，md5 逐檔 OK，live 即刻見 sw v36）：

```python
edge = paramiko.SSHClient(); edge.connect("nuwebspace.co.uk", username=..., password=...)
ch = edge.get_transport().open_channel("direct-tcpip", ("w26047798", 22), ("127.0.0.1", 0))
inner = paramiko.SSHClient(); inner.connect("w26047798", username=..., password=..., sock=ch)
sftp = inner.open_sftp()   # /var/www/html 呢先係 web root
```

- web root 係 `/var/www/html`（唔係 public_html）；`api/config.php` 同其他 site 唔好碰
- 2026-12-03 上傳清單：webroot 10 檔（index.html/sw.js/assets 2 檔/manifest/offline/robots/.htaccess/pwa-icons 2 檔）+ api 15 檔（index.php/.htaccess/src/**）
