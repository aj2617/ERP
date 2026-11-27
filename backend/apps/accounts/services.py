import logging
from apps.accounts.models import ActivityLog

logger = logging.getLogger(__name__)

class AuditLogger:
    """
    Centralized audit logging service.
    Logs sensitive actions, authentication events, and data mutations to ActivityLog.
    """
    @staticmethod
    def get_client_ip(request):
        if not request:
            return None
        x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
        if x_forwarded_for:
            ip = x_forwarded_for.split(',')[0].strip()
        else:
            ip = request.META.get('REMOTE_ADDR')
        return ip

    @staticmethod
    def get_user_agent(request):
        if not request:
            return None
        return request.META.get('HTTP_USER_AGENT', '')[:500]

    @classmethod
    def log_action(cls, user, action, module, entity_name, entity_id, description, request=None, payload=None):
        try:
            ip_address = cls.get_client_ip(request)
            user_agent = cls.get_user_agent(request)
            
            # Mask sensitive fields if present in payload
            sanitized_payload = None
            if payload and isinstance(payload, dict):
                sanitized_payload = payload.copy()
                for sensitive_key in ['password', 'token', 'refresh', 'access', 'secret']:
                    if sensitive_key in sanitized_payload:
                        sanitized_payload[sensitive_key] = '***REDACTED***'

            return ActivityLog.objects.create(
                employee=user if (user and user.is_authenticated) else None,
                action=action,
                module=module,
                entity_name=entity_name,
                entity_id=str(entity_id),
                description=description,
                ip_address=ip_address,
                user_agent=user_agent,
                payload_snapshot=sanitized_payload
            )
        except Exception as e:
            logger.error(f"Failed to record audit log: {e}", exc_info=True)
            return None

