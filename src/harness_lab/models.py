"""Deterministic ScriptedChatModel and live LLM factory for Deep Agents.

Allows every Lab and test to run 100% deterministically without external API keys,
while transparently supporting live Anthropic/OpenAI models when API keys and
`HARNESS_LAB_MODEL` (or `--live`) are supplied.
"""

from __future__ import annotations

import os
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from typing import Any

from langchain.chat_models import init_chat_model
from langchain_core.callbacks import CallbackManagerForLLMRun
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from langchain_core.runnables import Runnable
from langchain_core.tools import BaseTool
from pydantic import ConfigDict, Field, PrivateAttr

ResponderFn = Callable[[list[BaseMessage], list[str], int], AIMessage]


def _extract_tool_names(tools: Sequence[Any] | None) -> list[str]:
    names: list[str] = []
    for item in tools or ():
        if isinstance(item, BaseTool):
            names.append(item.name)
        elif isinstance(item, dict):
            fn = item.get("function")
            name = item.get("name") or (fn.get("name") if isinstance(fn, dict) else None)
            if isinstance(name, str):
                names.append(name)
        elif hasattr(item, "__name__"):
            names.append(str(item.__name__))
    return names


@dataclass
class RecordedModelCall:
    """Captured wire-level view of one chat model invocation (post-all-middleware)."""

    call_index: int
    message_count: int
    system_chars: int
    system_prompt_text: str
    total_chars: int
    bound_tool_names: list[str] = field(default_factory=list)
    message_roles: list[str] = field(default_factory=list)


class ScriptedChatModel(BaseChatModel):
    """Deterministic BaseChatModel compatible with Deep Agents & HarnessProfile.

    Supports:
    - `bind_tools(...)` (used by `create_deep_agent`, `SubAgentMiddleware`, `RubricMiddleware`)
    - Static `responses` sequence or dynamic `responder(messages, tool_names, call_index)`
    - Native Deep Agents `HarnessProfile` matching via `provider_name` + `model_name`
    """

    model_config = ConfigDict(arbitrary_types_allowed=True)

    model_name: str = "scripted-default"
    provider_name: str = "harnesslab"
    responses: list[AIMessage] = Field(default_factory=list)
    responder: ResponderFn | None = None
    call_log: list[RecordedModelCall] = Field(default_factory=list)
    _cursor: int = PrivateAttr(default=0)

    @property
    def _llm_type(self) -> str:
        return "scripted-chat-model"

    def _get_ls_params(self, stop: list[str] | None = None, **kwargs: Any) -> dict[str, Any]:
        return {
            "ls_provider": self.provider_name,
            "ls_model_name": self.model_name,
            "ls_model_type": "chat",
        }

    def bind_tools(
        self,
        tools: Sequence[dict[str, Any] | type | Callable[..., Any] | BaseTool],
        *,
        tool_choice: str | None = None,
        **kwargs: Any,
    ) -> Runnable[Any, AIMessage]:
        return self.bind(tools=list(tools), tool_choice=tool_choice, **kwargs)

    def reset(self) -> None:
        self._cursor = 0
        self.call_log.clear()

    def _generate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: CallbackManagerForLLMRun | None = None,
        **kwargs: Any,
    ) -> ChatResult:
        call_index = self._cursor
        self._cursor += 1

        bound_names = _extract_tool_names(kwargs.get("tools"))
        sys_text = "\n".join(str(m.content) for m in messages if m.type == "system")
        sys_chars = len(sys_text)
        total_chars = sum(len(str(m.content)) for m in messages)
        self.call_log.append(
            RecordedModelCall(
                call_index=call_index,
                message_count=len(messages),
                system_chars=sys_chars,
                system_prompt_text=sys_text,
                total_chars=total_chars,
                bound_tool_names=bound_names,
                message_roles=[m.type for m in messages],
            )
        )

        if self.responder is not None:
            ai_msg = self.responder(messages, bound_names, call_index)
        elif call_index < len(self.responses):
            ai_msg = self.responses[call_index]
        else:
            ai_msg = AIMessage(content="[scripted-model-complete]")

        return ChatResult(generations=[ChatGeneration(message=ai_msg)])


def resolve_live_model_spec(explicit_spec: str | None = None) -> str | None:
    """Resolve a live model specification from explicit input or environment variables."""
    if explicit_spec:
        return explicit_spec
    env_spec = os.environ.get("HARNESS_LAB_MODEL")
    if env_spec:
        return env_spec
    if os.environ.get("ANTHROPIC_API_KEY"):
        return "anthropic:claude-sonnet-4-6"
    if os.environ.get("OPENAI_API_KEY"):
        return "openai:gpt-5.4"
    return None


def build_chat_model(
    *,
    live: bool = False,
    model_spec: str | None = None,
    scripted_fallback: ScriptedChatModel | None = None,
) -> BaseChatModel:
    """Return a live chat model when requested and credentials exist, else scripted fallback."""
    if live:
        resolved = resolve_live_model_spec(model_spec)
        if not resolved:
            msg = (
                "Live mode requested, but no model/API key was found. "
                "Set ANTHROPIC_API_KEY or OPENAI_API_KEY (and optionally HARNESS_LAB_MODEL)."
            )
            raise RuntimeError(msg)
        return init_chat_model(resolved)
    if scripted_fallback is not None:
        return scripted_fallback
    return ScriptedChatModel()
