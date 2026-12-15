"""Deep Agents harness assembler with pluggable Hands (BackendProtocol) and middleware stack."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from deepagents import create_deep_agent
from deepagents.backends import FilesystemBackend, LocalShellBackend, StateBackend
from deepagents.backends.protocol import BackendProtocol
from deepagents.middleware.filesystem import FilesystemPermission
from deepagents.middleware.skills import SkillsMiddleware
from deepagents.middleware.subagents import CompiledSubAgent, SubAgent
from langchain.agents.middleware import AgentMiddleware
from langchain_core.language_models import BaseChatModel
from langchain_core.tools import BaseTool
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph.state import CompiledStateGraph

from harness_lab.config import BackendKind


def build_backend(kind: BackendKind, root_dir: Path | None = None) -> BackendProtocol:
    """Construct an interchangeable Hands backend (Brain-Hands separation, Anthropic #11)."""
    if kind == "state":
        return StateBackend()
    if kind == "local_shell":
        return LocalShellBackend(root_dir=root_dir, virtual_mode=True, timeout=30)
    return FilesystemBackend(root_dir=root_dir, virtual_mode=True)


def assemble_harness(
    *,
    model: str | BaseChatModel,
    backend: BackendProtocol,
    system_prompt: str | None = None,
    tools: Sequence[BaseTool | Callable[..., Any]] = (),
    skill_sources: list[str] | None = None,
    skill_gated_tools: Sequence[BaseTool | Callable[..., Any]] | None = None,
    memory_sources: list[str] | None = None,
    subagents: Sequence[SubAgent | CompiledSubAgent] | None = None,
    extra_middleware: Sequence[AgentMiddleware[Any, Any, Any]] = (),
    permissions: list[FilesystemPermission] | None = None,
    use_checkpointer: bool = False,
    name: str = "harness-lab-agent",
) -> CompiledStateGraph[Any, Any, Any, Any]:
    """Assemble a LangChain Deep Agents graph with progressive skill disclosure and custom hooks.

    When `skill_sources` and `skill_gated_tools` are both provided, replaces the default
    `SkillsMiddleware` slot by name so tools declared in `SKILL.md` frontmatter
    (`metadata.include_tools`) remain hidden until the agent reads that `SKILL.md`.
    """
    middleware: list[AgentMiddleware[Any, Any, Any]] = list(extra_middleware)
    skills_param: list[str] | None = skill_sources

    if skill_sources and skill_gated_tools:
        # Passing a custom SkillsMiddleware with matching .name replaces the default slot
        middleware.insert(
            0,
            SkillsMiddleware(
                backend=backend,
                sources=skill_sources,
                tools=list(skill_gated_tools),
            ),
        )
        skills_param = None

    checkpointer = InMemorySaver() if use_checkpointer else None

    return create_deep_agent(
        model=model,
        tools=list(tools),
        system_prompt=system_prompt,
        middleware=middleware,
        subagents=list(subagents) if subagents else None,
        skills=skills_param,
        memory=memory_sources,
        permissions=permissions,
        backend=backend,
        checkpointer=checkpointer,
        name=name,
    )
