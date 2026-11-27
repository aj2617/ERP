"""
System Design Resilience Middleware for Smart Manufacturing ERP:
1. RequestIDMiddleware: Adds X-Request-ID correlation header for observability & tracing.
2. IdempotencyMiddleware: Prevents duplicate state mutations (double-clicks / network retries)
   on POST requests carrying an `Idempotency-Key` header.
"""
import uuid
import json
from django.core.cache import cache
from django.http import JsonResponse


class RequestIDMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request_id = request.headers.get('X-Request-ID') or uuid.uuid4().hex[:12]
        request.request_id = request_id
        response = self.get_response(request)
        response['X-Request-ID'] = request_id
        return response


class IdempotencyMiddleware:
    """
    Caches successful (2xx) POST responses for 5 minutes when `Idempotency-Key` header is sent.
    Scoped by (user_id, path, idempotency_key) to prevent cross-user collisions.
    """
    CACHE_TTL_SECONDS = 300

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.method != 'POST':
            return self.get_response(request)

        idem_key = request.headers.get('Idempotency-Key')
        if not idem_key:
            return self.get_response(request)

        user_scope = getattr(request.user, 'id', None) or 'anon'
        cache_key = f"idem:{user_scope}:{request.path}:{idem_key}"

        cached = cache.get(cache_key)
        if cached is not None:
            resp = JsonResponse(cached['body'], status=cached['status'], safe=False)
            resp['X-Idempotent-Replay'] = 'true'
            return resp

        response = self.get_response(request)

        if 200 <= response.status_code < 300 and 'application/json' in response.get('Content-Type', ''):
            try:
                body = json.loads(response.content.decode('utf-8'))
                cache.set(cache_key, {'status': response.status_code, 'body': body}, self.CACHE_TTL_SECONDS)
            except Exception:
                pass

        return response
