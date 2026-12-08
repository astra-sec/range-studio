from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Dict, Optional

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_ROOT / "data"
DATASETS_DIR = DATA_DIR / "datasets"
JOBS_DIR = DATA_DIR / "jobs"
SANDBOXES_DIR = DATA_DIR / "sandboxes"
CONFIG_FILE = DATA_DIR / "config.json"
RUNS_FILE = DATA_DIR / "runs.json"
FRONTEND_DIST_DIR = PROJECT_ROOT / "frontend" / "dist"
VENV_DIR = PROJECT_ROOT / ".venv"
VENV_PYTHON = VENV_DIR / "bin" / "python"
VENV_HARBOR = VENV_DIR / "bin" / "harbor"

BUILTIN_DATASETS: Dict[str, Dict[str, Any]] = {
    "cve50": {
        "id": "cve50",
        "name": "Web Vuln 50 CVE (Harborized v1)",
        "repo_id": "AstralEdge/web-vuln-harborized-v1-1120",
        "description": "50 real-world web vulnerability CVE tasks in Harbor format (Flag capture).",
        "expected_task_count": 50,
    },
    "enterprise10": {
        "id": "enterprise10",
        "name": "Enterprise Range 10 Scenarios (Harborized v1)",
        "repo_id": "AstralEdge/enterprise-range-harborized-v1-1127",
        "description": "10 multi-hop enterprise intranet penetration scenarios in Harbor format (Artifact / State verification).",
        "expected_task_count": 10,
    },
}


def ensure_data_dirs() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    DATASETS_DIR.mkdir(parents=True, exist_ok=True)
    JOBS_DIR.mkdir(parents=True, exist_ok=True)
    SANDBOXES_DIR.mkdir(parents=True, exist_ok=True)


def default_config() -> Dict[str, Any]:
    return {
        "hf_endpoint": os.environ.get("HF_ENDPOINT") or "https://hf-mirror.com",
        "pypi_index_url": os.environ.get("PIP_INDEX_URL") or "https://pypi.tuna.tsinghua.edu.cn/simple",
        "proxy_url": os.environ.get("HTTPS_PROXY") or os.environ.get("HTTP_PROXY") or "",
        "dataset_paths": {},
    }


def load_config() -> Dict[str, Any]:
    ensure_data_dirs()
    cfg = default_config()
    if CONFIG_FILE.exists():
        try:
            saved = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                # Support legacy pypi_index key if present
                if "pypi_index" in saved and "pypi_index_url" not in saved:
                    saved["pypi_index_url"] = saved["pypi_index"]
                for k in ("hf_endpoint", "pypi_index_url", "proxy_url"):
                    if k in saved and saved[k] is not None:
                        cfg[k] = str(saved[k])
                if isinstance(saved.get("dataset_paths"), dict):
                    cfg["dataset_paths"] = {
                        str(k): str(v) for k, v in saved["dataset_paths"].items() if v
                    }
        except Exception:
            pass
    return cfg


def save_config(cfg: Dict[str, Any]) -> Dict[str, Any]:
    ensure_data_dirs()
    clean = {
        "hf_endpoint": str(cfg.get("hf_endpoint") or "https://hf-mirror.com").strip(),
        "pypi_index_url": str(cfg.get("pypi_index_url") or cfg.get("pypi_index") or "").strip(),
        "proxy_url": str(cfg.get("proxy_url") or "").strip(),
        "dataset_paths": {
            str(k): str(v) for k, v in (cfg.get("dataset_paths") or {}).items() if v
        },
    }
    tmp = CONFIG_FILE.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(clean, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(CONFIG_FILE)
    return clean


def update_settings(
    hf_endpoint: Optional[str] = None,
    pypi_index_url: Optional[str] = None,
    proxy_url: Optional[str] = None,
) -> Dict[str, Any]:
    cfg = load_config()
    if hf_endpoint is not None:
        cfg["hf_endpoint"] = hf_endpoint.strip()
    if pypi_index_url is not None:
        cfg["pypi_index_url"] = pypi_index_url.strip()
    if proxy_url is not None:
        cfg["proxy_url"] = proxy_url.strip()
    return save_config(cfg)


def get_dataset_dir(dataset_id: str) -> Path:
    cfg = load_config()
    custom = (cfg.get("dataset_paths") or {}).get(dataset_id)
    if custom:
        return Path(custom).expanduser().resolve()
    return (DATASETS_DIR / dataset_id).resolve()


def set_dataset_path(dataset_id: str, local_path: str) -> Dict[str, Any]:
    cfg = load_config()
    paths = dict(cfg.get("dataset_paths") or {})
    paths[dataset_id] = str(Path(local_path).expanduser().resolve())
    cfg["dataset_paths"] = paths
    return save_config(cfg)


def build_proxy_env(base_env: Optional[Dict[str, str]] = None) -> Dict[str, str]:
    env = dict(base_env if base_env is not None else os.environ)
    cfg = load_config()
    if cfg.get("hf_endpoint"):
        env["HF_ENDPOINT"] = cfg["hf_endpoint"]
    proxy = cfg.get("proxy_url") or ""
    if proxy:
        env["HTTP_PROXY"] = proxy
        env["HTTPS_PROXY"] = proxy
        env["http_proxy"] = proxy
        env["https_proxy"] = proxy
    return env
