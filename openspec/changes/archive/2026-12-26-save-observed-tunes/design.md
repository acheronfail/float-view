# Design

## Context

Recognition already extracts typed portable settings and a generation and revision identifier.

## Goals / Non-Goals

Save and compare locally. Leave application, editor admission and storage unchanged.

## Decisions

Bind capture to the observed list identifier. Return portable field metadata and values separately for overwrite review. Rust rechecks observation eligibility, identity compatibility and saved revision before persistence. Both hosts share loopback.

## Risks / Trade-offs

External changes are invisible until Refresh or reconnect. A superseded observation invalidates confirmation.
