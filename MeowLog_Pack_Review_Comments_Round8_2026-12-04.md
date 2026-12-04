# MeowLog Review Pack — Round 8 Verdict（2026-12-04）

**对象：** Desktop pack 現行版 sha `70ccf9af…`（注意：Round 8 note 寫嘅 `007faedc…` 係更早 snapshot — 而家呢版係 superset，除 note 列嘅嘢之外仲包含 Round 7 兩個 🟡 fix。兩版順序一致，唔係問題，只係 note 寫早咗。）

## Checklist 逐項 — 全部 ✅

| 項 | 實測 |
|---|---|
| docx 25 parts 全 scan | **淨 core.xml 改咗**，其餘 24 parts byte-identical vs Round 7。全 parts grep：`CHAN King Hung` ×3（title/creator/lastModifiedBy），無 Tsung、無陳景鴻、無 tracked changes（w:ins/w:del）、無 comments/people.xml。其餘 grep 命中全部係 false positive（正文 "author's text"、PNG 隨機 bytes、styles 入面 "table of authorities" style 名） |
| docx 開檔 | Word COM 實開：`opens=OK / 12 pages / words_full=2251` — 冇損壞（zip testzip 都 clean） |
| 正文與 Round 7 完全一致 | **數學上保證**：document.xml 等 24 parts byte-identical → 正文零改動；2251/12pp 實測重覆；PDF page 9 有 "Figure 9" caption、page 1 有 2098 stamp |
| PDF | md5 與 Round 7 PDF **byte-identical**；metadata 無 /Author，得 Producer/Creator = "Microsoft® Word for Microsoft 365"（中文版顯示）+ 日期 — 冇人名 |
| 其他冇變 | pack diff：code/tests/dist 全部 byte-identical。改咗嘅 4 檔全部有理由：PROJECT_STATUS（record metadata scrub + backend sha）、**schema-nuwebspace.sql（我 Round 7 🟠#1 fix：users/posts 加 IF NOT EXISTS，已驗證入 zip）**、**threat-model.md（Round 7 🟡#2：新增 "registration is not one transaction" accepted-risk 段 — viva 答案已經寫咗喺文檔入面）** |
| Submission zips（實測 disk） | frontend sha `398def80…` 60 files（含 src/ + 11 個 test 檔，無 dist/node_modules/_dbg）✓；backend sha `29db68ed…` 30 files（得 config.example、內含 schema fix）✓；spot md5 對 repo HEAD 全等；repo @ `3e48eb3` clean，commit chain 完整（069ea64→621fead→33e9d7d→3e48eb3） |

## 兩個 pure informational（唔使理）

- core.xml `dcterms:modified` 仍係 2026-11-27（zip 層 scrub 唔會更新时间戳；v12 一直係 script 砌檔所以唔會 bump）。冇人檢查呢個，唔使改。
- `docProps/app.xml` 仲有 template 殘留 cached stats（Pages 8 / Words 2427）— Word 開檔即重算，Turnitin 唔讀呢檔。

## VERDICT

**✅ GOOD TO GO — 開始拍片，交 Part 1 之後唔再動 pack。**

Round 4→8 五輪 review findings 全部 resolve；呢版連 metadata 同 viva 預備答案都補齊。剩低全部係你嘅行政動作（upload 14 Jan、拍片、2027-01-20 live smoke close #22）。
