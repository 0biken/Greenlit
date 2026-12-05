# 000. Lead engineer, security owner, and the back-end language (D-00)

State: accepted (2026-11-27)

## Context

ARCH marks its stack choices as *proposed* until a lead engineer signs off, and asks whether the back end stays in Python or moves to TypeScript throughout. SEC needs a named security owner; until one is hired, the founder is incident lead (SEC "Monitoring and incident response").

## Decision

- **Lead engineer:** Sandy Star.
- **Security owner:** Sandy Star, until there is more than one engineer (SEC open question, still open).
- **Back end:** stays Python with Django and Django REST Framework (decision 002). No move to TypeScript throughout.

## Consequences

- One person holds both roles, so nobody independent checks the security work. SEC's review rule ("any change touching queries, storage paths or jobs needs a second reviewer", a Beta item) cannot be met by the lead engineer alone. Before the beta gate (M10-04), either name a second reviewer (a contractor or advisor is enough) or record a time-limited exception with a compensating control, such as the isolation suite plus an outside review of each such change before release.
- The launch checklist (LAUNCH-TASKS F6) needs sign-off from both roles; with one person, add an outside reviewer there too.

## Revisit when

A second engineer joins, or a design partner's security review asks who checks the security owner's work.
