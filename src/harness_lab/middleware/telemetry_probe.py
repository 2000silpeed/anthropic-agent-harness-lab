"""TelemetryProbeMiddleware: observes actual model payloads, tool exposure, and cache prefix stability.

Addresses the abstraction-opacity risk noted in docs/03-framework-comparison.md (Section 6 Option A):
logs what `create_deep_agent` actually sends to the chat model on every turn.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from langchain.agents.middleware import AgentMiddleware
from langchain.agents.middleware.types import ModelRequest, ModelResponse, ToolCallRequest
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.tools import BaseTool
from langgraph.types import Command

from harness_lab.tools.codemode_tools import estimate_tokens


def _tool_name(item: BaseTool | dict[str, Any]) -> str:
    if isinstance(item, BaseTool):
        return item.name
    fn = item.get("function")
    return str(item.get("name") or (fn.get("name") if isinstance(fn, dict) else "unknown"))


@dataclass
class ModelCallSnapshot:
    turn_index: int
    system_prompt_chars: int
    system_prompt_tokens_est: int
    system_prompt_text: str
    visible_tools: list[str]
    message_count: int
    prefix_hash: str


@dataclass
class ToolCallSnapshot:
    tool_name: str
    args_chars: int
    result_chars: int
    result_tokens_est: int
    is_error: bool


class TelemetryProbeMiddleware(AgentMiddleware[Any, Any, Any]):
    """Records exact tool visibility, system prompt content, and tool I/O token budgets."""

    def __init__(self, *, label: str = "main") -> None:
        super().__init__()
        self.label = label
        self.model_calls: list[ModelCallSnapshot] = []
        self.tool_calls: list[ToolCallSnapshot] = []

    @property
    def name(self) -> str:
        return f"TelemetryProbeMiddleware:{self.label}"

    def reset(self) -> None:
        self.model_calls.clear()
        self.tool_calls.clear()

    def wrap_model_call(
        self,
        request: ModelRequest[Any],
        handler: Callable[[ModelRequest[Any]], ModelResponse[Any]],
    ) -> ModelResponse[Any] | AIMessage:
        sys_text = ""
        if request.system_message is not None:
            sys_text = str(request.system_message.content)

        visible = [_tool_name(t) for t in request.tools]
        prefix_material = json.dumps({"system": sys_text, "tools": visible}, sort_keys=True)
        prefix_hash = hashlib.sha256(prefix_material.encode("utf-8")).hexdigest()[:12]

        self.model_calls.append(
            ModelCallSnapshot(
                turn_index=len(self.model_calls),
                system_prompt_chars=len(sys_text),
                system_prompt_tokens_est=estimate_tokens(sys_text),
                system_prompt_text=sys_text,
                visible_tools=visible,
                message_count=len(request.messages),
                prefix_hash=prefix_hash,
            )
        )
        return handler(request)

    def wrap_tool_call(
        self,
        request: ToolCallRequest,
        handler: Callable[[ToolCallRequest], ToolMessage | Command[Any]],
    ) -> ToolMessage | Command[Any]:
        tool_call = request.tool_call
        t_name = str(tool_call.get("name", "unknown"))
        args_str = json.dumps(tool_call.get("args", {}), ensure_ascii=False, default=str)

        result = handler(request)

        if isinstance(result, ToolMessage):
            content_str = str(result.content)
            is_err = getattr(result, "status", "success") == "error"
        else:
            content_str = str(result)
            is_err = False

        self.tool_calls.append(
            ToolCallSnapshot(
                tool_name=t_name,
                args_chars=len(args_str),
                result_chars=len(content_str),
                result_tokens_est=estimate_tokens(content_str),
                is_error=is_err,
            )
        )
        return result

    def summary(self) -> dict[str, Any]:
        return {
            "label": self.label,
            "model_call_count": len(self.model_calls),
            "tool_call_count": len(self.tool_calls),
            "tools_per_turn": [snap.visible_tools for snap in self.model_calls],
            "prefix_hashes": [snap.prefix_hash for snap in self.model_calls],
        }
