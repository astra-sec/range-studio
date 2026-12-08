from __future__ import annotations

import asyncio
import fcntl
import json
import os
import pty
import signal
import struct
import subprocess
import termios
from typing import Optional

from fastapi import WebSocket, WebSocketDisconnect


def _set_winsize(fd: int, rows: int, cols: int) -> None:
    try:
        rows = max(5, min(200, int(rows)))
        cols = max(20, min(400, int(cols)))
        winsize = struct.pack("HHHH", rows, cols, 0, 0)
        fcntl.ioctl(fd, termios.TIOCSWINSZ, winsize)
    except Exception:
        pass


async def run_container_terminal_ws(websocket: WebSocket, container_name: str) -> None:
    await websocket.accept()
    master_fd: Optional[int] = None
    slave_fd: Optional[int] = None
    proc: Optional[subprocess.Popen] = None
    loop = asyncio.get_running_loop()

    try:
        master_fd, slave_fd = pty.openpty()
        _set_winsize(master_fd, 30, 120)

        cmd = [
            "docker",
            "exec",
            "-it",
            container_name,
            "sh",
            "-c",
            "if command -v bash >/dev/null 2>&1; then exec bash -l; else exec sh; fi",
        ]
        proc = subprocess.Popen(
            cmd,
            stdin=slave_fd,
            stdout=slave_fd,
            stderr=slave_fd,
            preexec_fn=os.setsid,
            close_fds=True,
        )
        os.close(slave_fd)
        slave_fd = None

        # Set master_fd non-blocking for asyncio reader
        os.set_blocking(master_fd, False)
        out_queue: asyncio.Queue[Optional[bytes]] = asyncio.Queue(maxsize=256)

        def _on_pty_readable() -> None:
            if master_fd is None:
                return
            try:
                data = os.read(master_fd, 4096)
                if not data:
                    try:
                        out_queue.put_nowait(None)
                    except Exception:
                        pass
                    return
                try:
                    out_queue.put_nowait(data)
                except asyncio.QueueFull:
                    pass
            except OSError:
                try:
                    out_queue.put_nowait(None)
                except Exception:
                    pass

        loop.add_reader(master_fd, _on_pty_readable)

        async def _pty_to_ws() -> None:
            while True:
                chunk = await out_queue.get()
                if chunk is None:
                    break
                text = chunk.decode("utf-8", errors="replace")
                await websocket.send_text(text)

        async def _ws_to_pty() -> None:
            while True:
                msg = await websocket.receive_text()
                data_to_write: Optional[str] = None
                try:
                    parsed = json.loads(msg)
                    if isinstance(parsed, dict):
                        mtype = parsed.get("type")
                        if mtype == "resize":
                            _set_winsize(
                                master_fd,
                                int(parsed.get("rows", 30)),
                                int(parsed.get("cols", 120)),
                            )
                            continue
                        if mtype == "input":
                            data_to_write = str(parsed.get("data", ""))
                        elif mtype == "ping":
                            continue
                        else:
                            data_to_write = msg
                    else:
                        data_to_write = msg
                except Exception:
                    data_to_write = msg

                if data_to_write is not None and master_fd is not None:
                    try:
                        os.write(master_fd, data_to_write.encode("utf-8"))
                    except OSError:
                        break

        t_out = asyncio.create_task(_pty_to_ws())
        t_in = asyncio.create_task(_ws_to_pty())
        done, pending = await asyncio.wait({t_out, t_in}, return_when=asyncio.FIRST_COMPLETED)
        for task in pending:
            task.cancel()
        for task in done:
            try:
                task.result()
            except (WebSocketDisconnect, asyncio.CancelledError):
                pass
            except Exception:
                pass

    except WebSocketDisconnect:
        pass
    except Exception as exc:
        try:
            await websocket.send_text(f"\r\n[terminal error: {exc}]\r\n")
        except Exception:
            pass
    finally:
        if master_fd is not None:
            try:
                loop.remove_reader(master_fd)
            except Exception:
                pass
            try:
                os.close(master_fd)
            except Exception:
                pass
        if slave_fd is not None:
            try:
                os.close(slave_fd)
            except Exception:
                pass
        if proc is not None and proc.poll() is None:
            try:
                os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
            except Exception:
                try:
                    proc.terminate()
                except Exception:
                    pass
            try:
                proc.wait(timeout=2)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
        try:
            await websocket.close()
        except Exception:
            pass
