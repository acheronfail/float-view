# Spec Delta

## ADDED Requirements

### Requirement: Session Tune history reads

Session metadata SHALL include `tuneCount`. Authenticated session-data reads of kind `tuneHistory` SHALL return pages of up to three immutable observations in elapsed then sequence order within the requested published boundary and range. Cursor scope SHALL include the session, snapshot, query kind and range. Mock and both native hosts SHALL use the same format.

#### Scenario: Page recorded Tunes

- **WHEN** a session has more observations than the requested page limit
- **THEN** the response contains a continuation cursor and the next page continues without duplicates

#### Scenario: Invalid request

- **WHEN** a reader exceeds the page limit or reuses a cursor across query kinds
- **THEN** the request fails without exposing other session data
