# AstralEdge Range Studio

> **AstralEdge 网络攻防靶场与评测工作台 / Cyber Range & Benchmark Evaluation Studio**

[中文指南](#中文快速上手指南) | [English Quick Start](#english-quick-start-guide)

---

<a id="中文快速上手指南"></a>
## 中文快速上手指南

### 1. 前置要求

在启动前，请确保目标主机满足以下条件：

- **操作系统**：Linux（推荐 Ubuntu 22.04 / 24.04）或 macOS
- **Docker**：已安装 Docker Engine / Docker Desktop 且当前用户可运行 `docker info`
- **Docker Compose**：已安装 Docker Compose v2（`docker compose version` 可正常输出）
- **Python**：Python 3.12 及以上（若系统已安装 `uv`，脚本会自动优先使用 `uv` 引导 Python 3.12 并极速初始化环境）
- **硬件建议**：
  - 50 道 CVE 单机靶场：4 核 CPU / 8 GB 内存 / **40 GB+** 可用磁盘
  - 10 套多机企业内网靶场：8+ 核 CPU / **16+ GB 内存** / **80 GB+** 可用磁盘

---

### 2. 30 秒一键启动

解压交付包后进入目录并运行 `./start.sh`：

```bash
tar -xzf astraledge-range-studio-<YYYYMMDD>.tar.gz
cd astraledge-range-studio

# 默认后台启动（自动检测环境、创建 .venv、安装依赖并健康检查）
./start.sh

# 中国大陆网络环境推荐启用 --cn（自动使用清华 PyPI 源 + hf-mirror 镜像）
./start.sh --cn
```

常用启动参数：

| 参数 | 说明 |
| --- | --- |
| `--port <PORT>` | 指定监听端口（默认 `8765`，若端口被占用会自动顺延尝试下一个可用端口） |
| `--host <HOST>` | 指定绑定地址（默认 `0.0.0.0`） |
| `--cn` | 启用国内加速（PyPI 清华源 + `HF_ENDPOINT=https://hf-mirror.com`） |
| `--no-browser` | 启动后不自动打开系统浏览器 |
| `--foreground` | 前台运行模式（实时查看日志，按 `Ctrl+C` 退出，适合调试） |
| `-h`, `--help` | 查看完整帮助 |

停止服务：

```bash
./stop.sh
```

> `./stop.sh` 会优雅停止 Web 服务进程；如检测到可能残留的交互式沙箱容器，会列出清单并给出手动清理命令，**不会自动删除您无关的 Docker 容器**。

---

### 3. 核心功能简介

1. **向导式下载数据集**：内置数据集下载向导，支持公开匿名高速下载靶场任务包与配置，并支持 `hf-mirror.com` 国内镜像或代理切换。
2. **按需 Preflight 预检**：启动前自动或按需校验宿主机 Docker 状态、镜像拉取与端口/网络依赖，提前发现环境阻塞。
3. **Oracle 自检**：一键运行题目内置的标准解（Oracle）流程，快速验证靶场镜像构建、网络拓扑与判分脚本是否健康可用。
4. **交互式沙箱 + 提交答案面板**：在浏览器内直接打开攻击机终端进入隔离沙箱，边排查渗透边在右侧面板提交 Flag / 答案并实时判分。
5. **Agent 自动评测**：对接 AI Agent 自动执行靶场任务，完整记录轨迹、得分、耗时与评测报告。
6. **内置 Docs 文档页**：左侧边栏内置使用文档（Docs）与操作指引，无需离开工作台即可查阅接口、题目结构与排障手册。

---

### 4. 远程服务器端口转发

如果 Studio 部署在无桌面的远程 Linux 服务器上，请在**本地电脑**执行 SSH 端口转发：

```bash
ssh -L 8765:127.0.0.1:8765 <用户名>@<服务器IP>
```

建立连接后，在本地浏览器访问 `http://localhost:8765` 即可流畅使用（如修改了 `--port`，请同步替换上述端口号）。

---

### 5. 常见问题（FAQ）

- **提示 `Cannot connect to the Docker daemon`**
  - Linux：启动服务并把当前用户加入 `docker` 组：
    ```bash
    sudo systemctl start docker
    sudo usermod -aG docker $USER && newgrp docker
    ```
  - macOS：请确认已启动 Docker Desktop。
- **端口 `8765` 已被占用**
  - `./start.sh` 会自动探测并顺延到下一个可用端口，并在启动 Banner 中提示实际端口；也可通过 `./start.sh --port 9000` 手动指定。
- **国内下载依赖或数据集很慢 / 超时**
  - 使用 `./start.sh --cn` 启动；即使未传 `--cn`，默认 PyPI 超时后也会自动回退清华源。
- **提示内存不足 16 GB**
  - 单机轻量化题目仍可运行，但多节点企业网靶场同时拉起多个容器时内存可能吃紧，建议关闭其他高内存进程或使用 16 GB+ 主机。
- **查看后台运行日志**
  - 日志位于 `data/studio.log`，可执行 `tail -f data/studio.log` 实时查看。

---

<a id="english-quick-start-guide"></a>
## English Quick Start Guide

### 1. Prerequisites

Before launching, ensure the host meets the following requirements:

- **OS**: Linux (Ubuntu 22.04 / 24.04 recommended) or macOS
- **Docker**: Docker Engine or Docker Desktop running and accessible by the current user (`docker info`)
- **Docker Compose**: Docker Compose v2 (`docker compose version`)
- **Python**: Python 3.12+ (if `uv` is installed, the launcher automatically uses `uv` to provision Python 3.12 and set up `.venv` rapidly)
- **Recommended Hardware**:
  - 50 CVE single-host ranges: 4 vCPU / 8 GB RAM / **40 GB+** free disk
  - 10 multi-host enterprise ranges: 8+ vCPU / **16+ GB RAM** / **80 GB+** free disk

---

### 2. 30-Second One-Click Start

Extract the release archive and run `./start.sh`:

```bash
tar -xzf astraledge-range-studio-<YYYYMMDD>.tar.gz
cd astraledge-range-studio

# Start in background (auto-checks Docker/Python, creates .venv, installs deps, verifies health)
./start.sh

# Optional: Enable China mirrors (Tsinghua PyPI + hf-mirror.com)
./start.sh --cn
```

Common CLI options:

| Option | Description |
| --- | --- |
| `--port <PORT>` | Listen port (default: `8765`; automatically probes next free port if occupied) |
| `--host <HOST>` | Bind host (default: `0.0.0.0`) |
| `--cn` | Use China mirrors (Tsinghua PyPI + `HF_ENDPOINT=https://hf-mirror.com`) |
| `--no-browser` | Skip auto-opening the browser |
| `--foreground` | Run in foreground for live logs and debugging (`Ctrl+C` to stop) |
| `-h`, `--help` | Show usage help |

Stop the service:

```bash
./stop.sh
```

> `./stop.sh` gracefully stops the web server. If potentially residual interactive sandbox containers are detected, it lists them with safe cleanup commands and **never force-deletes unrelated containers**.

---

### 3. Core Features

1. **Guided Dataset Download Wizard**: Step-by-step dataset download and configuration directly from the UI, supporting public anonymous high-speed downloads as well as `hf-mirror.com` mirror / proxy switching.
2. **On-Demand Preflight Checks**: Validates Docker daemon connectivity, container images, and host readiness before launching ranges.
3. **Oracle Self-Check**: Runs built-in reference solutions (Oracle) to verify range image builds, topology, and grading scripts.
4. **Interactive Sandbox + Answer Submission Panel**: Launch isolated range sandboxes with an in-browser terminal alongside a live flag/answer submission and grading panel.
5. **Agent Automated Evaluation**: Run AI agents against benchmark tasks with full trajectory logging, scoring, and reports.
6. **Built-in Docs Page**: Access documentation, architecture notes, and troubleshooting directly from the left sidebar Docs page inside the Studio UI.

---

### 4. Remote Server SSH Port Forwarding

If running on a headless remote Linux server, forward the port from your **local machine**:

```bash
ssh -L 8765:127.0.0.1:8765 <user>@<server-ip>
```

Then open `http://localhost:8765` in your local browser.

---

### 5. Troubleshooting (FAQ)

- **`Cannot connect to the Docker daemon`**: Start Docker (`sudo systemctl start docker` on Linux or open Docker Desktop on macOS) and ensure your user is in the `docker` group (`sudo usermod -aG docker $USER && newgrp docker`).
- **Port already in use**: `./start.sh` automatically selects the next free port and prints it in the startup banner, or pass `--port <PORT>` explicitly.
- **Slow downloads in Mainland China**: Pass `--cn` to `./start.sh`. Default PyPI failures also automatically fall back to the Tsinghua mirror.
- **Inspecting logs**: Background logs are written to `data/studio.log` (`tail -f data/studio.log`).
