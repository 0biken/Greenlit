# 002. Django and Django REST Framework for the API

State: accepted (2026-11-27, decision 000; records what the code does)

## Context

The back end parses PDF and DOCX documents, calls AI providers and enforces strict sign-in rules (SEC §3). ARCH "Technology choices" proposed Python for its document and AI tooling.

## Options

1. Django with Django REST Framework (Python).
2. Node.js with NestJS, sharing TypeScript with the front end.

## Decision

Django 6.1 with Django REST Framework 3.18. drf-spectacular generates `api/openapi.yaml`, and the front end's types come from it (`pnpm gen:api`), which gives most of the type-sharing benefit of option 2. Sign-in is django-allauth (decision 012), passwords use Argon2, and document parsing uses pdfplumber and python-docx.

## Revisit when

The lead engineer named in D-00 prefers TypeScript throughout and the cost of a rewrite is accepted, or Python hiring proves hard.
