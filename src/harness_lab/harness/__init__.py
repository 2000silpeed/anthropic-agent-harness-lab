"""Core Deep Agents harness assembly, profiles, long-running state, and adversarial evaluator."""

from harness_lab.harness.builder import assemble_harness, build_backend
from harness_lab.harness.evaluator import build_rubric_middleware, build_scripted_grader_model
from harness_lab.harness.long_running import (
    FeatureItem,
    SessionHandoff,
    initialize_long_running_workspace,
    load_session_handoff,
    mark_feature_verified,
)
from harness_lab.harness.profiles import (
    OPUS_SLIM_MODEL_ID,
    SONNET_FULL_MODEL_ID,
    ensure_lab_harness_profiles_registered,
    verify_required_scaffolding_guard,
)

__all__ = [
    "FeatureItem",
    "OPUS_SLIM_MODEL_ID",
    "SONNET_FULL_MODEL_ID",
    "SessionHandoff",
    "assemble_harness",
    "build_backend",
    "build_rubric_middleware",
    "build_scripted_grader_model",
    "ensure_lab_harness_profiles_registered",
    "initialize_long_running_workspace",
    "load_session_handoff",
    "mark_feature_verified",
    "verify_required_scaffolding_guard",
]
