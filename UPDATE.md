# 更新遗器 ID 操作手册

> 用途：游戏版本更新后刷新 `data/relics.md`。
> 触发方式：直接对 Agent 说「更新遗器ID」，Agent 应按下文步骤执行并逐步汇报。

## 一、背景

- 目标服务端：YuukiPS（LunarCore），指令模板 `/give {itemId} s{mainAffixId} {subId}:{count} ... lv15 -maxsteps`。
- 数据源：BWIKI 崩铁遗器分类页（取套装名与单件名）+ YuukiPS 接口 `https://api.yuuki.me/book/item`（取名称为准的遗器 ID）。
- 生成文件：`data/relics.md`（前端运行时读取）、`scripts/cache_relic_names.json`（BWIKI 名称缓存）、`scripts/fetch_report.txt`（抓取报告）。
- 脚本依赖 Python 标准库；BWIKI 会拦截 Python 的 TLS 指纹（HTTP 567），脚本会自动回退到系统 `curl` 取页面。

## 二、筛选与匹配规则（脚本内已固化，供排查时对照）

接口查询参数：`search=<单件名>`、`game=2`、`page=1`、`limit=28`、`lang=CHS`、`version=VERSION`。

命中候选需同时满足：

1. `game == 2`、`type == 9`、`starType == 5`、`sub == 5`；
2. `name == <单件名>`（崩铁返回的名称不带部位后缀，直接全等比较）；
3. 部位以 `id % 10` 为准：`1=头, 2=手, 3=躯干, 4=脚, 5=球, 6=绳`。
   **不要用 `equipType` 判断部位**：位面球会返回 `equipType: 4`，但 `id / main / icon` 尾号都是 5。
4. 外圈（隧洞遗器）只应有 头 / 手 / 躯干 / 脚，内圈（位面饰品）只应有 球 / 绳；与套装类型不符会记为警告；
5. 同一套装内同名部位重复命中、或接口返回多条同部位候选，会记为缺漏 / 警告并写入报告。

## 三、执行步骤

1. **试跑校验（推荐先做，不写文件）**

   ```powershell
   python scripts/fetch_relics.py --trial
   ```

   期望 2 个用例全部「✓ 试跑校验通过」：
   - 外圈 `宝命长存的莳者`：头 61131 / 手 61132 / 躯干 61133 / 脚 61134；
   - 内圈 `神的瞬息欢愉`：球 **63295**（瞬息欢愉的永恒舞台）/ 绳 63296。

   任一失败先查网络 / 代理 / `VERSION`，不要继续全量。

2. **全量抓取并写入**

   ```powershell
   python scripts/fetch_relics.py --full
   ```

   默认即为 `--full`。正常输出包含「已写入 data/relics.md（N 套）」与「已写入 scripts/fetch_report.txt」。

3. **套装名 / 单件名有变化时刷新名称缓存**

   ```powershell
   python scripts/fetch_relics.py --full --refresh-names
   ```

   会重新抓取 BWIKI 分类页与各套装页，覆盖 `scripts/cache_relic_names.json`；新版本新增套装必须加此参数。

4. **网络受限时挂本地代理**

   ```powershell
   $env:YUUKI_PROXY = "http://127.0.0.1:12000"
   python scripts/fetch_relics.py --full
   ```

   `YUUKI_PROXY` 优先级高于脚本内 `PROXY` 常量；curl 回退同样会走该代理。抓取结束后可 `Remove-Item Env:YUUKI_PROXY`。

5. **`VERSION` 过期判定与处理**

   出现下列任一情况，基本可判定 `VERSION` 已过期：

   - 试跑用例失败，或接口返回 `retcode != 200` / `接口返回异常`；
   - 大量套装报「未查到符合规则的五星遗器」；
   - 游戏里已上线的新遗器查不到 ID。

   处理：修改 `scripts/fetch_relics.py` 顶部 `VERSION = "..."`，让其与 YuukiPS 当前崩铁数据版本一致，然后重跑第 1、2 步；不要凭猜测沿用旧值。

6. **核对抓取报告（必须人工过一遍）**

   打开 `scripts/fetch_report.txt`，确认：

   - 首行「总计 / 外圈 / 内圈」符合预期（当前基线：64 套）；
   - 逐条阅读 `[缺漏]` 与 `[警告]`，判断是数据源本身缺条目，还是规则 / 版本问题；
   - BWIKI 页面解析失败的套装会整行写 `-`，前端自动回退为「暂无可选部位」。

7. **数据自检（不依赖浏览器）**

   ```powershell
   npm run smoke
   ```

   期望输出：`套装 64 套 | 主词条 28/28 | 副词条 12/12 | 错误 0 项`，正向流程候选 PASS。套装数随版本增长属正常。

8. **构建验证**

   ```powershell
   npm run typecheck
   npm run build
   ```

   构建后确认 `dist/data/relics.md`、`dist/data/affixes.md` 均存在且为最新（`vite.config.ts` 的 `closeBundle` 会把 `data/*.md` 复制到 `dist/data/`）。

9. **提交与发布**

   ```powershell
   git add data/relics.md scripts/fetch_report.txt
   git commit -m "chore(data): 更新崩铁遗器 ID 至 <版本>"
   git push
   ```

   推送到 `main` 后，GitHub Actions（`.github/workflows/deploy.yml`）会自动构建并部署到 GitHub Pages。

## 四、常见问题

| 现象 | 处理 |
| --- | --- |
| BWIKI 返回 HTTP 567 / 「urllib 被拦截」 | 已自动切换系统 curl；若系统无 curl，安装 curl 或改用代理 |
| `请求失败 ... urlopen error` / 超时 | 网络或接口不可达，重试或设 `YUUKI_PROXY` 代理 |
| 所有套装都缺漏 | 优先怀疑 `VERSION` 过期，其次怀疑接口改版 |
| 新增套装未出现 | 用 `--refresh-names` 重跑；仍无则 BWIKI 分类页尚未收录 |
| 位面球 / 绳 ID 错位 | 确认按 `id % 10` 判定部位，而不是 `equipType` |
| 个别套装全为 `-` | BWIKI 页面解析失败或接口无五星条目，属数据源问题 |
| 页面仍显示旧数据 | 确认浏览器请求的是 `./data/relics.md`，强制刷新 |

## 五、数据格式约束（改 `data/*.md` 时勿破坏）

- `relics.md`：表头必须为「套装名称 | 头 | 手 | 躯干 | 脚 | 球 | 绳」七列；外圈只填前四列，内圈只填后两列，未命中写 `-`。
- `affixes.md`：主词条表需含「部位 / 名称 / key / ID」共 28 行（主词条 ID 按部位独立编号）；副词条表需含「名称 / key / ID」共 12 行（ID 1~12）。
- 表头文字被 [`src/lib/data.ts`](src/lib/data.ts) 用于识别表格类型，改名会直接导致解析失败。
- 主副互斥按 `key` 判断：如 `hp_pct` 作主词条时不能再选 `hp_pct` 作副词条，`hp_flat` 与 `hp_pct` 可以共存。
