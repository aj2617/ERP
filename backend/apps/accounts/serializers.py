from rest_framework import serializers
from django.contrib.auth.models import User, Group
from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from rest_framework_simplejwt.tokens import RefreshToken
from .models import Employee, ActivityLog

class GroupSerializer(serializers.ModelSerializer):
    class Meta:
        model = Group
        fields = ['id', 'name']


class EmployeeProfileSerializer(serializers.ModelSerializer):
    """
    Employee profile representation.

    `user` is a required non-null OneToOneField on the model, so it is exposed as a
    read-only primary key. Without it the create path would attempt to insert a NULL
    `user_id` and raise an IntegrityError (surfaced as HTTP 500).
    """
    user = serializers.PrimaryKeyRelatedField(read_only=True)
    username = serializers.CharField(source='user.username', read_only=True)
    email = serializers.CharField(source='user.email', read_only=True)

    class Meta:
        model = Employee
        fields = [
            'id', 'user', 'username', 'email',
            'phone', 'department', 'is_active', 'created_at', 'updated_at'
        ]
        read_only_fields = ['user', 'created_at', 'updated_at']


class UserSerializer(serializers.ModelSerializer):
    employee = EmployeeProfileSerializer(read_only=True)
    roles = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'is_active', 'is_staff', 'is_superuser', 'roles', 'employee', 'date_joined'
        ]
        read_only_fields = ['id', 'date_joined', 'is_superuser']

    def get_roles(self, obj):
        return list(obj.groups.values_list('name', flat=True))


class UserCreateSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=True, validators=[validate_password])
    roles = serializers.ListField(child=serializers.CharField(), write_only=True, required=False)
    phone = serializers.CharField(write_only=True, required=False, allow_blank=True)
    department = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'password', 'first_name', 'last_name',
            'is_active', 'roles', 'phone', 'department'
        ]

    def create(self, validated_data):
        roles_data = validated_data.pop('roles', [])
        phone = validated_data.pop('phone', '')
        department = validated_data.pop('department', '')
        password = validated_data.pop('password')

        user = User.objects.create_user(password=password, **validated_data)
        
        # Attach Django Groups (Roles)
        for role_name in roles_data:
            group, _ = Group.objects.get_or_create(name=role_name)
            user.groups.add(group)

        # Create 1:1 Employee Profile
        Employee.objects.create(
            user=user,
            phone=phone,
            department=department,
            is_active=validated_data.get('is_active', True)
        )
        return user


class UserUpdateSerializer(serializers.ModelSerializer):
    roles = serializers.ListField(child=serializers.CharField(), write_only=True, required=False)
    phone = serializers.CharField(write_only=True, required=False, allow_blank=True)
    department = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = User
        fields = [
            'email', 'first_name', 'last_name', 'is_active',
            'roles', 'phone', 'department'
        ]

    def update(self, instance, validated_data):
        roles_data = validated_data.pop('roles', None)
        phone = validated_data.pop('phone', None)
        department = validated_data.pop('department', None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        if roles_data is not None:
            instance.groups.clear()
            for role_name in roles_data:
                group, _ = Group.objects.get_or_create(name=role_name)
                instance.groups.add(group)

        # Update Employee Profile
        employee, _ = Employee.objects.get_or_create(user=instance)
        if phone is not None:
            employee.phone = phone
        if department is not None:
            employee.department = department
        if 'is_active' in validated_data:
            employee.is_active = validated_data['is_active']
        employee.save()

        return instance


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(required=True)
    password = serializers.CharField(required=True, write_only=True)

    def validate(self, attrs):
        username = attrs.get('username')
        password = attrs.get('password')

        if not username or not password:
            raise serializers.ValidationError("Must include both 'username' and 'password'.")

        user = authenticate(username=username, password=password)
        if not user:
            raise serializers.ValidationError("Invalid credentials provided.")

        if not user.is_active:
            raise serializers.ValidationError("This user account is inactive.")

        attrs['user'] = user
        return attrs


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField(required=True)

    def validate(self, attrs):
        self.token = attrs['refresh']
        return attrs

    def save(self, **kwargs):
        try:
            token = RefreshToken(self.token)
            token.blacklist()
        except Exception:
            raise serializers.ValidationError({'refresh': 'Invalid or expired refresh token.'})


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(required=True, write_only=True)
    new_password = serializers.CharField(required=True, write_only=True, validators=[validate_password])

    def validate_old_password(self, value):
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError("Current password is not correct.")
        return value

    def save(self, **kwargs):
        user = self.context['request'].user
        user.set_password(self.validated_data['new_password'])
        user.save()
        return user


class ActivityLogSerializer(serializers.ModelSerializer):
    employee_username = serializers.CharField(source='employee.username', read_only=True)

    class Meta:
        model = ActivityLog
        fields = [
            'id', 'employee', 'employee_username', 'action', 'module',
            'entity_name', 'entity_id', 'description', 'ip_address',
            'user_agent', 'payload_snapshot', 'created_at'
        ]
        read_only_fields = fields

