# 003. React with TypeScript, as a single-page app built with Vite

State: proposed (records what the code does, 2026-11-27; awaiting the lead engineer's review, decision 000)

## Context

Everything in the product sits behind sign-in, so server rendering helps little. The UX spec needs accessible dialogs, menus and keyboard use (UX §10).

## Options

1. React and TypeScript single-page app built with Vite.
2. Next.js with server rendering.

## Decision

`web/` is React 19 with TypeScript, built by Vite, with React Router for pages and TanStack Query for server state. Radix UI primitives give accessible behaviour and are styled with Greenlit's tokens (decision 013). API types are generated from the OpenAPI file, and MSW mocks the API in development.

## Revisit when

Public marketing or SEO pages move into this repository (ARCH open question), which would favour Next.js for those pages.
