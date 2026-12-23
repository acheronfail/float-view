# Design

## Context

The WebView discards exceptions. Both native hosts use shared loopback dispatch. The service receives classified OS failures and application codes. The existing Tune reader pins a preparation-time snapshot.

## Goals / Non-Goals

Include available error text and frames, attempted devices and Tune contents. Keep ordinary logs, ride data, OS permissions, error envelopes and native crash reporting unchanged.

## Decisions

- Extend the existing rate-limited UI method with optional strings. Extract Error and string details only. Filter sensitive substrings before queueing and at service ingestion. Use bounded diagnostic records so long stacks survive within existing budgets. Never serialize an exception object or request body.
- Share a small set of text patterns across the WebView and service. Rust regex replaces a second custom parser for credentials, location formats and paths. Disable its optional performance features to limit shipped code.
- Capture Bluetooth context at transport start, including reconnects, so a failed identification is diagnosable without retaining scan results.
- Read typed Tune values from the existing bounded snapshot on the preparation worker. Apply the existing configuration text rule. Leave descriptions out of the query.
- Use the existing version 2 journal with additive evidence and preserve historical records. Keep preparation summaries free of user-provided details.

## Risks / Trade-offs

- Free text may contain personal information outside known sensitive formats. Preserve app source locations, mask credentials and recognizable GPS and private path formats, and disclose review before public attachment.
- Larger records can displace older events. Retain existing clipping and size limits and test large inputs.
