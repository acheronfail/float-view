# Design

The coordinator classifies packets using the outstanding discovery request and the received command. It preserves exact firmware, controller CAN-ID, CAN inventory and Refloat info payloads. A CAN-ID reply must use the ID-only field mask to qualify for raw capture. This prevents unrelated selective telemetry from entering discovery logs. Syntax and admission checks still run as before.

Record recognizable unexpected replies against the outstanding discovery request before the scheduler discards them. Use the existing request records and packet content fragments so request sequence, generation and relative timing stay correlated. Exclude discarded replies from request completion metrics. The decoder still owns BLE framing, so the capture starts at the CRC-validated VESC payload.

Use the existing bounds, incident storage and manual ZIP export. The export stays readable for historical incidents, whose omitted packets remain absent. Explain the presence of firmware-reported identifiers in the Settings export text and report summary. Other diagnostic classifiers continue to exclude unrelated data.
