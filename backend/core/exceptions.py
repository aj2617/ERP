import logging
from rest_framework.views import exception_handler
from rest_framework.response import Response
from rest_framework import status

logger = logging.getLogger(__name__)

def custom_exception_handler(exc, context):
    """
    Standard sanitized exception handler.
    Guarantees consistent error JSON structures across all endpoints:
    {
        "success": false,
        "status_code": <int>,
        "message": "<human-readable summary>",
        "errors": <detail or field-level breakdown>
    }
    Prevents leakage of raw database or stack traces in production.
    """
    response = exception_handler(exc, context)

    if response is not None:
        message = 'Request processing failed.'
        errors = response.data

        if isinstance(errors, dict) and 'detail' in errors:
            message = str(errors['detail'])
        elif isinstance(errors, list) and len(errors) > 0:
            message = str(errors[0])
        elif response.status_code == status.HTTP_401_UNAUTHORIZED:
            message = 'Authentication credentials were not provided or are invalid.'
        elif response.status_code == status.HTTP_403_FORBIDDEN:
            message = 'You do not have permission to perform this action.'
        elif response.status_code == status.HTTP_404_NOT_FOUND:
            message = 'The requested resource was not found.'
        elif response.status_code == status.HTTP_429_TOO_MANY_REQUESTS:
            message = 'Request limit exceeded. Please slow down.'
        elif response.status_code == status.HTTP_400_BAD_REQUEST:
            message = 'Validation failed. Please correct the submitted data.'

        response.data = {
            'success': False,
            'status_code': response.status_code,
            'message': message,
            'errors': errors
        }
        return response

    logger.error(f"Unhandled server error: {exc}", exc_info=True)
    return Response(
        {
            'success': False,
            'status_code': status.HTTP_500_INTERNAL_SERVER_ERROR,
            'message': 'An internal server error occurred. Please contact the administrator.',
            'errors': {'detail': 'Internal server error'}
        },
        status=status.HTTP_500_INTERNAL_SERVER_ERROR
    )
