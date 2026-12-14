from django.urls import path
from .views import (
    RegisterView,
    LoginView,
    ProfileView,
    FavoriteCityListCreateView,
    FavoriteCityDetailView,
    PasswordResetRequestView,
    PasswordResetConfirmView,
)

urlpatterns = [
    path('register/', RegisterView.as_view(), name='register'),
    path('login/', LoginView.as_view(), name='login'),
    path('password-reset/request/', PasswordResetRequestView.as_view(), name='password-reset-request'),
    path('password-reset/confirm/', PasswordResetConfirmView.as_view(), name='password-reset-confirm'),
    path('profile/', ProfileView.as_view(), name='profile'),
    path('cities/', FavoriteCityListCreateView.as_view(), name='favorite-cities-list-create'),
    path('cities/<int:pk>/', FavoriteCityDetailView.as_view(), name='favorite-cities-detail'),
]
