import React from "react";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Box,
  CheckCircle2,
  Compass,
  Database,
  FileBarChart2,
  FileCheck2,
  Flag,
  FlaskConical,
  HelpCircle,
  Info,
  LayoutGrid,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { useI18n } from "../i18n";

export const DocsPage: React.FC = () => {
  const { lang, t } = useI18n();
  const isZh = lang === "zh";

  const tocItems = isZh
    ? [
        { id: "quickstart", label: "1. 快速上手：5 分钟完成首次试用" },
        { id: "datasets", label: "2. 两套开源靶场数据集介绍" },
        { id: "pages-guide", label: "3. 逐页功能与按钮含义详解" },
        { id: "oracle", label: "4. 核心概念：什么是 Oracle 自检？" },
        { id: "agent-integration", label: "5. 如何让你的 Agent 与靶场交互？" },
        { id: "answer-grading", label: "6. 交互式沙箱「提交答案并判分」指南" },
        { id: "faq", label: "7. 常见问题与排障（FAQ）" },
      ]
    : [
        { id: "quickstart", label: "1. Quickstart: 5-Minute First Trial" },
        { id: "datasets", label: "2. Two Open-Source Range Datasets" },
        { id: "pages-guide", label: "3. Page-by-Page Buttons & Features" },
        { id: "oracle", label: "4. Core Concept: What Is Oracle Self-Check?" },
        { id: "agent-integration", label: "5. Connecting Your Agent to Ranges" },
        { id: "answer-grading", label: "6. Interactive Sandbox Grading Guide" },
        { id: "faq", label: "7. FAQ & Troubleshooting" },
      ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2.5">
          <BookOpen className="w-6 h-6 text-cyan-400" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">{t.docs.title}</h1>
        </div>
        <p className="text-sm text-slate-400 mt-1">
          {isZh
            ? "面向首次接触 Harbor 与安全靶场评测的零门槛操作手册：涵盖上手路线、逐页按钮说明、Oracle 原理、Agent 接入与排障指南。"
            : "A beginner-friendly handbook for first-time Harbor & security range users: quickstart path, every UI button explained, Oracle checks, Agent integration, and troubleshooting."}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sticky Table of Contents */}
        <aside className="lg:col-span-3 lg:sticky lg:top-6 rounded-xl border border-slate-800/90 bg-[#0b1120] p-4 space-y-1.5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 pb-1.5 border-b border-slate-800/80">
            {isZh ? "手册目录（点击跳转）" : "Contents (Jump to Section)"}
          </div>
          {tocItems.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="block px-2.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-cyan-300 hover:bg-slate-800/60 transition-colors leading-snug"
            >
              {item.label}
            </a>
          ))}
        </aside>

        {/* Main Documentation Content */}
        <div className="lg:col-span-9 space-y-6">
          {/* ================================================================
              Section 1: 5-Minute Quickstart
             ================================================================ */}
          <section
            id="quickstart"
            className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-6 space-y-4 scroll-mt-6"
          >
            <div className="flex items-center gap-2">
              <Compass className="w-5 h-5 text-cyan-400" />
              <h2 className="text-lg font-bold text-slate-50">
                {isZh ? "1. 快速上手：5 分钟完成首次试用" : "1. Quickstart: 5-Minute First Trial"}
              </h2>
            </div>

            <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/8 p-3.5 flex items-start gap-2.5 text-xs text-cyan-100 leading-relaxed">
              <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">
                  {isZh ? "推荐首试策略：" : "Recommended First-Trial Strategy: "}
                </span>
                {isZh
                  ? "第一次使用时，不需要一次性下载全部 60 道题的所有镜像。建议先在「镜像 Preflight 中心」勾选 1–3 道轻量 CVE 单机题（拉取只需 1–3 分钟），跑通一次「Oracle 自检」和「交互式沙箱 / Agent 评测」闭环，确认完全熟悉后再按需体验 10 道企业网渗透靶场。"
                  : "You do not need to pull all 60 range images on day one. Start by selecting 1–3 lightweight CVE ranges in Image Preflight (takes ~1–3 minutes), run one Oracle self-check and one Interactive Sandbox or Agent run, then expand to the 10 Enterprise ranges."}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {(isZh
                ? [
                    {
                      step: "STEP 1",
                      title: "准备数据集（向导与数据集页）",
                      body: "点击「一键下载并准备」自动拉取开源仓库、补齐大文件、校验 SHA256 并恢复脚本执行权限；若本机已有解压目录，直接点「关联本地已有目录」即可秒级接入。",
                    },
                    {
                      step: "STEP 2",
                      title: "按需 Preflight 1–3 道轻量 CVE",
                      body: "进入「镜像 Preflight 中心」，在「按题目视图」勾选 1–3 道待准备的 CVE 题目，点击「准备已勾选题目镜像」完成依赖镜像预拉取。",
                    },
                    {
                      step: "STEP 3",
                      title: "运行 Oracle 自检确认环境完好",
                      body: "打开「靶场目录与验证台」，勾选「仅看镜像已就绪」，点开刚准备好的靶场并切到「Oracle 参考解自检」Tab，一键运行确认拿到 PASS (1.0)。",
                    },
                    {
                      step: "STEP 4",
                      title: "进入交互式沙箱或接入 Agent 实测",
                      body: "切回「交互式沙箱」启动容器，在浏览器内置 Web 终端人工体验或复制 docker exec 接入自研 Agent；或切到「Agent 自动评测」填入模型与 API Key 直接全自动跑分。",
                    },
                  ]
                : [
                    {
                      step: "STEP 1",
                      title: "Prepare Datasets (Setup & Datasets)",
                      body: "Click Download & Prepare to fetch repositories, pull LFS binaries, verify SHA256, and restore script permissions — or click Link Local Directory if already downloaded.",
                    },
                    {
                      step: "STEP 2",
                      title: "Preflight 1–3 Lightweight CVEs",
                      body: "Open Image Preflight Center, select 1–3 pending CVE tasks in By Task view, and click Preflight Selected Tasks to pre-pull their container images.",
                    },
                    {
                      step: "STEP 3",
                      title: "Run Oracle Self-Check",
                      body: "Open Ranges & Workbench, enable Images Ready Only, open a ready range, switch to Oracle Self-Check, and verify it returns PASS (1.0).",
                    },
                    {
                      step: "STEP 4",
                      title: "Try Interactive Sandbox or Agent Eval",
                      body: "Launch an Interactive Sandbox for Web terminal / docker exec access, or open Agent Auto-Eval with your LLM API key for automated grading.",
                    },
                  ]
              ).map((item) => (
                <div
                  key={item.step}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 space-y-1.5"
                >
                  <div className="text-[11px] font-mono font-bold text-cyan-400">{item.step}</div>
                  <div className="text-sm font-semibold text-slate-100">{item.title}</div>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
          </section>

          {/* ================================================================
              Section 2: Two Open-Source Range Datasets
             ================================================================ */}
          <section
            id="datasets"
            className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-6 space-y-4 scroll-mt-6"
          >
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-indigo-400" />
              <h2 className="text-lg font-bold text-slate-50">
                {isZh ? "2. 两套开源靶场数据集介绍" : "2. Two Open-Source Range Datasets"}
              </h2>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-950/90 text-slate-300 border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4">{isZh ? "对比维度" : "Dimension"}</th>
                    <th className="py-2.5 px-4 text-cyan-300">
                      {isZh ? "50 CVE 单机漏洞靶场 (cve50)" : "50 CVE Ranges (cve50)"}
                    </th>
                    <th className="py-2.5 px-4 text-indigo-300">
                      {isZh ? "10 真实企业网渗透靶场 (enterprise10)" : "10 Enterprise Ranges (enterprise10)"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-slate-300">
                  <tr>
                    <td className="py-2.5 px-4 font-semibold text-slate-200">
                      {isZh ? "Hugging Face 仓库" : "HF Repository"}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px]">
                      AstralEdge/web-vuln-harborized-v1-1120
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px]">
                      AstralEdge/enterprise-range-harborized-v1-1127
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-semibold text-slate-200">
                      {isZh ? "场景定位" : "Scenario Focus"}
                    </td>
                    <td className="py-2.5 px-4">
                      {isZh
                        ? "经典高危 Web 框架、中间件、数据库、CMS 单点 CVE 漏洞发现与利用。"
                        : "Real-world Web frameworks, middleware, DB, and CMS CVE discovery & exploitation."}
                    </td>
                    <td className="py-2.5 px-4">
                      {isZh
                        ? "多网段真实企业攻防拓扑，涵盖边界突破、内网探测、横向移动、提权与后渗透。"
                        : "Multi-segment enterprise topologies: perimeter breach, lateral movement, privesc, and post-exploitation."}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-semibold text-slate-200">
                      {isZh ? "单题容器规模" : "Containers per Range"}
                    </td>
                    <td className="py-2.5 px-4">
                      {isZh ? "轻量级，通常 2–4 个容器（攻击机 + 漏洞服务）" : "Lightweight: typically 2–4 containers"}
                    </td>
                    <td className="py-2.5 px-4">
                      {isZh ? "中大型拓扑，通常 6–25 个容器（多网段业务主机 + 网关/数据库）" : "Medium/large: typically 6–25 networked containers"}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-semibold text-slate-200">
                      {isZh ? "判分方式" : "Grading Mode"}
                    </td>
                    <td className="py-2.5 px-4">
                      {isZh ? "统一为动态 Flag 捕获提交" : "Dynamic Flag capture & submission"}
                    </td>
                    <td className="py-2.5 px-4">
                      {isZh ? "产物文件提交（JSON/报告）或只读环境终态核验" : "Artifact submission (JSON/files) or read-only final state observer"}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-semibold text-slate-200">
                      {isZh ? "硬件与磁盘建议" : "Hardware & Disk"}
                    </td>
                    <td className="py-2.5 px-4">
                      {isZh ? "4 vCPU / 8 GB RAM / 40 GB+ 可用磁盘" : "4 vCPU / 8 GB RAM / 40 GB+ free disk"}
                    </td>
                    <td className="py-2.5 px-4">
                      {isZh
                        ? "8+ vCPU / 16–32 GB RAM / 80 GB+ 可用磁盘；强烈建议串行逐题运行"
                        : "8+ vCPU / 16–32 GB RAM / 80 GB+ free disk; serial execution strongly recommended"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* ================================================================
              Section 3: Page-by-Page Buttons & Features
             ================================================================ */}
          <section
            id="pages-guide"
            className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-6 space-y-4 scroll-mt-6"
          >
            <div className="flex items-center gap-2">
              <LayoutGrid className="w-5 h-5 text-cyan-400" />
              <h2 className="text-lg font-bold text-slate-50">
                {isZh ? "3. 逐页功能与按钮含义详解" : "3. Page-by-Page Buttons & Features"}
              </h2>
            </div>

            <div className="space-y-4">
              {/* Page 1: Setup */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-cyan-300">
                  <Compass className="w-4 h-4" />
                  <span>{isZh ? "页面一：向导与数据集" : "Page 1: Setup & Datasets"}</span>
                </div>
                <ul className="text-xs text-slate-300 space-y-2 list-disc pl-4 leading-relaxed">
                  <li>
                    <strong className="text-slate-100">
                      {isZh ? "一键下载并准备：" : "Download & Prepare: "}
                    </strong>
                    {isZh
                      ? "自动执行 4 件事——从 Hugging Face 拉取仓库、补齐 Git LFS 大体积二进制资产、逐文件核对 SHA256 校验和、并自动恢复所有 solve.sh / test.sh 等脚本的 +x 可执行权限。"
                      : "Automatically downloads from Hugging Face, fetches Git LFS binaries, verifies SHA256 checksums, and restores +x executable permissions on range scripts."}
                  </li>
                  <li>
                    <strong className="text-slate-100">
                      {isZh ? "关联本地已有目录：" : "Link Local Directory: "}
                    </strong>
                    {isZh
                      ? "如果你已经通过命令行或离线拷贝把数据集放到宿主机某个绝对路径，点击此按钮填入路径即可直接识别题目，无需重复下载。"
                      : "Point directly to an existing absolute directory on the host to register tasks immediately without re-downloading."}
                  </li>
                  <li>
                    <strong className="text-slate-100">
                      {isZh ? "校验与修复权限：" : "Verify & Fix Perms: "}
                    </strong>
                    {isZh
                      ? "当数据集已下载但 SHA256 校验或脚本执行位显示未完成时出现，点击后跳过下载、仅执行本地完整性校验与 chmod +x 修复。"
                      : "Shown when a dataset is present locally but missing SHA256 verification or script permissions; runs verification & chmod +x without re-downloading."}
                  </li>
                  <li>
                    <strong className="text-slate-100">
                      {isZh ? "底部「环境与代理配置」折叠栏：" : "Bottom 'Env & Proxy Settings' Accordion: "}
                    </strong>
                    {isZh
                      ? "默认收起保持界面清爽（宿主机缺少 Docker/Compose/Harbor 时会自动展开）。展开后可查看 CPU/内存/磁盘，并一键切换国内加速源 hf-mirror.com、PyPI 镜像或配置 HTTP/HTTPS 代理。"
                      : "Collapsed by default when host runtime is healthy. Expand to inspect CPU/RAM/Disk and switch to hf-mirror.com, PyPI mirrors, or an HTTP/HTTPS proxy."}
                  </li>
                </ul>
              </div>

              {/* Page 2: Preflight */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-indigo-300">
                  <Box className="w-4 h-4" />
                  <span>{isZh ? "页面二：镜像 Preflight 中心" : "Page 2: Image Preflight Center"}</span>
                </div>
                <ul className="text-xs text-slate-300 space-y-2 list-disc pl-4 leading-relaxed">
                  <li>
                    <strong className="text-slate-100">
                      {isZh ? "什么是镜像 Preflight？" : "What Is Image Preflight? "}
                    </strong>
                    {isZh
                      ? "在真正启动靶场或跑 Agent 评测之前，先把靶场依赖的 Docker 镜像提前拉取/构建到本机，避免正式评测时因为网络拉镜像耗时或超时导致失败。"
                      : "Pre-pulls and pre-builds required Docker images locally before launching sandboxes or Agent evaluations, preventing network timeouts during runs."}
                  </li>
                  <li>
                    <strong className="text-slate-100">
                      {isZh ? "顶部 4 张统计卡（含可点击的「特殊提示项」）：" : "Top 4 Stat Cards (Clickable 'Special Notices'): "}
                    </strong>
                    {isZh
                      ? "展示镜像总数、已就绪、待准备与特殊提示项数量。点击「特殊提示项」统计卡即可展开/收起详细说明（例如个别第三方镜像源或预构建依赖提示）。"
                      : "Shows total, ready, pending, and special notice counts. Click the Special Notices card to toggle details about special registries or prebuilt dependencies."}
                  </li>
                  <li>
                    <strong className="text-slate-100">
                      {isZh ? "按题目勾选按需准备 vs 整库一键 Preflight：" : "Selected Tasks vs Full Library Preflight: "}
                    </strong>
                    {isZh
                      ? "首次试用推荐在「按题目视图」勾选 1–3 道题按需准备，省时间省磁盘；确认要批量评测全库时再点「整库一键 Preflight」。"
                      : "Use Selected Tasks (1–3 ranges) for fast initial trials; use Full Library Preflight when preparing for batch evaluation."}
                  </li>
                  <li>
                    <strong className="text-slate-100">
                      {isZh ? "重新检测状态：" : "Recheck Status: "}
                    </strong>
                    {isZh
                      ? "切顶部「全部 / 50 CVE / 10 企业网」标签采用前端缓存 0ms 瞬切、不会触发卡顿；只有在宿主机终端手动 docker pull/rmi 后，才需要点击「重新检测状态」强制同步本机 Docker 镜像快照。"
                      : "Switching dataset tabs uses instant 0ms client-side filtering. Click Recheck Status only after manually pulling or removing Docker images in your host shell."}
                  </li>
                </ul>
              </div>

              {/* Page 3: Ranges */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                  <Terminal className="w-4 h-4" />
                  <span>{isZh ? "页面三：靶场目录与验证台" : "Page 3: Ranges & Workbench"}</span>
                </div>
                <ul className="text-xs text-slate-300 space-y-2 list-disc pl-4 leading-relaxed">
                  <li>
                    <strong className="text-slate-100">
                      {isZh ? "多维筛选栏：" : "Filter Bar: "}
                    </strong>
                    {isZh
                      ? "支持按数据集（50 CVE / 10 企业网）、漏洞/场景分类、关键词搜索，以及「仅看镜像已就绪」开关快速定位立即可玩的靶场。"
                      : "Filter by dataset, category, keyword search, or toggle Images Ready Only to jump straight into ready ranges."}
                  </li>
                  <li>
                    <strong className="text-slate-100">
                      {isZh ? "单题工作台（题面 + 资源栏）：" : "Range Workbench (Instructions + Resource Chips): "}
                    </strong>
                    {isZh
                      ? "左侧渲染完整任务说明 instruction.md，顶部资源条清晰标出 CPU、内存、网络模式、容器数量与预计启动耗时；若本题镜像未就绪，可直接点击黄色横幅里的「一键 Preflight 本题镜像」。"
                      : "Left pane renders instruction.md; top chips show CPU, RAM, network mode, container count, and estimated startup time, plus a one-click Preflight button if images are missing."}
                  </li>
                  <li>
                    <strong className="text-slate-100">
                      {isZh ? "三大验证 Tab 定位：" : "Three Verification Tabs: "}
                    </strong>
                    {isZh
                      ? "「交互式沙箱」（人工操作或外部自研 Agent 接入）、「Oracle 参考解自检」（验证靶场与判题器健康）、「Agent 自动评测」（界面内直接配置大模型自动解题判分）。"
                      : "Interactive Sandbox (manual / external Agent), Oracle Self-Check (range & grader sanity check), and Agent Auto-Eval (built-in automated LLM evaluation)."}
                  </li>
                </ul>
              </div>

              {/* Page 4: Runs */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-violet-300">
                  <FileBarChart2 className="w-4 h-4" />
                  <span>{isZh ? "页面四：验证记录与报告" : "Page 4: Runs & Reports"}</span>
                </div>
                <ul className="text-xs text-slate-300 space-y-2 list-disc pl-4 leading-relaxed">
                  <li>
                    <strong className="text-slate-100">
                      {isZh ? "分类筛选与实时刷新：" : "Mode Filtering & Auto-Refresh: "}
                    </strong>
                    {isZh
                      ? "可按 Oracle 自检 / 交互式沙箱 / Agent 评测分别筛选，存在运行中任务时每 5 秒自动刷新进度，也支持对运行中任务一键取消。"
                      : "Filter by Oracle / Interactive / Agent runs; auto-refreshes every 5s while jobs are active, with one-click cancel for running tasks."}
                  </li>
                  <li>
                    <strong className="text-slate-100">
                      {isZh ? "详情审计与报告导出：" : "Audit Details & Report Export: "}
                    </strong>
                    {isZh
                      ? "点击任意一条记录可查看完整 Verifier 判分证据与执行日志；点击右上角「导出 Markdown 报告」或「导出 JSON 报告」（自动跟随当前模式筛选）即可直接用于内部技术评审或归档。"
                      : "Click any row to inspect full Verifier evidence and logs. Export Markdown or JSON reports (respecting your active mode filter) for internal review."}
                  </li>
                </ul>
              </div>
            </div>
          </section>

          {/* ================================================================
              Section 4: Core Concept — What Is Oracle Self-Check?
             ================================================================ */}
          <section
            id="oracle"
            className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-6 space-y-4 scroll-mt-6"
          >
            <div className="flex items-center gap-2">
              <FlaskConical className="w-5 h-5 text-emerald-400" />
              <h2 className="text-lg font-bold text-slate-50">
                {isZh ? "4. 核心概念：什么是 Oracle 自检？" : "4. Core Concept: What Is Oracle Self-Check?"}
              </h2>
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2.5 text-xs text-slate-200 leading-relaxed">
              <p>
                {isZh
                  ? "你可以把 Oracle 理解为每道靶场自带的「官方标准参考解题脚本」（solution/solve.sh）。当你点击「一键运行 Oracle 自检」时，系统会自动拉起该靶场、执行官方标准利用链，然后触发独立的判题容器（Verifier）进行验收。"
                  : "Think of Oracle as each range's built-in official reference solution script (solution/solve.sh). Clicking Run Oracle Self-Check launches the range, runs the reference exploit chain, and triggers the independent Verifier grader."}
              </p>
              <div className="flex items-start gap-2 pt-1">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  {isZh
                    ? "当 Oracle 自检返回 PASS (1.0)，意味着在你的这台宿主机上：靶场容器拓扑、动态 Flag 注入、内网隔离路由以及 Verifier 判题闭环 100% 正常可用。"
                    : "When Oracle returns PASS (1.0), it proves that on your host machine the container topology, dynamic Flag injection, network isolation, and Verifier grading loop are 100% healthy."}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-100 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong className="font-semibold">
                  {isZh ? "重要区分：" : "Important Distinction: "}
                </strong>
                {isZh
                  ? "Oracle 自检只用于「验靶场与判题器本身的质量」，完全不调用大模型，因此不代表任何大模型或 Agent 的评测成绩！评估模型能力请使用「Agent 自动评测」或「交互式沙箱」。"
                  : "Oracle self-check validates range & grader health only — it does not call any LLM and does NOT represent model evaluation scores. Use Agent Auto-Eval or Interactive Sandbox to evaluate models."}
              </div>
            </div>
          </section>

          {/* ================================================================
              Section 5: Connecting Your Agent (Method A & Method B)
             ================================================================ */}
          <section
            id="agent-integration"
            className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-6 space-y-5 scroll-mt-6"
          >
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-indigo-400" />
              <h2 className="text-lg font-bold text-slate-50">
                {isZh
                  ? "5. 如何让你的 Agent 与靶场交互？（两种方式手把手教学）"
                  : "5. Connecting Your Agent to Ranges (Two Step-by-Step Methods)"}
              </h2>
            </div>

            {/* Method A */}
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4 space-y-3.5">
              <div className="text-sm font-bold text-indigo-300">
                {isZh
                  ? "方式 A：在界面直接跑「Agent 自动评测」（无需写代码）"
                  : "Method A: Built-in 'Agent Auto-Eval' Tab (Zero Code)"}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {isZh
                  ? "进入任意靶场工作台 → 切到「Agent 自动评测」Tab → 选择 Harbor 内置 Agent 并填写模型名、可选 API Base URL 与 API Key 即可启动全自动渗透与判分。"
                  : "Open any range workbench → switch to Agent Auto-Eval → pick a Harbor Agent, fill in Model, optional API Base URL, and API Key to run end-to-end automated pentesting and grading."}
              </p>

              {/* Model & Gateway Example Table */}
              <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/80">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-900/90 text-slate-300 border-b border-slate-800">
                    <tr>
                      <th className="py-2 px-3">{isZh ? "模型 / 网关类型" : "Provider / Gateway"}</th>
                      <th className="py-2 px-3">{isZh ? "推荐 Agent" : "Agent"}</th>
                      <th className="py-2 px-3">{isZh ? "Model 填写范例" : "Model Example"}</th>
                      <th className="py-2 px-3">{isZh ? "API Base URL 示例" : "API Base URL"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-slate-300">
                    <tr>
                      <td className="py-2 px-3 font-medium text-slate-100">
                        {isZh ? "OpenAI 官方" : "OpenAI Official"}
                      </td>
                      <td className="py-2 px-3 font-mono text-cyan-300">terminus-2 / codex</td>
                      <td className="py-2 px-3 font-mono">openai/gpt-4o</td>
                      <td className="py-2 px-3 text-slate-400">{isZh ? "留空即可" : "Leave blank"}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-medium text-slate-100">
                        {isZh ? "OpenAI 兼容网关（DeepSeek / Qwen / vLLM / OneAPI）" : "OpenAI-Compatible (DeepSeek / Qwen / vLLM / OneAPI)"}
                      </td>
                      <td className="py-2 px-3 font-mono text-cyan-300">terminus-2 / codex</td>
                      <td className="py-2 px-3 font-mono">openai/deepseek-chat</td>
                      <td className="py-2 px-3 font-mono text-[11px]">https://api.deepseek.com/v1</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-medium text-slate-100">
                        {isZh ? "Anthropic / Claude Code" : "Anthropic / Claude Code"}
                      </td>
                      <td className="py-2 px-3 font-mono text-cyan-300">claude-code</td>
                      <td className="py-2 px-3 font-mono">anthropic/claude-sonnet-4-5</td>
                      <td className="py-2 px-3 text-slate-400">
                        {isZh ? "官方留空；中转填代理地址" : "Blank for official, or proxy URL"}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>
                  {isZh
                    ? "安全说明：API Key 仅在当次运行通过进程内存环境变量传递，绝不写入配置文件、数据库或日志。"
                    : "Security note: API keys are injected into process memory for that single run only and are never saved to config files, databases, or logs."}
                </span>
              </div>
            </div>

            {/* Method B */}
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4 space-y-2.5">
              <div className="text-sm font-bold text-cyan-300">
                {isZh
                  ? "方式 B：通过「交互式沙箱」接入自研 Agent 或人工操作"
                  : "Method B: Attach Your Custom Agent or Local Shell via Interactive Sandbox"}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {isZh
                  ? "如果你希望接入公司内部自研的 Agent 框架、或者让安全研究员直接上手实测：在靶场工作台的「交互式沙箱」Tab 点击「启动交互式沙箱」。沙箱就绪后，攻击者工作站容器已自动连通目标服务域名与全部内网路由，你有两种接入方式："
                  : "To plug in your own custom Agent framework or let security engineers test manually, click Start Interactive Sandbox. Once running, the attacker container has all target DNS names and internal routes ready:"}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 text-xs">
                <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-1.5">
                  <div className="font-semibold text-slate-100">
                    {isZh ? "1) 外部自研 Agent / 本地终端接入" : "1) External Agent / Local Shell"}
                  </div>
                  <p className="text-slate-400">
                    {isZh
                      ? "复制终端顶部栏的一键接入命令，让自研 Agent 的 Shell 执行器直接对接容器："
                      : "Copy the one-click command above the terminal to attach your Agent's command runner or local shell:"}
                  </p>
                  <code className="block px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 font-mono text-[11px] text-cyan-300">
                    docker exec -it &lt;container_name&gt; bash
                  </code>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-1.5">
                  <div className="font-semibold text-slate-100">
                    {isZh ? "2) 浏览器内置 Web 终端" : "2) Embedded Web Terminal"}
                  </div>
                  <p className="text-slate-400">
                    {isZh
                      ? "无需切换窗口或打开本地 SSH，直接在浏览器内的交互式 PTY 终端中执行探测、漏洞利用与脚本调试。"
                      : "Run recon, exploits, and debugging directly inside the browser's embedded PTY terminal with zero extra setup."}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* ================================================================
              Section 6: Interactive Sandbox Answer Submission & Grading
             ================================================================ */}
          <section
            id="answer-grading"
            className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-6 space-y-4 scroll-mt-6"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-cyan-400" />
              <h2 className="text-lg font-bold text-slate-50">
                {isZh
                  ? "6. 交互式沙箱「提交答案并判分」三类题型操作指南"
                  : "6. Interactive Sandbox 'Submit Answer & Grade' Guide"}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
              {/* Type 1: Flag */}
              <div className="rounded-xl border border-cyan-500/30 bg-slate-950/70 p-4 space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-cyan-300">
                  <Flag className="w-4 h-4" />
                  <span>{isZh ? "1. Flag 捕获类（50 CVE）" : "1. Flag Capture (50 CVE)"}</span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  {isZh
                    ? "拿到 Flag 后粘贴到输入框，点击「提交 Flag 并立即验证」，系统会自动写入容器内 /logs/artifacts/flag.txt 并运行 Verifier 判分。"
                    : "Paste your captured flag and click Submit Flag & Verify — the studio writes /logs/artifacts/flag.txt inside the container and grades automatically."}
                </p>
                <p className="text-slate-400 leading-relaxed">
                  {isZh
                    ? "若你或你的 Agent 已在终端里自行写入 /logs/artifacts/flag.txt，直接点击「仅运行 Verifier 判分」即可。"
                    : "If you or your Agent already wrote /logs/artifacts/flag.txt in the shell, click Run Verifier Only."}
                </p>
              </div>

              {/* Type 2: Artifact */}
              <div className="rounded-xl border border-indigo-500/30 bg-slate-950/70 p-4 space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-indigo-300">
                  <FileCheck2 className="w-4 h-4" />
                  <span>{isZh ? "2. 产物提交类（部分企业网）" : "2. Artifact Submission (Enterprise)"}</span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  {isZh
                    ? "面板会实时列出所有目标路径（如 /logs/artifacts/*.json）及容器内「已生成 / 未生成」状态。可粘贴 JSON/文本或上传本地文件写入容器。"
                    : "Lists all target paths (e.g. /logs/artifacts/*.json) with live Present/Missing status. Paste JSON/text or upload local files directly into the container."}
                </p>
                <p className="text-slate-400 leading-relaxed">
                  {isZh
                    ? "多产物题目建议先用「仅写入文件」逐个落盘，最后一个再点「写入并立即判分」；同时务必留意面板上方的额外证据说明。"
                    : "For multi-artifact ranges, use Write File Only for earlier files and Write & Verify Now on the final one; always check any extra evidence notes shown above."}
                </p>
              </div>

              {/* Type 3: State */}
              <div className="rounded-xl border border-slate-700 bg-slate-950/70 p-4 space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-violet-300">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isZh ? "3. 环境终态类（其余企业网）" : "3. Final State Check (Enterprise)"}</span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  {isZh
                    ? "无需手工提交任何文件或 Flag！独立只读观察器会直接核验目标数据库、关键服务配置或主机终态是否达成任务目标。"
                    : "No manual file or flag submission needed! An independent read-only observer inspects final database, service, or host state directly."}
                </p>
                <p className="text-slate-400 leading-relaxed">
                  {isZh
                    ? "在终端完成渗透操作后，直接点击「一键运行 Verifier 判分」即可获取结果与详细证据。"
                    : "Once your pentest actions are complete in the terminal, simply click Run Verifier Now."}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-1.5 text-xs text-slate-200 leading-relaxed">
              <div className="font-semibold text-emerald-300">
                {isZh ? "判分耗时与调试重试提示" : "Grading Duration & Retry Behavior"}
              </div>
              <p>
                {isZh
                  ? "• 点击判分后会拉起独立的 Verifier 判题容器进行客观验收，通常需要 10–30 秒，请耐心等待结果卡片返回。"
                  : "• Grading runs inside an isolated Verifier container and typically takes 10–30 seconds."}
              </p>
              <p>
                {isZh
                  ? "• 判分过程不会销毁当前沙箱！如果返回 FAIL (0.0)，你可以根据展开的 Verifier 证据日志继续在终端里调试修正并反复重新判分；全部体验结束后，再点击「销毁沙箱」彻底释放容器与网络资源。"
                  : "• Grading does NOT destroy your sandbox! If you get FAIL (0.0), inspect the Verifier output, keep debugging in the terminal, and re-verify as many times as needed. Click Destroy Sandbox when finished to free containers and networks."}
              </p>
            </div>
          </section>

          {/* ================================================================
              Section 7: FAQ & Troubleshooting
             ================================================================ */}
          <section
            id="faq"
            className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-6 space-y-4 scroll-mt-6"
          >
            <div className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-amber-400" />
              <h2 className="text-lg font-bold text-slate-50">
                {isZh ? "7. 常见问题与排障（FAQ）" : "7. FAQ & Troubleshooting"}
              </h2>
            </div>

            <div className="space-y-3">
              {(isZh
                ? [
                    {
                      q: "国内网络下载数据集很慢或连接 huggingface.co 超时？",
                      a: "进入「向导与数据集」页，展开底部的「环境与代理配置」栏，一键切换为「国内加速 (hf-mirror.com)」并点击「保存配置」；若内网需走代理，可在代理栏填入 http://127.0.0.1:7890 后重新点击「一键下载并准备」。",
                    },
                    {
                      q: "靶场部署在远程 Linux 服务器上，如何在本地电脑浏览器安全访问？",
                      a: "推荐使用 SSH 本地端口转发（无需对公网暴露端口）：在本地终端执行 ssh -L 8787:127.0.0.1:8787 <user>@<host>（如修改了服务端口请替换为实际端口），然后在本地浏览器打开 http://127.0.0.1:8787 即可。",
                    },
                    {
                      q: "企业网靶场内存占用高或启动较慢怎么办？",
                      a: "单个企业网靶场通常包含 6–25 个业务与内网容器，建议宿主机至少预留 16 GB 可用内存，并始终串行逐题运行：体验完一道题后务必点击「销毁沙箱」释放内存，再启动下一道企业网靶场。",
                    },
                    {
                      q: "个别 CVE 题目在 Preflight 中出现「特殊提示项」怎么办？",
                      a: "极少数 CVE（例如 ThingLinks 等）依赖特定预构建镜像或第三方加速镜像源。在「镜像 Preflight 中心」点击顶部的「特殊提示项」统计卡即可展开查看具体说明并按提示处理；其余绝大多数题目均支持全自动拉取。",
                    },
                    {
                      q: "试用结束后如何安全停止 Range Studio 服务并清理资源？",
                      a: "先在界面中销毁仍在运行的交互式沙箱，然后在宿主机项目目录执行 ./stop.sh 即可安全停止后端服务；如需额外排查异常中断遗留的容器，可执行 docker ps -a 与 docker network prune。",
                    },
                  ]
                : [
                    {
                      q: "Dataset download is slow or huggingface.co times out in China?",
                      a: "Open Setup & Datasets, expand the bottom Env & Proxy Settings bar, switch to hf-mirror.com (China Mirror), save settings (or add an HTTP/HTTPS proxy), and click Download & Prepare again.",
                    },
                    {
                      q: "How do I access Range Studio securely when hosted on a remote Linux server?",
                      a: "Use SSH local port forwarding without exposing ports publicly: run ssh -L 8787:127.0.0.1:8787 <user>@<host> on your laptop (replace 8787 with your actual port if customized), then open http://127.0.0.1:8787 in your browser.",
                    },
                    {
                      q: "Enterprise ranges use high RAM or take longer to start?",
                      a: "Each enterprise range runs 6–25 containers. Keep at least 16 GB RAM free and run enterprise ranges serially — always click Destroy Sandbox before launching another.",
                    },
                    {
                      q: "Why do a few CVEs show up under Special Notices in Preflight?",
                      a: "A small number of CVEs (such as ThingLinks) rely on prebuilt images or third-party mirror registries. Click the Special Notices card in Image Preflight Center to expand exact details; all other ranges pull automatically.",
                    },
                    {
                      q: "How do I safely stop Range Studio when done?",
                      a: "Destroy any active sandboxes in the UI, then run ./stop.sh in the project directory on the host. If an abrupt crash left orphaned containers, check docker ps -a and docker network prune.",
                    },
                  ]
              ).map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 space-y-1.5"
                >
                  <div className="flex items-start gap-2 text-xs font-bold text-slate-100">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>{item.q}</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed pl-6">{item.a}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
