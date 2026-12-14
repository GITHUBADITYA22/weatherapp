import secrets
import logging
from datetime import timedelta
from django.conf import settings
from django.contrib.auth.hashers import make_password, check_password
from django.core.mail import send_mail
from django.utils import timezone
from rest_framework import status, permissions
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.generics import RetrieveUpdateAPIView, ListCreateAPIView, DestroyAPIView
from rest_framework_simplejwt.tokens import RefreshToken
from .models import UserProfile, FavoriteCity, PasswordResetCode
from .serializers import (
    UserRegisterSerializer,
    UserLoginSerializer,
    UserProfileSerializer,
    FavoriteCitySerializer,
    PasswordResetRequestSerializer,
    PasswordResetConfirmSerializer,
    find_user_by_identifier,
)

logger = logging.getLogger(__name__)

class RegisterView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = UserRegisterSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.save()
            refresh = RefreshToken.for_user(user)
            return Response({
                'message': 'User registered successfully.',
                'tokens': {
                    'refresh': str(refresh),
                    'access': str(refresh.access_token),
                },
                'user': {
                    'id': user.id,
                    'username': user.username,
                    'email': user.email,
                    'profile': {
                        'units': user.profile.units,
                        'theme': user.profile.theme,
                        'default_city': user.profile.default_city,
                    }
                }
            }, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = UserLoginSerializer(data=request.data)
        if serializer.is_valid():
            return Response({
                'message': 'Login successful.',
                'tokens': serializer.get_tokens(serializer.validated_data),
                'user': serializer.get_user(serializer.validated_data),
            }, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class ProfileView(RetrieveUpdateAPIView):
    serializer_class = UserProfileSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        # Auto-create profile if missing for any legacy user
        profile, _ = UserProfile.objects.get_or_create(user=self.request.user)
        return profile


class FavoriteCityListCreateView(ListCreateAPIView):
    serializer_class = FavoriteCitySerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return FavoriteCity.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class FavoriteCityDetailView(DestroyAPIView):
    serializer_class = FavoriteCitySerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return FavoriteCity.objects.filter(user=self.request.user)


class PasswordResetRequestView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        identifier = serializer.validated_data['identifier']
        user = find_user_by_identifier(identifier)

        smtp_configured = bool(
            getattr(settings, 'EMAIL_HOST', '')
            and getattr(settings, 'EMAIL_HOST_USER', '')
            and getattr(settings, 'EMAIL_HOST_PASSWORD', '')
        )

        if not user:
            if not smtp_configured or settings.DEBUG:
                return Response(
                    {'identifier': ['No account found with that username or email.']},
                    status=status.HTTP_404_NOT_FOUND,
                )
            return Response(
                {'message': 'If an account matches, a 6-digit reset code has been sent.'},
                status=status.HTTP_200_OK,
            )

        if not user.is_active:
            return Response(
                {'detail': 'This user account is inactive.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Invalidate previous unused codes for this user
        PasswordResetCode.objects.filter(user=user, is_used=False).update(is_used=True)

        otp = f"{secrets.randbelow(900000) + 100000}"
        PasswordResetCode.objects.create(
            user=user,
            code_hash=make_password(otp),
            expires_at=timezone.now() + timedelta(minutes=10),
        )

        email_sent = False
        if smtp_configured and user.email:
            try:
                send_mail(
                    subject='Weather App - Password Reset Code',
                    message=(
                        f"Hi {user.username},\n\n"
                        f"Your 6-digit password reset code is: {otp}\n"
                        f"This code expires in 10 minutes.\n\n"
                        f"If you did not request a password reset, please ignore this email."
                    ),
                    from_email=settings.DEFAULT_FROM_EMAIL,
                    recipient_list=[user.email],
                    fail_silently=False,
                )
                email_sent = True
            except Exception as exc:
                logger.error("Failed to send password reset email: %s", exc)
                return Response(
                    {'detail': 'Could not send reset email right now. Please try again later.'},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

        payload = {
            'message': (
                f"A 6-digit reset code has been sent to {user.email}."
                if email_sent
                else 'Verification code generated. Use the code below to reset your password.'
            ),
            'delivery': 'email' if email_sent else 'demo',
            'expires_in_minutes': 10,
        }
        if not email_sent:
            payload['demo_code'] = otp

        return Response(payload, status=status.HTTP_200_OK)


class PasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        identifier = serializer.validated_data['identifier']
        code = serializer.validated_data['code']
        new_password = serializer.validated_data['new_password']

        user = find_user_by_identifier(identifier)
        if not user:
            return Response(
                {'detail': 'Invalid username/email or verification code.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        reset_obj = PasswordResetCode.objects.filter(user=user, is_used=False).order_by('-created_at').first()
        if not reset_obj:
            return Response(
                {'detail': 'No active reset code found. Please request a new code.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if reset_obj.is_expired():
            reset_obj.is_used = True
            reset_obj.save(update_fields=['is_used'])
            return Response(
                {'detail': 'Reset code has expired. Please request a new code.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if reset_obj.attempts >= 5:
            reset_obj.is_used = True
            reset_obj.save(update_fields=['is_used'])
            return Response(
                {'detail': 'Too many incorrect attempts. Please request a new reset code.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not check_password(code, reset_obj.code_hash):
            reset_obj.attempts += 1
            if reset_obj.attempts >= 5:
                reset_obj.is_used = True
                reset_obj.save(update_fields=['attempts', 'is_used'])
                return Response(
                    {'detail': 'Too many incorrect attempts. Please request a new reset code.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            reset_obj.save(update_fields=['attempts'])
            return Response(
                {'code': ['Invalid verification code.']},
                status=status.HTTP_400_BAD_REQUEST,
            )

        reset_obj.is_used = True
        reset_obj.save(update_fields=['is_used'])
        user.set_password(new_password)
        user.save(update_fields=['password'])

        return Response(
            {'message': 'Password reset successfully. You can now log in with your new password.'},
            status=status.HTTP_200_OK,
        )
