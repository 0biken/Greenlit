"""Pages of a list. The body stays a plain array; `X-Total-Count` says how many rows match, so
the screen can say when there are more instead of quietly leaving some out."""

from django.db.models import QuerySet
from drf_spectacular.utils import OpenApiParameter
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

DEFAULT_LIMIT = 100
MAX_LIMIT = 500
TOTAL_HEADER = "X-Total-Count"

PAGE_PARAMETERS = [
    OpenApiParameter("limit", int, description=f"Rows to return, up to {MAX_LIMIT}"),
    OpenApiParameter("offset", int, description="Rows to skip"),
    OpenApiParameter(
        TOTAL_HEADER,
        int,
        OpenApiParameter.HEADER,
        response=[200],
        description="How many rows match, on every page",
    ),
]


class Page:
    """The rows one request asked for. `take` cuts a queryset and notes the total."""

    def __init__(self, request):
        self.limit = self._number(request, "limit", DEFAULT_LIMIT, 1, MAX_LIMIT)
        self.offset = self._number(request, "offset", 0, 0, 10_000_000)
        self.total = 0

    @staticmethod
    def _number(request, name: str, default: int, low: int, high: int) -> int:
        raw = request.query_params.get(name)
        if raw is None:
            return default
        if not (raw.isascii() and raw.isdigit() and low <= int(raw) <= high):
            raise ValidationError({name: f"Use a whole number from {low} to {high}."})
        return int(raw)

    @property
    def end(self) -> int:
        return self.offset + self.limit

    def take(self, rows: QuerySet) -> list:
        """`rows` must have a complete order, or a row could be on two pages or none."""
        self.total = rows.count()
        return list(rows[self.offset : self.end])

    def response(self, data) -> Response:
        return Response(data, headers={TOTAL_HEADER: str(self.total)})
