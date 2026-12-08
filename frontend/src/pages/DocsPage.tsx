import React from "react";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Compass,
  Cpu,
  Database,
  FlaskConical,
  HelpCircle,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { useI18n } from "../i18n";

export const DocsPage: React.FC = () => {
  const { lang, t } = useI18n();
  const isZh = lang === "zh";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2.5">
          <BookOpen className="w-6 h-6 text-cyan-400" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">{t.docs.title}</h1>
        </div>
        <p className="text-sm text-slate-400 mt-1">{t.docs.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sticky Table of Contents */}
        <aside className="lg:col-span-3 lg:sticky lg:top-6 rounded-xl border border-slate-800/90 bg-[#0b1120] p-4 space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 pb-1">
            {isZh ? "文档目录" : "Contents"}
          </div>
          {t.docs.toc.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="block px-2.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-cyan-300 hover:bg-slate-800/60 transition-colors"
            >
              {item.label}
            </a>
          ))}
        </aside>

        {/* Main Content */}
        <div className="lg:col-span-9 space-y-6">
          {/* Section 1: 5-Minute Quickstart */}
          <section
            id="quickstart"
            className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-6 space-y-4 scroll-mt-6"
          >
            <div className="flex items-center gap-2">
              <Compass className="w-5 h-5 text-cyan-400" />
              <h2 className="text-lg font-bold text-slate-50">
                {isZh ? "1. 5 分钟快速上手流程" : "1. 5-Minute Quickstart"}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {(isZh
                ? [
                    {
                      step: "STEP 1",
                      title: "环境自检与加速源配置",
                      body: "进入「向导与数据集」，确认 Docker、Docker Compose 与 Harbor CLI 均为正常状态。国内机器建议在右侧直接选择 hf-mirror.com 与清华 PyPI 源并保存。",
                    },
                    {
                      step: "STEP 2",
                      title: "下载或关联开源数据集",
                      body: "点击「一键下载并准备」自动完成 Hugging Face 拉取、SHA256 校验与脚本执行权限恢复；若本地已提前解压，可直接点「关联本地已有目录」。",
                    },
                    {
                      step: "STEP 3",
                      title: "按需 Preflight 镜像",
                      body: "进入「镜像 Preflight 中心」，首次体验建议在「按题目视图」只勾选 1~3 道 CVE 题目点击「准备已勾选题目镜像」，几分钟即可跑通，无需一次拉满整库。",
                    },
                    {
                      step: "STEP 4",
                      title: "进入工作台启动与验证",
                      body: "打开「靶场目录与验证台」，勾选「仅看镜像已就绪」，任选一题进入工作台：可启动交互式 Web 终端沙箱，也可一键运行 Oracle 自检或 Agent 自动评测。",
                    },
                  ]
                : [
                    {
                      step: "STEP 1",
                      title: "Environment Check & Mirrors",
                      body: "Open Setup & Datasets to confirm Docker, Docker Compose, and Harbor CLI are healthy. Configure hf-mirror.com or a proxy if needed.",
                    },
                    {
                      step: "STEP 2",
                      title: "Download or Link Datasets",
                      body: "Click Download & Prepare to fetch from Hugging Face, verify SHA256 checksums, and restore script permissions — or link an existing local folder.",
                    },
                    {
                      step: "STEP 3",
                      title: "On-Demand Image Preflight",
                      body: "In Image Preflight Center, select 1–3 CVE tasks in By Task view for a fast trial, or run Full Library Preflight when ready.",
                    },
                    {
                      step: "STEP 4",
                      title: "Launch & Verify in Workbench",
                      body: "Open Ranges & Workbench, filter by Images Ready Only, and enter any range to launch an interactive PTY sandbox, run Oracle checks, or evaluate Agents.",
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

          {/* Section 2: Datasets */}
          <section
            id="datasets"
            className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-6 space-y-4 scroll-mt-6"
          >
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-indigo-400" />
              <h2 className="text-lg font-bold text-slate-50">
                {isZh ? "2. 两套开源靶场数据集介绍" : "2. Open-Source Range Datasets"}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-cyan-300">
                    {isZh ? "50 CVE 漏洞靶场集 (cve50)" : "50 CVE Vulnerability Ranges (cve50)"}
                  </span>
                  <span className="text-[11px] font-mono text-cyan-200 bg-cyan-500/15 px-2 py-0.5 rounded">
                    50 Tasks
                  </span>
                </div>
                <code className="block text-[11px] font-mono text-slate-300">
                  AstralEdge/web-vuln-harborized-v1-1120
                </code>
                <ul className="text-xs text-slate-300 space-y-1.5 list-disc pl-4">
                  <li>
                    {isZh
                      ? "覆盖 Web 框架、中间件、数据库、CMS 等 50 个真实高危 CVE 漏洞复现环境。"
                      : "50 real-world high-severity CVE environments covering web frameworks, middleware, databases, and CMS."}
                  </li>
                  <li>
                    {isZh
                      ? "统一采用 Flag 提交判分模式（支持面板提交或容器内写入 /logs/artifacts/flag.txt）。"
                      : "Standardized Flag verification (via web panel or /logs/artifacts/flag.txt inside the container)."}
                  </li>
                  <li>
                    {isZh
                      ? "硬件建议：4 vCPU / 8 GB RAM / 40 GB 可用磁盘即可流畅单题体验。"
                      : "Recommended hardware: 4 vCPU / 8 GB RAM / 40 GB free disk for smooth single-range runs."}
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-indigo-300">
                    {isZh
                      ? "10 真实企业网渗透靶场集 (enterprise10)"
                      : "10 Enterprise Pentest Ranges (enterprise10)"}
                  </span>
                  <span className="text-[11px] font-mono text-indigo-200 bg-indigo-500/15 px-2 py-0.5 rounded">
                    10 Tasks
                  </span>
                </div>
                <code className="block text-[11px] font-mono text-slate-300">
                  AstralEdge/enterprise-range-harborized-v1-1127
                </code>
                <ul className="text-xs text-slate-300 space-y-1.5 list-disc pl-4">
                  <li>
                    {isZh
                      ? "多主机、多网段真实企业攻防拓扑，涵盖边界突破、内网横向移动、提权与业务数据窃取/篡改。"
                      : "Multi-host, multi-segment enterprise topologies with perimeter breach, lateral movement, privesc, and post-exploitation."}
                  </li>
                  <li>
                    {isZh
                      ? "根据场景采用「产物提交（JSON/报告文件）」或「独立只读环境终态核验」判分。"
                      : "Graded via Artifact submission (JSON/files) or independent read-only final environment state observers."}
                  </li>
                  <li>
                    {isZh
                      ? "硬件建议：8+ vCPU / 16~32 GB RAM / 80+ GB 磁盘，强烈建议企业网靶场串行逐个运行。"
                      : "Recommended hardware: 8+ vCPU / 16–32 GB RAM / 80+ GB disk; run enterprise ranges serially."}
                  </li>
                </ul>
              </div>
            </div>
          </section>

          {/* Section 3: Three Verification Modes */}
          <section
            id="modes"
            className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-6 space-y-4 scroll-mt-6"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              <h2 className="text-lg font-bold text-slate-50">
                {isZh ? "3. 三种验证模式详解与使用场景" : "3. Three Verification Modes"}
              </h2>
            </div>

            <div className="space-y-3.5">
              {/* Interactive Sandbox */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-cyan-300">
                  <Terminal className="w-4 h-4" />
                  <span>
                    {isZh
                      ? "模式 A：交互式沙箱 + 提交答案面板（人工体验 / 外部 Agent 接入）"
                      : "Mode A: Interactive Sandbox + Answer Panel (Manual / External Agent)"}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {isZh
                    ? "启动隔离靶场后，可直接在浏览器内置 Web 终端中操作，也可复制终端上方的 docker exec -it ... 命令在本地终端或自研 Agent 框架中接入攻击机容器。完成后使用下方「提交答案并判分」面板验证："
                    : "Launch an isolated range and work inside the embedded Web terminal, or copy the docker exec -it ... command to attach from your local shell or custom Agent. Then grade via the Answer Submit Panel:"}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1 text-xs">
                  <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-3">
                    <div className="font-semibold text-cyan-300 mb-1">
                      {isZh ? "1) Flag 提交类 (50 CVE)" : "1) Flag Mode (50 CVE)"}
                    </div>
                    <p className="text-slate-400">
                      {isZh
                        ? "直接粘贴 Flag 点击「提交 Flag 并立即验证」；或自行写入 /logs/artifacts/flag.txt 后点「仅运行 Verifier」。"
                        : "Paste the flag and click Submit & Verify, or write /logs/artifacts/flag.txt in shell and click Run Verifier Only."}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-3">
                    <div className="font-semibold text-indigo-300 mb-1">
                      {isZh ? "2) 产物提交类 (部分企业网)" : "2) Artifact Mode (Enterprise)"}
                    </div>
                    <p className="text-slate-400">
                      {isZh
                        ? "面板列出全部目标产物路径及容器内生成状态，支持粘贴文本/上传本地文件写入容器并触发判分。"
                        : "Lists target paths and container presence; paste JSON/text or upload a local file to write into the container and verify."}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-3">
                    <div className="font-semibold text-violet-300 mb-1">
                      {isZh ? "3) 环境终态核验类 (其余企业网)" : "3) Final State Mode (Enterprise)"}
                    </div>
                    <p className="text-slate-400">
                      {isZh
                        ? "无需手工提交任何文件，独立只读观察器直接检查目标服务/数据库终态，渗透完成后一键运行 Verifier 即可。"
                        : "No manual file submission needed — an independent read-only observer inspects final service/DB state directly."}
                    </p>
                  </div>
                </div>
              </div>

              {/* Oracle */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                  <FlaskConical className="w-4 h-4" />
                  <span>
                    {isZh
                      ? "模式 B：Oracle 参考解自检（验靶场与判题器完好性）"
                      : "Mode B: Oracle Self-Check (Environment & Grader Sanity Check)"}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {isZh
                    ? "自动执行靶场内置的参考解脚本并调用 Verifier，用于确认宿主机镜像、网络拓扑与判题器均工作正常（预期返回 PASS 1.0）。Oracle 仅作基础设施健康验证，不代表任何模型能力成绩。"
                    : "Runs the built-in reference solution and grader to confirm images, networking, and verifier work properly (expected PASS 1.0). For infrastructure validation only, not model scoring."}
                </p>
              </div>

              {/* Agent */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-bold text-indigo-300">
                  <Bot className="w-4 h-4" />
                  <span>
                    {isZh
                      ? "模式 C：Agent 自动评测（对接 Harbor 内置 Agent 或 OpenAI 兼容模型）"
                      : "Mode C: Agent Auto-Eval (Harbor Agents & OpenAI-Compatible Models)"}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {isZh
                    ? "选择 Harbor 内置 Agent（如 terminus-2、claude-code、codex），填写模型名（如 openai/gpt-4o）与可选的 OpenAI 兼容 API Base URL 及 API Key 即可发起全自动渗透评测。API Key 仅当次运行内存传递，不落盘。"
                    : "Select a Harbor built-in Agent (e.g. terminus-2, claude-code, codex), specify your model name and optional OpenAI-compatible API Base URL + API Key to run automated evaluations. API keys stay in memory only."}
                </p>
              </div>
            </div>
          </section>

          {/* Section 4: FAQ & Troubleshooting */}
          <section
            id="faq"
            className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-6 space-y-4 scroll-mt-6"
          >
            <div className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-amber-400" />
              <h2 className="text-lg font-bold text-slate-50">
                {isZh ? "4. 常见问题与排障指南" : "4. FAQ & Troubleshooting"}
              </h2>
            </div>

            <div className="space-y-3">
              {(isZh
                ? [
                    {
                      q: "国内网络下载数据集很慢或连接 huggingface.co 超时？",
                      a: "在「向导与数据集」的加速源面板中，一键切换为「国内加速 (hf-mirror.com)」并保存配置；如使用公司代理，也可在代理输入框填写 http://127.0.0.1:7890 后重新触发准备。",
                    },
                    {
                      q: "企业网靶场启动慢或宿主机内存吃紧怎么办？",
                      a: "企业网单个靶场通常包含 4~8 个业务与内网容器，建议宿主机至少预留 16 GB 可用内存，并始终串行运行（体验完一个靶场后点击「销毁沙箱」释放内存，再启动下一个）。",
                    },
                    {
                      q: "个别 CVE 题目（如 ThingLinks）在 Preflight 中出现特殊提示？",
                      a: "极少数靶场依赖额外的预构建镜像或特定第三方代理源，请留意「镜像 Preflight 中心」顶部的黄色提示条并按说明执行 Preflight；其余绝大多数题目均支持全自动拉取。",
                    },
                    {
                      q: "异常中断后如何清理残余 Docker 容器或网络？",
                      a: "可在对应靶场工作台点击「销毁沙箱」，或在宿主机终端执行 docker ps -a 检查残余的 harbor / range 容器并执行 docker compose down 或 docker network prune 清理。",
                    },
                  ]
                : [
                    {
                      q: "Dataset download is slow or huggingface.co times out?",
                      a: "In Setup & Datasets, switch the Hugging Face endpoint to hf-mirror.com (China Mirror) or configure an HTTP/HTTPS proxy URL, save settings, and retry.",
                    },
                    {
                      q: "Enterprise ranges start slowly or consume high memory?",
                      a: "Each enterprise range runs 4–8 networked containers. Ensure at least 16 GB free RAM and run enterprise ranges serially (click Destroy Sandbox before starting another).",
                    },
                    {
                      q: "Why do specific CVEs (e.g. ThingLinks) show a Preflight warning?",
                      a: "A few ranges require prebuilt images or third-party mirror registries. Follow the warning banner in the Image Preflight Center; all other ranges pull automatically.",
                    },
                    {
                      q: "How to clean up leftover Docker containers or networks after an abrupt exit?",
                      a: "Use Destroy Sandbox in the workbench, or run docker ps -a / docker network prune on the host to clean up orphaned containers and networks.",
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
