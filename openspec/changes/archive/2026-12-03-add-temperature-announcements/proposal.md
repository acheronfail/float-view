# Proposal

## Why

Riders need audible notice of rising component or cell temperatures without looking at the dashboard.

## What Changes

- Add an opt-in temperature announcement and two adjustable warning thresholds.
- Identify the hottest qualifying component and the hottest reported battery cell probe in shared ride speech.
- Keep firmware limits and native audio behavior outside this change.

## Capabilities

### Modified Capabilities

- `ride-announcements` adds temperature settings, eligibility and speech.

## Impact

The shared settings contract and store, Svelte settings, Rust announcement policy, Apple and Android speech adapters, and conformance coverage change. Existing settings gain additive defaults.
