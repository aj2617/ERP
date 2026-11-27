from django.http import JsonResponse
from django.db import connection
from django.utils import timezone

def health_check(request):
    """
    Health check endpoint for Docker, Kubernetes, and uptime monitoring.
    Verifies database connectivity and returns system status.
    """
    status = "healthy"
    db_status = "ok"
    
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
    except Exception as e:
        status = "unhealthy"
        db_status = f"error: {str(e)}"
    
    http_code = 200 if status == "healthy" else 503
    return JsonResponse({
        "status": status,
        "database": db_status,
        "service": "smart-manufacturing-erp-backend",
        "timestamp": timezone.now().isoformat()
    }, status=http_code)

