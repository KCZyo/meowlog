# MeowLog Review Pack — Round 8 交办 notes（2026-12-04）

**俾 review AI 嘅上下文：** 呢版 pack 係 Round 7 之後唯一改動嘅 rebuild。前七輪全部 findings 已 resolve（Round 4-7 comment MD 喺 repo root 做 audit trail）。

## 呢版 pack 改咗乜（相比 Round 7，sha 007faedc…）

1. **Part 1 docx metadata 清洗**（owner 要求：personal coursework 唔应该出现其他人嘅名）：
   - `dc:creator`: "Tsung Pak Li"（学校 cover sheet template 原创建者）→ **CHAN King Hung**
   - `dc:title`: "KV6025 cover sheet.docx" → "MeowLog Part 1 - Design Report (KV6025)"
   - `cp:lastModifiedBy`: 陳景鴻_HUNG → CHAN King Hung（同一人，統一拼音）
   - 改法係 zip 層只替換 `docProps/core.xml`，其餘 24 個 part byte-unchanged
   - docx 25 个 part 全部 scan 過：除 core.xml 之外冇任何 author 字段／tracked changes／comments
   - Word 实测确认：Author / Last Author / Title 已啱；**words_full 2251、12 pages 冇變**（cover 嘅 2098 stamp 都冇變，正文零改動）
   - custom.xml 入面 "SolidFramework / Microsoft: Print To PDF" 係学校 cover PDF converter 嘅 tooling 痕跡，冇人名，保留
2. **PDF 冇重新 export**：PDF Info 本來就冇人名（Creator/Producer 只係 "Microsoft 365 v Microsoft Word"），同 Round 7 逐 byte 相同
3. **repo 加咗 Round 7 comment MD archive + PROJECT_STATUS metadata 說明**（HEAD 見 pack 入面 git 無，但 PROJECT_STATUS 有記錄）

## 請幫我 check 呢幾點（Round 8 範圍應該好窄）

- [ ] docx 所有 part 再 grep 一次 author/creator/人名：應該得 core.xml 三个字段，全部係 CHAN King Hung
- [ ] docx 可以正常開、唔損壞（zip rebuild 後）
- [ ] 正文與 Round 7 版完全一致（得 metadata 變）：2251 words full / 2098 stamp / 12 pages / Figure 9 喺 page 9
- [ ] PDF 未變：無 Author key、無人名
- [ ] 其他一啲都冇變：代碼、tests（smoke 266 / Vitest 65）、submission zips（frontend `398def80…` / backend `29db68ed…`）

## 交件前剩低嘅動作（owner 行政，唔使 review）

| # | 動作 | 時間 |
|---|---|---|
| 1 | Part 1：final human proof → Turnitin upload | **14 Jan 2027 16:00** |
| 2 | 15 分鐘 demo video（#21，DEMO_SCRIPT_EN.md 劇本） | Part 2 前 |
| 3 | 2027-01-20：live-URL smoke → close #22；close #28 | 交 Part 2 時 |

**如果 verdict 係 good to go：直接拍片 + 交 Part 1，唔再動 pack。**
