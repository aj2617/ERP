from rest_framework import status, viewsets, generics
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenRefreshView
from django.contrib.auth.models import User

from core.permissions import (
    IsAdminRole,
    IsManagerRole,
    IsOwnerOrAdminManager
)
from .models import Employee, ActivityLog
from .services import AuditLogger
from .serializers import (
    UserSerializer,
    UserCreateSerializer,
    UserUpdateSerializer,
    EmployeeProfileSerializer,
    LoginSerializer,
    LogoutSerializer,
    ChangePasswordSerializer,
    ActivityLogSerializer
)

class LoginAPIView(APIView):
    """
    User login endpoint with rate limiting.
    Issues JWT access & refresh tokens upon valid credential verification.
    """
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'login'

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data['user']

        refresh = RefreshToken.for_user(user)
        access_token = str(refresh.access_token)
        refresh_token = str(refresh)

        # Audit log successful login
        AuditLogger.log_action(
            user=user,
            action='LOGIN',
            module='ACCOUNTS',
            entity_name='User',
            entity_id=user.id,
            description=f"User {user.username} successfully logged in",
            request=request
        )

        user_data = UserSerializer(user).data

        return Response({
            'success': True,
            'message': 'Login successful.',
            'data': {
                'access': access_token,
                'refresh': refresh_token,
                'user': user_data
            }
        }, status=status.HTTP_200_OK)


class LogoutAPIView(APIView):
    """
    Logout endpoint that invalidates and blacklists the refresh token.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()

        AuditLogger.log_action(
            user=request.user,
            action='STATUS_CHANGE',
            module='ACCOUNTS',
            entity_name='User',
            entity_id=request.user.id,
            description=f"User {request.user.username} logged out and blacklisted token",
            request=request
        )

        return Response({
            'success': True,
            'message': 'Successfully logged out.'
        }, status=status.HTTP_200_OK)


class CurrentUserProfileView(APIView):
    """
    Retrieve authenticated user profile and roles.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = UserSerializer(request.user)
        return Response({
            'success': True,
            'data': serializer.data
        }, status=status.HTTP_200_OK)


class ChangePasswordView(APIView):
    """
    Allow authenticated user to safely update their password.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()

        AuditLogger.log_action(
            user=request.user,
            action='UPDATE',
            module='ACCOUNTS',
            entity_name='User',
            entity_id=request.user.id,
            description=f"User {request.user.username} updated password",
            request=request
        )

        return Response({
            'success': True,
            'message': 'Password updated successfully.'
        }, status=status.HTTP_200_OK)


class UserViewSet(viewsets.ModelViewSet):
    """
    Administrative user management.
    CRUD operations restricted strictly to Admin users.
    """
    queryset = User.objects.all().select_related('employee').prefetch_related('groups').order_by('id')
    permission_classes = [IsAdminRole]

    def get_serializer_class(self):
        if self.action == 'create':
            return UserCreateSerializer
        elif self.action in ['update', 'partial_update']:
            return UserUpdateSerializer
        return UserSerializer

    def perform_create(self, serializer):
        user = serializer.save()
        AuditLogger.log_action(
            user=self.request.user,
            action='CREATE',
            module='ACCOUNTS',
            entity_name='User',
            entity_id=user.id,
            description=f"Admin {self.request.user.username} created user {user.username}",
            request=self.request
        )

    def perform_update(self, serializer):
        user = serializer.save()
        AuditLogger.log_action(
            user=self.request.user,
            action='UPDATE',
            module='ACCOUNTS',
            entity_name='User',
            entity_id=user.id,
            description=f"Admin {self.request.user.username} updated user {user.username}",
            request=self.request
        )

    def perform_destroy(self, instance):
        AuditLogger.log_action(
            user=self.request.user,
            action='DELETE',
            module='ACCOUNTS',
            entity_name='User',
            entity_id=instance.id,
            description=f"Admin {self.request.user.username} deleted user {instance.username}",
            request=self.request
        )
        instance.delete()


class EmployeeViewSet(viewsets.ModelViewSet):
    """
    Employee profile management.
    Object-level authorization: regular users can only view/update their own profile.
    Admin & Manager can view and edit any profile.
    """
    queryset = Employee.objects.all().select_related('user').order_by('id')
    serializer_class = EmployeeProfileSerializer
    permission_classes = [IsAuthenticated, IsOwnerOrAdminManager]

    def get_queryset(self):
        user = self.request.user
        if user.is_superuser or user.groups.filter(name__in=['Admin', 'Manager']).exists():
            return Employee.objects.all().select_related('user')
        return Employee.objects.filter(user=user).select_related('user')

    def create(self, request, *args, **kwargs):
        """
        Creates an Employee profile for the authenticated user.

        `Employee.user` is a non-null OneToOneField and is read-only on the
        serializer, so it is always bound to the requesting user. Re-creating a
        profile for a user who already has one is a no-op update.
        """
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        employee, created = Employee.objects.get_or_create(
            user=request.user,
            defaults={
                'phone': serializer.validated_data.get('phone') or '',
                'department': serializer.validated_data.get('department') or '',
                'is_active': serializer.validated_data.get('is_active', True),
            },
        )
        if not created:
            for field in ('phone', 'department', 'is_active'):
                if field in serializer.validated_data:
                    setattr(employee, field, serializer.validated_data[field])
            employee.save()

        AuditLogger.log_action(
            user=request.user,
            action='CREATE' if created else 'UPDATE',
            module='ACCOUNTS',
            entity_name='Employee',
            entity_id=employee.id,
            description=f"Employee profile for {request.user.username} {'created' if created else 'updated'}",
            request=request
        )

        return Response(
            EmployeeProfileSerializer(employee).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK
        )


class ActivityLogViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Read-only system audit log access for Admin and Manager roles.
    """
    queryset = ActivityLog.objects.all().select_related('employee').order_by('-created_at')
    serializer_class = ActivityLogSerializer
    permission_classes = [IsManagerRole]

