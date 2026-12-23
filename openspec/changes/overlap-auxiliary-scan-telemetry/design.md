# Design

## Context

The upstream 6.05 controller processes CAN scans on a worker. Direct Refloat observations return command 36 while the scan returns 62. Forwarded replies can omit the source address and multiple blocking commands may be dropped.

## Goals / Non-Goals

Continue polling during auxiliary discovery. Keep BLE byte order, flow control and the existing queue. No concurrent mutation or general response multiplexing.

## Decisions

Track at most two outstanding requests in the Rust scheduler. Only an already dispatched auxiliary scan permits a second request. Use typed direct observation contexts, distinct command validation and the existing priority and FIFO order among eligible requests. Match the response before checking echoed fields and reply health. Give each request its own deadline and cancel both on generation change.

## Risks / Trade-offs

The scan may finish first. Keep subsequent work exclusive until the observation settles. Simulate both orders, blocked operations and failures. Verify actual radio timing and firmware interoperability on the BLE fixture before closeout.
